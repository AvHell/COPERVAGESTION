/* =========================================================
   CELULARES — ALTA POR USB (ADB / FASTBOOT)
   ---------------------------------------------------------
   Script ADITIVO e IDEMPOTENTE.

   Lo que agrega al esquema (todo aditivo, nada existente se modifica):
     · dbo.CelularesEquiposAdb        → bitácora + ficha técnica del equipo
     · dbo.vw_CelularesEquiposAdbFicha → vista de la última lectura por teléfono

   ¿Por qué hace falta?
     CelularesEquipos (scripts/celulares-modulo.sql) no tiene columna para
     el número de serie ni para las propiedades crudas que reporta el
     teléfono. En vez de modificar una tabla en uso por el módulo de
     Celulares, se guarda esa evidencia aparte, ligada por IdCelular.

   Lo que NO hace:
     · No toca ninguna columna, índice, vista ni trigger existente.
     · No agrega IMEI ni ninguna columna derivada del IMEI (restricción
       del proyecto: el IMEI no se lee).
     · No crea llaves foráneas: igual que scripts/activo-fijo-detalle.sql,
       se evita el FK hacia una tabla que administra otro módulo, para no
       romper sus altas/bajas. La relación se mantiene por IdCelular.

   Ejecución:
     npx electron scripts/_run-sql.js scripts/celulares-adb.sql
   ========================================================= */

SET NOCOUNT ON;
GO

/* ---------- 1. Tabla de bitácora de la detección ---------- */
IF OBJECT_ID(N'dbo.CelularesEquiposAdb', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesEquiposAdb
    (
        /* Llave propia: un mismo equipo puede reingresar y quedar con más
           de una detección registrada. */
        IdEquipoAdb       INT            IDENTITY(1,1) NOT NULL,

        /* Equipo de CelularesEquipos al que pertenece esta lectura. */
        IdCelular         INT            NOT NULL,

        /* Lo leído del teléfono. */
        NumeroSerie       NVARCHAR(120)  NULL,   -- ro.serialno / serialno (fastboot)
        MarcaDetectada    NVARCHAR(150)  NULL,   -- ro.product.manufacturer | ro.product.brand
        ModeloDetectado   NVARCHAR(150)  NULL,   -- ro.product.model
        VersionAndroid    NVARCHAR(50)   NULL,   -- ro.build.version.release
        NombreDispositivo NVARCHAR(150)  NULL,   -- ro.product.name | ro.product.device
        SerieAdb          NVARCHAR(120)  NULL,   -- serial con el que lo vio el host

        /* 'adb' = teléfono encendido; 'fastboot' = bootloader/fastbootd.
           En fastboot el teléfono no publica ro.product.*, por eso esos
           campos pueden quedar NULL y se capturan a mano en la interfaz. */
        ModoLectura       NVARCHAR(20)   NULL,

        /* Auditoría de la captura. */
        IdUsuarioAlta     INT            NULL,
        FechaAlta         DATETIME       NOT NULL CONSTRAINT DF_CelularesEquiposAdb_FechaAlta DEFAULT (GETDATE()),

        CONSTRAINT PK_CelularesEquiposAdb PRIMARY KEY CLUSTERED (IdEquipoAdb)
    );

    PRINT 'Creada dbo.CelularesEquiposAdb';
END
ELSE
BEGIN
    PRINT 'dbo.CelularesEquiposAdb ya existe: no se modifica';
END
GO

/* ---------- 2. Columna ModoLectura si la tabla venía de una versión previa ---------- */
IF COL_LENGTH(N'dbo.CelularesEquiposAdb', N'ModoLectura') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesEquiposAdb ADD ModoLectura NVARCHAR(20) NULL;
    PRINT 'Agregada columna ModoLectura';
END
GO

/* =========================================================
   2.b FICHA TÉCNICA DEL EQUIPO (columnas nuevas)
   ---------------------------------------------------------
   Un Android reporta mucho más que marca/modelo/SO: capacidad, procesador,
   compilación, cuentas ligadas, aplicaciones, pantalla y batería. Esas
   columnas se agregan AQUÍ, en la tabla aditiva, y no en CelularesEquipos,
   para no alterar la tabla que administra el módulo de Celulares.

   Se recorren en un ciclo con SQL dinámico:
     · Una sola lista que crece con el tiempo.
     · Idempotente: COL_LENGTH evita el error "column already exists".
     · Si una columna no existe se agrega; si ya existe no se toca.
   Ninguna columna deriva del IMEI.
   ========================================================= */
IF OBJECT_ID(N'dbo.CelularesEquiposAdb', N'U') IS NOT NULL
BEGIN
    DECLARE @nuevas TABLE (Orden INT IDENTITY(1,1), Nombre sysname, Definicion NVARCHAR(200));

    INSERT INTO @nuevas (Nombre, Definicion) VALUES
        /* Tarjeta SIM (identifica la LÍNEA y la tarjeta, nunca el equipo).
           EstadoSim se guarda ya traducido ("Cargada (lista)"), no "LOADED". */
        ('EstadoSim',            N'NVARCHAR(40) NULL'),
        ('OperadorSim',          N'NVARCHAR(120) NULL'),
        ('OperadorCodigoSim',    N'NVARCHAR(10) NULL'),
        ('PaisSim',              N'NVARCHAR(60) NULL'),
        ('IccidSim',             N'NVARCHAR(40) NULL'),
        ('CompaniaSim',          N'NVARCHAR(80) NULL'),
        /* Capacidad y rendimiento */
        ('RamTotalMb',           N'INT NULL'),
        ('RamDisponibleMb',      N'INT NULL'),
        ('AlmacenamientoTotalMb',N'INT NULL'),
        ('AlmacenamientoLibreMb',N'INT NULL'),
        ('CpuModelo',            N'NVARCHAR(200) NULL'),
        ('CpuNucleos',           N'INT NULL'),
        ('PantallaResolucion',   N'NVARCHAR(40) NULL'),
        ('PantallaDensidad',     N'INT NULL'),
        /* Batería */
        ('BateriaNivel',         N'INT NULL'),
        ('BateriaSalud',         N'NVARCHAR(40) NULL'),
        ('BateriaEstado',        N'NVARCHAR(40) NULL'),
        ('BateriaTemperatura',   N'DECIMAL(5,1) NULL'),
        ('BateriaVoltaje',       N'INT NULL'),
        /* Aplicaciones y cuentas ligadas */
        ('AppsUsuario',          N'INT NULL'),
        ('AppsTotales',          N'INT NULL'),
        ('CuentasTotal',         N'INT NULL'),
        ('CuentasGoogle',        N'INT NULL'),
        ('CuentasTipos',         N'NVARCHAR(400) NULL'),
        /* Correo de la cuenta de Google ligada al equipo en la última
           lectura (los conteos de arriba son históricos). */
        ('CuentaGoogle',         N'NVARCHAR(200) NULL'),
        ('AndroidId',            N'NVARCHAR(64) NULL'),
        /* Compilación y sistema */
        ('VersionSdk',           N'INT NULL'),
        ('BuildId',              N'NVARCHAR(120) NULL'),
        ('BuildDisplay',         N'NVARCHAR(200) NULL'),
        ('BuildFingerprint',     N'NVARCHAR(400) NULL'),
        ('BuildFecha',           N'NVARCHAR(60) NULL'),
        ('BuildTipo',            N'NVARCHAR(40) NULL'),
        ('BuildTags',            N'NVARCHAR(100) NULL'),
        ('ParcheSeguridad',      N'NVARCHAR(30) NULL'),
        ('Arquitectura',         N'NVARCHAR(60) NULL'),
        ('Plataforma',           N'NVARCHAR(120) NULL'),
        ('Hardware',             N'NVARCHAR(120) NULL'),
        ('Producto',             N'NVARCHAR(120) NULL'),
        ('Cifrado',              N'NVARCHAR(30) NULL'),
        ('Root',                 N'BIT NULL'),
        /* Todas las propiedades crudas de `getprop`, en JSON. Se filtran
           las llaves de IMEI/MEID antes de escribir (ver capa de datos). */
        ('PropiedadesJson',      N'NVARCHAR(MAX) NULL');

    DECLARE @nombre sysname, @definicion NVARCHAR(200), @sql NVARCHAR(400), @agregadas INT = 0;

    WHILE EXISTS (SELECT 1 FROM @nuevas)
    BEGIN
        SELECT TOP (1) @nombre = Nombre, @definicion = Definicion
        FROM @nuevas ORDER BY Orden;

        IF COL_LENGTH(N'dbo.CelularesEquiposAdb', @nombre) IS NULL
        BEGIN
            SET @sql = N'ALTER TABLE dbo.CelularesEquiposAdb ADD '
                     + QUOTENAME(@nombre) + N' ' + @definicion + N';';
            EXEC sp_executesql @sql;
            SET @agregadas = @agregadas + 1;
        END

        DELETE FROM @nuevas WHERE Orden = (SELECT MIN(Orden) FROM @nuevas);
    END

    PRINT CONCAT('Columnas de ficha técnica agregadas: ', @agregadas);
END
GO

/* ---------- 3. Índices de consulta ---------- */
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_CelularesEquiposAdb_IdCelular'
      AND object_id = OBJECT_ID(N'dbo.CelularesEquiposAdb')
)
BEGIN
    CREATE INDEX IX_CelularesEquiposAdb_IdCelular
        ON dbo.CelularesEquiposAdb (IdCelular);
    PRINT 'Índice IX_CelularesEquiposAdb_IdCelular creado';
END
GO

/* El número de serie es la llave natural para no capturar dos veces el
   mismo teléfono (no hay IMEI). */
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_CelularesEquiposAdb_NumeroSerie'
      AND object_id = OBJECT_ID(N'dbo.CelularesEquiposAdb')
)
BEGIN
    CREATE INDEX IX_CelularesEquiposAdb_NumeroSerie
        ON dbo.CelularesEquiposAdb (NumeroSerie);
    PRINT 'Índice IX_CelularesEquiposAdb_NumeroSerie creado';
END
GO

/* =========================================================
   3.3 NORMALIZAR LECTURAS HISTÓRICAS
   ---------------------------------------------------------
   Las lecturas viejas se guardaron con los números crudos del equipo
   (RamTotalMb = 11190, AlmacenamientoTotalMb = 475594) y con el modelo del
   procesador tomado de `processor : 0` de /proc/cpuinfo (CpuModelo = "0").
   Eso llenaba la ficha y cualquier catálogo de valores irrepetibles
   ("10.9 GB", "464.4 GB", "0").

   Aquí se dejan en el mismo formato que produce hoy la aplicación:
     · totales → capacidad comercial (12 GB = 12288 MB, 512 GB = 524288 MB)
     · CpuModelo → nombre del SoC reconstruido desde PropiedadesJson

   Es IDEMPOTENTE: al volver a correrlo los valores ya normalizados no
   cambian, así que se puede aplicar las veces que haga falta. No toca
   RamDisponibleMb ni AlmacenamientoLibreMb (esos sí cambian a diario).
   ========================================================= */
IF OBJECT_ID(N'dbo.CelularesEquiposAdb', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.CelularesEquiposAdb', N'RamTotalMb') IS NOT NULL
BEGIN
    /* Las escaleras comerciales son las mismas de celulares-adb.js
       (CAPACIDADES_RAM_GB / CAPACIDADES_ALMACENAMIENTO_GB). Si allá cambian,
       hay que cambiarlas aquí también. */
    DECLARE @pasos TABLE (Familia VARCHAR(15), Gb DECIMAL(10,2));

    INSERT INTO @pasos (Familia, Gb) VALUES
        ('ram', 0.5), ('ram', 1), ('ram', 2), ('ram', 3), ('ram', 4),
        ('ram', 6), ('ram', 8), ('ram', 12), ('ram', 16), ('ram', 18),
        ('ram', 24), ('ram', 32), ('ram', 48), ('ram', 64), ('ram', 96),
        ('ram', 128),
        ('almacenamiento', 4), ('almacenamiento', 8), ('almacenamiento', 16),
        ('almacenamiento', 32), ('almacenamiento', 64), ('almacenamiento', 128),
        ('almacenamiento', 256), ('almacenamiento', 512),
        ('almacenamiento', 1024), ('almacenamiento', 2048),
        ('almacenamiento', 4096), ('almacenamiento', 8192);

    DECLARE @ram INT = 0, @almacenamiento INT = 0;

    /* Holgura del 3 %: el redondeo de `df` puede dejar la lectura un pelo
       por arriba del escalón (12.1 GB en un equipo de 12 GB). */
    UPDATE a
    SET RamTotalMb = x.Mb
    FROM dbo.CelularesEquiposAdb a
    CROSS APPLY (
        SELECT TOP (1) CAST(p.Gb * 1024 AS INT) AS Mb
        FROM @pasos p
        WHERE p.Familia = 'ram'
          AND CAST(a.RamTotalMb AS DECIMAL(18,2)) / 1024.0 <= p.Gb * 1.03
        ORDER BY p.Gb
    ) x
    WHERE a.RamTotalMb IS NOT NULL
      AND a.RamTotalMb > 0
      AND a.RamTotalMb <> x.Mb;

    SET @ram = @@ROWCOUNT;

    UPDATE a
    SET AlmacenamientoTotalMb = x.Mb
    FROM dbo.CelularesEquiposAdb a
    CROSS APPLY (
        SELECT TOP (1) CAST(p.Gb * 1024 AS INT) AS Mb
        FROM @pasos p
        WHERE p.Familia = 'almacenamiento'
          AND CAST(a.AlmacenamientoTotalMb AS DECIMAL(18,2)) / 1024.0 <= p.Gb * 1.03
        ORDER BY p.Gb
    ) x
    WHERE a.AlmacenamientoTotalMb IS NOT NULL
      AND a.AlmacenamientoTotalMb > 0
      AND a.AlmacenamientoTotalMb <> x.Mb;

    SET @almacenamiento = @@ROWCOUNT;

    PRINT CONCAT('Lecturas históricas estandarizadas → RAM: ', @ram,
                 ' · almacenamiento: ', @almacenamiento);
END
GO

/* El procesador se reconstruye desde las propiedades crudas
   (PropiedadesJson) con las mismas reglas que resolverProcesador():
   se traduce el fabricante y, cuando la plataforma es un Qualcomm
   verificado, se agrega el nombre comercial. Si no hay datos suficientes
   el campo se queda en NULL: mejor vacío que "0". */
IF OBJECT_ID(N'dbo.CelularesEquiposAdb', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.CelularesEquiposAdb', N'CpuModelo') IS NOT NULL
BEGIN
    DECLARE @basura INT = 0;

    UPDATE dbo.CelularesEquiposAdb
    SET CpuModelo = NULL
    WHERE CpuModelo IS NOT NULL
      AND CpuModelo NOT LIKE '%[A-Za-z]%';

    SET @basura = @@ROWCOUNT;

    WITH cpu AS (
        SELECT
            a.IdEquipoAdb,
            JSON_VALUE(a.PropiedadesJson, '$."ro.soc.manufacturer"') AS fabricante,
            JSON_VALUE(a.PropiedadesJson, '$."ro.soc.model"')        AS modelo,
            JSON_VALUE(a.PropiedadesJson, '$."ro.board.platform"')   AS plataforma
        FROM dbo.CelularesEquiposAdb a
        WHERE a.CpuModelo IS NULL
          AND a.PropiedadesJson IS NOT NULL
    )
    UPDATE a
    SET CpuModelo = LEFT(x.Modelo, 200)
    FROM dbo.CelularesEquiposAdb a
    INNER JOIN cpu c ON c.IdEquipoAdb = a.IdEquipoAdb
    CROSS APPLY (
        SELECT LTRIM(RTRIM(
            CASE LOWER(c.fabricante)
                WHEN 'qti'      THEN 'Qualcomm'
                WHEN 'qcom'     THEN 'Qualcomm'
                WHEN 'qualcomm' THEN 'Qualcomm'
                WHEN 'mtk'      THEN 'MediaTek'
                WHEN 'mediatek' THEN 'MediaTek'
                ELSE c.fabricante
            END
            + CASE LOWER(c.plataforma)
                WHEN 'kalama'    THEN ' Snapdragon 8 Gen 2'
                WHEN 'pineapple' THEN ' Snapdragon 8 Gen 3'
                WHEN 'taro'      THEN ' Snapdragon 8 Gen 1'
                WHEN 'lahaina'   THEN ' Snapdragon 888'
                WHEN 'kona'      THEN ' Snapdragon 865'
                WHEN 'holi'      THEN ' Snapdragon 680'
                WHEN 'bengal'    THEN ' Snapdragon 662'
                ELSE ''
              END
            + CASE
                WHEN c.modelo IS NULL OR c.modelo = '' OR c.modelo = c.plataforma THEN ''
                ELSE ' (' + c.modelo + ')'
              END
        )) AS Modelo
    ) x
    WHERE c.fabricante IS NOT NULL
      AND x.Modelo IS NOT NULL
      AND x.Modelo <> '';

    PRINT CONCAT('Procesadores normalizados: se descartaron ', @basura,
                 ' valor(es) sin modelo y se reconstruyeron los que tenían propiedades del SoC');
END
GO

/* =========================================================
   4. VERIFICACIÓN
   ---------------------------------------------------------
   Las mismas consultas que usa el módulo, para comprobar que el esquema
   existente ya soporta el alta.
   ========================================================= */

/* 4.1 Columnas de la bitácora (debe incluir ModoLectura). */
SELECT
    c.ordinal_position AS Orden,
    c.column_name      AS Columna,
    c.data_type        AS Tipo,
    c.is_nullable      AS Nullable
FROM INFORMATION_SCHEMA.COLUMNS c
WHERE c.table_schema = 'dbo'
  AND c.table_name   = 'CelularesEquiposAdb'
ORDER BY c.ordinal_position;

/* 4.2 Catálogos que llenan los combos del formulario. */
SELECT 'Marcas'             AS Catalogo, COUNT(*) AS Total FROM dbo.CelularesMarcas             WHERE Activo = 1
UNION ALL
SELECT 'Companias',                       COUNT(*) FROM dbo.CelularesCompanias           WHERE Activo = 1
UNION ALL
SELECT 'Modelos',                         COUNT(*) FROM dbo.CelularesModelos             WHERE Activo = 1
UNION ALL
SELECT 'SistemasOperativos',              COUNT(*) FROM dbo.CelularesSistemasOperativos  WHERE Activo = 1
UNION ALL
SELECT 'Coordinadores',                   COUNT(*) FROM dbo.CelularesCoordinadores       WHERE Activo = 1
UNION ALL
SELECT 'Gerentes',                        COUNT(*) FROM dbo.CelularesGerentes            WHERE Activo = 1
UNION ALL
SELECT 'Carteras',                        COUNT(*) FROM dbo.ActivoFijoCarteras           WHERE Activo = 1
UNION ALL
SELECT 'UsuariosAsignados',               COUNT(*) FROM dbo.ActivoFijoUsuariosAsignados  WHERE Activo = 1
UNION ALL
SELECT 'Puestos',                         COUNT(*) FROM dbo.ActivoFijoPuestos            WHERE Activo = 1
UNION ALL
SELECT 'Usuarios',                        COUNT(*) FROM dbo.Usuarios                     WHERE Activo = 1;

/* 4.3 ¿Se puede filtrar el combo de modelos por marca?
       CelularesModelos NO siempre tiene IdMarcaCelular (verificado: en esta
       base la tabla sólo tiene IdModeloCelular, Nombre, Activo, FechaAlta).
       Si la columna no existe, el módulo muestra el catálogo completo de
       modelos y no rompe; aquí sólo se informa por qué. */
IF COL_LENGTH(N'dbo.CelularesModelos', N'IdMarcaCelular') IS NOT NULL
BEGIN
    SELECT 'Con filtro por marca' AS FiltroModelos;

    /* Dinámico a propósito: si la columna no existiera, una referencia
       directa aquí rompería la compilación del lote completo. */
    EXEC (N'SELECT COUNT(*) AS ModelosSinMarca
            FROM dbo.CelularesModelos
            WHERE Activo = 1
              AND (IdMarcaCelular IS NULL OR IdMarcaCelular = 0);');
END
ELSE
BEGIN
    /* Sin IdMarcaCelular: el combo de modelos se llena completo. */
    SELECT 'Sin IdMarcaCelular: el combo de modelos se muestra completo' AS FiltroModelos;
END

/* 4.4 Versiones de Android disponibles, para confirmar que el mapeo por
       número de versión (ro.build.version.release) tiene contra qué
       comparar. */
SELECT IdSistemaOperativoCelular AS Id, Nombre
FROM dbo.CelularesSistemasOperativos
WHERE Activo = 1
ORDER BY Nombre;
GO

/* 4.5 Últimas detecciones registradas (queda vacío hasta el primer alta).
       Incluye la ficha técnica para comprobar de un vistazo qué reportó el
       teléfono en la última lectura. */
IF OBJECT_ID(N'dbo.CelularesEquiposAdb', N'U') IS NOT NULL
    SELECT TOP (20)
           a.IdEquipoAdb,
           a.IdCelular,
           e.NombreTelefono,
           a.NumeroSerie,
           a.MarcaDetectada,
           a.ModeloDetectado,
           a.VersionAndroid,
           a.VersionSdk,
           a.RamTotalMb,
           a.AlmacenamientoTotalMb,
           a.CpuModelo,
           a.CpuNucleos,
           a.AppsTotales,
           a.CuentasTotal,
           a.CuentasGoogle,
           a.ModoLectura,
           a.EstadoSim,
           a.OperadorSim,
           a.PaisSim,
           CONVERT(varchar(19), a.FechaAlta, 120) AS FechaAlta
    FROM dbo.CelularesEquiposAdb a
    LEFT JOIN dbo.CelularesEquipos e ON e.IdCelular = a.IdCelular
    ORDER BY a.IdEquipoAdb DESC;
GO

/* 4.6 ¿Están todas las columnas de la ficha técnica? */
IF OBJECT_ID(N'dbo.CelularesEquiposAdb', N'U') IS NOT NULL
    SELECT COUNT(*) AS ColumnasFichaTecnica
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'dbo'
      AND TABLE_NAME   = 'CelularesEquiposAdb'
      AND COLUMN_NAME IN (
            'RamTotalMb','RamDisponibleMb','AlmacenamientoTotalMb','AlmacenamientoLibreMb',
            'CpuModelo','CpuNucleos','PantallaResolucion','PantallaDensidad',
            'BateriaNivel','BateriaSalud','BateriaEstado','BateriaTemperatura','BateriaVoltaje',
            'AppsUsuario','AppsTotales','CuentasTotal','CuentasGoogle','CuentasTipos','CuentaGoogle','AndroidId',
            'VersionSdk','BuildId','BuildDisplay','BuildFingerprint','BuildFecha','BuildTipo',
            'BuildTags','ParcheSeguridad','Arquitectura','Plataforma','Hardware','Producto',
            'Cifrado','Root','PropiedadesJson');
GO

/* 4.7 ¿Están las columnas de la SIM? (deben ser 6) */
IF OBJECT_ID(N'dbo.CelularesEquiposAdb', N'U') IS NOT NULL
    SELECT COUNT(*) AS ColumnasSim
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'dbo'
      AND TABLE_NAME   = 'CelularesEquiposAdb'
      AND COLUMN_NAME IN (
            'EstadoSim','OperadorSim','OperadorCodigoSim','PaisSim','IccidSim','CompaniaSim');
GO

/* =========================================================
   5. VISTA DE CONSULTA DE LA FICHA TÉCNICA
   ---------------------------------------------------------
   Una fila por teléfono con su lectura MÁS RECIENTE, para consultar la
   ficha completa sin escribir JOINs. Es sólo lectura: no toca datos.
   ========================================================= */
CREATE OR ALTER VIEW dbo.vw_CelularesEquiposAdbFicha
AS
SELECT
    e.IdCelular,
    e.NombreTelefono,
    a.IdEquipoAdb,
    a.NumeroSerie,
    a.MarcaDetectada,
    a.ModeloDetectado,
    a.VersionAndroid,
    a.VersionSdk,
    a.NombreDispositivo,
    a.Producto,
    a.ModoLectura,
    /* Línea / SIM de la última lectura */
    a.EstadoSim,
    a.OperadorSim,
    a.OperadorCodigoSim,
    a.PaisSim,
    a.IccidSim,
    a.CompaniaSim,
    a.RamTotalMb,
    a.RamDisponibleMb,
    a.AlmacenamientoTotalMb,
    a.AlmacenamientoLibreMb,
    a.CpuModelo,
    a.CpuNucleos,
    a.PantallaResolucion,
    a.PantallaDensidad,
    a.BateriaNivel,
    a.BateriaSalud,
    a.BateriaEstado,
    a.BateriaTemperatura,
    a.AppsUsuario,
    a.AppsTotales,
    a.CuentasTotal,
    a.CuentasGoogle,
    a.CuentasTipos,
    a.CuentaGoogle,
    a.AndroidId,
    a.BuildId,
    a.BuildDisplay,
    a.BuildFingerprint,
    a.BuildFecha,
    a.BuildTipo,
    a.BuildTags,
    a.ParcheSeguridad,
    a.Arquitectura,
    a.Plataforma,
    a.Hardware,
    a.Cifrado,
    a.Root,
    CONVERT(varchar(19), a.FechaAlta, 120) AS FechaLectura
FROM dbo.CelularesEquiposAdb a
INNER JOIN dbo.CelularesEquipos e ON e.IdCelular = a.IdCelular
WHERE a.IdEquipoAdb = (
    SELECT MAX(u.IdEquipoAdb)
    FROM dbo.CelularesEquiposAdb u
    WHERE u.IdCelular = a.IdCelular
);
GO

SELECT 'Vista vw_CelularesEquiposAdbFicha lista' AS Resultado;
GO
