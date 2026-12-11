/* =========================================================
   CATÁLOGOS DEL MÓDULO CELULARES — SIEMBRA
   ---------------------------------------------------------
   Por qué existe este script:
     El alta por USB (ADB/fastboot) mapea la marca y el modelo que
     reporta el teléfono contra estos catálogos. Con el catálogo de
     modelos casi vacío (sólo "PRUEBA") el mapeo siempre falla y el
     operador tiene que escribir todo a mano.

   Qué hace (TODO aditivo e idempotente):
     1. Agrega IdMarcaCelular a dbo.CelularesModelos (NULL = modelo
        sin marca clasificada) + índice + FK opcional. Es la única
        columna nueva y es NULL-able: no toca filas existentes.
     2. Siembra las versiones de Android en CelularesSistemasOperativos.
     3. Siembra modelos reales por marca en CelularesModelos.
     4. Da de baja lógica el modelo "PRUEBA" si nadie lo usa.
     5. Reporta los conteos finales.

   No borra, no renombra y no modifica ningún registro existente
   (salvo Activo = 0 sobre "PRUEBA", y sólo si ningún teléfono lo usa).

   Uso:  npx electron scripts/_run-sql.js scripts/celulares-catalogos.sql
   ========================================================= */

SET NOCOUNT ON;
GO

/* ---------------------------------------------------------
   1.1  Columna IdMarcaCelular en CelularesModelos
   --------------------------------------------------------- */
IF OBJECT_ID(N'dbo.CelularesModelos', N'U') IS NULL
BEGIN
    PRINT 'CelularesModelos no existe: ejecuta primero scripts/celulares-modulo.sql.';
END
ELSE IF COL_LENGTH(N'dbo.CelularesModelos', N'IdMarcaCelular') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesModelos ADD IdMarcaCelular INT NULL;
    PRINT 'Columna IdMarcaCelular agregada a CelularesModelos.';
END
ELSE
BEGIN
    PRINT 'CelularesModelos ya tiene IdMarcaCelular.';
END
GO

/* 1.2  Índice y llave foránea (sólo si la columna existe) */
IF COL_LENGTH(N'dbo.CelularesModelos', N'IdMarcaCelular') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes
                   WHERE name = N'IX_CelularesModelos_IdMarcaCelular'
                     AND object_id = OBJECT_ID(N'dbo.CelularesModelos'))
BEGIN
    CREATE INDEX IX_CelularesModelos_IdMarcaCelular
        ON dbo.CelularesModelos (IdMarcaCelular);
    PRINT 'Índice IX_CelularesModelos_IdMarcaCelular creado.';
END
GO

IF COL_LENGTH(N'dbo.CelularesModelos', N'IdMarcaCelular') IS NOT NULL
   AND OBJECT_ID(N'dbo.CelularesMarcas', N'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.foreign_keys
                   WHERE name = N'FK_CelularesModelos_Marca')
BEGIN
    ALTER TABLE dbo.CelularesModelos WITH NOCHECK
        ADD CONSTRAINT FK_CelularesModelos_Marca
        FOREIGN KEY (IdMarcaCelular) REFERENCES dbo.CelularesMarcas (IdMarcaCelular);
    PRINT 'FK_CelularesModelos_Marca creada.';
END
GO

/* ---------------------------------------------------------
   2.  Sistemas operativos (versiones de Android que reporta
       ro.build.version.release). El mapeo del alta USB compara
       sólo el número de versión, así que el nombre debe ser
       exactamente "Android N".
   --------------------------------------------------------- */
IF OBJECT_ID(N'dbo.CelularesSistemasOperativos', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.CelularesSistemasOperativos (Nombre)
    SELECT v.Nombre
    FROM (VALUES
        ('Android 8'), ('Android 9'), ('Android 10'), ('Android 11'),
        ('Android 12'), ('Android 13'), ('Android 14'), ('Android 15'),
        ('Android 16'),
        ('iOS 15'), ('iOS 16'), ('iOS 17'), ('iOS 18')
    ) AS v(Nombre)
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.CelularesSistemasOperativos s WHERE s.Nombre = v.Nombre
    );
    DECLARE @totalSO INT = (SELECT COUNT(*) FROM dbo.CelularesSistemasOperativos);
    PRINT CONCAT('Sistemas operativos sembrados. Total: ', @totalSO);
END
GO

/* ---------------------------------------------------------
   3.  Modelos por marca
       La marca se resuelve por nombre; si la marca no existiera,
       el modelo se inserta sin marca (IdMarcaCelular = NULL) en
       lugar de perderse.
   --------------------------------------------------------- */
IF OBJECT_ID(N'dbo.CelularesModelos', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.CelularesMarcas', N'U') IS NOT NULL
BEGIN
    ;WITH Semilla (Marca, Modelo) AS (
        SELECT * FROM (VALUES
            /* Samsung */
            ('Samsung','Galaxy A03'), ('Samsung','Galaxy A04'), ('Samsung','Galaxy A04s'),
            ('Samsung','Galaxy A05s'), ('Samsung','Galaxy A10'), ('Samsung','Galaxy A11'),
            ('Samsung','Galaxy A12'), ('Samsung','Galaxy A13'), ('Samsung','Galaxy A14'),
            ('Samsung','Galaxy A15'), ('Samsung','Galaxy A21'), ('Samsung','Galaxy A22'),
            ('Samsung','Galaxy A32'), ('Samsung','Galaxy A34'), ('Samsung','Galaxy A52'),
            ('Samsung','Galaxy A54'), ('Samsung','Galaxy A73'),
            ('Samsung','Galaxy S21'), ('Samsung','Galaxy S22'), ('Samsung','Galaxy S23'),
            ('Samsung','Galaxy S24'),
            ('Samsung','Galaxy M12'), ('Samsung','Galaxy M13'), ('Samsung','Galaxy M14'),
            ('Samsung','Galaxy J2'), ('Samsung','Galaxy J4'), ('Samsung','Galaxy J5'),
            ('Samsung','Galaxy J7'), ('Samsung','Galaxy Note 10'),
            /* Motorola */
            ('Motorola','Moto E6'), ('Motorola','Moto E7'), ('Motorola','Moto E13'),
            ('Motorola','Moto E20'), ('Motorola','Moto E22'),
            ('Motorola','Moto G8 Play'), ('Motorola','Moto G9 Play'), ('Motorola','Moto G10'),
            ('Motorola','Moto G20'), ('Motorola','Moto G22'), ('Motorola','Moto G23'),
            ('Motorola','Moto G30'), ('Motorola','Moto G31'), ('Motorola','Moto G32'),
            ('Motorola','Moto G42'), ('Motorola','Moto G52'), ('Motorola','Moto G53'),
            ('Motorola','Moto G54'), ('Motorola','Moto G60'), ('Motorola','Moto G62'),
            ('Motorola','Moto G71'), ('Motorola','Moto G82'),
            ('Motorola','Edge 20'), ('Motorola','Edge 30'), ('Motorola','Edge 40'),
            /* Xiaomi */
            ('Xiaomi','Redmi 9'), ('Xiaomi','Redmi 9A'), ('Xiaomi','Redmi 9C'),
            ('Xiaomi','Redmi 10'), ('Xiaomi','Redmi 10A'), ('Xiaomi','Redmi 10C'),
            ('Xiaomi','Redmi 12'), ('Xiaomi','Redmi 12C'), ('Xiaomi','Redmi 13C'),
            ('Xiaomi','Redmi Note 8'), ('Xiaomi','Redmi Note 9'), ('Xiaomi','Redmi Note 10'),
            ('Xiaomi','Redmi Note 11'), ('Xiaomi','Redmi Note 12'), ('Xiaomi','Redmi Note 13'),
            ('Xiaomi','POCO M3'), ('Xiaomi','POCO M4'), ('Xiaomi','POCO X3'),
            ('Xiaomi','POCO X5'), ('Xiaomi','Xiaomi 11'), ('Xiaomi','Xiaomi 12'),
            /* Apple */
            ('Apple','iPhone 8'), ('Apple','iPhone X'), ('Apple','iPhone XR'),
            ('Apple','iPhone XS'), ('Apple','iPhone 11'), ('Apple','iPhone 11 Pro'),
            ('Apple','iPhone 12'), ('Apple','iPhone 12 Pro'), ('Apple','iPhone 13'),
            ('Apple','iPhone 13 Pro'), ('Apple','iPhone 14'), ('Apple','iPhone 14 Pro'),
            ('Apple','iPhone 15'), ('Apple','iPhone SE 2020'), ('Apple','iPhone SE 2022'),
            /* Huawei */
            ('Huawei','Y5'), ('Huawei','Y6'), ('Huawei','Y7'), ('Huawei','Y9'),
            ('Huawei','Y9 Prime'), ('Huawei','P20'), ('Huawei','P30'), ('Huawei','P40'),
            ('Huawei','Mate 20'), ('Huawei','Nova 5T'), ('Huawei','Nova 7i'),
            /* Honor */
            ('Honor','Honor 8X'), ('Honor','Honor 9X'), ('Honor','Honor X6'),
            ('Honor','Honor X7'), ('Honor','Honor X8'), ('Honor','Honor X8a'),
            /* Oppo */
            ('Oppo','A15'), ('Oppo','A16'), ('Oppo','A17'), ('Oppo','A18'),
            ('Oppo','A31'), ('Oppo','A53'), ('Oppo','A54'), ('Oppo','A57'),
            ('Oppo','A58'), ('Oppo','Reno 5'), ('Oppo','Reno 8'),
            /* ZTE */
            ('ZTE','Blade A3'), ('ZTE','Blade A5'), ('ZTE','Blade A51'),
            ('ZTE','Blade A52'), ('ZTE','Blade V30'), ('ZTE','Blade V40'),
            /* Alcatel */
            ('Alcatel','1B'), ('Alcatel','1S'), ('Alcatel','1V'),
            ('Alcatel','3V'), ('Alcatel','5V'), ('Alcatel','5085G'),
            /* Nokia */
            ('Nokia','Nokia 2.3'), ('Nokia','Nokia 3.4'), ('Nokia','Nokia 5.3'),
            ('Nokia','Nokia 6.1'), ('Nokia','Nokia C10'), ('Nokia','Nokia C21'),
            /* TCL */
            ('TCL','TCL 20 SE'), ('TCL','TCL 30+'), ('TCL','TCL L9'),
            /* Lanix */
            ('Lanix','Ilium Alpha 1'), ('Lanix','Ilium Alpha 950'), ('Lanix','Ilium X710'),
            /* Zuum */
            ('Zuum','Astra'), ('Zuum','Onix'),
            /* Mitsui */
            ('Mitsui','M300')
        ) AS s (Marca, Modelo)
    )
    INSERT INTO dbo.CelularesModelos (Nombre, IdMarcaCelular)
    SELECT s.Modelo, ma.IdMarcaCelular
    FROM Semilla s
    OUTER APPLY (
        SELECT TOP 1 m.IdMarcaCelular
        FROM dbo.CelularesMarcas m
        WHERE m.Nombre = s.Marca
        ORDER BY m.Activo DESC, m.IdMarcaCelular
    ) ma
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.CelularesModelos mo WHERE mo.Nombre = s.Modelo
    );

    DECLARE @totalModelos INT = (SELECT COUNT(*) FROM dbo.CelularesModelos);
    PRINT CONCAT('Modelos sembrados. Total en catálogo: ', @totalModelos);
END
GO

/* ---------------------------------------------------------
   4.  Baja lógica del modelo de prueba "PRUEBA"
       Sólo si ningún teléfono lo tiene asignado.
   --------------------------------------------------------- */
IF OBJECT_ID(N'dbo.CelularesModelos', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.CelularesEquipos', N'IdModeloCelular') IS NOT NULL
BEGIN
    UPDATE mo
       SET mo.Activo = 0
    FROM dbo.CelularesModelos mo
    WHERE mo.Nombre = N'PRUEBA'
      AND mo.Activo = 1
      AND NOT EXISTS (
          SELECT 1 FROM dbo.CelularesEquipos e WHERE e.IdModeloCelular = mo.IdModeloCelular
      );
    PRINT CONCAT('Modelos "PRUEBA" desactivados: ', @@ROWCOUNT);
END
GO

/* ---------------------------------------------------------
   5.  Reporte final
   --------------------------------------------------------- */
SELECT 'Marcas'              AS Catalogo, COUNT(*) AS Total FROM dbo.CelularesMarcas              WHERE Activo = 1
UNION ALL SELECT 'Modelos activos',       COUNT(*) FROM dbo.CelularesModelos             WHERE Activo = 1
UNION ALL SELECT 'Modelos sin marca',     COUNT(*) FROM dbo.CelularesModelos             WHERE Activo = 1 AND IdMarcaCelular IS NULL
UNION ALL SELECT 'SistemasOperativos',    COUNT(*) FROM dbo.CelularesSistemasOperativos  WHERE Activo = 1
UNION ALL SELECT 'Companias',             COUNT(*) FROM dbo.CelularesCompanias           WHERE Activo = 1
UNION ALL SELECT 'Puestos',               COUNT(*) FROM dbo.ActivoFijoPuestos            WHERE Activo = 1;

SELECT ma.Nombre AS Marca, COUNT(mo.IdModeloCelular) AS Modelos
FROM dbo.CelularesMarcas ma
LEFT JOIN dbo.CelularesModelos mo
       ON mo.IdMarcaCelular = ma.IdMarcaCelular AND mo.Activo = 1
WHERE ma.Activo = 1
GROUP BY ma.Nombre
ORDER BY ma.Nombre;
GO
