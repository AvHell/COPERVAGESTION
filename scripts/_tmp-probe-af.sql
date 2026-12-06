/* Sonda de sólo lectura: columnas, índices y triggers de ActivoFijoEquipos.
   Se usa para confirmar que el módulo Celulares puede escribir la
   asignación y el número del activo sin chocar con restricciones. */
SET NOCOUNT ON;

SELECT 'COLUMNAS' AS Bloque, c.column_id, c.name AS Columna,
       TYPE_NAME(c.user_type_id) AS Tipo, c.max_length, c.is_nullable
FROM sys.columns c
WHERE c.object_id = OBJECT_ID(N'dbo.ActivoFijoEquipos')
ORDER BY c.column_id;

SELECT 'INDICES' AS Bloque, i.name AS Indice, i.is_unique, i.has_filter,
       i.filter_definition, COL_NAME(ic.object_id, ic.column_id) AS Columna
FROM sys.indexes i
JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
WHERE i.object_id = OBJECT_ID(N'dbo.ActivoFijoEquipos')
ORDER BY i.name, ic.key_ordinal;

SELECT 'TRIGGERS' AS Bloque, tr.name AS Disparador, tr.is_disabled, tr.is_instead_of_trigger
FROM sys.triggers tr
WHERE tr.parent_id = OBJECT_ID(N'dbo.ActivoFijoEquipos');

SELECT 'ACTIVOS_CELULAR' AS Bloque,
       af.IdActivoFijoEQ, af.NoSerie, af.IMEI1, af.IMEI2, af.NoTelefono,
       af.IdUsuarioAsignado, af.IdCartera, af.IdEstatus, t.Nombre AS Tipo
FROM dbo.ActivoFijoEquipos af
INNER JOIN dbo.ActivoFijoTipos t ON t.IdTipo = af.IdTipo
WHERE ISNULL(t.RequiereIMEI, 0) = 1 OR ISNULL(t.RequiereTelefono, 0) = 1
   OR t.Nombre LIKE '%celular%' OR t.Nombre LIKE '%smartphone%';

SELECT 'CONTEO' AS Bloque,
       (SELECT COUNT(*) FROM dbo.CelularesEquipos)      AS Fichas,
       (SELECT COUNT(*) FROM dbo.CelularesStockNumeros) AS Stock,
       (SELECT COUNT(*) FROM dbo.CelularesNumerosMovimientos) AS Movimientos;
