/* =========================================================
   CELULARES — GERENTE Y COORDINADOR POR CARTERA
   ---------------------------------------------------------
   Tabla puente PROPIA del módulo Celulares: dice qué gerente y
   qué coordinador atienden cada cartera.

   Reglas de diseño (iguales al resto del módulo):
     * Un renglón por cartera (índice único sobre IdCartera).
     * Sin llaves foráneas físicas hacia dbo.ActivoFijoCarteras,
       dbo.CelularesGerentes ni dbo.CelularesCoordinadores: son
       catálogos compartidos con baja lógica y una FK rompería la
       baja. La integridad se valida en la capa de datos.
     * Activo = 0 es la baja lógica (nunca se borra el renglón).
     * Fechas en hora de México (UTC-6) calculadas desde el UTC del
       servidor, igual que el resto de las tablas Celulares*.

   Idempotente: se puede correr varias veces sin efectos.
   Ejecución: npx electron scripts/_run-sql.js scripts/celulares-carteras-responsables.sql
   ========================================================= */
SET NOCOUNT ON;
GO

IF OBJECT_ID(N'dbo.CelularesCarteraResponsables', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesCarteraResponsables (
        IdCarteraResponsable   INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesCarteraResponsables PRIMARY KEY,
        /* dbo.ActivoFijoCarteras.IdCartera (catálogo compartido, sin FK) */
        IdCartera              INT NOT NULL,
        /* dbo.CelularesGerentes.IdGerenteCelular (NULL = sin asignar) */
        IdGerenteCelular       INT NULL,
        /* dbo.CelularesCoordinadores.IdCoordinadorCelular (NULL = sin asignar) */
        IdCoordinadorCelular   INT NULL,
        Activo                 BIT NOT NULL
            CONSTRAINT DF_CelularesCarteraResponsables_Activo DEFAULT (1),
        FechaAlta              DATETIME2(0) NOT NULL
            CONSTRAINT DF_CelularesCarteraResponsables_FechaAlta
            DEFAULT (DATEADD(HOUR, -6, SYSUTCDATETIME())),
        FechaCambio            DATETIME2(0) NULL
    );
END
GO

/* Una sola fila por cartera: la pantalla siempre hace upsert por IdCartera. */
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'UX_CelularesCarteraResponsables_Cartera'
      AND object_id = OBJECT_ID(N'dbo.CelularesCarteraResponsables', N'U')
)
BEGIN
    CREATE UNIQUE INDEX UX_CelularesCarteraResponsables_Cartera
        ON dbo.CelularesCarteraResponsables (IdCartera);
END
GO

/* Reporte final: cuántas carteras ya tienen responsables capturados. */
SELECT
    (SELECT COUNT(*) FROM dbo.CelularesCarteraResponsables WHERE Activo = 1) AS FilasActivas,
    (SELECT COUNT(*) FROM dbo.ActivoFijoCarteras WHERE Activo = 1)           AS CarterasActivas;
GO
