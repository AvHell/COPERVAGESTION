/* =========================================================
   DISCOS FÍSICOS EN vw_ActivoFijoEquipoInline
   ---------------------------------------------------------
   El colector dejó de mandar "capacidad total del disco" y ahora
   separa DISCOS FÍSICOS de PARTICIONES:

     dbo.ActivoFijoEquiposComponentes (TipoComponente = 'DISCO')
       Detalles = {
         mediaType, busType, sizeGb, healthStatus, deviceId,
         totalParticiones,
         particiones: [ { numero, letra, etiqueta, fs, tipo, sizeGb } ]
       }

   `Componentes` en la vista es un CONTEO de piezas; no dice nada de
   la capacidad. Este script agrega la columna `Discos`, con un
   renglón por DISCO FÍSICO y sus particiones anidadas, ya formateada
   con la MISMA regla de la app (src/js/formato-almacenamiento.js):

     >= 1024 GB -> TB con 2 decimales   ("3.64 TB")
     >= 1 GB    -> GB entero o 1 decimal ("443 GB")
     >= 1 MB    -> MB                    ("500 MB")

   La capacidad que se muestra es SIEMPRE la del disco físico
   (Detalles.sizeGb), nunca la suma de sus particiones ni la de otros
   discos. Si un disco no trae `particiones`, se dice explícitamente
   "sin particiones informadas" (no se inventan volúmenes).

   Ejemplo de la columna:
     "3.64 TB · WDC WD40EZAZ (WD-WX12D...) | C: (Sistema) NTFS 443 GB |
      D: (Datos) NTFS 3.18 TB | EFI 500 MB"

   Es un cambio ADITIVO: conserva todas las columnas anteriores en el
   mismo orden y sólo agrega `Discos` al final. No toca tablas, ni
   llaves, ni el upsert del colector (la deduplicación sigue siendo
   por NoSerie de la pieza).

   Ejecutar:  npx electron scripts/_run-sql.js scripts/activo-fijo-discos.sql
   ========================================================= */

CREATE OR ALTER VIEW dbo.vw_ActivoFijoEquipoInline
AS
SELECT e.IdActivoFijoEQ,
       e.NoSerie,
       r.Hostname,
       r.Dominio,
       r.DominioDNS,
       r.IP,
       r.MAC,
       r.Mascara,
       r.PuertaEnlace,
       r.DNS1,
       r.DNS2,
       r.DescripcionAdaptador AS Adaptador,
       (SELECT COUNT(*)
          FROM dbo.ActivoFijoEquiposComponentes z
         WHERE z.IdActivoFijoEQ = e.IdActivoFijoEQ
           AND z.Vigente = 1) AS Componentes,
       (SELECT COUNT(*)
          FROM dbo.ActivoFijoEquiposProgramas p
         WHERE p.IdActivoFijoEQ = e.IdActivoFijoEQ
           AND p.Vigente = 1) AS Programas,
       (SELECT COUNT(*)
          FROM dbo.ActivoFijoEquiposCuentas c
         WHERE c.IdActivoFijoEQ = e.IdActivoFijoEQ
           AND c.Vigente = 1) AS Cuentas,
       s.Nombre AS SistemaOperativo,
       s.BuildSO,
       discos.Discos
FROM dbo.ActivoFijoEquipos e
LEFT JOIN dbo.ActivoFijoSistemasOperativos s
       ON s.IdSistemaOperativo = e.IdSistemaOperativo
OUTER APPLY (
    SELECT TOP 1 x.Hostname, x.Dominio, x.DominioDNS, x.IP, x.MAC, x.Mascara,
                 x.PuertaEnlace, x.DNS1, x.DNS2, x.DescripcionAdaptador
      FROM dbo.ActivoFijoEquiposRed x
     WHERE x.IdActivoFijoEQ = e.IdActivoFijoEQ
       AND x.Vigente = 1
     ORDER BY x.EsPrincipal DESC, x.IdEquipoRed
) r
/* Un renglón por DISCO FÍSICO; sus particiones van en el mismo renglón.
   Un disco puede tener Cantidad > 1 (discos idénticos): se repite el
   renglón para no esconder unidades físicas. */
OUTER APPLY (
    SELECT STRING_AGG(linea.Disco, CHAR(10)) WITHIN GROUP (ORDER BY linea.Orden) AS Discos
      FROM (
            SELECT c.IdEquipoComponente AS Orden,
                   CONCAT(
                       /* capacidad del DISCO FÍSICO, regla única */
                       CASE
                           WHEN cap.gb IS NULL                       THEN N'Sin capacidad informada'
                           WHEN cap.gb >= 1024                       THEN FORMAT(cap.gb / 1024.0, '0.00', 'en-US') + N' TB'
                           WHEN cap.gb >= 1                          THEN FORMAT(ROUND(cap.gb, CASE WHEN cap.gb >= 10 THEN 0 ELSE 1 END), '0.#', 'en-US') + N' GB'
                           WHEN cap.gb > 0                           THEN FORMAT(CAST(ROUND(cap.gb * 1024, 0) AS INT), '0', 'en-US') + N' MB'
                           ELSE ISNULL(NULLIF(LTRIM(RTRIM(cap.texto)), N''), N'Sin capacidad informada')
                       END,
                       N' · ',
                       /* identidad legible del disco: marca + modelo + serie */
                       ISNULL(NULLIF(LTRIM(RTRIM(
                           COALESCE(NULLIF(LTRIM(RTRIM(c.Marca)), N'') + N' ', N'')
                           + ISNULL(c.Modelo, N''))), N''), N'Disco físico'),
                       CASE WHEN NULLIF(LTRIM(RTRIM(c.Serie)), N'') IS NOT NULL
                            THEN N' (' + LTRIM(RTRIM(c.Serie)) + N')' ELSE N'' END,
                       N' · ',
                       COALESCE(part.Texto, N'(sin particiones informadas)')
                   ) AS Disco
              FROM dbo.ActivoFijoEquiposComponentes c
              /* Capacidad del DISCO FÍSICO. ISJSON evita que un Detalles
                 corrupto tumbe la vista completa. */
              OUTER APPLY (
                  SELECT TRY_CAST(j.sizeGb AS DECIMAL(18, 2)) AS gb,
                         j.capacidad                          AS texto
                    FROM OPENJSON(CASE WHEN ISJSON(c.Detalles) = 1 THEN c.Detalles END)
                         WITH (sizeGb DECIMAL(18, 2) '$.sizeGb',
                               capacidad NVARCHAR(50) '$.capacidad') j
              ) cap
              OUTER APPLY (
                  SELECT STRING_AGG(
                             CONCAT(
                                 COALESCE(NULLIF(LTRIM(RTRIM(j.letra)), N''),
                                          CONCAT(N'Partición ', ISNULL(CAST(j.numero AS NVARCHAR(10)), N'?'))),
                                 CASE WHEN NULLIF(LTRIM(RTRIM(j.etiqueta)), N'') IS NOT NULL
                                      THEN N' (' + LTRIM(RTRIM(j.etiqueta)) + N')' ELSE N'' END,
                                 CASE WHEN NULLIF(LTRIM(RTRIM(j.fs)), N'') IS NOT NULL
                                      THEN N' ' + LTRIM(RTRIM(j.fs)) ELSE N'' END,
                                 CASE WHEN NULLIF(LTRIM(RTRIM(j.tipo)), N'') IS NOT NULL
                                      THEN N' ' + LTRIM(RTRIM(j.tipo)) ELSE N'' END,
                                 N' ',
                                 CASE
                                     WHEN j.sizeGb >= 1024 THEN FORMAT(j.sizeGb / 1024.0, '0.00', 'en-US') + N' TB'
                                     WHEN j.sizeGb >= 1    THEN FORMAT(ROUND(j.sizeGb, CASE WHEN j.sizeGb >= 10 THEN 0 ELSE 1 END), '0.#', 'en-US') + N' GB'
                                     WHEN j.sizeGb > 0     THEN FORMAT(CAST(ROUND(j.sizeGb * 1024, 0) AS INT), '0', 'en-US') + N' MB'
                                     ELSE ISNULL(NULLIF(LTRIM(RTRIM(j.capacidad)), N''), N'sin capacidad')
                                 END
                             ), N' | ') WITHIN GROUP (ORDER BY j.numero) AS Texto
                    FROM OPENJSON(COALESCE(NULLIF(c.Detalles, N''), N'{}'), '$.particiones')
                         WITH (numero   INT           '$.numero',
                               letra    NVARCHAR(20)  '$.letra',
                               etiqueta NVARCHAR(200) '$.etiqueta',
                               fs       NVARCHAR(50)  '$.fs',
                               tipo     NVARCHAR(50)  '$.tipo',
                               sizeGb   DECIMAL(18, 2) '$.sizeGb',
                               capacidad NVARCHAR(50) '$.capacidad') j
              ) part
             WHERE c.IdActivoFijoEQ = e.IdActivoFijoEQ
               AND c.Vigente = 1
               AND c.TipoComponente = 'DISCO'
       ) linea
) discos;

GO

PRINT 'vw_ActivoFijoEquipoInline actualizada: columna Discos agregada.';
