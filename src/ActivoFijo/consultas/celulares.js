/* =========================================================
   MÓDULO CELULARES — CAPA DE DATOS
   ---------------------------------------------------------
   El equipo NO se captura aquí: un teléfono es un activo del
   inventario general (dbo.ActivoFijoEquipos con un tipo de celular).
   Este módulo lo administra y le agrega su ficha 1:1.

   Tablas propias (prefijo Celulares):
     CelularesEquipos      → ficha del módulo (IdActivoFijoEQ único):
                             compañía del chip, puesto, coordinador,
                             gerente, respaldo WA, línea nueva y la
                             bitácora de soft delete
     CelularesHistorial    → bitácora de cambios
     CelularesStockNumeros → un renglón por número/SIM (stock)
     CelularesNumerosMovimientos → traza de cada número
     CelularesCompanias / Coordinadores / Gerentes → catálogos propios

   Fuente de verdad del EQUIPO y su asignación:
     dbo.ActivoFijoEquipos           → marca, modelo, NoSerie, IMEI1/2,
                                       NoTelefono, cartera, usuario
                                       asignado, estatus (BAJA)
     dbo.ActivoFijoTipos             → distingue los tipos de celular
     dbo.ActivoFijoMarcas/Modelos    → catálogos del inventario general
     dbo.ActivoFijoUsuariosAsignados → usuario asignado
     dbo.ActivoFijoPuestos           → puesto del responsable (obligatorio)
     dbo.ActivoFijoCarteras          → cartera
     dbo.Usuarios                    → quién hace el movimiento

   Fuente de verdad del NÚMERO: dbo.CelularesStockNumeros. El número
   vigente del activo (ActivoFijoEquipos.NoTelefono) se escribe en la
   misma transacción que el stock, para que ambos siempre coincidan.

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
const TABLA_ACTIVO = 'ActivoFijoEquipos';

/* Marca de tiempo en hora de México (UTC-6, sin horario de verano desde
   2022). Se calcula desde el UTC del servidor para no depender de la
   zona horaria configurada en SQL Server. */
const AHORA_MEXICO = 'DATEADD(HOUR, -6, SYSUTCDATETIME())';

/* Catálogos simples: pk + Nombre + Activo + FechaAlta.
   `tablaUso`/`campoUso` dicen dónde se mide el uso antes de desactivar.

   IMPORTANTE: `marcas` ya NO es un catálogo del módulo. La marca del
   equipo vive en el inventario general (dbo.ActivoFijoMarcas), así que
   aquí se administra ESE catálogo: una sola lista de marcas para Activo
   Fijo y Celulares. */
const CATALOGOS = {
    marcas: {
        /* `delegado`: el catálogo se administra con la MISMA capa que usa
           Activo Fijo (catalogosDB), no con SQL propio. Hay una sola lista
           de marcas para ambos módulos y la marca se guarda en el activo
           (ActivoFijoEquipos.IdMarca), nunca en la ficha. */
        tabla: 'ActivoFijoMarcas', pk: 'IdMarca', etiqueta: 'Marca',
        delegado: 'marcas'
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
    }
};

/* Campos que se comparan para escribir el historial. `alias` es el
   nombre que trae el modelo de lectura (ya con nombres, no Ids). */
const CAMPOS_CONTROL = [
    { col: 'NombreTelefono',       alias: 'NombreTelefono',   etiqueta: 'Nombre Teléfono' },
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
    { col: 'RespaldoWA',           alias: 'RespaldoWA',       etiqueta: 'Respaldo WhatsApp' },
    { col: 'LineaNueva',           alias: 'LineaNueva',       etiqueta: 'Línea Nueva' },
    { col: 'Observaciones',        alias: 'Observaciones',    etiqueta: 'Observaciones' }
];

/* Nombre completo del usuario del sistema, con NombreUsuario de respaldo. */
function nombreUsuarioSql(alias) {
    return `COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(${alias}.Nombres, ' ', ${alias}.Apellidos))), ''), ${alias}.NombreUsuario)`;
}

/* Columnas del modelo de lectura (una sola definición para todas las
   consultas del módulo).

   El equipo y su asignación se leen del ACTIVO (`af`), no de la ficha:
   así el inventario general y el módulo nunca se desfasan. De la ficha
   (`e`) sólo salen los datos propios del módulo.

   `numero` permite que el inventario de números muestre el número del
   STOCK (fuente de verdad) en lugar del que arrastra el activo. */
function columnasEquipo(numero = 'af.NoTelefono') {
    return `
        e.IdCelular,
        e.IdActivoFijoEQ,
        /* Nombre para mostrar: "MARCA MODELO" y, si no hay modelo, el
           NoSerie del activo. */
        COALESCE(NULLIF(LTRIM(RTRIM(ISNULL(ma.Nombre + N' ', N'') + ISNULL(mo.Nombre, N''))), N''),
                 NULLIF(LTRIM(RTRIM(af.NoSerie)), N''),
                 N'SIN NOMBRE') AS NombreTelefono,
        af.NoSerie,
        af.IMEI1,
        af.IMEI2,
        ${numero} AS NoTelefono,
        af.IdMarca AS IdMarcaCelular,
        ma.Nombre  AS Marca,
        mo.Nombre  AS Modelo,
        e.IdCompaniaCelular,
        co.Nombre  AS Compania,
        af.IdUsuarioAsignado,
        ua.Nombre AS UsuarioAsignado,
        e.IdPuesto,
        pue.Nombre AS Puesto,
        e.CorreoAsignado,
        af.IdCartera,
        car.Nombre AS Cartera,
        e.IdCoordinadorCelular,
        crd.Nombre AS Coordinador,
        e.IdGerenteCelular,
        ger.Nombre AS Gerente,
        e.NoTelefonoAnterior,
        e.IdUsuarioAsigno,
        ${nombreUsuarioSql('uq')} AS Asigno,
        /* DATE/DATETIME → texto: las fechas ya vienen en hora de México y
           no llevan zona. Si se devolvieran como Date, el renderer las
           interpretaría como hora local del equipo y las volvería a
           desplazar (6 h). Con texto se formatean por regex, sin desfase. */
        CONVERT(varchar(10), e.FechaAsignacion, 23) AS FechaAsignacion,
        e.RespaldoWA,
        e.LineaNueva,
        e.Observaciones,
        e.Activo,
        CONVERT(varchar(19), e.FechaAlta,         120) AS FechaAlta,
        CONVERT(varchar(19), e.FechaModificacion, 120) AS FechaModificacion,
        CONVERT(varchar(19), e.FechaBaja,         120) AS FechaBaja,
        e.MotivoBaja,
        /* El estatus es del ACTIVO (BAJA en Activo Fijo = ya no se
           administra aquí), no de la ficha. */
        af.IdEstatus AS IdEstatusActivo,
        est.Nombre AS EstatusActivo`;
}

/* INNER JOIN al activo: una ficha sin activo no se muestra (no hay
   teléfono que administrar). */
const JOINS = `
        INNER JOIN dbo.${TABLA_ACTIVO}       af  ON af.IdActivoFijoEQ        = e.IdActivoFijoEQ
        LEFT JOIN dbo.ActivoFijoMarcas       ma  ON ma.IdMarca               = af.IdMarca
        LEFT JOIN dbo.ActivoFijoModelos      mo  ON mo.IdModelo              = af.IdModelo
        LEFT JOIN dbo.ActivoFijoEstatus      est ON est.IdEstatus            = af.IdEstatus
        LEFT JOIN dbo.CelularesCompanias     co  ON co.IdCompaniaCelular    = e.IdCompaniaCelular
        LEFT JOIN dbo.CelularesCoordinadores crd ON crd.IdCoordinadorCelular = e.IdCoordinadorCelular
        LEFT JOIN dbo.CelularesGerentes      ger ON ger.IdGerenteCelular    = e.IdGerenteCelular
        LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = af.IdUsuarioAsignado
        LEFT JOIN dbo.ActivoFijoPuestos      pue ON pue.IdPuesto         = e.IdPuesto
        LEFT JOIN dbo.Usuarios               uq  ON uq.IdUsuario            = e.IdUsuarioAsigno
        LEFT JOIN dbo.ActivoFijoCarteras     car ON car.IdCartera           = af.IdCartera`;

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
    /* El vínculo con Activo Fijo llegó después: si la columna falta, el
       módulo entero fallaría con un error de SQL poco claro. */
    if (!(await vinculoInstalado())) {
        throw new Error(
            'El módulo de Celulares todavía no está vinculado al inventario de ' +
            'Activo Fijo. Ejecuta scripts/celulares-modulo.sql.'
        );
    }
}

/* ¿Ya existe CelularesEquipos.IdActivoFijoEQ? Se resuelve una sola vez. */
let _vinculo = null;
async function vinculoInstalado() {
    if (_vinculo !== null) return _vinculo;
    try {
        const pool = await getPool();
        const r = await pool.request().query(`
            SELECT 1 AS Existe FROM sys.columns
            WHERE object_id = OBJECT_ID(N'dbo.${TABLA}') AND name = N'IdActivoFijoEQ'
        `);
        _vinculo = r.recordset.length > 0;
    } catch (_) {
        _vinculo = false;
    }
    return _vinculo;
}

/* Estatus BAJA del inventario general: esos activos ya no se administran. */
async function idEstatusBaja(pool) {
    const r = await pool.request()
        .query(`SELECT TOP 1 IdEstatus FROM dbo.ActivoFijoEstatus WHERE Nombre = N'BAJA'`);
    return r.recordset[0]?.IdEstatus ?? null;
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

    /* Los activos dados de baja en el inventario general ya no existen:
       no se administran desde el módulo. */
    const idBaja = await idEstatusBaja(pool);
    if (idBaja && !filtros.soloEliminados) {
        where.push('(af.IdEstatus IS NULL OR af.IdEstatus <> @IdBaja)');
        request.input('IdBaja', sql.Int, idBaja);
    }

    const busqueda = String(filtros.busqueda || '').trim();
    if (busqueda) {
        where.push(`(
            af.NoTelefono LIKE @Q OR af.IMEI1 LIKE @Q OR af.IMEI2 LIKE @Q
            OR af.NoSerie LIKE @Q OR e.CorreoAsignado LIKE @Q
            OR ua.Nombre LIKE @Q OR pue.Nombre LIKE @Q
            OR car.Nombre LIKE @Q OR ma.Nombre LIKE @Q OR co.Nombre LIKE @Q
            OR mo.Nombre LIKE @Q OR crd.Nombre LIKE @Q OR ger.Nombre LIKE @Q
            OR (ISNULL(ma.Nombre + N' ', N'') + ISNULL(mo.Nombre, N'')) LIKE @Q
        )`);
        request.input('Q', sql.NVarChar(160), `%${busqueda}%`);
    }

    const r = await request.query(`
        SELECT ${columnasEquipo()}
        FROM dbo.${TABLA} e
        ${JOINS}
        WHERE ${where.join(' AND ')}
        ORDER BY car.Nombre, ma.Nombre, mo.Nombre, af.NoTelefono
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
    return r.recordset[0] ?? null;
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

/* Copia de los datos con los números ya normalizados: así la validación,
   la búsqueda de duplicados y el INSERT trabajan con el mismo valor. */
function normalizarDatos(datos = {}) {
    return {
        ...datos,
        NoTelefono:         numeroTelefono(datos.NoTelefono),
        NoTelefonoAnterior: numeroTelefono(datos.NoTelefonoAnterior)
    };
}

/* Los IMEI se validan contra el INVENTARIO GENERAL, que es donde viven:
   dos activos no pueden compartir IMEI. `idExcluir` es el IdActivoFijoEQ
   del propio teléfono (al editarlo no debe chocar consigo mismo). */
async function validarDuplicados(pool, datos, idExcluir = null) {
    const excluir = idExcluir ? ' AND IdActivoFijoEQ <> @IdExcluir' : '';

    /* IMEI 1 e IMEI 2 pueden venir repetidos entre sí: se deduplican
       para no reutilizar el mismo parámetro de SQL Server. */
    const imeis = [...new Set([texto(datos.IMEI1), texto(datos.IMEI2)].filter(Boolean))];

    for (const imei of imeis) {
        const req = pool.request().input('IMEI', sql.NVarChar(100), imei);
        if (idExcluir) req.input('IdExcluir', sql.Int, idExcluir);
        const dup = await req.query(`
            SELECT TOP 1 IdActivoFijoEQ, NoSerie
            FROM dbo.${TABLA_ACTIVO}
            WHERE (IMEI1 = @IMEI OR IMEI2 = @IMEI)
            ${excluir}
        `);
        if (dup.recordset.length > 0) {
            const otro = dup.recordset[0];
            return `El IMEI "${imei}" ya está registrado en otro activo del inventario` +
                   (otro.NoSerie ? ` (No. de serie ${otro.NoSerie}).` : '.');
        }
    }

    return null;
}

/* Espera los datos YA normalizados (ver normalizarDatos). El equipo y su
   número vienen de Activo Fijo / del stock, así que aquí sólo se valida
   lo que captura el módulo. */
function validarRequeridos(datos) {
    /* El puesto sale del catálogo dbo.ActivoFijoPuestos (Activo Fijo). */
    if (!datos.IdPuesto) return 'El puesto del responsable es obligatorio.';

    /* El número es opcional (un teléfono puede quedar sin chip), pero si
       lo hay son 10 dígitos. */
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

/* =========================================================
   ACTIVO DE ORIGEN (dbo.ActivoFijoEquipos)
   ========================================================= */
/* Lee el activo del inventario general junto con su tipo y estatus. */
async function obtenerActivoCelular(pool, idActivo) {
    const r = await pool.request()
        .input('Id', sql.Int, idActivo)
        .query(`
            SELECT af.IdActivoFijoEQ, af.IdTipo, af.IdMarca, af.IdModelo,
                   af.NoSerie, af.IMEI1, af.IMEI2, af.NoTelefono,
                   af.IdCartera, af.IdUsuarioAsignado, af.IdEstatus,
                   af.Observaciones,
                   t.Nombre AS Tipo,
                   st.Nombre AS Estatus,
                   ma.Nombre AS Marca,
                   mo.Nombre AS Modelo,
                   CASE WHEN ${catalogosDB.tiposCelularSql('t')} THEN 1 ELSE 0 END AS EsCelular,
                   CASE WHEN st.Nombre = N'BAJA' THEN 1 ELSE 0 END AS EsBaja
            FROM dbo.${TABLA_ACTIVO} af
            INNER JOIN dbo.ActivoFijoTipos  t  ON t.IdTipo    = af.IdTipo
            LEFT  JOIN dbo.ActivoFijoEstatus st ON st.IdEstatus = af.IdEstatus
            LEFT  JOIN dbo.ActivoFijoMarcas  ma ON ma.IdMarca   = af.IdMarca
            LEFT  JOIN dbo.ActivoFijoModelos mo ON mo.IdModelo  = af.IdModelo
            WHERE af.IdActivoFijoEQ = @Id
        `);
    return r.recordset[0] ?? null;
}

/* Nombre "MARCA MODELO" con respaldo en el NoSerie: es el texto que se
   muestra en la tabla y el que se guarda en la columna heredada
   NombreTelefono (NOT NULL) de la ficha. */
function nombreDesdeActivo(activo) {
    const nombre = [texto(activo?.Marca), texto(activo?.Modelo)].filter(Boolean).join(' ').trim();
    return nombre || texto(activo?.NoSerie) || 'SIN NOMBRE';
}

/* La asignación y el número viven en el ACTIVO: el módulo los escribe ahí
   para que Activo Fijo y Celulares nunca se desfasen. Sólo se toca lo que
   cambió de verdad; los triggers del inventario general guardan su histórico. */
async function actualizarActivoFijo(pool, activo, datos, idUsuario) {
    if (!activo?.IdActivoFijoEQ) return;

    const sets = [];
    const request = pool.request().input('Id', sql.Int, activo.IdActivoFijoEQ);

    if (datos.IdUsuarioAsignado !== undefined) {
        const nuevo = datos.IdUsuarioAsignado || null;
        if (Number(nuevo || 0) !== Number(activo.IdUsuarioAsignado || 0)) {
            sets.push('IdUsuarioAsignado = @IdUsuarioAsignado');
            request.input('IdUsuarioAsignado', sql.Int, nuevo);
        }
    }
    if (datos.IdCartera !== undefined) {
        const nuevo = datos.IdCartera || null;
        if (Number(nuevo || 0) !== Number(activo.IdCartera || 0)) {
            sets.push('IdCartera = @IdCartera');
            request.input('IdCartera', sql.Int, nuevo);
        }
    }
    if (datos.NoTelefono !== undefined) {
        const nuevo = numeroTelefono(datos.NoTelefono);
        if (nuevo !== numeroTelefono(activo.NoTelefono)) {
            sets.push('NoTelefono = @NoTelefono');
            request.input('NoTelefono', sql.NVarChar(30), nuevo);
        }
    }
    if (sets.length === 0) return;

    await request
        .input('IdUsuario', sql.Int, idUsuario ?? null)
        .query(`
            UPDATE dbo.${TABLA_ACTIVO} SET
                ${sets.join(',\n                ')},
                IdUsuarioModificacion = @IdUsuario,
                FechaModificacion     = ${AHORA_MEXICO}
            WHERE IdActivoFijoEQ = @Id
        `);
}

/* Activos de Activo Fijo que se pueden administrar aquí: tipo celular,
   vigentes y sin ficha activa en el módulo. */
async function listarActivosDisponibles(filtros = {}) {
    await requerirEsquema();
    const pool = await getPool();
    const request = pool.request();

    const where = [
        catalogosDB.tiposCelularSql('t'),
        `(st.Nombre IS NULL OR st.Nombre <> N'BAJA')`,
        `NOT EXISTS (SELECT 1 FROM dbo.${TABLA} e
                     WHERE e.IdActivoFijoEQ = af.IdActivoFijoEQ AND e.Activo = 1)`
    ];

    const busqueda = String(filtros.busqueda || '').trim();
    if (busqueda) {
        where.push(`(
            af.NoSerie LIKE @Q OR af.IMEI1 LIKE @Q OR af.IMEI2 LIKE @Q
            OR af.NoTelefono LIKE @Q OR ma.Nombre LIKE @Q OR mo.Nombre LIKE @Q
            OR car.Nombre LIKE @Q OR ua.Nombre LIKE @Q
        )`);
        request.input('Q', sql.NVarChar(160), `%${busqueda}%`);
    }

    const r = await request.query(`
        SELECT af.IdActivoFijoEQ,
               CASE WHEN EXISTS (
                    SELECT 1 FROM dbo.${TABLA} baja
                    WHERE baja.IdActivoFijoEQ = af.IdActivoFijoEQ AND baja.Activo = 0
               ) THEN 1 ELSE 0 END AS EnEliminados,
               t.Nombre  AS Tipo,
               af.IdMarca,
               ma.Nombre AS Marca,
               af.IdModelo,
               mo.Nombre AS Modelo,
               af.NoSerie,
               af.IMEI1,
               af.IMEI2,
               af.NoTelefono,
               af.IdCartera,
               car.Nombre AS Cartera,
               af.IdUsuarioAsignado,
               ua.Nombre AS UsuarioAsignado,
               st.Nombre AS Estatus
        FROM dbo.${TABLA_ACTIVO} af
        INNER JOIN dbo.ActivoFijoTipos   t   ON t.IdTipo      = af.IdTipo
        LEFT  JOIN dbo.ActivoFijoEstatus st  ON st.IdEstatus  = af.IdEstatus
        LEFT  JOIN dbo.ActivoFijoMarcas  ma  ON ma.IdMarca    = af.IdMarca
        LEFT  JOIN dbo.ActivoFijoModelos mo  ON mo.IdModelo   = af.IdModelo
        LEFT  JOIN dbo.ActivoFijoCarteras car ON car.IdCartera = af.IdCartera
        LEFT  JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = af.IdUsuarioAsignado
        WHERE ${where.join(' AND ')}
        ORDER BY ma.Nombre, mo.Nombre, af.NoSerie
    `);
    return r.recordset;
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
/* Alta: YA NO se captura el equipo. Se elige un activo del inventario
   general (tipo celular) que todavía no se administre aquí, y el módulo
   le crea su ficha con los datos propios (compañía, puesto, coordinador,
   gerente, respaldo WA, línea nueva). */
async function crear(datos = {}, idUsuario) {
    try {
        await requerirEsquema();

        const idActivo = Number(datos.idActivoFijoEQ ?? datos.IdActivoFijoEQ) || null;
        if (!idActivo) {
            return {
                ok: false,
                mensaje: 'Selecciona el activo de Activo Fijo que vas a administrar en el módulo.'
            };
        }

        const limpios = normalizarDatos(datos);
        const falta = validarRequeridos(limpios);
        if (falta) return { ok: false, mensaje: falta };

        const pool = await getPool();
        const activo = await obtenerActivoCelular(pool, idActivo);
        if (!activo) {
            return { ok: false, mensaje: 'El activo seleccionado ya no existe en Activo Fijo.' };
        }
        if (!activo.EsCelular) {
            return {
                ok: false,
                mensaje: `El activo es de tipo "${activo.Tipo}", que no es un teléfono. ` +
                         'Cambia el tipo en Activo Fijo o elige otro activo.'
            };
        }
        if (activo.EsBaja) {
            return { ok: false, mensaje: 'El activo está dado de baja en Activo Fijo; restáuralo allá primero.' };
        }

        /* Un activo sólo puede tener una ficha: si ya existía y estaba
           fuera del módulo, se reactiva con los datos nuevos. */
        const existente = await pool.request()
            .input('IdActivo', sql.Int, idActivo)
            .query(`SELECT TOP 1 IdCelular, Activo FROM dbo.${TABLA} WHERE IdActivoFijoEQ = @IdActivo`);
        if (existente.recordset.length > 0 && existente.recordset[0].Activo) {
            return { ok: false, mensaje: 'Ese activo ya se administra en el módulo de Celulares.' };
        }

        const numeroOcupado = await activoQueTieneNumero(pool, limpios.NoTelefono, idActivo);
        if (numeroOcupado) {
            return {
                ok: false,
                mensaje: `El número ${limpios.NoTelefono} ya está asignado al teléfono "${numeroOcupado.NombreTelefono}".`
            };
        }

        await actualizarActivoFijo(pool, activo, limpios, idUsuario);
        const nombreActivo = nombreDesdeActivo(activo);

        if (existente.recordset.length > 0) {
            const idCelular = existente.recordset[0].IdCelular;
            await pool.request()
                .input('Id',                   sql.Int,           idCelular)
                .input('NombreTelefono',       sql.NVarChar(150), nombreActivo)
                .input('IMEI1',                sql.NVarChar(50),  texto(activo.IMEI1))
                .input('IMEI2',                sql.NVarChar(50),  texto(activo.IMEI2))
                .input('NoTelefono',           sql.NVarChar(30),  numeroTelefono(activo.NoTelefono))
                .input('IdCompaniaCelular',    sql.Int,           limpios.IdCompaniaCelular || null)
                .input('IdPuesto',             sql.Int,           limpios.IdPuesto || null)
                .input('CorreoAsignado',       sql.NVarChar(200), texto(limpios.CorreoAsignado))
                .input('IdCoordinadorCelular', sql.Int,           limpios.IdCoordinadorCelular || null)
                .input('IdGerenteCelular',     sql.Int,           limpios.IdGerenteCelular || null)
                .input('RespaldoWA',           sql.Bit,           limpios.RespaldoWA ? 1 : 0)
                .input('LineaNueva',           sql.Bit,           limpios.LineaNueva ? 1 : 0)
                .input('Observaciones',        sql.NVarChar(1000), texto(limpios.Observaciones))
                .input('FechaAsignacion',      sql.Date,          limpios.FechaAsignacion || null)
                .input('IdUsuario',            sql.Int,           idUsuario ?? null)
                .query(`
                    UPDATE dbo.${TABLA} SET
                        Activo = 1,
                        NombreTelefono = @NombreTelefono,
                        IMEI1 = @IMEI1, IMEI2 = @IMEI2, NoTelefono = @NoTelefono,
                        IdCompaniaCelular = @IdCompaniaCelular, IdPuesto = @IdPuesto,
                        CorreoAsignado = @CorreoAsignado,
                        IdCoordinadorCelular = @IdCoordinadorCelular,
                        IdGerenteCelular = @IdGerenteCelular,
                        RespaldoWA = @RespaldoWA, LineaNueva = @LineaNueva,
                        Observaciones = @Observaciones,
                        FechaAsignacion = @FechaAsignacion,
                        IdUsuarioAsigno = @IdUsuario,
                        IdUsuarioBaja = NULL, FechaBaja = NULL, MotivoBaja = NULL,
                        IdUsuarioModificacion = @IdUsuario,
                        FechaModificacion = ${AHORA_MEXICO}
                    WHERE IdCelular = @Id
                `);
            await asegurarStockAsignado(pool, {
                numero:       activo.NoTelefono,
                idCompania:   limpios.IdCompaniaCelular,
                idCelular,
                idUsuario,
                nombreUsuario: await nombreUsuarioSistema(pool, idUsuario)
            });
            return { ok: true, mensaje: 'El teléfono volvió al módulo.', id: idCelular };
        }

        const r = await pool.request()
            .input('IdActivoFijoEQ',     sql.Int,            idActivo)
            .input('NombreTelefono',     sql.NVarChar(150),  nombreActivo)
            .input('IMEI1',              sql.NVarChar(50),   texto(activo.IMEI1))
            .input('IMEI2',              sql.NVarChar(50),   texto(activo.IMEI2))
            .input('NoTelefono',         sql.NVarChar(30),   numeroTelefono(activo.NoTelefono))
            .input('IdCompaniaCelular',  sql.Int,            limpios.IdCompaniaCelular || null)
            .input('IdPuesto',           sql.Int,            limpios.IdPuesto || null)
            .input('CorreoAsignado',     sql.NVarChar(200),  texto(limpios.CorreoAsignado))
            .input('IdCoordinadorCelular', sql.Int,          limpios.IdCoordinadorCelular || null)
            .input('IdGerenteCelular',   sql.Int,            limpios.IdGerenteCelular || null)
            .input('NoTelefonoAnterior', sql.NVarChar(30),   limpios.NoTelefonoAnterior)
            /* Quién asignó = usuario del sistema que registra el movimiento. */
            .input('IdUsuarioAsigno',    sql.Int,            idUsuario ?? null)
            .input('FechaAsignacion',    sql.Date,           limpios.FechaAsignacion || null)
            .input('RespaldoWA',         sql.Bit,            limpios.RespaldoWA ? 1 : 0)
            .input('LineaNueva',         sql.Bit,            limpios.LineaNueva ? 1 : 0)
            .input('Observaciones',      sql.NVarChar(1000), texto(limpios.Observaciones))
            .input('IdUsuarioAlta',      sql.Int,            idUsuario ?? null)
            .query(`
                INSERT INTO dbo.${TABLA} (
                    IdActivoFijoEQ, NombreTelefono, IMEI1, IMEI2, NoTelefono,
                    IdCompaniaCelular, IdPuesto, CorreoAsignado,
                    IdCoordinadorCelular, IdGerenteCelular, NoTelefonoAnterior,
                    IdUsuarioAsigno, FechaAsignacion, RespaldoWA, LineaNueva,
                    Observaciones, Activo, IdUsuarioAlta, FechaAlta
                ) VALUES (
                    @IdActivoFijoEQ, @NombreTelefono, @IMEI1, @IMEI2, @NoTelefono,
                    @IdCompaniaCelular, @IdPuesto, @CorreoAsignado,
                    @IdCoordinadorCelular, @IdGerenteCelular, @NoTelefonoAnterior,
                    @IdUsuarioAsigno, @FechaAsignacion, @RespaldoWA, @LineaNueva,
                    @Observaciones, 1, @IdUsuarioAlta, ${AHORA_MEXICO}
                );
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS IdCelular;
            `);

        const idCelular = r.recordset[0].IdCelular;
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

            /* Si el activo ya traía número desde Activo Fijo, se registra en
               el stock como asignado: inventario de números y equipo
               siempre cuadran. */
            await asegurarStockAsignado(pool, {
                numero:       activo.NoTelefono,
                idCompania:   limpios.IdCompaniaCelular,
                idCelular,
                idUsuario,
                nombreUsuario: nombreAlta
            });
        }

        return {
            ok: true,
            mensaje: 'Activo agregado al módulo de Celulares correctamente.',
            id: idCelular
        };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: 'Ese activo ya tiene ficha en el módulo de Celulares.' };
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
        const dup = await validarDuplicados(pool, limpios, antes.IdActivoFijoEQ);
        if (dup) return { ok: false, mensaje: dup };

        const numeroOcupado = await activoQueTieneNumero(pool, limpios.NoTelefono, antes.IdActivoFijoEQ);
        if (numeroOcupado) {
            return {
                ok: false,
                mensaje: `El número ${limpios.NoTelefono} ya está asignado al teléfono "${numeroOcupado.NombreTelefono}".`
            };
        }

        /* ¿Cambió el responsable? Sólo en la reasignación se reescribe
           quién asignó; el resto de las ediciones conserva al autor
           original. */
        const asignoCambia =
            Number(limpios.IdUsuarioAsignado ?? 0) !== Number(antes.IdUsuarioAsignado ?? 0);

        const r = await pool.request()
            .input('Id',                 sql.Int,            id)
            .input('NombreTelefono',     sql.NVarChar(150),  texto(limpios.NombreTelefono))
            .input('IdMarcaCelular',     sql.Int,            limpios.IdMarcaCelular || null)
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
            .input('NoTelefonoAnterior', sql.NVarChar(30),   limpios.NoTelefonoAnterior)
            /* Quién asignó siempre es el usuario del sistema: sólo cambia
               cuando el teléfono cambia de usuario asignado (reasignación). */
            .input('IdUsuarioAsigno',    sql.Int,            asignoCambia
                ? (idUsuario ?? null)
                : (antes.IdUsuarioAsigno ?? null))
            .input('FechaAsignacion',    sql.Date,           limpios.FechaAsignacion || null)
            .input('RespaldoWA',         sql.Bit,            limpios.RespaldoWA ? 1 : 0)
            .input('LineaNueva',         sql.Bit,            limpios.LineaNueva ? 1 : 0)
            .input('Observaciones',      sql.NVarChar(1000), texto(limpios.Observaciones))
            .input('IdUsuarioMod',       sql.Int,            idUsuario ?? null)
            .query(`
                UPDATE dbo.${TABLA} SET
                    NombreTelefono        = @NombreTelefono,
                    IdMarcaCelular        = @IdMarcaCelular,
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
                    NoTelefonoAnterior    = @NoTelefonoAnterior,
                    IdUsuarioAsigno       = @IdUsuarioAsigno,
                    FechaAsignacion       = @FechaAsignacion,
                    RespaldoWA            = @RespaldoWA,
                    LineaNueva            = @LineaNueva,
                    Observaciones         = @Observaciones,
                    IdUsuarioModificacion = @IdUsuarioMod,
                    FechaModificacion     = ${AHORA_MEXICO}
                WHERE IdCelular = @Id
            `);

        if (r.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El teléfono ya no existe.' };
        }

        const activo = await obtenerActivoCelular(pool, antes.IdActivoFijoEQ);
        await actualizarActivoFijo(pool, activo, limpios, idUsuario);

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
        const numeroOcupado = await activoQueTieneNumero(pool, actual.NoTelefono, actual.IdActivoFijoEQ);
        if (numeroOcupado) {
            return {
                ok: false,
                mensaje: `No se puede restaurar: el número ${actual.NoTelefono} ya está asignado al teléfono "${numeroOcupado.NombreTelefono}".`
            };
        }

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

function numeroAsignadoEnActivoSql(numeroSql) {
    return `EXISTS (
        SELECT 1
        FROM dbo.${TABLA_ACTIVO} activoNumero
        INNER JOIN dbo.ActivoFijoTipos tipoNumero
            ON tipoNumero.IdTipo = activoNumero.IdTipo
        LEFT JOIN dbo.ActivoFijoEstatus estatusNumero
            ON estatusNumero.IdEstatus = activoNumero.IdEstatus
        WHERE activoNumero.NoTelefono = ${numeroSql}
          AND ${catalogosDB.tiposCelularSql('tipoNumero')}
          AND (estatusNumero.Nombre IS NULL OR estatusNumero.Nombre <> N'BAJA')
    )`;
}

function estadoEfectivoStockSql(alias = 's') {
    return `CASE WHEN ${numeroAsignadoEnActivoSql(`${alias}.NoTelefono`)}
                THEN N'Asignado' ELSE ${alias}.Estado END`;
}

async function activoQueTieneNumero(pool, numero, idActivoExcluir = null) {
    const valor = numeroTelefono(numero);
    if (!valor) return null;
    const r = await pool.request()
        .input('Numero', sql.NVarChar(30), valor)
        .input('IdActivoExcluir', sql.Int, idActivoExcluir)
        .query(`
            SELECT TOP 1 activoNumero.IdActivoFijoEQ,
                   COALESCE(NULLIF(LTRIM(RTRIM(ISNULL(marcaNumero.Nombre + N' ', N'') +
                                                    ISNULL(modeloNumero.Nombre, N''))), N''),
                            NULLIF(LTRIM(RTRIM(activoNumero.NoSerie)), N''), N'SIN NOMBRE') AS NombreTelefono
            FROM dbo.${TABLA_ACTIVO} activoNumero
            INNER JOIN dbo.ActivoFijoTipos tipoNumero
                ON tipoNumero.IdTipo = activoNumero.IdTipo
            LEFT JOIN dbo.ActivoFijoEstatus estatusNumero
                ON estatusNumero.IdEstatus = activoNumero.IdEstatus
            LEFT JOIN dbo.ActivoFijoMarcas marcaNumero
                ON marcaNumero.IdMarca = activoNumero.IdMarca
            LEFT JOIN dbo.ActivoFijoModelos modeloNumero
                ON modeloNumero.IdModelo = activoNumero.IdModelo
            WHERE activoNumero.NoTelefono = @Numero
              AND (@IdActivoExcluir IS NULL OR activoNumero.IdActivoFijoEQ <> @IdActivoExcluir)
              AND ${catalogosDB.tiposCelularSql('tipoNumero')}
              AND (estatusNumero.Nombre IS NULL OR estatusNumero.Nombre <> N'BAJA')
            ORDER BY activoNumero.IdActivoFijoEQ
        `);
    return r.recordset[0] ?? null;
}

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
            SELECT e.IdCelular, e.IdActivoFijoEQ, af.NoTelefono,
                   COALESCE(NULLIF(LTRIM(RTRIM(ISNULL(ma.Nombre + N' ', N'') + ISNULL(mo.Nombre, N''))), N''),
                            NULLIF(LTRIM(RTRIM(af.NoSerie)), N''), N'SIN NOMBRE') AS NombreTelefono,
                   af.IdUsuarioAsignado, ua.Nombre AS UsuarioAsignado,
                   af.IdCartera, car.Nombre AS Cartera
            FROM dbo.${TABLA} e
            INNER JOIN dbo.${TABLA_ACTIVO} af ON af.IdActivoFijoEQ = e.IdActivoFijoEQ
            LEFT JOIN dbo.ActivoFijoMarcas ma ON ma.IdMarca = af.IdMarca
            LEFT JOIN dbo.ActivoFijoModelos mo ON mo.IdModelo = af.IdModelo
            LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = af.IdUsuarioAsignado
            LEFT JOIN dbo.ActivoFijoCarteras car ON car.IdCartera = af.IdCartera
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
        where.push(`CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                         THEN N'Asignado' ELSE s.Estado END = @Estado`);
        request.input('Estado', sql.NVarChar(20), estado);
    }

    if (filtros.idCompania) {
        where.push('s.IdCompaniaCelular = @IdCompania');
        request.input('IdCompania', sql.Int, filtros.idCompania);
    }
    if (filtros.idCartera) {
        where.push(`CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                         THEN asignado.IdCartera ELSE e.IdCartera END = @IdCartera`);
        request.input('IdCartera', sql.Int, filtros.idCartera);
    }
    if (filtros.idUsuarioAsignado) {
        where.push(`CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                         THEN asignado.IdUsuarioAsignado ELSE e.IdUsuarioAsignado END = @IdUsuarioAsignado`);
        request.input('IdUsuarioAsignado', sql.Int, filtros.idUsuarioAsignado);
    }

    const busqueda = String(filtros.busqueda || '').trim();
    if (busqueda) {
        where.push(`(
            s.NoTelefono LIKE @Q OR co.Nombre LIKE @Q
            OR COALESCE(asignado.NombreTelefono, e.NombreTelefono) LIKE @Q
            OR COALESCE(asignado.UsuarioAsignado, ua.Nombre) LIKE @Q
            OR COALESCE(asignado.Cartera, car.Nombre) LIKE @Q
            OR s.Observaciones LIKE @Q
        )`);
        request.input('Q', sql.NVarChar(160), `%${busqueda}%`);
    }

    const r = await request.query(`
        SELECT s.IdStockNumero,
               s.NoTelefono,
               s.IdCompaniaCelular,
               co.Nombre AS Compania,
               CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                    THEN N'Asignado' ELSE s.Estado END AS Estado,
               CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                    THEN asignado.IdCelular ELSE s.IdCelular END AS IdCelular,
               CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                    THEN asignado.NombreTelefono ELSE e.NombreTelefono END AS NombreTelefono,
               CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                    THEN asignado.IMEI1 ELSE e.IMEI1 END AS IMEI1,
               CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                    THEN asignado.IdUsuarioAsignado ELSE e.IdUsuarioAsignado END AS IdUsuarioAsignado,
               CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                    THEN asignado.UsuarioAsignado ELSE ua.Nombre END AS UsuarioAsignado,
               CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                    THEN asignado.IdCartera ELSE e.IdCartera END AS IdCartera,
               CASE WHEN asignado.IdActivoFijoEQ IS NOT NULL
                    THEN asignado.Cartera ELSE car.Nombre END AS Cartera,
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
        OUTER APPLY (
            SELECT TOP 1
                   activoNumero.IdActivoFijoEQ,
                   moduloNumero.IdCelular,
                   COALESCE(NULLIF(LTRIM(RTRIM(ISNULL(marcaNumero.Nombre + N' ', N'') +
                                                    ISNULL(modeloNumero.Nombre, N''))), N''),
                            NULLIF(LTRIM(RTRIM(activoNumero.NoSerie)), N''), N'SIN NOMBRE') AS NombreTelefono,
                   activoNumero.IMEI1,
                   activoNumero.IdUsuarioAsignado,
                   usuarioNumero.Nombre AS UsuarioAsignado,
                   activoNumero.IdCartera,
                   carteraNumero.Nombre AS Cartera
            FROM dbo.${TABLA_ACTIVO} activoNumero
            INNER JOIN dbo.ActivoFijoTipos tipoNumero
                ON tipoNumero.IdTipo = activoNumero.IdTipo
            LEFT JOIN dbo.ActivoFijoEstatus estatusNumero
                ON estatusNumero.IdEstatus = activoNumero.IdEstatus
            LEFT JOIN dbo.CelularesEquipos moduloNumero
                ON moduloNumero.IdActivoFijoEQ = activoNumero.IdActivoFijoEQ
               AND moduloNumero.Activo = 1
            LEFT JOIN dbo.ActivoFijoMarcas marcaNumero
                ON marcaNumero.IdMarca = activoNumero.IdMarca
            LEFT JOIN dbo.ActivoFijoModelos modeloNumero
                ON modeloNumero.IdModelo = activoNumero.IdModelo
            LEFT JOIN dbo.ActivoFijoUsuariosAsignados usuarioNumero
                ON usuarioNumero.IdUsuarioAsignado = activoNumero.IdUsuarioAsignado
            LEFT JOIN dbo.ActivoFijoCarteras carteraNumero
                ON carteraNumero.IdCartera = activoNumero.IdCartera
            WHERE activoNumero.NoTelefono = s.NoTelefono
              AND ${catalogosDB.tiposCelularSql('tipoNumero')}
              AND (estatusNumero.Nombre IS NULL OR estatusNumero.Nombre <> N'BAJA')
            ORDER BY activoNumero.IdActivoFijoEQ
        ) asignado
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
            const activoAsignado = await activoQueTieneNumero(pool, numero);
            if (activoAsignado) {
                omitidos.push({
                    numero,
                    motivo: `ya está asignado al teléfono "${activoAsignado.NombreTelefono}"`
                });
                continue;
            }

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
                           ${estadoEfectivoStockSql('s')} AS Estado,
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

        const activoAsignado = await activoQueTieneNumero(pool, nuevo.NoTelefono, antes.IdActivoFijoEQ);
        if (activoAsignado) {
            return {
                ok: false,
                mensaje: `El número ${nuevo.NoTelefono} ya está asignado al teléfono "${activoAsignado.NombreTelefono}".`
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
                      AND NOT ${numeroAsignadoEnActivoSql('stockNuevo.NoTelefono')}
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
                .input('IdActivo',   sql.Int,          antes.IdActivoFijoEQ)
                .input('Numero',     sql.NVarChar(30), nuevo.NoTelefono)
                .input('Anterior',   sql.NVarChar(30), antes.NoTelefono)
                .input('IdCompania', sql.Int,          nuevo.IdCompaniaCelular ?? antes.IdCompaniaCelular ?? null)
                .input('IdUsuario',  sql.Int,          idUsuario ?? null)
                .query(`
                    UPDATE dbo.${TABLA_ACTIVO}
                    SET NoTelefono = @Numero,
                        IdUsuarioModificacion = @IdUsuario,
                        FechaModificacion = ${AHORA_MEXICO}
                    WHERE IdActivoFijoEQ = @IdActivo;
                    IF @@ROWCOUNT = 0
                        THROW 50000, N'El equipo de Activo Fijo ya no existe.', 1;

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
    const cambios = await historial(id);
    return { equipo, cambios, generadoPor };
}

/* =========================================================
   CATÁLOGOS DEL MÓDULO (CRUD con soft delete)
   ========================================================= */
function configCatalogo(clave) {
    const cfg = CATALOGOS[clave];
    if (!cfg) throw new Error(`Catálogo de celulares desconocido: "${clave}".`);
    return cfg;
}

async function listarCatalogo(clave, filtros = {}) {
    await requerirEsquema();
    const cfg = configCatalogo(clave);

    /* Catálogo compartido con Activo Fijo (marcas): se lee con su capa. */
    if (cfg.delegado) {
        const filas = await catalogosDB.listar(cfg.delegado, filtros);
        return filas.map(f => ({ Id: f[cfg.pk], Nombre: f.Nombre, Activo: f.Activo }));
    }

    const pool = await getPool();
    const where = filtros.incluirInactivos ? '1=1' : 'Activo = 1';
    const r = await pool.request().query(`
        SELECT ${cfg.pk} AS Id, Nombre, Activo
        FROM dbo.${cfg.tabla}
        WHERE ${where}
        ORDER BY Nombre
    `);
    return r.recordset;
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

        const activo = datos?.Activo === undefined ? 1 : (datos.Activo ? 1 : 0);
        const r = await pool.request()
            .input('Id',     sql.Int, id)
            .input('Nombre', sql.NVarChar(150), nombre)
            .input('Activo', sql.Bit, activo)
            .query(`
                UPDATE dbo.${cfg.tabla}
                SET Nombre = @Nombre, Activo = @Activo
                WHERE ${cfg.pk} = @Id
            `);
        if (r.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El registro del catálogo ya no existe.' };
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
        const usos = await pool.request()
            .input('Id', sql.Int, id)
            .query(`SELECT COUNT(*) AS Total FROM dbo.${TABLA} WHERE ${cfg.campoEquipo} = @Id`);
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
    const [marcas, companias, coordinadores, gerentes, carteras, usuariosAsignados, puestos, usuarios] =
        await Promise.all([
            listarCatalogo('marcas'),
            listarCatalogo('companias'),
            listarCatalogo('coordinadores'),
            listarCatalogo('gerentes'),
            listarCarteras(),
            listarUsuariosAsignados(),
            listarPuestos(),
            listarUsuarios()
        ]);
    return { marcas, companias, coordinadores, gerentes, carteras, usuariosAsignados, puestos, usuarios };
}

module.exports = {
    listar, listarActivosDisponibles, obtener, crear, actualizar,
    eliminar, restaurar, eliminarDefinitivo,
    historial, inventarioNumeros, obtenerParaPDF,
    /* Stock de números (chips) y trazabilidad */
    listarStock, altaNumeros, bajaNumero, cambiarNumero, movimientosNumero,
    ESTADOS_STOCK,
    listarCatalogo, crearCatalogo, actualizarCatalogo, eliminarCatalogo,
    listarCarteras, listarUsuariosAsignados, listarPuestos, listarUsuarios, catalogos,
    CAMPOS_CONTROL
};
