/* =========================================================================
   CONSTANCIA DE FIRMA POR QR  ·  columnas nuevas en dbo.CelularesFirmas
   -------------------------------------------------------------------------
   La firma de la responsiva dejó de ser un trazo dibujado a mano en el
   teléfono. Ahora el responsable SÓLO da su consentimiento y el sistema
   genera, en ese momento, un identificador único (folio) y un código QR que
   apunta a la constancia verificable:
   
     .../firma.aspx?a=ver&token=<token de la solicitud>

   Este script agrega las cuatro columnas que necesita ese flujo. Es
   idempotente: se puede correr las veces que haga falta sobre la base real.

   Qué guarda cada una
   -------------------
     FolioFirma           Identificador corto y legible: FRM-AAAAMMDD-<id>.
                          Es lo que se imprime bajo el QR y lo que se dicta
                          por teléfono para verificar una responsiva.
     QrTexto              La liga EXACTA que se codificó en el QR. Se guarda
                          para que el PDF y la página muestren siempre el
                          MISMO código, sin volver a armarlo.
     ObservacionesFirmante Lo que escribió el responsable al firmar (hasta
                          600 caracteres). Es distinto de Observaciones, que
                          es lo que anota quien entrega el equipo.
     FirmaMetodo          'Consentimiento' (QR) o 'Trazo' (registros viejos
                          capturados con el recuadro de dibujo). Sirve para
                          distinguir los documentos históricos.

   Además actualiza el permiso del usuario de la página web (si existe), que
   es un permiso por COLUMNA: sin eso la página podría leer pero no escribir.
   ========================================================================= */

SET NOCOUNT ON;
GO

/* -------------------------------------------------------------------------
   1. Columnas nuevas
   ------------------------------------------------------------------------- */
IF COL_LENGTH(N'dbo.CelularesFirmas', N'FolioFirma') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesFirmas ADD FolioFirma VARCHAR(24) NULL;
    PRINT 'CelularesFirmas.FolioFirma agregada.';
END
ELSE PRINT 'CelularesFirmas.FolioFirma ya existía.';
GO

IF COL_LENGTH(N'dbo.CelularesFirmas', N'QrTexto') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesFirmas ADD QrTexto NVARCHAR(400) NULL;
    PRINT 'CelularesFirmas.QrTexto agregada.';
END
ELSE PRINT 'CelularesFirmas.QrTexto ya existía.';
GO

IF COL_LENGTH(N'dbo.CelularesFirmas', N'ObservacionesFirmante') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesFirmas ADD ObservacionesFirmante NVARCHAR(600) NULL;
    PRINT 'CelularesFirmas.ObservacionesFirmante agregada.';
END
ELSE PRINT 'CelularesFirmas.ObservacionesFirmante ya existía.';
GO

IF COL_LENGTH(N'dbo.CelularesFirmas', N'FirmaMetodo') IS NULL
BEGIN
    ALTER TABLE dbo.CelularesFirmas ADD FirmaMetodo VARCHAR(20) NULL;
    PRINT 'CelularesFirmas.FirmaMetodo agregada.';
END
ELSE PRINT 'CelularesFirmas.FirmaMetodo ya existía.';
GO

/* -------------------------------------------------------------------------
   2. El folio es único cuando existe (las filas viejas quedan en NULL)
   ------------------------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'UX_CelularesFirmas_Folio'
                 AND object_id = OBJECT_ID(N'dbo.CelularesFirmas'))
BEGIN
    CREATE UNIQUE INDEX UX_CelularesFirmas_Folio
        ON dbo.CelularesFirmas (FolioFirma)
        WHERE FolioFirma IS NOT NULL;
    PRINT 'Índice UX_CelularesFirmas_Folio creado.';
END
ELSE PRINT 'Índice UX_CelularesFirmas_Folio ya existía.';
GO

/* -------------------------------------------------------------------------
   3. Folio retroactivo para las firmas que ya existen
   -------------------------------------------------------------------------
   Las firmas capturadas antes de este cambio tienen su token y su fecha: el
   folio se puede reconstruir con el mismo criterio que usa firma.aspx
   (FRM-AAAAMMDD-<IdFirmaCelular>), así que ningún registro queda sin él. */
UPDATE f
   SET f.FolioFirma = 'FRM-' + CONVERT(varchar(8), COALESCE(f.FechaFirma, f.FechaSolicitud), 112)
                    + '-' + CAST(f.IdFirmaCelular AS varchar(12)),
       f.FirmaMetodo = CASE
            WHEN f.FirmaTexto LIKE 'data:image/%' THEN 'Trazo'
            WHEN f.Estado = N'Firmada'            THEN 'Consentimiento'
            ELSE f.FirmaMetodo END
  FROM dbo.CelularesFirmas f
 WHERE f.Estado = N'Firmada'
   AND (f.FolioFirma IS NULL OR f.FirmaMetodo IS NULL);
PRINT 'Folios retroactivos listos.';
GO

/* -------------------------------------------------------------------------
   4. Permiso de escritura del usuario web (permiso POR COLUMNA)
   ------------------------------------------------------------------------- */
IF DATABASE_PRINCIPAL_ID(N'usuario_web_firma') IS NOT NULL
BEGIN
    GRANT UPDATE ON dbo.CelularesFirmas (FolioFirma, QrTexto,
                                         ObservacionesFirmante, FirmaMetodo)
        TO [usuario_web_firma];
    PRINT 'Permiso de UPDATE por columna otorgado a usuario_web_firma.';
END
ELSE
    PRINT 'usuario_web_firma no existe: se usa la cuenta de la aplicación.';
GO

/* -------------------------------------------------------------------------
   5. Reporte
   ------------------------------------------------------------------------- */
SELECT 'Firmadas'          AS Concepto, COUNT(*) AS Filas FROM dbo.CelularesFirmas WHERE Estado = N'Firmada'
UNION ALL SELECT 'Con folio',        COUNT(*) FROM dbo.CelularesFirmas WHERE FolioFirma IS NOT NULL
UNION ALL SELECT 'Con QR',           COUNT(*) FROM dbo.CelularesFirmas WHERE QrTexto IS NOT NULL
UNION ALL SELECT 'Con observaciones',COUNT(*) FROM dbo.CelularesFirmas WHERE ObservacionesFirmante IS NOT NULL
UNION ALL SELECT 'Metodo Trazo',     COUNT(*) FROM dbo.CelularesFirmas WHERE FirmaMetodo = 'Trazo'
UNION ALL SELECT 'Metodo Consentimiento', COUNT(*) FROM dbo.CelularesFirmas WHERE FirmaMetodo = 'Consentimiento';
GO
