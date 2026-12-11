/* =========================================================
   CELULARES — ALIAS DE MARCA (el "único lugar" de los sínónimos)
   ---------------------------------------------------------
   Script ADITIVO e IDEMPOTENTE.

   ¿Qué problema resuelve?
     El nombre de marca que publica un teléfono NO es el nombre con el
     que se captura en el catálogo:

        ro.product.brand        = "POCO"                      → catalog "Poco"/"Xiaomi"
        ro.product.manufacturer = "Xiaomi Communications Co., Ltd."
        ro.product.brand        = "moto"                      → catalog "Motorola"
        ro.product.brand        = "Mi"                        → catalog "Xiaomi"

   En vez de mantener esa traducción en el código (que crece con cada
   marca que aparece), vive aquí, en la base:

     dbo.CelularesMarcaAlias (Alias → IdMarcaCelular)

   La aplicación la lee al cargar los catálogos y AGREGA filas sola cada
   vez que un equipo nuevo se resuelve (Origen = 'equipo'). Así:

     · una marca nueva que se captura a mano en el catálogo se reconoce
       en la siguiente lectura, sin tocar código;
     · si un equipo reporta un texto raro, se aprende una vez y ya no se
       vuelve a preguntar;
     · para corregir un mapeo a mano basta un UPDATE/INSERT en esta tabla.

   Lo que NO hace:
     · No modifica CelularesMarcas ni ninguna tabla existente.
     · No inventa marcas: la semilla sólo inserta alias cuando la marca
       destino YA existe en dbo.CelularesMarcas.

   Ejecución:
     npx electron scripts/_run-sql.js scripts/celulares-marca-alias.sql
   ========================================================= */

SET NOCOUNT ON;
GO

/* ---------- 1. Tabla de alias ---------- */
IF OBJECT_ID(N'dbo.CelularesMarcas', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.CelularesMarcaAlias', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesMarcaAlias
    (
        IdAliasMarca   INT           IDENTITY(1,1) NOT NULL,

        /* Texto tal como lo reporta el teléfono ("moto", "Mi",
           "Xiaomi Communications Co., Ltd."). La aplicación lo compara
           normalizado (minúsculas, sin acentos, sin signos), así que se
           puede capturar como venga. */
        Alias          NVARCHAR(150) NOT NULL,

        /* Marca del catálogo a la que se traduce el alias. */
        IdMarcaCelular INT           NOT NULL,

        /* 'semilla' = viene de este script; 'equipo' = aprendido de un
           teléfono real; 'manual' = lo capturó una persona. */
        Origen         NVARCHAR(20)  NOT NULL
            CONSTRAINT DF_CelularesMarcaAlias_Origen DEFAULT (N'equipo'),

        FechaAlta      DATETIME      NOT NULL
            CONSTRAINT DF_CelularesMarcaAlias_FechaAlta DEFAULT (GETDATE()),

        CONSTRAINT PK_CelularesMarcaAlias PRIMARY KEY CLUSTERED (IdAliasMarca),

        /* Si se borra la marca, sus alias se van con ella. */
        CONSTRAINT FK_CelularesMarcaAlias_Marca FOREIGN KEY (IdMarcaCelular)
            REFERENCES dbo.CelularesMarcas (IdMarcaCelular)
            ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX UX_CelularesMarcaAlias_Alias
        ON dbo.CelularesMarcaAlias (Alias);

    CREATE INDEX IX_CelularesMarcaAlias_Marca
        ON dbo.CelularesMarcaAlias (IdMarcaCelular);
END
GO

/* ---------- 2. Semilla ----------
   Sólo se insertan los alias cuya marca destino ya existe en el
   catálogo (JOIN), así que ejecutarlo en cualquier base nunca crea
   marcas nuevas ni falla. */
IF OBJECT_ID(N'dbo.CelularesMarcas', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.CelularesMarcaAlias', N'U') IS NOT NULL
BEGIN
    ;WITH semilla (Alias, Marca) AS (
        SELECT v.Alias, v.Marca
        FROM (VALUES
            /* --- Motorola --- */
            (N'moto',                        N'Motorola'),
            (N'motorola mobility',           N'Motorola'),
            (N'motorola mobility llc',       N'Motorola'),
            (N'lenovo motorola',             N'Motorola'),
            (N'motorola solutions',          N'Motorola'),

            /* --- Samsung --- */
            (N'samsung electronics',         N'Samsung'),
            (N'samsung electronics co ltd',  N'Samsung'),
            (N'samsung electro mechanics',   N'Samsung'),

            /* --- Xiaomi y submarcas ---
               Se apunta a la marca comercial; si el catálogo no la tiene,
               la aplicación cae a la marca madre (Poco/Redmi → Xiaomi)
               sin dar de alta una marca nueva. */
            (N'mi',                          N'Xiaomi'),
            (N'miui',                        N'Xiaomi'),
            (N'xiaomi communications',       N'Xiaomi'),
            (N'xiaomi communications co ltd',N'Xiaomi'),
            (N'xiaomi inc',                  N'Xiaomi'),
            (N'poco',                        N'Poco'),
            (N'pocophone',                   N'Poco'),
            (N'redmi',                       N'Redmi'),
            (N'black shark',                 N'Black Shark'),
            (N'blackshark',                  N'Black Shark'),

            /* --- Huawei / Honor / Nokia --- */
            (N'huawei device',               N'Huawei'),
            (N'huawei device co ltd',        N'Huawei'),
            (N'huawei technologies',         N'Huawei'),
            (N'honor device',                N'Honor'),
            (N'hmd global',                  N'Nokia'),
            (N'hmd global oy',               N'Nokia'),
            (N'microsoft mobile',            N'Nokia'),

            /* --- BBK --- */
            (N'one plus',                    N'OnePlus'),
            (N'vivo mobile',                 N'Vivo'),
            (N'i qoo',                       N'iQOO'),

            /* --- ZTE --- */
            (N'zte corporation',             N'ZTE'),
            (N'zte mobile',                  N'ZTE'),

            /* --- TCL / Alcatel --- */
            (N'tcl communication',           N'TCL'),
            (N'tcl mobile',                  N'TCL'),
            (N'alcatel one touch',           N'Alcatel'),
            (N'alcatel mobile',              N'Alcatel'),

            /* --- LG --- */
            (N'lge',                         N'LG'),
            (N'lg electronics',              N'LG'),

            /* --- Marcas del catálogo mexicano (vienen del alta manual) --- */
            (N'lanix iium',                  N'Lanix'),
            (N'lanix movil',                 N'Lanix'),
            (N'zuum movil',                  N'Zuum'),
            (N'mitsui electronics',          N'Mitsui'),
            (N'mitsui movil',                N'Mitsui'),
            (N'along mobile',                N'Along'),

            /* --- Otras que suelen cambiar de nombre --- */
            (N'sony mobile',                 N'Sony'),
            (N'sony ericsson',               N'Sony Ericsson'),
            (N'blu products',                N'BLU'),
            (N'bq aquaris',                  N'BQ'),
            (N'le eco',                      N'LeEco'),
            (N'nothing phone',               N'Nothing'),
            (N'tecno mobile',                N'Tecno'),
            (N'asustek',                     N'Asus'),
            (N'blackberry',                  N'BlackBerry'),
            (N'rim',                         N'BlackBerry')
        ) AS v (Alias, Marca)
    )
    INSERT INTO dbo.CelularesMarcaAlias (Alias, IdMarcaCelular, Origen)
    SELECT s.Alias, m.IdMarcaCelular, N'semilla'
    FROM semilla s
    INNER JOIN dbo.CelularesMarcas m ON m.Nombre = s.Marca
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.CelularesMarcaAlias a WHERE a.Alias = s.Alias
    );
END
GO

/* ---------- 3. Reporte ---------- */
IF OBJECT_ID(N'dbo.CelularesMarcaAlias', N'U') IS NOT NULL
BEGIN
    SELECT 'CelularesMarcaAlias' AS Objeto, COUNT(*) AS Filas
    FROM dbo.CelularesMarcaAlias;

    SELECT a.Alias, m.Nombre AS Marca, a.Origen
    FROM dbo.CelularesMarcaAlias a
    INNER JOIN dbo.CelularesMarcas m ON m.IdMarcaCelular = a.IdMarcaCelular
    ORDER BY m.Nombre, a.Alias;
END
ELSE
BEGIN
    SELECT N'CelularesMarcaAlias NO se creó: falta dbo.CelularesMarcas (ejecuta scripts/celulares-modulo.sql).' AS Aviso;
END
GO
