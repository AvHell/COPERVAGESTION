/* =========================================================
   MÓDULO CELULARES — BITÁCORA DE CARGA (DDL IDEMPOTENTE)
   ---------------------------------------------------------
   Bitácora de CONTROL, no de inventario: un renglón por teléfono
   y día que registra si el equipo se quedó cargando, si ya tiene
   carga o si se quedó sin carga. Sirve para el pase de turno y
   para el Excel diario.

   Tabla propia:
     CelularesBitacoraCarga
       Fecha             → día al que pertenece el registro
                           (hora de México, UTC-6)
       IdCelular         → teléfono de dbo.CelularesEquipos
       NombreTelefono    ┐ copia congelada del teléfono al momento
       NoTelefono        │ del registro: si el equipo se elimina
       UsuarioAsignado   ┘ se conserva el histórico
       EstadoCarga       → 'En carga' | 'Con carga' | 'Sin carga'
       Notas             → observación libre del turno
       Usuario           → quién capturó (usuario del sistema)
       FechaRegistro     → sello completo de la captura

   Reglas:
     · Un solo renglón por (Fecha, IdCelular): volver a guardar
       el mismo día ACTUALIZA el registro, no duplica.
     · Si el teléfono se elimina definitivamente, el renglón se
       conserva y sólo pierde el vínculo (ON DELETE SET NULL).
     · Fechas: igual que el resto del módulo, hora de México
       calculada desde SYSUTCDATETIME(), nunca GETDATE().

   Ejecutar:
     npx electron scripts/_run-sql.js scripts/celulares-bitacora.sql
   ========================================================= */
SET NOCOUNT ON;
GO

/* =========================================================
   1. TABLA
   ========================================================= */
IF OBJECT_ID(N'dbo.CelularesBitacoraCarga', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesBitacoraCarga (
        IdBitacora      INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesBitacoraCarga PRIMARY KEY,
        Fecha           DATE NOT NULL
            CONSTRAINT DF_CelularesBitacoraCarga_Fecha
            DEFAULT (CAST(DATEADD(HOUR, -6, SYSUTCDATETIME()) AS DATE)),
        IdCelular       INT NULL,
        NombreTelefono  NVARCHAR(150) NULL,
        NoTelefono      NVARCHAR(30)  NULL,
        UsuarioAsignado NVARCHAR(200) NULL,
        EstadoCarga     NVARCHAR(20) NOT NULL
            CONSTRAINT DF_CelularesBitacoraCarga_Estado DEFAULT (N'En carga'),
        Notas           NVARCHAR(400) NULL,
        IdUsuario       INT NULL,
        Usuario         NVARCHAR(150) NULL,
        FechaRegistro   DATETIME NOT NULL
            CONSTRAINT DF_CelularesBitacoraCarga_Registro
            DEFAULT (DATEADD(HOUR, -6, SYSUTCDATETIME())),
        CONSTRAINT CK_CelularesBitacoraCarga_Estado
            CHECK (EstadoCarga IN (N'En carga', N'Con carga', N'Sin carga')),
        CONSTRAINT FK_CelularesBitacoraCarga_Equipo
            FOREIGN KEY (IdCelular) REFERENCES dbo.CelularesEquipos (IdCelular)
            ON DELETE SET NULL
    );
    PRINT 'CelularesBitacoraCarga creada.';
END
ELSE
    PRINT 'CelularesBitacoraCarga ya existía: sin cambios.';
GO

/* =========================================================
   2. ÍNDICES
   ---------------------------------------------------------
   · UX (Fecha, IdCelular): un renglón por teléfono y día. Se filtra
     por IdCelular IS NOT NULL porque un registro manual (sin teléfono)
     no debe chocar consigo mismo.
   · IX (Fecha): el Excel y el resumen siempre leen un solo día.
   ========================================================= */
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'UX_CelularesBitacoraCarga_FechaCelular'
      AND object_id = OBJECT_ID(N'dbo.CelularesBitacoraCarga')
)
BEGIN
    CREATE UNIQUE INDEX UX_CelularesBitacoraCarga_FechaCelular
        ON dbo.CelularesBitacoraCarga (Fecha, IdCelular)
        WHERE IdCelular IS NOT NULL;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_CelularesBitacoraCarga_Fecha'
      AND object_id = OBJECT_ID(N'dbo.CelularesBitacoraCarga')
)
BEGIN
    CREATE INDEX IX_CelularesBitacoraCarga_Fecha
        ON dbo.CelularesBitacoraCarga (Fecha, EstadoCarga)
        INCLUDE (IdCelular, NombreTelefono, NoTelefono, UsuarioAsignado);
END
GO

/* =========================================================
   3. PERMISOS
   ---------------------------------------------------------
   Se dan al rol ADMIN; el resto de los roles se configuran desde
   Usuarios → Permisos. Las claves son las mismas que valida el
   catálogo (src/js/db/permisos.catalogo.js) y el bloque IPC cel-*
   de src/js/main.js: no renombrar sin tocar ambos.
   ========================================================= */
IF OBJECT_ID(N'dbo.Permisos', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.RolesSistema', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.Permisos (IdRol, Modulo, Permitido)
    SELECT r.IdRol, p.Modulo, 1
    FROM dbo.RolesSistema r
    CROSS JOIN (VALUES
        ('cel:bitacora:ver'),
        ('cel:bitacora:editar'),
        ('cel:bitacora:exportar')
    ) AS p (Modulo)
    WHERE r.Codigo = 'ADMIN'
      AND NOT EXISTS (
            SELECT 1 FROM dbo.Permisos x
            WHERE x.IdRol = r.IdRol AND x.Modulo = p.Modulo
      );
END
GO

/* =========================================================
   4. REPORTE DE VERIFICACIÓN
   ========================================================= */
SELECT 'CelularesBitacoraCarga' AS Objeto, COUNT(*) AS Filas
FROM dbo.CelularesBitacoraCarga
UNION ALL
SELECT 'Registros de hoy', COUNT(*)
FROM dbo.CelularesBitacoraCarga
WHERE Fecha = CAST(DATEADD(HOUR, -6, SYSUTCDATETIME()) AS DATE);
GO
