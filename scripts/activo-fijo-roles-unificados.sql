/* =========================================================
   ROLES UNIFICADOS — PERSONA ↔ CARTERA ↔ ROL
   ---------------------------------------------------------
   PROBLEMA QUE RESUELVE
   El módulo de Celulares tenía DOS catálogos de personas que en
   realidad son ROLES:

       dbo.CelularesCoordinadores   (2 personas)
       dbo.CelularesGerentes        (4 personas)

   Y además una tabla puente propia para decir qué gerente y qué
   coordinador atienden cada cartera:

       dbo.CelularesCarteraResponsables

   Mientras tanto, Activo Fijo / Responsivas ya tenían el lugar
   correcto para lo mismo:

       dbo.ActivoFijoUsuariosAsignados   → la PERSONA (una sola vez)
       dbo.ActivoFijoPuestos             → el ROL (GERENTE, COORDINADOR…)
       dbo.ActivoFijoUsuariosCarteras    → persona + cartera + puesto

   Es decir: el rol de una persona en una cartera ya se guardaba en
   IdPuesto de la tabla puente. Tener las dos tablas de Celulares
   era duplicar el mismo dato con otro Id, y por eso el mismo
   gerente aparecía dos veces (Carolina Vargas como persona 43 y
   como gerente 1).

   QUÉ HACE ESTE SCRIPT
     1. Se asegura de que existan los roles GERENTE y COORDINADOR en
        dbo.ActivoFijoPuestos (hoy son los puestos 11 y 3).
     2. Da de alta en dbo.ActivoFijoUsuariosAsignados a las personas
        que sólo existían en CelularesCoordinadores / Gerentes.
     3. Escribe en dbo.ActivoFijoUsuariosCarteras el par
        (persona, cartera, rol) con la evidencia que YA existe:
          · CelularesCarteraResponsables  (cartera → gerente/coordinador)
          · CelularesEquipos              (IdCartera + sus responsables)
     4. Remapea CelularesEquipos.IdCoordinadorCelular / IdGerenteCelular
        de Id de catálogo a IdUsuarioAsignado (la persona).
     5. Guarda las tablas viejas como _bak_* y publica VISTAS con los
        mismos nombres, de modo que todas las consultas del módulo
        (joins, selects, reportes) sigan funcionando sin cambios y con
        una sola fuente de verdad.

   RESULTADO
       UNA persona (ActivoFijoUsuariosAsignados)
       UN  rol     (ActivoFijoPuestos)
       UNA relación persona+cartera+rol (ActivoFijoUsuariosCarteras)

   Es IDEMPOTENTE: se puede correr varias veces.
   Uso:
       npx electron scripts/_run-sql.js scripts/activo-fijo-roles-unificados.sql
   ========================================================= */

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

/* ---------------------------------------------------------
   1. Roles en el catálogo de puestos
   --------------------------------------------------------- */
IF NOT EXISTS (SELECT 1 FROM dbo.ActivoFijoPuestos WHERE UPPER(Nombre) = N'GERENTE')
    INSERT INTO dbo.ActivoFijoPuestos (Nombre) VALUES (N'GERENTE');

IF NOT EXISTS (SELECT 1 FROM dbo.ActivoFijoPuestos WHERE UPPER(Nombre) = N'COORDINADOR')
    INSERT INTO dbo.ActivoFijoPuestos (Nombre) VALUES (N'COORDINADOR');
GO

/* ---------------------------------------------------------
   2. Las personas de los catálogos de roles pasan al catálogo ÚNICO
   Sólo se leen las tablas viejas si todavía son tablas (no vistas),
   para que el script se pueda re-correr.
   --------------------------------------------------------- */
IF OBJECT_ID(N'dbo.CelularesCoordinadores', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.ActivoFijoUsuariosAsignados (Nombre)
    SELECT DISTINCT LTRIM(RTRIM(c.Nombre))
    FROM dbo.CelularesCoordinadores c
    WHERE c.Nombre IS NOT NULL
      AND LTRIM(RTRIM(c.Nombre)) <> ''
      AND NOT EXISTS (
            SELECT 1 FROM dbo.ActivoFijoUsuariosAsignados ua
            WHERE UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(c.Nombre)))
      );
END;

IF OBJECT_ID(N'dbo.CelularesGerentes', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.ActivoFijoUsuariosAsignados (Nombre)
    SELECT DISTINCT LTRIM(RTRIM(g.Nombre))
    FROM dbo.CelularesGerentes g
    WHERE g.Nombre IS NOT NULL
      AND LTRIM(RTRIM(g.Nombre)) <> ''
      AND NOT EXISTS (
            SELECT 1 FROM dbo.ActivoFijoUsuariosAsignados ua
            WHERE UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(g.Nombre)))
      );
END;
GO

/* ---------------------------------------------------------
   3. Relación (persona, cartera, rol) con la evidencia existente
   --------------------------------------------------------- */
DECLARE @RolGerente     INT = (SELECT MIN(IdPuesto) FROM dbo.ActivoFijoPuestos WHERE UPPER(Nombre) = N'GERENTE');
DECLARE @RolCoordinador INT = (SELECT MIN(IdPuesto) FROM dbo.ActivoFijoPuestos WHERE UPPER(Nombre) = N'COORDINADOR');

/* 3a. La tabla puente vieja: cartera → gerente / coordinador.
   Es la evidencia más fuerte que hay hoy, así que va primero. */
IF OBJECT_ID(N'dbo.CelularesCarteraResponsables', N'U') IS NOT NULL
BEGIN
    /* Gerentes */
    UPDATE uc
       SET uc.IdPuesto    = @RolGerente,
           uc.Activo      = 1,
           uc.FechaModificacion = GETDATE()
    FROM dbo.ActivoFijoUsuariosCarteras uc
    INNER JOIN dbo.CelularesCarteraResponsables r ON r.IdCartera = uc.IdCartera AND r.Activo = 1
    INNER JOIN dbo.CelularesGerentes g            ON g.IdGerenteCelular = r.IdGerenteCelular
    INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(g.Nombre)))
    WHERE uc.IdUsuarioAsignado = ua.IdUsuarioAsignado;

    INSERT INTO dbo.ActivoFijoUsuariosCarteras
        (IdUsuarioAsignado, IdCartera, IdPuesto, Correo, Predeterminada, Activo, Origen)
    SELECT ua.IdUsuarioAsignado, r.IdCartera, @RolGerente, NULL, 0, 1, N'celulares'
    FROM dbo.CelularesCarteraResponsables r
    INNER JOIN dbo.CelularesGerentes g            ON g.IdGerenteCelular = r.IdGerenteCelular
    INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(g.Nombre)))
    WHERE r.Activo = 1
      AND NOT EXISTS (
            SELECT 1 FROM dbo.ActivoFijoUsuariosCarteras x
            INNER JOIN dbo.ActivoFijoUsuariosAsignados xa ON xa.IdUsuarioAsignado = x.IdUsuarioAsignado
            WHERE LTRIM(RTRIM(xa.Nombre)) = LTRIM(RTRIM(ua.Nombre))
              AND x.IdCartera = r.IdCartera
      );

    /* Coordinadores */
    UPDATE uc
       SET uc.IdPuesto    = @RolCoordinador,
           uc.Activo      = 1,
           uc.FechaModificacion = GETDATE()
    FROM dbo.ActivoFijoUsuariosCarteras uc
    INNER JOIN dbo.CelularesCarteraResponsables r ON r.IdCartera = uc.IdCartera AND r.Activo = 1
    INNER JOIN dbo.CelularesCoordinadores c       ON c.IdCoordinadorCelular = r.IdCoordinadorCelular
    INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(c.Nombre)))
    WHERE uc.IdUsuarioAsignado = ua.IdUsuarioAsignado;

    INSERT INTO dbo.ActivoFijoUsuariosCarteras
        (IdUsuarioAsignado, IdCartera, IdPuesto, Correo, Predeterminada, Activo, Origen)
    SELECT ua.IdUsuarioAsignado, r.IdCartera, @RolCoordinador, NULL, 0, 1, N'celulares'
    FROM dbo.CelularesCarteraResponsables r
    INNER JOIN dbo.CelularesCoordinadores c       ON c.IdCoordinadorCelular = r.IdCoordinadorCelular
    INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(c.Nombre)))
    WHERE r.Activo = 1
      AND NOT EXISTS (
            SELECT 1 FROM dbo.ActivoFijoUsuariosCarteras x
            INNER JOIN dbo.ActivoFijoUsuariosAsignados xa ON xa.IdUsuarioAsignado = x.IdUsuarioAsignado
            WHERE LTRIM(RTRIM(xa.Nombre)) = LTRIM(RTRIM(ua.Nombre))
              AND x.IdCartera = r.IdCartera
      );
END;
GO

/* 3b. Lo que dicen los teléfonos: cartera + sus responsables.
   Un teléfono asignado en la cartera X con gerente G prueba que G
   atiende esa cartera. */
DECLARE @RolG INT = (SELECT MIN(IdPuesto) FROM dbo.ActivoFijoPuestos WHERE UPPER(Nombre) = N'GERENTE');
DECLARE @RolC INT = (SELECT MIN(IdPuesto) FROM dbo.ActivoFijoPuestos WHERE UPPER(Nombre) = N'COORDINADOR');

IF OBJECT_ID(N'dbo.CelularesGerentes', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.ActivoFijoUsuariosCarteras
        (IdUsuarioAsignado, IdCartera, IdPuesto, Correo, Predeterminada, Activo, Origen)
    SELECT DISTINCT ua.IdUsuarioAsignado, e.IdCartera, @RolG, NULL, 0, 1, N'celulares'
    FROM dbo.CelularesEquipos e
    INNER JOIN dbo.CelularesGerentes g            ON g.IdGerenteCelular = e.IdGerenteCelular
    INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(g.Nombre)))
    WHERE e.IdCartera IS NOT NULL
      AND NOT EXISTS (
            SELECT 1 FROM dbo.ActivoFijoUsuariosCarteras x
            WHERE x.IdUsuarioAsignado = ua.IdUsuarioAsignado
              AND x.IdCartera         = e.IdCartera
      );
END;

IF OBJECT_ID(N'dbo.CelularesCoordinadores', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.ActivoFijoUsuariosCarteras
        (IdUsuarioAsignado, IdCartera, IdPuesto, Correo, Predeterminada, Activo, Origen)
    SELECT DISTINCT ua.IdUsuarioAsignado, e.IdCartera, @RolC, NULL, 0, 1, N'celulares'
    FROM dbo.CelularesEquipos e
    INNER JOIN dbo.CelularesCoordinadores c       ON c.IdCoordinadorCelular = e.IdCoordinadorCelular
    INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(c.Nombre)))
    WHERE e.IdCartera IS NOT NULL
      AND NOT EXISTS (
            SELECT 1 FROM dbo.ActivoFijoUsuariosCarteras x
            WHERE x.IdUsuarioAsignado = ua.IdUsuarioAsignado
              AND x.IdCartera         = e.IdCartera
      );
END;
GO

/* ---------------------------------------------------------
   4. Remapeo de los teléfonos: Id de catálogo → Id de persona
   Se hace por NOMBRE, que es el dato que comparten ambos mundos.
   Las FK hacia los catálogos viejos se quitan antes: el Id nuevo es
   la persona, y además las vistas del paso 6 no pueden ser destino
   de una llave foránea.
   --------------------------------------------------------- */
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_CelularesEquipos_Coordinadores')
    ALTER TABLE dbo.CelularesEquipos DROP CONSTRAINT FK_CelularesEquipos_Coordinadores;

IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_CelularesEquipos_Gerentes')
    ALTER TABLE dbo.CelularesEquipos DROP CONSTRAINT FK_CelularesEquipos_Gerentes;
GO
IF OBJECT_ID(N'dbo.CelularesGerentes', N'U') IS NOT NULL
    UPDATE e
       SET e.IdGerenteCelular = ua.IdUsuarioAsignado
    FROM dbo.CelularesEquipos e
    INNER JOIN dbo.CelularesGerentes g            ON g.IdGerenteCelular = e.IdGerenteCelular
    INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(g.Nombre)))
    WHERE ua.IdUsuarioAsignado <> e.IdGerenteCelular;

IF OBJECT_ID(N'dbo.CelularesCoordinadores', N'U') IS NOT NULL
    UPDATE e
       SET e.IdCoordinadorCelular = ua.IdUsuarioAsignado
    FROM dbo.CelularesEquipos e
    INNER JOIN dbo.CelularesCoordinadores c       ON c.IdCoordinadorCelular = e.IdCoordinadorCelular
    INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON UPPER(LTRIM(RTRIM(ua.Nombre))) = UPPER(LTRIM(RTRIM(c.Nombre)))
    WHERE ua.IdUsuarioAsignado <> e.IdCoordinadorCelular;
GO

/* ---------------------------------------------------------
   5. Baja de la duplicación (las FK ya se quitaron en el paso 4)
   --------------------------------------------------------- */
GO

/* Respaldo: la tabla original se conserva con prefijo _bak_ (no se borra
   nada de forma definitiva). */
IF OBJECT_ID(N'dbo.CelularesCoordinadores', N'U') IS NOT NULL
    EXEC sp_rename 'dbo.CelularesCoordinadores', '_bak_CelularesCoordinadores';

IF OBJECT_ID(N'dbo.CelularesGerentes', N'U') IS NOT NULL
    EXEC sp_rename 'dbo.CelularesGerentes', '_bak_CelularesGerentes';

IF OBJECT_ID(N'dbo.CelularesCarteraResponsables', N'U') IS NOT NULL
    EXEC sp_rename 'dbo.CelularesCarteraResponsables', '_bak_CelularesCarteraResponsables';
GO

/* ---------------------------------------------------------
   6. Vistas con los nombres de siempre
   Devuelven PERSONAS con ese rol en alguna cartera. Los Id que
   publican son IdUsuarioAsignado, que es lo que ya guardan los
   teléfonos después del remapeo del paso 4.
   --------------------------------------------------------- */
IF OBJECT_ID(N'dbo.CelularesCoordinadores', N'V') IS NULL
    EXEC(N'
        CREATE VIEW dbo.CelularesCoordinadores
        AS
        SELECT ua.IdUsuarioAsignado AS IdCoordinadorCelular,
               ua.Nombre,
               ua.Activo,
               MIN(uc.FechaAlta)     AS FechaAlta
        FROM dbo.ActivoFijoUsuariosCarteras uc
        INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = uc.IdUsuarioAsignado
        INNER JOIN dbo.ActivoFijoPuestos p            ON p.IdPuesto          = uc.IdPuesto
        WHERE uc.Activo = 1
          AND UPPER(LTRIM(RTRIM(p.Nombre))) = N''COORDINADOR''
        GROUP BY ua.IdUsuarioAsignado, ua.Nombre, ua.Activo
    ');

IF OBJECT_ID(N'dbo.CelularesGerentes', N'V') IS NULL
    EXEC(N'
        CREATE VIEW dbo.CelularesGerentes
        AS
        SELECT ua.IdUsuarioAsignado AS IdGerenteCelular,
               ua.Nombre,
               ua.Activo,
               MIN(uc.FechaAlta)     AS FechaAlta
        FROM dbo.ActivoFijoUsuariosCarteras uc
        INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = uc.IdUsuarioAsignado
        INNER JOIN dbo.ActivoFijoPuestos p            ON p.IdPuesto          = uc.IdPuesto
        WHERE uc.Activo = 1
          AND UPPER(LTRIM(RTRIM(p.Nombre))) = N''GERENTE''
        GROUP BY ua.IdUsuarioAsignado, ua.Nombre, ua.Activo
    ');

/* Un renglón por cartera activa con su gerente y su coordinador, tal como
   los lee la pantalla (un solo select por cartera). */
IF OBJECT_ID(N'dbo.CelularesCarteraResponsables', N'V') IS NULL
    EXEC(N'
        CREATE VIEW dbo.CelularesCarteraResponsables
        AS
        SELECT ca.IdCartera,
               g.IdGerenteCelular,
               c.IdCoordinadorCelular,
               CAST(1 AS BIT) AS Activo
        FROM dbo.ActivoFijoCarteras ca
        OUTER APPLY (
            SELECT TOP (1) ua.IdUsuarioAsignado AS IdGerenteCelular
            FROM dbo.ActivoFijoUsuariosCarteras uc
            INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = uc.IdUsuarioAsignado
            INNER JOIN dbo.ActivoFijoPuestos p            ON p.IdPuesto          = uc.IdPuesto
            WHERE uc.IdCartera = ca.IdCartera AND uc.Activo = 1 AND ua.Activo = 1
              AND UPPER(LTRIM(RTRIM(p.Nombre))) = N''GERENTE''
            ORDER BY uc.Predeterminada DESC, ua.Nombre
        ) g
        OUTER APPLY (
            SELECT TOP (1) ua.IdUsuarioAsignado AS IdCoordinadorCelular
            FROM dbo.ActivoFijoUsuariosCarteras uc
            INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = uc.IdUsuarioAsignado
            INNER JOIN dbo.ActivoFijoPuestos p            ON p.IdPuesto          = uc.IdPuesto
            WHERE uc.IdCartera = ca.IdCartera AND uc.Activo = 1 AND ua.Activo = 1
              AND UPPER(LTRIM(RTRIM(p.Nombre))) = N''COORDINADOR''
            ORDER BY uc.Predeterminada DESC, ua.Nombre
        ) c
    ');
GO

/* ---------------------------------------------------------
   7. Verificación
   --------------------------------------------------------- */
SELECT 'Coordinadores (vista)' AS Que, COUNT(*) AS N FROM dbo.CelularesCoordinadores
UNION ALL SELECT 'Gerentes (vista)', COUNT(*) FROM dbo.CelularesGerentes
UNION ALL SELECT 'Carteras con gerente', COUNT(*) FROM dbo.CelularesCarteraResponsables WHERE IdGerenteCelular IS NOT NULL
UNION ALL SELECT 'Carteras con coordinador', COUNT(*) FROM dbo.CelularesCarteraResponsables WHERE IdCoordinadorCelular IS NOT NULL
UNION ALL SELECT 'Relaciones persona-cartera-rol', COUNT(*) FROM dbo.ActivoFijoUsuariosCarteras WHERE Activo = 1
UNION ALL SELECT 'Teléfonos con gerente', COUNT(*) FROM dbo.CelularesEquipos WHERE IdGerenteCelular IS NOT NULL
UNION ALL SELECT 'Teléfonos con coordinador', COUNT(*) FROM dbo.CelularesEquipos WHERE IdCoordinadorCelular IS NOT NULL;

SELECT e.IdCelular, e.NombreTelefono,
       ua.Nombre AS Persona, c.Nombre AS Cartera, p.Nombre AS Rol
FROM dbo.ActivoFijoUsuariosCarteras uc
INNER JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado = uc.IdUsuarioAsignado
INNER JOIN dbo.ActivoFijoCarteras c           ON c.IdCartera          = uc.IdCartera
INNER JOIN dbo.ActivoFijoPuestos p            ON p.IdPuesto           = uc.IdPuesto
LEFT  JOIN dbo.CelularesEquipos e             ON e.IdCartera          = uc.IdCartera
WHERE UPPER(LTRIM(RTRIM(p.Nombre))) IN (N'GERENTE', N'COORDINADOR')
ORDER BY c.Nombre, p.Nombre, ua.Nombre;
GO
