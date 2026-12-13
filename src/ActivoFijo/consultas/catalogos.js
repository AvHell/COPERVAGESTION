/* =========================================================
   ACTIVO FIJO — CATÁLOGOS CRUD
   Soft delete: se marca Activo = 0, no se borra
   ========================================================= */
const { getPool, sql } = require('../../js/db/conexion');

/* =========================================================
   CONFIGURACIÓN DE LOS CATÁLOGOS
   ========================================================= */
const CATALOGOS = {
    /* ---------------------------------------------------
       CATÁLOGOS BASE
       --------------------------------------------------- */
    marcas: {
        tabla: 'ActivoFijoMarcas',
        pk:    'IdMarca',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 100, requerido: true, unico: true }
        ]
    },
    tipos: {
        tabla: 'ActivoFijoTipos',
        pk:    'IdTipo',
        campos: [
            { nombre: 'Nombre',                  tipo: 'NVarChar', longitud: 100, requerido: true, unico: true },
            { nombre: 'GrupoSubtipo',            tipo: 'NVarChar', longitud: 50 },
            { nombre: 'RequiereResponsiva',      tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereIMEI',            tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereTelefono',        tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereSitio',           tipo: 'Bit',      default: 1 },
            { nombre: 'RequiereSubtipo',         tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereClasificacion',   tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereTamanio',         tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereCapacidad',       tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereVoltaje',         tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereUsuarioAsignado', tipo: 'Bit',      default: 0 },
            { nombre: 'RequierePrecio',          tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereEspecificaciones',tipo: 'Bit',      default: 0 },
            { nombre: 'RequiereAccesorios',      tipo: 'Bit',      default: 0 }
        ]
    },
    estados: {
        tabla: 'ActivoFijoEstados',
        pk:    'IdEstado',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 50, requerido: true, unico: true }
        ]
    },
    estatus: {
        tabla: 'ActivoFijoEstatus',
        pk:    'IdEstatus',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 50, requerido: true, unico: true }
        ]
    },
    carteras: {
        tabla: 'ActivoFijoCarteras',
        pk:    'IdCartera',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 100, requerido: true, unico: true }
        ]
    },
    puestos: {
        tabla: 'ActivoFijoPuestos',
        pk:    'IdPuesto',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 100, requerido: true, unico: true }
        ]
    },
    puestosEntregaResponsiva: {
        tabla: 'ActivoFijoResponsivasPuestosEntrega',
        pk:    'IdPuestoEntregaResponsiva',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 100, requerido: true, unico: true }
        ]
    },
    motivosResponsiva: {
        tabla: 'ActivoFijoResponsivasMotivos',
        pk:    'IdMotivoResponsiva',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 150, requerido: true, unico: true }
        ]
    },
    proyectosResponsiva: {
        tabla: 'ActivoFijoResponsivasProyectos',
        pk:    'IdProyectoResponsiva',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 200, requerido: true, unico: true }
        ]
    },
    descripcionesResponsiva: {
        tabla: 'ActivoFijoResponsivasDescripciones',
        pk:    'IdDescripcionResponsiva',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 300, requerido: true, unico: true }
        ]
    },
    areasEntregaResponsiva: {
        tabla: 'ActivoFijoResponsivasAreasEntrega',
        pk:    'IdAreaEntregaResponsiva',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 100, requerido: true, unico: true }
        ]
    },

    /* ---------------------------------------------------
       CATÁLOGOS NUEVOS (periféricos)
       --------------------------------------------------- */
    sitios: {
        tabla: 'ActivoFijoSitios',
        pk:    'IdSitio',
        campos: [
            { nombre: 'Nombre',      tipo: 'NVarChar', longitud: 100, requerido: true, unico: true },
            { nombre: 'Descripcion', tipo: 'NVarChar', longitud: 200 }
        ]
    },
    subtipos: {
        tabla: 'ActivoFijoSubtipos',
        pk:    'IdSubtipo',
        campos: [
            { nombre: 'Grupo',       tipo: 'NVarChar', longitud: 50,  requerido: true, unico: false },
            { nombre: 'Nombre',      tipo: 'NVarChar', longitud: 100, requerido: true, unico: false },
            { nombre: 'Descripcion', tipo: 'NVarChar', longitud: 200 }
        ]
    },
    voltajes: {
        tabla: 'ActivoFijoVoltajes',
        pk:    'IdVoltaje',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 50, requerido: true, unico: true }
        ]
    },
    clasificaciones: {
        tabla: 'ActivoFijoClasificaciones',
        pk:    'IdClasificacion',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 50, requerido: true, unico: true }
        ]
    },
    tamanios: {
        tabla: 'ActivoFijoTamanios',
        pk:    'IdTamanio',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 50, requerido: true, unico: true }
        ]
    },
    capacidades: {
        tabla: 'ActivoFijoCapacidades',
        pk:    'IdCapacidad',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 50, requerido: true, unico: true }
        ]
    },
    modelos: {
        tabla: 'ActivoFijoModelos',
        pk:    'IdModelo',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 150, requerido: true, unico: true }
        ]
    },
    procesadores: {
        tabla: 'ActivoFijoProcesadores',
        pk:    'IdProcesador',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 150, requerido: true, unico: true }
        ]
    },
    memoriasRam: {
        tabla: 'ActivoFijoMemoriasRAM',
        pk:    'IdMemoriaRAM',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 50, requerido: true, unico: true }
        ]
    },
    almacenamientos: {
        tabla: 'ActivoFijoAlmacenamientos',
        pk:    'IdAlmacenamiento',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 50, requerido: true, unico: true }
        ]
    },
    sistemasOperativos: {
        tabla: 'ActivoFijoSistemasOperativos',
        pk:    'IdSistemaOperativo',
        /* El SO se identifica por Nombre + BuildSO, donde BuildSO es la
           COMPILACIÓN del sistema ("22H2", "23H2"): ("Windows 10", "22H2") y
           ("Windows 10", "21H2") son dos filas distintas. Por eso Nombre NO
           es único por sí solo; la validación de duplicado es la compuesta
           que hace crear()/actualizar(). */
        campos: [
            { nombre: 'Nombre',  tipo: 'NVarChar', longitud: 100, requerido: true, unico: false },
            { nombre: 'BuildSO', tipo: 'NVarChar', longitud: 20 }
        ]
    },
    accesorios: {
        tabla: 'ActivoFijoAccesorios',
        pk:    'IdAccesorio',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 300, requerido: true, unico: true }
        ]
    },
    usuariosAsignados: {
        tabla: 'ActivoFijoUsuariosAsignados',
        pk:    'IdUsuarioAsignado',
        campos: [
            { nombre: 'Nombre', tipo: 'NVarChar', longitud: 200, requerido: true, unico: true }
        ]
    }
};

const CATALOGOS_ESPECIFICACIONES = [
    { clave: 'modelos', tabla: 'ActivoFijoModelos', pk: 'IdModelo', longitud: 150, origen: 'Modelo' },
    { clave: 'procesadores', tabla: 'ActivoFijoProcesadores', pk: 'IdProcesador', longitud: 150, origen: 'Procesador' },
    { clave: 'memoriasRam', tabla: 'ActivoFijoMemoriasRAM', pk: 'IdMemoriaRAM', longitud: 50, origen: 'MemoriaRAM' },
    { clave: 'almacenamientos', tabla: 'ActivoFijoAlmacenamientos', pk: 'IdAlmacenamiento', longitud: 50, origen: 'Almacenamiento' },
    { clave: 'sistemasOperativos', tabla: 'ActivoFijoSistemasOperativos', pk: 'IdSistemaOperativo', longitud: 100, origen: 'SistemaOperativo' },
    { clave: 'accesorios', tabla: 'ActivoFijoAccesorios', pk: 'IdAccesorio', longitud: 300, origen: 'Accesorios' },
    { clave: 'usuariosAsignados', tabla: 'ActivoFijoUsuariosAsignados', pk: 'IdUsuarioAsignado', longitud: 200, origen: 'UsuarioAsignado' }
];

const CATALOGOS_RESPONSIVAS = [
    { tabla: 'ActivoFijoResponsivasMotivos', pk: 'IdMotivoResponsiva', longitud: 150, origen: 'MotivoSalida' },
    { tabla: 'ActivoFijoResponsivasProyectos', pk: 'IdProyectoResponsiva', longitud: 200, origen: 'NombreProyecto' },
    { tabla: 'ActivoFijoResponsivasDescripciones', pk: 'IdDescripcionResponsiva', longitud: 300, origen: 'DescripcionSolicitud' },
    { tabla: 'ActivoFijoResponsivasAreasEntrega', pk: 'IdAreaEntregaResponsiva', longitud: 100, origen: 'AreaEntrega' },
    { tabla: 'ActivoFijoResponsivasPuestosEntrega', pk: 'IdPuestoEntregaResponsiva', longitud: 100, origen: 'PuestoEntrega' }
];

/* Tabla puente equipo ↔ accesorios. Un activo guarda varios conjuntos de
   accesorios (antes iban todos en una sola celda de texto: violación de
   1FN), así que la relación es N:M y necesita esta tabla. */
const TABLA_ACCESORIOS_EQUIPO = 'ActivoFijoEquiposAccesorios';

/* Columnas FK que agrega la normalización 3FN. Se crean aquí de forma
   defensiva para que la aplicación funcione aunque el script
   scripts/activo-fijo-3fn.sql todavía no se haya ejecutado en la base:
   el script se encarga del respaldo de datos, las FK y las vistas. */
const COLUMNAS_3FN = [
    ['ActivoFijoEquipos',    'IdModelo'],
    ['ActivoFijoEquipos',    'IdProcesador'],
    ['ActivoFijoEquipos',    'IdMemoriaRAM'],
    ['ActivoFijoEquipos',    'IdAlmacenamiento'],
    ['ActivoFijoEquipos',    'IdSistemaOperativo'],
    ['ActivoFijoEquipos',    'IdUsuarioAsignado'],
    ['ActivoFijoResponsivas', 'IdMotivoResponsiva'],
    ['ActivoFijoResponsivas', 'IdProyectoResponsiva'],
    ['ActivoFijoResponsivas', 'IdDescripcionResponsiva'],
    ['ActivoFijoResponsivas', 'IdAreaEntregaResponsiva'],
    ['ActivoFijoResponsivas', 'IdPuestoEntregaResponsiva'],
    ['ActivoFijoResponsivas', 'IdUsuarioEntrega'],
    ['ActivoFijoResponsivas', 'IdUsuarioRecibe']
];

/* DDL del catálogo (idempotente) y siembra desde la columna de texto. */
function crearCatalogo(cfg) {
    return `
        IF OBJECT_ID(N'dbo.${cfg.tabla}', N'U') IS NULL
        BEGIN
            CREATE TABLE dbo.${cfg.tabla} (
                ${cfg.pk} INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                Nombre NVARCHAR(${cfg.longitud}) NOT NULL,
                Activo BIT NOT NULL CONSTRAINT DF_${cfg.pk}_Activo DEFAULT (1)
            );
        END;
    `;
}

function sembrarCatalogo(cfg, tabla, alias) {
    return `
        INSERT INTO dbo.${cfg.tabla} (Nombre)
        SELECT DISTINCT LTRIM(RTRIM(${alias}.${cfg.origen}))
        FROM dbo.${tabla} ${alias}
        WHERE ${alias}.${cfg.origen} IS NOT NULL
          AND LTRIM(RTRIM(${alias}.${cfg.origen})) <> ''
          AND NOT EXISTS (
              SELECT 1
              FROM dbo.${cfg.tabla} c
              WHERE UPPER(c.Nombre) = UPPER(LTRIM(RTRIM(${alias}.${cfg.origen})))
          );
    `;
}

let inicializacionExtendida;

async function asegurarCatalogosExtendidos() {
    if (!inicializacionExtendida) {
        inicializacionExtendida = (async () => {
            const pool = await getPool();

            /* 1. Columnas FK de la normalización (idempotente). */
            for (const [tabla, columna] of COLUMNAS_3FN) {
                await pool.request().query(`
                    IF OBJECT_ID(N'dbo.${tabla}', N'U') IS NOT NULL
                       AND COL_LENGTH(N'dbo.${tabla}', N'${columna}') IS NULL
                        ALTER TABLE dbo.${tabla} ADD ${columna} INT NULL;
                `);
            }

            /* Las columnas de texto de origen pueden haber sido eliminadas
               por la fase 2 del script 3FN: sólo se siembra el catálogo si
               la columna sigue existiendo. */
            const origenesEquipo = await columnasExistentes(
                'ActivoFijoEquipos',
                CATALOGOS_ESPECIFICACIONES.map(c => c.origen)
            );
            const origenesResponsiva = await columnasExistentes(
                'ActivoFijoResponsivas',
                [...CATALOGOS_RESPONSIVAS.map(c => c.origen), 'NombreRecibe', 'PuestoRecibe']
            );

            /* BuildSO es atributo del catálogo de SO (ver
               scripts/activo-fijo-buildso-catalogo.sql). Se crea de forma
               defensiva para que la app funcione aunque el script todavía
               no se haya ejecutado en la base. */
            await pool.request().query(`
                IF OBJECT_ID(N'dbo.ActivoFijoSistemasOperativos', N'U') IS NOT NULL
                   AND COL_LENGTH(N'dbo.ActivoFijoSistemasOperativos', N'BuildSO') IS NULL
                    ALTER TABLE dbo.ActivoFijoSistemasOperativos ADD BuildSO NVARCHAR(20) NULL;
            `);

            for (const cfg of CATALOGOS_ESPECIFICACIONES) {
                await pool.request().query(
                    crearCatalogo(cfg) +
                    (origenesEquipo.has(cfg.origen)
                        ? sembrarCatalogo(cfg, 'ActivoFijoEquipos', 'a')
                        : '')
                );
            }

            for (const cfg of CATALOGOS_RESPONSIVAS) {
                await pool.request().query(
                    crearCatalogo(cfg) +
                    (origenesResponsiva.has(cfg.origen)
                        ? sembrarCatalogo(cfg, 'ActivoFijoResponsivas', 'r')
                        : '')
                );
            }

            /* Tabla puente de accesorios. Se crea aquí (sin FK: las agrega
               scripts/activo-fijo-3fn.sql) para que la aplicación funcione
               incluso si el script todavía no se ejecutó. */
            await pool.request().query(`
                IF OBJECT_ID(N'dbo.${TABLA_ACCESORIOS_EQUIPO}', N'U') IS NULL
                   AND OBJECT_ID(N'dbo.ActivoFijoEquipos', N'U') IS NOT NULL
                   AND OBJECT_ID(N'dbo.ActivoFijoAccesorios', N'U') IS NOT NULL
                    CREATE TABLE dbo.${TABLA_ACCESORIOS_EQUIPO} (
                        IdEquipoAccesorio INT IDENTITY(1,1) NOT NULL
                            CONSTRAINT PK_${TABLA_ACCESORIOS_EQUIPO} PRIMARY KEY,
                        IdActivoFijoEQ INT NOT NULL,
                        IdAccesorio    INT NOT NULL,
                        CONSTRAINT UQ_${TABLA_ACCESORIOS_EQUIPO}
                            UNIQUE (IdActivoFijoEQ, IdAccesorio)
                    );
            `);

            /* Respaldo: los accesorios que sólo existían como texto pasan a
               la tabla puente. Idempotente. */
            if (origenesEquipo.has('Accesorios')) {
                await pool.request().query(`
                    ;WITH objetivo AS (
                        SELECT af.IdActivoFijoEQ, MIN(c.IdAccesorio) AS IdAccesorio
                        FROM dbo.ActivoFijoEquipos af
                        INNER JOIN dbo.ActivoFijoAccesorios c
                                ON UPPER(c.Nombre) = UPPER(LTRIM(RTRIM(af.Accesorios)))
                        WHERE af.Accesorios IS NOT NULL
                          AND LTRIM(RTRIM(af.Accesorios)) <> ''
                        GROUP BY af.IdActivoFijoEQ
                    )
                    INSERT INTO dbo.${TABLA_ACCESORIOS_EQUIPO} (IdActivoFijoEQ, IdAccesorio)
                    SELECT o.IdActivoFijoEQ, o.IdAccesorio
                    FROM objetivo o
                    WHERE NOT EXISTS (
                        SELECT 1 FROM dbo.${TABLA_ACCESORIOS_EQUIPO} ea
                        WHERE ea.IdActivoFijoEQ = o.IdActivoFijoEQ
                          AND ea.IdAccesorio    = o.IdAccesorio
                    );
                `);
            }

            // Coherencia con responsivas: quién recibe se administra desde el
            // catálogo "Usuarios asignados", así que los nombres históricos
            // de las responsivas se integran a ese catálogo.
            if (origenesResponsiva.has('NombreRecibe')) {
                await pool.request().query(`
                    IF OBJECT_ID(N'dbo.ActivoFijoResponsivas', N'U') IS NOT NULL
                       AND OBJECT_ID(N'dbo.ActivoFijoUsuariosAsignados', N'U') IS NOT NULL
                    BEGIN
                        INSERT INTO dbo.ActivoFijoUsuariosAsignados (Nombre)
                        SELECT DISTINCT LTRIM(RTRIM(r.NombreRecibe))
                        FROM dbo.ActivoFijoResponsivas r
                        WHERE r.NombreRecibe IS NOT NULL
                          AND LTRIM(RTRIM(r.NombreRecibe)) <> ''
                          AND NOT EXISTS (
                              SELECT 1
                              FROM dbo.ActivoFijoUsuariosAsignados c
                              WHERE UPPER(c.Nombre) = UPPER(LTRIM(RTRIM(r.NombreRecibe)))
                          );
                    END;
                `);
            }

            if (origenesResponsiva.has('PuestoRecibe')) {
                await pool.request().query(`
                    INSERT INTO dbo.ActivoFijoPuestos (Nombre)
                    SELECT DISTINCT LTRIM(RTRIM(p.Puesto))
                    FROM (
                        SELECT PuestoRecibe AS Puesto FROM dbo.ActivoFijoResponsivas
                    ) p
                    WHERE p.Puesto IS NOT NULL
                      AND LTRIM(RTRIM(p.Puesto)) <> ''
                      AND NOT EXISTS (
                          SELECT 1
                          FROM dbo.ActivoFijoPuestos c
                          WHERE UPPER(c.Nombre) = UPPER(LTRIM(RTRIM(p.Puesto)))
                      );
                `);
            }

            await pool.request().query(`
                UPDATE dbo.ActivoFijoEstatus SET Activo = 1
                WHERE UPPER(Nombre) = 'DISPONIBLE' AND Activo = 0;

                IF NOT EXISTS (
                    SELECT 1 FROM dbo.ActivoFijoEstatus WHERE UPPER(Nombre) = 'DISPONIBLE'
                )
                    INSERT INTO dbo.ActivoFijoEstatus (Nombre, Activo) VALUES ('DISPONIBLE', 1);

                /* PENDIENTE: los triggers de responsivas y el formulario ya lo
                   usan (responsiva capturada pero no entregada). Sin esta fila
                   el UPDATE del trigger dejaba IdEstatus en NULL y fallaba con
                   el error 515. Ver scripts/estatus-pendiente.sql. */
                UPDATE dbo.ActivoFijoEstatus SET Activo = 1
                WHERE UPPER(Nombre) = 'PENDIENTE' AND Activo = 0;

                IF NOT EXISTS (
                    SELECT 1 FROM dbo.ActivoFijoEstatus WHERE UPPER(Nombre) = 'PENDIENTE'
                )
                    INSERT INTO dbo.ActivoFijoEstatus (Nombre, Activo) VALUES ('PENDIENTE', 1);


                UPDATE af SET IdEstatus = disponible.IdEstatus
                FROM dbo.ActivoFijoEquipos af
                INNER JOIN dbo.ActivoFijoEstatus actual ON actual.IdEstatus = af.IdEstatus
                CROSS JOIN (
                    SELECT TOP 1 IdEstatus FROM dbo.ActivoFijoEstatus
                    WHERE UPPER(Nombre) = 'DISPONIBLE' AND Activo = 1
                    ORDER BY IdEstatus
                ) disponible
                WHERE UPPER(actual.Nombre) IN ('STOCK', 'ASIGNADO')
                  AND NOT EXISTS (
                      SELECT 1 FROM dbo.ActivoFijoResponsivas r
                      WHERE r.IdActivoFijoEQ = af.IdActivoFijoEQ
                        AND r.EstatusResponsiva IN ('ASIGNADO', 'PENDIENTE')
                  );

                UPDATE af SET IdEstatus = asignado.IdEstatus
                FROM dbo.ActivoFijoEquipos af
                CROSS JOIN (
                    SELECT TOP 1 IdEstatus FROM dbo.ActivoFijoEstatus
                    WHERE UPPER(Nombre) = 'ASIGNADO' AND Activo = 1
                    ORDER BY IdEstatus
                ) asignado
                WHERE EXISTS (
                    SELECT 1 FROM dbo.ActivoFijoResponsivas r
                    WHERE r.IdActivoFijoEQ = af.IdActivoFijoEQ
                      AND r.EstatusResponsiva IN ('ASIGNADO', 'PENDIENTE')
                );
            `);
        })().catch(err => {
            inicializacionExtendida = null;
            throw err;
        });
    }

    return inicializacionExtendida;
}

/* =========================================================
   HELPERS INTERNOS
   ========================================================= */
function getConfig(clave) {
    const cfg = CATALOGOS[clave];
    if (!cfg) throw new Error(`Catálogo desconocido: ${clave}`);
    return cfg;
}

function tipoSql(tipo, longitud) {
    switch (tipo) {
        case 'NVarChar': return sql.NVarChar(longitud || 100);
        case 'Bit':      return sql.Bit;
        case 'Int':      return sql.Int;
        default:         throw new Error(`Tipo SQL no soportado: ${tipo}`);
    }
}

/* =========================================================
   USUARIOS ASIGNADOS = PERSONA + CARTERA + ROL
   ---------------------------------------------------------
   El catálogo "Usuarios asignados" es el ÚNICO lugar donde se dan de
   alta las personas del organigrama, y desde aquí mismo se captura la
   cartera que atienden y el rol que tienen en ella. Es el mismo dato
   que consumen Activo Fijo, Celulares (y su alta por USB) y Responsivas:

       dbo.ActivoFijoUsuariosAsignados  → la PERSONA (una sola vez)
       dbo.ActivoFijoPuestos            → el ROL (agente, gerente, ...)
       dbo.ActivoFijoUsuariosCarteras   → persona + cartera + rol

   Antes cada módulo escribía su propia versión (dos catálogos de rol y
   una tabla puente en Celulares) y la misma persona acababa con dos Id
   distintos. La escritura se concentra AQUÍ: los módulos sólo llaman a
   crear/actualizar/eliminar de este catálogo, así que no puede volver a
   dispersarse el dato.
   ========================================================= */
const TABLA_USUARIOS_ASIGNADOS = 'ActivoFijoUsuariosAsignados';
const TABLA_USUARIOS_CARTERAS  = 'ActivoFijoUsuariosCarteras';

/* Id opcional: cualquier cosa que no sea un entero positivo se toma como
   "sin valor" (los <select> mandan '' cuando no hay elección). */
function enteroPositivo(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function textoLimpio(valor) {
    return typeof valor === 'string' ? valor.trim() : '';
}

/* ¿Está aplicada la relación persona-cartera? Sin ella el catálogo sigue
   funcionando como lista de nombres (degradación limpia, igual que el
   resto de los catálogos que dependen de un script). */
async function usuariosCarterasDisponible() {
    return tablaExiste(TABLA_USUARIOS_CARTERAS);
}

/* Id del ROL en ActivoFijoPuestos por su nombre; si todavía no existe se
   crea, porque un catálogo a medias no debe impedir dar de alta a la
   persona. */
async function idPuestoPorRol(rol) {
    const nombre = textoLimpio(rol).toUpperCase();
    if (!nombre) return null;
    const pool = await getPool();
    const buscar = await pool.request()
        .input('Rol', sql.NVarChar(100), nombre)
        .query(`SELECT MIN(IdPuesto) AS Id
                FROM dbo.ActivoFijoPuestos
                WHERE UPPER(LTRIM(RTRIM(Nombre))) = @Rol AND Activo = 1`);
    const existente = buscar.recordset[0] && buscar.recordset[0].Id;
    if (existente) return existente;
    const ins = await pool.request()
        .input('Rol', sql.NVarChar(100), nombre)
        .query(`INSERT INTO dbo.ActivoFijoPuestos (Nombre)
                OUTPUT INSERTED.IdPuesto AS Id
                VALUES (@Rol)`);
    return (ins.recordset[0] && ins.recordset[0].Id) || null;
}

/* Persona por nombre, sin distinguir mayúsculas ni espacios sobrantes.
   Si ya existe se reutiliza (y se reactiva si estaba dada de baja): así
   "alta del usuario" y "asignación a su cartera" son el mismo paso y la
   misma persona nunca se duplica con dos Id. */
async function idPersonaPorNombre(nombre, { crear = true } = {}) {
    const buscado = textoLimpio(nombre);
    if (!buscado) return null;
    const pool = await getPool();
    const buscar = await pool.request()
        .input('Nombre', sql.NVarChar(200), buscado)
        .query(`SELECT TOP (1) IdUsuarioAsignado AS Id
                FROM dbo.${TABLA_USUARIOS_ASIGNADOS}
                WHERE UPPER(LTRIM(RTRIM(Nombre))) = UPPER(LTRIM(RTRIM(@Nombre)))
                ORDER BY Activo DESC, IdUsuarioAsignado`);
    const existente = buscar.recordset[0] && buscar.recordset[0].Id;
    if (existente) {
        await pool.request()
            .input('Id', sql.Int, existente)
            .query(`UPDATE dbo.${TABLA_USUARIOS_ASIGNADOS} SET Activo = 1
                    WHERE IdUsuarioAsignado = @Id AND Activo = 0`);
        return existente;
    }
    if (!crear) return null;
    const ins = await pool.request()
        .input('Nombre', sql.NVarChar(200), buscado)
        .query(`INSERT INTO dbo.${TABLA_USUARIOS_ASIGNADOS} (Nombre)
                OUTPUT INSERTED.IdUsuarioAsignado AS Id
                VALUES (@Nombre)`);
    return (ins.recordset[0] && ins.recordset[0].Id) || null;
}

/* Lectura del catálogo: UN renglón por persona, con la cartera y el rol
   de su relación principal. Se publica además cuántas carteras atiende
   (Carteras / CarterasTexto) para que la pantalla pueda avisar cuando
   alguien no cabe en un solo renglón. */
async function listarUsuariosAsignados(filtros = {}) {
    const pool = await getPool();
    const conCarteras = await usuariosCarterasDisponible();

    let where = 'WHERE ua.Activo = 1';
    if (filtros.soloEliminados) where = 'WHERE ua.Activo = 0';
    else if (filtros.incluirInactivos) where = '';

    const orden = filtros.incluirInactivos
        ? 'ua.Activo DESC, ua.Nombre'
        : 'ua.Nombre';

    if (!conCarteras) {
        const simple = await pool.request().query(`
            /* Se publica el Id con los dos nombres que usan las pantallas:
               "Id" (listas y buscadores) y "IdUsuarioAsignado" (la clave del
               catálogo en los CRUD de Activo Fijo y Responsivas). */
            SELECT ua.IdUsuarioAsignado AS Id, ua.IdUsuarioAsignado, ua.Nombre, ua.Activo,
                   CAST(NULL AS INT)           AS IdUsuarioCartera,
                   CAST(NULL AS INT)           AS IdCartera,
                   CAST(NULL AS NVARCHAR(100)) AS Cartera,
                   CAST(NULL AS INT)           AS IdPuesto,
                   CAST(NULL AS NVARCHAR(100)) AS Rol,
                   CAST(NULL AS NVARCHAR(150)) AS Correo,
                   CAST(0 AS INT)              AS Carteras,
                   CAST(NULL AS NVARCHAR(4000)) AS CarterasTexto
            FROM dbo.${TABLA_USUARIOS_ASIGNADOS} ua
            ${where}
            ORDER BY ${orden}`);
        return simple.recordset;
    }

    const r = await pool.request().query(`
        SELECT ua.IdUsuarioAsignado AS Id,
               ua.IdUsuarioAsignado,
               ua.Nombre,
               ua.Activo,
               uc.IdUsuarioCartera,
               ca.IdCartera,
               ca.Nombre AS Cartera,
               p.IdPuesto,
               p.Nombre  AS Rol,
               uc.Correo,
               cuenta.Carteras,
               cuenta.CarterasTexto
        FROM dbo.${TABLA_USUARIOS_ASIGNADOS} ua
        OUTER APPLY (
            SELECT TOP (1) x.IdUsuarioCartera, x.IdCartera, x.IdPuesto, x.Correo
            FROM dbo.${TABLA_USUARIOS_CARTERAS} x
            WHERE x.IdUsuarioAsignado = ua.IdUsuarioAsignado AND x.Activo = 1
            ORDER BY x.Predeterminada DESC, x.IdUsuarioCartera
        ) uc
        LEFT JOIN dbo.ActivoFijoCarteras ca ON ca.IdCartera = uc.IdCartera
        LEFT JOIN dbo.ActivoFijoPuestos  p  ON p.IdPuesto  = uc.IdPuesto
        OUTER APPLY (
            SELECT COUNT(*) AS Carteras,
                   STRING_AGG(c2.Nombre, N', ') AS CarterasTexto
            FROM dbo.${TABLA_USUARIOS_CARTERAS} x2
            INNER JOIN dbo.ActivoFijoCarteras c2 ON c2.IdCartera = x2.IdCartera
            WHERE x2.IdUsuarioAsignado = ua.IdUsuarioAsignado AND x2.Activo = 1
        ) cuenta
        ${where}
        ORDER BY ${orden}`);
    return r.recordset;
}

/* Los dos roles fijos de una cartera en el organigrama. */
const ROLES_CARTERA = { gerente: 'GERENTE', coordinador: 'COORDINADOR' };

/* Escritura de UNA relación persona ↔ cartera ↔ rol (el MERGE y la
   limpieza de la "predeterminada"). Recibe la fábrica de peticiones para
   que la operación pueda correr dentro de una transacción cuando es
   compuesta (por ejemplo, gerente + coordinador de una cartera). */
async function escribirRelacion(nuevaPeticion, datos) {
    const { idPersona, idCartera, idPuesto, correo, predeterminada, origen } = datos;

    /* A lo más una cartera predeterminada por persona (índice filtrado de
       la tabla): primero se limpian las demás. */
    if (predeterminada) {
        await nuevaPeticion()
            .input('IdUsuarioAsignado', sql.Int, idPersona)
            .input('IdCartera',         sql.Int, idCartera)
            .query(`UPDATE dbo.${TABLA_USUARIOS_CARTERAS}
                    SET Predeterminada = 0
                    WHERE IdUsuarioAsignado = @IdUsuarioAsignado
                      AND IdCartera <> @IdCartera
                      AND Predeterminada = 1`);
    }

    const guardado = await nuevaPeticion()
        .input('IdUsuarioAsignado', sql.Int, idPersona)
        .input('IdCartera',         sql.Int, idCartera)
        .input('IdPuesto',          sql.Int, idPuesto)
        .input('Correo',            sql.NVarChar(150), correo)
        .input('Predeterminada',    sql.Bit, predeterminada)
        .input('Origen',            sql.NVarChar(20), origen)
        .query(`
            MERGE dbo.${TABLA_USUARIOS_CARTERAS} AS destino
            USING (SELECT @IdUsuarioAsignado AS IdUsuarioAsignado,
                          @IdCartera         AS IdCartera) AS origen
               ON destino.IdUsuarioAsignado = origen.IdUsuarioAsignado
              AND destino.IdCartera         = origen.IdCartera
            WHEN MATCHED THEN
                UPDATE SET IdPuesto          = @IdPuesto,
                           Correo            = COALESCE(@Correo, destino.Correo),
                           Predeterminada    = CASE WHEN @Predeterminada = 1 THEN 1
                                                    ELSE destino.Predeterminada END,
                           Activo            = 1,
                           Origen            = @Origen,
                           FechaModificacion = SYSDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (IdUsuarioAsignado, IdCartera, IdPuesto, Correo,
                        Predeterminada, Activo, Origen)
                VALUES (@IdUsuarioAsignado, @IdCartera, @IdPuesto, @Correo,
                        @Predeterminada, 1, @Origen)
            OUTPUT INSERTED.IdUsuarioCartera AS Id;
        `);
    return (guardado.recordset[0] && guardado.recordset[0].Id) || null;
}

/* Vaciar un rol de una cartera: deja esa casilla sin ocupante (quien la
   tuviera deja de tenerla). Es la operación complementaria de
   asignarPersonaCartera y la usa la pantalla "gerente y coordinador por
   cartera" cuando un combo se guarda vacío. */
async function retirarRolCartera(idCartera, idPuesto) {
    const idCar = enteroPositivo(idCartera);
    const idPue = enteroPositivo(idPuesto);
    if (!idCar || !idPue) return 0;
    const pool = await getPool();
    const r = await pool.request()
        .input('IdCartera', sql.Int, idCar)
        .input('IdPuesto',  sql.Int, idPue)
        .query(`UPDATE dbo.${TABLA_USUARIOS_CARTERAS}
                SET Activo = 0, FechaModificacion = SYSDATETIME()
                WHERE IdCartera = @IdCartera AND IdPuesto = @IdPuesto AND Activo = 1`);
    return r.rowsAffected[0] || 0;
}

/* Retirar a UNA persona de un rol: se queda en el catálogo (puede tener
   otros roles) pero deja de ocupar ese puesto en todas sus carteras. */
async function retirarRolPersona(idPersona, rol) {
    const idPer = enteroPositivo(idPersona);
    if (!idPer) return 0;
    const pool = await getPool();
    const idPuesto = await idPuestoPorRol(rol);
    if (!idPuesto) return 0;
    const r = await pool.request()
        .input('Id',       sql.Int, idPer)
        .input('IdPuesto', sql.Int, idPuesto)
        .query(`UPDATE dbo.${TABLA_USUARIOS_CARTERAS}
                SET Activo = 0, FechaModificacion = SYSDATETIME()
                WHERE IdUsuarioAsignado = @Id AND IdPuesto = @IdPuesto AND Activo = 1`);
    return r.rowsAffected[0] || 0;
}

/* =========================================================
   ASIGNAR PERSONA ↔ CARTERA ↔ ROL (una sola implementación)
   ---------------------------------------------------------
   Es la operación que usan el catálogo (los tres módulos), el alta
   rápida del formulario y la pantalla de gerente/coordinador por
   cartera. Si la persona ya existe se reutiliza; si la relación
   (persona, cartera) ya existe se actualiza su rol.
   ========================================================= */
async function asignarPersonaCartera(datos) {
    const idCartera = enteroPositivo(datos && datos.IdCartera);
    if (!idCartera) {
        return { ok: false, mensaje: 'Selecciona la cartera a la que pertenece la persona.' };
    }

    try {
        if (!(await usuariosCarterasDisponible())) {
            return {
                ok: false,
                mensaje: 'Falta la relación persona-cartera. Ejecuta scripts/activo-fijo-usuarios-carteras.sql.'
            };
        }

        const pool = await getPool();

        const cartera = await pool.request()
            .input('IdCartera', sql.Int, idCartera)
            .query('SELECT Nombre FROM dbo.ActivoFijoCarteras WHERE IdCartera = @IdCartera');
        if (!cartera.recordset.length) {
            return { ok: false, mensaje: 'La cartera ya no existe en el catálogo.' };
        }
        const nombreCartera = cartera.recordset[0].Nombre;

        /* El rol puede llegar como Id de ActivoFijoPuestos o como nombre
           (GERENTE, COORDINADOR, AGENTE...). Es opcional: hay personas que
           se capturan sin rol y se completa después. */
        let idPuesto = enteroPositivo(datos.IdPuesto);
        if (idPuesto) {
            const puesto = await pool.request()
                .input('IdPuesto', sql.Int, idPuesto)
                .query('SELECT Nombre FROM dbo.ActivoFijoPuestos WHERE IdPuesto = @IdPuesto');
            if (!puesto.recordset.length) {
                return { ok: false, mensaje: 'El rol elegido ya no existe en el catálogo de puestos.' };
            }
        } else {
            idPuesto = await idPuestoPorRol(datos.Rol);
        }

        let idPersona = enteroPositivo(datos.IdUsuarioAsignado);
        if (!idPersona) idPersona = await idPersonaPorNombre(datos.Nombre);
        if (!idPersona) {
            return { ok: false, mensaje: 'Escribe el nombre de la persona.' };
        }

        const predeterminada = datos.Predeterminada ? 1 : 0;
        const correo = textoLimpio(datos.Correo) || null;
        const origen = textoLimpio(datos.Origen) || 'manual';

        const tx = new sql.Transaction(pool);
        await tx.begin();
        let idUsuarioCartera = null;
        try {
            idUsuarioCartera = await escribirRelacion(() => new sql.Request(tx), {
                idPersona, idCartera, idPuesto, correo, predeterminada, origen
            });
            await tx.commit();
        } catch (error) {
            await tx.rollback();
            throw error;
        }

        const persona = await pool.request()
            .input('Id', sql.Int, idPersona)
            .query(`SELECT Nombre FROM dbo.${TABLA_USUARIOS_ASIGNADOS} WHERE IdUsuarioAsignado = @Id`);
        const nombrePersona = (persona.recordset[0] && persona.recordset[0].Nombre)
            || textoLimpio(datos.Nombre);

        const nombreRol = idPuesto
            ? (await pool.request().input('IdPuesto', sql.Int, idPuesto)
                .query('SELECT Nombre FROM dbo.ActivoFijoPuestos WHERE IdPuesto = @IdPuesto')
              ).recordset.map(f => f.Nombre)[0]
            : '';

        return {
            ok: true,
            mensaje: `${nombrePersona} quedó asignado a la cartera "${nombreCartera}"` +
                     (nombreRol ? ` como ${nombreRol}.` : '.'),
            id: idPersona,
            IdUsuarioAsignado: idPersona,
            IdCartera: idCartera,
            IdPuesto: idPuesto,
            IdUsuarioCartera: idUsuarioCartera
        };
    } catch (err) {
        return { ok: false, mensaje: 'Error al asignar la persona a la cartera: ' + err.message };
    }
}

/* =========================================================
   GERENTE Y COORDINADOR POR CARTERA
   ---------------------------------------------------------
   Una cartera tiene UN gerente y UN coordinador. Es la misma relación
   persona ↔ cartera ↔ rol del catálogo, así que se guarda con la misma
   implementación (escribirRelacion) y en UNA sola transacción: los dos
   combos de la pantalla nunca pueden quedar a medias.
   ========================================================= */
async function asignarResponsablesCartera(datos) {
    const datosOk = datos || {};
    const idCartera = enteroPositivo(datosOk.IdCartera);
    if (!idCartera) {
        return { ok: false, mensaje: 'Selecciona la cartera que vas a configurar.' };
    }
    const idGerente     = enteroPositivo(datosOk.IdGerenteCelular ?? datosOk.IdGerente);
    const idCoordinador = enteroPositivo(datosOk.IdCoordinadorCelular ?? datosOk.IdCoordinador);
    if (idGerente && idGerente === idCoordinador) {
        return {
            ok: false,
            mensaje: 'La misma persona no puede ser gerente y coordinador de la misma cartera: elige a dos personas distintas.'
        };
    }

    try {
        if (!(await usuariosCarterasDisponible())) {
            return {
                ok: false,
                mensaje: 'Falta la relación persona-cartera. Ejecuta scripts/activo-fijo-usuarios-carteras.sql.'
            };
        }
        const pool = await getPool();
        const cartera = await pool.request()
            .input('IdCartera', sql.Int, idCartera)
            .query('SELECT Nombre FROM dbo.ActivoFijoCarteras WHERE IdCartera = @IdCartera');
        if (!cartera.recordset.length) {
            return { ok: false, mensaje: 'La cartera ya no existe en el catálogo.' };
        }
        const nombreCartera = cartera.recordset[0].Nombre;

        const idRolGerente     = await idPuestoPorRol(ROLES_CARTERA.gerente);
        const idRolCoordinador = await idPuestoPorRol(ROLES_CARTERA.coordinador);
        const origen = textoLimpio(datosOk.Origen) || 'celulares';

        const tx = new sql.Transaction(pool);
        await tx.begin();
        try {
            const nuevaPeticion = () => new sql.Request(tx);
            /* Sin persona el rol queda vacío: se retira a quien lo tuviera. */
            const ocupar = async (idPersona, idPuesto) => {
                if (!idPersona) {
                    await nuevaPeticion()
                        .input('IdCartera', sql.Int, idCartera)
                        .input('IdPuesto',  sql.Int, idPuesto)
                        .query(`UPDATE dbo.${TABLA_USUARIOS_CARTERAS}
                                SET Activo = 0, FechaModificacion = SYSDATETIME()
                                WHERE IdCartera = @IdCartera AND IdPuesto = @IdPuesto AND Activo = 1`);
                    return;
                }
                await escribirRelacion(nuevaPeticion, {
                    idPersona,
                    idCartera,
                    idPuesto,
                    correo: null,
                    predeterminada: 0,
                    origen
                });
            };
            await ocupar(idGerente, idRolGerente);
            await ocupar(idCoordinador, idRolCoordinador);
            await tx.commit();
        } catch (error) {
            await tx.rollback();
            throw error;
        }

        return {
            ok: true,
            mensaje: `Responsables de la cartera "${nombreCartera}" guardados correctamente.`
        };
    } catch (err) {
        return { ok: false, mensaje: 'Error al guardar los responsables: ' + err.message };
    }
}

/* Lectura: una cartera activa por renglón con su gerente y su coordinador
   (null si todavía no tienen). Los Id que publica son IdUsuarioAsignado
   —la persona—, no Ids de catálogo. */
async function responsablesPorCartera() {
    const pool = await getPool();
    if (!(await usuariosCarterasDisponible())) {
        const simple = await pool.request().query(`
            SELECT IdCartera AS IdCartera, Nombre AS Cartera
            FROM dbo.ActivoFijoCarteras
            WHERE Activo = 1
            ORDER BY Nombre`);
        return simple.recordset.map(c => ({
            ...c,
            IdGerenteCelular: null,
            Gerente: null,
            IdCoordinadorCelular: null,
            Coordinador: null,
            Instalado: false
        }));
    }
    const r = await pool.request().query(`
        SELECT ca.IdCartera AS IdCartera,
               ca.Nombre    AS Cartera,
               ger.IdUsuarioAsignado AS IdGerenteCelular,
               ger.Persona           AS Gerente,
               coo.IdUsuarioAsignado AS IdCoordinadorCelular,
               coo.Persona           AS Coordinador
        FROM dbo.ActivoFijoCarteras ca
        OUTER APPLY (
            SELECT TOP (1) uc.IdUsuarioAsignado, ua.Nombre AS Persona
            FROM dbo.${TABLA_USUARIOS_CARTERAS} uc
            INNER JOIN dbo.${TABLA_USUARIOS_ASIGNADOS} ua ON ua.IdUsuarioAsignado = uc.IdUsuarioAsignado
            INNER JOIN dbo.ActivoFijoPuestos p            ON p.IdPuesto          = uc.IdPuesto
            WHERE uc.IdCartera = ca.IdCartera AND uc.Activo = 1 AND ua.Activo = 1
              AND UPPER(LTRIM(RTRIM(p.Nombre))) = N'${ROLES_CARTERA.gerente}'
            ORDER BY uc.Predeterminada DESC, ua.Nombre
        ) ger
        OUTER APPLY (
            SELECT TOP (1) uc.IdUsuarioAsignado, ua.Nombre AS Persona
            FROM dbo.${TABLA_USUARIOS_CARTERAS} uc
            INNER JOIN dbo.${TABLA_USUARIOS_ASIGNADOS} ua ON ua.IdUsuarioAsignado = uc.IdUsuarioAsignado
            INNER JOIN dbo.ActivoFijoPuestos p            ON p.IdPuesto          = uc.IdPuesto
            WHERE uc.IdCartera = ca.IdCartera AND uc.Activo = 1 AND ua.Activo = 1
              AND UPPER(LTRIM(RTRIM(p.Nombre))) = N'${ROLES_CARTERA.coordinador}'
            ORDER BY uc.Predeterminada DESC, ua.Nombre
        ) coo
        WHERE ca.Activo = 1
        ORDER BY ca.Nombre`);
    return r.recordset.map(fila => ({ ...fila, Instalado: true }));
}

/* Renombrar a la persona: el nombre vive UNA sola vez y se refleja en
   todas sus carteras, en los equipos y en las responsivas. */
async function renombrarPersona(idPersona, nombre) {
    const buscado = textoLimpio(nombre);
    if (!buscado) return { ok: false, mensaje: 'El nombre de la persona es obligatorio.' };
    const pool = await getPool();
    const dup = await pool.request()
        .input('Nombre', sql.NVarChar(200), buscado)
        .input('Id',     sql.Int, idPersona)
        .query(`SELECT TOP (1) Nombre FROM dbo.${TABLA_USUARIOS_ASIGNADOS}
                WHERE UPPER(LTRIM(RTRIM(Nombre))) = UPPER(LTRIM(RTRIM(@Nombre)))
                  AND IdUsuarioAsignado <> @Id AND Activo = 1`);
    if (dup.recordset.length) {
        return { ok: false, mensaje: `Ya existe otra persona activa con Nombre = "${buscado}".` };
    }
    const res = await pool.request()
        .input('Nombre', sql.NVarChar(200), buscado)
        .input('Id',     sql.Int, idPersona)
        .query(`UPDATE dbo.${TABLA_USUARIOS_ASIGNADOS} SET Nombre = @Nombre
                WHERE IdUsuarioAsignado = @Id`);
    if (!res.rowsAffected[0]) return { ok: false, mensaje: 'La persona ya no existe.' };
    return { ok: true };
}

/* Alta desde el catálogo: persona (reutilizada si ya existe) + cartera +
   rol en un solo paso. La cartera es obligatoria para que nadie quede
   suelto; el rol puede completarse después. */
async function crearUsuarioAsignado(datos) {
    const nombre = textoLimpio(datos && datos.Nombre);
    if (!nombre) return { ok: false, mensaje: 'El nombre de la persona es obligatorio.' };

    const idCartera = enteroPositivo(datos && datos.IdCartera);
    if (idCartera) {
        return asignarPersonaCartera({
            Nombre:          nombre,
            IdCartera:       idCartera,
            IdPuesto:        datos.IdPuesto,
            Rol:             datos.Rol,
            Correo:          datos.Correo,
            Predeterminada:  datos.Predeterminada,
            Origen:          datos.Origen || 'manual'
        });
    }

    try {
        const idPersona = await idPersonaPorNombre(nombre);
        if (!idPersona) return { ok: false, mensaje: 'No se pudo dar de alta a la persona.' };
        return {
            ok: true,
            id: idPersona,
            IdUsuarioAsignado: idPersona,
            mensaje: `${nombre} se agregó al catálogo de usuarios asignados. ` +
                     'Captura su cartera y su rol para que quede en el organigrama.'
        };
    } catch (err) {
        return { ok: false, mensaje: 'Error al crear: ' + err.message };
    }
}

/* Edición desde el catálogo. Acepta:
   - { Nombre }                          → renombrar a la persona
   - { IdCartera, IdPuesto|Rol, Correo } → mover/actualizar la relación
     indicada por IdUsuarioCartera (o crear la relación si aún no existe). */
async function actualizarUsuarioAsignado(id, datos) {
    try {
        const pool = await getPool();
        const idUsuarioCartera = enteroPositivo(datos && datos.IdUsuarioCartera);
        const idCartera        = enteroPositivo(datos && datos.IdCartera);
        const nombre           = textoLimpio(datos && datos.Nombre);

        if (!idUsuarioCartera && !idCartera && !nombre) {
            return { ok: false, mensaje: 'No hay campos para actualizar.' };
        }

        /* ¿De qué persona estamos hablando? */
        let idPersona = enteroPositivo(datos && datos.IdUsuarioAsignado);
        if (!idPersona && idUsuarioCartera) {
            const fila = await pool.request()
                .input('Id', sql.Int, idUsuarioCartera)
                .query(`SELECT IdUsuarioAsignado FROM dbo.${TABLA_USUARIOS_CARTERAS}
                        WHERE IdUsuarioCartera = @Id`);
            idPersona = fila.recordset[0] && fila.recordset[0].IdUsuarioAsignado;
        }
        if (!idPersona) idPersona = enteroPositivo(id);

        if (nombre && idPersona) {
            const renombrado = await renombrarPersona(idPersona, nombre);
            if (renombrado.ok === false) return renombrado;
        }

        if (!idCartera) {
            return { ok: true, mensaje: 'Registro actualizado correctamente.' };
        }

        /* Cambiar cartera o rol de una relación existente: se MUEVE el
           renglón en lugar de crear otro, para no dejar asignaciones
           huérfanas ni duplicar a la persona en la misma cartera. */
        if (idUsuarioCartera && idPersona) {
            if (!(await usuariosCarterasDisponible())) {
                return { ok: false, mensaje: 'Falta la relación persona-cartera. Ejecuta scripts/activo-fijo-usuarios-carteras.sql.' };
            }
            const choque = await pool.request()
                .input('Id',     sql.Int, idUsuarioCartera)
                .input('IdPer',  sql.Int, idPersona)
                .input('IdCar',  sql.Int, idCartera)
                .query(`SELECT TOP (1) IdUsuarioCartera FROM dbo.${TABLA_USUARIOS_CARTERAS}
                        WHERE IdUsuarioAsignado = @IdPer AND IdCartera = @IdCar AND IdUsuarioCartera <> @Id`);
            if (choque.recordset.length) {
                return { ok: false, mensaje: 'Esa persona ya tiene otra relación con esa cartera: edítala en lugar de crear una segunda.' };
            }
            let idPuesto = enteroPositivo(datos.IdPuesto);
            if (!idPuesto) idPuesto = await idPuestoPorRol(datos.Rol);
            const correo = textoLimpio(datos.Correo) || null;
            await pool.request()
                .input('Id',       sql.Int, idUsuarioCartera)
                .input('IdCar',    sql.Int, idCartera)
                .input('IdPuesto', sql.Int, idPuesto)
                .input('Correo',   sql.NVarChar(150), correo)
                .query(`UPDATE dbo.${TABLA_USUARIOS_CARTERAS}
                        SET IdCartera         = @IdCar,
                            IdPuesto          = @IdPuesto,
                            Correo            = COALESCE(@Correo, Correo),
                            Activo            = 1,
                            FechaModificacion = SYSDATETIME()
                        WHERE IdUsuarioCartera = @Id`);
            return { ok: true, mensaje: 'Registro actualizado correctamente.' };
        }

        return asignarPersonaCartera({
            IdUsuarioAsignado: idPersona,
            IdCartera:         idCartera,
            IdPuesto:          datos.IdPuesto,
            Rol:               datos.Rol,
            Correo:            datos.Correo,
            Predeterminada:    datos.Predeterminada,
            Origen:            datos.Origen || 'manual'
        });
    } catch (err) {
        return { ok: false, mensaje: 'Error al actualizar: ' + err.message };
    }
}

/* Dar de baja a la persona TAMBIÉN la retira de sus carteras: si no, la
   tabla puente quedaría con renglones activos apuntando a alguien
   inactivo (el origen de los datos "regados"). */
async function desactivarUsuarioAsignado(id) {
    const idPersona = enteroPositivo(id);
    if (!idPersona) return { ok: false, mensaje: 'El registro ya estaba dado de baja o no existe.' };
    try {
        const pool = await getPool();
        const res = await pool.request()
            .input('Id', sql.Int, idPersona)
            .query(`UPDATE dbo.${TABLA_USUARIOS_ASIGNADOS} SET Activo = 0
                    WHERE IdUsuarioAsignado = @Id AND Activo = 1`);
        if (!res.rowsAffected[0]) {
            return { ok: false, mensaje: 'El registro ya estaba dado de baja o no existe.' };
        }
        if (await usuariosCarterasDisponible()) {
            await pool.request()
                .input('Id', sql.Int, idPersona)
                .query(`UPDATE dbo.${TABLA_USUARIOS_CARTERAS}
                        SET Activo = 0, FechaModificacion = SYSDATETIME()
                        WHERE IdUsuarioAsignado = @Id AND Activo = 1`);
        }
        return { ok: true, mensaje: 'Registro dado de baja. Puedes verlo en la pestaña "Eliminados".' };
    } catch (err) {
        return { ok: false, mensaje: 'Error al dar de baja: ' + err.message };
    }
}

/* =========================================================
   LISTAR
   - filtros.soloEliminados = true     → sólo Activo = 0
   - filtros.incluirInactivos = true   → activos + inactivos
     (la vista normal del catálogo los muestra juntos para poder
      activar/desactivar con un clic, sin cambiar de pestaña)
   - por omisión                        → sólo Activo = 1
   ========================================================= */
async function listar(clave, filtros = {}) {
    await asegurarCatalogosExtendidos();
    /* Personas del organigrama: un renglón por persona, con su cartera y
       su rol (una sola consulta para los tres módulos). */
    if (clave === 'usuariosAsignados') return listarUsuariosAsignados(filtros);
    const { tabla, pk } = getConfig(clave);
    const pool = await getPool();

    let where = 'WHERE Activo = 1';
    if (filtros.soloEliminados) {
        where = 'WHERE Activo = 0';
    } else if (filtros.incluirInactivos) {
        where = '';
    }

    /* Los inactivos se muestran al final para no romper el orden natural. */
    const orden = filtros.incluirInactivos ? `Activo DESC, ${pk}` : pk;

    const result = await pool.request().query(
        `SELECT * FROM ${tabla} ${where} ORDER BY ${orden}`
    );
    return result.recordset;
}

/* =========================================================
   CREAR (Activo = 1 por default)
   ========================================================= */
async function crear(clave, datos) {
    try {
        await asegurarCatalogosExtendidos();
        /* Usuario asignado = persona + cartera + rol en un solo paso. */
        if (clave === 'usuariosAsignados') return crearUsuarioAsignado(datos);
        const cfg = getConfig(clave);
        const pool = await getPool();

        // Validar duplicado en campo único (solo entre ACTIVOS)
        for (const campo of cfg.campos) {
            if (campo.unico && datos[campo.nombre] !== undefined) {
                const dup = await pool.request()
                    .input('Valor', tipoSql(campo.tipo, campo.longitud), datos[campo.nombre])
                    .query(`SELECT 1 FROM ${cfg.tabla} WHERE ${campo.nombre} = @Valor AND Activo = 1`);
                if (dup.recordset.length > 0) {
                    return { ok: false, mensaje: `Ya existe un registro activo con ${campo.nombre} = "${datos[campo.nombre]}".` };
                }
            }
        }

        // Validación especial: subtipos (Grupo + Nombre único entre activos)
        if (clave === 'subtipos') {
            const dup = await pool.request()
                .input('Grupo',  sql.NVarChar(50),  datos.Grupo)
                .input('Nombre', sql.NVarChar(100), datos.Nombre)
                .query(`SELECT 1 FROM ActivoFijoSubtipos WHERE Grupo = @Grupo AND Nombre = @Nombre AND Activo = 1`);
            if (dup.recordset.length > 0) {
                return { ok: false, mensaje: `Ya existe un subtipo activo "${datos.Nombre}" en el grupo "${datos.Grupo}".` };
            }
        }

        // Validación especial: sistemas operativos (Nombre + BuildSO único)
        if (clave === 'sistemasOperativos') {
            const dup = await pool.request()
                .input('Nombre',  sql.NVarChar(100), datos.Nombre)
                .input('BuildSO', sql.NVarChar(20),  datos.BuildSO || null)
                .query(`SELECT 1 FROM ActivoFijoSistemasOperativos
                        WHERE UPPER(LTRIM(RTRIM(Nombre))) = UPPER(LTRIM(RTRIM(@Nombre)))
                          AND UPPER(LTRIM(RTRIM(ISNULL(BuildSO, N'')))) =
                              UPPER(LTRIM(RTRIM(ISNULL(@BuildSO, N''))))
                          AND Activo = 1`);
            if (dup.recordset.length > 0) {
                return { ok: false, mensaje: `Ya existe un sistema operativo activo "${datos.Nombre}" con el build "${datos.BuildSO || 'sin build'}".` };
            }
        }

        // Construir INSERT dinámico
        const columnas = [];
        const valores  = [];
        const request  = pool.request();

        cfg.campos.forEach((campo, i) => {
            const valor = datos[campo.nombre] !== undefined ? datos[campo.nombre] : campo.default;
            if (valor === undefined) return;
            const paramName = `p${i}`;
            request.input(paramName, tipoSql(campo.tipo, campo.longitud), valor);
            columnas.push(campo.nombre);
            valores.push(`@${paramName}`);
        });

        // Forzar Activo = 1 al crear
        columnas.push('Activo');
        valores.push('1');

        /* OUTPUT INSERTED devuelve el Id recién creado: los formularios que
           dan de alta un catálogo al vuelo (activo y responsiva) lo usan
           para dejar la opción nueva seleccionada sin volver a listar. */
        const insertado = await request.query(
            `INSERT INTO ${cfg.tabla} (${columnas.join(', ')})
             OUTPUT INSERTED.${cfg.pk} AS Id
             VALUES (${valores.join(', ')})`
        );

        return {
            ok: true,
            mensaje: 'Registro creado correctamente.',
            id: insertado.recordset && insertado.recordset[0] ? insertado.recordset[0].Id : null
        };
    } catch (err) {
        if (err.number === 2627 || err.number === 2601) {
            return { ok: false, mensaje: 'Ya existe un registro con ese valor único.' };
        }
        return { ok: false, mensaje: 'Error al crear: ' + err.message };
    }
}

/* =========================================================
   ACTUALIZAR
   ========================================================= */
async function actualizar(clave, id, datos) {
    try {
        await asegurarCatalogosExtendidos();
        /* Persona + cartera + rol: un solo camino de escritura. */
        if (clave === 'usuariosAsignados') return actualizarUsuarioAsignado(id, datos || {});
        const cfg = getConfig(clave);
        const pool = await getPool();

        // Validar duplicado en campo único (solo entre ACTIVOS, excluyendo el propio)
        for (const campo of cfg.campos) {
            if (campo.unico && datos[campo.nombre] !== undefined) {
                const dup = await pool.request()
                    .input('Valor', tipoSql(campo.tipo, campo.longitud), datos[campo.nombre])
                    .input('Id',    sql.Int, id)
                    .query(`SELECT 1 FROM ${cfg.tabla}
                            WHERE ${campo.nombre} = @Valor AND ${cfg.pk} <> @Id AND Activo = 1`);
                if (dup.recordset.length > 0) {
                    return { ok: false, mensaje: `Ya existe otro registro activo con ${campo.nombre} = "${datos[campo.nombre]}".` };
                }
            }
        }

        // Validación especial: subtipos
        if (clave === 'subtipos') {
            const dup = await pool.request()
                .input('Grupo',  sql.NVarChar(50),  datos.Grupo)
                .input('Nombre', sql.NVarChar(100), datos.Nombre)
                .input('Id',     sql.Int, id)
                .query(`SELECT 1 FROM ActivoFijoSubtipos
                        WHERE Grupo = @Grupo AND Nombre = @Nombre AND IdSubtipo <> @Id AND Activo = 1`);
            if (dup.recordset.length > 0) {
                return { ok: false, mensaje: `Ya existe un subtipo activo "${datos.Nombre}" en el grupo "${datos.Grupo}".` };
            }
        }

        /* Sistemas operativos: único por Nombre + BuildSO. Sólo se valida
           cuando llega alguno de los dos campos (edición parcial). */
        if (clave === 'sistemasOperativos' && (datos.Nombre !== undefined || datos.BuildSO !== undefined)) {
            const actual = await pool.request()
                .input('Id', sql.Int, id)
                .query(`SELECT Nombre, BuildSO FROM ActivoFijoSistemasOperativos WHERE IdSistemaOperativo = @Id`);
            if (actual.recordset.length === 0) {
                return { ok: false, mensaje: 'El registro ya no existe.' };
            }

            const nombre  = datos.Nombre  !== undefined ? datos.Nombre  : actual.recordset[0].Nombre;
            const buildSO = datos.BuildSO !== undefined ? datos.BuildSO : actual.recordset[0].BuildSO;

            const dup = await pool.request()
                .input('Nombre',  sql.NVarChar(100), nombre)
                .input('BuildSO', sql.NVarChar(20),  buildSO || null)
                .input('Id',      sql.Int, id)
                .query(`SELECT 1 FROM ActivoFijoSistemasOperativos
                        WHERE UPPER(LTRIM(RTRIM(Nombre))) = UPPER(LTRIM(RTRIM(@Nombre)))
                          AND UPPER(LTRIM(RTRIM(ISNULL(BuildSO, N'')))) =
                              UPPER(LTRIM(RTRIM(ISNULL(@BuildSO, N''))))
                          AND IdSistemaOperativo <> @Id
                          AND Activo = 1`);
            if (dup.recordset.length > 0) {
                return { ok: false, mensaje: `Ya existe otro sistema operativo activo "${nombre}" con el build "${buildSO || 'sin build'}".` };
            }
        }

        const sets     = [];
        const request  = pool.request();
        request.input('Id', sql.Int, id);

        cfg.campos.forEach((campo, i) => {
            if (datos[campo.nombre] === undefined) return;
            const paramName = `p${i}`;
            request.input(paramName, tipoSql(campo.tipo, campo.longitud), datos[campo.nombre]);
            sets.push(`${campo.nombre} = @${paramName}`);
        });

        if (sets.length === 0) {
            return { ok: false, mensaje: 'No hay campos para actualizar.' };
        }

        const result = await request.query(
            `UPDATE ${cfg.tabla} SET ${sets.join(', ')} WHERE ${cfg.pk} = @Id`
        );

        if (result.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El registro ya no existe.' };
        }

        return { ok: true, mensaje: 'Registro actualizado correctamente.' };
    } catch (err) {
        if (err.number === 2627 || err.number === 2601) {
            return { ok: false, mensaje: 'Ya existe un registro con ese valor único.' };
        }
        return { ok: false, mensaje: 'Error al actualizar: ' + err.message };
    }
}

/* =========================================================
   ELIMINAR (Soft delete) — Marca Activo = 0
   Valida que no esté en uso en el módulo de activos
   ========================================================= */
async function eliminar(clave, id) {
    try {
        await asegurarCatalogosExtendidos();
        /* Dar de baja a la persona la retira también de sus carteras. */
        if (clave === 'usuariosAsignados') return desactivarUsuarioAsignado(id);
        const cfg = getConfig(clave);
        const pool = await getPool();

        // Validación de uso: si algún activo u otra entidad lo usa, no se puede dar de baja
        // Nota: NO bloqueamos la baja si está en uso. Solo la permitimos si Activo=1.
        // Si el usuario quiere bloqueo, se puede añadir después.

        const result = await pool.request()
            .input('Id', sql.Int, id)
            .query(`
                UPDATE ${cfg.tabla}
                SET Activo = 0
                WHERE ${cfg.pk} = @Id AND Activo = 1
            `);

        if (result.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El registro ya estaba dado de baja o no existe.' };
        }

        return { ok: true, mensaje: 'Registro dado de baja. Puedes verlo en la pestaña "Eliminados".' };
    } catch (err) {
        return { ok: false, mensaje: 'Error al dar de baja: ' + err.message };
    }
}

/* =========================================================
   RESTAURAR — Saca de baja lógica (Activo = 0 → 1)
   ========================================================= */
async function restaurar(clave, id) {
    try {
        await asegurarCatalogosExtendidos();
        const cfg = getConfig(clave);
        const pool = await getPool();

        const result = await pool.request()
            .input('Id', sql.Int, id)
            .query(`
                UPDATE ${cfg.tabla}
                SET Activo = 1
                WHERE ${cfg.pk} = @Id AND Activo = 0
            `);

        if (result.rowsAffected[0] === 0) {
            return { ok: false, mensaje: 'El registro no está dado de baja o no existe.' };
        }

        /* Restaurar a la persona la devuelve TAMBIÉN a sus carteras: la baja
           desactivó sus relaciones en el mismo paso, así que se deshace
           junto para no dejarla "activa y sin cartera". */
        if (clave === 'usuariosAsignados' && await usuariosCarterasDisponible()) {
            await pool.request()
                .input('Id', sql.Int, id)
                .query(`UPDATE dbo.${TABLA_USUARIOS_CARTERAS}
                        SET Activo = 1, FechaModificacion = SYSDATETIME()
                        WHERE IdUsuarioAsignado = @Id AND Activo = 0`);
        }

        return { ok: true, mensaje: 'Registro restaurado. Vuelve al listado activo.' };
    } catch (err) {
        return { ok: false, mensaje: 'Error al restaurar: ' + err.message };
    }
}

/* =========================================================
   ELIMINAR DEFINITIVAMENTE (purga física)
   ---------------------------------------------------------
   Complemento del soft delete: sólo se permite sobre registros
   que ya están dados de baja (Activo = 0) y que ninguna otra
   tabla referencia. Las referencias se descubren en el catálogo
   del sistema (sys.foreign_keys) para no quedar desfasadas si
   mañana se añade otra FK a alguno de los catálogos.
   ========================================================= */
const ETIQUETAS_REFERENCIA = {
    ActivoFijoEquipos:           'activo(s) del inventario',
    ActivoFijoEquiposAccesorios: 'equipo(s) con este accesorio',
    ActivoFijoResponsivas:       'responsiva(s)',
    ActivoFijoHistoricos:        'movimiento(s) de histórico',
    ActivoFijoAsignacionesHist:  'asignación(es) de histórico'
};

function etiquetaReferencia(tabla) {
    return ETIQUETAS_REFERENCIA[tabla] || `registro(s) de ${tabla}`;
}

/* Tablas de HISTORIAL. Su referencia es un retrato del pasado (el
   histórico sigue siendo válido aunque el catálogo desaparezca), así que
   no impiden la purga: al borrar el registro se desvinculan. Son
   columnas NULL-ables; si alguna no lo fuera, se bloquea como cualquier
   referencia viva. */
const TABLAS_HISTORIAL = new Set(['ActivoFijoHistoricos', 'ActivoFijoAsignacionesHist']);

/* Tablas PUENTE del modelo persona ↔ cartera ↔ rol. Un renglón de la puente
   sólo tiene sentido mientras viva la persona, así que no bloquea la purga:
   se borra junto con ella. Si se quedara, sería justo el dato "regado" que
   ensucia el organigrama (una cartera con un ocupante que ya no existe). */
const PUENTES_POR_CATALOGO = {
    usuariosAsignados: [TABLA_USUARIOS_CARTERAS]
};

/* Tablas cuyas FK apuntan a la tabla indicada. */
async function referenciasDeTabla(tx, tabla) {
    const r = await new sql.Request(tx).query(`
        SELECT OBJECT_NAME(fk.parent_object_id)                     AS Tabla,
               COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS Columna,
               COLUMNPROPERTY(fkc.parent_object_id,
                              COL_NAME(fkc.parent_object_id, fkc.parent_column_id),
                              'AllowsNull')                         AS Nulable
        FROM sys.foreign_keys fk
        INNER JOIN sys.foreign_key_columns fkc
                ON fkc.constraint_object_id = fk.object_id
        WHERE fk.referenced_object_id = OBJECT_ID(N'dbo.${tabla}')
    `);
    return r.recordset;
}

async function eliminarDefinitivo(clave, id) {
    try {
        await asegurarCatalogosExtendidos();
        const cfg = getConfig(clave);
        const pool = await getPool();
        const tx = new sql.Transaction(pool);
        await tx.begin();

        try {
            const actual = await new sql.Request(tx)
                .input('Id', sql.Int, id)
                .query(`
                    SELECT *
                    FROM ${cfg.tabla} WITH (UPDLOCK, HOLDLOCK)
                    WHERE ${cfg.pk} = @Id
                `);

            if (actual.recordset.length === 0) {
                await tx.rollback();
                return { ok: false, mensaje: 'El registro ya no existe.' };
            }

            if (actual.recordset[0].Activo) {
                await tx.rollback();
                return {
                    ok: false,
                    mensaje: 'Sólo se pueden eliminar definitivamente los registros dados de baja. Desactívalo primero.'
                };
            }

            /* ¿Algo lo está usando? Se agrupa por tabla porque varias FK
               de la misma tabla (estatus anterior / estatus nuevo del
               histórico) apuntan al mismo catálogo y antes se contaban dos
               veces, duplicando el mensaje. */
            const referencias = await referenciasDeTabla(tx, cfg.tabla);
            const porTabla = new Map();
            for (const ref of referencias) {
                if (!ref.Tabla || !ref.Columna) continue;
                if (!porTabla.has(ref.Tabla)) porTabla.set(ref.Tabla, []);
                porTabla.get(ref.Tabla).push({ columna: ref.Columna, nulable: ref.Nulable === 1 });
            }

            const usos    = [];   // referencias vivas: bloquean la purga
            const enlaces = [];   // referencias de historial: se desvinculan
            const puentes = new Set(PUENTES_POR_CATALOGO[clave] || []);
            const puentesBorrar = [];  // relaciones propias: se borran con el registro
            for (const [tabla, cols] of porTabla) {
                const filtro = cols.map(c => `${c.columna} = @Id`).join(' OR ');
                const conteo = await new sql.Request(tx)
                    .input('Id', sql.Int, id)
                    .query(`SELECT COUNT(*) AS Total FROM dbo.${tabla} WHERE ${filtro}`);
                const total = conteo.recordset[0]?.Total || 0;
                if (total === 0) continue;

                if (puentes.has(tabla)) {
                    puentesBorrar.push({ tabla, cols: cols.map(c => c.columna), total });
                    continue;
                }

                if (TABLAS_HISTORIAL.has(tabla) && cols.every(c => c.nulable)) {
                    enlaces.push({ tabla, cols: cols.map(c => c.columna), total });
                } else {
                    usos.push(`${total} ${etiquetaReferencia(tabla)}`);
                }
            }

            if (usos.length > 0) {
                await tx.rollback();
                return {
                    ok: false,
                    mensaje: `No se puede eliminar definitivamente: lo usan ${usos.join(', ')}.`
                };
            }

            /* El historial no estorba: se conserva la fila y sólo se
               suelta el vínculo con este registro. */
            let desvinculados = 0;
            for (const { tabla, cols, total } of enlaces) {
                const sets   = cols.map(c => `${c} = NULL`).join(', ');
                const filtro = cols.map(c => `${c} = @Id`).join(' OR ');
                await new sql.Request(tx)
                    .input('Id', sql.Int, id)
                    .query(`UPDATE dbo.${tabla} SET ${sets} WHERE ${filtro}`);
                desvinculados += total;
            }

            /* Relaciones persona ↔ cartera ↔ rol: se borran antes que la
               persona para no dejar la FK apuntando a la nada. */
            let relaciones = 0;
            for (const { tabla, cols, total } of puentesBorrar) {
                const filtro = cols.map(c => `${c} = @Id`).join(' OR ');
                await new sql.Request(tx)
                    .input('Id', sql.Int, id)
                    .query(`DELETE FROM dbo.${tabla} WHERE ${filtro}`);
                relaciones += total;
            }


            const borrado = await new sql.Request(tx)
                .input('Id', sql.Int, id)
                .query(`DELETE FROM ${cfg.tabla} WHERE ${cfg.pk} = @Id AND Activo = 0`);

            if (borrado.rowsAffected[0] === 0) {
                await tx.rollback();
                return { ok: false, mensaje: 'El registro ya no existe o volvió a estar activo.' };
            }

            await tx.commit();
            return {
                ok: true,
                mensaje: 'Registro eliminado definitivamente.' +
                    (relaciones > 0
                        ? ` Se borraron también ${relaciones} relación(es) persona-cartera-rol.`
                        : '') +
                    (desvinculados > 0
                        ? ` Se conservaron ${desvinculados} movimiento(s) de histórico, ya sin este vínculo.`
                        : '')
            };
        } catch (err) {
            try { await tx.rollback(); } catch (_) { /* la transacción ya estaba cerrada */ }
            throw err;
        }
    } catch (err) {
        if (err.number === 547) {
            return { ok: false, mensaje: 'No se puede eliminar definitivamente: hay registros que lo usan.' };
        }
        return { ok: false, mensaje: 'Error al eliminar definitivamente: ' + err.message };
    }
}

/* =========================================================
   RESOLVER ID DE CATÁLOGO (get-or-create)
   Convierte un nombre capturado en texto libre al Id de su
   catálogo. Es la pieza que permite que el formulario de activos
   registre "usuario asignado", modelo, procesador, etc. sin
   obligar al usuario a ir a Catálogos primero.

   Reglas:
     - Compara sin distinguir mayúsculas ni espacios sobrantes,
       así "HP", "hp" y "  Hp " son el mismo registro.
     - Si el registro existe pero está dado de baja, lo REACTIVA
       automáticamente: es justo el caso "lo vuelvo a necesitar"
       y no tiene sentido mandar al usuario a la pestaña
       Eliminados a restaurarlo a mano.
     - Si no existe, lo crea.
   Devuelve null si el texto viene vacío.
   ========================================================= */
async function resolverId(clave, nombre, buildSO) {
    if (nombre === null || nombre === undefined) return null;

    const cfg = getConfig(clave);

    /* Nombre es único por catálogo, salvo en subtipos (único por
       Grupo + Nombre): ahí no se puede resolver sólo con el nombre. */
    if (clave === 'subtipos') {
        throw new Error('resolverId no admite el catálogo "subtipos": use Grupo + Nombre.');
    }

    const campoNombre = cfg.campos.find(c => c.nombre === 'Nombre') || {};
    const longitud = campoNombre.longitud || 100;

    /* Los sistemas operativos se identifican por Nombre + BuildSO, así
       que el build (opcional) forma parte de la búsqueda. Si no llega,
       se prefiere la fila sin build y luego la de menor Id. */
    const campoBuild = cfg.campos.find(c => c.nombre === 'BuildSO') || null;
    const usaBuild   = !!campoBuild;

    /* Se recorta al largo real de la columna para no provocar un
       error de truncamiento si el texto viene más largo. */
    const texto = String(nombre).trim().slice(0, longitud);
    if (!texto) return null;

    const textoBuild = usaBuild && buildSO !== null && buildSO !== undefined
        ? (String(buildSO).trim().slice(0, campoBuild.longitud || 20) || null)
        : null;

    await asegurarCatalogosExtendidos();
    const pool = await getPool();

    const filtroNombre = `UPPER(LTRIM(RTRIM(Nombre))) = UPPER(LTRIM(RTRIM(@Nombre)))`;

    const buscar = () => {
        const request = pool.request().input('Nombre', sql.NVarChar(300), texto);

        if (!usaBuild) {
            return request.query(`
                SELECT TOP 1 ${cfg.pk} AS Id, Activo
                FROM ${cfg.tabla}
                WHERE ${filtroNombre}
                ORDER BY ${cfg.pk}
            `);
        }

        if (textoBuild) {
            request.input('BuildSO', sql.NVarChar(20), textoBuild);
            return request.query(`
                SELECT TOP 1 ${cfg.pk} AS Id, Activo
                FROM ${cfg.tabla}
                WHERE ${filtroNombre}
                  AND UPPER(LTRIM(RTRIM(ISNULL(BuildSO, N'')))) = UPPER(@BuildSO)
                ORDER BY ${cfg.pk}
            `);
        }

        return request.query(`
            SELECT TOP 1 ${cfg.pk} AS Id, Activo
            FROM ${cfg.tabla}
            WHERE ${filtroNombre}
            ORDER BY
                CASE WHEN NULLIF(LTRIM(RTRIM(BuildSO)), N'') IS NULL THEN 0 ELSE 1 END,
                ${cfg.pk}
        `);
    };

    const existente = await buscar();

    if (existente.recordset.length > 0) {
        const fila = existente.recordset[0];
        if (!fila.Activo) {
            await pool.request()
                .input('Id', sql.Int, fila.Id)
                .query(`UPDATE ${cfg.tabla} SET Activo = 1 WHERE ${cfg.pk} = @Id`);
        }
        return fila.Id;
    }

    const insertar = pool.request().input('Nombre', tipoSql('NVarChar', longitud), texto);
    let columnas = 'Nombre, Activo';
    let valores  = '@Nombre, 1';

    if (usaBuild) {
        insertar.input('BuildSO', sql.NVarChar(campoBuild.longitud || 20), textoBuild);
        columnas = 'Nombre, BuildSO, Activo';
        valores  = '@Nombre, @BuildSO, 1';
    }

    const insertado = await insertar.query(`
        INSERT INTO ${cfg.tabla} (${columnas})
        OUTPUT INSERTED.${cfg.pk} AS Id
        VALUES (${valores})
    `);

    return insertado.recordset[0].Id;
}

async function esValorActivo(clave, nombre) {
    if (!nombre) return false;
    await asegurarCatalogosExtendidos();
    const cfg = getConfig(clave);
    const pool = await getPool();
    const result = await pool.request()
        .input('Nombre', sql.NVarChar(300), String(nombre).trim())
        .query(`SELECT TOP 1 1 AS Existe FROM ${cfg.tabla} WHERE UPPER(Nombre) = UPPER(@Nombre) AND Activo = 1`);
    return result.recordset.length > 0;
}

async function listarEspecificaciones() {
    await asegurarCatalogosExtendidos();
    const resultados = await Promise.all(CATALOGOS_ESPECIFICACIONES.map(async cfg => ({
        clave: cfg.clave,
        registros: await listar(cfg.clave)
    })));
    return Object.fromEntries(resultados.map(item => [item.clave, item.registros]));
}

/* =========================================================
   LECTURA 3FN — NOMBRES DESDE EL CATÁLOGO
   ---------------------------------------------------------
   Las columnas de texto originales (Modelo, MotivoSalida, ...) se
   conservan como respaldo hasta que la fase 2 de
   scripts/activo-fijo-3fn.sql las elimine. Estas utilidades arman los
   JOIN y las columnas del SELECT en un solo lugar para que cada módulo
   de consultas no repita la misma lógica.
   ========================================================= */
const cacheColumnas = new Map();

/* Qué columnas de texto siguen existiendo en la tabla. Se recuerda por
   tabla: el esquema no cambia mientras la app está abierta. */
async function columnasExistentes(tabla, columnas) {
    const lista = columnas.filter(Boolean);
    if (lista.length === 0) return new Set();

    const llave = `${tabla}|${lista.join(',')}`;
    if (cacheColumnas.has(llave)) return cacheColumnas.get(llave);

    const pool = await getPool();
    const r = await pool.request().query(`
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = N'dbo'
          AND TABLE_NAME   = N'${tabla}'
          AND COLUMN_NAME IN (${lista.map(c => `N'${c}'`).join(', ')})
    `);
    const set = new Set(r.recordset.map(f => f.COLUMN_NAME));
    cacheColumnas.set(llave, set);
    return set;
}

/* ¿Existe la tabla? Se recuerda igual que las columnas. */
const cacheTablas = new Map();

async function tablaExiste(tabla) {
    if (cacheTablas.has(tabla)) return cacheTablas.get(tabla);
    const pool = await getPool();
    const r = await pool.request().query(
        `SELECT OBJECT_ID(N'dbo.${tabla}', N'U') AS IdObjeto`);
    const existe = r.recordset[0]?.IdObjeto != null;
    cacheTablas.set(tabla, existe);
    return existe;
}

/* Accesorios del equipo leídos como UNA columna de texto, igual que antes
   (el renderer no cambia): se agregan los conjuntos de la tabla puente y,
   mientras la columna de respaldo siga existiendo, se usa como respaldo de
   las filas que aún no tienen filas puente. */
async function prepararAccesoriosEquipo(aliasOrigen = 'af', tablaOrigen = 'ActivoFijoEquipos') {
    const [conPuente, columnasTexto] = await Promise.all([
        tablaExiste(TABLA_ACCESORIOS_EQUIPO),
        columnasExistentes(tablaOrigen, ['Accesorios'])
    ]);
    const hayTexto = columnasTexto.has('Accesorios');

    const agregado = `(
        SELECT STRING_AGG(ca.Nombre, N', ') WITHIN GROUP (ORDER BY ca.Nombre)
        FROM dbo.${TABLA_ACCESORIOS_EQUIPO} ea
        INNER JOIN dbo.ActivoFijoAccesorios ca ON ca.IdAccesorio = ea.IdAccesorio
        WHERE ea.IdActivoFijoEQ = ${aliasOrigen}.IdActivoFijoEQ
    )`;

    let expresion;
    if (conPuente && hayTexto) expresion = `COALESCE(${agregado}, ${aliasOrigen}.Accesorios)`;
    else if (conPuente)        expresion = agregado;
    else if (hayTexto)         expresion = `${aliasOrigen}.Accesorios`;
    else                       expresion = 'CAST(NULL AS NVARCHAR(300))';

    return {
        joins: [],
        columnas: [`${expresion} AS AccesoriosCatalogo`],
        aplicar: fila => {
            if (!fila) return fila;
            fila.Accesorios = fila.AccesoriosCatalogo ?? fila.Accesorios ?? null;
            delete fila.AccesoriosCatalogo;
            return fila;
        }
    };
}

/* Separa lo que llega del formulario en la lista de accesorios que el
   equipo lleva de verdad. Acepta la multiselección (arreglo), un solo
   nombre o el texto histórico de respaldo, donde varias piezas venían
   separadas por coma, punto y coma, barra o salto de línea. Los repetidos
   se descartan sin distinguir mayúsculas. */
function listaAccesorios(valor) {
    const crudo = Array.isArray(valor) ? valor : String(valor ?? '').split(/[,;\n|]/);
    const vistos = new Set();
    const lista = [];
    for (const item of crudo) {
        const texto = String(item ?? '').trim();
        if (!texto) continue;
        const llave = texto.toUpperCase();
        if (vistos.has(llave)) continue;
        vistos.add(llave);
        lista.push(texto);
    }
    return lista;
}

/* Nombre con el que se guarda el respaldo de texto (NVARCHAR(300)). Se
   recorta para no provocar un error de truncamiento en el UPDATE/INSERT;
   la tabla puente conserva los nombres completos. */
function textoRespaldoAccesorios(valor) {
    const texto = listaAccesorios(valor).join(', ');
    return texto ? texto.slice(0, 300) : null;
}

/* Deja la tabla puente igual a lo capturado en el formulario: cada nombre
   se registra (o reactiva) en el catálogo de accesorios y se reconcilian
   las filas del equipo sin perder las que ya estaban. Antes se borraba
   todo y se insertaba UN solo accesorio resuelto a partir del texto
   completo —así "Cargador, Cable" acababa como un accesorio inventado y
   se perdían las demás filas de la relación—. Sin la migración aplicada
   no hace nada. */
async function sincronizarAccesoriosEquipo(idEquipo, accesorios) {
    if (!idEquipo) return;
    if (!(await tablaExiste(TABLA_ACCESORIOS_EQUIPO))) return;

    const lista = listaAccesorios(accesorios);

    /* Los Id ya resueltos (números) se aceptan tal cual; los nombres se
       traducen a su Id de catálogo. */
    const ids = [];
    for (const item of Array.isArray(accesorios) ? accesorios : []) {
        if (typeof item === 'number' && Number.isInteger(item) && item > 0) ids.push(item);
    }
    for (const nombre of lista) {
        if (/^\d+$/.test(nombre)) {
            const id = Number(nombre);
            if (Number.isInteger(id) && id > 0) ids.push(id);
            continue;
        }
        const IdAccesorio = await resolverId('accesorios', nombre);
        if (IdAccesorio) ids.push(IdAccesorio);
    }

    const unicos = [...new Set(ids)];
    const pool = await getPool();

    /* Sólo se borran las filas que ya no están en la selección: si la
       relación traía varios accesorios, los que siguen marcados se
       conservan. */
    const borrado = pool.request().input('Id', sql.Int, idEquipo);
    let filtro = '';
    if (unicos.length) {
        const parametros = unicos.map((id, i) => {
            borrado.input('A' + i, sql.Int, id);
            return '@A' + i;
        });
        filtro = ` AND IdAccesorio NOT IN (${parametros.join(', ')})`;
    }
    await borrado.query(
        `DELETE FROM dbo.${TABLA_ACCESORIOS_EQUIPO} WHERE IdActivoFijoEQ = @Id${filtro}`);

    for (const IdAccesorio of unicos) {
        await pool.request()
            .input('Id', sql.Int, idEquipo)
            .input('IdAccesorio', sql.Int, IdAccesorio)
            .query(`
                IF NOT EXISTS (
                    SELECT 1 FROM dbo.${TABLA_ACCESORIOS_EQUIPO}
                    WHERE IdActivoFijoEQ = @Id AND IdAccesorio = @IdAccesorio
                )
                    INSERT INTO dbo.${TABLA_ACCESORIOS_EQUIPO} (IdActivoFijoEQ, IdAccesorio)
                    VALUES (@Id, @IdAccesorio);
            `);
    }
}

/* campos: [{ campo, tabla, pk, fk, alias }]
     campo = columna de texto de origen (la que ya lee el renderer)
     fk    = columna FK en la tabla que se está consultando
   Devuelve { joins, columnas, aplicar }: las dos primeras se inyectan en
   el SQL y `aplicar` deja cada fila con las claves de siempre, así los
   renderers no cambian. */
async function prepararNombresCatalogo(tablaOrigen, aliasOrigen, campos) {
    const existentes = await columnasExistentes(tablaOrigen, campos.map(c => c.campo));

    const joins = campos.map(c =>
        `LEFT JOIN ${c.tabla} ${c.alias} ON ${c.alias}.${c.pk} = ${aliasOrigen}.${c.fk}`);

    const columnas = campos.map(c => {
        const nombre = `${c.alias}.Nombre`;
        return existentes.has(c.campo)
            ? `COALESCE(${nombre}, ${aliasOrigen}.${c.campo}) AS ${c.campo}Catalogo`
            : `${nombre} AS ${c.campo}Catalogo`;
    });

    const aplicar = fila => {
        if (!fila) return fila;
        for (const c of campos) {
            const clave = `${c.campo}Catalogo`;
            fila[c.campo] = fila[clave] ?? fila[c.campo] ?? null;
            delete fila[clave];
        }
        return fila;
    };

    return { joins, columnas, aplicar };
}

/* Une varias lecturas (p. ej. especificaciones del equipo + catálogos de
   la responsiva) en un solo juego de JOINs y columnas. */
function unirNombresCatalogo(...lecturas) {
    const validas = lecturas.filter(Boolean);
    return {
        joins:    validas.flatMap(l => l.joins),
        columnas: validas.flatMap(l => l.columnas),
        aplicar:  fila => validas.reduce((f, l) => l.aplicar(f), fila)
    };
}

/* Descriptor de un campo que pasó de texto a FK, tomando la tabla y la PK
   de la configuración del catálogo. */
function campoCatalogo(campo, clave, fk) {
    const cfg = getConfig(clave);
    return { campo, tabla: cfg.tabla, pk: cfg.pk, fk, alias: 'cat' + fk.replace(/^Id/, '') };
}

/* Especificaciones del activo que ya son FK. Accesorios queda fuera:
   guarda varios valores en una celda y sigue siendo texto libre. */
function camposEspecificaciones3FN() {
    return CATALOGOS_ESPECIFICACIONES
        .filter(c => c.clave !== 'accesorios')
        .map(c => campoCatalogo(c.origen, c.clave, c.pk));
}

/* Catálogos de la responsiva (motivo, proyecto, descripción, área, puesto
   de entrega y usuario que recibe). */
function camposResponsiva3FN() {
    const campos = CATALOGOS_RESPONSIVAS.map(c => ({
        campo: c.origen,
        tabla: c.tabla,
        pk:    c.pk,
        fk:    c.pk,
        alias: 'cat' + c.pk.replace(/^Id/, '')
    }));

    campos.push({
        campo: 'NombreRecibe',
        tabla: 'ActivoFijoUsuariosAsignados',
        pk:    'IdUsuarioAsignado',
        fk:    'IdUsuarioRecibe',
        alias: 'catUsuarioRecibe'
    });

    /* El puesto de quien recibe también se normalizó (FK IdPuesto). */
    campos.push({
        campo: 'PuestoRecibe',
        tabla: 'ActivoFijoPuestos',
        pk:    'IdPuesto',
        fk:    'IdPuesto',
        alias: 'catPuestoRecibe'
    });

    return campos;
}

/* =========================================================
   TIPOS DE ACTIVO "CELULAR" (excluidos del inventario general)
   ---------------------------------------------------------
   Los teléfonos celulares viven en su propio módulo (tablas
   Celulares*), así que el inventario general ya no los da de alta.
   Un tipo se considera de celular cuando pide IMEI o teléfono, o
   cuando su nombre lo delata (los catálogos viejos no siempre
   tienen las banderas capturadas).

   Espera un alias de ActivoFijoTipos (por omisión "t").
   Se comparte entre activos.js y responsivas.js para que ambos
   módulos apliquen exactamente la misma regla.
   ========================================================= */
function tiposCelularSql(alias = 't') {
    return `(
        ISNULL(${alias}.RequiereIMEI, 0) = 1
        OR ISNULL(${alias}.RequiereTelefono, 0) = 1
        OR ${alias}.Nombre LIKE '%celular%'
        OR ${alias}.Nombre LIKE '%smartphone%'
        OR ${alias}.Nombre LIKE '%telefono%'
        OR ${alias}.Nombre LIKE '%teléfono%'
    )`;
}

module.exports = {
    listar, crear, actualizar, eliminar, restaurar, eliminarDefinitivo, CATALOGOS,
    asegurarCatalogosExtendidos, esValorActivo, listarEspecificaciones,
    resolverId,
    prepararNombresCatalogo, unirNombresCatalogo, columnasExistentes,
    camposEspecificaciones3FN, camposResponsiva3FN,
    tablaExiste, prepararAccesoriosEquipo, sincronizarAccesoriosEquipo,
    listaAccesorios, textoRespaldoAccesorios,
    TABLA_ACCESORIOS_EQUIPO,
    tiposCelularSql,
    /* Modelo unificado persona ↔ cartera ↔ rol: es la ÚNICA
       implementación de escritura de esas tres tablas. */
    TABLA_USUARIOS_ASIGNADOS, TABLA_USUARIOS_CARTERAS, ROLES_CARTERA,
    usuariosCarterasDisponible, idPuestoPorRol, idPersonaPorNombre,
    listarUsuariosAsignados, asignarPersonaCartera, retirarRolCartera,
    retirarRolPersona, asignarResponsablesCartera, responsablesPorCartera,
    renombrarPersona, crearUsuarioAsignado, actualizarUsuarioAsignado,
    desactivarUsuarioAsignado
};