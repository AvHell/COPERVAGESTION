/* =========================================================
   PLANO VISUAL · TAMAÑO DE LETRA DE LAS ETIQUETAS DE ZONA LIBRE
   ---------------------------------------------------------
   La etiqueta de una zona libre (el nombre que se escribe encima del bloque
   de celdas marcado) tenía el tamaño de letra calculado a mano en el renderer.
   Ahora ese tamaño es un dato editable que vive en la base:

     PlanoZonasLibres.TamanioFuente  DECIMAL(5,1) NULL
       · NULL  → automático: el plano lo calcula para que quepa en las celdas
                 realmente marcadas.
       · valor → tamaño deseado en píxeles (se reduce solo si no cabe).

   Se guarda por celda porque PlanoZonasLibres tiene una fila por celda; la
   aplicación escribe el mismo valor en todas las filas del grupo Nombre+Color,
   que es la unidad real de una zona libre.

   Script idempotente: se puede ejecutar las veces que haga falta.
   Uso: npx electron scripts/_run-sql.js scripts/plano-zonas-libres-fuente.sql
   ========================================================= */

IF OBJECT_ID('dbo.PlanoZonasLibres', 'U') IS NULL
BEGIN
    RAISERROR('No existe la tabla dbo.PlanoZonasLibres: ejecuta antes el esquema del plano.', 16, 1);
    RETURN;
END
GO

IF COL_LENGTH('dbo.PlanoZonasLibres', 'TamanioFuente') IS NULL
BEGIN
    ALTER TABLE dbo.PlanoZonasLibres ADD TamanioFuente DECIMAL(5,1) NULL;
    PRINT 'Columna PlanoZonasLibres.TamanioFuente creada.';
END
ELSE
    PRINT 'La columna PlanoZonasLibres.TamanioFuente ya existe.';
GO

/* Rango válido en píxeles: 6 (ilegible por debajo) a 96 (una celda de 60px de
   alto no admite más). El renderer además reduce el valor si no cabe. */
IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = 'CK_PlanoZonasLibres_TamanioFuente'
      AND parent_object_id = OBJECT_ID('dbo.PlanoZonasLibres')
)
BEGIN
    ALTER TABLE dbo.PlanoZonasLibres WITH NOCHECK
        ADD CONSTRAINT CK_PlanoZonasLibres_TamanioFuente
        CHECK (TamanioFuente IS NULL OR (TamanioFuente >= 6 AND TamanioFuente <= 96));
    PRINT 'Restricción CK_PlanoZonasLibres_TamanioFuente creada.';
END
ELSE
    PRINT 'La restricción CK_PlanoZonasLibres_TamanioFuente ya existe.';
GO

SELECT
    COL_LENGTH('dbo.PlanoZonasLibres', 'TamanioFuente') AS LargoColumna,
    COUNT(*) AS Filas,
    COUNT(TamanioFuente) AS ConTamanioFijo,
    COUNT(DISTINCT CONCAT(Nombre, '|', Color)) AS Zonas
FROM dbo.PlanoZonasLibres;
GO
