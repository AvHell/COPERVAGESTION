SET NOCOUNT ON;

SELECT 'TRG_UPDATE' AS Bloque, OBJECT_DEFINITION(OBJECT_ID(N'dbo.trg_AFE_AfterUpdate')) AS Definicion;
SELECT 'TRG_INSERT' AS Bloque, OBJECT_DEFINITION(OBJECT_ID(N'dbo.trg_AFE_AfterInsert')) AS Definicion;

SELECT 'FICHAS' AS Bloque, e.IdCelular, e.IdActivoFijoEQ, e.NombreTelefono, e.NoTelefono,
       e.IdCompaniaCelular, e.IdPuesto, e.Activo,
       CONVERT(varchar(19), e.FechaAlta, 120) AS FechaAlta
FROM dbo.CelularesEquipos e;

SELECT 'STOCK' AS Bloque, s.IdStockNumero, s.NoTelefono, s.IdCompaniaCelular, s.Estado,
       s.IdCelular, s.Observaciones
FROM dbo.CelularesStockNumeros s;

SELECT 'ESTATUS' AS Bloque, IdEstatus, Nombre FROM dbo.ActivoFijoEstatus ORDER BY IdEstatus;
