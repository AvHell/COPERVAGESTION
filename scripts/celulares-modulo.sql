/* =========================================================
   MÓDULO CELULARES — DDL IDEMPOTENTE
   ---------------------------------------------------------
   Aísla el control de teléfonos celulares del inventario
   general de Activo Fijo. Todas las tablas nuevas llevan el
   prefijo "Celulares" para dejar claro que pertenecen a este
   módulo.

   Tablas propias:
     CelularesEquipos        → un renglón por teléfono
     CelularesHistorial      → bitácora de cambios (se rolan
                               entre carteras, por eso el
                               historial es obligatorio)
     CelularesStockNumeros   → un renglón por número/SIM, tenga o
                               no teléfono (stock de chips)
     CelularesNumerosMovimientos → traza de cada número: alta,
                               asignación, cambio, reingreso y baja,
                               con teléfono/usuario/cartera de origen
                               y destino congelados
     CelularesMarcas         ┐
     CelularesModelos        │
     CelularesSistemasOperativos
     CelularesAccesorios     │ catálogos del módulo
     CelularesCompanias      │ catálogos del módulo
     CelularesCoordinadores  │ (con alta/edición/baja desde
     CelularesGerentes       ┘ la pestaña Catálogos)

   Tablas existentes que sólo se LEEN (JOIN, no se duplican):
     dbo.ActivoFijoUsuariosAsignados → usuario asignado
     dbo.ActivoFijoPuestos           → puesto del responsable (obligatorio)
     dbo.ActivoFijoCarteras          → cartera
     dbo.Usuarios                    → quién asigna / autoría

   Ejecutar:
     npx electron scripts/_run-sql.js scripts/celulares-modulo.sql

   En instalaciones previas, retirar el vínculo antiguo ejecutando:
     npx electron scripts/_run-sql.js scripts/celulares-independiente.sql
   ========================================================= */
SET NOCOUNT ON;
GO

/* =========================================================
   1. CATÁLOGOS DEL MÓDULO
   ========================================================= */
IF OBJECT_ID(N'dbo.CelularesMarcas', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesMarcas (
        IdMarcaCelular  INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesMarcas PRIMARY KEY,
        Nombre          NVARCHAR(100) NOT NULL,
        Activo          BIT NOT NULL CONSTRAINT DF_CelularesMarcas_Activo DEFAULT (1),
        FechaAlta       DATETIME NOT NULL CONSTRAINT DF_CelularesMarcas_FechaAlta DEFAULT (GETDATE())
    );
    CREATE UNIQUE INDEX UX_CelularesMarcas_Nombre ON dbo.CelularesMarcas (Nombre);
END
GO

IF OBJECT_ID(N'dbo.CelularesCompanias', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesCompanias (
        IdCompaniaCelular INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesCompanias PRIMARY KEY,
        Nombre            NVARCHAR(100) NOT NULL,
        Activo            BIT NOT NULL CONSTRAINT DF_CelularesCompanias_Activo DEFAULT (1),
        FechaAlta         DATETIME NOT NULL CONSTRAINT DF_CelularesCompanias_FechaAlta DEFAULT (GETDATE())
    );
    CREATE UNIQUE INDEX UX_CelularesCompanias_Nombre ON dbo.CelularesCompanias (Nombre);
END
GO

IF OBJECT_ID(N'dbo.CelularesCoordinadores', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesCoordinadores (
        IdCoordinadorCelular INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesCoordinadores PRIMARY KEY,
        Nombre               NVARCHAR(150) NOT NULL,
        Activo               BIT NOT NULL CONSTRAINT DF_CelularesCoordinadores_Activo DEFAULT (1),
        FechaAlta            DATETIME NOT NULL CONSTRAINT DF_CelularesCoordinadores_FechaAlta DEFAULT (GETDATE())
    );
    CREATE UNIQUE INDEX UX_CelularesCoordinadores_Nombre ON dbo.CelularesCoordinadores (Nombre);
END
GO

IF OBJECT_ID(N'dbo.CelularesGerentes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesGerentes (
        IdGerenteCelular INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesGerentes PRIMARY KEY,
        Nombre           NVARCHAR(150) NOT NULL,
        Activo           BIT NOT NULL CONSTRAINT DF_CelularesGerentes_Activo DEFAULT (1),
        FechaAlta        DATETIME NOT NULL CONSTRAINT DF_CelularesGerentes_FechaAlta DEFAULT (GETDATE())
    );
    CREATE UNIQUE INDEX UX_CelularesGerentes_Nombre ON dbo.CelularesGerentes (Nombre);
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

/* =========================================================
   2. EQUIPOS (TELÉFONOS)
   ---------------------------------------------------------
   Activo = 1 → vigente / Activo = 0 → eliminado (soft delete)
   ========================================================= */
IF OBJECT_ID(N'dbo.CelularesEquipos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesEquipos (
        IdCelular               INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesEquipos PRIMARY KEY,

        /* ---------- datos del equipo ---------- */
        NombreTelefono          NVARCHAR(150) NOT NULL,
        IdMarcaCelular          INT NULL,
        IdModeloCelular         INT NULL,
        IdSistemaOperativoCelular INT NULL,
        IMEI1                   NVARCHAR(50) NULL,
        IMEI2                   NVARCHAR(50) NULL,
        NoTelefono              NVARCHAR(30) NULL,
        IdCompaniaCelular       INT NULL,

        /* ---------- datos de asignación ---------- */
        IdUsuarioAsignado       INT NULL,   -- dbo.Usuarios.IdUsuario
        IdPuesto                INT NOT NULL, -- dbo.ActivoFijoPuestos.IdPuesto
        CorreoAsignado          NVARCHAR(200) NULL,
        IdCartera               INT NULL,   -- dbo.ActivoFijoCarteras.IdCartera
        IdCoordinadorCelular    INT NULL,
        IdGerenteCelular        INT NULL,
        IdGestorCelular         INT NULL,
        RevisionResponsiva      INT NOT NULL CONSTRAINT DF_CelularesEquipos_RevisionResponsiva DEFAULT (1),

        /* ---------- inventario de números ---------- */
        NoTelefonoAnterior      NVARCHAR(30) NULL,
        IdUsuarioAsigno         INT NULL,   -- dbo.Usuarios.IdUsuario
        FechaAsignacion         DATE NULL,
        LineaNueva              BIT NOT NULL CONSTRAINT DF_CelularesEquipos_LineaNueva DEFAULT (0),
        Observaciones           NVARCHAR(1000) NULL,

        /* ---------- auditoría / soft delete ---------- */
        Activo                  BIT NOT NULL CONSTRAINT DF_CelularesEquipos_Activo DEFAULT (1),
        IdUsuarioAlta           INT NULL,
        FechaAlta               DATETIME NOT NULL CONSTRAINT DF_CelularesEquipos_FechaAlta DEFAULT (GETDATE()),
        IdUsuarioModificacion   INT NULL,
        FechaModificacion       DATETIME NULL,
        IdUsuarioBaja           INT NULL,
        FechaBaja               DATETIME NULL,
        MotivoBaja              NVARCHAR(400) NULL,

        CONSTRAINT FK_CelularesEquipos_Marcas
            FOREIGN KEY (IdMarcaCelular) REFERENCES dbo.CelularesMarcas (IdMarcaCelular),
        CONSTRAINT FK_CelularesEquipos_Modelos
            FOREIGN KEY (IdModeloCelular) REFERENCES dbo.CelularesModelos (IdModeloCelular),
        CONSTRAINT FK_CelularesEquipos_SistemasOperativos
            FOREIGN KEY (IdSistemaOperativoCelular)
            REFERENCES dbo.CelularesSistemasOperativos (IdSistemaOperativoCelular),
        CONSTRAINT FK_CelularesEquipos_Companias
            FOREIGN KEY (IdCompaniaCelular) REFERENCES dbo.CelularesCompanias (IdCompaniaCelular),
        CONSTRAINT FK_CelularesEquipos_Coordinadores
            FOREIGN KEY (IdCoordinadorCelular) REFERENCES dbo.CelularesCoordinadores (IdCoordinadorCelular),
        CONSTRAINT FK_CelularesEquipos_Gerentes
            FOREIGN KEY (IdGerenteCelular) REFERENCES dbo.CelularesGerentes (IdGerenteCelular),
        CONSTRAINT FK_CelularesEquipos_Gestor
            FOREIGN KEY (IdGestorCelular) REFERENCES dbo.Usuarios (IdUsuario)
    );

    /* El IMEI es físico: no puede repetirse en dos teléfonos. */
    CREATE UNIQUE INDEX UX_CelularesEquipos_IMEI1
        ON dbo.CelularesEquipos (IMEI1) WHERE IMEI1 IS NOT NULL;

    CREATE INDEX IX_CelularesEquipos_Telefono ON dbo.CelularesEquipos (NoTelefono);
    CREATE INDEX IX_CelularesEquipos_Activo   ON dbo.CelularesEquipos (Activo);
    CREATE INDEX IX_CelularesEquipos_Puesto   ON dbo.CelularesEquipos (IdPuesto);
END
GO

/* =========================================================
   2b. PUESTO DEL RESPONSABLE (migración)
   ---------------------------------------------------------
   IdPuesto apunta al catálogo de Activo Fijo
   (dbo.ActivoFijoPuestos): los supervisores, coordinadores,
   gerentes, etc. que ya existen en la base. Se lee, no se
   duplica.

   Sin FK física, igual que IdCartera / IdUsuarioAsignado: el
   catálogo lo administra el módulo de Activo Fijo y puede
   desactivar un puesto sin tocar los teléfonos históricos.

   El puesto es OBLIGATORIO. Como el módulo todavía está en
   pruebas, al migrar se descartan los teléfonos capturados y
   su historial (FK ON DELETE CASCADE) para poder dejar la
   columna NOT NULL sin inventar datos. El bloque sólo entra
   mientras la columna no exista: volver a correr el script ya
   no borra nada.
   ========================================================= */
IF COL_LENGTH(N'dbo.CelularesEquipos', N'IdPuesto') IS NULL
BEGIN
    DELETE FROM dbo.CelularesHistorial;
    DELETE FROM dbo.CelularesEquipos;

    ALTER TABLE dbo.CelularesEquipos ADD IdPuesto INT NULL;
END
GO

/* Red de seguridad: la columna pasa a NOT NULL sólo si ya no hay
   renglones sin puesto (es idempotente). */
IF EXISTS (SELECT 1 FROM sys.columns
           WHERE object_id = OBJECT_ID(N'dbo.CelularesEquipos')
             AND name = N'IdPuesto' AND is_nullable = 1)
   AND NOT EXISTS (SELECT 1 FROM dbo.CelularesEquipos WHERE IdPuesto IS NULL)
BEGIN
    ALTER TABLE dbo.CelularesEquipos ALTER COLUMN IdPuesto INT NOT NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'IX_CelularesEquipos_Puesto'
                 AND object_id = OBJECT_ID(N'dbo.CelularesEquipos'))
BEGIN
    CREATE INDEX IX_CelularesEquipos_Puesto ON dbo.CelularesEquipos (IdPuesto);
END
GO

/* =========================================================
   2c. ESPECIFICACIONES Y CONTROL DE VIGENCIA
   ========================================================= */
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

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys
               WHERE name = N'FK_CelularesEquipos_Modelos')
    ALTER TABLE dbo.CelularesEquipos WITH CHECK
        ADD CONSTRAINT FK_CelularesEquipos_Modelos
        FOREIGN KEY (IdModeloCelular) REFERENCES dbo.CelularesModelos (IdModeloCelular);
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys
               WHERE name = N'FK_CelularesEquipos_SistemasOperativos')
    ALTER TABLE dbo.CelularesEquipos WITH CHECK
        ADD CONSTRAINT FK_CelularesEquipos_SistemasOperativos
        FOREIGN KEY (IdSistemaOperativoCelular)
        REFERENCES dbo.CelularesSistemasOperativos (IdSistemaOperativoCelular);
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys
               WHERE name = N'FK_CelularesEquipos_Gestor')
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

/* =========================================================
   3. HISTORIAL DE CAMBIOS
   ---------------------------------------------------------
   Los celulares se van rotando entre carteras y usuarios, así
   que cada modificación deja un renglón con el valor anterior
   y el nuevo. Se guarda el nombre del usuario "congelado"
   para que la tabla siga siendo legible si el usuario se
   desactiva o renombra.
   ========================================================= */
IF OBJECT_ID(N'dbo.CelularesHistorial', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesHistorial (
        IdHistorialCelular INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesHistorial PRIMARY KEY,
        IdCelular          INT NOT NULL,
        Fecha              DATETIME NOT NULL CONSTRAINT DF_CelularesHistorial_Fecha DEFAULT (GETDATE()),
        IdUsuario          INT NULL,
        Usuario            NVARCHAR(150) NULL,
        Campo              NVARCHAR(100) NOT NULL,
        ValorAntes         NVARCHAR(400) NULL,
        ValorDespues       NVARCHAR(400) NULL,
        CONSTRAINT FK_CelularesHistorial_Equipos
            FOREIGN KEY (IdCelular) REFERENCES dbo.CelularesEquipos (IdCelular)
            ON DELETE CASCADE
    );

    CREATE INDEX IX_CelularesHistorial_Celular
        ON dbo.CelularesHistorial (IdCelular, Fecha DESC);
END
GO

/* =========================================================
   3b. STOCK DE NÚMEROS (CHIPS)
   ---------------------------------------------------------
   Un número puede existir SIN teléfono: se captura por lote y
   queda "Disponible" hasta que se asigna. Estados:

     Disponible → en stock, listo para asignarse
     Asignado   → vive en un teléfono (IdCelular)
     Baja       → baja definitiva, ya no se puede usar

   IdCelular se guarda SIN llave foránea a propósito: purgar un
   teléfono no debe romper el stock ni perder el historial del
   número; al purgar, el número regresa a "Disponible".
   ========================================================= */
IF OBJECT_ID(N'dbo.CelularesStockNumeros', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesStockNumeros (
        IdStockNumero         INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesStockNumeros PRIMARY KEY,

        NoTelefono            NVARCHAR(30) NOT NULL,
        IdCompaniaCelular     INT NULL,

        /* Disponible | Asignado | Baja */
        Estado                NVARCHAR(20) NOT NULL
            CONSTRAINT DF_CelularesStockNumeros_Estado DEFAULT ('Disponible'),

        /* Teléfono al que está asignado (NULL cuando está en stock). */
        IdCelular             INT NULL,
        Observaciones         NVARCHAR(1000) NULL,

        /* -------- auditoría -------- */
        IdUsuarioAlta         INT NULL,
        FechaAlta             DATETIME NOT NULL
            CONSTRAINT DF_CelularesStockNumeros_FechaAlta DEFAULT (GETDATE()),
        IdUsuarioModificacion INT NULL,
        FechaModificacion     DATETIME NULL,
        IdUsuarioBaja         INT NULL,
        FechaBaja             DATETIME NULL,
        MotivoBaja            NVARCHAR(400) NULL,

        CONSTRAINT CK_CelularesStockNumeros_Estado
            CHECK (Estado IN (N'Disponible', N'Asignado', N'Baja')),
        CONSTRAINT FK_CelularesStockNumeros_Companias
            FOREIGN KEY (IdCompaniaCelular)
            REFERENCES dbo.CelularesCompanias (IdCompaniaCelular)
    );

    /* Un número físico es único en todo el stock. */
    CREATE UNIQUE INDEX UX_CelularesStockNumeros_Telefono
        ON dbo.CelularesStockNumeros (NoTelefono);

    CREATE INDEX IX_CelularesStockNumeros_Estado
        ON dbo.CelularesStockNumeros (Estado, IdCompaniaCelular);
    CREATE INDEX IX_CelularesStockNumeros_Celular
        ON dbo.CelularesStockNumeros (IdCelular);
END
GO

/* =========================================================
   3c. TRAZABILIDAD DE LOS NÚMEROS
   ---------------------------------------------------------
   Un renglón por movimiento del número. Guarda el teléfono,
   asesor y cartera de ORIGEN y de DESTINO con el nombre
   congelado, para poder responder "¿de dónde salió este
   número y a dónde se fue?" aunque el teléfono, el asesor o
   la cartera ya no existan.

   Acciones: Alta · Asignacion · Cambio · Reingreso · Baja
   ========================================================= */
IF OBJECT_ID(N'dbo.CelularesNumerosMovimientos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesNumerosMovimientos (
        IdMovimiento             INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesNumerosMovimientos PRIMARY KEY,

        IdStockNumero            INT NOT NULL,
        NoTelefono               NVARCHAR(30) NOT NULL,
        Accion                   NVARCHAR(20) NOT NULL,

        /* -------- de dónde venía -------- */
        IdCelularOrigen          INT NULL,
        NombreCelularOrigen      NVARCHAR(150) NULL,
        IdUsuarioAsignadoOrigen  INT NULL,
        UsuarioOrigen            NVARCHAR(150) NULL,
        IdCarteraOrigen          INT NULL,
        CarteraOrigen            NVARCHAR(150) NULL,

        /* -------- a dónde llegó -------- */
        IdCelularDestino         INT NULL,
        NombreCelularDestino     NVARCHAR(150) NULL,
        IdUsuarioAsignadoDestino INT NULL,
        UsuarioDestino           NVARCHAR(150) NULL,
        IdCarteraDestino         INT NULL,
        CarteraDestino           NVARCHAR(150) NULL,

        Motivo                   NVARCHAR(400) NULL,

        /* -------- autor del movimiento -------- */
        IdUsuario                INT NULL,
        Usuario                  NVARCHAR(150) NULL,
        Fecha                    DATETIME NOT NULL
            CONSTRAINT DF_CelularesNumerosMovimientos_Fecha DEFAULT (GETDATE())
    );

    CREATE INDEX IX_CelularesNumerosMovimientos_Stock
        ON dbo.CelularesNumerosMovimientos (IdStockNumero, Fecha DESC);
    CREATE INDEX IX_CelularesNumerosMovimientos_Telefono
        ON dbo.CelularesNumerosMovimientos (NoTelefono, Fecha DESC);
    CREATE INDEX IX_CelularesNumerosMovimientos_Celular
        ON dbo.CelularesNumerosMovimientos (IdCelularDestino, Fecha DESC);
END
GO

/* Los teléfonos que YA tienen número se dan de alta en el stock como
   "Asignado" para que la pestaña Inventario y el cambio de número
   funcionen desde el primer día (idempotente: sólo inserta los que
   todavía no existen). */
IF OBJECT_ID(N'dbo.CelularesStockNumeros', N'U') IS NOT NULL
BEGIN
    ;WITH base AS (
        SELECT e.IdCelular, e.NoTelefono, e.IdCompaniaCelular,
               ROW_NUMBER() OVER (PARTITION BY e.NoTelefono ORDER BY e.IdCelular) AS rn
        FROM dbo.CelularesEquipos e
        WHERE e.Activo = 1 AND ISNULL(e.NoTelefono, N'') <> N''
    )
    INSERT INTO dbo.CelularesStockNumeros
        (NoTelefono, IdCompaniaCelular, Estado, IdCelular, Observaciones, FechaAlta)
    SELECT b.NoTelefono, b.IdCompaniaCelular, N'Asignado', b.IdCelular,
           N'Importado del inventario de teléfonos', GETDATE()
    FROM base b
    WHERE b.rn = 1
      AND NOT EXISTS (
            SELECT 1 FROM dbo.CelularesStockNumeros s
            WHERE s.NoTelefono = b.NoTelefono
      );
END
GO

/* =========================================================
   4. SEEDS DE CATÁLOGOS
   ========================================================= */
INSERT INTO dbo.CelularesMarcas (Nombre)
SELECT v.Nombre
FROM (VALUES (N'Samsung'), (N'Motorola'), (N'ZTE'), (N'Huawei'), (N'Xiaomi'),
             (N'Apple'), (N'Nokia'), (N'Alcatel'), (N'TCL'), (N'Honor'),
             (N'Oppo'), (N'Lanix'), (N'Zuum')) AS v (Nombre)
WHERE NOT EXISTS (SELECT 1 FROM dbo.CelularesMarcas m WHERE m.Nombre = v.Nombre);
GO

INSERT INTO dbo.CelularesCompanias (Nombre)
SELECT v.Nombre
FROM (VALUES (N'TELCEL'), (N'AT&T'), (N'MOVISTAR'), (N'VIRGIN MOBILE'),
             (N'BAIT'), (N'UNEFON'), (N'PILLOFON'), (N'WE-EX'),
             /* NEXTOR (MCC/MNC 334-140): es el operador que reportan los
                equipos con SIM NEXTOR; sin esta fila el combo Compañía
                queda vacío al dar de alta por USB. */
             (N'NEXTOR') ) AS v (Nombre)
WHERE NOT EXISTS (SELECT 1 FROM dbo.CelularesCompanias c WHERE c.Nombre = v.Nombre);
GO

/* =========================================================
   5. PERMISOS DEL MÓDULO
   ---------------------------------------------------------
   Se dan al rol ADMIN; el resto de los roles se configuran
   desde Usuarios → Permisos.
   ========================================================= */
IF OBJECT_ID(N'dbo.Permisos', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.RolesSistema', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.Permisos (IdRol, Modulo, Permitido)
    SELECT r.IdRol, p.Modulo, 1
    FROM dbo.RolesSistema r
    CROSS JOIN (VALUES
        ('celulares'),
        ('cel:listado:ver'),
        ('cel:crear'),
        ('cel:editar'),
        ('cel:eliminar'),
        ('cel:restaurar'),
        ('cel:historial'),
        ('cel:pdf'),
        ('cel:responsiva:gestionar'),
        ('cel:inventario:ver'),
        ('cel:inventario:exportar'),
        ('cel:stock:ver'),
        ('cel:stock:crear'),
        ('cel:stock:editar'),
        ('cel:stock:cambiar'),
        ('cel:stock:baja'),
        ('cel:cat:ver'),
        ('cel:cat:crear'),
        ('cel:cat:editar'),
        ('cel:cat:eliminar')
    ) AS p (Modulo)
    WHERE r.Codigo = 'ADMIN'
      AND NOT EXISTS (
            SELECT 1 FROM dbo.Permisos x
            WHERE x.IdRol = r.IdRol AND x.Modulo = p.Modulo
      );
END
GO

/* =========================================================
   6. REPORTE DE VERIFICACIÓN
   ========================================================= */
SELECT 'CelularesEquipos'      AS Objeto, COUNT(*) AS Filas FROM dbo.CelularesEquipos
UNION ALL SELECT 'CelularesHistorial',    COUNT(*) FROM dbo.CelularesHistorial
UNION ALL SELECT 'CelularesMarcas',       COUNT(*) FROM dbo.CelularesMarcas
UNION ALL SELECT 'CelularesCompanias',    COUNT(*) FROM dbo.CelularesCompanias
UNION ALL SELECT 'CelularesCoordinadores',COUNT(*) FROM dbo.CelularesCoordinadores
UNION ALL SELECT 'CelularesGerentes',     COUNT(*) FROM dbo.CelularesGerentes
UNION ALL SELECT 'CelularesModelos',       COUNT(*) FROM dbo.CelularesModelos
UNION ALL SELECT 'CelularesSistemasOperativos', COUNT(*) FROM dbo.CelularesSistemasOperativos
UNION ALL SELECT 'CelularesAccesorios',    COUNT(*) FROM dbo.CelularesAccesorios
UNION ALL SELECT 'CelularesResponsivaVersiones', COUNT(*) FROM dbo.CelularesResponsivaVersiones
UNION ALL SELECT 'CelularesStockNumeros', COUNT(*) FROM dbo.CelularesStockNumeros
UNION ALL SELECT 'CelularesNumerosMovimientos', COUNT(*) FROM dbo.CelularesNumerosMovimientos;
GO
