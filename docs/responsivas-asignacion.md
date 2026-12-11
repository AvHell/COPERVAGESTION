# Responsivas — personas, carteras y altas desde la pantalla

Este documento explica cómo quedó **«Información de quien recibe»** en la pantalla
de Responsivas (`src/ActivoFijo/html/responsivas.html` +
`src/ActivoFijo/js/responsivas-renderer.js`) y de dónde salen los datos que se
autollenan.

## 1. El problema que resolvió

Antes había **dos controles** para lo mismo y **ninguna relación** entre la
persona y su cartera:

- `#nombre-recibe` era un `<select>` con **todo** el catálogo
  `ActivoFijoUsuariosAsignados`, más un input aparte (`#buscar-nombre-recibe`)
  que sólo ocultaba opciones del `select`. Con 38+ personas eso es incómodo en
  todos los DDL de la aplicación.
- `#cartera` era otro `<select>` completo e **independiente**: elegir persona
  **no** rellenaba cartera, puesto ni correo.

La causa de fondo era el modelo: `dbo.ActivoFijoUsuariosAsignados` sólo guarda
`IdUsuarioAsignado`, `Nombre` y `Activo`. **No decía a qué cartera pertenece la
persona**, así que la aplicación no tenía de dónde autollenar.

## 2. La tabla puente `dbo.ActivoFijoUsuariosCarteras`

Una persona **puede** atender varias carteras, así que la relación es N:M:

| Columna | Para qué |
|---|---|
| `IdUsuarioCartera` | PK identity |
| `IdUsuarioAsignado` | → `dbo.ActivoFijoUsuariosAsignados` |
| `IdCartera` | → `dbo.ActivoFijoCarteras` |
| `IdPuesto` | → `dbo.ActivoFijoPuestos` (opcional, **por cartera**) |
| `Correo` | (opcional, **por cartera**) |
| `Predeterminada` | a lo más **una** por persona |
| `Activo` | baja lógica |
| `Origen` | `manual`, `responsiva` o `inventario` |

`IdPuesto` y `Correo` viven **aquí** y no en el catálogo de personas a
propósito: la misma persona suele tener puesto distinto según la cartera
(agente en una, supervisor en otra) y correo distinto por cliente.

Restricciones (idempotentes, creadas por el script):

- `UX_UsuariosCarteras_Par` — única por `(IdUsuarioAsignado, IdCartera)`.
- `UX_UsuariosCarteras_Predeterminada` — índice **único filtrado** sobre
  `IdUsuarioAsignado WHERE Predeterminada = 1`: es imposible tener dos
  principales.
- `IX_UsuariosCarteras_Cartera` y las tres FKs.

### Migración

```powershell
npx electron scripts/_run-sql.js scripts/activo-fijo-usuarios-carteras.sql
```

El script es **idempotente y aditivo**: no borra ni modifica responsivas. Sólo
lee datos que ya existen para sembrar la relación.

## 3. Los tres orígenes de una relación

| `Origen` | Quién la escribe | Confianza |
|---|---|---|
| `responsiva` | `recordarRelacionPersona()` al guardar una responsiva | alta |
| `inventario` | la siembra del script, leyendo `ActivoFijoEquipos.IdUsuarioAsignado` + `IdCartera` (un equipo entregado a esa persona en esa cartera es prueba real) | media |
| `manual` | `guardarRelacionPersonaCartera()` desde la aplicación | alta |

Reglas de la siembra, nada inventado:

1. Primero los pares de responsivas históricas.
2. Después los pares que demuestra el inventario (18 en la primera corrida).
3. `Predeterminada` = la única cartera si sólo tiene una; si tiene varias, la
   más usada (responsivas + equipos). **Nunca** pisa una capturada a mano.
4. Al guardar una responsiva, un par que venía de `inventario` **sube** a
   `responsiva` (fuente más confiable).

## 4. Un solo input con coincidencias

- `#persona-buscar` (`type="search"`, con `role="combobox"`) busca por
  **nombre, cartera o correo**. `#persona-coincidencias` muestra hasta 40
  resultados, con quien **empieza** por lo tecleado primero.
- Teclado: `Enter` elige la primera coincidencia (nunca envía el formulario),
  `Escape` cierra, clic fuera cierra.
- El nombre elegido vive en `#nombre-recibe` (**hidden**), así que **el
  guardado, el PDF y el resto del formulario no cambiaron**.
- Si el texto ya no coincide con la persona elegida, la selección se invalida:
  no se guarda un nombre a medias. Al guardar, un nombre escrito completo se
  resuelve contra el catálogo.

## 5. Autollenado y chips de cartera

Al elegir persona, `autollenarDesdePersona()` aplica **cartera, puesto y
correo** de su relación.

- Si la persona atiende **una** cartera: se aplica directo.
- Si atiende **varias**: se pintan **chips** (`#cartera-chips`, clase
  `.cartera-chip`, con `.activo`); al cambiar de chip se re-rellenan puesto y
  correo de esa cartera.
- **Nunca se pisa una captura manual**: `puestoAutollenado` /
  `correoAutollenado` recuerdan lo que puso el catálogo, y sólo se sobrescribe
  si el campo sigue vacío o con ese mismo valor. En edición mandan los datos
  guardados de la responsiva.

## 6. Altas que salen de esta pantalla

En la barra de acciones de Responsivas:

- **Alta por USB** (`#btn-alta-usb`) → `navegarModulo('activofijo_celulares_adb')`
- **Celulares** (`#btn-celulares`) → `navegarModulo('activofijo_celulares')`

Ambas rutas ya existen en `RUTAS_MODULOS` (`src/js/main.js`) con el permiso de
Celulares, así que el usuario no tiene que volver al menú principal.

## 7. Backend e IPC

| Capa | Pieza |
|---|---|
| Consulta | `listarPersonas()` — personas con `Carteras[]`, y `Cartera`/`Puesto`/`Correo` de la principal ya planos |
| Consulta | `listarRelacionesPersonaCartera()` — filas crudas, para edición |
| Consulta | `guardarRelacionPersonaCartera(datos)` — alta/edición manual (`Origen = 'manual'`) |
| Consulta | `recordarRelacionPersona(...)` — aprendizaje automático |
| IPC main | `af-resp-persona-cartera-guardar` (`requerirSesion('activofijo_responsivas')`) |
| IPC main | `af-resp-lista-personas` — acepta `activofijo_responsivas`, `activofijo_activos` **o** `celulares`, porque el catálogo de personas lo leen las tres pantallas y es sólo lectura |
| Preload | `responsivas.listarPersonas()`, `responsivas.guardarPersonaCartera()` |

**Degradación limpia:** si la tabla puente todavía no existe (o la base no tiene
la columna `Origen`), `relacionesPersonaCarteraDisponibles()` /
`origenDisponible()` lo detectan y las consultas se arman sin esa parte. El
buscador sigue funcionando por nombre; simplemente no hay carteras que
autollenar. `origenDisponible()` cachea el resultado en el proceso.

## 8. Pendiente operativo (no de código)

Quedaron **12 personas activas sin cartera registrada** (de 38). Se irán
rellenando solas al guardar sus responsivas, o a mano con
`guardarRelacionPersonaCartera()`. Ninguna se inventa: sin evidencia
(responsiva o equipo asignado) la persona aparece en el buscador con el aviso
«Sin cartera registrada todavía».

## 9. El mismo buscador en las otras pantallas

El buscador dejó de ser exclusivo de Responsivas. Vive en un componente
compartido y lo usan las cuatro pantallas que piden una persona:

| Pieza | Ruta |
|---|---|
| Componente | `src/ActivoFijo/js/buscador-personas.js` (`window.BuscadorPersonas`) |
| Estilos | `src/ActivoFijo/css/buscador-personas.css` |

Responsivas conserva su implementación original dentro de
`responsivas-renderer.js` (su CSS ya estaba afinado en `responsivas.css`); las
otras tres pantallas usan el componente.

| Pantalla | Input visible | Panel | Depósito del valor | Chips |
|---|---|---|---|---|
| Celulares | `#cel-persona-buscar` | `#cel-persona-coincidencias` | `#cel-usuario` (Id, oculto) | `#cel-cartera-chips` |
| Alta por USB | `#adb-persona-buscar` | `#adb-persona-coincidencias` | `#adb-usuario` (Id, oculto) | `#adb-cartera-chips` |
| Inventario AF | `#usuario-buscar` | `#usuario-coincidencias` | `#usuario-asignado` (**nombre**, oculto) | `#usuario-cartera-chips` |

### El contrato del componente

```js
await BuscadorPersonas.cargar();            // una sola consulta por pantalla
const buscador = BuscadorPersonas.crear({
    buscar, panel, valor,                   // input, <ul> de coincidencias, depósito
    cartera, puesto, correo, chips,         // controles que se autollenan
    tipoValor: 'id' | 'nombre',             // qué se guarda (Celulares = id, Activo Fijo = nombre)
    alElegir, alCambiarCartera              // ganchos opcionales
});
buscador.fijar(valor);                      // refleja sin autollenar (edición)
buscador.limpiar();
```

Reglas que se respetan en las tres pantallas:

1. **El guardado no cambia.** El valor sigue viviendo en el control de siempre
   (ahora oculto). Si el valor no estaba entre sus `<option>`, se agrega: nunca
   se pierde el dato.
2. **Nunca se pisa una captura manual** de puesto o correo — igual que en
   Responsivas (`puestoAuto` / `correoAuto`).
3. **En edición mandan los datos guardados**: `fijar()` sólo pinta el nombre,
   no autollena.
4. **Degradación limpia**: sin la tabla puente, o sin permiso de lectura, la
   lista de personas llega vacía y el campo se escribe a mano como antes. No
   hay error visible, sólo un `console.error` con el motivo.
5. **Un solo registro del listener global** por pantalla (`crear()` es
   idempotente en Activo Fijo; en Celulares y ADB se instancia una vez al
   arrancar).

### Diferencias que hay que respetar al tocar estas pantallas

- **Activo Fijo guarda el nombre** (`tipoValor: 'nombre'`), no el Id: su
  catálogo `usuariosAsignados` es de texto y así lo espera el backend de
  activos. Por eso `crearBuscadorUsuario()` agrega la opción al `<select>`
  cuando la persona viene del alta inline («+ Nuevo»).
- **Celulares y Alta por USB guardan el Id** (`IdUsuarioAsignado`), así que el
  `<select>` se llena desde `catalogos.usuariosAsignados`.
- En el alta por USB la cartera tiene su propio `change`
  (`aplicarResponsablesCartera(true)`) además del que dispara el componente
  (`false`, sin pisar): mover el `<select>` a mano manda, elegir por chip no
  sobrescribe lo capturado.
- En Activo Fijo el bloqueo por responsiva abierta
  (`aplicarEstadoUsuarioAsignado`) deshabilita **el input visible y el
  depósito**; si sólo se deshabilitara el `<select>`, el buscador seguiría
  editable.
