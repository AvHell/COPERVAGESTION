/* =========================================================
   MÓDULO CELULARES — CAPA DE DATOS
   ---------------------------------------------------------
   Los teléfonos se capturan y administran exclusivamente en este módulo.

   Tablas propias (prefijo Celulares):
     CelularesEquipos      → ficha independiente del teléfono, su
                             asignación y bitácora de soft delete
     CelularesHistorial    → bitácora de cambios
     CelularesStockNumeros → un renglón por número/SIM (stock)
     CelularesNumerosMovimientos → traza de cada número
     CelularesCompanias / Coordinadores / Gerentes → catálogos propios

   Los catálogos organizacionales (usuarios asignados, puestos y carteras)
   son referencias compartidas; el inventario de equipos de Activo Fijo
   no participa en las operaciones de este módulo.

   Fuente de verdad del NÚMERO: dbo.CelularesStockNumeros. El número
   vigente del teléfono (CelularesEquipos.NoTelefono) se sincroniza con
   el stock de números.

   Fechas: TODO lo que escribe este módulo se sella en hora de México
   (UTC-6) calculada desde SYSUTCDATETIME(), no con GETDATE(), porque
   el reloj del servidor SQL no está en esa zona. Las fechas de tipo
   DATE (FechaAsignacion) se devuelven como 'YYYY-MM-DD' para que no
   se desfasen un día al convertirlas a Date.

   Soft delete: Activo = 0 (no se borra). La pestaña "Eliminados"
   permite restaurar o purgar de forma definitiva.
   Instalación del esquema: scripts/celulares-modulo.sql
   ========================================================= */
const { getPool, sql } = require('../../js/db/conexion');
const catalogosDB = require('./catalogos');

const TABLA       = 'CelularesEquipos';
const TABLA_HIST  = 'CelularesHistorial';
const TABLA_ACCESORIOS = 'CelularesEquiposAccesorios';
const TABLA_RESPONSIVAS = 'CelularesResponsivaVersiones';

/* Marca de tiempo en hora de México (UTC-6, sin horario de verano desde
   2022). Se calcula desde el UTC del servidor para no depender de la
   zona horaria configurada en SQL Server. */
const AHORA_MEXICO = 'DATEADD(HOUR, -6, SYSUTCDATETIME())';

/* Cada catálogo de equipo pertenece a Celulares y sus IDs corresponden a
   las claves foráneas de las tablas propias del módulo. */
const CATALOGOS = {
    marcas: {
        tabla: 'CelularesMarcas', pk: 'IdMarcaCelular', etiqueta: 'Marca',
        campoEquipo: 'IdMarcaCelular'
    },
    companias: {
        tabla: 'CelularesCompanias', pk: 'IdCompaniaCelular', etiqueta: 'Compañía',
        campoEquipo: 'IdCompaniaCelular'
    },
    coordinadores: {
        tabla: 'CelularesCoordinadores', pk: 'IdCoordinadorCelular', etiqueta: 'Coordinador',
        campoEquipo: 'IdCoordinadorCelular'
    },
    gerentes: {
        tabla: 'CelularesGerentes', pk: 'IdGerenteCelular', etiqueta: 'Gerente',
        campoEquipo: 'IdGerenteCelular'
    },
    modelos: {
        tabla: 'CelularesModelos', pk: 'IdModeloCelular', etiqueta: 'Modelo',
        campoEquipo: 'IdModeloCelular'
    },
    sistemasOperativos: {
        tabla: 'CelularesSistemasOperativos', pk: 'IdSistemaOperativoCelular',
        etiqueta: 'Sistema Operativo', campoEquipo: 'IdSistemaOperativoCelular'
    },
    accesorios: {
        tabla: 'CelularesAccesorios', pk: 'IdAccesorioCelular',
        etiqueta: 'Accesorio', tablaUso: TABLA_ACCESORIOS,
        campoUso: 'IdAccesorioCelular'
    }
};

/* Campos que se comparan para escribir el historial. `alias` es el
   nombre que trae el modelo de lectura (ya con nombres, no Ids). */
const CAMPOS_CONTROL = [
    { col: 'NombreTelefono',       alias: 'NombreTelefono',   etiqueta: 'Nombre Teléfono' },
    { col: 'IdModeloCelular',      alias: 'Modelo',           etiqueta: 'Modelo' },
    { col: 'IdSistemaOperativoCelular', alias: 'SistemaOperativo', etiqueta: 'Sistema Operativo' },
    { col: 'Accesorios',           alias: 'Accesorios',       etiqueta: 'Accesorios' },
    { col: 'IdMarcaCelular',       alias: 'Marca',            etiqueta: 'Marca' },
    { col: 'IMEI1',                alias: 'IMEI1',            etiqueta: 'IMEI 1' },
    { col: 'IMEI2',                alias: 'IMEI2',            etiqueta: 'IMEI 2' },
    { col: 'NoTelefono',           alias: 'NoTelefono',       etiqueta: 'No. Teléfono' },
    { col: 'IdCompaniaCelular',    alias: 'Compania',         etiqueta: 'Compañía' },
    { col: 'IdUsuarioAsignado',    alias: 'UsuarioAsignado',  etiqueta: 'Usuario Asignado' },
    { col: 'IdPuesto',             alias: 'Puesto',           etiqueta: 'Puesto' },
    { col: 'CorreoAsignado',       alias: 'CorreoAsignado',   etiqueta: 'Correo Asignado' },
    { col: 'IdCartera',            alias: 'Cartera',          etiqueta: 'Cartera' },
    { col: 'IdCoordinadorCelular', alias: 'Coordinador',      etiqueta: 'Coordinador' },
    { col: 'IdGerenteCelular',     alias: 'Gerente',          etiqueta: 'Gerente' },
    { col: 'NoTelefonoAnterior',   alias: 'NoTelefonoAnterior', etiqueta: 'No. Teléfono Anterior' },
    { col: 'IdUsuarioAsigno',      alias: 'Asigno',           etiqueta: 'Quién Asignó' },
    { col: 'FechaAsignacion',      alias: 'FechaAsignacion',  etiqueta: 'Fecha Asignación' },
    { col: 'LineaNueva',           alias: 'LineaNueva',       etiqueta: 'Línea Nueva' },
    { col: 'IdGestorCelular',      alias: 'GestorResponsiva', etiqueta: 'Gestor de responsiva' },
    { col: 'Observaciones',        alias: 'Observaciones',    etiqueta: 'Observaciones' }
];

/* Nombre completo del usuario del sistema, con NombreUsuario de respaldo. */
function nombreUsuarioSql(alias) {
    return `COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(${alias}.Nombres, ' ', ${alias}.Apellidos))), ''), ${alias}.NombreUsuario)`;
}

/* Columnas del modelo de lectura (una sola definición para todas las
   consultas del módulo). Los datos del teléfono salen de su propia ficha. */
function columnasEquipo() {
    return `
        e.IdCelular,
        e.NombreTelefono,
        e.IdModeloCelular,
        mo.Nombre AS Modelo,
        e.IdSistemaOperativoCelular,
        so.Nombre AS SistemaOperativo,
        ac.Accesorios,
        ac.IdAccesorios,
        e.IMEI1,
        e.IMEI2,
        e.NoTelefono,
        e.IdMarcaCelular,
        ma.Nombre  AS Marca,
        e.IdCompaniaCelular,
        co.Nombre  AS Compania,
        e.IdUsuarioAsignado,
        ua.Nombre AS UsuarioAsignado,
        e.IdPuesto,
        pue.Nombre AS Puesto,
        e.CorreoAsignado,
        e.IdCartera,
        car.Nombre AS Cartera,
        e.IdCoordinadorCelular,
        crd.Nombre AS Coordinador,
        e.IdGerenteCelular,
        ger.Nombre AS Gerente,
        e.NoTelefonoAnterior,
        e.IdUsuarioAsigno,
        ${nombreUsuarioSql('uq')} AS Asigno,
        e.IdGestorCelular,
        ${nombreUsuarioSql('gestor')} AS GestorResponsiva,
        e.RevisionResponsiva,
        /* DATE/DATETIME → texto: las fechas ya vienen en hora de México y
           no llevan zona. Si se devolvieran como Date, el renderer las
           interpretaría como hora local del equipo y las volvería a
           desplazar (6 h). Con texto se formatean por regex, sin desfase. */
        CONVERT(varchar(10), e.FechaAsignacion, 23) AS FechaAsignacion,
        e.LineaNueva,
        e.Observaciones,
        e.Activo,
        CONVERT(varchar(19), e.FechaAlta,         120) AS FechaAlta,
        CONVERT(varchar(19), e.FechaModificacion, 120) AS FechaModificacion,
        CONVERT(varchar(19), e.FechaBaja,         120) AS FechaBaja,
        e.MotivoBaja,
        CASE WHEN e.IdUsuarioAsignado IS NULL THEN N'Disponible' ELSE N'Asignado' END AS EstadoAsignacion,
        CASE WHEN e.IdUsuarioAsignado IS NULL THEN N'No requerida'
             WHEN e.IdGestorCelular IS NULL THEN N'Pendiente de gestor'
             WHEN rv.IdVersionResponsiva IS NULL THEN N'Pendiente de firma'
             ELSE N'Firmada' END AS EstadoResponsiva,
        rv.IdVersionResponsiva,
        rv.NumeroVersion AS VersionResponsiva,
        CONVERT(varchar(19), rv.FechaCarga, 120) AS FechaResponsiva,
        totalResp.Total AS TotalResponsivas`;
}

const JOINS = `
        LEFT JOIN dbo.CelularesModelos mo ON mo.IdModeloCelular = e.IdModeloCelular
        LEFT JOIN dbo.CelularesSistemasOperativos so
            ON so.IdSistemaOperativoCelular = e.IdSistemaOperativoCelular
        LEFT JOIN dbo.CelularesMarcas       ma  ON ma.IdMarcaCelular       = e.IdMarcaCelular
        LEFT JOIN dbo.CelularesCompanias     co  ON co.IdCompaniaCelular    = e.IdCompaniaCelular
        LEFT JOIN dbo.CelularesCoordinadores crd ON crd.IdCoordinadorCelular = e.IdCoordinadorCelular
        LEFT JOIN dbo.CelularesGerentes      ger ON ger.IdGerenteCelular    = e.IdGerenteCelular
        LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
        LEFT JOIN dbo.ActivoFijoPuestos      pue ON pue.IdPuesto         = e.IdPuesto
        LEFT JOIN dbo.Usuarios               uq  ON uq.IdUsuario            = e.IdUsuarioAsigno
        LEFT JOIN dbo.Usuarios               gestor ON gestor.IdUsuario      = e.IdGestorCelular
        LEFT JOIN dbo.ActivoFijoCarteras     car ON car.IdCartera           = e.IdCartera
        OUTER APPLY (
            SELECT
                STUFF((
                    SELECT N', ' + a.Nombre
                    FROM dbo.${TABLA_ACCESORIOS} ea
                    INNER JOIN dbo.CelularesAccesorios a
                        ON a.IdAccesorioCelular = ea.IdAccesorioCelular
                    WHERE ea.IdCelular = e.IdCelular
                    ORDER BY a.Nombre
                    FOR XML PATH(''), TYPE
                ).value('.', 'nvarchar(max)'), 1, 2, N'') AS Accesorios,
                STUFF((
                    SELECT N',' + CONVERT(nvarchar(12), ea.IdAccesorioCelular)
                    FROM dbo.${TABLA_ACCESORIOS} ea
                    WHERE ea.IdCelular = e.IdCelular
                    ORDER BY ea.IdAccesorioCelular
                    FOR XML PATH(''), TYPE
                ).value('.', 'nvarchar(max)'), 1, 1, N'') AS IdAccesorios
        ) ac
        OUTER APPLY (
            SELECT TOP (1) r.IdVersionResponsiva, r.NumeroVersion, r.FechaCarga
            FROM dbo.${TABLA_RESPONSIVAS} r
            WHERE r.IdCelular = e.IdCelular
              AND r.IdUsuarioAsignado = e.IdUsuarioAsignado
              AND r.RevisionResponsiva = e.RevisionResponsiva
            ORDER BY r.NumeroVersion DESC
        ) rv
        OUTER APPLY (
            SELECT COUNT(*) AS Total
            FROM dbo.${TABLA_RESPONSIVAS} r
            WHERE r.IdCelular = e.IdCelular
        ) totalResp`;

/* =========================================================
   GUARDA DE ESQUEMA
   ========================================================= */
async function requerirEsquema() {
    const existe = await catalogosDB.tablaExiste(TABLA);
    if (!existe) {
        throw new Error(
            'El módulo de Celulares todavía no está instalado en la base de datos. ' +
            'Ejecuta scripts/celulares-modulo.sql.'
        );
    }

    const pool = await getPool();
    const esquema = await pool.request().query(`
        SELECT
            CASE WHEN OBJECT_ID(N'dbo.CelularesModelos', N'U') IS NOT NULL THEN 1 ELSE 0 END AS Modelos,
            CASE WHEN OBJECT_ID(N'dbo.CelularesSistemasOperativos', N'U') IS NOT NULL THEN 1 ELSE 0 END AS Sistemas,
            CASE WHEN OBJECT_ID(N'dbo.CelularesAccesorios', N'U') IS NOT NULL THEN 1 ELSE 0 END AS Accesorios,
            CASE WHEN OBJECT_ID(N'dbo.${TABLA_ACCESORIOS}', N'U') IS NOT NULL THEN 1 ELSE 0 END AS RelacionAccesorios,
            CASE WHEN OBJECT_ID(N'dbo.${TABLA_RESPONSIVAS}', N'U') IS NOT NULL THEN 1 ELSE 0 END AS Responsivas,
            CASE WHEN COL_LENGTH(N'dbo.${TABLA}', N'IdModeloCelular') IS NOT NULL
                   AND COL_LENGTH(N'dbo.${TABLA}', N'IdSistemaOperativoCelular') IS NOT NULL
                   AND COL_LENGTH(N'dbo.${TABLA}', N'IdGestorCelular') IS NOT NULL
                   AND COL_LENGTH(N'dbo.${TABLA}', N'RevisionResponsiva') IS NOT NULL
                 THEN 1 ELSE 0 END AS Columnas
    `);
    const actualizado = Object.values(esquema.recordset[0]).every(Boolean);
    if (!actualizado) {
        throw new Error(
            'La base de datos de Celulares requiere la migración scripts/celulares-flujo-responsiva.sql.'
        );
    }
}

/* =========================================================
   LISTAR
   filtros: { soloEliminados, busqueda }
   ========================================================= */
async function listar(filtros = {}) {
    await requerirEsquema();
    const pool = await getPool();
    const request = pool.request();

    const where = [filtros.soloEliminados ? 'e.Activo = 0' : 'e.Activo = 1'];

    const busqueda = String(filtros.busqueda || '').trim();
    if (busqueda) {
        where.push(`(
            e.NombreTelefono LIKE @Q OR e.NoTelefono LIKE @Q
            OR e.IMEI1 LIKE @Q OR e.IMEI2 LIKE @Q
            OR e.CorreoAsignado LIKE @Q
            OR ua.Nombre LIKE @Q OR pue.Nombre LIKE @Q
            OR car.Nombre LIKE @Q OR ma.Nombre LIKE @Q OR co.Nombre LIKE @Q
            OR crd.Nombre LIKE @Q OR ger.Nombre LIKE @Q
        )`);
        request.input('Q', sql.NVarChar(160), `%${busqueda}%`);
    }

    const r = await request.query(`
        SELECT ${columnasEquipo()}
        FROM dbo.${TABLA} e
        ${JOINS}
        WHERE ${where.join(' AND ')}
        ORDER BY car.Nombre, ma.Nombre, e.NombreTelefono, e.NoTelefono
    `);
    return r.recordset;
}

/* =========================================================
   OBTENER
   ========================================================= */
async function obtener(id) {
    await requerirEsquema();
    const pool = await getPool();
    const r = await pool.request()
        .input('Id', sql.Int, id)
        .query(`
            SELECT ${columnasEquipo()}
            FROM dbo.${TABLA} e
            ${JOINS}
            WHERE e.IdCelular = @Id
        `);
    const equipo = r.recordset[0] ?? null;
    if (!equipo) return null;

    equipo.IdAccesorios = equipo.IdAccesorios
        ? equipo.IdAccesorios.split(',').map(Number).filter(Number.isInteger)
        : [];
    return equipo;
}

/* =========================================================
   VALIDACIONES
   ========================================================= */
function texto(valor) {
    const v = String(valor ?? '').trim();
    return v === '' ? null : v;
}

/* Los números telefónicos son de 10 dígitos: se guardan sólo los dígitos
   (el usuario a veces pega "55 6482 1227" o "55-6482-1227"). */
const RE_TELEFONO = /^\d{10}$/;

function numeroTelefono(valor) {
    const digitos = String(valor ?? '').replace(/\D/g, '');
    return digitos === '' ? null : digitos;
}

function bitNullable(valor) {
    if (valor === true || valor === 1 || valor === '1') return true;
    if (valor === false || valor === 0 || valor === '0') return false;
    return null;
}

function normalizarIds(ids) {
    if (!Array.isArray(ids)) return [];
    return [...new Set(ids.map(Number).filter(id => Number.isInteger(id) && id > 0))].sort((a, b) => a - b);
}

/* Copia de los datos con los números ya normalizados: así la validación,
   la búsqueda de duplicados y el INSERT trabajan con el mismo valor. */
function normalizarDatos(datos = {}) {
    return {
        ...datos,
        NoTelefono:         numeroTelefono(datos.NoTelefono),
        NoTelefonoAnterior: numeroTelefono(datos.NoTelefonoAnterior),
        IdModeloCelular: Number(datos.IdModeloCelular) || null,
        IdSistemaOperativoCelular: Number(datos.IdSistemaOperativoCelular) || null,
        IdGestorCelular: Number(datos.IdGestorCelular) || null,
        IdAccesorios: normalizarIds(datos.IdAccesorios),
        LineaNueva: bitNullable(datos.LineaNueva)
    };
}

/* Valida IMEI y número entre los teléfonos del módulo, incluidos los
   registros eliminados para no reasignar una línea o equipo histórico. */
async function validarDuplicados(pool, datos, idExcluir = null) {
    const imeis = [...new Set([texto(datos.IMEI1), texto(datos.IMEI2)].filter(Boolean))];

    for (const imei of imeis) {
        const dup = await pool.request()
            .input('IMEI', sql.NVarChar(100), imei)
            .input('IdExcluir', sql.Int, idExcluir)
            .query(`
                SELECT TOP 1 IdCelular, NombreTelefono
                FROM dbo.${TABLA}
                WHERE (IMEI1 = @IMEI OR IMEI2 = @IMEI)
                  AND (@IdExcluir IS NULL OR IdCelular <> @IdExcluir)
            `);
        if (dup.recordset.length > 0) {
            return `El IMEI "${imei}" ya está registrado en otro teléfono.` +
                (dup.recordset[0].NombreTelefono
                    ? ` (${dup.recordset[0].NombreTelefono}).`
                    : '');
        }
    }

    const telefono = numeroTelefono(datos.NoTelefono);
    if (telefono) {
        const dup = await pool.request()
            .input('Numero', sql.NVarChar(30), telefono)
            .input('IdExcluir', sql.Int, idExcluir)
            .query(`
                SELECT TOP 1 NombreTelefono
                FROM dbo.${TABLA}
                WHERE NoTelefono = @Numero
                  AND (@IdExcluir IS NULL OR IdCelular <> @IdExcluir)
            `);
        if (dup.recordset.length > 0) {
            return `El número ${telefono} ya está asignado al teléfono "${dup.recordset[0].NombreTelefono}".`;
        }
    }

    return null;
}

function validarRequeridos(datos) {
    if (!texto(datos.NombreTelefono)) return 'El nombre del teléfono es obligatorio.';
    if (!datos.IdPuesto) return 'El puesto del responsable es obligatorio.';
    if (datos.LineaNueva === null) return 'Indica si la línea telefónica es nueva.';
    if (datos.IdUsuarioAsignado && !datos.IdGestorCelular) {
        return 'Selecciona al gestor responsable de la responsiva.';
    }

    const tel = texto(datos.NoTelefono);
    if (tel && !RE_TELEFONO.test(tel)) {
        return 'El número de teléfono debe tener exactamente 10 dígitos (sólo números).';
    }

    const anterior = texto(datos.NoTelefonoAnterior);
    if (anterior && !RE_TELEFONO.test(anterior)) {
        return 'El número de teléfono anterior debe tener exactamente 10 dígitos (sólo números).';
    }

    return null;
}

async function guardarAccesorios(tx, idCelular, ids) {
    await new sql.Request(tx)
        .input('IdCelular', sql.Int, idCelular)
        .query(`DELETE FROM dbo.${TABLA_ACCESORIOS} WHERE IdCelular = @IdCelular`);

    for (const idAccesorio of normalizarIds(ids)) {
        await new sql.Request(tx)
            .input('IdCelular', sql.Int, idCelular)
            .input('IdAccesorio', sql.Int, idAccesorio)
            .query(`
                INSERT INTO dbo.${TABLA_ACCESORIOS} (IdCelular, IdAccesorioCelular)
                VALUES (@IdCelular, @IdAccesorio)
            `);
    }
}

/* =========================================================
   HISTORIAL
   ========================================================= */
function valorTexto(valor) {
    if (valor === null || valor === undefined) return '';
    if (valor instanceof Date && !isNaN(valor.getTime())) {
        return valor.toISOString().slice(0, 10);
    }
    if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
    return String(valor).trim();
}

/* Nombre completo del usuario del sistema que hace el movimiento.
   Se resuelve SIEMPRE en el servidor para que el historial no dependa
   de lo que mande el cliente. */
async function nombreUsuarioSistema(pool, idUsuario) {
    if (!idUsuario) return null;
    const u = await pool.request()
        .input('IdUsuario', sql.Int, idUsuario)
        .query(`SELECT TOP 1 ${nombreUsuarioSql('u')} AS Nombre
                FROM dbo.Usuarios u WHERE u.IdUsuario = @IdUsuario`);
    return u.recordset[0]?.Nombre ?? null;
}

async function registrarHistorial(idCelular, antes, despues, idUsuario) {
    if (!antes || !despues) return;

    const cambios = [];
    for (const campo of CAMPOS_CONTROL) {
        const a = valorTexto(antes[campo.alias]);
        const d = valorTexto(despues[campo.alias]);
        if (a === d) continue;
        cambios.push({ campo: campo.etiqueta, antes: a, despues: d });
    }
    if (cambios.length === 0) return;

    const pool = await getPool();
    const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);

    for (const cambio of cambios) {
        await pool.request()
            .input('IdCelular',    sql.Int, idCelular)
            .input('IdUsuario',    sql.Int, idUsuario ?? null)
            .input('Usuario',      sql.NVarChar(150), nombreUsuario)
            .input('Campo',        sql.NVarChar(100), cambio.campo)
            .input('ValorAntes',   sql.NVarChar(400), cambio.antes || null)
            .input('ValorDespues', sql.NVarChar(400), cambio.despues || null)
            .query(`
                INSERT INTO dbo.${TABLA_HIST}
                    (IdCelular, Fecha, IdUsuario, Usuario, Campo, ValorAntes, ValorDespues)
                VALUES (@IdCelular, ${AHORA_MEXICO}, @IdUsuario, @Usuario, @Campo, @ValorAntes, @ValorDespues)
            `);
    }
}

async function historial(idCelular, limite = 300) {
    await requerirEsquema();
    const pool = await getPool();
    const r = await pool.request()
        .input('IdCelular', sql.Int, idCelular)
        .input('Limite',    sql.Int, limite)
        .query(`
            SELECT TOP (@Limite)
                   h.IdHistorialCelular,
                   /* Texto ya en hora de México: el renderer y el PDF lo
                      formatean por regex, sin conversión de zona horaria. */
                   CONVERT(varchar(19), h.Fecha, 120) AS Fecha,
                   h.Campo,
                   COALESCE(NULLIF(LTRIM(RTRIM(h.Usuario)), ''), ${nombreUsuarioSql('hu')}) AS Usuario,
                   h.ValorAntes, h.ValorDespues
            FROM dbo.${TABLA_HIST} h
            LEFT JOIN dbo.Usuarios hu ON hu.IdUsuario = h.IdUsuario
            WHERE h.IdCelular = @IdCelular
            ORDER BY h.Fecha DESC, h.IdHistorialCelular DESC
        `);
    return r.recordset;
}

/* =========================================================
   CREAR
   ========================================================= */
async function crear(datos = {}, idUsuario) {
    try {
        await requerirEsquema();

        const limpios = normalizarDatos(datos);
        const falta = validarRequeridos(limpios);
        if (falta) return { ok: false, mensaje: falta };

        const pool = await getPool();
        const duplicado = await validarDuplicados(pool, limpios);
        if (duplicado) return { ok: false, mensaje: duplicado };

        const tx = new sql.Transaction(pool);
        await tx.begin();
        let idCelular;
        try {
            const r = await new sql.Request(tx)
                .input('NombreTelefono',     sql.NVarChar(150),  texto(limpios.NombreTelefono))
                .input('IdMarcaCelular',     sql.Int,            limpios.IdMarcaCelular || null)
                .input('IdModeloCelular',    sql.Int,            limpios.IdModeloCelular)
                .input('IdSistemaOperativoCelular', sql.Int,     limpios.IdSistemaOperativoCelular)
                .input('IMEI1',              sql.NVarChar(50),   texto(limpios.IMEI1))
                .input('IMEI2',              sql.NVarChar(50),   texto(limpios.IMEI2))
                .input('NoTelefono',         sql.NVarChar(30),   limpios.NoTelefono)
                .input('IdCompaniaCelular',  sql.Int,            limpios.IdCompaniaCelular || null)
                .input('IdUsuarioAsignado',  sql.Int,            limpios.IdUsuarioAsignado || null)
                .input('IdPuesto',           sql.Int,            limpios.IdPuesto || null)
                .input('CorreoAsignado',     sql.NVarChar(200),  texto(limpios.CorreoAsignado))
                .input('IdCartera',          sql.Int,            limpios.IdCartera || null)
                .input('IdCoordinadorCelular', sql.Int,          limpios.IdCoordinadorCelular || null)
                .input('IdGerenteCelular',   sql.Int,            limpios.IdGerenteCelular || null)
                .input('IdGestorCelular',    sql.Int,            limpios.IdGestorCelular)
                .input('NoTelefonoAnterior', sql.NVarChar(30),   limpios.NoTelefonoAnterior)
                .input('IdUsuarioAsigno',    sql.Int,            idUsuario ?? null)
                .input('FechaAsignacion',    sql.Date,           limpios.FechaAsignacion || null)
                .input('LineaNueva',         sql.Bit,            limpios.LineaNueva ? 1 : 0)
                .input('Observaciones',      sql.NVarChar(1000), texto(limpios.Observaciones))
                .input('IdUsuarioAlta',      sql.Int,            idUsuario ?? null)
                .query(`
                    INSERT INTO dbo.${TABLA} (
                        NombreTelefono, IdMarcaCelular, IdModeloCelular, IdSistemaOperativoCelular,
                        IMEI1, IMEI2, NoTelefono,
                        IdCompaniaCelular, IdUsuarioAsignado, IdPuesto, CorreoAsignado, IdCartera,
                        IdCoordinadorCelular, IdGerenteCelular, IdGestorCelular, NoTelefonoAnterior,
                        IdUsuarioAsigno, FechaAsignacion, LineaNueva, RevisionResponsiva,
                        Observaciones, Activo, IdUsuarioAlta, FechaAlta
                    ) VALUES (
                        @NombreTelefono, @IdMarcaCelular, @IdModeloCelular, @IdSistemaOperativoCelular,
                        @IMEI1, @IMEI2, @NoTelefono,
                        @IdCompaniaCelular, @IdUsuarioAsignado, @IdPuesto, @CorreoAsignado, @IdCartera,
                        @IdCoordinadorCelular, @IdGerenteCelular, @IdGestorCelular, @NoTelefonoAnterior,
                        @IdUsuarioAsigno, @FechaAsignacion, @LineaNueva, 1,
                        @Observaciones, 1, @IdUsuarioAlta, ${AHORA_MEXICO}
                    );
                    SELECT CAST(SCOPE_IDENTITY() AS INT) AS IdCelular;
                `);

            idCelular = r.recordset[0].IdCelular;
            await guardarAccesorios(tx, idCelular, limpios.IdAccesorios);
            await tx.commit();
        } catch (error) {
            await tx.rollback();
            throw error;
        }

        const nuevo = await obtener(idCelular);
        if (nuevo) {
            /* El alta también se registra con el nombre del usuario del
               sistema (antes quedaba en NULL y la tabla salía vacía). */
            const nombreAlta = await nombreUsuarioSistema(pool, idUsuario);
            await pool.request()
                .input('IdCelular', sql.Int, idCelular)
                .input('IdUsuario', sql.Int, idUsuario ?? null)
                .input('Usuario',   sql.NVarChar(150), nombreAlta)
                .input('Campo',     sql.NVarChar(100), 'Alta del teléfono')
                .input('Despues',   sql.NVarChar(400), nuevo.NombreTelefono)
                .query(`
                    INSERT INTO dbo.${TABLA_HIST}
                        (IdCelular, Fecha, IdUsuario, Usuario, Campo, ValorDespues)
                    VALUES (@IdCelular, ${AHORA_MEXICO}, @IdUsuario, @Usuario, @Campo, @Despues)
                `);

            await asegurarStockAsignado(pool, {
                numero:       limpios.NoTelefono,
                idCompania:   limpios.IdCompaniaCelular,
                idCelular,
                idUsuario,
                nombreUsuario: nombreAlta
            });
        }

        return {
            ok: true,
            mensaje: 'Teléfono agregado correctamente.',
            id: idCelular
        };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: 'El IMEI o el número ya está registrado en otro teléfono.' };
        }
        return { ok: false, mensaje: 'Error al agregar el teléfono: ' + err.message };
    }
}

/* =========================================================
   ACTUALIZAR
   ========================================================= */
async function actualizar(id, datos, idUsuario) {
    try {
        await requerirEsquema();

        /* Sólo dígitos en los números telefónicos (10 de longitud). */
        const limpios = normalizarDatos(datos);

        const falta = validarRequeridos(limpios);
        if (falta) return { ok: false, mensaje: falta };

        const antes = await obtener(id);
        if (!antes) return { ok: false, mensaje: 'El teléfono ya no existe.' };

        const pool = await getPool();
        const dup = await validarDuplicados(pool, limpios, id);
        if (dup) return { ok: false, mensaje: dup };

        /* ¿Cambió el responsable? Sólo en la reasignación se reescribe
           quién asignó; el resto de las ediciones conserva al autor
           original. */
        const asignoCambia =
            Number(limpios.IdUsuarioAsignado ?? 0) !== Number(antes.IdUsuarioAsignado ?? 0);

        const accesoriosAntes = normalizarIds(antes.IdAccesorios);
        const accesoriosDespues = normalizarIds(limpios.IdAccesorios);
        const camposResponsiva = [
            ['NombreTelefono', limpios.NombreTelefono],
            ['IdMarcaCelular', limpios.IdMarcaCelular],
            ['IdModeloCelular', limpios.IdModeloCelular],
            ['IdSistemaOperativoCelular', limpios.IdSistemaOperativoCelular],
            ['IMEI1', limpios.IMEI1],
            ['IMEI2', limpios.IMEI2],
            ['NoTelefono', limpios.NoTelefono],
            ['IdCompaniaCelular', limpios.IdCompaniaCelular],
            ['IdUsuarioAsignado', limpios.IdUsuarioAsignado],
            ['IdPuesto', limpios.IdPuesto],
            ['CorreoAsignado', limpios.CorreoAsignado],
            ['IdCartera', limpios.IdCartera],
            ['IdCoordinadorCelular', limpios.IdCoordinadorCelular],
            ['IdGerenteCelular', limpios.IdGerenteCelular],
            ['LineaNueva', limpios.LineaNueva],
            ['FechaAsignacion', limpios.FechaAsignacion],
            ['Observaciones', limpios.Observaciones]
        ];
        const invalidarResponsiva = camposResponsiva.some(([campo, valor]) =>
            valorTexto(antes[campo]) !== valorTexto(valor)
        ) || accesoriosAntes.join(',') !== accesoriosDespues.join(',');

        const tx = new sql.Transaction(pool);
        await tx.begin();
        let r;
        try {
        r = await new sql.Request(tx)
            .input('Id',                 sql.Int,            id)
            .input('NombreTelefono',     sql.NVarChar(150),  texto(limpios.NombreTelefono))
            .input('IdMarcaCelular',     sql.Int,            limpios.IdMarcaCelular || null)
            .input('IdModeloCelular',    sql.Int,            limpios.IdModeloCelular)
            .input('IdSistemaOperativoCelular', sql.Int,     limpios.IdSistemaOperativoCelular)
            .input('IMEI1',              sql.NVarChar(50),   texto(limpios.IMEI1))
            .input('IMEI2',              sql.NVarChar(50),   texto(limpios.IMEI2))
            .input('NoTelefono',         sql.NVarChar(30),   limpios.NoTelefono)
            .input('IdCompaniaCelular',  sql.Int,            limpios.IdCompaniaCelular || null)
            .input('IdUsuarioAsignado',  sql.Int,            limpios.IdUsuarioAsignado || null)
            .input('IdPuesto',           sql.Int,            limpios.IdPuesto || null)
            .input('CorreoAsignado',     sql.NVarChar(200),  texto(limpios.CorreoAsignado))
            .input('IdCartera',          sql.Int,            limpios.IdCartera || null)
            .input('IdCoordinadorCelular', sql.Int,          limpios.IdCoordinadorCelular || null)
            .input('IdGerenteCelular',   sql.Int,            limpios.IdGerenteCelular || null)
            .input('IdGestorCelular',    sql.Int,            limpios.IdGestorCelular)
            .input('NoTelefonoAnterior', sql.NVarChar(30),   limpios.NoTelefonoAnterior)
            /* Quién asignó siempre es el usuario del sistema: sólo cambia
               cuando el teléfono cambia de usuario asignado (reasignación). */
            .input('IdUsuarioAsigno',    sql.Int,            asignoCambia
                ? (idUsuario ?? null)
                : (antes.IdUsuarioAsigno ?? null))
            .input('FechaAsignacion',    sql.Date,           limpios.FechaAsignacion || null)
            .input('LineaNueva',         sql.Bit,            limpios.LineaNueva ? 1 : 0)
            .input('InvalidarResponsiva', sql.Bit,           invalidarResponsiva ? 1 : 0)
            .input('Observaciones',      sql.NVarChar(1000), texto(limpios.Observaciones))
            .input('IdUsuarioMod',       sql.Int,            idUsuario ?? null)
            .query(`
                UPDATE dbo.${TABLA} SET
                    NombreTelefono        = @NombreTelefono,
                    IdMarcaCelular        = @IdMarcaCelular,
                    IdModeloCelular       = @IdModeloCelular,
                    IdSistemaOperativoCelular = @IdSistemaOperativoCelular,
                    IMEI1                 = @IMEI1,
                    IMEI2                 = @IMEI2,
                    NoTelefono            = @NoTelefono,
                    IdCompaniaCelular     = @IdCompaniaCelular,
                    IdUsuarioAsignado     = @IdUsuarioAsignado,
                    IdPuesto              = @IdPuesto,
                    CorreoAsignado        = @CorreoAsignado,
                    IdCartera             = @IdCartera,
                    IdCoordinadorCelular  = @IdCoordinadorCelular,
                    IdGerenteCelular      = @IdGerenteCelular,
                    IdGestorCelular       = @IdGestorCelular,
                    NoTelefonoAnterior    = @NoTelefonoAnterior,
                    IdUsuarioAsigno       = @IdUsuarioAsigno,
                    FechaAsignacion       = @FechaAsignacion,
                    LineaNueva            = @LineaNueva,
                    RevisionResponsiva    = RevisionResponsiva +
                        CASE WHEN @InvalidarResponsiva = 1 THEN 1 ELSE 0 END,
                    Observaciones         = @Observaciones,
                    IdUsuarioModificacion = @IdUsuarioMod,
                    FechaModificacion     = ${AHORA_MEXICO}
                WHERE IdCelular = @Id
            `);
            if (r.rowsAffected[0] > 0) {
                await guardarAccesorios(tx, id, accesoriosDespues);
            }
            await tx.commit();
        } catch (error) {
            await tx.rollback();
            throw error;
        }

        if (r.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El teléfono ya no existe.' };
        }

        const despues = await obtener(id);
        await registrarHistorial(id, antes, despues, idUsuario);

        /* El stock sigue al teléfono: si el número se cambió desde el
           formulario, el anterior regresa al stock disponible y el nuevo
           queda asignado (con su movimiento registrado). */
        const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);
        const numeroAntes   = texto(antes.NoTelefono);
        const numeroDespues = texto(despues?.NoTelefono);

        if (numeroAntes && numeroAntes !== numeroDespues) {
            await liberarNumeroDeTelefono(pool, {
                numero: numeroAntes,
                idCelular: id,
                idUsuario,
                equipoOrigen: antes,
                nombreUsuario,
                motivo: 'Número anterior reemplazado desde la edición del teléfono'
            });
        }
        if (numeroDespues) {
            await asegurarStockAsignado(pool, {
                numero:       numeroDespues,
                idCompania:   despues?.IdCompaniaCelular,
                idCelular:    id,
                idUsuario,
                nombreUsuario
            });
        }

        return { ok: true, mensaje: 'Teléfono actualizado correctamente.' };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: 'Ya existe otro teléfono con ese IMEI.' };
        }
        return { ok: false, mensaje: 'Error al actualizar el teléfono: ' + err.message };
    }
}

/* =========================================================
   SOFT DELETE / RESTAURAR / PURGAR
   ========================================================= */
async function eliminar(id, idUsuario, motivo = null) {
    try {
        await requerirEsquema();
        const pool = await getPool();
        const r = await pool.request()
            .input('Id',       sql.Int, id)
            .input('IdUsuario', sql.Int, idUsuario ?? null)
            .input('Motivo',   sql.NVarChar(400), texto(motivo))
            .query(`
                UPDATE dbo.${TABLA}
                SET Activo = 0,
                    IdUsuarioBaja = @IdUsuario,
                    FechaBaja = ${AHORA_MEXICO},
                    MotivoBaja = @Motivo
                WHERE IdCelular = @Id AND Activo = 1
            `);
        if (r.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El teléfono ya no existe o ya estaba eliminado.' };
        }
        return { ok: true, mensaje: 'Teléfono enviado a Eliminados. Puedes restaurarlo.' };
    } catch (err) {
        return { ok: false, mensaje: 'Error al eliminar el teléfono: ' + err.message };
    }
}

async function restaurar(id, idUsuario) {
    try {
        await requerirEsquema();
        const actual = await obtener(id);
        if (!actual) return { ok: false, mensaje: 'El teléfono ya no existe.' };
        if (actual.Activo) return { ok: false, mensaje: 'El teléfono no está en Eliminados.' };

        const pool = await getPool();
        const duplicado = await validarDuplicados(pool, actual, id);
        if (duplicado) return { ok: false, mensaje: `No se puede restaurar: ${duplicado}` };

        const r = await pool.request()
            .input('Id',        sql.Int, id)
            .input('IdUsuario', sql.Int, idUsuario ?? null)
            .query(`
                UPDATE dbo.${TABLA}
                SET Activo = 1,
                    IdUsuarioBaja = NULL,
                    FechaBaja = NULL,
                    MotivoBaja = NULL,
                    IdUsuarioModificacion = @IdUsuario,
                    FechaModificacion = ${AHORA_MEXICO}
                WHERE IdCelular = @Id AND Activo = 0
            `);
        if (r.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El teléfono no está en Eliminados.' };
        }
        await asegurarStockAsignado(pool, {
            numero: actual.NoTelefono,
            idCompania: actual.IdCompaniaCelular,
            idCelular: id,
            idUsuario,
            nombreUsuario: await nombreUsuarioSistema(pool, idUsuario)
        });
        return { ok: true, mensaje: 'Teléfono restaurado correctamente.' };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: 'No se puede restaurar: su IMEI ya está en uso por otro teléfono activo.' };
        }
        return { ok: false, mensaje: 'Error al restaurar el teléfono: ' + err.message };
    }
}

async function eliminarDefinitivo(id, idUsuario) {
    try {
        await requerirEsquema();
        const actual = await obtener(id);
        if (!actual) return { ok: false, mensaje: 'El teléfono ya no existe.' };
        if (actual.Activo) {
            return {
                ok: false,
                mensaje: 'Primero elimina el teléfono (soft delete). Sólo los eliminados se pueden borrar definitivamente.'
            };
        }

        const pool = await getPool();

        /* Antes de borrar: los chips que traía regresan al stock disponible
           (el número es físico y debe seguir existiendo con su traza). */
        if (await stockEnBD()) {
            const chips = await pool.request()
                .input('Id', sql.Int, id)
                .query(`SELECT IdStockNumero, NoTelefono
                        FROM dbo.${TABLA_STOCK} WHERE IdCelular = @Id`);
            const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);
            for (const chip of chips.recordset) {
                await liberarNumeroDeTelefono(pool, {
                    numero: chip.NoTelefono,
                    idCelular: id,
                    idUsuario,
                    nombreUsuario,
                    motivo: 'Teléfono eliminado definitivamente'
                });
            }
        }

        /* El historial se borra en cascada con el equipo. */
        const r = await pool.request()
            .input('Id', sql.Int, id)
            .query(`DELETE FROM dbo.${TABLA} WHERE IdCelular = @Id AND Activo = 0`);

        if (r.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El teléfono ya no existe.' };
        }
        console.log(`🗑️  Celular #${id} eliminado definitivamente` +
            (idUsuario ? ` por el usuario ${idUsuario}` : ''));
        return { ok: true, mensaje: 'Teléfono eliminado definitivamente junto con su historial.' };
    } catch (err) {
        if (err.number === 547) {
            return { ok: false, mensaje: 'No se puede eliminar: hay registros asociados.' };
        }
        return { ok: false, mensaje: 'Error al eliminar definitivamente: ' + err.message };
    }
}

/* =========================================================
   INVENTARIO DE NÚMEROS (segunda pestaña)
   ---------------------------------------------------------
   Misma fuente que el listado, pero sólo teléfonos activos y con
   número, ordenados por cartera → asesor.
   ========================================================= */
async function inventarioNumeros(filtros = {}) {
    await requerirEsquema();
    const pool = await getPool();
    const request = pool.request();

    const where = ['e.Activo = 1', "ISNULL(e.NoTelefono, '') <> ''"];

    const busqueda = String(filtros.busqueda || '').trim();
    if (busqueda) {
        /* El asesor sale del catálogo ActivoFijoUsuariosAsignados, que
           sólo tiene la columna Nombre (no Nombres/Apellidos). */
        where.push(`(
            e.NoTelefono LIKE @Q OR e.IMEI1 LIKE @Q OR e.IMEI2 LIKE @Q
            OR ua.Nombre LIKE @Q OR pue.Nombre LIKE @Q
            OR e.CorreoAsignado LIKE @Q OR car.Nombre LIKE @Q
        )`);
        request.input('Q', sql.NVarChar(160), `%${busqueda}%`);
    }
    if (filtros.idCartera) {
        where.push('e.IdCartera = @IdCartera');
        request.input('IdCartera', sql.Int, filtros.idCartera);
    }
    /* Filtros por compañía y por asesor: los usa el inventario cuando se
       quiere ver sólo un operador o la cartera de una persona. */
    if (filtros.idCompania) {
        where.push('e.IdCompaniaCelular = @IdCompania');
        request.input('IdCompania', sql.Int, filtros.idCompania);
    }
    if (filtros.idUsuarioAsignado) {
        where.push('e.IdUsuarioAsignado = @IdUsuarioAsignado');
        request.input('IdUsuarioAsignado', sql.Int, filtros.idUsuarioAsignado);
    }

    const r = await request.query(`
        SELECT ${columnasEquipo()}, N'Asignado' AS EstadoNumero
        FROM dbo.${TABLA} e
        ${JOINS}
        WHERE ${where.join(' AND ')}
        ORDER BY car.Nombre, ua.Nombre, e.NoTelefono
    `);
    return r.recordset;
}

/* =========================================================
   STOCK DE NÚMEROS (CHIPS) Y TRAZABILIDAD
   ---------------------------------------------------------
   Un chip puede existir SIN teléfono: se captura por lote y queda
   como "Disponible" hasta que se asigna. Estados:

     Disponible → en stock, listo para asignarse
     Asignado   → vive en un teléfono (IdCelular)
     Baja       → baja definitiva, ya no se puede usar

   Cada movimiento (Alta, Asignación, Cambio, Reingreso, Baja) se
   guarda en CelularesNumerosMovimientos con el teléfono, asesor y
   cartera de ORIGEN y DESTINO congelados: así se puede rastrear de
   dónde salió un número aunque después cambie de dueño.
   ========================================================= */
const TABLA_STOCK = 'CelularesStockNumeros';
const TABLA_MOV   = 'CelularesNumerosMovimientos';
const ESTADOS_STOCK = { DISPONIBLE: 'Disponible', ASIGNADO: 'Asignado', BAJA: 'Baja' };

/* El stock entra en una migración posterior al módulo: si todavía no
   está instalado, el resto del módulo debe seguir funcionando igual. */
let _stockInstalado = null;
async function stockEnBD() {
    if (_stockInstalado === null) {
        try { _stockInstalado = await catalogosDB.tablaExiste(TABLA_STOCK); }
        catch (_) { _stockInstalado = false; }
    }
    return _stockInstalado;
}

async function requerirEsquemaStock() {
    if (await stockEnBD()) return;
    throw new Error(
        'El stock de números todavía no está instalado en la base de datos. ' +
        'Ejecuta scripts/celulares-modulo.sql.'
    );
}

/* Teléfono + asesor + cartera: se congelan en cada movimiento para que la
   traza siga siendo legible si después cambian o se eliminan. */
async function datosAsignacion(pool, idCelular) {
    if (!idCelular) return null;
    const r = await pool.request()
        .input('Id', sql.Int, idCelular)
        .query(`
            SELECT e.IdCelular, e.NoTelefono, e.NombreTelefono,
                   e.IdUsuarioAsignado, ua.Nombre AS UsuarioAsignado,
                   e.IdCartera, car.Nombre AS Cartera
            FROM dbo.${TABLA} e
            LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
            LEFT JOIN dbo.ActivoFijoCarteras car ON car.IdCartera = e.IdCartera
            WHERE e.IdCelular = @Id
        `);
    return r.recordset[0] ?? null;
}

/* `runner` puede ser el pool o una transacción: así el movimiento entra en
   la misma transacción que el cambio (o se revierte con ella). */
async function registrarMovimiento(runner, m = {}) {
    const req = new sql.Request(runner);
    await req
        .input('IdStockNumero',            sql.Int,           m.IdStockNumero ?? null)
        .input('NoTelefono',               sql.NVarChar(30),   texto(m.NoTelefono))
        .input('Accion',                   sql.NVarChar(20),   texto(m.Accion) || 'Alta')
        .input('IdCelularOrigen',          sql.Int,           m.IdCelularOrigen ?? null)
        .input('NombreCelularOrigen',      sql.NVarChar(150),  texto(m.NombreCelularOrigen))
        .input('IdUsuarioAsignadoOrigen',  sql.Int,           m.IdUsuarioAsignadoOrigen ?? null)
        .input('UsuarioOrigen',            sql.NVarChar(150),  texto(m.UsuarioOrigen))
        .input('IdCarteraOrigen',          sql.Int,           m.IdCarteraOrigen ?? null)
        .input('CarteraOrigen',            sql.NVarChar(150),  texto(m.CarteraOrigen))
        .input('IdCelularDestino',         sql.Int,           m.IdCelularDestino ?? null)
        .input('NombreCelularDestino',     sql.NVarChar(150),  texto(m.NombreCelularDestino))
        .input('IdUsuarioAsignadoDestino', sql.Int,           m.IdUsuarioAsignadoDestino ?? null)
        .input('UsuarioDestino',           sql.NVarChar(150),  texto(m.UsuarioDestino))
        .input('IdCarteraDestino',         sql.Int,           m.IdCarteraDestino ?? null)
        .input('CarteraDestino',           sql.NVarChar(150),  texto(m.CarteraDestino))
        .input('Motivo',                   sql.NVarChar(400),  texto(m.Motivo))
        .input('IdUsuario',                sql.Int,           m.IdUsuario ?? null)
        .input('Usuario',                  sql.NVarChar(150),  texto(m.Usuario))
        .query(`
            INSERT INTO dbo.${TABLA_MOV} (
                IdStockNumero, NoTelefono, Accion,
                IdCelularOrigen, NombreCelularOrigen, IdUsuarioAsignadoOrigen, UsuarioOrigen,
                IdCarteraOrigen, CarteraOrigen,
                IdCelularDestino, NombreCelularDestino, IdUsuarioAsignadoDestino, UsuarioDestino,
                IdCarteraDestino, CarteraDestino,
                Motivo, IdUsuario, Usuario, Fecha
            ) VALUES (
                @IdStockNumero, @NoTelefono, @Accion,
                @IdCelularOrigen, @NombreCelularOrigen, @IdUsuarioAsignadoOrigen, @UsuarioOrigen,
                @IdCarteraOrigen, @CarteraOrigen,
                @IdCelularDestino, @NombreCelularDestino, @IdUsuarioAsignadoDestino, @UsuarioDestino,
                @IdCarteraDestino, @CarteraDestino,
                @Motivo, @IdUsuario, @Usuario, ${AHORA_MEXICO}
            )
        `);
}

/* Texto corto con los números que no se pudieron capturar. */
function resumenOmitidos(omitidos = []) {
    if (omitidos.length === 0) return '';
    return ' Omitidos: ' + omitidos.map(o => `${o.numero} (${o.motivo})`).join('; ') + '.';
}

/* Deja el número del teléfono como "Asignado" en el stock, creando el
   renglón si se capturó directo en el formulario. Nunca interrumpe el
   alta/edición del teléfono: si el stock no está instalado o falla, sólo
   se avisa en consola. */
async function asegurarStockAsignado(pool, opciones = {}) {
    const numero = numeroTelefono(opciones.numero);
    if (!numero) return;
    try {
        if (!(await stockEnBD())) return;
        const { idCelular, idCompania, idUsuario, nombreUsuario } = opciones;
        const equipo = opciones.equipoOrigen || await datosAsignacion(pool, idCelular);

        const encontrado = await pool.request()
            .input('Numero', sql.NVarChar(30), numero)
            .query(`SELECT TOP 1 IdStockNumero, Estado, IdCelular
                    FROM dbo.${TABLA_STOCK} WHERE NoTelefono = @Numero`);
        const fila = encontrado.recordset[0];

        let idStock = fila?.IdStockNumero ?? null;

        if (!fila) {
            const ins = await pool.request()
                .input('Numero',      sql.NVarChar(30),   numero)
                .input('IdCompania',  sql.Int,            idCompania || null)
                .input('IdCelular',   sql.Int,            idCelular)
                .input('IdUsuario',   sql.Int,            idUsuario ?? null)
                .query(`
                    INSERT INTO dbo.${TABLA_STOCK}
                        (NoTelefono, IdCompaniaCelular, Estado, IdCelular, Observaciones,
                         IdUsuarioAlta, FechaAlta)
                    OUTPUT INSERTED.IdStockNumero AS Id
                    VALUES (@Numero, @IdCompania, N'Asignado', @IdCelular,
                            N'Registrado desde el alta del teléfono', @IdUsuario, ${AHORA_MEXICO})
                `);
            idStock = ins.recordset[0].Id;
        } else {
            /* Ya estaba asignado a este mismo teléfono: no hay nada que hacer. */
            if (fila.Estado === ESTADOS_STOCK.ASIGNADO && Number(fila.IdCelular) === Number(idCelular)) return;
            await pool.request()
                .input('Id',         sql.Int,  idStock)
                .input('IdCelular',  sql.Int,  idCelular)
                .input('IdCompania', sql.Int,  idCompania || null)
                .input('IdUsuario',  sql.Int,  idUsuario ?? null)
                .query(`
                    UPDATE dbo.${TABLA_STOCK}
                    SET Estado = N'Asignado',
                        IdCelular = @IdCelular,
                        IdCompaniaCelular = COALESCE(@IdCompania, IdCompaniaCelular),
                        IdUsuarioModificacion = @IdUsuario,
                        FechaModificacion = ${AHORA_MEXICO},
                        IdUsuarioBaja = NULL,
                        FechaBaja = NULL,
                        MotivoBaja = NULL
                    WHERE IdStockNumero = @Id
                `);
        }

        await registrarMovimiento(pool, {
            IdStockNumero:            idStock,
            NoTelefono:               numero,
            Accion:                   'Asignacion',
            IdCelularDestino:         idCelular,
            NombreCelularDestino:     equipo?.NombreTelefono ?? null,
            IdUsuarioAsignadoDestino: equipo?.IdUsuarioAsignado ?? null,
            UsuarioDestino:           equipo?.UsuarioAsignado ?? null,
            IdCarteraDestino:         equipo?.IdCartera ?? null,
            CarteraDestino:           equipo?.Cartera ?? null,
            Motivo:                   'Número asignado al teléfono',
            IdUsuario:                idUsuario ?? null,
            Usuario:                  nombreUsuario ?? null
        });
    } catch (err) {
        console.warn('⚠️  No se pudo sincronizar el stock del número:', err.message);
    }
}

/* Saca el número del teléfono: lo deja "Disponible" (reciclable) o "Baja".
   Se usa al editar el número desde el formulario y al purgar un teléfono. */
async function liberarNumeroDeTelefono(pool, opciones = {}) {
    const numero = numeroTelefono(opciones.numero);
    if (!numero) return;
    try {
        if (!(await stockEnBD())) return;
        const { idCelular, idUsuario, nombreUsuario, motivo } = opciones;
        const aBaja = opciones.destino === ESTADOS_STOCK.BAJA;
        const equipo = opciones.equipoOrigen || await datosAsignacion(pool, idCelular);

        const encontrado = await pool.request()
            .input('Numero', sql.NVarChar(30), numero)
            .query(`SELECT TOP 1 IdStockNumero, Estado FROM dbo.${TABLA_STOCK} WHERE NoTelefono = @Numero`);
        const fila = encontrado.recordset[0];
        if (!fila) return;

        if (aBaja) {
            await pool.request()
                .input('Id',        sql.Int,           fila.IdStockNumero)
                .input('IdUsuario', sql.Int,           idUsuario ?? null)
                .input('Motivo',    sql.NVarChar(400),  texto(motivo))
                .query(`
                    UPDATE dbo.${TABLA_STOCK}
                    SET Estado = N'Baja', IdCelular = NULL,
                        IdUsuarioBaja = @IdUsuario, FechaBaja = ${AHORA_MEXICO}, MotivoBaja = @Motivo,
                        IdUsuarioModificacion = @IdUsuario, FechaModificacion = ${AHORA_MEXICO}
                    WHERE IdStockNumero = @Id
                `);
        } else {
            await pool.request()
                .input('Id',        sql.Int, fila.IdStockNumero)
                .input('IdUsuario', sql.Int, idUsuario ?? null)
                .query(`
                    UPDATE dbo.${TABLA_STOCK}
                    SET Estado = N'Disponible', IdCelular = NULL,
                        IdUsuarioModificacion = @IdUsuario, FechaModificacion = ${AHORA_MEXICO}
                    WHERE IdStockNumero = @Id
                `);
        }

        await registrarMovimiento(pool, {
            IdStockNumero:            fila.IdStockNumero,
            NoTelefono:               numero,
            Accion:                   aBaja ? 'Baja' : 'Reingreso',
            IdCelularOrigen:          idCelular,
            NombreCelularOrigen:      equipo?.NombreTelefono ?? null,
            IdUsuarioAsignadoOrigen:  equipo?.IdUsuarioAsignado ?? null,
            UsuarioOrigen:            equipo?.UsuarioAsignado ?? null,
            IdCarteraOrigen:          equipo?.IdCartera ?? null,
            CarteraOrigen:            equipo?.Cartera ?? null,
            Motivo:                   texto(motivo) ||
                (aBaja ? 'Baja definitiva del número' : 'Regresa al stock disponible'),
            IdUsuario:                idUsuario ?? null,
            Usuario:                  nombreUsuario ?? null
        });
    } catch (err) {
        console.warn('⚠️  No se pudo liberar el número del stock:', err.message);
    }
}

/* =========================================================
   STOCK: LISTAR
   filtros: { estado, idCompania, idCartera, idUsuarioAsignado, busqueda }
   ========================================================= */
async function listarStock(filtros = {}) {
    await requerirEsquemaStock();
    const pool = await getPool();
    const request = pool.request();

    /* Por omisión sólo lo disponible: es lo que se puede asignar. */
    const estado = texto(filtros.estado) || ESTADOS_STOCK.DISPONIBLE;
    const where = [];
    if (estado !== 'Todos') {
        where.push('s.Estado = @Estado');
        request.input('Estado', sql.NVarChar(20), estado);
    }

    if (filtros.idCompania) {
        where.push('s.IdCompaniaCelular = @IdCompania');
        request.input('IdCompania', sql.Int, filtros.idCompania);
    }
    if (filtros.idCartera) {
        where.push('e.IdCartera = @IdCartera');
        request.input('IdCartera', sql.Int, filtros.idCartera);
    }
    if (filtros.idUsuarioAsignado) {
        where.push('e.IdUsuarioAsignado = @IdUsuarioAsignado');
        request.input('IdUsuarioAsignado', sql.Int, filtros.idUsuarioAsignado);
    }

    const busqueda = String(filtros.busqueda || '').trim();
    if (busqueda) {
        where.push(`(
            s.NoTelefono LIKE @Q OR co.Nombre LIKE @Q
            OR e.NombreTelefono LIKE @Q OR e.IMEI1 LIKE @Q OR e.IMEI2 LIKE @Q
            OR ua.Nombre LIKE @Q OR car.Nombre LIKE @Q
            OR s.Observaciones LIKE @Q
        )`);
        request.input('Q', sql.NVarChar(160), `%${busqueda}%`);
    }

    const r = await request.query(`
        SELECT s.IdStockNumero,
               s.NoTelefono,
               s.IdCompaniaCelular,
               co.Nombre AS Compania,
               s.Estado,
               s.IdCelular,
               e.NombreTelefono,
               e.IMEI1,
               e.IdUsuarioAsignado,
               ua.Nombre AS UsuarioAsignado,
               e.IdCartera,
               car.Nombre AS Cartera,
               s.Observaciones,
               /* Texto en hora de México, igual que el resto del módulo. */
               CONVERT(varchar(19), s.FechaAlta,   120) AS FechaAlta,
               CONVERT(varchar(19), s.FechaBaja,   120) AS FechaBaja,
               s.MotivoBaja
        FROM dbo.${TABLA_STOCK} s
        LEFT JOIN dbo.CelularesCompanias           co  ON co.IdCompaniaCelular    = s.IdCompaniaCelular
        LEFT JOIN dbo.${TABLA}                     e   ON e.IdCelular             = s.IdCelular
        LEFT JOIN dbo.ActivoFijoUsuariosAsignados  ua  ON ua.IdUsuarioAsignado     = e.IdUsuarioAsignado
        LEFT JOIN dbo.ActivoFijoCarteras           car ON car.IdCartera            = e.IdCartera
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY s.NoTelefono
    `);
    return r.recordset;
}

/* =========================================================
   STOCK: ALTA POR LOTE
   datos: { numeros: '5512345678, 5512345679' | [...], idCompaniaCelular, observaciones }
   ========================================================= */
async function altaNumeros(datos = {}, idUsuario) {
    try {
        await requerirEsquemaStock();

        const idCompania = datos.idCompaniaCelular ? Number(datos.idCompaniaCelular) : null;
        if (!idCompania) {
            return { ok: false, mensaje: 'Selecciona la compañía de los números que vas a capturar.' };
        }

        /* Acepta una lista separada por comas, espacios, punto y coma o saltos
           de línea (pegar desde Excel). */
        const crudos = Array.isArray(datos.numeros)
            ? datos.numeros
            : String(datos.numeros ?? '').split(/[\s,;|/]+/);

        const vistos   = new Set();
        const validos  = [];
        const omitidos = [];

        for (const crudo of crudos) {
            const numero = numeroTelefono(crudo);
            if (!numero) continue;
            if (vistos.has(numero)) {
                omitidos.push({ numero, motivo: 'repetido en la misma captura' });
                continue;
            }
            vistos.add(numero);
            if (!RE_TELEFONO.test(numero)) {
                omitidos.push({ numero, motivo: 'debe tener 10 dígitos' });
                continue;
            }
            validos.push(numero);
        }

        if (validos.length === 0) {
            return {
                ok: false,
                mensaje: 'No hay números válidos para agregar. Captura números de 10 dígitos.' +
                    resumenOmitidos(omitidos),
                omitidos
            };
        }

        const pool = await getPool();
        const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);
        const agregados = [];

        for (const numero of validos) {
            /* ¿Ya vive en un teléfono? (activo o eliminado, da igual: el
               número es físico y no puede estar en dos lados). */
            const enEquipo = await pool.request()
                .input('Numero', sql.NVarChar(30), numero)
                .query(`SELECT TOP 1 NombreTelefono FROM dbo.${TABLA} WHERE NoTelefono = @Numero`);
            if (enEquipo.recordset.length > 0) {
                omitidos.push({
                    numero,
                    motivo: `ya está en el teléfono "${enEquipo.recordset[0].NombreTelefono}"`
                });
                continue;
            }

            const enStock = await pool.request()
                .input('Numero', sql.NVarChar(30), numero)
                .query(`SELECT TOP 1 IdStockNumero, Estado
                        FROM dbo.${TABLA_STOCK} WHERE NoTelefono = @Numero`);
            const fila = enStock.recordset[0];

            if (fila && fila.Estado !== ESTADOS_STOCK.BAJA) {
                omitidos.push({
                    numero,
                    motivo: fila.Estado === ESTADOS_STOCK.ASIGNADO
                        ? 'ya está asignado a un teléfono'
                        : 'ya está en el stock'
                });
                continue;
            }

            if (fila) {
                /* Estaba dado de baja: se reingresa al stock. */
                await pool.request()
                    .input('Id',            sql.Int,            fila.IdStockNumero)
                    .input('IdCompania',    sql.Int,            idCompania)
                    .input('Observaciones', sql.NVarChar(1000),  texto(datos.observaciones))
                    .input('IdUsuario',     sql.Int,            idUsuario ?? null)
                    .query(`
                        UPDATE dbo.${TABLA_STOCK}
                        SET Estado = N'Disponible',
                            IdCelular = NULL,
                            IdCompaniaCelular = @IdCompania,
                            Observaciones = COALESCE(@Observaciones, Observaciones),
                            IdUsuarioModificacion = @IdUsuario,
                            FechaModificacion = ${AHORA_MEXICO},
                            IdUsuarioBaja = NULL, FechaBaja = NULL, MotivoBaja = NULL
                        WHERE IdStockNumero = @Id
                    `);
                await registrarMovimiento(pool, {
                    IdStockNumero: fila.IdStockNumero,
                    NoTelefono:    numero,
                    Accion:        'Reingreso',
                    Motivo:        'Reingreso al stock (estaba dado de baja)',
                    IdUsuario:     idUsuario ?? null,
                    Usuario:       nombreUsuario
                });
            } else {
                const ins = await pool.request()
                    .input('Numero',        sql.NVarChar(30),    numero)
                    .input('IdCompania',    sql.Int,            idCompania)
                    .input('Observaciones', sql.NVarChar(1000),  texto(datos.observaciones))
                    .input('IdUsuario',     sql.Int,            idUsuario ?? null)
                    .query(`
                        INSERT INTO dbo.${TABLA_STOCK}
                            (NoTelefono, IdCompaniaCelular, Estado, IdCelular, Observaciones,
                             IdUsuarioAlta, FechaAlta)
                        OUTPUT INSERTED.IdStockNumero AS Id
                        VALUES (@Numero, @IdCompania, N'Disponible', NULL, @Observaciones,
                                @IdUsuario, ${AHORA_MEXICO})
                    `);
                await registrarMovimiento(pool, {
                    IdStockNumero: ins.recordset[0].Id,
                    NoTelefono:    numero,
                    Accion:        'Alta',
                    Motivo:        texto(datos.observaciones),
                    IdUsuario:     idUsuario ?? null,
                    Usuario:       nombreUsuario
                });
            }

            agregados.push(numero);
        }

        if (agregados.length === 0) {
            return {
                ok: false,
                mensaje: 'No se agregó ningún número.' + resumenOmitidos(omitidos),
                omitidos
            };
        }

        return {
            ok: true,
            agregados: agregados.length,
            numeros: agregados,
            omitidos,
            mensaje: `${agregados.length} número(s) agregado(s) al stock.` + resumenOmitidos(omitidos)
        };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: 'Alguno de los números ya existe en el stock.' };
        }
        return { ok: false, mensaje: 'Error al agregar los números: ' + err.message };
    }
}

/* =========================================================
   STOCK: BAJA DEFINITIVA DE UN NÚMERO DISPONIBLE
   ========================================================= */
async function bajaNumero(datos = {}, idUsuario) {
    try {
        await requerirEsquemaStock();
        const idStockNumero = Number(datos.idStockNumero);
        const motivo = texto(datos.motivo);
        if (!idStockNumero) return { ok: false, mensaje: 'No se indicó el número de stock.' };
        if (!motivo) return { ok: false, mensaje: 'El motivo de la baja es obligatorio.' };

        const pool = await getPool();
        const encontrado = await pool.request()
            .input('Id', sql.Int, idStockNumero)
            .query(`SELECT TOP 1 IdStockNumero, NoTelefono, Estado
                    FROM dbo.${TABLA_STOCK} WHERE IdStockNumero = @Id`);
        const fila = encontrado.recordset[0];
        if (!fila) return { ok: false, mensaje: 'El número ya no está en el stock.' };
        if (fila.Estado === ESTADOS_STOCK.BAJA) {
            return { ok: false, mensaje: `El número ${fila.NoTelefono} ya está dado de baja.` };
        }
        if (fila.Estado === ESTADOS_STOCK.ASIGNADO) {
            return {
                ok: false,
                mensaje: `El número ${fila.NoTelefono} está asignado a un teléfono. ` +
                         'Usa "Cambiar número" para sacarlo del teléfono.'
            };
        }

        const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);
        await pool.request()
            .input('Id',        sql.Int,           idStockNumero)
            .input('IdUsuario', sql.Int,           idUsuario ?? null)
            .input('Motivo',    sql.NVarChar(400), motivo)
            .query(`
                UPDATE dbo.${TABLA_STOCK}
                SET Estado = N'Baja', IdCelular = NULL,
                    IdUsuarioBaja = @IdUsuario, FechaBaja = ${AHORA_MEXICO}, MotivoBaja = @Motivo,
                    IdUsuarioModificacion = @IdUsuario, FechaModificacion = ${AHORA_MEXICO}
                WHERE IdStockNumero = @Id
            `);

        await registrarMovimiento(pool, {
            IdStockNumero: idStockNumero,
            NoTelefono:    fila.NoTelefono,
            Accion:        'Baja',
            Motivo:        motivo,
            IdUsuario:     idUsuario ?? null,
            Usuario:       nombreUsuario
        });

        return { ok: true, mensaje: `El número ${fila.NoTelefono} quedó dado de baja definitiva.` };
    } catch (err) {
        return { ok: false, mensaje: 'Error al dar de baja el número: ' + err.message };
    }
}

/* =========================================================
   CAMBIO DE NÚMERO
   ---------------------------------------------------------
   datos: { idCelular, idStockNumero, destino: 'stock'|'baja', motivo }

   Todo va en una sola transacción:
     1. el número nuevo del stock pasa a "Asignado" a este teléfono
     2. el número anterior sale del teléfono: "Disponible" o "Baja"
     3. el teléfono estrena número y guarda el anterior
     4. se escriben DOS movimientos (el que entra y el que sale)
     5. después del commit se agrega al historial del teléfono
   ========================================================= */
async function cambiarNumero(datos = {}, idUsuario) {
    try {
        await requerirEsquemaStock();

        const idCelular      = Number(datos.idCelular);
        const idStockNumero  = Number(datos.idStockNumero);
        const destino        = datos.destino === ESTADOS_STOCK.BAJA ? ESTADOS_STOCK.BAJA : ESTADOS_STOCK.DISPONIBLE;
        const motivo         = texto(datos.motivo);

        if (!idCelular)     return { ok: false, mensaje: 'No se indicó el teléfono.' };
        if (!idStockNumero) return { ok: false, mensaje: 'Selecciona el número nuevo del stock disponible.' };

        const antes = await obtener(idCelular);
        if (!antes)          return { ok: false, mensaje: 'El teléfono ya no existe.' };
        if (!antes.Activo)   return { ok: false, mensaje: 'El teléfono está eliminado; restáuralo antes de cambiar el número.' };
        if (!antes.NoTelefono) return { ok: false, mensaje: 'El teléfono no tiene un número actual que reemplazar.' };

        const pool = await getPool();
        const nuevoRes = await pool.request()
            .input('Id', sql.Int, idStockNumero)
            .query(`SELECT TOP 1 IdStockNumero, NoTelefono,
                           s.Estado,
                           IdCompaniaCelular
                    FROM dbo.${TABLA_STOCK} s WHERE IdStockNumero = @Id`);
        const nuevo = nuevoRes.recordset[0];
        if (!nuevo) return { ok: false, mensaje: 'El número nuevo ya no está en el stock.' };
        if (nuevo.Estado !== ESTADOS_STOCK.DISPONIBLE) {
            return { ok: false, mensaje: `El número ${nuevo.NoTelefono} no está disponible (estado: ${nuevo.Estado}).` };
        }
        if (nuevo.NoTelefono === antes.NoTelefono) {
            return { ok: false, mensaje: 'El número nuevo es el mismo que ya tiene el teléfono.' };
        }

        /* Seguridad extra: que ningún otro teléfono lo tenga tomado. */
        const ocupado = await pool.request()
            .input('Numero',    sql.NVarChar(30), nuevo.NoTelefono)
            .input('IdCelular', sql.Int,          idCelular)
            .query(`SELECT TOP 1 NombreTelefono FROM dbo.${TABLA}
                    WHERE NoTelefono = @Numero AND IdCelular <> @IdCelular`);
        if (ocupado.recordset.length > 0) {
            return {
                ok: false,
                mensaje: `El número ${nuevo.NoTelefono} ya está asignado al teléfono ` +
                         `"${ocupado.recordset[0].NombreTelefono}".`
            };
        }

        const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);

        const tx = new sql.Transaction(pool);
        await tx.begin();
        let idStockViejo = null;
        try {
            /* 1) Número nuevo → asignado a este teléfono. */
            const asignacionNueva = await new sql.Request(tx)
                .input('Id',        sql.Int, idStockNumero)
                .input('IdCelular', sql.Int, idCelular)
                .input('IdUsuario', sql.Int, idUsuario ?? null)
                .query(`
                    UPDATE stockNuevo
                    SET Estado = N'Asignado', IdCelular = @IdCelular,
                        IdUsuarioModificacion = @IdUsuario, FechaModificacion = ${AHORA_MEXICO},
                        IdUsuarioBaja = NULL, FechaBaja = NULL, MotivoBaja = NULL
                    FROM dbo.${TABLA_STOCK} stockNuevo
                    WHERE stockNuevo.IdStockNumero = @Id
                      AND stockNuevo.Estado = N'Disponible'
                `);
            if (asignacionNueva.rowsAffected[0] !== 1) {
                throw new Error(`El número ${nuevo.NoTelefono} dejó de estar disponible o ya fue asignado a otro teléfono.`);
            }

            /* 2) Número anterior → disponible o baja definitiva. */
            const viejoRes = await new sql.Request(tx)
                .input('Numero', sql.NVarChar(30), antes.NoTelefono)
                .query(`SELECT TOP 1 IdStockNumero FROM dbo.${TABLA_STOCK} WHERE NoTelefono = @Numero`);
            idStockViejo = viejoRes.recordset[0]?.IdStockNumero ?? null;

            if (!idStockViejo) {
                const ins = await new sql.Request(tx)
                    .input('Numero',     sql.NVarChar(30),   antes.NoTelefono)
                    .input('IdCompania', sql.Int,            antes.IdCompaniaCelular || null)
                    .input('IdUsuario',  sql.Int,            idUsuario ?? null)
                    .query(`
                        INSERT INTO dbo.${TABLA_STOCK}
                            (NoTelefono, IdCompaniaCelular, Estado, IdCelular, Observaciones,
                             IdUsuarioAlta, FechaAlta)
                        OUTPUT INSERTED.IdStockNumero AS Id
                        VALUES (@Numero, @IdCompania, N'Disponible', NULL,
                                N'Registrado al cambiar el número del teléfono', @IdUsuario, ${AHORA_MEXICO})
                    `);
                idStockViejo = ins.recordset[0].Id;
            }

            if (destino === ESTADOS_STOCK.BAJA) {
                await new sql.Request(tx)
                    .input('Id',        sql.Int,           idStockViejo)
                    .input('IdUsuario', sql.Int,           idUsuario ?? null)
                    .input('Motivo',    sql.NVarChar(400), motivo)
                    .query(`
                        UPDATE dbo.${TABLA_STOCK}
                        SET Estado = N'Baja', IdCelular = NULL,
                            IdUsuarioBaja = @IdUsuario, FechaBaja = ${AHORA_MEXICO}, MotivoBaja = @Motivo,
                            IdUsuarioModificacion = @IdUsuario, FechaModificacion = ${AHORA_MEXICO}
                        WHERE IdStockNumero = @Id
                    `);
            } else {
                await new sql.Request(tx)
                    .input('Id',        sql.Int, idStockViejo)
                    .input('IdUsuario', sql.Int, idUsuario ?? null)
                    .query(`
                        UPDATE dbo.${TABLA_STOCK}
                        SET Estado = N'Disponible', IdCelular = NULL,
                            IdUsuarioModificacion = @IdUsuario, FechaModificacion = ${AHORA_MEXICO}
                        WHERE IdStockNumero = @Id
                    `);
            }

            /* 3) El teléfono estrena número y conserva el anterior. */
            await new sql.Request(tx)
                .input('Id',         sql.Int,          idCelular)
                .input('Numero',     sql.NVarChar(30), nuevo.NoTelefono)
                .input('Anterior',   sql.NVarChar(30), antes.NoTelefono)
                .input('IdCompania', sql.Int,          nuevo.IdCompaniaCelular ?? antes.IdCompaniaCelular ?? null)
                .input('IdUsuario',  sql.Int,          idUsuario ?? null)
                .query(`
                    UPDATE dbo.${TABLA}
                    SET NoTelefono = @Numero,
                        NoTelefonoAnterior = @Anterior,
                        IdCompaniaCelular = @IdCompania,
                        IdUsuarioModificacion = @IdUsuario,
                        FechaModificacion = ${AHORA_MEXICO}
                    WHERE IdCelular = @Id
                `);

            /* 4) Traza: el número que entra y el que sale. */
            await registrarMovimiento(tx, {
                IdStockNumero:            idStockNumero,
                NoTelefono:               nuevo.NoTelefono,
                Accion:                   'Cambio',
                IdCelularDestino:         idCelular,
                NombreCelularDestino:     antes.NombreTelefono,
                IdUsuarioAsignadoDestino: antes.IdUsuarioAsignado,
                UsuarioDestino:           antes.UsuarioAsignado,
                IdCarteraDestino:         antes.IdCartera,
                CarteraDestino:           antes.Cartera,
                Motivo:                   motivo || 'Número nuevo asignado en el cambio',
                IdUsuario:                idUsuario ?? null,
                Usuario:                  nombreUsuario
            });

            await registrarMovimiento(tx, {
                IdStockNumero:            idStockViejo,
                NoTelefono:               antes.NoTelefono,
                Accion:                   destino === ESTADOS_STOCK.BAJA ? 'Baja' : 'Reingreso',
                IdCelularOrigen:          idCelular,
                NombreCelularOrigen:      antes.NombreTelefono,
                IdUsuarioAsignadoOrigen:  antes.IdUsuarioAsignado,
                UsuarioOrigen:            antes.UsuarioAsignado,
                IdCarteraOrigen:          antes.IdCartera,
                CarteraOrigen:            antes.Cartera,
                Motivo:                   motivo ||
                    (destino === ESTADOS_STOCK.BAJA
                        ? 'Baja definitiva al cambiar el número'
                        : 'Reingreso al stock al cambiar el número'),
                IdUsuario:                idUsuario ?? null,
                Usuario:                  nombreUsuario
            });

            await tx.commit();
        } catch (err) {
            try { await tx.rollback(); } catch (_) {}
            throw err;
        }

        /* 5) Historial del teléfono (fuera de la transacción: no debe
           tumbar el cambio si algo falla al escribir la bitácora). */
        const despues = await obtener(idCelular);
        if (despues) await registrarHistorial(idCelular, antes, despues, idUsuario);

        return {
            ok: true,
            mensaje: `Número cambiado: ${antes.NoTelefono} → ${nuevo.NoTelefono}.` +
                (destino === ESTADOS_STOCK.BAJA
                    ? ` El número anterior quedó dado de baja definitiva.`
                    : ` El número anterior regresó al stock disponible.`)
        };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: 'Ese número ya está registrado en el stock.' };
        }
        return { ok: false, mensaje: 'Error al cambiar el número: ' + err.message };
    }
}

/* =========================================================
   MOVIMIENTOS DE UN NÚMERO (trazabilidad)
   filtros: { idStockNumero, idCelular, numero, limite }
   ========================================================= */
async function movimientosNumero(filtros = {}) {
    await requerirEsquemaStock();
    const pool = await getPool();
    const request = pool.request();

    const where = [];
    if (filtros.idStockNumero) {
        where.push('m.IdStockNumero = @IdStockNumero');
        request.input('IdStockNumero', sql.Int, filtros.idStockNumero);
    }
    if (filtros.idCelular) {
        where.push('(m.IdCelularOrigen = @IdCelular OR m.IdCelularDestino = @IdCelular)');
        request.input('IdCelular', sql.Int, filtros.idCelular);
    }
    if (texto(filtros.numero)) {
        where.push('m.NoTelefono = @Numero');
        request.input('Numero', sql.NVarChar(30), numeroTelefono(filtros.numero));
    }

    const limite = Math.min(Math.max(Number(filtros.limite) || 200, 1), 1000);
    request.input('Limite', sql.Int, limite);

    const r = await request.query(`
        SELECT TOP (@Limite)
               m.IdMovimiento,
               m.IdStockNumero,
               m.NoTelefono,
               m.Accion,
               CONVERT(varchar(19), m.Fecha, 120) AS Fecha,
               m.IdCelularOrigen,
               m.NombreCelularOrigen,
               m.UsuarioOrigen,
               m.CarteraOrigen,
               m.IdCelularDestino,
               m.NombreCelularDestino,
               m.UsuarioDestino,
               m.CarteraDestino,
               m.Motivo,
               m.Usuario
        FROM dbo.${TABLA_MOV} m
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY m.Fecha DESC, m.IdMovimiento DESC
    `);
    return r.recordset;
}

/* =========================================================
   DATOS PARA EL PDF DE RESPONSIVA
   ========================================================= */
async function obtenerParaPDF(id, generadoPor = null) {
    const equipo = await obtener(id);
    if (!equipo) return null;
    return { equipo, generadoPor };
}

/* =========================================================
   RESPONSIVAS FIRMADAS (versiones inmutables)
   ========================================================= */
async function listarResponsivas(idCelular) {
    await requerirEsquema();
    const pool = await getPool();
    const r = await pool.request()
        .input('IdCelular', sql.Int, idCelular)
        .query(`
            SELECT IdVersionResponsiva, NumeroVersion, RevisionResponsiva,
                   IdUsuarioAsignado, IdGestorCelular,
                   NombreOriginal, TamanoBytes,
                   CONVERT(varchar(19), FechaCarga, 120) AS FechaCarga,
                   NombreUsuarioAsignado, NombreGestor, NombreUsuarioCarga,
                   HashContenido
            FROM dbo.${TABLA_RESPONSIVAS}
            WHERE IdCelular = @IdCelular
            ORDER BY NumeroVersion DESC
        `);
    return r.recordset;
}

async function obtenerResponsivaVersion(idCelular, idVersion) {
    await requerirEsquema();
    const pool = await getPool();
    const r = await pool.request()
        .input('IdCelular', sql.Int, idCelular)
        .input('IdVersion', sql.Int, idVersion)
        .query(`
            SELECT IdVersionResponsiva, NombreOriginal, Contenido, MimeType
            FROM dbo.${TABLA_RESPONSIVAS}
            WHERE IdCelular = @IdCelular AND IdVersionResponsiva = @IdVersion
        `);
    return r.recordset[0] ?? null;
}

async function guardarResponsiva(idCelular, archivo, idUsuario) {
    await requerirEsquema();
    const contenido = Buffer.isBuffer(archivo?.contenido)
        ? archivo.contenido
        : Buffer.from(archivo?.contenido || []);
    if (!contenido.length || contenido.length > 15 * 1024 * 1024) {
        return { ok: false, mensaje: 'La responsiva debe pesar como máximo 15 MB.' };
    }
    if (contenido.subarray(0, 5).toString('ascii') !== '%PDF-') {
        return { ok: false, mensaje: 'El archivo seleccionado no tiene una firma PDF válida.' };
    }
    const nombreOriginal = texto(archivo?.nombre)?.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 260);
    if (!nombreOriginal || !/\.pdf$/i.test(nombreOriginal)) {
        return { ok: false, mensaje: 'Selecciona un archivo PDF válido.' };
    }

    const pool = await getPool();
    const hashContenido = require('crypto').createHash('sha256').update(contenido).digest('hex');
    const nombreCarga = await nombreUsuarioSistema(pool, idUsuario);
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        const equipoResult = await new sql.Request(tx)
            .input('IdCelular', sql.Int, idCelular)
            .query(`
                SELECT e.IdUsuarioAsignado, e.IdGestorCelular, e.RevisionResponsiva,
                       ua.Nombre AS NombreUsuarioAsignado,
                       ${nombreUsuarioSql('g')} AS NombreGestor
                FROM dbo.${TABLA} e WITH (UPDLOCK, HOLDLOCK)
                LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua
                    ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
                LEFT JOIN dbo.Usuarios g ON g.IdUsuario = e.IdGestorCelular
                WHERE e.IdCelular = @IdCelular AND e.Activo = 1
            `);
        const equipo = equipoResult.recordset[0];
        if (!equipo) {
            await tx.rollback();
            return { ok: false, mensaje: 'El teléfono no existe o está dado de baja.' };
        }
        if (!equipo.IdUsuarioAsignado) {
            await tx.rollback();
            return { ok: false, mensaje: 'No se puede cargar una responsiva para un teléfono Disponible.' };
        }
        if (!equipo.IdGestorCelular) {
            await tx.rollback();
            return { ok: false, mensaje: 'Asigna primero un gestor de responsiva al teléfono.' };
        }

        const numeroResult = await new sql.Request(tx)
            .input('IdCelular', sql.Int, idCelular)
            .query(`
                SELECT ISNULL(MAX(NumeroVersion), 0) + 1 AS NumeroVersion
                FROM dbo.${TABLA_RESPONSIVAS} WITH (UPDLOCK, HOLDLOCK)
                WHERE IdCelular = @IdCelular
            `);
        const numeroVersion = numeroResult.recordset[0].NumeroVersion;
        await new sql.Request(tx)
            .input('IdCelular', sql.Int, idCelular)
            .input('NumeroVersion', sql.Int, numeroVersion)
            .input('RevisionResponsiva', sql.Int, equipo.RevisionResponsiva)
            .input('IdUsuarioAsignado', sql.Int, equipo.IdUsuarioAsignado)
            .input('NombreUsuarioAsignado', sql.NVarChar(150), equipo.NombreUsuarioAsignado)
            .input('IdGestorCelular', sql.Int, equipo.IdGestorCelular)
            .input('NombreGestor', sql.NVarChar(150), equipo.NombreGestor)
            .input('IdUsuarioCarga', sql.Int, idUsuario ?? null)
            .input('NombreUsuarioCarga', sql.NVarChar(150), nombreCarga)
            .input('NombreOriginal', sql.NVarChar(260), nombreOriginal)
            .input('MimeType', sql.NVarChar(100), 'application/pdf')
            .input('TamanoBytes', sql.BigInt, contenido.length)
            .input('HashContenido', sql.Char(64), hashContenido)
            .input('Contenido', sql.VarBinary(sql.MAX), contenido)
            .query(`
                INSERT INTO dbo.${TABLA_RESPONSIVAS} (
                    IdCelular, NumeroVersion, RevisionResponsiva,
                    IdUsuarioAsignado, NombreUsuarioAsignado,
                    IdGestorCelular, NombreGestor,
                    IdUsuarioCarga, NombreUsuarioCarga, NombreOriginal,
                    MimeType, TamanoBytes, HashContenido, Contenido, FechaCarga
                ) VALUES (
                    @IdCelular, @NumeroVersion, @RevisionResponsiva,
                    @IdUsuarioAsignado, @NombreUsuarioAsignado,
                    @IdGestorCelular, @NombreGestor,
                    @IdUsuarioCarga, @NombreUsuarioCarga, @NombreOriginal,
                    @MimeType, @TamanoBytes, @HashContenido, @Contenido, ${AHORA_MEXICO}
                )
            `);
        await new sql.Request(tx)
            .input('IdCelular', sql.Int, idCelular)
            .input('IdUsuario', sql.Int, idUsuario ?? null)
            .input('Usuario', sql.NVarChar(150), nombreCarga)
            .input('Valor', sql.NVarChar(400), `Versión ${numeroVersion}: ${nombreOriginal}`)
            .query(`
                INSERT INTO dbo.${TABLA_HIST}
                    (IdCelular, Fecha, IdUsuario, Usuario, Campo, ValorDespues)
                VALUES (
                    @IdCelular, ${AHORA_MEXICO}, @IdUsuario, @Usuario,
                    N'Responsiva firmada', @Valor
                )
            `);
        await tx.commit();
        return { ok: true, mensaje: `Responsiva firmada guardada como versión ${numeroVersion}.` };
    } catch (error) {
        await tx.rollback();
        throw error;
    }
}

/* =========================================================
   CATÁLOGOS DEL MÓDULO (CRUD con soft delete)
   ========================================================= */
function configCatalogo(clave) {
    const cfg = CATALOGOS[clave];
    if (!cfg) throw new Error(`Catálogo de celulares desconocido: "${clave}".`);
    return cfg;
}

async function consultarCatalogo(pool, clave, filtros = {}) {
    const cfg = configCatalogo(clave);
    const where = filtros.incluirInactivos ? '1=1' : 'Activo = 1';
    const r = await pool.request().query(`
        SELECT ${cfg.pk} AS Id, Nombre, Activo
        FROM dbo.${cfg.tabla}
        WHERE ${where}
        ORDER BY Nombre
    `);
    return r.recordset;
}

async function listarCatalogo(clave, filtros = {}) {
    await requerirEsquema();
    return consultarCatalogo(await getPool(), clave, filtros);
}

/* Catálogos que NO son del módulo: `usuariosAsignados` y `puestos` son los
   mismos catálogos que usan Activo Fijo y Responsivas. Aquí sólo se da de
   alta al vuelo desde el formulario del teléfono (botón + Nuevo); su
   administración sigue viviendo en el módulo de Activo Fijo. */
const CATALOGOS_EXTERNOS = {
    usuariosAsignados: {
        clave: 'usuariosAsignados',
        etiqueta: 'Usuario asignado'
    },
    puestos: {
        clave: 'puestos',
        etiqueta: 'Puesto'
    }
};

async function crearCatalogoExterno(cfg, datos) {
    const nombre = texto(datos?.Nombre);
    if (!nombre) {
        return { ok: false, mensaje: `El nombre de ${cfg.etiqueta.toLowerCase()} es obligatorio.` };
    }
    try {
        const res = await catalogosDB.crear(cfg.clave, { Nombre: nombre });
        if (!res || res.ok === false) {
            return { ok: false, mensaje: res?.mensaje || `No se pudo crear ${cfg.etiqueta}.` };
        }
        return {
            ok: true,
            mensaje: `${cfg.etiqueta} agregado correctamente.`,
            id: res.id ?? null
        };
    } catch (err) {
        return { ok: false, mensaje: `Error al crear ${cfg.etiqueta}: ` + err.message };
    }
}

async function crearCatalogo(clave, datos) {
    const externo = CATALOGOS_EXTERNOS[clave];
    if (externo) return crearCatalogoExterno(externo, datos);

    const cfg = configCatalogo(clave);
    const nombre = texto(datos?.Nombre);
    if (!nombre) return { ok: false, mensaje: `El nombre de ${cfg.etiqueta.toLowerCase()} es obligatorio.` };

    try {
        const pool = await getPool();
        const dup = await pool.request()
            .input('Nombre', sql.NVarChar(150), nombre)
            .query(`SELECT 1 FROM dbo.${cfg.tabla} WHERE Nombre = @Nombre`);
        if (dup.recordset.length > 0) {
            return { ok: false, mensaje: `Ya existe "${nombre}" en ${cfg.etiqueta}.` };
        }
        /* OUTPUT INSERTED devuelve el Id nuevo: el formulario lo usa para
           dejar seleccionada la opción recién creada. */
        const ins = await pool.request()
            .input('Nombre', sql.NVarChar(150), nombre)
            .query(`INSERT INTO dbo.${cfg.tabla} (Nombre)
                    OUTPUT INSERTED.${cfg.pk} AS Id
                    VALUES (@Nombre)`);
        return {
            ok: true,
            mensaje: `${cfg.etiqueta} agregada correctamente.`,
            id: ins.recordset && ins.recordset[0] ? ins.recordset[0].Id : null
        };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: `Ya existe "${nombre}" en ${cfg.etiqueta}.` };
        }
        return { ok: false, mensaje: `Error al crear ${cfg.etiqueta}: ` + err.message };
    }
}

async function actualizarCatalogo(clave, id, datos) {
    const cfg = configCatalogo(clave);
    const nombre = texto(datos?.Nombre);
    if (!nombre) return { ok: false, mensaje: `El nombre de ${cfg.etiqueta.toLowerCase()} es obligatorio.` };

    try {
        const pool = await getPool();
        const dup = await pool.request()
            .input('Id',     sql.Int, id)
            .input('Nombre', sql.NVarChar(150), nombre)
            .query(`SELECT 1 FROM dbo.${cfg.tabla} WHERE Nombre = @Nombre AND ${cfg.pk} <> @Id`);
        if (dup.recordset.length > 0) {
            return { ok: false, mensaje: `Ya existe otro registro con "${nombre}".` };
        }

        const existente = await pool.request()
            .input('Id', sql.Int, id)
            .query(`SELECT Nombre FROM dbo.${cfg.tabla} WHERE ${cfg.pk} = @Id`);
        if (!existente.recordset.length) {
            return { ok: false, mensaje: 'El registro del catálogo ya no existe.' };
        }
        const cambioNombre = existente.recordset[0].Nombre !== nombre;
        const activo = datos?.Activo === undefined ? 1 : (datos.Activo ? 1 : 0);
        const tx = new sql.Transaction(pool);
        await tx.begin();
        try {
            await new sql.Request(tx)
                .input('Id',     sql.Int, id)
                .input('Nombre', sql.NVarChar(150), nombre)
                .input('Activo', sql.Bit, activo)
                .query(`
                    UPDATE dbo.${cfg.tabla}
                    SET Nombre = @Nombre, Activo = @Activo
                    WHERE ${cfg.pk} = @Id
                `);
            if (cambioNombre) {
                const actualizarRevision = cfg.tablaUso
                    ? `UPDATE e SET RevisionResponsiva = RevisionResponsiva + 1
                       FROM dbo.${TABLA} e
                       WHERE EXISTS (
                           SELECT 1 FROM dbo.${cfg.tablaUso} rel
                           WHERE rel.IdCelular = e.IdCelular AND rel.${cfg.campoUso} = @Id
                       )`
                    : `UPDATE dbo.${TABLA}
                       SET RevisionResponsiva = RevisionResponsiva + 1
                       WHERE ${cfg.campoEquipo} = @Id`;
                await new sql.Request(tx)
                    .input('Id', sql.Int, id)
                    .query(actualizarRevision);
            }
            await tx.commit();
        } catch (error) {
            await tx.rollback();
            throw error;
        }
        return { ok: true, mensaje: `${cfg.etiqueta} actualizada correctamente.` };
    } catch (err) {
        return { ok: false, mensaje: `Error al actualizar ${cfg.etiqueta}: ` + err.message };
    }
}

/* Baja lógica: Activo = 0 (no rompe los equipos que ya la usan). */
async function eliminarCatalogo(clave, id) {
    const cfg = configCatalogo(clave);
    try {
        const pool = await getPool();
        const sqlUsos = cfg.tablaUso
            ? `SELECT COUNT(*) AS Total FROM dbo.${cfg.tablaUso} WHERE ${cfg.campoUso} = @Id`
            : `SELECT COUNT(*) AS Total FROM dbo.${TABLA} WHERE ${cfg.campoEquipo} = @Id`;
        const usos = await pool.request()
            .input('Id', sql.Int, id)
            .query(sqlUsos);
        const r = await pool.request()
            .input('Id', sql.Int, id)
            .query(`UPDATE dbo.${cfg.tabla} SET Activo = 0 WHERE ${cfg.pk} = @Id`);
        if (r.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El registro del catálogo ya no existe.' };
        }
        const enUso = usos.recordset[0]?.Total ?? 0;
        return {
            ok: true,
            mensaje: `${cfg.etiqueta} desactivada.` +
                (enUso > 0 ? ` ${enUso} teléfono(s) la siguen usando como dato histórico.` : '')
        };
    } catch (err) {
        return { ok: false, mensaje: `Error al eliminar ${cfg.etiqueta}: ` + err.message };
    }
}

/* =========================================================
   CATÁLOGOS EXTERNOS QUE SÓLO SE LEEN
   ========================================================= */
async function listarCarteras() {
    const pool = await getPool();
    const r = await pool.request().query(
        'SELECT IdCartera AS Id, Nombre FROM dbo.ActivoFijoCarteras WHERE Activo = 1 ORDER BY Nombre'
    );
    return r.recordset;
}

/* Catálogo de asesores / usuarios asignados (el mismo que usan Activo
   Fijo y Responsivas). */
async function listarUsuariosAsignados() {
    const pool = await getPool();
    const r = await pool.request().query(`
        SELECT IdUsuarioAsignado AS Id, Nombre
        FROM dbo.ActivoFijoUsuariosAsignados
        WHERE Activo = 1
        ORDER BY Nombre
    `);
    return r.recordset;
}

/* Puestos (agentes, supervisores, etc.): catálogo de Activo Fijo que aquí
   sólo se lee; el teléfono guarda IdPuesto como referencia. */
async function listarPuestos() {
    const pool = await getPool();
    const r = await pool.request().query(`
        SELECT IdPuesto AS Id, Nombre
        FROM dbo.ActivoFijoPuestos
        WHERE Activo = 1
        ORDER BY Nombre
    `);
    return r.recordset;
}

/* Usuarios del sistema: se usan para mostrar el nombre de quien hace
   el movimiento (nunca para elegir al responsable del teléfono). */
async function listarUsuarios() {
    const pool = await getPool();
    const r = await pool.request().query(`
        SELECT u.IdUsuario AS Id,
               ${nombreUsuarioSql('u')} AS Nombre,
               u.NombreUsuario
        FROM dbo.Usuarios u
        WHERE u.Activo = 1
        ORDER BY Nombre
    `);
    return r.recordset;
}

/* Todo lo que necesita la pantalla en una sola llamada. */
async function catalogos() {
    await requerirEsquema();
    const pool = await getPool();
    const consultar = (clave, filtros) => consultarCatalogo(pool, clave, filtros);
    const [
        marcas, companias, coordinadores, gerentes, modelos, sistemasOperativos,
        accesorios, carteras, usuariosAsignados, puestos, usuarios
    ] =
        await Promise.all([
            consultar('marcas'),
            consultar('companias'),
            consultar('coordinadores'),
            consultar('gerentes'),
            consultar('modelos'),
            consultar('sistemasOperativos'),
            consultar('accesorios', { incluirInactivos: true }),
            listarCarteras(),
            listarUsuariosAsignados(),
            listarPuestos(),
            listarUsuarios()
        ]);
    return {
        marcas, companias, coordinadores, gerentes, modelos, sistemasOperativos,
        accesorios, carteras, usuariosAsignados, puestos, usuarios
    };
}

module.exports = {
    listar, obtener, crear, actualizar,
    eliminar, restaurar, eliminarDefinitivo,
    historial, inventarioNumeros, obtenerParaPDF,
    listarResponsivas, obtenerResponsivaVersion, guardarResponsiva,
    /* Stock de números (chips) y trazabilidad */
    listarStock, altaNumeros, bajaNumero, cambiarNumero, movimientosNumero,
    ESTADOS_STOCK,
    listarCatalogo, crearCatalogo, actualizarCatalogo, eliminarCatalogo,
    listarCarteras, listarUsuariosAsignados, listarPuestos, listarUsuarios, catalogos,
    CAMPOS_CONTROL
};
