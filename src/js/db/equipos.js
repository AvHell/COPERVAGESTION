const { getPool, sql } = require('./conexion');
const rangosDB = require('./rangos');
/* Regla de propiedad de IP compartida: la tabla maestra
   (scripts/inventario-ip-maestro.sql) conoce los tres orígenes a la vez. */
const inventarioIPDB = require('./inventario-ip');

/* =========================================================
   LISTAR
   ========================================================= */

async function listar() {
    const pool = await getPool();
    const result = await pool.request().query(`
        SELECT E.IdEquipo, E.IdCliente, E.IdPiso, E.IdRolEquipo, E.IdRangoIP,
               C.Codigo AS ClienteCodigo, C.Nombre AS ClienteNombre,
               P.Nombre AS PisoNombre,
               R.Codigo AS RolCodigo, R.Nombre AS RolNombre,
               E.TipoIP, E.Hostname, E.NumeroHost, E.IP,
               E.Mascara, E.PuertaEnlace, E.DNS1, E.DNS2,
               E.UsuarioAdmin, E.PasswordAdmin, E.Activo
        FROM Equipos E
        INNER JOIN Clientes C ON C.IdCliente = E.IdCliente
        LEFT JOIN  Pisos P    ON P.IdPiso = E.IdPiso
        INNER JOIN RolesEquipo R ON R.IdRolEquipo = E.IdRolEquipo
        ORDER BY C.Codigo, P.Nombre, E.Hostname
    `);
    return result.recordset;
}

/* =========================================================
   VERIFICAR IP DUPLICADA
   ========================================================= */
async function verificarIPDuplicada(ip, idEquipoExcluir = null) {
    if (!ip) return null;
    const partes = String(ip).trim().split('.');
    if (partes.length !== 4 || partes.some(octeto =>
        !/^\d{1,3}$/.test(octeto) || Number(octeto) < 0 || Number(octeto) > 255
    )) {
        return null;
    }
    const octetos = partes.map(Number);
    const pool = await getPool();
    const req = pool.request()
        .input('IP1', sql.Int, octetos[0])
        .input('IP2', sql.Int, octetos[1])
        .input('IP3', sql.Int, octetos[2])
        .input('IP4', sql.Int, octetos[3]);
    /* El equipo que se está editando nunca compite consigo mismo: sus propios
       renglones (el de Equipos y el que el colector pudo dejar en el control
       general con el mismo hostname) se excluyen de la búsqueda. */
    req.input('IdExcluir', sql.Int, idEquipoExcluir || null);

    let query = `
        SELECT TOP 1 Conflicto.IdEquipo, Conflicto.Hostname,
               Conflicto.ClienteCodigo, Conflicto.PisoNombre
        FROM (
            SELECT E.IdEquipo, E.Hostname, C.Codigo AS ClienteCodigo, P.Nombre AS PisoNombre
            FROM Equipos E
            INNER JOIN Clientes C ON C.IdCliente = E.IdCliente
            LEFT JOIN Pisos P ON P.IdPiso = E.IdPiso
            WHERE E.Activo = 1
              AND E.TipoIP = 'Estatica'
              AND TRY_CONVERT(int, PARSENAME(E.IP, 4)) = @IP1
              AND TRY_CONVERT(int, PARSENAME(E.IP, 3)) = @IP2
              AND TRY_CONVERT(int, PARSENAME(E.IP, 2)) = @IP3
              AND TRY_CONVERT(int, PARSENAME(E.IP, 1)) = @IP4
            UNION ALL
            /* Sólo choca un registro del control general que siga ACTIVO: uno
               dado de baja ya no usa la dirección y la lupa lo ofrece como
               libre, así que guardar el equipo no debe fallar por él. */
            SELECT NULL AS IdEquipo, COALESCE(I.Hostname, N'Dispositivo general') AS Hostname,
                   N'Control general' AS ClienteCodigo, Site.Nombre AS PisoNombre
            FROM dbo.InventarioGeneralIP I
            LEFT JOIN dbo.CatalogosInventarioIP Site ON Site.IdCatalogoIP = I.IdSite
            LEFT JOIN dbo.CatalogosInventarioIP Est
                   ON Est.IdCatalogoIP = I.IdEstado
                  AND Est.TipoCatalogo = 'Estado'
            WHERE UPPER(LTRIM(RTRIM(ISNULL(Est.Nombre, N'')))) = N'ACTIVO'
              /* Un alta "vacía" (sólo IP + Estado) no identifica ningún equipo:
                 no representa una dirección en uso, así que no debe impedir
                 guardar la IP que la lupa ofrece como libre. */
              AND (
                    NULLIF(LTRIM(RTRIM(I.Hostname)), N'') IS NOT NULL
                 OR NULLIF(LTRIM(RTRIM(I.MAC)), '') IS NOT NULL
                 OR NULLIF(LTRIM(RTRIM(I.Descripcion)), N'') IS NOT NULL
              )
              /* El registro actual tampoco choca consigo mismo: si el colector
                 reportó la misma máquina en el control general (mismo
                 hostname), ese renglón es el propio equipo que se está
                 editando, no un tercero. */
              AND NOT (
                    @IdExcluir IS NOT NULL
                AND NULLIF(LTRIM(RTRIM(ISNULL(I.Hostname, N''))), N'') IS NOT NULL
                AND UPPER(LTRIM(RTRIM(I.Hostname))) = UPPER(LTRIM(RTRIM(
                        ISNULL((SELECT TOP 1 E2.Hostname FROM dbo.Equipos E2
                                WHERE E2.IdEquipo = @IdExcluir), N''))))
              )
              AND TRY_CONVERT(int, PARSENAME(I.IP, 4)) = @IP1
              AND TRY_CONVERT(int, PARSENAME(I.IP, 3)) = @IP2
              AND TRY_CONVERT(int, PARSENAME(I.IP, 2)) = @IP3
              AND TRY_CONVERT(int, PARSENAME(I.IP, 1)) = @IP4
        ) Conflicto
    `;
    /* Los renglones del control general salen con IdEquipo = NULL, así que la
       exclusión por id sólo descartaba los de Equipos. Ahora el filtro va sobre
       el alias cuando ambos orígenes traen id, y las filas del control general
       ya vienen depuradas arriba por hostname. */
    if (idEquipoExcluir) {
        query += ' WHERE Conflicto.IdEquipo IS NULL OR Conflicto.IdEquipo <> @IdExcluir';
    }

    const r = await req.query(query);
    return r.recordset[0] || null;
}

/* =========================================================
   CONFLICTO EN LA TABLA MAESTRA (PROPIEDAD DE LA IP)
   La comprobación anterior miraba sólo los equipos de cliente y los
   registros del control general que estuvieran en Estado "Activo"; un
   registro general "Ocupado" se le colaba. Aquí se pregunta a la fuente
   única, así el alta de Equipos y la del control general aplican la MISMA
   regla: una dirección no vive en dos orígenes a la vez.
   ========================================================= */
async function conflictoEnMaestra(ip, idEquipo = null) {
    const duenio = await inventarioIPDB.duenioDeIP(ip, { idEquipo });
    if (!duenio || !duenio.ocupada) return null;
    return {
        ok: false,
        mensaje: duenio.mensaje,
        tipo: 'ip-duplicada',
        /* La pantalla pinta Hostname / ClienteCodigo / PisoNombre. */
        choque: {
            Hostname: duenio.Hostname || 'Dispositivo del control general',
            ClienteCodigo: duenio.ClienteCodigo || 'Control general',
            PisoNombre: duenio.PisoNombre || 'Sin piso'
        }
    };
}

/* =========================================================
   LISTAR IP ASIGNADAS EN UN SEGMENTO /24
   ========================================================= */
async function listarIPsAsignadasEnSegmento(segmento, idEquipoExcluir = null) {
    const detalle = await listarOcupacionSegmento(segmento, idEquipoExcluir);
    return detalle.map(registro => registro.IP);
}

/**
 * Igual que listarIPsAsignadasEnSegmento() pero con el dueño de cada IP, para
 * poder explicar en la lupa y en la importación pasiva POR QUÉ una dirección
 * del rango no se ofrece: un equipo concreto o un dispositivo del control
 * general, nunca "el rango" (el rango sólo reserva, no ocupa).
 */
async function listarOcupacionSegmento(segmento, idEquipoExcluir = null) {
    const octetos = String(segmento ?? '').split('.');
    const segmentoValido = octetos.length === 3 && octetos.every(octeto =>
        /^\d{1,3}$/.test(octeto) && Number(octeto) >= 0 && Number(octeto) <= 255
    );
    if (!segmentoValido) {
        throw new Error('El segmento debe tener el formato IPv4 de tres octetos.');
    }

    const pool = await getPool();
    const request = pool.request();
    const octetosNum = octetos.map(Number);
    request.input('IP1', sql.Int, octetosNum[0])
        .input('IP2', sql.Int, octetosNum[1])
        .input('IP3', sql.Int, octetosNum[2]);
    const excluir = Number.isInteger(Number(idEquipoExcluir)) && Number(idEquipoExcluir) > 0;
    if (excluir) request.input('IdEquipoExcluir', sql.Int, Number(idEquipoExcluir));

    /* Ocupado = en uso, no reservado. Cuenta cualquier equipo activo con IP
       capturada (estática o DHCP) y los registros del Control General de IP
       que siguen ACTIVOS; un registro dado de baja (Estado "Inactivo") ya no
       usa su dirección y la app misma lo muestra como libre, así que no debe
       bloquear la sugerencia. Pertenecer a un rango de cliente TAMPOCO ocupa
       la IP: el rango sólo la reserva para ese cliente, que es justo lo que
       se está consultando.
       El filtro por segmento se hace en el servidor con PARSENAME para no
       traer toda la tabla. */
    const resultado = await request.query(`
        SELECT Direcciones.IP, Direcciones.Hostname, Direcciones.ClienteCodigo,
               Direcciones.Origen
        FROM (
            SELECT E.IP,
                   COALESCE(NULLIF(LTRIM(RTRIM(E.Hostname)), ''), N'Equipo sin hostname') AS Hostname,
                   COALESCE(C.Codigo, N'') AS ClienteCodigo,
                   N'Equipo' AS Origen,
                   E.IdEquipo AS IdEquipo
            FROM dbo.Equipos E
            LEFT JOIN dbo.Clientes C ON C.IdCliente = E.IdCliente
            WHERE E.Activo = 1
              AND NULLIF(LTRIM(RTRIM(E.IP)), '') IS NOT NULL
              AND TRY_CONVERT(int, PARSENAME(E.IP, 4)) = @IP1
              AND TRY_CONVERT(int, PARSENAME(E.IP, 3)) = @IP2
              AND TRY_CONVERT(int, PARSENAME(E.IP, 2)) = @IP3
            UNION ALL
            SELECT I.IP,
                   COALESCE(NULLIF(LTRIM(RTRIM(I.Hostname)), ''), N'Dispositivo general') AS Hostname,
                   N'' AS ClienteCodigo,
                   N'Control general' AS Origen,
                   NULL AS IdEquipo
            FROM dbo.InventarioGeneralIP I
            LEFT JOIN dbo.CatalogosInventarioIP Est
                   ON Est.IdCatalogoIP = I.IdEstado
                  AND Est.TipoCatalogo = 'Estado'
            WHERE I.IP IS NOT NULL
              AND UPPER(LTRIM(RTRIM(ISNULL(Est.Nombre, N'')))) = N'ACTIVO'
              /* Un alta vacía (sólo IP + Estado) no identifica ningún equipo y
                 no representa una dirección en uso: no debe ocultar hosts
                 libres del rango. */
              AND (
                    NULLIF(LTRIM(RTRIM(I.Hostname)), N'') IS NOT NULL
                 OR NULLIF(LTRIM(RTRIM(I.MAC)), '') IS NOT NULL
                 OR NULLIF(LTRIM(RTRIM(I.Descripcion)), N'') IS NOT NULL
              )
              AND TRY_CONVERT(int, PARSENAME(I.IP, 4)) = @IP1
              AND TRY_CONVERT(int, PARSENAME(I.IP, 3)) = @IP2
              AND TRY_CONVERT(int, PARSENAME(I.IP, 2)) = @IP3
        ) Direcciones
        WHERE 1 = 1
        ${excluir ? 'AND (Direcciones.IdEquipo IS NULL OR Direcciones.IdEquipo <> @IdEquipoExcluir)' : ''}
    `);
    const prefijo = octetos.map(Number).join('.');
    const porIP = new Map();
    resultado.recordset.forEach(registro => {
        const partesIP = String(registro.IP ?? '').trim().split('.');
        const valida = partesIP.length === 4 &&
            partesIP.every(octeto => /^\d{1,3}$/.test(octeto) && Number(octeto) <= 255) &&
            partesIP.slice(0, 3).map(Number).join('.') === prefijo;
        if (!valida) return;
        const ip = partesIP.map(Number).join('.');
        /* Un equipo del inventario manda sobre el registro general: es el dato
           con el que se trabaja en la pantalla de equipos. */
        if (porIP.has(ip) && porIP.get(ip).Origen !== 'Control general') return;
        porIP.set(ip, {
            IP: ip,
            Hostname: String(registro.Hostname ?? '').trim(),
            ClienteCodigo: String(registro.ClienteCodigo ?? '').trim(),
            Origen: String(registro.Origen ?? '').trim()
        });
    });
    return [...porIP.values()];
}

/* =========================================================
   VERIFICAR HOSTNAME DUPLICADO
   ========================================================= */
async function verificarHostnameDuplicado(hostname, idEquipoExcluir = null) {
    if (!hostname) return null;
    const pool = await getPool();
    const req = pool.request().input('Hostname', sql.VarChar(50), hostname);

    let query = `
        SELECT E.IdEquipo, E.Hostname, C.Codigo AS ClienteCodigo, P.Nombre AS PisoNombre
        FROM Equipos E
        INNER JOIN Clientes C ON C.IdCliente = E.IdCliente
        LEFT JOIN  Pisos P    ON P.IdPiso = E.IdPiso
        WHERE E.Hostname = @Hostname
    `;
    if (idEquipoExcluir) {
        query += ' AND E.IdEquipo <> @IdExcluir';
        req.input('IdExcluir', sql.Int, idEquipoExcluir);
    }

    const r = await req.query(query);
    return r.recordset[0] || null;
}

/* =========================================================
   VALIDAR ACCESO CLIENTE -> PISO
   (solo aplica si hay piso seleccionado)
   ========================================================= */
async function validarAccesoPiso(pool, idPiso, idCliente) {
    if (!idPiso) return true; // DHCP o sin piso => no valida
    const acceso = await pool.request()
        .input('IdPiso',    sql.Int, idPiso)
        .input('IdCliente', sql.Int, idCliente)
        .query('SELECT 1 FROM PisoClientes WHERE IdPiso = @IdPiso AND IdCliente = @IdCliente');
    return acceso.recordset.length > 0;
}

/* =========================================================
   CREAR
   ========================================================= */
async function crear(datos) {
    try {
        const pool = await getPool();
        const {
            idCliente, idPiso, idRolEquipo, tipoIP, hostname,
            numeroHost, ip,
            mascara, puertaEnlace, dns1, dns2, usuarioAdmin, passwordAdmin
        } = datos;

        const esEstatica = tipoIP === 'Estatica';

        // Validar acceso cliente -> piso (solo si hay piso)
        const accesoOK = await validarAccesoPiso(pool, idPiso, idCliente);
        if (!accesoOK) {
            return { ok: false, mensaje: 'El cliente seleccionado no tiene acceso a ese piso.' };
        }

        // Solo validar IP duplicada en Estática
        if (esEstatica && ip) {
            const choque = await verificarIPDuplicada(ip);
            if (choque) {
                return {
                    ok: false,
                    mensaje: `La IP ${ip} ya está asignada al equipo ${choque.Hostname} (${choque.ClienteCodigo} - ${choque.PisoNombre}).`,
                    tipo: 'ip-duplicada',
                    choque
                };
            }
            /* Segunda pasada contra la tabla maestra: cubre los registros del
               control general que la consulta anterior no ve (por ejemplo uno
               en Estado "Ocupado"). */
            const enMaestra = await conflictoEnMaestra(ip);
            if (enMaestra) return enMaestra;
        }

        // Control por rango IP del cliente y perfil (heredado del catálogo de rangos)
        let rangoAsignado = null;
        if (esEstatica && ip) {
            const control = await rangosDB.validarIPEnRango(idCliente, idRolEquipo, ip);
            if (!control.ok) {
                return {
                    ok: false,
                    mensaje: control.mensaje,
                    tipo: 'ip-fuera-de-rango',
                    detalle: control
                };
            }
            rangoAsignado = control.rango ? control.rango.IdRangoIP : null;
        }

        // Hostname duplicado siempre
        const dupHost = await verificarHostnameDuplicado(hostname);
        if (dupHost) {
            return {
                ok: false,
                mensaje: `El hostname "${hostname}" ya está en uso por ${dupHost.ClienteCodigo} — ${dupHost.PisoNombre}.`,
                tipo: 'hostname-duplicado',
                choque: dupHost
            };
        }

        // Normalizar: en DHCP, red = null. Admin se guarda en ambos.
        const payload = {
            idCliente,
            idPiso:        idPiso || null,
            idRolEquipo,
            tipoIP,
            hostname,
            numeroHost:    esEstatica ? (numeroHost ?? null) : null,
            ip:            esEstatica ? (ip || null) : null,
            idRangoIP:     esEstatica ? (rangoAsignado || null) : null,
            mascara:       esEstatica ? (mascara || null) : null,
            puertaEnlace:  esEstatica ? (puertaEnlace || null) : null,
            dns1:          esEstatica ? (dns1 || null) : null,
            dns2:          esEstatica ? (dns2 || null) : null,
            usuarioAdmin:  usuarioAdmin || null,   // admin SIEMPRE se guarda
            passwordAdmin: passwordAdmin || null   // admin SIEMPRE se guarda
        };

        await pool.request()
            .input('IdCliente',     sql.Int, payload.idCliente)
            .input('IdPiso',        sql.Int, payload.idPiso)
            .input('IdRolEquipo',   sql.Int, payload.idRolEquipo)
            .input('TipoIP',        sql.VarChar(10), payload.tipoIP)
            .input('Hostname',      sql.VarChar(50), payload.hostname)
            .input('NumeroHost',    sql.Int, payload.numeroHost)
            .input('IP',            sql.VarChar(45), payload.ip)
            .input('IdRangoIP',     sql.Int, payload.idRangoIP)
            .input('Mascara',       sql.VarChar(45), payload.mascara)
            .input('PuertaEnlace',  sql.VarChar(45), payload.puertaEnlace)
            .input('DNS1',          sql.VarChar(45), payload.dns1)
            .input('DNS2',          sql.VarChar(45), payload.dns2)
            .input('UsuarioAdmin',  sql.NVarChar(100), payload.usuarioAdmin)
            .input('PasswordAdmin', sql.NVarChar(255), payload.passwordAdmin)
            .query(`INSERT INTO Equipos
                    (IdCliente, IdPiso, IdRolEquipo, TipoIP, Hostname, NumeroHost, IP, IdRangoIP,
                     Mascara, PuertaEnlace, DNS1, DNS2, UsuarioAdmin, PasswordAdmin)
                    VALUES
                    (@IdCliente, @IdPiso, @IdRolEquipo, @TipoIP, @Hostname, @NumeroHost, @IP, @IdRangoIP,
                     @Mascara, @PuertaEnlace, @DNS1, @DNS2, @UsuarioAdmin, @PasswordAdmin)`);

        return { ok: true, mensaje: 'Equipo creado correctamente.' };
    } catch (err) {
        if (err.number === 2627 || err.number === 2601) {
            return { ok: false, mensaje: 'Ya existe un equipo con esos datos únicos.' };
        }
        return { ok: false, mensaje: 'Error al crear equipo: ' + err.message };
    }
}

/* =========================================================
   ACTUALIZAR
   ========================================================= */
async function actualizar(id, datos) {
    try {
        const pool = await getPool();
        const {
            idCliente, idPiso, idRolEquipo, tipoIP, hostname,
            numeroHost, ip,
            mascara, puertaEnlace, dns1, dns2, usuarioAdmin, passwordAdmin, activo
        } = datos;

        const esEstatica = tipoIP === 'Estatica';

        const accesoOK = await validarAccesoPiso(pool, idPiso, idCliente);
        if (!accesoOK) {
            return { ok: false, mensaje: 'El cliente seleccionado no tiene acceso a ese piso.' };
        }

        if (esEstatica && ip) {
            const choque = await verificarIPDuplicada(ip, id);
            if (choque) {
                return {
                    ok: false,
                    mensaje: `La IP ${ip} ya está asignada al equipo ${choque.Hostname} (${choque.ClienteCodigo} - ${choque.PisoNombre}).`,
                    tipo: 'ip-duplicada',
                    choque
                };
            }
            /* Segunda pasada contra la tabla maestra. Se excluye este mismo
               equipo: editar un registro que ya compartía IP no falla. */
            const enMaestra = await conflictoEnMaestra(ip, id);
            if (enMaestra) return enMaestra;
        }

        // Control por rango IP del cliente y perfil (heredado del catálogo de rangos)
        let rangoAsignado = null;
        if (esEstatica && ip) {
            const control = await rangosDB.validarIPEnRango(idCliente, idRolEquipo, ip);
            if (!control.ok) {
                return {
                    ok: false,
                    mensaje: control.mensaje,
                    tipo: 'ip-fuera-de-rango',
                    detalle: control
                };
            }
            rangoAsignado = control.rango ? control.rango.IdRangoIP : null;
        }

        const dupHost = await verificarHostnameDuplicado(hostname, id);
        if (dupHost) {
            return {
                ok: false,
                mensaje: `El hostname "${hostname}" ya está en uso por ${dupHost.ClienteCodigo} — ${dupHost.PisoNombre}.`,
                tipo: 'hostname-duplicado',
                choque: dupHost
            };
        }

        const payload = {
            idCliente,
            idPiso:        idPiso || null,
            idRolEquipo,
            tipoIP,
            hostname,
            numeroHost:    esEstatica ? (numeroHost ?? null) : null,
            ip:            esEstatica ? (ip || null) : null,
            idRangoIP:     esEstatica ? (rangoAsignado || null) : null,
            mascara:       esEstatica ? (mascara || null) : null,
            puertaEnlace:  esEstatica ? (puertaEnlace || null) : null,
            dns1:          esEstatica ? (dns1 || null) : null,
            dns2:          esEstatica ? (dns2 || null) : null,
            usuarioAdmin:  usuarioAdmin || null,
            passwordAdmin: passwordAdmin || null,
            activo:        activo ? 1 : 0
        };

        const result = await pool.request()
            .input('IdEquipo',      sql.Int, id)
            .input('IdCliente',     sql.Int, payload.idCliente)
            .input('IdPiso',        sql.Int, payload.idPiso)
            .input('IdRolEquipo',   sql.Int, payload.idRolEquipo)
            .input('TipoIP',        sql.VarChar(10), payload.tipoIP)
            .input('Hostname',      sql.VarChar(50), payload.hostname)
            .input('NumeroHost',    sql.Int, payload.numeroHost)
            .input('IP',            sql.VarChar(45), payload.ip)
            .input('IdRangoIP',     sql.Int, payload.idRangoIP)
            .input('Mascara',       sql.VarChar(45), payload.mascara)
            .input('PuertaEnlace',  sql.VarChar(45), payload.puertaEnlace)
            .input('DNS1',          sql.VarChar(45), payload.dns1)
            .input('DNS2',          sql.VarChar(45), payload.dns2)
            .input('UsuarioAdmin',  sql.NVarChar(100), payload.usuarioAdmin)
            .input('PasswordAdmin', sql.NVarChar(255), payload.passwordAdmin)
            .input('Activo',        sql.Bit, payload.activo)
            .query(`UPDATE Equipos SET IdCliente = @IdCliente, IdPiso = @IdPiso,
                    IdRolEquipo = @IdRolEquipo, TipoIP = @TipoIP, Hostname = @Hostname,
                    NumeroHost = @NumeroHost, IP = @IP, IdRangoIP = @IdRangoIP,
                    Mascara = @Mascara, PuertaEnlace = @PuertaEnlace, DNS1 = @DNS1, DNS2 = @DNS2,
                    UsuarioAdmin = @UsuarioAdmin, PasswordAdmin = @PasswordAdmin, Activo = @Activo
                    WHERE IdEquipo = @IdEquipo`);

        if (result.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El equipo ya no existe.' };
        }

        return { ok: true, mensaje: 'Equipo actualizado correctamente.' };
    } catch (err) {
        if (err.number === 2627 || err.number === 2601) {
            return { ok: false, mensaje: 'Ya existe un equipo con esos datos únicos.' };
        }
        return { ok: false, mensaje: 'Error al actualizar equipo: ' + err.message };
    }
}

/*ENDPOINT */

async function obtenerPorId(idEquipo) {
    const pool = await getPool();
    const r = await pool.request()
        .input('IdEquipo', sql.Int, idEquipo)
        .query(`
            SELECT E.IdEquipo, E.Hostname, E.TipoIP, E.IP, E.IdCliente, E.IdPiso, E.IdRolEquipo,
                   E.Mascara, E.PuertaEnlace, E.DNS1, E.DNS2,
                   E.UsuarioAdmin, E.PasswordAdmin,
                   C.Codigo AS ClienteCodigo, C.Nombre AS ClienteNombre,
                   R.Codigo AS RolCodigo,
                   DA.Usuario AS NombreDominio,
                   DA.Descripcion AS UsuarioAdminDominio
            FROM Equipos E
            INNER JOIN RolesEquipo R ON R.IdRolEquipo = E.IdRolEquipo
            INNER JOIN Clientes C ON C.IdCliente = E.IdCliente
            OUTER APPLY (
                SELECT TOP (1) D.Usuario, D.Descripcion
                FROM dbo.DominiosAdmin D
                WHERE D.IdCliente = E.IdCliente
                  AND (D.Descripcion = E.UsuarioAdmin OR D.Usuario = E.UsuarioAdmin)
                ORDER BY CASE WHEN D.Descripcion = E.UsuarioAdmin THEN 0 ELSE 1 END, D.Usuario
            ) DA
            WHERE E.IdEquipo = @IdEquipo
        `);
    return r.recordset[0] || null;
}

/* =========================================================
   ELIMINAR
   ========================================================= */
async function eliminar(id) {
    const pool = await getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        await new sql.Request(tx)
            .input('IdEquipo', sql.Int, id)
            .query('DELETE FROM dbo.EscenarioPlanoFuturoUbicaciones WHERE IdEquipo = @IdEquipo');
        await new sql.Request(tx)
            .input('IdEquipo', sql.Int, id)
            .query('DELETE FROM dbo.EscenarioPlanoFuturoOriginal WHERE IdEquipo = @IdEquipo');
        await new sql.Request(tx)
            .input('IdEquipo', sql.Int, id)
            .query('DELETE FROM PlanoUbicaciones WHERE IdEquipo = @IdEquipo');

        /* El histórico del plano es auditoría: NO se borra, sólo se desvincula
           del equipo (IdEquipo es NULL-able). Sin esto la FK
           FK_Historicos_Equipos bloquea el borrado con el error 547 y un equipo
           que nunca se colocó en un plano ("sin ubicar") no se podía eliminar
           definitivamente aunque no tuviera ubicaciones. */
        await new sql.Request(tx)
            .input('IdEquipo', sql.Int, id)
            .query('UPDATE HistoricosPlano SET IdEquipo = NULL WHERE IdEquipo = @IdEquipo');

        const r = await new sql.Request(tx)
            .input('IdEquipo', sql.Int, id)
            .query('DELETE FROM Equipos WHERE IdEquipo = @IdEquipo');

        await tx.commit();

        if (r.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El equipo ya no existe.' };
        }

        return { ok: true, mensaje: 'Equipo eliminado correctamente.' };
    } catch (err) {
        await tx.rollback();
        if (err.number === 547) {
            return { ok: false, mensaje: 'No se puede eliminar: hay registros asociados.' };
        }
        return { ok: false, mensaje: 'Error al eliminar equipo: ' + err.message };
    }
}

module.exports = {
    listar, obtenerPorId, crear, actualizar, eliminar,
    verificarIPDuplicada, listarIPsAsignadasEnSegmento, listarOcupacionSegmento
};