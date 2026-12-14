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
     CelularesCompanias              → catálogo propio

   Coordinadores y Gerentes NO son catálogos propios: son personas con un
   rol en una cartera. Viven en el modelo unificado que comparten Activo
   Fijo y Responsivas (ver scripts/activo-fijo-roles-unificados.sql):
       ActivoFijoUsuariosAsignados → la persona
       ActivoFijoPuestos           → el rol
       ActivoFijoUsuariosCarteras  → persona + cartera + rol
   Las vistas CelularesCoordinadores / CelularesGerentes publican esas
   personas con su rol para que las lecturas del módulo sigan igual.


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
/* Generador del PDF de la responsiva. Se usa aquí (y no sólo en main.js)
   porque la responsiva se genera al pedir la firma: ya no se sube a mano. */
const celularPDF = require('./celular-pdf');
/* Dónde vive la página pública de firma (raíz del sitio o carpeta).
   Se lee en cada llamada, así cambiarla no exige reiniciar la app. */
const firmapagina = require('./celulares-firma-pagina');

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
    /* `marca: true` = el catálogo puede llevar IdMarcaCelular (columna
       opcional que agrega scripts/celulares-catalogos.sql para que el alta
       por USB filtre los modelos por la marca que reporta el teléfono). */
    modelos: {
        tabla: 'CelularesModelos', pk: 'IdModeloCelular', etiqueta: 'Modelo',
        campoEquipo: 'IdModeloCelular', marca: true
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

/* Estado de la responsiva de un teléfono.
   ---------------------------------------------------------
   La responsiva que el sistema GENERA nace sin firmar; la que se sube a
   mano ya viene firmada. Se distinguen por la solicitud de firma ligada a
   ESA MISMA versión del PDF:
     · existe solicitud 'Pendiente' → falta firmar
     · existe solicitud 'Firmada'   → ya quedó firmada (digital o a mano)
     · no hay solicitud             → la versión llegó firmada en papel
   Cuando la tabla de firmas todavía no está instalada se conserva el
   criterio anterior (versión ≠ NULL = firmada) para no romper nada. */
function caseEstadoResponsiva() {
    const base = `CASE WHEN e.IdUsuarioAsignado IS NULL THEN N'No requerida'
             WHEN e.IdGestorCelular IS NULL THEN N'Pendiente de gestor'
             WHEN rv.IdVersionResponsiva IS NULL THEN N'Pendiente de firma'`;
    if (_firmasInstaladas !== true) {
        return `${base}
             ELSE N'Firmada' END`;
    }
    return `${base}
             WHEN EXISTS (SELECT 1 FROM dbo.${TABLA_FIRMAS} fx
                          WHERE fx.IdCelular = e.IdCelular
                            AND fx.IdResponsivaVersion = rv.IdVersionResponsiva
                            AND fx.Estado = N'Firmada') THEN N'Firmada'
             ELSE N'Pendiente de firma' END`;
}

/* Columnas del modelo de lectura (una sola definición para todas las
   consultas del módulo). Los datos del teléfono salen de su propia ficha. */
function columnasEquipo(conLineas = false) {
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
        ${caseEstadoResponsiva()} AS EstadoResponsiva,
        rv.IdVersionResponsiva,
        rv.NumeroVersion AS VersionResponsiva,
        CONVERT(varchar(19), rv.FechaCarga, 120) AS FechaResponsiva,
        totalResp.Total AS TotalResponsivas${conLineas ? LINEAS_COLUMNAS : ''}`;
}

/* =========================================================
   LÍNEAS DEL TELÉFONO (scripts/celulares-lineas-firmas.sql)
   ---------------------------------------------------------
   Un teléfono puede traer varias líneas y cada una dice qué WhatsApp
   tiene. La línea principal sigue siendo CelularesEquipos.NoTelefono,
   así que el listado, el stock, el PDF y el alta por USB no cambian.

   Las columnas extra se agregan SÓLO si la tabla existe: las
   instalaciones que todavía no corren el script siguen funcionando.
   ========================================================= */
const LINEAS_COLUMNAS = `,
        (SELECT COUNT(*)
         FROM dbo.CelularesEquiposLineas lc
         WHERE lc.IdCelular = e.IdCelular AND lc.Activo = 1) AS TotalLineas,
        (SELECT STUFF((
            SELECT N'; ' + ll.NoTelefono
                   + CASE WHEN ll.TipoWhatsapp = N'Ninguno' THEN N''
                          ELSE N' · ' + ll.TipoWhatsapp END
            FROM dbo.CelularesEquiposLineas ll
            WHERE ll.IdCelular = e.IdCelular AND ll.Activo = 1
            ORDER BY ll.EsPrincipal DESC, ll.Orden, ll.NoTelefono
            FOR XML PATH(''), TYPE
         ).value('.', 'nvarchar(max)'), 1, 2, N'')) AS LineasResumen`;

/* ¿Ya está aplicada la migración de líneas? Se pregunta una vez por proceso;
   mientras la respuesta sea "no" se vuelve a preguntar, para que baste con
   correr el script y refrescar la pantalla. */
let _lineasInstaladas = false;
async function lineasDisponibles(pool) {
    if (_lineasInstaladas) return true;
    try {
        const r = await (pool || await getPool()).request().query(
            `SELECT CASE WHEN OBJECT_ID(N'dbo.CelularesEquiposLineas', N'U') IS NULL
                         THEN 0 ELSE 1 END AS Existe`
        );
        _lineasInstaladas = Boolean(r.recordset[0] && r.recordset[0].Existe);
    } catch (err) {
        _lineasInstaladas = false;
    }
    return _lineasInstaladas;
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
            /* La versión vigente es la del RESPONSABLE actual, no la de la
               revisión actual. Antes se exigía la misma RevisionResponsiva y
               eso escondía la responsiva entera: la revisión sube sola cuando
               se renombra un catálogo (modelo, accesorio…) y ninguna versión
               guardada la cumplía, así que el APPLY devolvía NULL y el estado
               caía en "Pendiente de firma" aunque el teléfono ya estuviera
               firmado. Ahora se prefiere la revisión al día y, si todavía no
               hay versión de esa revisión, se muestra la última del mismo
               responsable (la firmada). Al cambiar de responsable sigue sin
               haber versión suya: eso sí debe decir "Pendiente de firma". */
            SELECT TOP (1) r.IdVersionResponsiva, r.NumeroVersion, r.FechaCarga,
                           r.RevisionResponsiva
            FROM dbo.${TABLA_RESPONSIVAS} r
            WHERE r.IdCelular = e.IdCelular
              AND r.IdUsuarioAsignado = e.IdUsuarioAsignado
            ORDER BY CASE WHEN r.RevisionResponsiva = e.RevisionResponsiva
                          THEN 0 ELSE 1 END,
                     r.NumeroVersion DESC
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

    /* Se deja cacheado si existe la tabla de firmas: las consultas de
       lectura lo necesitan para saber si la responsiva ya se firmó. La
       primera vez cuesta una consulta; después sale de la caché. */
    await firmasDisponibles(pool);
}

/* =========================================================
   LISTAR
   filtros: { soloEliminados, busqueda }
   ========================================================= */
async function listar(filtros = {}) {
    await requerirEsquema();
    const pool = await getPool();
    const request = pool.request();

    /* Con la migración de líneas aplicada se puede buscar por CUALQUIER
       número del teléfono, no sólo por el principal. */
    const conLineas = await lineasDisponibles(pool);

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
            ${conLineas ? `OR EXISTS (
                SELECT 1 FROM dbo.CelularesEquiposLineas lb
                WHERE lb.IdCelular = e.IdCelular AND lb.Activo = 1
                  AND lb.NoTelefono LIKE @Q
            )` : ''}
        )`);
        request.input('Q', sql.NVarChar(160), `%${busqueda}%`);
    }

    const r = await request.query(`
        SELECT ${columnasEquipo(conLineas)}
        FROM dbo.${TABLA} e
        ${JOINS}
        WHERE ${where.join(' AND ')}
        /* Mismo criterio que Inventario de Activo Fijo: agrupado por cartera.
           Los equipos sin cartera van al final (en SQL Server los NULL salen
           primero al ordenar ascendente) y dentro de cada cartera se ordena
           por marca y nombre del teléfono para que la tabla no "baile". */
        ORDER BY CASE WHEN car.Nombre IS NULL OR LTRIM(RTRIM(car.Nombre)) = '' THEN 1 ELSE 0 END,
                 car.Nombre,
                 CASE WHEN ma.Nombre IS NULL THEN 1 ELSE 0 END, ma.Nombre,
                 CASE WHEN e.NombreTelefono IS NULL OR LTRIM(RTRIM(e.NombreTelefono)) = '' THEN 1 ELSE 0 END,
                 e.NombreTelefono,
                 e.NoTelefono,
                 e.IdCelular
    `);
    return r.recordset;
}

/* =========================================================
   OBTENER
   ========================================================= */
async function obtener(id) {
    await requerirEsquema();
    const pool = await getPool();
    const conLineas = await lineasDisponibles(pool);
    const r = await pool.request()
        .input('Id', sql.Int, id)
        .query(`
            SELECT ${columnasEquipo(conLineas)}
            FROM dbo.${TABLA} e
            ${JOINS}
            WHERE e.IdCelular = @Id
        `);
    const equipo = r.recordset[0] ?? null;
    if (!equipo) return null;

    equipo.IdAccesorios = equipo.IdAccesorios
        ? equipo.IdAccesorios.split(',').map(Number).filter(Number.isInteger)
        : [];

    /* Líneas del teléfono (número + WhatsApp de cada una). */
    equipo.Lineas = conLineas ? await lineasDeCelular(id, pool) : [];
    return equipo;
}

/* =========================================================
   DETALLE TÉCNICO (lo que el teléfono reportó por USB/ADB)
   ---------------------------------------------------------
   El listado sólo conoce las columnas de CelularesEquipos. Todo lo que el
   teléfono publicó al darse de alta por USB vive en la tabla aditiva
   CelularesEquiposAdb, y la vista vw_CelularesEquiposAdbFicha devuelve UNA
   fila por teléfono con su lectura MÁS RECIENTE (MAX(IdEquipoAdb)). Esa es
   la fuente del detalle: nunca se mezclan lecturas viejas de otro equipo.

   La consulta se hace por IdCelular (la llave del listado) y no por número
   de serie: el mismo teléfono puede reingresar y cambiar de serie, y buscar
   por serie devolvería la ficha de otro renglón.

   Si el script scripts/celulares-adb.sql no está aplicado, la vista o la
   tabla no existen: se devuelve `disponible: false` con el motivo, y el
   detalle del teléfono se sigue mostrando igual.
   ========================================================= */
const TABLA_ADB = 'CelularesEquiposAdb';
const VISTA_ADB = 'vw_CelularesEquiposAdbFicha';

/* Columnas de la vista que se devuelven al detalle. Lista explícita (no
   SELECT *) para que un cambio futuro de la vista no rompa la interfaz. */
const CAMPOS_FICHA_ADB = [
    'IdEquipoAdb', 'NumeroSerie', 'MarcaDetectada', 'ModeloDetectado',
    'VersionAndroid', 'VersionSdk', 'NombreDispositivo', 'Producto', 'ModoLectura',
    'EstadoSim', 'OperadorSim', 'OperadorCodigoSim', 'PaisSim', 'IccidSim', 'CompaniaSim',
    'RamTotalMb', 'RamDisponibleMb', 'AlmacenamientoTotalMb', 'AlmacenamientoLibreMb',
    'CpuModelo', 'CpuNucleos', 'PantallaResolucion', 'PantallaDensidad',
    'BateriaNivel', 'BateriaSalud', 'BateriaEstado', 'BateriaTemperatura',
    'AppsUsuario', 'AppsTotales', 'CuentasTotal', 'CuentasGoogle', 'CuentasTipos', 'CuentaGoogle',
    'AndroidId', 'BuildId', 'BuildDisplay', 'BuildFingerprint', 'BuildFecha',
    'BuildTipo', 'BuildTags', 'ParcheSeguridad', 'Arquitectura', 'Plataforma',
    'Hardware', 'Cifrado', 'Root', 'FechaLectura'
];

/* Campos del historial de lecturas (las 5 más recientes del mismo teléfono). */
const CAMPOS_HISTORIAL_ADB = [
    'ModoLectura', 'NumeroSerie', 'MarcaDetectada', 'ModeloDetectado',
    'VersionAndroid', 'EstadoSim', 'OperadorSim', 'RamTotalMb',
    'AlmacenamientoTotalMb', 'CpuNucleos', 'AppsTotales', 'CuentasTotal'
];

/* Columnas que existen hoy en la bitácora. Se consulta una sola vez por
   proceso; si la tabla no existe, el detalle lo informa y no falla. */
let columnasAdb = null;

async function columnasDeBitacora(pool) {
    if (columnasAdb) return columnasAdb;
    const r = await pool.request().query(`
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = '${TABLA_ADB}'
    `);
    columnasAdb = new Set(r.recordset.map(f => f.COLUMN_NAME));
    return columnasAdb;
}

async function obtenerDetalleTecnico(id) {
    const idCelular = Number(id);
    if (!Number.isInteger(idCelular) || idCelular <= 0) {
        return { ok: false, mensaje: 'El identificador del teléfono no es válido.' };
    }

    /* El equipo sale del mismo SELECT del listado: así el detalle y la tabla
       muestran exactamente los mismos datos (mismos JOINs, mismos nombres). */
    const equipo = await obtener(idCelular);
    if (!equipo) {
        return { ok: false, mensaje: 'El teléfono ya no existe o fue eliminado definitivamente.' };
    }

    const pool = await getPool();
    const resultado = {
        ok: true,
        equipo,
        ficha: null,
        lecturas: [],
        disponible: true,
        mensaje: null
    };

    try {
        const disponibles = await columnasDeBitacora(pool);
        if (!disponibles.size) {
            resultado.disponible = false;
            resultado.mensaje = `La tabla ${TABLA_ADB} no existe todavía: ejecuta scripts/celulares-adb.sql para guardar y consultar la ficha técnica.`;
            return resultado;
        }

        /* Ficha: última lectura del teléfono, según la vista. */
        const camposFicha = CAMPOS_FICHA_ADB.filter(c => disponibles.has(c));
        if (camposFicha.length) {
            try {
                const ficha = await pool.request()
                    .input('IdCelular', sql.Int, idCelular)
                    .query(`
                        SELECT TOP (1) ${camposFicha.map(c => `[${c}]`).join(', ')}
                        FROM dbo.${VISTA_ADB}
                        WHERE IdCelular = @IdCelular
                    `);
                resultado.ficha = ficha.recordset[0] ?? null;
            } catch (err) {
                /* La vista puede faltar aunque la tabla exista (script viejo):
                   se cae a leer la tabla, sin romper el detalle. */
                const ficha = await pool.request()
                    .input('IdCelular', sql.Int, idCelular)
                    .query(`
                        SELECT TOP (1) ${camposFicha.map(c => `[${c}]`).join(', ')},
                               CONVERT(varchar(19), FechaAlta, 120) AS FechaLectura
                        FROM dbo.${TABLA_ADB}
                        WHERE IdCelular = @IdCelular
                        ORDER BY IdEquipoAdb DESC
                    `);
                resultado.ficha = ficha.recordset[0] ?? null;
                resultado.mensaje = 'La vista de la ficha no está creada: se leyó directamente la bitácora.';
            }
        }

        /* Historial: las últimas lecturas del mismo IdCelular, para ver si el
           teléfono cambió de SIM, de versión o de capacidad. */
        const camposHistorial = CAMPOS_HISTORIAL_ADB.filter(c => disponibles.has(c));
        if (camposHistorial.length) {
            const historial = await pool.request()
                .input('IdCelular', sql.Int, idCelular)
                .query(`
                    SELECT TOP (5)
                           IdEquipoAdb,
                           ${camposHistorial.map(c => `[${c}]`).join(', ')},
                           CONVERT(varchar(19), FechaAlta, 120) AS FechaLectura
                    FROM dbo.${TABLA_ADB}
                    WHERE IdCelular = @IdCelular
                    ORDER BY IdEquipoAdb DESC
                `);
            resultado.lecturas = historial.recordset;
        }
    } catch (err) {
        resultado.disponible = false;
        resultado.mensaje = 'No se pudo leer la ficha técnica: ' + err.message;
    }

    return resultado;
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

/* Distancia, en horas, entre dos marcas 'aaaa-mm-dd hh:mm:ss' (como las
   entrega SQL Server con CONVERT 120). Se interpretan como UTC las dos para
   que el resultado no dependa de la zona del equipo. Si alguna no se puede
   leer devuelve Infinity, que nunca se toma como "ya está hecho". */
function horasDeDiferencia(a, b) {
    const leer = valor => {
        const m = String(valor ?? '').match(
            /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
        if (!m) return null;
        return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]),
            Number(m[4]), Number(m[5]), Number(m[6] || 0));
    };
    const fa = leer(a);
    const fb = leer(b);
    if (fa === null || fb === null) return Infinity;
    return Math.abs(fa - fb) / 3600000;
}

function normalizarIds(ids) {
    if (!Array.isArray(ids)) return [];
    return [...new Set(ids.map(Number).filter(id => Number.isInteger(id) && id > 0))].sort((a, b) => a - b);
}

/* =========================================================
   LÍNEAS DEL TELÉFONO (número + WhatsApp de cada una)
   ---------------------------------------------------------
   Una línea es un número que vive en el teléfono. La PRINCIPAL es la que
   se sigue guardando en CelularesEquipos.NoTelefono, para no partir en dos
   el listado, el stock, el PDF ni el alta por USB.
   ========================================================= */
const TIPOS_WHATSAPP = ['Ninguno', 'WhatsApp', 'WhatsApp Business'];

/* Devuelve null cuando el cliente NO manda líneas (formularios viejos): así
   no se borra lo ya capturado. Un arreglo —aunque venga vacío— significa
   "estas son mis líneas" y reemplaza lo anterior. */
function normalizarLineas(lista) {
    if (!Array.isArray(lista)) return null;

    const vistas = new Set();
    const limpias = [];
    for (const item of lista) {
        const bruto = (item && typeof item === 'object')
            ? (item.NoTelefono ?? item.Numero)
            : item;
        const numero = numeroTelefono(bruto);
        if (!numero || vistas.has(numero)) continue;
        vistas.add(numero);

        const whatsapp = TIPOS_WHATSAPP.includes(item?.TipoWhatsapp)
            ? item.TipoWhatsapp
            : 'Ninguno';

        limpias.push({
            NoTelefono:        numero,
            IdCompaniaCelular: Number(item?.IdCompaniaCelular) || null,
            TipoWhatsapp:      whatsapp,
            EsPrincipal:       Boolean(item?.EsPrincipal),
            Observaciones:     texto(item?.Observaciones) || null
        });
    }
    return limpias;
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
        Lineas: normalizarLineas(datos.Lineas),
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

/* Líneas activas de un teléfono, en el mismo formato que manda el
   formulario (para poder editarlas sin conversiones). */
async function lineasDeCelular(idCelular, pool) {
    if (!(await lineasDisponibles(pool))) return [];
    try {
        const r = await (pool || await getPool()).request()
            .input('IdCelular', sql.Int, idCelular)
            .query(`
                SELECT l.IdLineaCelular,
                       l.NoTelefono,
                       l.IdCompaniaCelular,
                       co.Nombre AS Compania,
                       l.TipoWhatsapp,
                       l.EsPrincipal,
                       l.Orden,
                       l.Observaciones
                FROM dbo.CelularesEquiposLineas l
                LEFT JOIN dbo.CelularesCompanias co
                       ON co.IdCompaniaCelular = l.IdCompaniaCelular
                WHERE l.IdCelular = @IdCelular AND l.Activo = 1
                ORDER BY l.EsPrincipal DESC, l.Orden, l.NoTelefono
            `);
        return r.recordset;
    } catch (err) {
        /* Si la migración no está aplicada la ficha se sigue mostrando. */
        return [];
    }
}

/* Un número no puede estar activo en dos teléfonos (ni como línea
   secundaria ni como número principal del equipo). Se revisa ANTES de
   abrir la transacción para poder devolver un mensaje entendible. */
async function validarLineasUnicas(pool, lineas, idExcluir = null) {
    if (!Array.isArray(lineas) || lineas.length === 0) return null;
    if (!(await lineasDisponibles(pool))) return null;

    for (const linea of lineas) {
        const numero = linea.NoTelefono;
        if (!numero) continue;
        const dup = await pool.request()
            .input('Numero',    sql.NVarChar(30), numero)
            .input('IdExcluir', sql.Int, idExcluir)
            .query(`
                SELECT TOP 1 Nombre FROM (
                    SELECT e.NombreTelefono AS Nombre
                    FROM dbo.CelularesEquiposLineas l
                    INNER JOIN dbo.CelularesEquipos e ON e.IdCelular = l.IdCelular
                    WHERE l.NoTelefono = @Numero AND l.Activo = 1
                      AND (@IdExcluir IS NULL OR l.IdCelular <> @IdExcluir)
                    UNION ALL
                    SELECT e.NombreTelefono
                    FROM dbo.CelularesEquipos e
                    WHERE e.NoTelefono = @Numero AND e.Activo = 1
                      AND (@IdExcluir IS NULL OR e.IdCelular <> @IdExcluir)
                ) x
            `);
        if (dup.recordset.length > 0) {
            return `El número ${numero} ya está registrado en el teléfono "${dup.recordset[0].Nombre}".`;
        }
    }
    return null;
}

/* Reemplaza las líneas del teléfono dentro de la transacción del alta o
   de la edición. Se borra y se vuelve a insertar (misma estrategia que
   guardarAccesorios): la tabla es un puente sin dependientes y así no
   quedan renglones huérfanos ni duplicados. */
async function guardarLineas(tx, idCelular, lineas, numeroPrincipal = null) {
    await new sql.Request(tx)
        .input('IdCelular', sql.Int, idCelular)
        .query(`DELETE FROM dbo.CelularesEquiposLineas WHERE IdCelular = @IdCelular`);

    const lista = Array.isArray(lineas) ? lineas.filter(l => l && l.NoTelefono) : [];
    if (lista.length === 0) return;

    /* La línea principal es la que coincide con el número del equipo (la
       que usan el listado, el stock y el PDF). Si ninguna coincide se
       respeta la marcada en pantalla y, en último caso, la primera. */
    const principal = numeroTelefono(numeroPrincipal);
    let indicePrincipal = principal ? lista.findIndex(l => l.NoTelefono === principal) : -1;
    if (indicePrincipal < 0) indicePrincipal = lista.findIndex(l => l.EsPrincipal);
    if (indicePrincipal < 0) indicePrincipal = 0;

    for (let i = 0; i < lista.length; i++) {
        const linea = lista[i];
        await new sql.Request(tx)
            .input('IdCelular',         sql.Int,          idCelular)
            .input('NoTelefono',        sql.NVarChar(30),  linea.NoTelefono)
            .input('IdCompaniaCelular', sql.Int,          linea.IdCompaniaCelular || null)
            .input('TipoWhatsapp',      sql.NVarChar(20),  TIPOS_WHATSAPP.includes(linea.TipoWhatsapp)
                                                            ? linea.TipoWhatsapp : 'Ninguno')
            .input('EsPrincipal',       sql.Bit,          i === indicePrincipal ? 1 : 0)
            .input('Orden',             sql.Int,          i)
            .input('Observaciones',     sql.NVarChar(300), texto(linea.Observaciones))
            .query(`
                INSERT INTO dbo.CelularesEquiposLineas
                    (IdCelular, NoTelefono, IdCompaniaCelular, TipoWhatsapp,
                     EsPrincipal, Orden, Activo, FechaAlta, Observaciones)
                VALUES (@IdCelular, @NoTelefono, @IdCompaniaCelular, @TipoWhatsapp,
                        @EsPrincipal, @Orden, 1, ${AHORA_MEXICO}, @Observaciones)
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
                   /* Tipo de movimiento: separa el alta y los eventos de
                      firma/responsiva de los cambios de campo, para que el
                      historial diga de un vistazo QUÉ pasó y no sólo qué
                      columna cambió. Se calcula aquí (servidor) para que el
                      renderer y el PDF clasifiquen igual. */
                   CASE
                       WHEN h.Campo = N'Alta del teléfono' THEN N'Alta'
                       WHEN h.Campo IN (N'Solicitud de firma', N'Re-firma de responsiva', N'Firma cancelada') THEN N'Firma'
                       WHEN h.Campo IN (N'Responsiva generada', N'Responsiva firmada', N'Firma digital estampada') THEN N'Responsiva'
                       ELSE N'Cambio'
                   END AS Tipo,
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

        /* Líneas múltiples (scripts/celulares-lineas-firmas.sql). */
        const conLineas = await lineasDisponibles(pool);
        const lineaDuplicada = await validarLineasUnicas(pool, limpios.Lineas);
        if (lineaDuplicada) return { ok: false, mensaje: lineaDuplicada };

        /* El número principal y cada línea ocupan un renglón del inventario de
           números: se revisa antes de la transacción para que el rechazo sea
           claro y la captura no quede a medias. */
        const stockBloqueado = await validarStockDeLineas(pool, limpios.NoTelefono, limpios.Lineas);
        if (stockBloqueado) return { ok: false, mensaje: stockBloqueado };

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
                /* Quién asignó: por omisión el usuario de la sesión, pero el
                   alta por USB permite indicar explícitamente a otra persona. */
                .input('IdUsuarioAsigno',    sql.Int,            limpios.IdUsuarioAsigno || idUsuario || null)
                .input('FechaAsignacion',    sql.Date,           limpios.FechaAsignacion || null)
                .input('LineaNueva',         sql.Bit,            limpios.LineaNueva ? 1 : 0)
                /* Respaldo de WhatsApp y revisión de responsiva: el alta por
                   USB los captura; el formulario tradicional usa los valores
                   por omisión (sin respaldo / revisión 1). */
                .input('RespaldoWA',         sql.Bit,            limpios.RespaldoWA ? 1 : 0)
                .input('RevisionResponsiva', sql.Int,            Number(limpios.RevisionResponsiva) || 1)
                .input('Observaciones',      sql.NVarChar(1000), texto(limpios.Observaciones))
                .input('IdUsuarioAlta',      sql.Int,            idUsuario ?? null)
                .query(`
                    INSERT INTO dbo.${TABLA} (
                        NombreTelefono, IdMarcaCelular, IdModeloCelular, IdSistemaOperativoCelular,
                        IMEI1, IMEI2, NoTelefono,
                        IdCompaniaCelular, IdUsuarioAsignado, IdPuesto, CorreoAsignado, IdCartera,
                        IdCoordinadorCelular, IdGerenteCelular, IdGestorCelular, NoTelefonoAnterior,
                        IdUsuarioAsigno, FechaAsignacion, LineaNueva, RevisionResponsiva,
                        RespaldoWA, Observaciones, Activo, IdUsuarioAlta, FechaAlta
                    ) VALUES (
                        @NombreTelefono, @IdMarcaCelular, @IdModeloCelular, @IdSistemaOperativoCelular,
                        @IMEI1, @IMEI2, @NoTelefono,
                        @IdCompaniaCelular, @IdUsuarioAsignado, @IdPuesto, @CorreoAsignado, @IdCartera,
                        @IdCoordinadorCelular, @IdGerenteCelular, @IdGestorCelular, @NoTelefonoAnterior,
                        @IdUsuarioAsigno, @FechaAsignacion, @LineaNueva, @RevisionResponsiva,
                        @RespaldoWA, @Observaciones, 1, @IdUsuarioAlta, ${AHORA_MEXICO}
                    );
                    SELECT CAST(SCOPE_IDENTITY() AS INT) AS IdCelular;
                `);

            idCelular = r.recordset[0].IdCelular;
            await guardarAccesorios(tx, idCelular, limpios.IdAccesorios);
            /* `null` = el cliente no manda líneas (formularios viejos): no se
               toca nada. Un arreglo, aunque venga vacío, reemplaza lo previo. */
            if (conLineas && limpios.Lineas) {
                await guardarLineas(tx, idCelular, limpios.Lineas, limpios.NoTelefono);
            }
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

            /* Cada línea del teléfono ocupa un número del stock, no sólo el
               principal (antes una segunda línea se quedaba como "Disponible"
               y el mismo número se ofrecía para otro equipo). */
            await sincronizarStockDeLineas(pool, {
                idCelular,
                idCompania:   limpios.IdCompaniaCelular,
                idUsuario,
                nombreUsuario: nombreAlta,
                principal:    nuevo.NoTelefono,
                numeros:      [nuevo.NoTelefono, ...(Array.isArray(nuevo.Lineas) ? nuevo.Lineas : [])]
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

        /* Líneas múltiples: se valida el número de cada línea contra los
           demás teléfonos antes de abrir la transacción. */
        const conLineas = await lineasDisponibles(pool);
        const lineaDuplicada = await validarLineasUnicas(pool, limpios.Lineas, id);
        if (lineaDuplicada) return { ok: false, mensaje: lineaDuplicada };

        /* Revisión del inventario de números: no se puede asignar aquí un
           número dado de baja ni uno que ya vive en otro teléfono activo. */
        const stockBloqueado = await validarStockDeLineas(pool, limpios.NoTelefono, limpios.Lineas, id);
        if (stockBloqueado) return { ok: false, mensaje: stockBloqueado };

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
                if (conLineas && limpios.Lineas) {
                    await guardarLineas(tx, id, limpios.Lineas, limpios.NoTelefono);
                }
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

        /* El stock sigue al teléfono completo: el principal y cada línea
           quedan asignados, y los números que se cambiaron o se quitaron
           regresan al stock disponible (con su movimiento registrado). */
        const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);
        const lineasAntes   = Array.isArray(antes.Lineas) ? antes.Lineas : [];
        const lineasDespues = Array.isArray(despues?.Lineas) ? despues.Lineas : [];

        await sincronizarStockDeLineas(pool, {
            idCelular:    id,
            idCompania:   despues?.IdCompaniaCelular,
            idUsuario,
            nombreUsuario,
            principal:    despues?.NoTelefono,
            numeros:      [despues?.NoTelefono, ...lineasDespues],
            numerosAntes: [antes.NoTelefono, ...lineasAntes]
        });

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

        /* Si el número (o alguna línea) se asignó a otro teléfono activo
           mientras este estaba eliminado, restaurarlo dejaría el mismo número
           en dos equipos. */
        const stockBloqueado = await validarStockDeLineas(pool, actual.NoTelefono, actual.Lineas, id);
        if (stockBloqueado) return { ok: false, mensaje: `No se puede restaurar: ${stockBloqueado}` };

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
        /* Al restaurar, el teléfono vuelve con todas sus líneas: cada una
           recupera su renglón del stock. */
        await sincronizarStockDeLineas(pool, {
            idCelular:    id,
            idCompania:   actual.IdCompaniaCelular,
            idUsuario,
            nombreUsuario: await nombreUsuarioSistema(pool, idUsuario),
            principal:    actual.NoTelefono,
            numeros:      [actual.NoTelefono, ...(Array.isArray(actual.Lineas) ? actual.Lineas : [])]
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

/* Renglón del stock de un número. `null` cuando el stock no está instalado
   o el número todavía no existe: en los dos casos se puede capturar. */
async function filaStockDeNumero(pool, numero) {
    const limpio = numeroTelefono(numero);
    if (!limpio) return null;
    if (!(await stockEnBD())) return null;

    const r = await pool.request()
        .input('Numero', sql.NVarChar(30), limpio)
        .query(`
            SELECT TOP 1 s.IdStockNumero, s.NoTelefono, s.Estado, s.IdCelular,
                   e.NombreTelefono, e.Activo
            FROM dbo.${TABLA_STOCK} s
            LEFT JOIN dbo.${TABLA} e ON e.IdCelular = s.IdCelular
            WHERE s.NoTelefono = @Numero
        `);
    return r.recordset[0] ?? null;
}

/* ¿El número se puede asignar a este teléfono? Devuelve el motivo por el que
   NO se puede, o null si todo está en orden.

   Se revisa ANTES de guardar (alta, edición y restauración) para que el
   mensaje salga claro y la captura no quede a medias; el stock se escribe
   después del commit con `asegurarStockAsignado`, que aplica el mismo
   criterio. Antes el alta "robaba" en silencio un número asignado a otro
   equipo y revivía números dados de baja definitiva. */
async function validarStockAsignable(pool, numero, idCelular = null) {
    const limpio = numeroTelefono(numero);
    if (!limpio) return null;
    if (!(await stockEnBD())) return null;

    const fila = await filaStockDeNumero(pool, limpio);
    if (!fila) return null;

    /* Baja definitiva: se reingresa a propósito desde Inventario de números,
       no como efecto colateral de capturar un teléfono. */
    if (fila.Estado === ESTADOS_STOCK.BAJA) {
        return `El número ${limpio} está dado de baja definitiva en el stock. ` +
            'Reingrésalo con "Agregar números" desde Inventario de números antes de asignarlo.';
    }

    /* Asignado a otro teléfono que sigue activo: el número es físico y no
       puede estar en dos equipos. Si el teléfono anterior ya no existe (o
       está eliminado) sí se puede reasignar. */
    if (fila.Estado === ESTADOS_STOCK.ASIGNADO &&
        fila.IdCelular && Number(fila.IdCelular) !== Number(idCelular || 0) &&
        Number(fila.Activo) === 1) {
        return `El número ${limpio} ya está asignado al teléfono ` +
            `"${texto(fila.NombreTelefono) || 'sin nombre'}". ` +
            'Cámbialo desde ese equipo (ver su detalle en Inventario de números → ' +
            '"Cambiar número") antes de asignarlo aquí.';
    }

    return null;
}

/* Misma revisión para el número principal y todas las líneas del teléfono:
   cada línea también ocupa un renglón del stock. */
async function validarStockDeLineas(pool, numeroPrincipal, lineas, idCelular = null) {
    const numeros = [numeroPrincipal];
    if (Array.isArray(lineas)) lineas.forEach(l => numeros.push(l && l.NoTelefono));

    const vistos = new Set();
    for (const numero of numeros) {
        const limpio = numeroTelefono(numero);
        if (!limpio || vistos.has(limpio)) continue;
        vistos.add(limpio);
        const motivo = await validarStockAsignable(pool, limpio, idCelular);
        if (motivo) return motivo;
    }
    return null;
}

/* Deja el número del teléfono como "Asignado" en el stock, creando el
   renglón si se capturó directo en el formulario. Nunca interrumpe el
   alta/edición del teléfono: si el stock no está instalado o falla, sólo
   se avisa en consola. Devuelve false cuando no se pudo asignar. */
async function asegurarStockAsignado(pool, opciones = {}) {
    const numero = numeroTelefono(opciones.numero);
    if (!numero) return false;
    try {
        if (!(await stockEnBD())) return false;
        const { idCelular, idCompania, idUsuario, nombreUsuario } = opciones;
        const motivo = texto(opciones.motivo) || 'Número asignado al teléfono';

        /* Baja definitiva o número en otro equipo activo: no se toca el
           stock (la captura ya se rechazó antes de guardar). */
        const bloqueo = await validarStockAsignable(pool, numero, idCelular);
        if (bloqueo) {
            console.warn('⚠️  Stock: ' + bloqueo);
            return false;
        }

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
            if (fila.Estado === ESTADOS_STOCK.ASIGNADO && Number(fila.IdCelular) === Number(idCelular)) return true;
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
            Motivo:                   motivo,
            IdUsuario:                idUsuario ?? null,
            Usuario:                  nombreUsuario ?? null
        });
        return true;
    } catch (err) {
        console.warn('⚠️  No se pudo sincronizar el stock del número:', err.message);
        return false;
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
            .query(`SELECT TOP 1 IdStockNumero, Estado, IdCelular
                    FROM dbo.${TABLA_STOCK} WHERE NoTelefono = @Numero`);
        const fila = encontrado.recordset[0];
        if (!fila) return false;

        /* El renglón debe ser de este teléfono (o estar libre): si el número
           ya se reasignó a otro equipo, no se libera por error. */
        if (fila.IdCelular && Number(fila.IdCelular) !== Number(idCelular || 0)) return false;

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
        return true;
    } catch (err) {
        console.warn('⚠️  No se pudo liberar el número del stock:', err.message);
        return false;
    }
}

/* Toda línea del teléfono ocupa un renglón del stock: el número principal y
   los adicionales. Antes sólo se registraba el principal, así que una segunda
   línea quedaba como "Disponible" y el mismo número se ofrecía para otro
   equipo (y al guardar salía un error que no se entendía).
   `numerosAntes` devuelve al stock las líneas que se quitaron al editar. */
async function sincronizarStockDeLineas(pool, opciones = {}) {
    const { idCelular, idCompania, idUsuario, nombreUsuario } = opciones;

    const normalizar = lista => [...new Set(
        (Array.isArray(lista) ? lista : [])
            .map(n => numeroTelefono(n && typeof n === 'object' ? n.NoTelefono : n))
            .filter(Boolean)
    )];

    const actuales  = normalizar(opciones.numeros);
    const previos   = normalizar(opciones.numerosAntes);
    const principal = numeroTelefono(opciones.principal);

    for (const numero of actuales) {
        await asegurarStockAsignado(pool, {
            numero,
            idCompania,
            idCelular,
            idUsuario,
            nombreUsuario,
            /* El principal lleva el motivo del alta; las líneas dicen que
               son una línea del mismo teléfono. */
            motivo: numero === principal && opciones.motivo
                ? opciones.motivo
                : 'Línea del teléfono asignada'
        });
    }

    for (const numero of previos) {
        if (actuales.includes(numero)) continue;
        await liberarNumeroDeTelefono(pool, {
            numero,
            idCelular,
            idUsuario,
            nombreUsuario,
            motivo: 'Línea quitada desde la edición del teléfono'
        });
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
               /* 1 = el número ya vive en un teléfono activo: la UI lo marca
                  y no lo ofrece para asignar. */
               CASE WHEN e.IdCelular IS NOT NULL AND e.Activo = 1
                    THEN 1 ELSE 0 END AS EnEquipo,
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
   STOCK: EDITAR UN NÚMERO
   ---------------------------------------------------------
   datos: { idStockNumero, NoTelefono, IdCompaniaCelular, Observaciones, motivo }

   Sólo se edita un número DISPONIBLE:
     · asignado  → el número vive en un teléfono; para moverlo existe
                   "Cambiar número", que deja traza en los dos lados.
     · de baja   → se reingresa desde "Agregar números"; editarlo aquí
                   lo reviviría sin control.
   Cada edición deja un movimiento 'Edicion' con el detalle del cambio.
   ========================================================= */
async function actualizarStockNumero(datos = {}, idUsuario) {
    try {
        await requerirEsquemaStock();
        const idStockNumero = Number(datos.idStockNumero);
        if (!idStockNumero) return { ok: false, mensaje: 'No se indicó el número de stock.' };

        const pool = await getPool();
        const encontrado = await pool.request()
            .input('Id', sql.Int, idStockNumero)
            .query(`SELECT TOP 1 s.IdStockNumero, s.NoTelefono, s.IdCompaniaCelular,
                           s.Estado, s.IdCelular, s.Observaciones
                    FROM dbo.${TABLA_STOCK} s
                    WHERE s.IdStockNumero = @Id`);
        const actual = encontrado.recordset[0];
        if (!actual) return { ok: false, mensaje: 'El número ya no está en el stock.' };
        if (actual.Estado === ESTADOS_STOCK.BAJA) {
            return {
                ok: false,
                mensaje: `El número ${actual.NoTelefono} está dado de baja. ` +
                         'Para usarlo otra vez, vuelve a darlo de alta con "Agregar números".'
            };
        }
        if (actual.Estado === ESTADOS_STOCK.ASIGNADO) {
            return {
                ok: false,
                mensaje: `El número ${actual.NoTelefono} está asignado a un teléfono. ` +
                         'Usa "Cambiar número" en el teléfono; aquí sólo se editan los disponibles.'
            };
        }

        /* Los campos que no llegan conservan lo que ya tenían: así se puede
           editar sólo la compañía sin reescribir el número. */
        const numero = datos.NoTelefono === undefined
            ? actual.NoTelefono
            : numeroTelefono(datos.NoTelefono);
        if (!numero) return { ok: false, mensaje: 'Captura el número de 10 dígitos.' };
        if (!RE_TELEFONO.test(numero)) {
            return { ok: false, mensaje: 'El número debe tener 10 dígitos.' };
        }

        const idCompania = datos.IdCompaniaCelular === undefined
            ? idOpcional(actual.IdCompaniaCelular)
            : idOpcional(datos.IdCompaniaCelular);
        if (!idCompania) return { ok: false, mensaje: 'Selecciona la compañía del número.' };

        const observaciones = datos.Observaciones === undefined
            ? texto(actual.Observaciones)
            : texto(datos.Observaciones);

        const cambioNumero   = numero !== actual.NoTelefono;
        const cambioCompania = Number(idCompania) !== Number(actual.IdCompaniaCelular ?? 0);
        const cambioObs      = (observaciones ?? '') !== (actual.Observaciones ?? '');
        if (!cambioNumero && !cambioCompania && !cambioObs) {
            return { ok: true, mensaje: 'No hubo cambios que guardar.' };
        }

        if (cambioNumero) {
            /* El número es físico: no puede repetirse en el stock ni existir
               ya en un teléfono (activo o eliminado, da igual). */
            const enStock = await pool.request()
                .input('Numero', sql.NVarChar(30), numero)
                .input('Id',     sql.Int,          idStockNumero)
                .query(`SELECT TOP 1 IdStockNumero FROM dbo.${TABLA_STOCK}
                        WHERE NoTelefono = @Numero AND IdStockNumero <> @Id`);
            if (enStock.recordset.length > 0) {
                return { ok: false, mensaje: `El número ${numero} ya existe en el stock.` };
            }
            const enEquipo = await pool.request()
                .input('Numero', sql.NVarChar(30), numero)
                .query(`SELECT TOP 1 NombreTelefono FROM dbo.${TABLA} WHERE NoTelefono = @Numero`);
            if (enEquipo.recordset.length > 0) {
                return {
                    ok: false,
                    mensaje: `El número ${numero} ya está en el teléfono ` +
                             `"${enEquipo.recordset[0].NombreTelefono}".`
                };
            }
        }

        const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);
        await pool.request()
            .input('Id',            sql.Int,            idStockNumero)
            .input('Numero',        sql.NVarChar(30),   numero)
            .input('IdCompania',    sql.Int,            idCompania)
            .input('Observaciones', sql.NVarChar(1000), observaciones)
            .input('IdUsuario',     sql.Int,            idUsuario ?? null)
            .query(`
                UPDATE dbo.${TABLA_STOCK}
                SET NoTelefono = @Numero,
                    IdCompaniaCelular = @IdCompania,
                    Observaciones = @Observaciones,
                    IdUsuarioModificacion = @IdUsuario,
                    FechaModificacion = ${AHORA_MEXICO}
                WHERE IdStockNumero = @Id
            `);

        const cambios = [];
        if (cambioNumero)   cambios.push(`número ${actual.NoTelefono} → ${numero}`);
        if (cambioCompania) cambios.push('compañía');
        if (cambioObs)      cambios.push('observaciones');

        await registrarMovimiento(pool, {
            IdStockNumero: idStockNumero,
            NoTelefono:    numero,
            Accion:        'Edicion',
            Motivo:        texto(datos.motivo) || ('Se editó el ' + cambios.join(', ')),
            IdUsuario:     idUsuario ?? null,
            Usuario:       nombreUsuario
        });

        return {
            ok: true,
            mensaje: cambioNumero
                ? `Número actualizado: ${actual.NoTelefono} → ${numero}.`
                : `Número ${numero} actualizado.`
        };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: 'Ese número ya está registrado en el stock.' };
        }
        return { ok: false, mensaje: 'Error al actualizar el número: ' + err.message };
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

/* Inserta una versión inmutable del PDF de la responsiva.
   ---------------------------------------------------------
   La usan dos rutas:
     · GENERADA: al solicitar la firma el sistema arma el PDF con los datos
       actuales del teléfono. Nace SIN firmar (no marca firmada ninguna
       solicitud) y es el documento que se estampa.
     · MANUAL: el responsable devuelve la responsiva firmada en papel y se
       sube el PDF escaneado. Ahí sí se cierra como 'Firmada' la solicitud
       pendiente y queda el rastro de quién recibió la firma.
   `origen` sólo cambia el texto que se anota en el historial. */
async function insertarVersionResponsiva(idCelular, archivo, idUsuario, opciones = {}) {
    const origen = texto(opciones.origen) || 'Responsiva firmada';
    const marcarFirmada = opciones.marcarFirmada === true;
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
    /* Sin la migración de firmas no hay nada que cerrar: la carga manual se
       guarda igual, sólo no toca CelularesFirmas. */
    const cerrarFirmas = marcarFirmada && (await firmasDisponibles(pool));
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
        const insertada = await new sql.Request(tx)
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
                )
                OUTPUT INSERTED.IdVersionResponsiva
                VALUES (
                    @IdCelular, @NumeroVersion, @RevisionResponsiva,
                    @IdUsuarioAsignado, @NombreUsuarioAsignado,
                    @IdGestorCelular, @NombreGestor,
                    @IdUsuarioCarga, @NombreUsuarioCarga, @NombreOriginal,
                    @MimeType, @TamanoBytes, @HashContenido, @Contenido, ${AHORA_MEXICO}
                )
            `);
        const idVersion = insertada.recordset[0].IdVersionResponsiva;

        await new sql.Request(tx)
            .input('IdCelular', sql.Int, idCelular)
            .input('IdUsuario', sql.Int, idUsuario ?? null)
            .input('Usuario', sql.NVarChar(150), nombreCarga)
            .input('Campo', sql.NVarChar(100), origen)
            .input('Valor', sql.NVarChar(400), `Versión ${numeroVersion}: ${nombreOriginal}`)
            .query(`
                INSERT INTO dbo.${TABLA_HIST}
                    (IdCelular, Fecha, IdUsuario, Usuario, Campo, ValorDespues)
                VALUES (
                    @IdCelular, ${AHORA_MEXICO}, @IdUsuario, @Usuario,
                    @Campo, @Valor
                )
            `);

        /* Firma recibida a mano: la responsiva llegó firmada en papel, así
           que la solicitud pendiente se cierra apuntando a esta versión. */
        let firmasCerradas = 0;
        if (cerrarFirmas) {
            const cerradas = await new sql.Request(tx)
                .input('IdCelular', sql.Int, idCelular)
                .input('IdVersion', sql.Int, idVersion)
                .input('Nombre', sql.NVarChar(200), equipo.NombreUsuarioAsignado || null)
                .input('Hash', sql.VarChar(128), hashContenido)
                .query(`
                    UPDATE dbo.${TABLA_FIRMAS}
                       SET Estado = N'Firmada',
                           FechaFirma = ${AHORA_MEXICO},
                           NombreFirmante = COALESCE(NULLIF(LTRIM(RTRIM(NombreFirmante)), N''), @Nombre),
                           IdResponsivaVersion = @IdVersion,
                           HashDocumento = @Hash
                     WHERE IdCelular = @IdCelular
                       AND Estado = N'Pendiente'
                `);
            firmasCerradas = cerradas.rowsAffected[0] || 0;
        }

        /* Si no había ninguna solicitud (o no existía la tabla) se deja el
           registro de la firma recibida para que el listado muestre
           "Firmada" y se sepa de dónde salió. */
        if (marcarFirmada && firmasCerradas === 0) {
            await new sql.Request(tx)
                .input('IdCelular', sql.Int, idCelular)
                .input('IdVersion', sql.Int, idVersion)
                .input('Nombre', sql.NVarChar(200), equipo.NombreUsuarioAsignado || null)
                .input('Hash', sql.VarChar(128), hashContenido)
                .input('IdUsuario', sql.Int, idUsuario ?? null)
                .query(`
                    INSERT INTO dbo.${TABLA_FIRMAS}
                        (IdCelular, Estado, IdResponsivaVersion, NombreFirmante,
                         HashDocumento, Observaciones, IdUsuarioSolicita,
                         FechaSolicitud, FechaFirma)
                    VALUES (@IdCelular, N'Firmada', @IdVersion, @Nombre,
                            @Hash, NULL,
                            @IdUsuario, ${AHORA_MEXICO}, ${AHORA_MEXICO})
                `);
        }

        await tx.commit();
        return {
            ok: true,
            idVersion,
            numeroVersion,
            firmasCerradas,
            origen,
            mensaje: marcarFirmada
                ? `Responsiva firmada guardada como versión ${numeroVersion}.`
                : `Responsiva generada (versión ${numeroVersion}), lista para firmar.`
        };
    } catch (error) {
        await tx.rollback();
        throw error;
    }
}

/* Carga manual del PDF ya firmado (botón "Subir responsiva"). */
async function guardarResponsiva(idCelular, archivo, idUsuario) {
    const res = await insertarVersionResponsiva(idCelular, archivo, idUsuario, {
        origen: 'Responsiva firmada',
        marcarFirmada: true
    });
    if (!res.ok) return res;
    return {
        ...res,
        mensaje: res.firmasCerradas > 0
            ? `${res.mensaje} Se marcó la solicitud de firma pendiente como firmada.`
            : res.mensaje
    };
}

/* Genera el PDF de la responsiva con los datos actuales del teléfono y lo
   guarda como versión nueva. Así "Solicitar firma" ya no depende de que
   alguien suba el archivo: la responsiva nace aquí, sin firmar. */
async function generarVersionResponsiva(idCelular, idUsuario, datos = {}) {
    const id = Number(idCelular);
    if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, mensaje: 'El identificador del teléfono no es válido.' };
    }
    const pool = await getPool();
    const generadoPor = await nombreUsuarioSistema(pool, idUsuario);
    const base = await obtenerParaPDF(id, generadoPor);
    if (!base) return { ok: false, mensaje: 'El teléfono ya no existe.' };

    let pdf;
    try {
        pdf = await celularPDF.generarPDFResponsivaCelular({
            ...base,
            logo: datos.logo || null
        });
    } catch (error) {
        return { ok: false, mensaje: 'No se pudo generar el PDF de la responsiva: ' + error.message };
    }

    return insertarVersionResponsiva(id, {
        nombre: pdf.nombreArchivo || `Responsiva-${id}.pdf`,
        contenido: pdf.bytes
    }, idUsuario, { origen: 'Responsiva generada', marcarFirmada: false });
}

/* =========================================================
   ESTAMPAR LA FIRMA EN LA RESPONSIVA
   ---------------------------------------------------------
   La responsiva se genera ANTES de firmar, así que su PDF nace con la línea
   de "RECIBE" en blanco. Cuando el responsable firma en su teléfono, la firma
   (un PNG en base64) se guarda en CelularesFirmas.FirmaTexto, pero el
   documento que quedaba en el sistema seguía sin ella: se abría la responsiva
   "firmada" y no había firma.

   Aquí se arma una VERSIÓN NUEVA del mismo documento con la firma estampada
   en RECIBE y las dos fechas puestas, y la solicitud pasa a apuntar a esa
   versión (CelularesFirmas.IdResponsivaVersion). El PDF que se descarga,
   el que se abre y el que entrega la liga (?a=pdf) quedan firmados.

   Es idempotente y sin tabla nueva: si la versión ligada se guardó DESPUÉS de
   la firma (es decir, ya está sellada o alguien subió a mano el escaneado),
   no se toca nada. */
async function sellarResponsivaFirmada(idCelular, idUsuario, datos = {}) {
    const id = Number(idCelular);
    if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, mensaje: 'El identificador del teléfono no es válido.' };
    }
    await requerirEsquema();
    const pool = await getPool();
    if (!(await firmasDisponibles(pool))) {
        return { ok: false, mensaje: 'Falta aplicar scripts/celulares-lineas-firmas.sql.' };
    }

    const hayConstancia = await columnasConstanciaFirma(pool);
    const lectura = await pool.request()
        .input('IdCelular', sql.Int, id)
        .query(`
            /* IdFirmaCelular, Token y FechaFolio los agrega
               columnasDeConstancia(): no se piden dos veces. */
            SELECT TOP (1)
                   f.IdResponsivaVersion, f.FirmaTexto,
                   f.HashDocumento,
                   CONVERT(varchar(19), f.FechaFirma, 120)   AS FechaFirma,
                   CONVERT(varchar(19), v.FechaCarga, 120)   AS FechaCargaVersion,
                   v.HashContenido                           AS HashVersion
                   ${columnasDeConstancia(hayConstancia)}
            FROM dbo.${TABLA_FIRMAS} f
            LEFT JOIN dbo.${TABLA_RESPONSIVAS} v
                   ON v.IdVersionResponsiva = f.IdResponsivaVersion
            WHERE f.IdCelular = @IdCelular
              AND f.Estado = N'Firmada'
              ${filtroTieneFirma(hayConstancia)}
            ORDER BY f.IdFirmaCelular DESC
        `);
    const firma = lectura.recordset[0];
    if (!firma) {
        return { ok: false, mensaje: 'Este teléfono no tiene una firma digital registrada.' };
    }
    const firmaDatos = datosDeFirma(firma);
    if (!firmaDatos.firma && !firmaDatos.firmaQR) {
        return { ok: false, mensaje: 'La firma registrada no tiene el trazo ni la constancia guardados.' };
    }

    /* ¿YA ESTABA SELLADA?
       -------------------
       Este es el punto que llenaba la tabla de versiones: cada lectura
       (listar versiones, abrir, descargar) volvía a sellar porque la
       comparación de fechas no podía ganar nunca. `FechaFirma` la escribe la
       página de firma con GETDATE() del servidor (UTC) y `FechaCarga` con
       DATEADD(HOUR,-6,SYSUTCDATETIME()) (hora de México): la versión recién
       creada SIEMPRE parecía 6 h más vieja que la firma, así que se creaba
       otra y otra vez.

       Ahora manda el contenido, no el reloj:
         · si el hash del PDF ligado a la firma es el mismo que se guardó en
           la firma (HashDocumento), ya está sellada;
         · y como respaldo para los registros viejos (que no guardaban el
           hash), se aceptan fechas dentro de un día, que cubre el desfase. */
    const fechaFirma = texto(firma.FechaFirma);
    const fechaVersion = texto(firma.FechaCargaVersion);
    const hashFirma = texto(firma.HashDocumento);
    const hashVersion = texto(firma.HashVersion);
    const yaSellada = Boolean(firma.IdResponsivaVersion) &&
        ((hashFirma && hashVersion && hashFirma === hashVersion) ||
         (fechaVersion && fechaFirma && horasDeDiferencia(fechaVersion, fechaFirma) <= 24));
    if (yaSellada) {
        return {
            ok: true,
            omitido: true,
            idVersion: firma.IdResponsivaVersion,
            mensaje: 'La responsiva firmada ya estaba guardada.'
        };
    }

    const generadoPor = await nombreUsuarioSistema(pool, idUsuario);
    const base = await obtenerParaPDF(id, generadoPor);
    if (!base) return { ok: false, mensaje: 'El teléfono ya no existe.' };

    let pdf;
    try {
        pdf = await celularPDF.generarPDFResponsivaCelular({
            ...base,
            logo: datos.logo || null,
            /* Firma vieja = trazo; firma nueva = constancia con QR y folio. */
            firma: firmaDatos.firma,
            firmaQR: firmaDatos.firmaQR,
            folio: firmaDatos.folio,
            observacionesFirmante: firmaDatos.observacionesFirmante,
            /* La fecha de RECIBE es la de la firma; la de ENTREGA la resuelve
               el generador con la fecha de asignación del teléfono. */
            fechaRecibe: fechaFirma || null
        });
    } catch (error) {
        return { ok: false, mensaje: 'No se pudo armar la responsiva firmada: ' + error.message };
    }

    const insertada = await insertarVersionResponsiva(id, {
        nombre: pdf.nombreArchivo || `Responsiva-${id}.pdf`,
        contenido: pdf.bytes
    }, idUsuario, { origen: 'Firma digital estampada', marcarFirmada: false });
    if (!insertada || !insertada.ok) return insertada;

    const hashSellado = require('crypto').createHash('sha256').update(pdf.bytes).digest('hex');

    /* Se guarda también el hash del PDF sellado: es lo que permite
       reconocer, sin mirar el reloj, que esta firma ya tiene su versión. */
    await pool.request()
        .input('IdFirma', sql.Int, firma.IdFirmaCelular)
        .input('IdVersion', sql.Int, insertada.idVersion)
        .input('Hash', sql.VarChar(128), hashSellado)
        .query(`
            UPDATE dbo.${TABLA_FIRMAS}
               SET IdResponsivaVersion = @IdVersion,
                   HashDocumento       = @Hash
             WHERE IdFirmaCelular = @IdFirma
        `);

    return {
        ok: true,
        idVersion: insertada.idVersion,
        numeroVersion: insertada.numeroVersion,
        mensaje: `La firma del responsable quedó estampada en la responsiva (versión ${insertada.numeroVersion}).`
    };
}

/* Firma vigente de un teléfono, para estamparla al generar el PDF.
   ---------------------------------------------------------
   "Ver PDF" y "Guardar PDF" rearman el documento en cada clic. Antes lo
   armaban SIEMPRE sin firma, así que quien imprimía desde esos botones
   obtenía la responsiva en blanco aunque el responsable ya hubiera firmado.

   Aquí sólo se devuelve la firma cuando pertenece a la versión VIGENTE
   (la que el listado marca como correspondiente a la asignación y revisión
   actuales). Si el teléfono cambió de responsable o de especificación, la
   responsiva nueva nace sin firmar y esta función no devuelve nada: no se
   arrastra una firma vieja a un documento distinto. */
async function firmaVigente(idCelular) {
    const id = Number(idCelular);
    if (!Number.isInteger(id) || id <= 0) return null;
    await requerirEsquema();
    const pool = await getPool();
    if (!(await firmasDisponibles(pool))) return null;

    const equipo = await obtener(id);
    const idVersion = Number(equipo?.IdVersionResponsiva) || 0;
    if (!equipo || !idVersion) return null;

    /* La firma ya no es un trazo: la actual es un consentimiento con folio y
       liga de verificación (QrTexto). "Tener firma" pasa a ser "tiene trazo O
       tiene constancia", y el SELECT pide las columnas de la constancia sólo
       si la migración ya corrió (columnasDeConstancia devuelve CAST(NULL...)
       cuando no, para que la consulta no truene). */
    const hayConstancia = await columnasConstanciaFirma(pool);
    const r = await pool.request()
        .input('IdCelular', sql.Int, id)
        .input('IdVersion', sql.Int, idVersion)
        .query(`
            SELECT TOP (1) f.FirmaTexto,
                   CONVERT(varchar(19), f.FechaFirma, 120) AS FechaFirma
                   ${columnasDeConstancia(hayConstancia)}
            FROM dbo.${TABLA_FIRMAS} f
            WHERE f.IdCelular = @IdCelular
              AND f.IdResponsivaVersion = @IdVersion
              AND f.Estado = N'Firmada'
              ${filtroTieneFirma(hayConstancia)}
            ORDER BY f.IdFirmaCelular DESC
        `);
    const datos = datosDeFirma(r.recordset[0]);
    if (!datos.firma && !datos.firmaQR) return null;
    return {
        firma: datos.firma,
        firmaQR: datos.firmaQR,
        folio: datos.folio,
        observacionesFirmante: datos.observacionesFirmante,
        fechaFirma: datos.fechaFirma
    };
}

/* RESPONSIVA CON LA FIRMA ESTAMPADA, ARMADA AL MOMENTO (sin escribir nada)
   ------------------------------------------------------------------------
   Abrir o descargar una versión del modal de versiones NO debe crear una
   versión nueva: antes cada clic sellaba otra vez y la tabla crecía sola.
   Ahora, si la versión que se pide es la que tiene firma digital, el PDF se
   rearma EN MEMORIA con el trazo y la fecha, y eso es lo que se abre o se
   guarda. La base no se toca.

   Devuelve null cuando no hay firma para esa versión: el llamador entrega
   entonces el PDF tal como está guardado. */
async function responsivaFirmadaEnMemoria(idCelular, idVersion, datos = {}) {
    const id = Number(idCelular);
    const version = Number(idVersion);
    if (!Number.isInteger(id) || id <= 0) return null;
    if (!Number.isInteger(version) || version <= 0) return null;
    await requerirEsquema();
    const pool = await getPool();
    if (!(await firmasDisponibles(pool))) return null;

    /* Mismo criterio que firmaVigente: vale el trazo (firmas viejas) o la
       constancia con QR y folio (firmas nuevas). */
    const hayConstancia = await columnasConstanciaFirma(pool);
    const r = await pool.request()
        .input('IdCelular', sql.Int, id)
        .input('IdVersion', sql.Int, version)
        .query(`
            SELECT TOP (1) f.FirmaTexto,
                   CONVERT(varchar(19), f.FechaFirma, 120) AS FechaFirma
                   ${columnasDeConstancia(hayConstancia)}
            FROM dbo.${TABLA_FIRMAS} f
            WHERE f.IdCelular = @IdCelular
              AND f.IdResponsivaVersion = @IdVersion
              AND f.Estado = N'Firmada'
              ${filtroTieneFirma(hayConstancia)}
            ORDER BY f.IdFirmaCelular DESC
        `);
    const firmaDatos = datosDeFirma(r.recordset[0]);
    if (!firmaDatos.firma && !firmaDatos.firmaQR) return null;

    const generadoPor = await nombreUsuarioSistema(pool, datos.idUsuario ?? null);
    const base = await obtenerParaPDF(id, generadoPor);
    if (!base) return null;

    try {
        const pdf = await celularPDF.generarPDFResponsivaCelular({
            ...base,
            logo: datos.logo || null,
            firma: firmaDatos.firma,
            firmaQR: firmaDatos.firmaQR,
            folio: firmaDatos.folio,
            observacionesFirmante: firmaDatos.observacionesFirmante,
            fechaRecibe: firmaDatos.fechaFirma
        });
        return { bytes: pdf.bytes, nombreArchivo: pdf.nombreArchivo };
    } catch (_) {
        /* Si la firma no se puede leer, se entrega el PDF guardado. */
        return null;
    }
}

/* =========================================================
   FIRMA DIGITAL DE LA RESPONSIVA (scripts/celulares-lineas-firmas.sql)
   ---------------------------------------------------------
   La firma se captura FUERA de esta app (página HTML+JS del cliente), pero
   contra ESTA misma base de datos: aquí se crea la solicitud con un token
   único, aquí vive el estado y aquí se lee lo que firmó el usuario.

   Contrato con la página externa (sólo dos operaciones, nunca INSERT). La
   liga abre FirmaCelular.html: HTML y JavaScript puros, sin código de
   servidor. Esa página le habla a firma.aspx, una página de un solo
   archivo (sin .cs, sin bin/, sin Web.config ni compilación manual) que
   ejecuta ella misma:
       SELECT * FROM dbo.CelularesFirmas WHERE Token = @Token
       UPDATE dbo.CelularesFirmas SET Estado='Firmada', ... WHERE Token = @Token
   ========================================================= */
const TABLA_FIRMAS = 'CelularesFirmas';
const ESTADOS_FIRMA = ['Pendiente', 'Firmada', 'Cancelada', 'Expirada'];

/* Página del cliente que captura la firma. Vive en un hosting y todo se
   publica en LA RAÍZ del sitio: el .zip se descomprime ahí y quedan
   /FirmaCelular.html, /css/firma-celular.css, /js/firma-celular.js y
   /firma.aspx. La ruta no está fija en el código ni exige reiniciar la app:
   se lee en CADA llamada desde firmapagina.leer(), que resuelve, en este
   orden:
       1. CELULARES_FIRMA_BASE / CELULARES_FIRMA_PAGINA (entorno)
       2. %APPDATA%\proyectoequipos\firma-pagina.json (archivo de configuración)
       3. la raíz del sitio, que es donde se publica hoy
   La API (firma.aspx) se busca con ruta ABSOLUTA desde la raíz del
   sitio (firmapagina.RUTA_HANDLER, hoy «firma.aspx»), así que no depende de
   la carpeta de la página. */
function configPaginaFirma() {
    return firmapagina.leer();
}

/** Ruta pública de la página, sin token (para mostrarla y probarla). */
function urlPaginaFirma() {
    return firmapagina.componerPagina(configPaginaFirma());
}


let _firmasInstaladas = false;
async function firmasDisponibles(pool) {
    if (_firmasInstaladas) return true;
    try {
        const r = await (pool || await getPool()).request().query(
            `SELECT CASE WHEN OBJECT_ID(N'dbo.${TABLA_FIRMAS}', N'U') IS NULL
                         THEN 0 ELSE 1 END AS Existe`
        );
        _firmasInstaladas = Boolean(r.recordset[0] && r.recordset[0].Existe);
    } catch (err) {
        _firmasInstaladas = false;
    }
    return _firmasInstaladas;
}

/* ¿Ya existe el seguimiento del correo (scripts/celulares-correo-firma.sql)?
   Mismo criterio que firmasDisponibles: mientras la respuesta sea "no" se
   vuelve a preguntar, para que baste con correr el script. */
let _firmasConCorreo = null;
async function columnasCorreoFirma(pool) {
    if (_firmasConCorreo === true) return true;
    try {
        const r = await (pool || await getPool()).request().query(
            `SELECT CASE WHEN COL_LENGTH(N'dbo.${TABLA_FIRMAS}', N'CorreoEnvio') IS NULL
                         THEN 0 ELSE 1 END AS Tiene`
        );
        _firmasConCorreo = Boolean(r.recordset[0] && r.recordset[0].Tiene);
    } catch (_) {
        _firmasConCorreo = false;
    }
    return _firmasConCorreo;
}

/* ¿Ya se aplicó scripts/celulares-firma-constancia.sql?
   Esa migración agrega FolioFirma, QrTexto, ObservacionesFirmante y
   FirmaMetodo. La firma dejó de ser un trazo dibujado: hoy lo que se guarda
   es el consentimiento con folio y QR, así que el "¿tiene firma?" ya no se
   puede preguntar sólo con FirmaTexto. Mientras la migración no esté, todo
   sigue funcionando con las firmas viejas. */
let _firmasConConstancia = null;
async function columnasConstanciaFirma(pool) {
    if (_firmasConConstancia === true) return true;
    try {
        const r = await (pool || await getPool()).request().query(
            `SELECT CASE WHEN COL_LENGTH(N'dbo.${TABLA_FIRMAS}', N'QrTexto') IS NULL
                         THEN 0 ELSE 1 END AS Tiene`
        );
        _firmasConConstancia = Boolean(r.recordset[0] && r.recordset[0].Tiene);
    } catch (_) {
        _firmasConConstancia = false;
    }
    return _firmasConConstancia;
}

/* Columnas de la constancia y el filtro de "tiene firma", según si la
   migración ya corrió. Devuelven texto listo para pegar en el SELECT. */
function columnasDeConstancia(hayConstancia) {
    /* Token, Id y fecha del folio se piden SIEMPRE: con ellos se reconstruye
       la constancia (folio + liga del QR) cuando la migración todavía no está
       aplicada o cuando la fila es anterior a ella. Sin esto, la firma por
       consentimiento se quedaba sin folio ni QR y el PDF salía sin constancia
       aunque la firma sí existiera en la base. */
    const base = ', CONVERT(varchar(36), f.Token) AS Token'
        + ', f.IdFirmaCelular'
        + ', CONVERT(varchar(8), COALESCE(f.FechaFirma, f.FechaSolicitud), 112) AS FechaFolio';
    return hayConstancia
        ? base + ', f.FolioFirma, f.QrTexto, f.ObservacionesFirmante'
        : base
          + ', CAST(NULL AS NVARCHAR(MAX)) AS FolioFirma'
          + ', CAST(NULL AS NVARCHAR(MAX)) AS QrTexto'
          + ', CAST(NULL AS NVARCHAR(MAX)) AS ObservacionesFirmante';
}

/* ¿La fila acredita una firma? La firma actual es un CONSENTIMIENTO: no deja
   trazo (FirmaTexto) y, sin la migración de la constancia, tampoco QrTexto.
   Lo que sí escribe siempre firma.aspx es FechaFirma en el mismo UPDATE que
   pone Estado = 'Firmada', así que ése es el dato que vale. Antes se exigía
   FirmaTexto y una firma por consentimiento quedaba invisible: el PDF salía
   sin firmar y "Ver responsiva" decía que no había firma. */
function filtroTieneFirma(hayConstancia) {
    return hayConstancia
        ? 'AND (f.FirmaTexto IS NOT NULL OR f.QrTexto IS NOT NULL OR f.FechaFirma IS NOT NULL)'
        : 'AND (f.FirmaTexto IS NOT NULL OR f.FechaFirma IS NOT NULL)';
}

/* Folio reconstruido con el MISMO criterio que firma.aspx y que el paso 3 de
   scripts/celulares-firma-constancia.sql: FRM-AAAAMMDD-<IdFirmaCelular>. */
function folioDeRespaldo(fila) {
    const fecha = texto(fila && fila.FechaFolio);
    const id = Number(fila && fila.IdFirmaCelular);
    if (!/^\d{8}$/.test(fecha)) return null;
    if (!Number.isInteger(id) || id <= 0) return null;
    return `FRM-${fecha}-${id}`;
}

/* Liga verificable de la constancia: la MISMA que codifica el QR de
   firma.aspx (LigaDeConstancia). Sólo se usa cuando la base no la guardó. */
function ligaConstancia(token) {
    const t = texto(token);
    if (!t) return null;
    try {
        return `${firmapagina.urlHandler(configPaginaFirma())}?a=ver&token=${encodeURIComponent(t)}`;
    } catch (_) {
        return null;
    }
}

/* Lo que el PDF necesita para imprimir la constancia: el trazo (firmas
   viejas) o el QR con su folio (firmas nuevas), más las observaciones que
   escribió quien recibió el equipo. Si la base no guardó folio y liga, se
   reconstruyen: la constancia sigue siendo verificable por token. */
function datosDeFirma(fila) {
    const f = fila || {};
    return {
        firma: texto(f.FirmaTexto) || null,
        firmaQR: texto(f.QrTexto) || ligaConstancia(f.Token),
        folio: texto(f.FolioFirma) || folioDeRespaldo(f),
        observacionesFirmante: texto(f.ObservacionesFirmante) || null,
        fechaFirma: texto(f.FechaFirma) || null
    };
}

/* Arma la liga que se comparte con quien debe firmar. La ruta sale de
   configPaginaFirma(), así que respeta las tres formas en que se puede
   configurar (raíz + archivo, la página completa, o una carpeta):
     1. https://sitio            + FirmaCelular.html      (lo normal)
     2. https://sitio/FirmaCelular.html      (ruta directa)
     3. https://sitio            + <carpeta>/FirmaCelular.html
   El parámetro `base` se conserva para los llamadores que ya lo pasaban;
   si llega, manda sobre lo configurado. Nunca se duplica ni se pierde la
   diagonal. */
function ligaFirma(token, base) {
    const config = configPaginaFirma();
    const vigente = base
        ? { base: String(base).trim(), pagina: config.pagina }
        : config;
    try {
        return firmapagina.ligaConToken(token, vigente);
    } catch (_) {
        /* Nunca se queda sin liga por una ruta mal escrita. */
        return firmapagina.ligaConToken(token, firmapagina.DEFECTOS);
    }
}

function soloGuid(valor) {
    const v = String(valor || '').trim();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;
}

/* =========================================================
   ¿SE PUEDE VOLVER A FIRMAR UNA RESPONSIVA YA FIRMADA?
   ---------------------------------------------------------
   Antes bastaba con pulsar otra vez «Solicitar firma» para crear una segunda
   solicitud sobre la MISMA versión ya firmada: el mismo documento quedaba
   firmado dos veces, la constancia nueva tapaba a la anterior y nada decía
   por qué. La regla ahora es explícita:

     · Sin cambios y sin motivo  → se rechaza, diciendo folio, fecha y quién
       firmó (nada de ligas nuevas «por si acaso»).
     · El teléfono cambió después de la firma → se permite: se genera una
       versión NUEVA con los datos de hoy y el historial muestra qué campos
       cambiaron.
     · Fue un error (firmó quien no era, datos mal capturados) → se permite
       pidiendo el motivo, que queda escrito en el historial.

   En los tres casos el rastro vive en CelularesHistorial, que es la tabla que
   consulta «Historial de cambios» del listado.
   ========================================================= */

/* La firma que cerró una versión concreta (null si esa versión no se firmó). */
async function firmaDeVersion(pool, idCelular, idVersion) {
    if (!idVersion) return null;
    const hayConstancia = await columnasConstanciaFirma(pool);
    const r = await pool.request()
        .input('IdCelular', sql.Int, idCelular)
        .input('IdVersion', sql.Int, idVersion)
        .query(`
            SELECT TOP (1) f.Estado,
                   f.NombreFirmante,
                   CONVERT(varchar(19), f.FechaFirma, 120) AS FechaFirma
                   ${columnasDeConstancia(hayConstancia)}
            FROM dbo.${TABLA_FIRMAS} f
            WHERE f.IdCelular = @IdCelular
              AND f.IdResponsivaVersion = @IdVersion
              AND f.Estado = N'Firmada'
            ORDER BY f.IdFirmaCelular DESC
        `);
    return r.recordset[0] || null;
}

/* Lo que cambió en el teléfono DESPUÉS de que se firmó esa versión.
   La comparación de fechas se hace dentro del mismo SELECT (y contra
   FechaCarga como respaldo) para no depender de la zona horaria: firma.aspx
   sella con GETDATE() y el resto del módulo escribe hora de México. */
async function cambiosDesdeFirma(pool, idCelular, idVersion) {
    if (!idVersion) return [];
    try {
        const r = await pool.request()
            .input('IdCelular', sql.Int, idCelular)
            .input('IdVersion', sql.Int, idVersion)
            .query(`
                SELECT TOP (20)
                       h.Campo,
                       LEFT(ISNULL(h.ValorAntes,  N''), 120) AS ValorAntes,
                       LEFT(ISNULL(h.ValorDespues, N''), 120) AS ValorDespues,
                       h.Usuario,
                       CONVERT(varchar(19), h.Fecha, 120) AS Fecha
                FROM dbo.${TABLA_HIST} h
                WHERE h.IdCelular = @IdCelular
                  AND h.Fecha > ISNULL(
                        (SELECT MAX(f2.FechaFirma) FROM dbo.${TABLA_FIRMAS} f2
                          WHERE f2.IdCelular = @IdCelular
                            AND f2.IdResponsivaVersion = @IdVersion
                            AND f2.Estado = N'Firmada'),
                        (SELECT MAX(r2.FechaCarga) FROM dbo.${TABLA_RESPONSIVAS} r2
                          WHERE r2.IdVersionResponsiva = @IdVersion))
                  /* Los renglones que escribe el propio módulo al pedir la firma
                     no son "cambios del teléfono": si se contaran, una re-firma
                     anterior abriría la puerta a firmar otra vez sin motivo. */
                  AND h.Campo NOT IN (N'Solicitud de firma', N'Re-firma de responsiva')
                ORDER BY h.Fecha DESC
            `);
        return r.recordset || [];
    } catch (_) {
        /* Si el historial no se puede leer, la re-firma sigue exigiendo motivo
           (mejor pecar de prudente que firmar dos veces en silencio). */
        return [];
    }
}

/* Texto corto del rastro de una re-firma: lo que había y por qué se repite.
   Las columnas del historial son de 400 caracteres, así que se recorta. */
function textosDeRefirma(refirma) {
    const antes = [
        refirma.folio ? `Folio ${refirma.folio}` : null,
        refirma.version ? `versión ${refirma.version}` : null,
        refirma.fechaFirma ? `firmada el ${refirma.fechaFirma}` : null,
        refirma.firmante ? `por ${refirma.firmante}` : null
    ].filter(Boolean).join(' · ') || 'Responsiva firmada';

    const partes = [];
    if (refirma.cambios && refirma.cambios.length) {
        const campos = [...new Set(refirma.cambios.map(c => texto(c.Campo)).filter(Boolean))];
        partes.push('Cambios después de la firma: ' + campos.join(', '));
    }
    if (refirma.motivo) partes.push('Motivo del error: ' + refirma.motivo);
    const despues = partes.join(' · ') || 'Se volvió a solicitar la firma';

    return { antes: antes.slice(0, 400), despues: despues.slice(0, 400) };
}

/* Solicita la firma de la responsiva de un teléfono. Si ya hay una solicitud
   pendiente para la MISMA versión del PDF se reutiliza (no se llena la tabla
   de ligas repetidas); si el PDF cambió (nueva versión) se crea otra. */
async function solicitarFirma(idCelular, datos = {}, idUsuario) {
    const id = Number(idCelular);
    if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, mensaje: 'El identificador del teléfono no es válido.' };
    }
    try {
        await requerirEsquema();
        const pool = await getPool();
        if (!(await firmasDisponibles(pool))) {
            return {
                ok: false,
                faltaMigracion: true,
                mensaje: 'Falta aplicar scripts/celulares-lineas-firmas.sql para usar la firma digital.'
            };
        }

        const equipoResult = await pool.request()
            .input('IdCelular', sql.Int, id)
            .query(`
                SELECT e.IdCelular, e.NombreTelefono, e.NoTelefono, e.Activo,
                       e.IdUsuarioAsignado, e.IdGestorCelular,
                       ua.Nombre AS NombreUsuarioAsignado,
                       /* El correo vive en el teléfono, no en el catálogo de
                          usuarios asignados (esa tabla sólo tiene Id, Nombre
                          y Activo). Pedirlo a "ua" rompía el INSERT con
                          "Invalid column name 'Correo'". */
                       e.CorreoAsignado AS CorreoUsuarioAsignado
                FROM dbo.${TABLA} e
                LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua
                       ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
                WHERE e.IdCelular = @IdCelular
            `);
        const equipo = equipoResult.recordset[0];
        if (!equipo) return { ok: false, mensaje: 'El teléfono ya no existe.' };
        if (!equipo.Activo) return { ok: false, mensaje: 'El teléfono está dado de baja.' };
        if (!equipo.IdUsuarioAsignado) {
            return { ok: false, mensaje: 'No se puede pedir firma de un teléfono sin responsable asignado.' };
        }
        if (!equipo.IdGestorCelular) {
            return { ok: false, mensaje: 'Asigna primero un gestor de responsiva al teléfono.' };
        }

        const versionResult = await pool.request()
            .input('IdCelular', sql.Int, id)
            .query(`
                SELECT TOP (1) IdVersionResponsiva, NumeroVersion
                FROM dbo.${TABLA_RESPONSIVAS}
                WHERE IdCelular = @IdCelular
                ORDER BY NumeroVersion DESC
            `);
        let version = versionResult.recordset[0] || null;
        let versionGenerada = false;

        /* ---------- ¿SE PUEDE VOLVER A FIRMAR? ----------
           Regla (el detalle está arriba, junto a firmaDeVersion):
             · sin cambios y sin motivo → se rechaza y se devuelve folio,
               fecha y firmante para que la pantalla lo explique;
             · con cambios después de la firma → se genera una versión NUEVA
               con los datos de hoy (el PDF refleja lo que se va a firmar);
             · sin cambios pero con motivo (fue un error) → se permite sobre
               la misma versión, pidiendo el motivo.
           En los tres casos el rastro se escribe en CelularesHistorial dentro
           de la misma transacción que la solicitud. */
        let refirma = null;
        if (version) {
            const firmada = await firmaDeVersion(pool, id, version.IdVersionResponsiva);
            if (firmada) {
                const motivo = texto(datos.MotivoRefirma || datos.motivoRefirma);
                const cambios = await cambiosDesdeFirma(pool, id, version.IdVersionResponsiva);
                const folio = texto(firmada.FolioFirma) || folioDeRespaldo(firmada);

                if (cambios.length === 0 && !motivo) {
                    return {
                        ok: false,
                        requiereMotivo: true,
                        motivoBloqueo: 'firmada-sin-cambios',
                        folio,
                        fechaFirma: texto(firmada.FechaFirma),
                        firmante: texto(firmada.NombreFirmante),
                        cambios: [],
                        mensaje: 'Esta responsiva ya está firmada y no ha cambiado nada '
                            + 'desde entonces. Si la firma fue un error, escribe el motivo '
                            + 'para volver a solicitarla.'
                    };
                }

                refirma = {
                    firmada,
                    folio,
                    cambios,
                    /* Nombres de los campos cambiados: es lo que se le enseña a
                       quien vuelve a pedir la firma ("cambió Responsable y
                       Puesto") y lo que queda escrito en el historial. */
                    campos: [...new Set(cambios.map(c => texto(c.Campo)).filter(Boolean))],
                    motivo,
                    /* Se guarda aparte porque `version` cambia si se genera
                       una nueva: el rastro debe decir cuál se firmó. */
                    versionAnterior: version.NumeroVersion
                };
                versionGenerada = false;

                if (cambios.length > 0) {
                    /* El documento cambió: lo que se firme tiene que ser el de
                       hoy, no el que ya estaba firmado. */
                    const generada = await generarVersionResponsiva(id, idUsuario, {
                        logo: datos.logo || null
                    });
                    if (!generada || !generada.ok) {
                        return {
                            ok: false,
                            mensaje: 'No se pudo generar la versión nueva de la responsiva: '
                                + ((generada && generada.mensaje) || 'intenta de nuevo.')
                        };
                    }
                    version = {
                        IdVersionResponsiva: generada.idVersion,
                        NumeroVersion: generada.numeroVersion
                    };
                    versionGenerada = true;
                }
            }
        }

        /* La responsiva ya no se sube a mano. Si el teléfono todavía no tiene
           ninguna versión, se genera aquí mismo con los datos actuales y se
           guarda SIN firmar: quien firma lo hace después, por la liga o
           devolviendo el PDF firmado. Antes este punto abortaba con "Sube
           primero el PDF", que nunca llegaba a pasar. */
        if (!version) {
            /* Si ya hay una liga pendiente (de una versión anterior o de un
               alta sin PDF) se reutiliza: no tiene sentido generar otro PDF
               para una firma que aún no ocurre. */
            const pendiente = await pool.request()
                .input('IdCelular', sql.Int, id)
                .query(`
                    SELECT TOP (1) IdFirmaCelular, Token, Estado,
                           CONVERT(varchar(19), FechaSolicitud, 120) AS FechaSolicitud,
                           UrlFirma
                    FROM dbo.${TABLA_FIRMAS}
                    WHERE IdCelular = @IdCelular AND Estado = N'Pendiente'
                    ORDER BY IdFirmaCelular DESC
                `);
            if (pendiente.recordset.length > 0) {
                const fila = pendiente.recordset[0];
                /* Las ligas creadas antes de mover la página apuntan a la
                   carpeta vieja (/aspx/). Aquí se corrige la fila guardada
                   para que el correo y la campanita manden la ruta nueva. */
                await alinearLigasFirma(pool, [fila]);
                return {
                    ok: true,
                    reutilizada: true,
                    mensaje: 'Ya había una solicitud pendiente: se reutiliza la misma liga.',
                    firma: fila
                };
            }

            const generada = await generarVersionResponsiva(id, idUsuario, {
                logo: datos.logo || null
            });
            if (!generada || !generada.ok) {
                return {
                    ok: false,
                    mensaje: 'No se pudo generar la responsiva del teléfono: '
                        + ((generada && generada.mensaje) || 'intenta de nuevo.')
                };
            }
            version = {
                IdVersionResponsiva: generada.idVersion,
                NumeroVersion: generada.numeroVersion
            };
            versionGenerada = true;
        }

        const idVersion = version ? version.IdVersionResponsiva : null;
        const existente = await pool.request()
            .input('IdCelular', sql.Int, id)
            .input('IdVersion', sql.Int, idVersion)
            .query(`
                SELECT TOP (1) IdFirmaCelular, Token, Estado,
                       CONVERT(varchar(19), FechaSolicitud, 120) AS FechaSolicitud
                FROM dbo.${TABLA_FIRMAS}
                WHERE IdCelular = @IdCelular
                  AND Estado = N'Pendiente'
                  AND (@IdVersion IS NULL OR IdResponsivaVersion = @IdVersion)
                ORDER BY IdFirmaCelular DESC
            `);
        if (existente.recordset.length > 0) {
            const fila = existente.recordset[0];
            /* Antes esta rama devolvía la liga nueva a la pantalla pero NO
               corregía la fila, así que la campanita y el correo seguían
               mandando la URL vieja. Ahora se guarda igual que arriba. */
            await alinearLigasFirma(pool, [fila]);
            return {
                ok: true,
                reutilizada: true,
                mensaje: 'Ya había una solicitud pendiente: se reutiliza la misma liga.',
                firma: fila
            };
        }

        const correo = texto(datos.CorreoFirmante) || texto(equipo.CorreoUsuarioAsignado);
        const observaciones = texto(datos.Observaciones);
        const nombreCarga = await nombreUsuarioSistema(pool, idUsuario);

        const tx = new sql.Transaction(pool);
        await tx.begin();
        try {
            const r = await new sql.Request(tx)
                .input('IdCelular',        sql.Int,           id)
                .input('IdVersion',        sql.Int,           idVersion)
                .input('CorreoFirmante',   sql.NVarChar(200), correo)
                .input('TelefonoFirmante', sql.NVarChar(30),  texto(equipo.NoTelefono))
                .input('Observaciones',    sql.NVarChar(600), observaciones)
                .input('IdUsuario',        sql.Int,           idUsuario ?? null)
                .query(`
                    INSERT INTO dbo.${TABLA_FIRMAS}
                        (IdCelular, Estado, IdResponsivaVersion, CorreoFirmante,
                         TelefonoFirmante, Observaciones, IdUsuarioSolicita, FechaSolicitud)
                    OUTPUT INSERTED.IdFirmaCelular, INSERTED.Token, INSERTED.Estado
                    VALUES (@IdCelular, N'Pendiente', @IdVersion, @CorreoFirmante,
                            @TelefonoFirmante, @Observaciones, @IdUsuario, ${AHORA_MEXICO})
                `);
            const nueva = r.recordset[0];
            const url = ligaFirma(nueva.Token);

            await new sql.Request(tx)
                .input('IdFirma', sql.Int, nueva.IdFirmaCelular)
                .input('Url',     sql.NVarChar(600), url)
                .query(`UPDATE dbo.${TABLA_FIRMAS} SET UrlFirma = @Url WHERE IdFirmaCelular = @IdFirma`);

            await new sql.Request(tx)
                .input('IdCelular', sql.Int, id)
                .input('IdUsuario', sql.Int, idUsuario ?? null)
                .input('Usuario',   sql.NVarChar(150), nombreCarga)
                .input('Valor',     sql.NVarChar(400), version
                    ? `Versión ${version.NumeroVersion} · ${url}`
                    : url)
                .query(`
                    INSERT INTO dbo.${TABLA_HIST}
                        (IdCelular, Fecha, IdUsuario, Usuario, Campo, ValorDespues)
                    VALUES (@IdCelular, ${AHORA_MEXICO}, @IdUsuario, @Usuario,
                            N'Solicitud de firma', @Valor)
                `);

            /* Rastro de la re-firma. Se escribe en la MISMA transacción que la
               solicitud: o quedan la liga y su explicación, o no queda nada.
               El texto "antes" dice qué documento se había firmado (folio,
               versión, fecha y firmante) y el "después" qué cambió o qué
               motivo se dio, que es lo que revisa una auditoría. */
            if (refirma) {
                const rastro = textosDeRefirma({
                    folio: refirma.folio,
                    version: refirma.versionAnterior,
                    fechaFirma: refirma.firmada.FechaFirma,
                    firmante: refirma.firmada.NombreFirmante,
                    cambios: refirma.cambios,
                    motivo: refirma.motivo
                });
                await new sql.Request(tx)
                    .input('IdCelular', sql.Int,           id)
                    .input('IdUsuario', sql.Int,           idUsuario ?? null)
                    .input('Usuario',   sql.NVarChar(150), nombreCarga)
                    .input('Antes',     sql.NVarChar(400), rastro.antes)
                    .input('Despues',   sql.NVarChar(400), rastro.despues)
                    .query(`
                        INSERT INTO dbo.${TABLA_HIST}
                            (IdCelular, Fecha, IdUsuario, Usuario, Campo, ValorAntes, ValorDespues)
                        VALUES (@IdCelular, ${AHORA_MEXICO}, @IdUsuario, @Usuario,
                                N'Re-firma de responsiva', @Antes, @Despues)
                    `);
            }

            await tx.commit();
            return {
                ok: true,
                versionGenerada,
                idVersionResponsiva: idVersion,
                refirma: refirma
                    ? {
                        folio: refirma.folio,
                        versionAnterior: refirma.versionAnterior,
                        fechaFirma: texto(refirma.firmada.FechaFirma),
                        firmante: texto(refirma.firmada.NombreFirmante),
                        cambios: refirma.campos,
                        motivo: refirma.motivo
                    }
                    : null,
                mensaje: refirma
                    ? (versionGenerada
                        ? `La responsiva anterior ya estaba firmada: se generó la versión ${version.NumeroVersion} con los cambios`
                            + (refirma.campos.length ? ` (${refirma.campos.join(', ')})` : '')
                            + ' y una liga nueva. El historial registra el cambio.'
                        : 'La responsiva anterior ya estaba firmada: se creó una liga nueva sobre la misma versión y el historial registra el motivo.')
                    : versionGenerada
                        ? `Se generó la responsiva (versión ${version.NumeroVersion}) y la solicitud de firma quedó lista.`
                        : 'Solicitud de firma creada.',
                firma: { ...nueva, UrlFirma: url }
            };
        } catch (error) {
            await tx.rollback();
            throw error;
        }
    } catch (err) {
        return { ok: false, mensaje: 'No se pudo crear la solicitud de firma: ' + err.message };
    }
}

/* Las ligas guardadas antes de mover la página apuntan a la carpeta vieja
   (/aspx/) y al abrirlas el teléfono recibe un 404. Aquí se recalculan con la
   ruta vigente y se corrige la fila. Se hace sobre las PENDIENTES, que son las
   únicas que alguien va a abrir; de una firmada o cancelada ya no sirve la liga.
   Sólo escribe cuando la URL cambió, así que en el caso normal (nada que
   corregir) no ejecuta ningún UPDATE: esto corre con la campanita cada minuto. */
async function alinearLigasFirma(pool, filas) {
    for (const fila of filas || []) {
        if (!fila || !fila.Token) continue;
        if (String(fila.Estado || '').trim() !== 'Pendiente') continue;
        const url = ligaFirma(fila.Token);
        if (!url || String(fila.UrlFirma || '').trim() === url) continue;
        try {
            await pool.request()
                .input('IdFirmaCelular', sql.Int,           fila.IdFirmaCelular)
                .input('UrlFirma',       sql.NVarChar(600), url)
                .query(`
                    UPDATE dbo.${TABLA_FIRMAS}
                       SET UrlFirma = @UrlFirma
                     WHERE IdFirmaCelular = @IdFirmaCelular
                `);
        } catch (_) {
            /* Si la columna no admitiera ese largo, la liga que se devuelve a
               la pantalla igual es la correcta: sólo se queda vieja la fila. */
        }
        /* La pantalla usa lo que se devuelve, no lo que quedó en la base. */
        fila.UrlFirma = url;
    }
    return filas;
}

/* Todas las solicitudes de un teléfono (la más reciente primero). */
async function listarFirmas(idCelular) {
    const id = Number(idCelular);
    if (!Number.isInteger(id) || id <= 0) return [];
    const pool = await getPool();
    if (!(await firmasDisponibles(pool))) return [];
    /* El seguimiento del correo sólo aparece si la migración está aplicada. */
    const extra = (await columnasCorreoFirma(pool))
        ? `, f.CorreoEnvio, f.EnviosCorreo,
             CONVERT(varchar(19), f.FechaEnvio, 120) AS FechaEnvio`
        : '';
    const r = await pool.request()
        .input('IdCelular', sql.Int, id)
        .query(`
            SELECT f.IdFirmaCelular, CONVERT(varchar(36), f.Token) AS Token, f.Estado,
                   f.IdResponsivaVersion, rv.NumeroVersion,
                   f.NombreFirmante, f.CorreoFirmante, f.TelefonoFirmante,
                   f.UrlFirma, f.HashDocumento, f.IpCliente${extra},
                   CONVERT(varchar(19), f.FechaSolicitud,  120) AS FechaSolicitud,
                   CONVERT(varchar(19), f.FechaFirma,      120) AS FechaFirma,
                   CONVERT(varchar(19), f.FechaCancelacion,120) AS FechaCancelacion,
                   f.Observaciones, ${nombreUsuarioSql('us')} AS NombreSolicita
            FROM dbo.${TABLA_FIRMAS} f
            LEFT JOIN dbo.${TABLA_RESPONSIVAS} rv
                   ON rv.IdVersionResponsiva = f.IdResponsivaVersion
            LEFT JOIN dbo.Usuarios us ON us.IdUsuario = f.IdUsuarioSolicita
            WHERE f.IdCelular = @IdCelular
            ORDER BY f.IdFirmaCelular DESC
        `);
    return alinearLigasFirma(pool, r.recordset);
}

/* Avisos adicionales de la campanita: teléfonos activos que todavía no
   tienen responsable y números (chips) que siguen en stock sin vivir en un
   equipo. Se cuentan aparte de las firmas porque no dependen de la tabla de
   firmas: sirven para "pendientes" aunque esa migración aún no esté. */
async function avisosSinAsignar(pool, limite) {
    const equipos = await pool.request()
        .input('Limite', sql.Int, limite)
        .query(`
            SELECT TOP (@Limite) e.IdCelular, e.NombreTelefono, e.NoTelefono,
                   car.Nombre AS Cartera
            FROM dbo.${TABLA} e
            LEFT JOIN dbo.ActivoFijoCarteras car ON car.IdCartera = e.IdCartera
            WHERE e.Activo = 1 AND e.IdUsuarioAsignado IS NULL
            ORDER BY e.IdCelular DESC
        `);
    const totalEquipos = (await pool.request().query(`
        SELECT COUNT(*) AS n FROM dbo.${TABLA}
        WHERE Activo = 1 AND IdUsuarioAsignado IS NULL
    `)).recordset[0].n;

    let numeros = { filas: [], total: 0 };
    if (await stockEnBD()) {
        const nr = await pool.request()
            .input('Limite', sql.Int, limite)
            .query(`
                SELECT TOP (@Limite) s.IdStockNumero, s.NoTelefono,
                       co.Nombre AS Compania
                FROM dbo.${TABLA_STOCK} s
                LEFT JOIN dbo.CelularesCompanias co ON co.IdCompaniaCelular = s.IdCompaniaCelular
                WHERE s.Estado = N'Disponible'
                ORDER BY s.IdStockNumero DESC
            `);
        const totalNumeros = (await pool.request().query(`
            SELECT COUNT(*) AS n FROM dbo.${TABLA_STOCK}
            WHERE Estado = N'Disponible'
        `)).recordset[0].n;
        numeros = { filas: nr.recordset, total: totalNumeros };
    }

    return {
        equipos: { filas: equipos.recordset, total: totalEquipos },
        numeros
    };
}

/* Lo que alimenta la campanita del módulo: solicitudes 'Pendiente' de todos
   los teléfonos activos, con lo necesario para abrir la ficha sin otra
   consulta. También trae los teléfonos sin responsable y los números en
   stock sin asignar (`sinAsignar`) para no dejarlos fuera de la vista. */
async function pendientesFirma(filtros = {}) {
    const pool = await getPool();
    const limite = Math.min(Math.max(Number(filtros.limite) || 50, 1), 200);

    let filas = [];
    const instalado = await firmasDisponibles(pool);
    if (instalado) {
        const r = await pool.request()
            .input('Limite', sql.Int, limite)
            .query(`
                SELECT TOP (@Limite)
                       f.IdFirmaCelular, CONVERT(varchar(36), f.Token) AS Token,
                       f.Estado, f.UrlFirma,
                       CONVERT(varchar(19), f.FechaSolicitud, 120) AS FechaSolicitud,
                       e.IdCelular, e.NombreTelefono, e.NoTelefono,
                       ua.Nombre AS NombreUsuarioAsignado,
                       car.Nombre AS Cartera,
                       rv.NumeroVersion
                FROM dbo.${TABLA_FIRMAS} f
                INNER JOIN dbo.${TABLA} e ON e.IdCelular = f.IdCelular AND e.Activo = 1
                LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua
                       ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
                LEFT JOIN dbo.ActivoFijoCarteras car ON car.IdCartera = e.IdCartera
                LEFT JOIN dbo.${TABLA_RESPONSIVAS} rv
                       ON rv.IdVersionResponsiva = f.IdResponsivaVersion
                WHERE f.Estado = N'Pendiente'
                ORDER BY f.FechaSolicitud DESC
            `);
        /* De aquí se abren las ligas (campanita y listado): se devuelven ya
           apuntando a la ruta vigente de la página, no a la de cuando se crearon. */
        filas = await alinearLigasFirma(pool, r.recordset);
    }

    const sinAsignar = await avisosSinAsignar(pool, limite);
    return { instalado, total: filas.length, filas, sinAsignar };
}

/* Cancela una solicitud pendiente. La liga deja de servir: la página externa
   sólo acepta filas en estado 'Pendiente'. */
async function cancelarFirma(idFirma, idUsuario, motivo = null) {
    const id = Number(idFirma);
    if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, mensaje: 'La solicitud de firma no es válida.' };
    }
    try {
        const pool = await getPool();
        if (!(await firmasDisponibles(pool))) {
            return { ok: false, mensaje: 'Falta aplicar scripts/celulares-lineas-firmas.sql.' };
        }
        const actual = await pool.request()
            .input('Id', sql.Int, id)
            .query(`
                SELECT IdFirmaCelular, IdCelular, Estado,
                       CONVERT(varchar(36), Token) AS Token
                FROM dbo.${TABLA_FIRMAS} WHERE IdFirmaCelular = @Id
            `);
        const firma = actual.recordset[0];
        if (!firma) return { ok: false, mensaje: 'La solicitud de firma ya no existe.' };
        if (firma.Estado === 'Firmada') {
            return { ok: false, mensaje: 'La responsiva ya está firmada: no se puede cancelar.' };
        }
        if (firma.Estado !== 'Pendiente') {
            return { ok: false, mensaje: `La solicitud ya está en estado "${firma.Estado}".` };
        }

        const nombreCarga = await nombreUsuarioSistema(pool, idUsuario);
        const tx = new sql.Transaction(pool);
        await tx.begin();
        try {
            await new sql.Request(tx)
                .input('Id',       sql.Int,           id)
                .input('Motivo',   sql.NVarChar(600), texto(motivo))
                .query(`
                    UPDATE dbo.${TABLA_FIRMAS}
                       SET Estado = N'Cancelada',
                           FechaCancelacion = ${AHORA_MEXICO},
                           Observaciones = COALESCE(@Motivo, Observaciones)
                     WHERE IdFirmaCelular = @Id AND Estado = N'Pendiente'
                `);
            await new sql.Request(tx)
                .input('IdCelular', sql.Int, firma.IdCelular)
                .input('IdUsuario', sql.Int, idUsuario ?? null)
                .input('Usuario',   sql.NVarChar(150), nombreCarga)
                .input('Valor',     sql.NVarChar(400), texto(motivo) || 'Sin motivo')
                .query(`
                    INSERT INTO dbo.${TABLA_HIST}
                        (IdCelular, Fecha, IdUsuario, Usuario, Campo, ValorDespues)
                    VALUES (@IdCelular, ${AHORA_MEXICO}, @IdUsuario, @Usuario,
                            N'Firma cancelada', @Valor)
                `);
            await tx.commit();
        } catch (error) {
            await tx.rollback();
            throw error;
        }
        return { ok: true, mensaje: 'Solicitud de firma cancelada.' };
    } catch (err) {
        return { ok: false, mensaje: 'No se pudo cancelar la firma: ' + err.message };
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

/* ¿dbo.CelularesModelos tiene IdMarcaCelular? Se resuelve una sola vez por
   proceso: el esquema base del módulo se creó sin esa columna y todo debe
   seguir funcionando si todavía no se corrió scripts/celulares-catalogos.sql. */
let cacheModelosConMarca = null;
async function modelosConMarca(pool) {
    if (cacheModelosConMarca !== null) return cacheModelosConMarca;
    try {
        const r = await pool.request().query(`
            SELECT CASE WHEN COL_LENGTH(N'dbo.CelularesModelos', N'IdMarcaCelular') IS NOT NULL
                        THEN 1 ELSE 0 END AS Tiene
        `);
        cacheModelosConMarca = Boolean(r.recordset[0] && r.recordset[0].Tiene);
    } catch (_) {
        cacheModelosConMarca = false;
    }
    return cacheModelosConMarca;
}

/* Id de catálogo que llega de un <select>: 0, '' o basura → null. */
function idOpcional(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

async function consultarCatalogo(pool, clave, filtros = {}) {
    const cfg = configCatalogo(clave);
    const where = filtros.incluirInactivos ? '1=1' : 'Activo = 1';
    const conMarca = cfg.marca ? await modelosConMarca(pool) : false;
    const r = await pool.request().query(`
        SELECT ${cfg.pk} AS Id, Nombre, Activo${conMarca ? ', IdMarcaCelular' : ''}
        FROM dbo.${cfg.tabla}
        WHERE ${where}
        ORDER BY Nombre
    `);
    return r.recordset;
}

async function listarCatalogo(clave, filtros = {}) {
    /* Los catálogos compartidos con Activo Fijo se leen con su propia capa:
       su tabla y su PK no están en el mapa de Celulares. */
    if (CATALOGOS_EXTERNOS[clave]) {
        const filas = await catalogosDB.listar(clave, filtros || {});
        /* catalogosDB devuelve la fila completa (IdUsuarioAsignado/IdPuesto):
           aquí se normaliza a { Id, Nombre, Activo } como el resto de los
           catálogos de Celulares, para que la pantalla no tenga dos formatos.
           Usuarios asignados es la excepción: la pantalla necesita su cartera
           y su rol para administrarlos en el mismo renglón. */
        return (Array.isArray(filas) ? filas : []).map(fila => ({
            Id: fila.Id ?? fila[Object.keys(fila)[0]],
            Nombre: fila.Nombre,
            Activo: fila.Activo,
            IdUsuarioCartera: fila.IdUsuarioCartera ?? null,
            IdCartera:        fila.IdCartera ?? null,
            Cartera:          fila.Cartera ?? null,
            IdPuesto:         fila.IdPuesto ?? null,
            Rol:              fila.Rol ?? null,
            Correo:           fila.Correo ?? null,
            Carteras:         fila.Carteras ?? 0,
            CarterasTexto:    fila.CarterasTexto ?? null
        }));
    }
    await requerirEsquema();
    return consultarCatalogo(await getPool(), clave, filtros);
}

/* Catálogos que NO son del módulo: `usuariosAsignados` y `puestos` son los
   mismos catálogos que usan Activo Fijo y Responsivas. Se pueden consultar,
   dar de alta, renombrar y dar de baja desde este módulo (pestaña Catálogos),
   pero la escritura SIEMPRE pasa por catalogosDB, que es la capa que conoce
   el esquema real de esas tablas. */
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
        /* Usuarios asignados viaja con su cartera y su rol: catalogosDB hace
           el alta unificada (persona reutilizada + relación), no un simple
           INSERT de nombre. */
        const res = await catalogosDB.crear(cfg.clave, {
            Nombre:     nombre,
            IdCartera:  datos?.IdCartera,
            IdPuesto:   datos?.IdPuesto,
            Rol:        datos?.Rol,
            Correo:     datos?.Correo,
            Predeterminada: datos?.Predeterminada
        });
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

async function actualizarCatalogoExterno(cfg, id, datos) {
    const nombre = texto(datos?.Nombre);
    if (!nombre) {
        return { ok: false, mensaje: `El nombre de ${cfg.etiqueta.toLowerCase()} es obligatorio.` };
    }
    try {
        const res = await catalogosDB.actualizar(cfg.clave, id, {
            Nombre:     nombre,
            IdUsuarioCartera: datos?.IdUsuarioCartera,
            IdUsuarioAsignado: datos?.IdUsuarioAsignado,
            IdCartera:  datos?.IdCartera,
            IdPuesto:   datos?.IdPuesto,
            Rol:        datos?.Rol,
            Correo:     datos?.Correo
        });
        if (!res || res.ok === false) {
            return { ok: false, mensaje: res?.mensaje || `No se pudo actualizar ${cfg.etiqueta}.` };
        }
        return { ok: true, mensaje: `${cfg.etiqueta} actualizado correctamente.` };
    } catch (err) {
        return { ok: false, mensaje: `Error al actualizar ${cfg.etiqueta}: ` + err.message };
    }
}

async function eliminarCatalogoExterno(cfg, id) {
    try {
        const res = await catalogosDB.eliminar(cfg.clave, id);
        if (!res || res.ok === false) {
            return { ok: false, mensaje: res?.mensaje || `No se pudo eliminar ${cfg.etiqueta}.` };
        }
        return { ok: true, mensaje: `${cfg.etiqueta} desactivado.` };
    } catch (err) {
        return { ok: false, mensaje: `Error al eliminar ${cfg.etiqueta}: ` + err.message };
    }
}

async function crearCatalogo(clave, datos) {
    const externo = CATALOGOS_EXTERNOS[clave];
    if (externo) return crearCatalogoExterno(externo, datos);

    /* Coordinadores y gerentes no son catálogos propios: son PERSONAS con un
       rol en una cartera (modelo unificado). El alta crea/usa la persona y
       escribe el par persona + cartera + rol de una sola vez. */
    const porRol = CATALOGOS_ROL[clave];
    if (porRol) return crearCatalogoRol(porRol, datos);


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
        /* La marca del modelo es opcional (NULL = todavía sin clasificar):
           el alta por USB la usa sólo para filtrar el combo. */
        const conMarca = cfg.marca ? await modelosConMarca(pool) : false;
        const idMarca = conMarca ? idOpcional(datos?.IdMarcaCelular) : null;
        const columnas = conMarca ? 'Nombre, IdMarcaCelular' : 'Nombre';
        const valores = conMarca ? '@Nombre, @IdMarcaCelular' : '@Nombre';
        const request = pool.request().input('Nombre', sql.NVarChar(150), nombre);
        if (conMarca) request.input('IdMarcaCelular', sql.Int, idMarca);

        /* OUTPUT INSERTED devuelve el Id nuevo: el formulario lo usa para
           dejar seleccionada la opción recién creada. */
        const ins = await request
            .query(`INSERT INTO dbo.${cfg.tabla} (${columnas})
                    OUTPUT INSERTED.${cfg.pk} AS Id
                    VALUES (${valores})`);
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
    const externo = CATALOGOS_EXTERNOS[clave];
    if (externo) return actualizarCatalogoExterno(externo, id, datos);

    const porRol = CATALOGOS_ROL[clave];
    if (porRol) return actualizarCatalogoRol(porRol, id, datos);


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

        const conMarca = cfg.marca ? await modelosConMarca(pool) : false;
        const existente = await pool.request()
            .input('Id', sql.Int, id)
            .query(`SELECT Nombre${conMarca ? ', IdMarcaCelular' : ''}
                    FROM dbo.${cfg.tabla} WHERE ${cfg.pk} = @Id`);
        if (!existente.recordset.length) {
            return { ok: false, mensaje: 'El registro del catálogo ya no existe.' };
        }
        const previo = existente.recordset[0];
        const cambioNombre = previo.Nombre !== nombre;
        const activo = datos?.Activo === undefined ? 1 : (datos.Activo ? 1 : 0);
        /* Si el llamador no manda la marca se conserva la que ya tenía: sólo
           un valor explícito (incluido '' o 0) la cambia o la deja en NULL. */
        const idMarca = conMarca
            ? (datos?.IdMarcaCelular === undefined
                ? idOpcional(previo.IdMarcaCelular)
                : idOpcional(datos.IdMarcaCelular))
            : null;
        const setMarca = conMarca ? ', IdMarcaCelular = @IdMarcaCelular' : '';
        const tx = new sql.Transaction(pool);
        await tx.begin();
        try {
            const request = new sql.Request(tx)
                .input('Id',     sql.Int, id)
                .input('Nombre', sql.NVarChar(150), nombre)
                .input('Activo', sql.Bit, activo);
            if (conMarca) request.input('IdMarcaCelular', sql.Int, idMarca);
            await request.query(`
                    UPDATE dbo.${cfg.tabla}
                    SET Nombre = @Nombre, Activo = @Activo${setMarca}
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
    const externo = CATALOGOS_EXTERNOS[clave];
    if (externo) return eliminarCatalogoExterno(externo, id);

    const porRol = CATALOGOS_ROL[clave];
    if (porRol) return eliminarCatalogoRol(porRol, id);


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

/* =========================================================
   PERSONA ↔ CARTERA ↔ ROL (modelo unificado)
   ---------------------------------------------------------
   Antes el módulo tenía dos catálogos de personas que en realidad eran
   ROLES (CelularesCoordinadores / CelularesGerentes) y una tabla puente
   propia (CelularesCarteraResponsables). El mismo dato vivía dos veces y
   la misma persona aparecía con dos Id distintos.

   Hoy hay UNA sola fuente, la que ya usaban Activo Fijo y Responsivas
   (scripts/activo-fijo-roles-unificados.sql):

       dbo.ActivoFijoUsuariosAsignados   → la PERSONA (una sola vez)
       dbo.ActivoFijoPuestos             → el ROL (GERENTE, COORDINADOR…)
       dbo.ActivoFijoUsuariosCarteras    → persona + cartera + rol

   Dar de alta a un coordinador o a un gerente es, entonces, UNA sola
   operación: "esta persona atiende esta cartera con este rol". Las vistas
   CelularesCoordinadores / CelularesGerentes siguen existiendo (las
   publica el script) para que las lecturas viejas del módulo —joins del
   listado, combos del formulario— devuelvan lo mismo; aquí ya no se
   escribe en ellas.
   ========================================================= */
const TABLA_USUARIOS_CARTERAS = 'ActivoFijoUsuariosCarteras';

/* Los dos catálogos del módulo que en realidad son roles. */
const CATALOGOS_ROL = {
    coordinadores: { etiqueta: 'Coordinador', rol: 'COORDINADOR' },
    gerentes:      { etiqueta: 'Gerente',     rol: 'GERENTE' }
};

/* LA ESCRITURA DEL MODELO UNIFICADO VIVE EN catalogos.js
   ---------------------------------------------------------
   Persona, cartera y rol se dan de alta con `catalogosDB.asignarPersonaCartera`
   y los dos roles de una cartera con `catalogosDB.asignarResponsablesCartera`.
   Aquí sólo se valida y se delega: si el SQL viviera también en este archivo,
   Celulares y Activo Fijo podrían volver a escribir distinto el mismo dato
   (que es exactamente el problema que se está cerrando). */

/* ¿Está aplicada la relación persona-cartera? (tabla o vista con el mismo
   nombre, según cómo se haya migrado la base). */
async function usuariosCarterasDisponible() {
    return catalogosDB.usuariosCarterasDisponible();
}

/* Devuelve TODAS las carteras activas, con su gerente y coordinador
   asignados (null si todavía no tienen). Los Id que publica son
   IdUsuarioAsignado (la persona), no Ids de catálogo. La consulta vive en
   catalogos.js: es la misma que debe ver Activo Fijo. */
async function responsablesCarteras() {
    return catalogosDB.responsablesPorCartera();
}

/* Deja UN gerente y UN coordinador por cartera sobre el modelo unificado.
   Un valor vacío ('' o 0) da de baja al que estaba en ese rol.
   Los Id que llegan son IdUsuarioAsignado (personas). */
async function guardarResponsablesCartera(datos) {
    const idCartera = idOpcional(datos?.IdCartera);
    if (!idCartera) {
        return { ok: false, mensaje: 'Selecciona la cartera que vas a configurar.' };
    }

    /* La validación fina y la transacción viven en catalogos.js. */
    return catalogosDB.asignarResponsablesCartera({
        IdCartera:           idCartera,
        IdGerenteCelular:    idOpcional(datos?.IdGerenteCelular),
        IdCoordinadorCelular: idOpcional(datos?.IdCoordinadorCelular),
        Origen:              'celulares'
    });
}

/* =========================================================
   ALTA UNIFICADA: persona + cartera + rol en un solo paso
   ---------------------------------------------------------
   Es la operación que usa la pantalla cuando se da de alta a un
   coordinador o a un gerente (tanto desde el alta rápida del
   formulario como desde la pestaña Catálogos). Si la persona ya
   existe en el catálogo único se reutiliza; si no, se crea. Nunca
   se duplica el mismo nombre con dos Id distintos.
   ========================================================= */
async function altaPersonaCartera(datos) {
    const datosOk = datos || {};
    const idCartera = idOpcional(datosOk.IdCartera);
    if (!idCartera) {
        return { ok: false, mensaje: 'Selecciona la cartera a la que pertenece la persona.' };
    }
    /* Aquí el rol SÍ es obligatorio: la persona se está dando de alta como
       gerente o coordinador de esa cartera. (En el catálogo general es
       opcional y se puede completar después.) */
    if (!idOpcional(datosOk.IdPuesto) && !texto(datosOk.Rol)) {
        return { ok: false, mensaje: 'Selecciona el rol de la persona en esa cartera.' };
    }

    return catalogosDB.asignarPersonaCartera({
        IdUsuarioAsignado: idOpcional(datosOk.IdUsuarioAsignado),
        Nombre:            datosOk.Nombre,
        IdCartera:         idCartera,
        IdPuesto:          idOpcional(datosOk.IdPuesto),
        Rol:               texto(datosOk.Rol),
        Correo:            datosOk.Correo,
        Predeterminada:    datosOk.Predeterminada,
        Origen:            'manual'
    });
}

/* Alta desde el catálogo de roles (coordinadores / gerentes). */
async function crearCatalogoRol(cfg, datos) {
    const nombre = texto(datos?.Nombre);
    if (!nombre) {
        return { ok: false, mensaje: `El nombre del ${cfg.etiqueta.toLowerCase()} es obligatorio.` };
    }
    return altaPersonaCartera({
        Nombre: nombre,
        IdCartera: datos?.IdCartera,
        Rol: cfg.rol,
        Correo: datos?.Correo,
        Predeterminada: datos?.Predeterminada
    });
}

/* Renombrar el rol es renombrar a la PERSONA: el nombre vive una sola vez
   en ActivoFijoUsuariosAsignados y se refleja en todas sus carteras. */
async function actualizarCatalogoRol(cfg, id, datos) {
    const nombre = texto(datos?.Nombre);
    if (!nombre) {
        return { ok: false, mensaje: `El nombre del ${cfg.etiqueta.toLowerCase()} es obligatorio.` };
    }
    try {
        const pool = await getPool();
        const existe = await pool.request()
            .input('Id', sql.Int, id)
            .query('SELECT 1 AS Ok FROM dbo.ActivoFijoUsuariosAsignados WHERE IdUsuarioAsignado = @Id');
        if (!existe.recordset.length) {
            return { ok: false, mensaje: 'La persona ya no existe en el catálogo.' };
        }
        const res = await catalogosDB.actualizar('usuariosAsignados', id, { Nombre: nombre });
        if (!res || res.ok === false) {
            return { ok: false, mensaje: res?.mensaje || 'No se pudo actualizar el nombre.' };
        }
        return {
            ok: true,
            mensaje: `${cfg.etiqueta} actualizado. El nombre se comparte con Activo Fijo y con todas sus carteras.`
        };
    } catch (err) {
        return { ok: false, mensaje: `Error al actualizar ${cfg.etiqueta}: ` + err.message };
    }
}

/* Dar de baja a un coordinador/gerente = retirarlo de sus carteras con ese
   rol. La persona sigue existiendo por si tiene otros roles. */
async function eliminarCatalogoRol(cfg, id) {
    try {
        if (!(await usuariosCarterasDisponible())) {
            return {
                ok: false,
                mensaje: 'Falta la relación persona-cartera. Ejecuta scripts/activo-fijo-usuarios-carteras.sql.'
            };
        }
        const carteras = await catalogosDB.retirarRolPersona(id, cfg.rol);
        return {
            ok: true,
            mensaje: carteras
                ? `Se retiró como ${cfg.etiqueta.toLowerCase()} de ${carteras} cartera(s). La persona sigue en el catálogo.`
                : `No tenía carteras asignadas como ${cfg.etiqueta.toLowerCase()}.`
        };
    } catch (err) {
        return { ok: false, mensaje: `Error al eliminar ${cfg.etiqueta}: ` + err.message };
    }
}

/* Catálogo de asesores / usuarios asignados (el mismo que usan Activo
   Fijo y Responsivas). */
/* Un renglón por persona CON su cartera y su rol (los publica catalogos.js,
   que es la capa que conoce el modelo unificado). `Activo` viaja para que la
   pestaña Catálogos pinte el estado igual que los catálogos del módulo; IdCartera,
   Cartera, IdPuesto, Rol e IdUsuarioCartera son los que usa el alta y la edición. */
async function listarUsuariosAsignados() {
    return catalogosDB.listarUsuariosAsignados();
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

/* =========================================================
   BITÁCORA DE CARGA (control diario)
   ---------------------------------------------------------
   No es inventario: es el pase de turno del módulo. Un renglón por
   teléfono y día con el estado de la carga:

     'En carga'  → se quedó conectado cargando
     'Con carga' → revisado y ya tiene batería
     'Sin carga' → revisado y NO tiene batería

   Se guarda la copia congelada del teléfono (nombre, número y asesor)
   para que el histórico sobreviva aunque el equipo se elimine después.
   Esquema: scripts/celulares-bitacora.sql
   ========================================================= */
const TABLA_BITACORA = 'CelularesBitacoraCarga';
const ESTADOS_BITACORA = ['En carga', 'Con carga', 'Sin carga'];

/* La bitácora entra en una migración posterior al módulo: si todavía no
   está instalada, la pestaña avisa y el resto sigue funcionando igual. */
let _bitacoraInstalada = null;
async function bitacoraEnBD() {
    if (_bitacoraInstalada === null) {
        try { _bitacoraInstalada = await catalogosDB.tablaExiste(TABLA_BITACORA); }
        catch (_) { _bitacoraInstalada = false; }
    }
    return _bitacoraInstalada;
}

async function requerirEsquemaBitacora() {
    if (await bitacoraEnBD()) return;
    throw new Error(
        'La bitácora de carga todavía no está instalada en la base de datos. ' +
        'Ejecuta scripts/celulares-bitacora.sql.'
    );
}

/* El día llega como 'YYYY-MM-DD'; si no llega (o viene mal), lo calcula el
   servidor en hora de México para que "hoy" sea el mismo en app y base. */
function diaDeBitacora(valor) {
    const f = texto(valor);
    return /^\d{4}-\d{2}-\d{2}$/.test(f || '') ? f : null;
}

/* =========================================================
   LISTAR LA BITÁCORA DE UN DÍA
   filtros: { fecha:'YYYY-MM-DD', busqueda, estado, soloRegistrados }
   Con soloRegistrados = true devuelve ÚNICAMENTE los equipos que ya
   tienen registro de carga ese día: es lo que usa la exportación,
   porque un día sin capturas no debe generar reporte.
   Devuelve TODOS los teléfonos activos con su renglón del día (si
   existe), para que la tabla sea la lista de control completa y se
   vea de un golpe qué equipo quedó sin registrar.
   ========================================================= */
async function listarBitacora(filtros = {}) {
    await requerirEsquemaBitacora();
    const pool = await getPool();
    const request = pool.request();

    const fecha = diaDeBitacora(filtros.fecha);
    if (fecha) request.input('Fecha', sql.Date, fecha);

    const where = ['e.Activo = 1'];
    const busqueda = texto(filtros.busqueda);
    if (busqueda) {
        where.push(`(e.NombreTelefono LIKE @Q OR e.NoTelefono LIKE @Q
                     OR ua.Nombre LIKE @Q OR b.Usuario LIKE @Q)`);
        request.input('Q', sql.NVarChar(160), `%${busqueda}%`);
    }
    if (ESTADOS_BITACORA.includes(filtros.estado)) {
        where.push('b.EstadoCarga = @Estado');
        request.input('Estado', sql.NVarChar(20), filtros.estado);
    } else if (filtros.estado === 'Sin registrar') {
        where.push('b.IdBitacora IS NULL');
    }
    /* Exportación y conteo de avance: sólo renglones capturados del día. */
    if (filtros.soloRegistrados) where.push('b.IdBitacora IS NOT NULL');

    const r = await request.query(`
        DECLARE @Dia date = @Fecha;
        IF @Dia IS NULL SET @Dia = CAST(DATEADD(HOUR, -6, SYSUTCDATETIME()) AS DATE);

        SELECT @Dia AS Fecha,
               e.IdCelular,
               e.NombreTelefono,
               e.NoTelefono,
               ua.Nombre AS UsuarioAsignado,
               b.IdBitacora,
               b.EstadoCarga,
               b.Notas,
               b.Usuario,
               CONVERT(varchar(19), b.FechaRegistro, 120) AS FechaRegistro
        FROM dbo.${TABLA} e
        LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua
               ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
        LEFT JOIN dbo.${TABLA_BITACORA} b
               ON b.IdCelular = e.IdCelular AND b.Fecha = @Dia
        WHERE ${where.join(' AND ')}
        ORDER BY CASE WHEN b.IdBitacora IS NULL THEN 1 ELSE 0 END,
                 COALESCE(ua.Nombre, e.NombreTelefono), e.NombreTelefono
    `);
    return r.recordset;
}

/* =========================================================
   GUARDAR (alta o corrección) EL RENGLÓN DE UN TELÉFONO Y DÍA
   datos: { idCelular, estado, notas, fecha }
   Volver a guardar el mismo día ACTUALIZA: nunca duplica.
   ========================================================= */
async function guardarBitacora(datos = {}, idUsuario = null) {
    await requerirEsquemaBitacora();

    const idCelular = Number(datos.idCelular) || null;
    if (!idCelular) return { ok: false, mensaje: 'Falta el teléfono de la bitácora.' };

    const estado = ESTADOS_BITACORA.includes(datos.estado) ? datos.estado : null;
    if (!estado) {
        return { ok: false, mensaje: `Estado de carga no válido. Usa: ${ESTADOS_BITACORA.join(', ')}.` };
    }

    const pool = await getPool();
    const equipo = await pool.request()
        .input('Id', sql.Int, idCelular)
        .query(`
            SELECT e.IdCelular, e.NombreTelefono, e.NoTelefono, ua.Nombre AS UsuarioAsignado
            FROM dbo.${TABLA} e
            LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua
                   ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
            WHERE e.IdCelular = @Id
        `);
    const fila = equipo.recordset[0];
    if (!fila) return { ok: false, mensaje: 'El teléfono ya no existe.' };

    const nombreUsuario = await nombreUsuarioSistema(pool, idUsuario);
    const fecha = diaDeBitacora(datos.fecha);
    const notas = texto(datos.notas);
    const idBitacora = Number(datos.idBitacora) || null;

    const request = pool.request()
        .input('IdCelular',       sql.Int,          idCelular)
        .input('NombreTelefono',  sql.NVarChar(150), fila.NombreTelefono)
        .input('NoTelefono',      sql.NVarChar(30),  fila.NoTelefono)
        .input('UsuarioAsignado', sql.NVarChar(200), fila.UsuarioAsignado)
        .input('Estado',          sql.NVarChar(20),  estado)
        .input('Notas',           sql.NVarChar(400), notas)
        .input('IdUsuario',       sql.Int,          idUsuario ?? null)
        .input('Usuario',         sql.NVarChar(150), nombreUsuario);
    if (fecha) request.input('Fecha', sql.Date, fecha);

    /* El día se resuelve una sola vez (México) y se reutiliza en el
       UPDATE y en el INSERT: si se calculara dos veces, un guardado a
       medianoche podría escribir en días distintos. */
    const r = await request.query(`
        DECLARE @Dia date = @Fecha;
        IF @Dia IS NULL SET @Dia = CAST(DATEADD(HOUR, -6, SYSUTCDATETIME()) AS DATE);

        UPDATE dbo.${TABLA_BITACORA}
        SET EstadoCarga  = @Estado,
            Notas        = @Notas,
            /* Sello de la ÚLTIMA captura: al corregir un renglón el
               histórico conserva quién y cuándo lo tocó por última vez
               (el alta ya lo deja en el INSERT con el DEFAULT). */
            FechaRegistro = DATEADD(HOUR, -6, SYSUTCDATETIME()),
            NombreTelefono = @NombreTelefono,
            NoTelefono     = @NoTelefono,
            UsuarioAsignado = @UsuarioAsignado,
            IdUsuario    = @IdUsuario,
            Usuario      = @Usuario
        WHERE Fecha = @Dia AND IdCelular = @IdCelular;

        IF @@ROWCOUNT = 0
        BEGIN
            INSERT INTO dbo.${TABLA_BITACORA}
                (Fecha, IdCelular, NombreTelefono, NoTelefono, UsuarioAsignado,
                 EstadoCarga, Notas, IdUsuario, Usuario)
            VALUES
                (@Dia, @IdCelular, @NombreTelefono, @NoTelefono, @UsuarioAsignado,
                 @Estado, @Notas, @IdUsuario, @Usuario);
        END

        SELECT TOP (1) IdBitacora, EstadoCarga, Notas, Usuario,
               CONVERT(varchar(19), FechaRegistro, 120) AS FechaRegistro
        FROM dbo.${TABLA_BITACORA}
        WHERE Fecha = @Dia AND IdCelular = @IdCelular;
    `);

    const guardado = r.recordset[0] || {};
    return {
        ok: true,
        mensaje: `${fila.NombreTelefono}: ${estado}.`,
        idBitacora: guardado.IdBitacora ?? idBitacora,
        idCelular,
        estado: guardado.EstadoCarga || estado,
        notas: guardado.Notas ?? notas,
        usuario: guardado.Usuario || nombreUsuario,
        fechaRegistro: guardado.FechaRegistro || null
    };
}

/* Quitar el renglón del día (deja el teléfono como "sin registrar"). */
async function eliminarBitacora(idBitacora) {
    await requerirEsquemaBitacora();
    const id = Number(idBitacora) || 0;
    if (!id) return { ok: false, mensaje: 'Falta el registro de la bitácora.' };
    try {
        const pool = await getPool();
        const r = await pool.request()
            .input('Id', sql.Int, id)
            .query(`DELETE FROM dbo.${TABLA_BITACORA} WHERE IdBitacora = @Id`);
        if (!r.rowsAffected[0]) {
            return { ok: false, mensaje: 'El registro ya no existe.' };
        }
        return { ok: true, mensaje: 'Registro quitado de la bitácora.' };
    } catch (err) {
        return { ok: false, mensaje: 'No se pudo quitar el registro: ' + err.message };
    }
}

module.exports = {
    /* Bitácora de carga (control diario) */
    listarBitacora, guardarBitacora, eliminarBitacora,
    ESTADOS_BITACORA,
    listar, obtener, obtenerDetalleTecnico, crear, actualizar,
    eliminar, restaurar, eliminarDefinitivo,
    historial, inventarioNumeros, obtenerParaPDF,
    listarResponsivas, obtenerResponsivaVersion, guardarResponsiva,
    /* Generación interna del PDF de responsiva (sin subir archivo) */
    generarVersionResponsiva, insertarVersionResponsiva,
    /* Stock de números (chips) y trazabilidad */
    listarStock, altaNumeros, bajaNumero, actualizarStockNumero, cambiarNumero,
    movimientosNumero, ESTADOS_STOCK,
    listarCatalogo, crearCatalogo, actualizarCatalogo, eliminarCatalogo,
    listarCarteras, listarUsuariosAsignados, listarPuestos, listarUsuarios, catalogos,
    /* Persona + cartera + rol (modelo unificado) y responsables por cartera */
    responsablesCarteras, guardarResponsablesCartera, altaPersonaCartera,
    /* Líneas múltiples por teléfono (WhatsApp normal / Business) */
    lineasDeCelular, TIPOS_WHATSAPP,
    /* Firma digital de la responsiva */
    solicitarFirma, listarFirmas, pendientesFirma, cancelarFirma,
    /* Estampar la firma capturada en el PDF y leerla para "Ver PDF" */
    sellarResponsivaFirmada, firmaVigente, responsivaFirmadaEnMemoria,
    ligaFirma, alinearLigasFirma, ESTADOS_FIRMA,
    /* Ruta de la página pública de firma (de sólo lectura: entorno o archivo) */
    configPaginaFirma, urlPaginaFirma,
    CAMPOS_CONTROL
};
