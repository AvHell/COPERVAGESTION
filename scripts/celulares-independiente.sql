/* =========================================================
   CELULARES INDEPENDIENTE — MIGRACIÓN IDEMPOTENTE
   ---------------------------------------------------------
   Retira el vínculo antiguo con Activo Fijo, preserva fichas e
   historial y sincroniza asignaciones de stock inequívocas.

   Ejecutar:
     npx electron scripts/_run-sql.js scripts/celulares-independiente.sql
   ========================================================= */
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.CelularesEquipos', N'IdActivoFijoEQ') IS NOT NULL
    BEGIN
        IF EXISTS (
            SELECT 1
            FROM sys.foreign_key_columns fkc
            INNER JOIN sys.columns c
                ON c.object_id = fkc.parent_object_id
               AND c.column_id = fkc.parent_column_id
            WHERE fkc.parent_object_id = OBJECT_ID(N'dbo.CelularesEquipos')
              AND c.name = N'IdActivoFijoEQ'
        ) OR EXISTS (
            SELECT 1
            FROM sys.foreign_key_columns fkc
            INNER JOIN sys.columns c
                ON c.object_id = fkc.referenced_object_id
               AND c.column_id = fkc.referenced_column_id
            WHERE fkc.referenced_object_id = OBJECT_ID(N'dbo.CelularesEquipos')
              AND c.name = N'IdActivoFijoEQ'
        )
        BEGIN
            THROW 50000, N'No se retiró el vínculo: existe una llave foránea no contemplada.', 1;
        END;

        IF EXISTS (
            SELECT 1
            FROM sys.indexes
            WHERE object_id = OBJECT_ID(N'dbo.CelularesEquipos')
              AND name = N'UX_CelularesEquipos_ActivoFijo'
        )
        BEGIN
            DROP INDEX UX_CelularesEquipos_ActivoFijo ON dbo.CelularesEquipos;
        END;

        IF EXISTS (
            SELECT 1
            FROM sys.index_columns ic
            INNER JOIN sys.columns c
                ON c.object_id = ic.object_id
               AND c.column_id = ic.column_id
            WHERE ic.object_id = OBJECT_ID(N'dbo.CelularesEquipos')
              AND c.name = N'IdActivoFijoEQ'
        )
        BEGIN
            THROW 50000, N'No se retiró el vínculo: existe otro índice sobre IdActivoFijoEQ.', 1;
        END;

        ALTER TABLE dbo.CelularesEquipos DROP COLUMN IdActivoFijoEQ;
    END;

    /* Repara números que ya figuran en un teléfono activo pero quedaron
       como disponibles en stock. Sólo toca coincidencias unívocas. */
    IF OBJECT_ID(N'dbo.CelularesStockNumeros', N'U') IS NOT NULL
       AND OBJECT_ID(N'dbo.CelularesNumerosMovimientos', N'U') IS NOT NULL
    BEGIN
        DECLARE @AsignacionesReparadas TABLE (
            IdStockNumero INT,
            NoTelefono NVARCHAR(30),
            IdCelular INT,
            NombreCelular NVARCHAR(150),
            IdUsuarioAsignado INT,
            UsuarioDestino NVARCHAR(150),
            IdCartera INT,
            CarteraDestino NVARCHAR(150)
        );

        ;WITH candidatos AS (
            SELECT e.IdCelular, e.NoTelefono, e.NombreTelefono,
                   e.IdCompaniaCelular,
                   e.IdUsuarioAsignado, ua.Nombre AS UsuarioDestino,
                   e.IdCartera, car.Nombre AS CarteraDestino,
                   COUNT(*) OVER (PARTITION BY e.NoTelefono) AS Coincidencias
            FROM dbo.CelularesEquipos e
            LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua
                ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
            LEFT JOIN dbo.ActivoFijoCarteras car
                ON car.IdCartera = e.IdCartera
            WHERE e.Activo = 1
              AND ISNULL(e.NoTelefono, N'') <> N''
        )
        UPDATE s
        SET Estado = N'Asignado',
            IdCelular = e.IdCelular,
            IdCompaniaCelular = COALESCE(e.IdCompaniaCelular, s.IdCompaniaCelular),
            FechaModificacion = DATEADD(HOUR, -6, SYSUTCDATETIME())
        OUTPUT inserted.IdStockNumero, inserted.NoTelefono,
               e.IdCelular, e.NombreTelefono, e.IdUsuarioAsignado,
               e.UsuarioDestino, e.IdCartera, e.CarteraDestino
        INTO @AsignacionesReparadas
        FROM dbo.CelularesStockNumeros s
        INNER JOIN candidatos e ON e.NoTelefono = s.NoTelefono
        WHERE e.Coincidencias = 1
          AND s.Estado = N'Disponible'
          AND s.IdCelular IS NULL;

        INSERT INTO dbo.CelularesNumerosMovimientos (
            IdStockNumero, NoTelefono, Accion,
            IdCelularDestino, NombreCelularDestino,
            IdUsuarioAsignadoDestino, UsuarioDestino,
            IdCarteraDestino, CarteraDestino,
            Motivo, Usuario, Fecha
        )
        SELECT IdStockNumero, NoTelefono, N'Asignacion',
               IdCelular, NombreCelular, IdUsuarioAsignado, UsuarioDestino,
               IdCartera, CarteraDestino,
               N'Sincronización de asignación existente desde CelularesEquipos',
               N'Migración de Celulares',
               DATEADD(HOUR, -6, SYSUTCDATETIME())
        FROM @AsignacionesReparadas;
    END;

    COMMIT TRANSACTION;
    SELECT N'Celulares quedó independiente y las asignaciones de stock fueron verificadas.' AS Resultado;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
