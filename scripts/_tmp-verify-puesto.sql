SELECT
    c.name                                  AS Columna,
    t.name                                  AS Tipo,
    c.is_nullable                           AS EsNulo,
    COLUMNPROPERTY(c.object_id, c.name, 'IsIdentity') AS EsIdentidad
FROM sys.columns c
JOIN sys.types   t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID(N'dbo.CelularesEquipos')
  AND c.name IN (N'IdPuesto', N'IdCartera', N'IdUsuarioAsignado')
ORDER BY c.name;

SELECT name AS Indice
FROM sys.indexes
WHERE object_id = OBJECT_ID(N'dbo.CelularesEquipos')
  AND name = N'IX_CelularesEquipos_Puesto';
