/* =========================================================
   CELULARES — MIGRACIÓN DE ESPECIFICACIONES Y RESPONSIVAS
   ---------------------------------------------------------
   Idempotente y no destructiva. No elimina teléfonos, historial
   ni datos heredados. Aplicar a instalaciones existentes con:
     npx electron scripts/_run-sql.js scripts/celulares-flujo-responsiva.sql
   ========================================================= */
SET NOCOUNT ON;
GO

IF OBJECT_ID(N'dbo.CelularesEquipos', N'U') IS NULL
BEGIN
    ;THROW 50000, 'Instala primero el módulo de Celulares.', 1;
END
GO

IF OBJECT_ID(N'dbo.CelularesModelos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesModelos (
        IdModeloCelular INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesModelos PRIMARY KEY,
        Nombre NVARCHAR(150) NOT NULL,
        Activo BIT NOT NULL CONSTRAINT DF_CelularesModelos_Activo DEFAULT (1),
        FechaAlta DATETIME NOT NULL CONSTRAINT DF_CelularesModelos_FechaAlta DEFAULT (GETDATE())
    );
    CREATE UNIQUE INDEX UX_CelularesModelos_Nombre ON dbo.CelularesModelos (Nombre);
END
GO

IF OBJECT_ID(N'dbo.CelularesSistemasOperativos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesSistemasOperativos (
        IdSistemaOperativoCelular INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesSistemasOperativos PRIMARY KEY,
        Nombre NVARCHAR(150) NOT NULL,
        Activo BIT NOT NULL CONSTRAINT DF_CelularesSistemasOperativos_Activo DEFAULT (1),
        FechaAlta DATETIME NOT NULL CONSTRAINT DF_CelularesSistemasOperativos_FechaAlta DEFAULT (GETDATE())
    );
    CREATE UNIQUE INDEX UX_CelularesSistemasOperativos_Nombre
        ON dbo.CelularesSistemasOperativos (Nombre);
END
GO

IF OBJECT_ID(N'dbo.CelularesAccesorios', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesAccesorios (
        IdAccesorioCelular INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesAccesorios PRIMARY KEY,
        Nombre NVARCHAR(150) NOT NULL,
        Activo BIT NOT NULL CONSTRAINT DF_CelularesAccesorios_Activo DEFAULT (1),
        FechaAlta DATETIME NOT NULL CONSTRAINT DF_CelularesAccesorios_FechaAlta DEFAULT (GETDATE())
    );
    CREATE UNIQUE INDEX UX_CelularesAccesorios_Nombre ON dbo.CelularesAccesorios (Nombre);
END
GO

IF COL_LENGTH(N'dbo.CelularesEquipos', N'IdModeloCelular') IS NULL
    ALTER TABLE dbo.CelularesEquipos ADD IdModeloCelular INT NULL;
GO
IF COL_LENGTH(N'dbo.CelularesEquipos', N'IdSistemaOperativoCelular') IS NULL
    ALTER TABLE dbo.CelularesEquipos ADD IdSistemaOperativoCelular INT NULL;
GO
IF COL_LENGTH(N'dbo.CelularesEquipos', N'IdGestorCelular') IS NULL
    ALTER TABLE dbo.CelularesEquipos ADD IdGestorCelular INT NULL;
GO
IF COL_LENGTH(N'dbo.CelularesEquipos', N'RevisionResponsiva') IS NULL
    ALTER TABLE dbo.CelularesEquipos
        ADD RevisionResponsiva INT NOT NULL
            CONSTRAINT DF_CelularesEquipos_RevisionResponsiva DEFAULT (1);
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_CelularesEquipos_Modelos')
    ALTER TABLE dbo.CelularesEquipos WITH CHECK
        ADD CONSTRAINT FK_CelularesEquipos_Modelos
        FOREIGN KEY (IdModeloCelular) REFERENCES dbo.CelularesModelos (IdModeloCelular);
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_CelularesEquipos_SistemasOperativos')
    ALTER TABLE dbo.CelularesEquipos WITH CHECK
        ADD CONSTRAINT FK_CelularesEquipos_SistemasOperativos
        FOREIGN KEY (IdSistemaOperativoCelular)
        REFERENCES dbo.CelularesSistemasOperativos (IdSistemaOperativoCelular);
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_CelularesEquipos_Gestor')
    ALTER TABLE dbo.CelularesEquipos WITH CHECK
        ADD CONSTRAINT FK_CelularesEquipos_Gestor
        FOREIGN KEY (IdGestorCelular) REFERENCES dbo.Usuarios (IdUsuario);
GO

IF OBJECT_ID(N'dbo.CelularesEquiposAccesorios', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesEquiposAccesorios (
        IdCelular INT NOT NULL,
        IdAccesorioCelular INT NOT NULL,
        CONSTRAINT PK_CelularesEquiposAccesorios
            PRIMARY KEY (IdCelular, IdAccesorioCelular),
        CONSTRAINT FK_CelularesEquiposAccesorios_Equipo
            FOREIGN KEY (IdCelular) REFERENCES dbo.CelularesEquipos (IdCelular)
            ON DELETE CASCADE,
        CONSTRAINT FK_CelularesEquiposAccesorios_Accesorio
            FOREIGN KEY (IdAccesorioCelular)
            REFERENCES dbo.CelularesAccesorios (IdAccesorioCelular)
    );
    CREATE INDEX IX_CelularesEquiposAccesorios_Accesorio
        ON dbo.CelularesEquiposAccesorios (IdAccesorioCelular);
END
GO

IF OBJECT_ID(N'dbo.CelularesResponsivaVersiones', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesResponsivaVersiones (
        IdVersionResponsiva INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesResponsivaVersiones PRIMARY KEY,
        IdCelular INT NOT NULL,
        NumeroVersion INT NOT NULL,
        RevisionResponsiva INT NOT NULL,
        IdUsuarioAsignado INT NOT NULL,
        NombreUsuarioAsignado NVARCHAR(150) NULL,
        IdGestorCelular INT NOT NULL,
        NombreGestor NVARCHAR(150) NULL,
        IdUsuarioCarga INT NULL,
        NombreUsuarioCarga NVARCHAR(150) NULL,
        NombreOriginal NVARCHAR(260) NOT NULL,
        MimeType NVARCHAR(100) NOT NULL,
        TamanoBytes BIGINT NOT NULL,
        HashContenido CHAR(64) NOT NULL,
        Contenido VARBINARY(MAX) NOT NULL,
        FechaCarga DATETIME NOT NULL
            CONSTRAINT DF_CelularesResponsivaVersiones_FechaCarga DEFAULT (GETDATE()),
        CONSTRAINT FK_CelularesResponsivaVersiones_Equipo
            FOREIGN KEY (IdCelular) REFERENCES dbo.CelularesEquipos (IdCelular)
            ON DELETE CASCADE,
        CONSTRAINT UQ_CelularesResponsivaVersiones_Numero
            UNIQUE (IdCelular, NumeroVersion)
    );
    CREATE INDEX IX_CelularesResponsivaVersiones_Vigencia
        ON dbo.CelularesResponsivaVersiones
            (IdCelular, IdUsuarioAsignado, RevisionResponsiva, NumeroVersion DESC);
END
GO

IF OBJECT_ID(N'dbo.Permisos', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.RolesSistema', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.Permisos (IdRol, Modulo, Permitido)
    SELECT r.IdRol, 'cel:responsiva:gestionar', 1
    FROM dbo.RolesSistema r
    WHERE r.Codigo = 'ADMIN'
      AND NOT EXISTS (
          SELECT 1 FROM dbo.Permisos p
          WHERE p.IdRol = r.IdRol AND p.Modulo = 'cel:responsiva:gestionar'
      );
END
GO

SELECT
    COL_LENGTH(N'dbo.CelularesEquipos', N'IdModeloCelular') AS ModeloInstalado,
    COL_LENGTH(N'dbo.CelularesEquipos', N'IdSistemaOperativoCelular') AS SistemaInstalado,
    COL_LENGTH(N'dbo.CelularesEquipos', N'IdGestorCelular') AS GestorInstalado,
    COL_LENGTH(N'dbo.CelularesEquipos', N'RevisionResponsiva') AS RevisionInstalada,
    OBJECT_ID(N'dbo.CelularesEquiposAccesorios', N'U') AS RelacionAccesoriosInstalada,
    OBJECT_ID(N'dbo.CelularesResponsivaVersiones', N'U') AS VersionesInstaladas;
GO
