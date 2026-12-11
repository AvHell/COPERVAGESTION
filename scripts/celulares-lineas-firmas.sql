/* =========================================================================
   CELULARES · LÍNEAS MÚLTIPLES (WhatsApp normal / Business)
              Y FIRMA DIGITAL DE LA RESPONSIVA
   -------------------------------------------------------------------------
   Script ADITIVO e IDEMPOTENTE. Se puede correr varias veces sin daño.

   Qué agrega
   ----------
   1. dbo.CelularesEquiposLineas
        Antes un teléfono tenía UN número (CelularesEquipos.NoTelefono).
        Ahora puede tener varias LÍNEAS; cada línea dice de qué compañía es
        y qué WhatsApp tiene:
            'Ninguno' | 'WhatsApp' | 'WhatsApp Business'
        La línea marcada EsPrincipal = 1 es la que se sigue copiando en
        CelularesEquipos.NoTelefono (compatibilidad con el listado, el
        stock de números, el PDF y el alta por USB, que no cambian).

   2. dbo.CelularesFirmas
        Solicitudes de firma digital de la responsiva. La firma se captura
        FUERA de esta app (página ASPX del cliente), pero contra ESTA misma
        base de datos: aquí vive el token y el estado.
        Ciclo de vida: 'Pendiente' → 'Firmada' | 'Cancelada' | 'Expirada'.

   3. Permiso 'cel:firma:gestionar' para el rol ADMIN.

   Lo que NO toca
   --------------
   · No modifica CelularesEquipos ni CelularesStockNumeros.
   · No borra datos: sólo rellena líneas principales de lo ya capturado.
   · No crea llaves foráneas hacia dbo.Usuarios (los módulos de este sistema
     sólo leen esa tabla por JOIN).

   Contrato para la página externa de firma (.html + API .aspx)
   -------------------------------------------------------------
   La app genera una liga:  <base>/FirmaCelular.html?token=<Token>
   La página es HTML y JavaScript puros (no tiene código de servidor). Le
   pide los datos a firma.aspx, una página de UN solo archivo: no hay .cs,
   ni bin/, ni Web.config, ni paso de compilación; el hosting la compila la
   primera vez que alguien abre la liga. Esa página hace estas dos
   operaciones:
      1. Leer  SELECT * FROM dbo.CelularesFirmas WHERE Token = @Token
      2. Mostrar los datos del teléfono (JOIN a CelularesEquipos).
      3. Al firmar, hacer UPDATE de ESA fila con:
             Estado         = 'Firmada'
             FechaFirma     = GETDATE()            (o UTC y aquí se ajusta)
             NombreFirmante = @NombreFirmante
             CorreoFirmante = @CorreoFirmante
             FirmaTexto     = @FirmaTexto          (trazo en base64 / JSON)
             HashDocumento  = @HashDocumento
             IpCliente      = @IpCliente
         ...siempre con  AND Estado = N'Pendiente'.
      4. No insertar filas nuevas: el token ya existe y es único.
   Nada más de este módulo depende de esa página: si no está publicada, la
   app sólo muestra la liga y la solicitud queda 'Pendiente'.
   ========================================================================= */

SET NOCOUNT ON;
GO

/* =========================================================================
   1. LÍNEAS DEL TELÉFONO
   ========================================================================= */
IF OBJECT_ID(N'dbo.CelularesEquiposLineas', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesEquiposLineas (
        IdLineaCelular      INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesEquiposLineas PRIMARY KEY,
        IdCelular           INT               NOT NULL,
        /* 10 dígitos; se guarda como texto para no perder ceros a la izquierda. */
        NoTelefono          NVARCHAR(30)      NOT NULL,
        IdCompaniaCelular   INT               NULL,
        /* WhatsApp que tiene ESTA línea: 'Ninguno' | 'WhatsApp' | 'WhatsApp Business' */
        TipoWhatsapp        NVARCHAR(20)      NOT NULL
            CONSTRAINT DF_CelularesEquiposLineas_Whatsapp DEFAULT (N'Ninguno'),
        EsPrincipal         BIT               NOT NULL
            CONSTRAINT DF_CelularesEquiposLineas_Principal DEFAULT (0),
        /* Orden de captura, para pintar las líneas siempre igual. */
        Orden               INT               NOT NULL
            CONSTRAINT DF_CelularesEquiposLineas_Orden DEFAULT (0),
        Activo              BIT               NOT NULL
            CONSTRAINT DF_CelularesEquiposLineas_Activo DEFAULT (1),
        FechaAlta           DATETIME          NOT NULL
            CONSTRAINT DF_CelularesEquiposLineas_FechaAlta DEFAULT (GETDATE()),
        FechaBaja           DATETIME          NULL,
        /* Observaciones por línea (p. ej. "chip de respaldo", "WA Business
           de la empresa"). */
        Observaciones       NVARCHAR(300)     NULL,
        CONSTRAINT CK_CelularesEquiposLineas_Whatsapp
            CHECK (TipoWhatsapp IN (N'Ninguno', N'WhatsApp', N'WhatsApp Business')),
        CONSTRAINT FK_CelularesEquiposLineas_Equipos
            FOREIGN KEY (IdCelular) REFERENCES dbo.CelularesEquipos (IdCelular)
            ON DELETE CASCADE,
        CONSTRAINT FK_CelularesEquiposLineas_Companias
            FOREIGN KEY (IdCompaniaCelular)
            REFERENCES dbo.CelularesCompanias (IdCompaniaCelular)
    );
END
GO

/* Un número no puede estar activo en dos líneas a la vez. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'UX_CelularesEquiposLineas_Numero'
                 AND object_id = OBJECT_ID(N'dbo.CelularesEquiposLineas'))
    CREATE UNIQUE INDEX UX_CelularesEquiposLineas_Numero
        ON dbo.CelularesEquiposLineas (NoTelefono)
        WHERE Activo = 1;
GO

/* Un solo renglón principal por teléfono. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'UX_CelularesEquiposLineas_Principal'
                 AND object_id = OBJECT_ID(N'dbo.CelularesEquiposLineas'))
    CREATE UNIQUE INDEX UX_CelularesEquiposLineas_Principal
        ON dbo.CelularesEquiposLineas (IdCelular)
        WHERE EsPrincipal = 1 AND Activo = 1;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'IX_CelularesEquiposLineas_Celular'
                 AND object_id = OBJECT_ID(N'dbo.CelularesEquiposLineas'))
    CREATE INDEX IX_CelularesEquiposLineas_Celular
        ON dbo.CelularesEquiposLineas (IdCelular, Activo, Orden);
GO

/* Relleno: cada teléfono activo con número y sin líneas capturadas recibe su
   línea principal, heredando la compañía del equipo. Idempotente. */
INSERT INTO dbo.CelularesEquiposLineas
    (IdCelular, NoTelefono, IdCompaniaCelular, TipoWhatsapp, EsPrincipal, Orden, Activo)
SELECT e.IdCelular,
       e.NoTelefono,
       e.IdCompaniaCelular,
       N'Ninguno',
       1,
       0,
       1
FROM dbo.CelularesEquipos e
WHERE e.Activo = 1
  AND ISNULL(LTRIM(RTRIM(e.NoTelefono)), N'') <> N''
  AND NOT EXISTS (
        SELECT 1 FROM dbo.CelularesEquiposLineas l
        WHERE l.IdCelular = e.IdCelular AND l.Activo = 1
  )
  AND NOT EXISTS (
        /* El índice único no admite el mismo número dos veces. */
        SELECT 1 FROM dbo.CelularesEquiposLineas l2
        WHERE l2.NoTelefono = e.NoTelefono AND l2.Activo = 1
  );
GO

/* =========================================================================
   2. FIRMA DIGITAL DE LA RESPONSIVA
   ========================================================================= */
IF OBJECT_ID(N'dbo.CelularesFirmas', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CelularesFirmas (
        IdFirmaCelular      INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_CelularesFirmas PRIMARY KEY,
        IdCelular           INT               NOT NULL,
        /* Llave que viaja en la liga de firma. Única e imposible de adivinar. */
        Token               UNIQUEIDENTIFIER  NOT NULL
            CONSTRAINT DF_CelularesFirmas_Token DEFAULT (NEWID()),
        Estado              NVARCHAR(20)      NOT NULL
            CONSTRAINT DF_CelularesFirmas_Estado DEFAULT (N'Pendiente'),
        /* Versión del PDF que se está firmando (CelularesResponsivaVersiones). */
        IdResponsivaVersion INT               NULL,
        NombreFirmante      NVARCHAR(200)     NULL,
        CorreoFirmante      NVARCHAR(200)     NULL,
        TelefonoFirmante    NVARCHAR(30)      NULL,
        /* Liga completa para abrir la firma (la arma la app con su base). */
        UrlFirma            NVARCHAR(600)     NULL,
        /* Trazo de la firma tal como lo devuelve la página externa
           (base64/JSON). No se interpreta aquí. */
        FirmaTexto          NVARCHAR(MAX)     NULL,
        HashDocumento       VARCHAR(128)      NULL,
        IpCliente           VARCHAR(64)       NULL,
        FechaSolicitud      DATETIME          NOT NULL
            CONSTRAINT DF_CelularesFirmas_Solicitud DEFAULT (GETDATE()),
        FechaFirma          DATETIME          NULL,
        FechaCancelacion    DATETIME          NULL,
        IdUsuarioSolicita   INT               NULL,
        Observaciones       NVARCHAR(600)     NULL,
        CONSTRAINT CK_CelularesFirmas_Estado
            CHECK (Estado IN (N'Pendiente', N'Firmada', N'Cancelada', N'Expirada')),
        CONSTRAINT FK_CelularesFirmas_Equipos
            FOREIGN KEY (IdCelular) REFERENCES dbo.CelularesEquipos (IdCelular)
            ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'UX_CelularesFirmas_Token'
                 AND object_id = OBJECT_ID(N'dbo.CelularesFirmas'))
    CREATE UNIQUE INDEX UX_CelularesFirmas_Token
        ON dbo.CelularesFirmas (Token);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'IX_CelularesFirmas_Celular'
                 AND object_id = OBJECT_ID(N'dbo.CelularesFirmas'))
    CREATE INDEX IX_CelularesFirmas_Celular
        ON dbo.CelularesFirmas (IdCelular, Estado, FechaSolicitud DESC);
GO

/* La campanita del módulo pregunta "¿qué está pendiente?" todo el tiempo. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'IX_CelularesFirmas_Estado'
                 AND object_id = OBJECT_ID(N'dbo.CelularesFirmas'))
    CREATE INDEX IX_CelularesFirmas_Estado
        ON dbo.CelularesFirmas (Estado, FechaSolicitud DESC);
GO

/* =========================================================================
   3. PERMISO DEL ROL ADMIN
   ========================================================================= */
IF OBJECT_ID(N'dbo.Permisos', N'U') IS NOT NULL
   AND OBJECT_ID(N'dbo.RolesSistema', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.Permisos (IdRol, Modulo, Permitido)
    SELECT r.IdRol, p.Modulo, 1
    FROM dbo.RolesSistema r
    CROSS JOIN (VALUES
        ('cel:firma:gestionar')
    ) AS p (Modulo)
    WHERE r.Codigo = 'ADMIN'
      AND NOT EXISTS (
            SELECT 1 FROM dbo.Permisos x
            WHERE x.IdRol = r.IdRol AND x.Modulo = p.Modulo
      );
END
GO

/* =========================================================================
   4. REPORTE
   ========================================================================= */
SELECT 'CelularesEquiposLineas' AS Objeto, COUNT(*) AS Filas FROM dbo.CelularesEquiposLineas
UNION ALL SELECT 'CelularesFirmas', COUNT(*) FROM dbo.CelularesFirmas
UNION ALL SELECT 'LineasPendientesDeRelleno',
                 (SELECT COUNT(*) FROM dbo.CelularesEquipos e
                  WHERE e.Activo = 1
                    AND ISNULL(LTRIM(RTRIM(e.NoTelefono)), N'') <> N''
                    AND NOT EXISTS (SELECT 1 FROM dbo.CelularesEquiposLineas l
                                    WHERE l.IdCelular = e.IdCelular AND l.Activo = 1));
GO
