/* =========================================================================
   CELULARES — SEGUIMIENTO DEL CORREO DE LA FIRMA
   -------------------------------------------------------------------------
   La liga de firma se puede mandar por correo al responsable (lo escribe
   el usuario del sistema). Este script agrega a dbo.CelularesFirmas las
   columnas donde queda el rastro del último envío.

   · El envío funciona aunque el script no se haya corrido: la aplicación
     detecta si las columnas existen y, si no, sólo registra el envío en
     dbo.CelularesHistorial.
   · Es idempotente: se puede correr varias veces sin error.
   · No toca datos, no crea usuarios ni permisos nuevos (el envío usa el
     permiso cel:firma:gestionar, que ya existe).

   Ejecutar con:  npx electron scripts/_run-sql.js scripts/celulares-correo-firma.sql
   ========================================================================= */
SET NOCOUNT ON;
GO

/* -------------------------------------------------------------------------
   1. Columnas de seguimiento del envío
   ------------------------------------------------------------------------- */
IF COL_LENGTH(N'dbo.CelularesFirmas', N'CorreoEnvio') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesFirmas
        ADD CorreoEnvio NVARCHAR(400) NULL;
    PRINT 'CelularesFirmas.CorreoEnvio agregada.';
END
ELSE
    PRINT 'CelularesFirmas.CorreoEnvio ya existía.';
GO

IF COL_LENGTH(N'dbo.CelularesFirmas', N'FechaEnvio') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesFirmas
        ADD FechaEnvio DATETIME NULL;
    PRINT 'CelularesFirmas.FechaEnvio agregada.';
END
ELSE
    PRINT 'CelularesFirmas.FechaEnvio ya existía.';
GO

IF COL_LENGTH(N'dbo.CelularesFirmas', N'EnviosCorreo') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesFirmas
        ADD EnviosCorreo INT NOT NULL
            CONSTRAINT DF_CelularesFirmas_EnviosCorreo DEFAULT (0);
    PRINT 'CelularesFirmas.EnviosCorreo agregada.';
END
ELSE
    PRINT 'CelularesFirmas.EnviosCorreo ya existía.';
GO

/* -------------------------------------------------------------------------
   2. Índice para "¿qué solicitudes ya se mandaron?" (opcional, pero la
      campanita y el listado filtran por Estado + FechaEnvio)
   ------------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'IX_CelularesFirmas_Envio'
                 AND object_id = OBJECT_ID(N'dbo.CelularesFirmas'))
    CREATE INDEX IX_CelularesFirmas_Envio
        ON dbo.CelularesFirmas (Estado, FechaEnvio DESC);
GO

/* -------------------------------------------------------------------------
   3. Comprobación final
   ------------------------------------------------------------------------- */
SELECT c.name        AS Columna,
       t.name        AS Tipo,
       c.max_length  AS Longitud,
       c.is_nullable AS PermiteNulos
FROM sys.columns c
INNER JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.CelularesFirmas')
  AND c.name IN (N'CorreoEnvio', N'FechaEnvio', N'EnviosCorreo')
ORDER BY c.column_id;
GO
