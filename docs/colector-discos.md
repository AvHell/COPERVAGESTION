# Colector — DISCOS FÍSICOS y PARTICIONES

Contrato entre el colector (`Inventario Windows`, Electron/Node + PowerShell) y el
módulo **Activo Fijo** de esta aplicación. Aplica a lo que el colector deja en
`dbo.ActivoFijoEquiposComponentes` cuando `TipoComponente = 'DISCO'`.

## 1. Por qué cambió

Antes el colector unía todas las particiones en un solo número y la app lo imprimía
crudo en GB, así que un disco de 4 TB aparecía como **`3548 GB`** y la "capacidad del
equipo" era la suma de particiones de discos distintos. Ahora hay **dos niveles**:

| Nivel | Dato | Se persiste |
| --- | --- | --- |
| Disco físico | capacidad real del disco (`sizeGb`), medio, bus, salud | **sí** |
| Partición | letra, etiqueta, sistema de archivos, tipo y tamaño | **sí**, anidada en `Detalles` |
| Espacio libre | cambia a diario y forzaría el upsert a cerrar/reabrir la pieza todos los días | **no** |

## 2. Una fila por DISCO FÍSICO

En `dbo.ActivoFijoEquiposComponentes`:

- **Una fila por disco físico**, nunca una por partición. Dos discos = dos filas.
- Discos idénticos en el mismo equipo se pueden seguir colapsando en **una** fila con
  `Cantidad = N` (la app multiplica unidades físicas al contar y al exportar).
- `NoSerie` de la pieza sigue siendo la **clave de deduplicación** del upsert.
  Este contrato **no** la toca: no se agrega la letra de la unidad, ni el índice, ni
  la capacidad a la serie, y las particiones **no** son filas.
- El flujo de upsert vigente (`Vigente = 0` para lo que ya no se detecta, `Vigente = 1`
  para lo detectado) se mantiene igual.

## 3. `Detalles` de la pieza DISCO

JSON en `Detalles` (columna `NVARCHAR(MAX)`):

```json
{
  "deviceId": "1",
  "mediaType": "SSD",
  "busType": "NVMe",
  "healthStatus": "Healthy",
  "sizeGb": 3726.02,
  "capacidad": "3.64 TB",
  "totalParticiones": 3,
  "particiones": [
    { "numero": 1, "letra": "",  "etiqueta": "EFI",  "fs": "FAT32", "tipo": "EFI",     "sizeGb": 0.488, "capacidad": "500 MB", "arranque": true,  "sistema": true  },
    { "numero": 2, "letra": "C:", "etiqueta": "OS",  "fs": "NTFS",  "tipo": "Sistema", "sizeGb": 443,   "capacidad": "443 GB", "arranque": false, "sistema": false },
    { "numero": 3, "letra": "D:", "etiqueta": "Datos","fs": "NTFS", "tipo": "Datos",   "sizeGb": 3256.6,"capacidad": "3.18 TB", "arranque": false, "sistema": false }
  ]
}
```

Reglas del JSON:

- `sizeGb` del nivel raíz es la capacidad **FÍSICA** del disco (`Win32_DiskDrive.Size`
  en bytes ÷ 1024³). **Nunca** la suma de `particiones[].sizeGb`.
- `capacidad` es opcional: si no viene, la app la formatea desde `sizeGb` con la regla
  única (§5). Si viene, se respeta mientras sea coherente con `sizeGb`.
- `particiones[]` puede venir vacío o ausente: la app muestra **sólo la línea del
  disco** y un aviso; no inventa volúmenes ni asume una sola partición.
- `tipo` usa el vocabulario: `EFI | Reservada | Datos | Recuperacion | Sistema | Oculta`.
- **No** se incluye espacio libre (`libre` / `freeBytes`). Ver §1.

### Compatibilidad que la app tolera (inventarios viejos)

| Falta | Comportamiento de la app |
| --- | --- |
| `inventory.discos[]` en el push | reconstruye la lista desde las piezas `TipoComponente = 'DISCO'` usando `sizeGb` |
| `particiones` | muestra sólo el disco + aviso "sin particiones informadas" |
| `capacidad` ya formateada | la formatea desde `sizeGb` con la regla de §5 |
| `sizeGb` pero con `UnidadesLogicas[]` (formato viejo) | esas unidades se muestran como particiones, porque sí venían informadas |

## 4. Dónde se guardan los datos en la app

- **Ficha del equipo → pestaña Almacenamiento**: un bloque por disco físico con su
  capacidad legible y, anidada, una tabla con sus particiones (letra, etiqueta,
  sistema de archivos, tipo, capacidad y rol arranque/sistema).
- **Maestro / `vw_ActivoFijoEquipoInline`**: la vista proyecta la columna `Discos`
  (un renglón por disco con su capacidad física + particiones anidadas). Se crea con
  `scripts/activo-fijo-discos.sql`, que es **aditivo**: conserva las columnas previas en
  su orden y sólo agrega `Discos` al final.
- **Excel / CSV del inventario**: la capacidad principal de la fila de un disco es la
  del **disco físico**; cada partición informada va en su propio renglón, identificada
  con el disco al que pertenece.
- **Pestaña Componentes**: una fila por disco físico, con columna `Capacidad` (disco
  físico) y `Particiones` (conteo informado).

## 5. Regla única de formato de capacidades

Vive en `src/js/formato-almacenamiento.js` y la usan la ficha, el maestro y el Excel:

```
>= 1024 GB -> TB con 2 decimales    "3.64 TB"
>= 1 GB    -> GB entero o 1 decimal "443 GB"
>= 1 MB    -> MB enteros            "500 MB"
```

Separador decimal: **punto**, igual que el resto de la app.

## 6. Criterios de aceptación (probar con estos casos)

| Caso | Esperado |
| --- | --- |
| a) HDD 4 TB con `C:` 443 GB, `D:` 3.18 TB y EFI 500 MB | disco `3.64 TB`; `C:` `443 GB`; `D:` `3.18 TB`; EFI `500 MB`. **Nunca** `3548 GB` |
| b) 2 discos (512 GB SSD + 4 TB HDD) | 2 renglones de disco, cada partición bajo su disco. La capacidad del equipo **no** es 512 + 3726 sumados |
| c) Inventario viejo sin `inventory.discos` | el disco se sigue viendo desde la pieza `DISCO`, sin errores |
| d) Disco sin `particiones` | se ve el disco, no se inventan particiones y queda un aviso |

## 7. Puesta en marcha

```powershell
npx electron scripts/_run-sql.js scripts/activo-fijo-discos.sql
```

Verificación rápida:

```sql
SELECT TOP 5 IdActivoFijoEQ, NoSerie, Componentes, Discos
  FROM dbo.vw_ActivoFijoEquipoInline
 WHERE Discos IS NOT NULL;
```
