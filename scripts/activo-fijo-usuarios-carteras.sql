/* =========================================================
   ACTIVO FIJO — RELACIÓN PERSONA ↔ CARTERA (tabla puente)
   ---------------------------------------------------------
   Problema que resuelve
   ---------------------
   dbo.ActivoFijoUsuariosAsignados sólo guarda el nombre de la persona:
   no dice a qué cartera pertenece. Por eso en Responsivas (y en el resto
   de los DDL) había que elegir la persona en una lista y la cartera en
   otra lista independiente, sin ninguna relación entre ambas.

   Una persona PUEDE estar en varias carteras, así que la relación es N:M
   y necesita tabla puente (3FN):

       dbo.ActivoFijoUsuariosCarteras
           IdUsuarioAsignado → ActivoFijoUsuariosAsignados
           IdCartera         → ActivoFijoCarteras
           IdPuesto          → ActivoFijoPuestos   (opcional, por cartera)
           Correo            (opcional, por cartera)
           Predeterminada    (a lo más una por persona)

   ¿Por qué IdPuesto y Correo viven aquí y no en el catálogo de personas?
   Porque la misma persona suele tener un puesto distinto según la cartera
   (agente en una, supervisor en otra) y correo distinto por cliente. Si
   se guardaran en el catálogo se perdería esa diferencia. La aplicación
   los usa para autollenar el formulario al elegir a la persona y, al
   guardar una responsiva, aprende/actualiza el par sola.

   Este script es IDEMPOTENTE: se puede correr varias veces.
   Uso:
       npx electron scripts/_run-sql.js scripts/activo-fijo-usuarios-carteras.sql

   NO borra ni modifica responsivas: sólo lee de ellas para sembrar la
   relación con datos que YA existen.
   ========================================================= */

SET NOCOUNT ON;

/* ---------------------------------------------------------
   1. Tabla puente
   --------------------------------------------------------- */
IF OBJECT_ID(N'dbo.ActivoFijoUsuariosCarteras', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ActivoFijoUsuariosCarteras
    (
        IdUsuarioCartera   INT IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_ActivoFijoUsuariosCarteras PRIMARY KEY,
        IdUsuarioAsignado  INT               NOT NULL,  -- dbo.ActivoFijoUsuariosAsignados.IdUsuarioAsignado
        IdCartera          INT               NOT NULL,  -- dbo.ActivoFijoCarteras.IdCartera
        IdPuesto           INT               NULL,      -- dbo.ActivoFijoPuestos.IdPuesto
        Correo             NVARCHAR(150)     NULL,
        Predeterminada     BIT               NOT NULL
            CONSTRAINT DF_UsuariosCarteras_Predeterminada DEFAULT (0),
        Activo             BIT               NOT NULL
            CONSTRAINT DF_UsuariosCarteras_Activo DEFAULT (1),
        FechaAlta          DATETIME2(0)      NOT NULL
            CONSTRAINT DF_UsuariosCarteras_FechaAlta DEFAULT (GETDATE()),
        FechaModificacion  DATETIME2(0)      NULL
    );
END;

/* 1b. Procedencia de la relación. Sirve para auditar de dónde salió cada
   par: 'responsiva' (lo aprendió una responsiva guardada), 'inventario'
   (lo dedujo el equipo asignado a esa persona) o 'manual' (lo capturó
   alguien a mano). Se agrega aparte para no romper instalaciones previas. */
IF COL_LENGTH(N'dbo.ActivoFijoUsuariosCarteras', N'Origen') IS NULL
    ALTER TABLE dbo.ActivoFijoUsuariosCarteras
        ADD Origen NVARCHAR(20) NOT NULL
            CONSTRAINT DF_UsuariosCarteras_Origen DEFAULT (N'manual');

/* ---------------------------------------------------------
   2. FKs (se agregan aparte para poder re-correr el script)
   --------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_UsuariosCarteras_Usuario')
    ALTER TABLE dbo.ActivoFijoUsuariosCarteras
        ADD CONSTRAINT FK_UsuariosCarteras_Usuario
        FOREIGN KEY (IdUsuarioAsignado)
        REFERENCES dbo.ActivoFijoUsuariosAsignados (IdUsuarioAsignado);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_UsuariosCarteras_Cartera')
    ALTER TABLE dbo.ActivoFijoUsuariosCarteras
        ADD CONSTRAINT FK_UsuariosCarteras_Cartera
        FOREIGN KEY (IdCartera)
        REFERENCES dbo.ActivoFijoCarteras (IdCartera);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_UsuariosCarteras_Puesto')
    ALTER TABLE dbo.ActivoFijoUsuariosCarteras
        ADD CONSTRAINT FK_UsuariosCarteras_Puesto
        FOREIGN KEY (IdPuesto)
        REFERENCES dbo.ActivoFijoPuestos (IdPuesto);

/* ---------------------------------------------------------
   3. Índices
   Un par (persona, cartera) no puede repetirse.
   A lo más UNA cartera predeterminada por persona: eso lo garantiza el
   índice filtrado, no la aplicación (así nunca hay dos "principales").
   --------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'UX_UsuariosCarteras_Par'
                 AND object_id = OBJECT_ID(N'dbo.ActivoFijoUsuariosCarteras'))
    CREATE UNIQUE INDEX UX_UsuariosCarteras_Par
        ON dbo.ActivoFijoUsuariosCarteras (IdUsuarioAsignado, IdCartera);

IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'UX_UsuariosCarteras_Predeterminada'
                 AND object_id = OBJECT_ID(N'dbo.ActivoFijoUsuariosCarteras'))
    CREATE UNIQUE INDEX UX_UsuariosCarteras_Predeterminada
        ON dbo.ActivoFijoUsuariosCarteras (IdUsuarioAsignado)
        WHERE Predeterminada = 1;

IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = N'IX_UsuariosCarteras_Cartera'
                 AND object_id = OBJECT_ID(N'dbo.ActivoFijoUsuariosCarteras'))
    CREATE INDEX IX_UsuariosCarteras_Cartera
        ON dbo.ActivoFijoUsuariosCarteras (IdCartera)
        INCLUDE (IdUsuarioAsignado, Predeterminada);
GO

/* ---------------------------------------------------------
   4. Siembra con lo que YA está en las responsivas
   Cada responsiva histórica liga IdUsuarioRecibe + IdCartera: es la
   evidencia real de la relación, no una suposición. Se toma el puesto y
   el correo más recientes de ese par.
   --------------------------------------------------------- */
;WITH pares AS (
    SELECT
        r.IdUsuarioRecibe                       AS IdUsuarioAsignado,
        r.IdCartera,
        COUNT(*)                                AS Usos,
        MAX(r.FechaAsignacion)                  AS UltimaFecha
    FROM dbo.ActivoFijoResponsivas r
    WHERE r.IdUsuarioRecibe IS NOT NULL
      AND r.IdCartera       IS NOT NULL
    GROUP BY r.IdUsuarioRecibe, r.IdCartera
),
ultimo AS (
    SELECT
        p.IdUsuarioAsignado,
        p.IdCartera,
        p.Usos,
        (
            SELECT TOP (1) r2.IdPuesto
            FROM dbo.ActivoFijoResponsivas r2
            WHERE r2.IdUsuarioRecibe = p.IdUsuarioAsignado
              AND r2.IdCartera       = p.IdCartera
              AND r2.IdPuesto IS NOT NULL
            ORDER BY r2.FechaAsignacion DESC, r2.IdResponsiva DESC
        ) AS IdPuesto,
        (
            SELECT TOP (1) NULLIF(LTRIM(RTRIM(r3.CorreoRecibe)), '')
            FROM dbo.ActivoFijoResponsivas r3
            WHERE r3.IdUsuarioRecibe = p.IdUsuarioAsignado
              AND r3.IdCartera       = p.IdCartera
              AND NULLIF(LTRIM(RTRIM(r3.CorreoRecibe)), '') IS NOT NULL
            ORDER BY r3.FechaAsignacion DESC, r3.IdResponsiva DESC
        ) AS Correo
    FROM pares p
)
INSERT INTO dbo.ActivoFijoUsuariosCarteras
    (IdUsuarioAsignado, IdCartera, IdPuesto, Correo, Predeterminada, Activo, Origen)
SELECT
    u.IdUsuarioAsignado,
    u.IdCartera,
    /* Sólo se guarda el puesto si sigue existiendo en el catálogo: la FK
       rechazaría un Id huérfano y tumbaría toda la siembra. */
    CASE WHEN EXISTS (SELECT 1 FROM dbo.ActivoFijoPuestos pu WHERE pu.IdPuesto = u.IdPuesto)
         THEN u.IdPuesto ELSE NULL END,
    u.Correo,
    0,
    1,
    N'responsiva'
FROM ultimo u
WHERE NOT EXISTS (
        SELECT 1
        FROM dbo.ActivoFijoUsuariosCarteras x
        WHERE x.IdUsuarioAsignado = u.IdUsuarioAsignado
          AND x.IdCartera         = u.IdCartera
      );
GO

/* ---------------------------------------------------------
   4b. Siembra con el INVENTARIO
   ActivoFijoEquipos guarda a la vez IdUsuarioAsignado (con FK al catálogo
   de personas) y IdCartera: un equipo entregado a alguien en cierta cartera
   es prueba de que esa persona atiende esa cartera. No hay puesto ni correo
   aquí, así que entran en NULL (se aprenden al guardar la responsiva).
   Sirve para dejar cubierta a la gente que nunca ha tenido responsiva.
   --------------------------------------------------------- */
INSERT INTO dbo.ActivoFijoUsuariosCarteras
    (IdUsuarioAsignado, IdCartera, IdPuesto, Correo, Predeterminada, Activo, Origen)
SELECT
    af.IdUsuarioAsignado,
    af.IdCartera,
    NULL,
    NULL,
    0,
    1,
    N'inventario'
FROM dbo.ActivoFijoEquipos af
INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = af.IdUsuarioAsignado
INNER JOIN dbo.ActivoFijoCarteras           c  ON c.IdCartera         = af.IdCartera
WHERE af.IdUsuarioAsignado IS NOT NULL
  AND af.IdCartera         IS NOT NULL
  AND NOT EXISTS (
        SELECT 1
        FROM dbo.ActivoFijoUsuariosCarteras x
        WHERE x.IdUsuarioAsignado = af.IdUsuarioAsignado
          AND x.IdCartera         = af.IdCartera
      )
GROUP BY af.IdUsuarioAsignado, af.IdCartera;
GO

/* ---------------------------------------------------------
   5. Cartera predeterminada por persona
   · Si la persona sólo tiene UNA cartera, esa es la predeterminada.
   · Si tiene varias, la más usada (responsivas + equipos); el desempate
     es la más reciente y luego el nombre de la cartera.
   Nunca se pisa una predeterminada que ya exista.
   --------------------------------------------------------- */
UPDATE uc
   SET uc.Predeterminada = 1,
       uc.FechaModificacion = GETDATE()
FROM dbo.ActivoFijoUsuariosCarteras uc
WHERE uc.Predeterminada = 0
  AND (SELECT COUNT(*) FROM dbo.ActivoFijoUsuariosCarteras y
       WHERE y.IdUsuarioAsignado = uc.IdUsuarioAsignado AND y.Activo = 1) = 1
  AND NOT EXISTS (SELECT 1 FROM dbo.ActivoFijoUsuariosCarteras z
                  WHERE z.IdUsuarioAsignado = uc.IdUsuarioAsignado
                    AND z.Predeterminada = 1);
GO

/* ---------------------------------------------------------
   5b. Varias carteras: la más usada
   --------------------------------------------------------- */
;WITH usos AS (
    SELECT r.IdUsuarioRecibe AS IdUsuarioAsignado, r.IdCartera,
           COUNT(*) AS Usos, MAX(r.FechaAsignacion) AS UltimaFecha
    FROM dbo.ActivoFijoResponsivas r
    WHERE r.IdUsuarioRecibe IS NOT NULL
      AND r.IdCartera       IS NOT NULL
    GROUP BY r.IdUsuarioRecibe, r.IdCartera
    UNION ALL
    SELECT af.IdUsuarioAsignado, af.IdCartera,
           COUNT(*) AS Usos, CAST(NULL AS DATETIME2(0)) AS UltimaFecha
    FROM dbo.ActivoFijoEquipos af
    WHERE af.IdUsuarioAsignado IS NOT NULL
      AND af.IdCartera         IS NOT NULL
    GROUP BY af.IdUsuarioAsignado, af.IdCartera
),
sumado AS (
    SELECT IdUsuarioAsignado, IdCartera,
           SUM(Usos) AS Usos, MAX(UltimaFecha) AS UltimaFecha
    FROM usos
    GROUP BY IdUsuarioAsignado, IdCartera
),
elegida AS (
    SELECT IdUsuarioAsignado, IdCartera,
        ROW_NUMBER() OVER (
            PARTITION BY IdUsuarioAsignado
            ORDER BY Usos DESC, UltimaFecha DESC, IdCartera
        ) AS Lugar
    FROM sumado
)
UPDATE uc
   SET uc.Predeterminada = 1,
       uc.FechaModificacion = GETDATE()
FROM dbo.ActivoFijoUsuariosCarteras uc
INNER JOIN elegida e
        ON e.IdUsuarioAsignado = uc.IdUsuarioAsignado
       AND e.IdCartera         = uc.IdCartera
WHERE e.Lugar = 1
  AND uc.Predeterminada = 0
  /* Si la persona ya tiene una predeterminada (capturada a mano), se
     respeta: sólo se marca cuando no hay ninguna. */
  AND NOT EXISTS (
        SELECT 1 FROM dbo.ActivoFijoUsuariosCarteras y
        WHERE y.IdUsuarioAsignado = uc.IdUsuarioAsignado
          AND y.Predeterminada = 1
          AND y.IdUsuarioCartera <> uc.IdUsuarioCartera
      );
GO

/* ---------------------------------------------------------
   5c. Marca la procedencia de las filas que ya existían antes de tener
   la columna Origen, usando la misma evidencia.
   --------------------------------------------------------- */
UPDATE uc
   SET uc.Origen = N'responsiva'
FROM dbo.ActivoFijoUsuariosCarteras uc
WHERE uc.Origen = N'manual'
  AND EXISTS (SELECT 1 FROM dbo.ActivoFijoResponsivas r
              WHERE r.IdUsuarioRecibe = uc.IdUsuarioAsignado
                AND r.IdCartera       = uc.IdCartera);
GO

/* ---------------------------------------------------------
   6. Verificación
   --------------------------------------------------------- */
SELECT 'Tabla creada' AS Paso, OBJECT_ID(N'dbo.ActivoFijoUsuariosCarteras', N'U') AS Objeto;

SELECT
    (SELECT COUNT(*) FROM dbo.ActivoFijoUsuariosCarteras)                    AS Relaciones,
    (SELECT COUNT(DISTINCT IdUsuarioAsignado) FROM dbo.ActivoFijoUsuariosCarteras) AS Personas,
    (SELECT COUNT(DISTINCT IdCartera)         FROM dbo.ActivoFijoUsuariosCarteras) AS Carteras,
    (SELECT COUNT(*) FROM dbo.ActivoFijoUsuariosCarteras WHERE Predeterminada = 1) AS Predeterminadas;

SELECT TOP (20)
    uc.IdUsuarioCartera,
    ua.Nombre        AS Persona,
    c.Nombre         AS Cartera,
    p.Nombre         AS Puesto,
    uc.Correo,
    uc.Predeterminada,
    uc.Activo
FROM dbo.ActivoFijoUsuariosCarteras uc
INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = uc.IdUsuarioAsignado
INNER JOIN dbo.ActivoFijoCarteras           c  ON c.IdCartera          = uc.IdCartera
LEFT  JOIN dbo.ActivoFijoPuestos            p  ON p.IdPuesto           = uc.IdPuesto
ORDER BY ua.Nombre, uc.Predeterminada DESC, c.Nombre;
