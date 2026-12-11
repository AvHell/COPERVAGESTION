# Celulares — Alta por USB (ADB / Fastboot)

Módulo que detecta un teléfono conectado por USB, lee lo que el dispositivo
puede reportar y prellena el alta de celulares. Sirve como complemento del
módulo **Celulares** (captura manual): este no reemplaza nada, escribe en las
mismas tablas (`CelularesEquipos`) usando la misma transacción y la misma
lógica de stock de números.

- **Página:** `src/ActivoFijo/html/celulares-adb.html`
- **Renderer:** `src/ActivoFijo/js/celulares-adb-renderer.js`
- **Capa de dispositivo (sin BD):** `src/ActivoFijo/consultas/celulares-adb.js`
- **Marcas y modelos del teléfono:** `src/ActivoFijo/consultas/celulares-marcas.js`
- **Capa de datos (sin ADB):** `src/ActivoFijo/consultas/celulares-adb-db.js`
- **Estilos propios:** `src/ActivoFijo/css/celulares-adb.css`
- **Migración de la bitácora:** `scripts/celulares-adb.sql`
- **Alias de marca (sinónimos en la base):** `scripts/celulares-marca-alias.sql`

> **Restricción del proyecto:** **no se lee el IMEI**. No se consulta
> `gsm.sim.imei`, `persist.radio.*`, `ro.ril.*` ni ninguna propiedad
> relacionada, y `IMEI1`/`IMEI2` están fuera de la lista blanca de campos que
> `celulares-adb-db.js` acepta al guardar.

---

## 1. Requisitos en el equipo del operador

| Requisito | Detalle |
|---|---|
| Windows 10/11 x64 | Es la plataforma soportada por el instalador. |
| **Android Platform Tools** | Contiene `adb.exe` y `fastboot.exe`. **Ya viaja empaquetado** en la carpeta `Extras/` (ver abajo); sólo si esa carpeta faltara el módulo avisa `ADB_NO_INSTALADO` / `FASTBOOT_NO_INSTALADO`, sin romper la app. |
| Controlador USB del fabricante | En algunos equipos (Xiaomi, Samsung, Huawei) hace falta el driver OEM para que Windows enumere el dispositivo. |
| Depuración USB activada | Ajustes → Información del teléfono → tocar 7 veces «Número de compilación» → Opciones de desarrollador → **Depuración USB**. |
| Autorización del teléfono | La primera vez el teléfono pregunta *«¿Permitir depuración USB?»*; hay que aceptar (marcar «Confiar siempre»). |

### ¿Hace falta instalar un «ADB driver»?

**No.** No existe un «driver ADB» que se instale aparte: `adb` es un
**programa** (`adb.exe`), no un controlador. Lo que hay que hacer es:

1. Usar la copia que **ya viene empaquetada** en `Extras\` (nada que instalar).
2. Si hiciera falta reponerla, descargar **Android Platform Tools** (trae
   `adb.exe`, `fastboot.exe` y las dos DLL) y descomprimir el ZIP dentro de
   `Extras\` (queda `Extras\platform-tools\…`, que es la estructura que ya usa
   el repositorio) — o descomprimirlo en `C:\platform-tools`.
3. Presionar «Detectar» otra vez. No hace falta reiniciar Windows ni el equipo.

Son dos cosas distintas, y conviene no confundirlas:

| Pieza | Qué es | ¿Cuándo se necesita? |
|---|---|---|
| **Platform Tools** (`adb.exe`, `fastboot.exe`) | Programa que habla con el teléfono. | **Siempre**, pero ya viene en `Extras\`. Si esa carpeta faltara, el módulo responde `ADB_NO_INSTALADO` (`spawn adb.exe ENOENT`). |
| **Driver USB del fabricante** (OEM) | Controlador de Windows para el puerto USB. | Sólo si Windows no reconoce el teléfono: en el Administrador de dispositivos aparece como desconocido o con signo de admiración. |
| **Ajustes del teléfono** | Depuración USB activada + autorización aceptada. | Siempre, aunque el driver y el `adb` estén bien. |

`spawn adb.exe ENOENT` significa literalmente *«no encontré el archivo
adb.exe»*: es lo primero — y no el driver — lo que hay que resolver. Cuando
aparece, la aplicación muestra la lista de **rutas comprobadas** para que se
vea dónde lo está buscando.

### Platform Tools empaquetado (`Extras/`)

**La aplicación ya trae `adb.exe`**: no hay que instalar nada en el equipo
destino. Los binarios viajan dentro del instalador porque el repositorio tiene
una carpeta `Extras/` que `package.json` copia como recurso:

```json
"extraResources": [ { "from": "Extras", "to": "Extras" } ]
```

Ya instalada, la carpeta queda en `…\<instalación>\resources\Extras\` y es lo
**primero** que revisa el módulo.

Contenido obligatorio (viene en *Android Platform Tools*):

| Archivo | ¿Obligatorio? | Para qué |
|---|---|---|
| `adb.exe` | Sí | Detección/lectura normal por USB. |
| `AdbWinApi.dll` | Sí | Sin ella `adb.exe` no arranca (Windows lanza error de DLL). |
| `AdbWinUsbApi.dll` | Sí | Comunicación USB. |
| `fastboot.exe` | Opcional | Lectura de equipos en modo bootloader. |

> **Las dos ubicaciones funcionan**: los binarios pueden quedar **sueltos** en
> `Extras/` o dentro de la subcarpeta `Extras\platform-tools\` (que es como
> viene el ZIP oficial de Google). El módulo revisa primero
> `Extras\platform-tools\` y después `Extras\`. Ver `Extras/LEEME.txt`.
>
> La estructura que se usa hoy en el repositorio es la del ZIP oficial:
> `Extras\platform-tools\adb.exe`, `…\fastboot.exe`, `…\AdbWinApi.dll`,
> `…\AdbWinUsbApi.dll` (junto con el resto de utilidades de Google, que se
> empaquetan igual pero no se usan).
>
> Si falta alguna DLL, la aplicación no deja un error críptico: devuelve
> `dllsFaltantes` con los nombres que hay que copiar.

### Instalación alternativa de Platform Tools

Si por alguna razón la carpeta `Extras/` no viaja con la instalación:

1. Descargar *SDK Platform-Tools for Windows* desde la página oficial de
   Android Developers (`https://developer.android.com/tools/releases/platform-tools`)
   y descomprimirlo.
2. Copiar `adb.exe`, `fastboot.exe`, `AdbWinApi.dll` y `AdbWinUsbApi.dll`
   dentro de `Extras\` (junto al ejecutable) **o** dejarlo en una carpeta
   estable, por ejemplo `C:\platform-tools`.
3. Opcional: agregar esa carpeta al `PATH` del sistema. Si no se agrega, el
   módulo igual lo encuentra en esa ruta (ver orden de búsqueda abajo).

> Windows puede pedir «Desbloquear» al ejecutable descargado. El módulo no
> necesita permisos de administrador para `adb devices`; sólo el driver OEM,
> si hubiera que instalarlo, pide elevación.

El módulo **no depende** del `PATH`: busca los binarios en este orden (primero
el que encuentre):

**`adb`** (`resolverRutaAdb`)

1. Variable de entorno `ADB_PATH` (ruta completa al ejecutable).
2. **Carpetas `Extras/`** (empaquetada), probando en cada una la subcarpeta
   `platform-tools\` y luego la carpeta suelta: `<resources>\Extras`,
   `<raíz del proyecto>\Extras`, `<carpeta del .exe>\Extras`, `<cwd>\Extras`.
3. `%ANDROID_HOME%\platform-tools\adb.exe`.
4. `%ANDROID_SDK_ROOT%\platform-tools\adb.exe`.
5. `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`.
6. `C:\platform-tools\adb.exe`, `C:\Android\platform-tools\adb.exe`, `C:\adb\adb.exe`.
7. El `adb` del `PATH`.

**`fastboot`** (`resolverRutaFastboot`)

1. La misma carpeta del `adb` que se haya resuelto (es donde vive siempre).
2. Variable de entorno `FASTBOOT_PATH`.
3. Las mismas carpetas `Extras/` del punto 2 de arriba.
4. `%ANDROID_HOME%` / `%ANDROID_SDK_ROOT%` → `platform-tools\fastboot.exe`.
5. `%LOCALAPPDATA%\Android\Sdk\platform-tools\fastboot.exe`,
   `C:\platform-tools\fastboot.exe`, `C:\Android\platform-tools\fastboot.exe`.
6. El `fastboot` del `PATH`.

> Las variables `ADB_PATH` / `FASTBOOT_PATH` se leen del entorno del proceso de
> Electron. Para fijarlas en un equipo concreto, definirlas como variables de
> usuario de Windows antes de abrir la aplicación.

### Librería Node

`@devicefarmer/adbkit` ya está en `package.json` (`^4.2.1`) y viaja dentro del
paquete (`build.files` incluye `src/**/*` y `node_modules` por defecto de
electron-builder). Si faltara al empaquetar, la capa ADB responde
`ADBKIT_FALTANTE` con instrucciones en vez de fallar de forma críptica. No hay
que instalar nada para **fastboot**: se invoca `fastboot.exe` con
`child_process`.

---

## 2. Los dos modos de lectura

El formulario permite elegir el modo en el combo **Modo de lectura**:

| Opción | Cuándo usarla | Qué hace |
|---|---|---|
| **Automático** (por defecto) | Lo normal | Lista dispositivos por ADB **y** por fastboot, y al leer intenta ADB primero; si el teléfono está en el bootloader, cae a fastboot solo. |
| **ADB — teléfono encendido** | Teléfono desbloqueado con depuración USB | `adb` entrega marca, modelo, versión de Android, nombre de dispositivo y serie. |
| **Fastboot — bootloader / fastbootd** | Teléfono en `adb reboot bootloader` o en fastbootd | `fastboot getvar all` entrega **sólo variables del bootloader**: `serialno`, `product`, `current-slot`, `unlocked`… **no** entrega marca comercial, modelo comercial ni versión de Android. |

Por eso, en fastboot la ficha del dispositivo muestra lo que sí llegó y el
formulario deja **marca, modelo y versión de Android para captura manual** (el
backend devuelve esos nombres en `faltantes`, tomados de `CAMPOS_MANUALES`).

Cómo cambiar de modo en el teléfono:

```bash
adb reboot bootloader      # entra a fastboot
fastboot reboot            # regresa al sistema
```

### Propiedades leídas en modo ADB

| Campo | Propiedades candidatas (en orden) |
|---|---|
| `marca` | `ro.product.brand`, `ro.product.vendor.brand`, `ro.product.system.brand`, `ro.product.odm.brand`, `ro.product.manufacturer`, `ro.product.vendor.manufacturer`, `ro.product.system.manufacturer`, `ro.product.odm.manufacturer` (la lista vive en `CAMPOS_MARCA`, `celulares-marcas.js`) |
| `modelo` | `ro.product.marketname`, `ro.config.marketing_name`, `ro.product.marketing_name`, `ro.product.vendor.marketname`, `ro.product.odm.marketname`, `ro.system.marketname`, `ro.vendor.marketname`, `ro.product.model`, `ro.product.vendor.model`, `ro.product.odm.model` (ver `CAMPOS_MODELO`) |
| `versionAndroid` | `ro.build.version.release` |
| `nombreDispositivo` | `ro.product.name`, `ro.product.device` |
| `numeroSerie` | `ro.serialno` |

> **Modelo comercial primero.** `ro.product.model` suele traer el código interno
> de fábrica (un ZTE Blade publica `Z2466`), que casi nunca coincide con el
> nombre del catálogo. Por eso se busca primero el nombre comercial y sólo se
> cae al código interno si el teléfono no lo publica. `getprop` devuelve todas
> las propiedades en una sola llamada, así que ampliar la lista no cuesta ni un
> proceso extra.

### Cómo se resuelve la marca: sin listas en el código

**No hay una lista de marcas "válidas" en el código.** `celulares-marcas.js` no
decide qué marcas existen: compara el texto que publica el teléfono contra **lo
que ya está capturado en `dbo.CelularesMarcas`**. Consecuencia directa: si
mañana se captura a mano una marca nueva (`Mitsui`, `Along`, `MC32020`, `Zuum`,
la que sea), los equipos que la reporten se reconocen **en la siguiente lectura**
sin tocar un solo archivo.

`resolverMarcaEnCatalogo(valores, { catalogo, alias })` recibe todos los textos
crudos del equipo (en orden de preferencia) y devuelve el catálogo que mejor
puntúa:

| Puntaje | Cuándo |
|---|---|
| `100` | Iguales tras normalizar (minúsculas, sin acentos, sin signos). |
| `90` | El nombre del catálogo aparece completo dentro de lo reportado (`Samsung` ⊂ `Samsung Electronics Co., Ltd.`). |
| `88` | Lo reportado aparece completo dentro del nombre del catálogo (`Xiaomi` ⊂ `Xiaomi Communications`). |
| `70` | Prefijo de 4+ letras (`moto` ⊂ `motorola`). |
| `60` | Una letra de diferencia (dedazo: `Samsumg`). |
| `55` | Dos letras de diferencia, sólo en nombres de 6+ letras (para no confundir `Poco` con `Oppo`). |
| `0` | No se parece → **no se adivina**. |

Los genéricos (`unknown`, `alps`, `mediatek`, `null`, `N/A`…) nunca puntúan:
`MARCAS_GENERICAS` los descarta antes de comparar.

**El diccionario y el catálogo no se pisan.** Si el equipo reporta un sinónimo
que no se parece al nombre del catálogo (`moto` → `Motorola`, `Mi` → `Xiaomi`),
se consulta primero `dbo.CelularesMarcaAlias`. Si el sinónimo no está ahí pero
sí su **marca madre** (`Poco`/`Redmi` → `Xiaomi`, `Honor` → `Huawei`), se usa la
madre (puntaje `92`) en vez de dar de alta una marca inventada: una submarca de
algo ya catalogado no debe crear una fila nueva.

#### `dbo.CelularesMarcaAlias` — los sinónimos viven en la base

Tabla **aditiva** creada por `scripts/celulares-marca-alias.sql`. Guarda
`Alias` (el texto tal como lo publica el equipo) → `IdMarcaCelular` (la marca del
catálogo), con `Origen`:

| `Origen` | Quién la escribió |
|---|---|
| `semilla` | El propio script (52 sinónimos reales; sólo inserta los que ya tienen su marca en el catálogo, así que **nunca crea marcas**). |
| `equipo` | **La aplicación, sola**: cada vez que un equipo se resuelve con un puntaje < 99, `recordarAliasMarca()` guarda la pareja y la próxima lectura de ese texto ya es exacta. |
| `manual` | Una persona, con un `INSERT`/`UPDATE`. Es la forma de corregir un mapeo equivocado sin recompilar. |

Se lee **una vez por carga de catálogos** (`cargarAliasMarcas()`) y se refresca
en cada `cargarCatalogos()`, así que una corrección manual aplica sin reiniciar
la aplicación. La comparación es normalizada (minúsculas, sin acentos, sin
signos), de modo que el alias puede capturarse como venga.

> **Por qué la semilla no inserta todo.** El script trae 52 sinónimos, pero sólo
> entran los que tienen su marca ya capturada. En la base de la empresa entraron
> **32** (catálogo de **16** marcas: Alcatel, Along, Apple, Honor, Huawei, Lanix,
> MC32020, Mitsui, Motorola, Nokia, Oppo, Samsung, TCL, Xiaomi, ZTE, Zuum). Los
> demás (`poco` → `Poco`, `redmi` → `Redmi`, `one plus` → `OnePlus`…) apuntan a
> marcas que aún no existen y **no** se insertan: si algún día se capturan en el
> catálogo, basta volver a ejecutar el script. Mientras tanto, `poco` resuelve
> por marca madre a `Xiaomi`.

```sql
-- Ver qué se ha aprendido
SELECT m.Nombre AS Marca, a.Alias, a.Origen, a.FechaAlta
FROM dbo.CelularesMarcaAlias a
INNER JOIN dbo.CelularesMarcas m ON m.IdMarcaCelular = a.IdMarcaCelular
ORDER BY m.Nombre, a.Alias;

-- Corregir un mapeo a mano
UPDATE dbo.CelularesMarcaAlias SET IdMarcaCelular = <Id correcto>
WHERE Alias = N'moto';
```

**Degradación limpia.** Si `CelularesMarcaAlias` no está instalada, todo sigue
funcionando: se compara contra el catálogo y se cae al diccionario de respaldo
`ALIAS_MARCA` de `celulares-marcas.js`. Sólo se pierde el aprendizaje
automático, y el log lo avisa (`Ejecuta scripts/celulares-marca-alias.sql`).

**Alta de una marca nueva.** Si ninguna marca del catálogo se parece y tampoco
hay alias, `nombreCreibleDeMarca()` limpia la forma legal y el ruido
(`Xiaomi Communications Co., Ltd.` → `Xiaomi`), descarta razones sociales de 5+
palabras y da de alta la marca en Title Case, guardando además el alias para que
la próxima lectura sea exacta.

#### Qué viaja de la capa ADB a la capa de datos

La resolución necesita **todos** los textos crudos, no sólo el elegido. Por eso
`leerPropiedades()` devuelve:

| Llave | Contenido |
|---|---|
| `marca` | La marca "presentable" (`Poco`), tal como la deduce `marcasDelTelefono()`. |
| `fabricante` | El fabricante legal (`Xiaomi`) — `ro.product.manufacturer` limpio. |
| `marcaValores` | **Los textos crudos** que publicó el equipo, sin repetir y en orden (`["POCO", "Xiaomi Communications Co., Ltd."]`). Es lo que puntúa contra el catálogo. |
| `marcaCandidatas` | La traducción del diccionario y la pista deducida del modelo (`SM-…` → Samsung). |
| `modelo` / `modeloCrudo` / `modeloCandidatos` | El nombre comercial (si el código es conocido), el código tal cual y las variantes a buscar en el catálogo. |

El renderer los reenvía a `db:map-celular` (`aplicarMapeo()` en
`celulares-adb-renderer.js` envía `marcaValores` y `fabricante`) y
`candidatasMarca()` los combina en orden de preferencia antes de resolver. Si
falta cualquiera de ellos, se resuelve con lo que haya: nunca se rompe.

### Datos de la SIM (`CAMPOS_SIM`)

Se leen de las mismas propiedades que ya devolvió `getprop` (sin comandos
adicionales) y no incluyen el IMEI: identifican la **línea** y la **tarjeta**.

| Campo | Propiedades candidatas |
|---|---|
| `estado` | `gsm.sim.state`, `gsm.sim.state.1`, `ril.sim.state` |
| `operador` | `gsm.operator.alpha`, `gsm.sim.operator.alpha`, `gsm.operator.spn`, `gsm.sim.operator.spn` |
| `operadorCodigo` | `gsm.operator.numeric`, `gsm.sim.operator.numeric` (MCC+MNC) |
| `pais` | `gsm.operator.iso-country`, `gsm.sim.operator.iso-country` |
| `iccid` | `ril.iccid.sim1`, `gsm.sim.iccid`, `persist.radio.iccid` |

- La ficha del dispositivo agrega un bloque **Tarjeta SIM** con estos datos
  (sólo si el teléfono reportó alguno).
- `OPERADORES_MX` traduce el MCC/MNC de los operadores de México
  (`334020` = TELCEL, `334030` = MOVISTAR, `334050/070/090` = AT&T,
  `334040` = UNEFON, `334140` = NEXTOR) al nombre del catálogo y la pantalla
  **preselecciona el combo Compañía**. Si el operador no está en
  `CelularesCompanias` no se inventa nada: se avisa en `#adb-avisos` y se elige
  a mano (o con el botón **+ Nuevo** del combo).
- **El nombre del operador llega sucio.** `gsm.operator.alpha` viene **por
  ranura** y con comas de relleno: `"NEXTOR,"`, `"TELCEL,,,"`,
  `"AT&T MX,Telcel"`. `textoUtil()` recorta `,` `;` `:` finales y
  `primerOperador()` toma la primera ranura con nombre, así que
  `"NEXTOR,"` → `NEXTOR` y sí coincide con el catálogo.
- El ICCID identifica la tarjeta, **no** el equipo: sirve para saber qué SIM
  trae puesta, no para identificar el teléfono.

**Lo que se traduce antes de mostrar o guardar** (`leerSim()`):

| Dato | Problema en el teléfono | Qué hace el módulo |
|---|---|---|
| `estado` | `gsm.sim.state` / `ril.sim.state` publican códigos en inglés (`LOADED`, `ABSENT`, `PIN_REQUIRED`…) | `ESTADOS_SIM` los traduce (`LOADED` → «Cargada (lista)», `ABSENT` → «Sin SIM»). Se guarda **ya traducido** en `EstadoSim`; si el código es desconocido se conserva tal cual. |
| `operador` | `gsm.operator.alpha` llega **vacío** en muchos equipos aunque la SIM esté puesta (Android sólo publica el nombre cuando hay servicio registrado) | Se cae al MCC/MNC: `OPERADORES_MX` → nombre del operador; si tampoco se reconoce, `Operador 334020`. **Nunca** queda en blanco. |
| `pais` | `gsm.operator.iso-country` publica el ISO en minúsculas y a veces con roaming (`mx,us`) | `PAISES_SIM` (20 países de LatAm y España) lo convierte en `MX · México`; con varios códigos se toma el primero. |
| `presente` | «sin SIM» y «con SIM que no reporta nada» se veían igual | `haySim()` calcula `sim.presente` con el estado, el operador y el ICCID. |
| cualquier campo | `getprop` publica `N/A`, `unknown`, `null`, `none`, `-` | `textoUtil()` los descarta: no se muestran ni se escriben en la base. |

> **La SIM también se guarda.** Seis columnas en `CelularesEquiposAdb`
> (`EstadoSim`, `OperadorSim`, `OperadorCodigoSim`, `PaisSim`, `IccidSim`,
> `CompaniaSim`), con su propio `origen: 'sim'` en `COLUMNAS_DETECCION`. El
> renderer las envía en `datos.sim` (ver §4).

### Ficha técnica (`CAMPOS_TECNICOS` + `COMANDOS_ESPECIFICACION`)

Además de marca/modelo/SO, al pulsar **Leer datos** se arma una ficha técnica
completa. Se compone de dos fuentes que se leen **en paralelo**:

**a) Propiedades `getprop` (`CAMPOS_TECNICOS`)** — vienen en la misma llamada
que ya se hacía, así que no cuestan ni un proceso extra:

| Grupo | Campos |
|---|---|
| Compilación | `versionSdk`, `buildId`, `buildDisplay`, `buildFingerprint`, `buildFecha`, `buildTipo`, `buildTags`, `parcheSeguridad` |
| Hardware | `arquitectura` (`ro.product.cpu.abi`), `plataforma`, `hardware`, `producto`, `cifrado` (`ro.crypto.state`) |
| Root (sólo lectura de propiedades) | `debuggable` + `secure`: si `ro.debuggable=1` **y** `ro.secure=0`, la ficha marca `Root = 1`. Nunca se ejecuta `su` ni se intenta escalar privilegios. |

**b) Comandos de shell opcionales (`COMANDOS_ESPECIFICACION`)**

| Comando | Qué aporta |
|---|---|
| `cat /proc/meminfo` | `RamTotalMb`, `RamDisponibleMb` (el total se estandariza, §3.5) |
| `df /data` | `AlmacenamientoTotalMb`, `AlmacenamientoLibreMb` (el total se estandariza, §3.5) |
| `cat /proc/cpuinfo` | Sólo `CpuNucleos`; el modelo del SoC sale de `getprop` (§3.6) |
| `wm size` | `PantallaResolucion` (px) |
| `wm density` | `PantallaDensidad` (dpi) |
| `dumpsys battery` | `BateriaNivel`, `BateriaSalud`, `BateriaEstado`, `BateriaTemperatura`, `BateriaVoltaje` |
| `pm list packages -3` | `AppsUsuario` (apps instaladas por el usuario) |
| `pm list packages` | `AppsTotales` |
| `dumpsys account` | `CuentasTotal`, `CuentasGoogle`, `CuentasTipos`, `CuentaGoogle` (correo ligado) |
| `dumpsys notification --noredact` (filtrado a correos) | Sólo para **completar** los correos que Android redactó; ver §3.4 |
| `settings get secure android_id` | `AndroidId` |

Reglas de esta lectura:

- Cada comando es **opcional e independiente**: si el teléfono lo bloquea, tarda
  o devuelve basura, ese dato queda vacío y **el alta sigue igual**
  (`leerEspecificaciones()` nunca lanza).
- Tope por comando: **15 s** (`MS_ESPERA_ESPECIFICACIONES`); corren todos a la
  vez, así que la lectura completa no cuelga la interfaz.
- `BateriaSalud` y `BateriaEstado` se traducen del código numérico de Android
  (`SALUD_BATERIA`: `2` → «Buena», `3` → «Sobrecalentada»; `ESTADO_BATERIA`:
  `2` → «Cargando», `5` → «Llena»). Son tablas distintas aunque compartan los
  números, por eso se traducen por separado.
- `Root` es **informativo**: el módulo no modifica el teléfono, sólo registra lo
  que ya reporta.
- La pantalla agrupa la ficha en cuatro bloques (**Capacidad**, **Batería**,
  **Cuentas y aplicaciones**, **Sistema**). Los **totales** se muestran en la
  capacidad comercial (`12 GB`, `512 GB`, ver §3.5); lo **disponible** y lo
  **libre** se muestran exactos y con decimales (`3.3 GB (3,337 MB)`), porque
  cambian todos los días y no alimentan ningún catálogo.

#### Capacidad comercial: por qué el total se redondea (§3.5)

Ningún teléfono reporta la capacidad que declara el fabricante: un equipo de
**12 GB** publica **11,190 MB** en `/proc/meminfo` y uno de **512 GB** reporta
**475,594 MB** en `df /data` (el sistema se reserva el resto). Guardar el número
crudo llenaba la ficha y cualquier catálogo que se arme con esos valores de
números irrepetibles («10.9 GB», «464.4 GB»): dos equipos idénticos nunca
coincidían.

Por eso el **total** se ajusta siempre hacia arriba a la capacidad comercial:

| Constante | Escalera |
|---|---|
| `CAPACIDADES_RAM_GB` | 0.5, 1, 2, 3, 4, 6, 8, 12, 16, 18, 24, 32, 48, 64, 96, 128 |
| `CAPACIDADES_ALMACENAMIENTO_GB` | 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192 |

- `capacidadComercialGb(mb, escalera)` toma el **primer escalón** que alcanza la
  lectura, con `HOLGURA_CAPACIDAD` del **3 %** (el redondeo de `df` puede dejar
  12.1 GB en un equipo de 12 GB).
- Si la lectura se sale de la escalera (equipos enormes) se usa el múltiplo de
  **16 GB** superior, para que nunca quede un decimal suelto.
- `estandarizarCapacidadMb()` devuelve la escalera **en MB** (`11,190 → 12,288`,
  `475,594 → 524,288`) porque la columna es `INT` en MB:
  `RamTotalMb = 12288` = 12 GB · `AlmacenamientoTotalMb = 524288` = 512 GB.
- `estandarizarCapacidades()` estandariza **sólo los totales**; `ramDisponibleMb`
  y `almacenamientoLibreMb` se guardan tal cual los reportó el equipo.
- Sin lectura o lectura inválida → `NULL`. **Nunca** se inventa una capacidad.
- `leerEspecificaciones()` aplica la estandarización antes de devolver la ficha,
  así que la pantalla, la tabla y la vista reciben **el mismo número**.

#### Procesador: por qué salía «0» (§3.6)

`/proc/cpuinfo` **no** sirve para el modelo en equipos modernos: en un POCO sólo
imprime `processor : 0` una vez por núcleo, y la expresión anterior tomaba ese
`0` como modelo — de ahí el «Procesador: 0» de la ficha.

Ahora el dato sale de las propiedades `ro.soc.*` que ya venían en el `getprop`
(**no se ejecuta ningún comando extra**), con `/proc/cpuinfo` como respaldo para
equipos viejos:

| `CAMPOS_SOC` | Propiedades (en orden) |
|---|---|
| `fabricante` | `ro.soc.manufacturer`, `ro.soc.vendor`, `ro.chipname` |
| `modelo` | `ro.soc.model`, `ro.chipname`, `ro.board.platform` |
| `plataforma` | `ro.board.platform`, `ro.product.board`, `ro.boot.hardware` |

`resolverProcesador(props, cpuinfo)` arma la etiqueta con lo que el equipo
publique, **sin inventar**:

1. `FABRICANTES_SOC` traduce códigos de fabricante (`QTI`, `qcom` → *Qualcomm*;
   `MTK` → *MediaTek*; `Hisilicon` → *HiSilicon*…). No traduce marcas de teléfono.
2. `FAMILIA_SOC` añade la familia comercial **sólo cuando es inequívoca**
   (`Qualcomm` → *Snapdragon*, `HiSilicon` → *Kirin*, `Samsung` → *Exynos*,
   `Google` → *Tensor*). MediaTek no se traduce: puede ser Dimensity o Helio y el
   equipo no lo distingue.
3. `SOC_COMERCIAL` traduce la **plataforma** a nombre comercial en los Qualcomm
   verificados (`kalama` → *Snapdragon 8 Gen 2*, `pineapple` → *Snapdragon 8 Gen
   3*, `taro` → *Snapdragon 8 Gen 1*, `lahaina` → *Snapdragon 888*, `kona` →
   *Snapdragon 865*, `holi` → *Snapdragon 680*, `bengal` → *Snapdragon 662*). Es
   una **ayuda de lectura, no un catálogo obligatorio**: si la plataforma no está
   listada se muestra el código real del SoC (`SM7325`), que es lo que el equipo
   publica.
4. `parsearProcesador()` **nunca** acepta un valor sin letras, y cuenta los
   núcleos con las líneas `processor :` (por eso `CpuNucleos` sigue saliendo
   bien).

Ejemplo real (POCO F6 Pro, `QTI` / `SM8550` / `kalama`):

```
Procesador : Qualcomm Snapdragon 8 Gen 2 (SM8550)
Núcleos    : 8 núcleos
```

Si el equipo no publica nada de esto, `CpuModelo` queda `NULL` y la fila no se
dibuja: mejor vacío que «0».

#### Por qué el correo sale con `***` y de dónde se completa

El `***` **no lo pone este módulo**. `dumpsys account` imprime los nombres con
`Account.toSafeString()`, que para la cáscara (`shell`) los redacta dejando el
principio y el final: `peruslayer***@gmail.com`. Es una decisión de Android, no
un enmascarado de la app; `dumpsys account --noredact` **sí** devuelve el nombre
completo, pero el `***` igual viene en el volcado de `accounts` en la mayoría de
las versiones.

Solución: un segundo volcado **opcional** (`COMANDOS_ESPECIFICACION.correos`)
lee `dumpsys notification --noredact`, donde los canales de notificación de
Gmail publican la cuenta completa. El proceso es:

1. `correosVisibles(texto)` — extrae con `RE_CORREO` los correos completos del
   volcado (sin `*`), sin repetir.
2. `nucleosDeCorreo(correo)` — los canales llegan **pegados a su clave**
   (`ncg_1_account_peruslayer003@gmail.com`), así que se generan todos los cortes
   por `_` del dominio local (`account_peruslayer003@…`, `peruslayer003@…`) y se
   deduplican.
3. `completarCorreosEnmascarados(valores, visibles)` — para cada valor
   redactado parte el patrón en prefijo/sufijo (`peruslayer` + `@gmail.com`) y
   busca entre los cortes los que empiezan y terminan igual. **Sólo con un único
   candidato** se restaura; con **0 o 2+** se deja el valor original: es
   preferible un correo a medias que uno inventado.
4. `unirCorreos(correos, 200)` — une la lista sin partir ninguna dirección a la
   mitad, porque `CuentaGoogle` es `NVARCHAR(200)`.

Lo que Android siga ocultando **no se pierde ni se rellena a la brava**: viaja en
`correosSinCompletar` y el renderer lo muestra en la fila **«Correos que Android
oculta»** para capturarlo a mano. Si el equipo bloquea el segundo comando (o no
tiene Gmail), la ficha queda igual, sólo con los valores redactados.

### Variables leídas en modo fastboot

`serialno` / `ro.serialno` / `serial`, `ro.product.model` / `model` / `product`,
`ro.product.manufacturer` / `manufacturer` / `brand` / `vendor`,
`ro.build.version.release` / `version-os`, `ro.product.name` / `device`.
Si el bootloader no las expone, el campo simplemente queda vacío.

### Tiempos de espera

`adb`: **20 s** por llamada (`MS_ESPERA`). `fastboot`: **25 s**
(`MS_ESPERA_FASTBOOT`, el bootloader suele ser más lento). Al agotarse se
devuelve `ADB_TIMEOUT` con una instrucción accionable; la interfaz nunca se
queda colgada.

---

## 3. Flujo de la pantalla

1. **Conectar el teléfono** → elegir modo → **Buscar dispositivos**
   (`adb:list-devices`). Devuelve la unión de dispositivos ADB y fastboot; si el
   mismo serial aparece en ambos, gana ADB. Cada elemento trae `modo`.
2. Seleccionar el dispositivo en la lista → **Leer datos**
   (`adb:read-properties` con `serie` y `modo`).
3. La pantalla muestra la ficha de lo leído y prellena:
   - `NombreTelefono` con el `nombreSugerido` (MAYÚSCULAS, colapsando espacios, máx. 150 caracteres).
   - Marca / modelo / SO con el resultado de `db:map-celular`
     (`mapearDetectado`), que compara sin acentos, tolera diferencias de
     mayúsculas y reporta aproximaciones en `avisos`.
   - El número de serie, en un campo **de sólo lectura**.
4. `db:buscar-serie` avisa si ese número de serie ya existe en `CelularesEquipos`
   (para no duplicar el alta).
5. Se completan los campos manuales y se guarda con **Registrar alta**
   (`db:save-celular`).

### Campos que siempre se capturan a mano

`CAMPOS_MANUALES` (18): `IMEI1`, `IMEI2`, `NoTelefono`, `IdCompaniaCelular`,
`IdUsuarioAsignado`, `CorreoAsignado`, `IdCartera`, `IdCoordinadorCelular`,
`IdGerenteCelular`, `NoTelefonoAnterior`, `IdUsuarioAsigno`, `FechaAsignacion`,
`RespaldoWA`, `LineaNueva`, `Observaciones`, `IdPuesto`, `IdGestorCelular`,
`RevisionResponsiva`.

Reglas que se validan **antes** de llamar a la base (y otra vez en el backend):

- `NombreTelefono`, `IdMarcaCelular` e `IdPuesto` son obligatorios
  (`IdPuesto` es `NOT NULL` en `CelularesEquipos`).
- `NoTelefono` y `NoTelefonoAnterior`, si se capturan, deben tener **10 dígitos**.
- `LineaNueva` debe indicarse (sí/no); se guarda como bit.
- Si hay usuario asignado, debe elegirse el **gestor** de la responsiva.
- `IdUsuarioAsigno` se toma de la **sesión** de la aplicación, no del formulario.
- `IMEI1` / `IMEI2`, si se capturan, deben tener **14 a 16 dígitos** (lo normal
  son 15). Se aceptan con espacios porque es común copiarlos como
  `35 846706 398321 5`; el backend los limpia antes de guardar. Dejarlos vacíos
  es válido.

### El IMEI es manual, nunca leído

La restricción del proyecto es explícita: **el sistema no lee el IMEI del
teléfono**. `celulares-adb.js` no consulta `gsm.sim.imei`, `persist.radio.*` ni
`ro.ril.*`, y `celulares-adb-db.js` sólo acepta `IMEI1`/`IMEI2` **si el operador
los teclea** en los campos del formulario (ahí los marca como dato manual).

Si un IMEI capturado ya existe en otro equipo, `celularesDB.crear()` lo rechaza
con el mensaje «El IMEI … ya está registrado en otro teléfono»: el dato tiene
índice único y se valida antes de insertar.

### Catálogos

Se llenan desde `db:load-catalogs` → `celularesDB.catalogos()`:
marcas, modelos, sistemas operativos, compañías, usuarios asignados, carteras,
coordinadores, gerentes, puestos y gestores.

> `dbo.CelularesModelos` **sí tiene** ya `IdMarcaCelular` (lo agrega
> `scripts/celulares-catalogos.sql`), así que el combo de modelos se filtra por la
> marca elegida. Los modelos **sin marca** (los que quedaron de un esquema viejo)
> también se muestran, marcados como `(sin marca)`: si se ocultaran, el modelo
> recién detectado podría desaparecer del combo justo después de crearse.
> `existeColumnaMarcaModelo()` sigue comprobando la columna en
> `INFORMATION_SCHEMA.COLUMNS` **una sola vez por proceso**, así que en una base
> sin migrar el módulo funciona igual (combo completo) sin provocar el error 207.

> **Alta automática de catálogos faltantes.** `asegurarCatalogos()` en
> `celulares-adb-db.js` da de alta en `CelularesMarcas` / `CelularesModelos` /
> `CelularesSistemasOperativos` lo que el teléfono reportó y todavía no existe
> (por ejemplo el modelo `Z2466` de un ZTE recién comprado), reutilizando
> `celularesDB.crearCatalogo()`, que ya comprueba duplicados. `sirveParaCatalogo()`
> descarta basura (`unknown`, `N/A`, `generic`, cadenas de 1 carácter…) y
> `nombreSistemaOperativo()` convierte `14` en `Android 14`. El modelo nuevo se
> liga a la marca detectada. La pantalla avisa en `#adb-avisos` con
> «Se agregó al catálogo: …» y los Ids nuevos se inyectan en los combos antes de
> seleccionarlos (un `<select>` descarta un valor que no tiene opción).
> Antes de crear una marca, `resolverMarca()` la busca en el catálogo real y en
> `dbo.CelularesMarcaAlias` (ver §2), así que lo normal es que **no** haya que
> crear nada: sólo se da de alta cuando el texto es creíble y no se parece a
> ninguna marca existente.
> **No** se crean compañías: el nombre que publica la SIM es demasiado variable
> («AT&T MX», «Telcel MX») y duplicaría el catálogo. Las que faltan se capturan a
> mano con el botón **+ Nuevo** del combo Compañía (o se siembran en
> `scripts/celulares-modulo.sql`; `NEXTOR`, MCC/MNC `334140`, ya va en la
> semilla).

> **Catálogos casi vacíos.** `revisarCatalogos()` en el renderer avisa en la banda
> `#adb-avisos` cuando `CelularesMarcas`, `CelularesModelos`,
> `CelularesSistemasOperativos` o `ActivoFijoPuestos` tienen 0 o 1 registro. Esos
> avisos son permanentes (se muestran también después de «Limpiar formulario»),
> porque sin opciones en esos combos el alta no se puede guardar: `IdMarcaCelular`
> e `IdPuesto` son obligatorios en `CelularesEquipos`.

---

## 4. Qué se guarda y dónde

### `dbo.CelularesEquipos`

Se escribe con **`celularesDB.crear()`** (la misma función del módulo manual),
así que se heredan todas sus garantías: transacción, `Activo = 1`,
`IdUsuarioAlta`, marca de tiempo en hora de México (`AHORA_MEXICO`), historial
en `CelularesHistorial` y asignación automática del número en
`CelularesStockNumeros` (`Estado = 'Asignado'`).

### `dbo.CelularesEquiposAdb` (bitácora de la detección)

Tabla **aditiva** creada por `scripts/celulares-adb.sql`. Guarda lo que el
dispositivo reportó **y la ficha técnica completa**, separada del alta del
equipo (51 columnas en total: 11 de la bitácora + 40 de la ficha, de las
cuales 6 son de la SIM).

**Identificación y auditoría**

| Columna | Contenido |
|---|---|
| `IdEquipoAdb` | PK IDENTITY |
| `IdCelular` | FK lógica a `CelularesEquipos.IdCelular` (sin constraint, igual que el resto del módulo) |
| `NumeroSerie` | Serie capturada/leída |
| `MarcaDetectada`, `ModeloDetectado`, `VersionAndroid`, `NombreDispositivo`, `SerieAdb` | Lo que devolvió el teléfono |
| `ModoLectura` | `'adb'` o `'fastboot'` |
| `IdUsuarioAlta`, `FechaAlta` | Auditoría del alta |

**Ficha técnica (40 columnas nuevas, todas `NULL`-ables)**

| Grupo | Columnas |
|---|---|
| Tarjeta SIM | `EstadoSim` (traducido: «Cargada (lista)»), `OperadorSim`, `OperadorCodigoSim` (MCC+MNC), `PaisSim` (`MX · México`), `IccidSim`, `CompaniaSim` (ya resuelta contra el catálogo) |
| Capacidad y rendimiento | `RamTotalMb`, `RamDisponibleMb`, `AlmacenamientoTotalMb`, `AlmacenamientoLibreMb`, `CpuModelo`, `CpuNucleos`, `PantallaResolucion`, `PantallaDensidad` |
| Batería | `BateriaNivel`, `BateriaSalud`, `BateriaEstado`, `BateriaTemperatura`, `BateriaVoltaje` |
| Aplicaciones y cuentas ligadas | `AppsUsuario`, `AppsTotales`, `CuentasTotal`, `CuentasGoogle`, `CuentasTipos`, `CuentaGoogle` (`NVARCHAR(200)`; admite varios correos separados por `, ` cuando el equipo tiene más de una cuenta Google), `AndroidId` |
| Compilación y sistema | `VersionSdk`, `BuildId`, `BuildDisplay`, `BuildFingerprint`, `BuildFecha`, `BuildTipo`, `BuildTags`, `ParcheSeguridad` |
| Hardware y estado | `Arquitectura`, `Plataforma`, `Hardware`, `Producto`, `Cifrado`, `Root` |
| Propiedades crudas | `PropiedadesJson` (`NVARCHAR(MAX)`, todas las de `getprop`) |

Índices: `IX_CelularesEquiposAdb_IdCelular`, `IX_CelularesEquiposAdb_NumeroSerie`.

> **El IMEI también queda fuera del JSON.** `propiedadesSeguras()` (capa ADB)
> descarta toda llave que coincida con `imei`/`meid` antes de armar el objeto, y
> `registrarDeteccion()` vuelve a filtrarlas antes de escribir
> `PropiedadesJson`. Son dos barreras independientes: aunque `getprop` publique
> el IMEI, nunca llega a la base.

#### Cómo se escribe

`registrarDeteccion()` no tiene una lista fija de columnas: recorre
`COLUMNAS_DETECCION` y **sólo escribe las que existen** en
`INFORMATION_SCHEMA.COLUMNS` (caché por proceso). Eso permite que el módulo
funcione igual con el esquema viejo de 11 columnas y con el nuevo de 51, sin
error 207 ni migración obligatoria.

Cada columna de `COLUMNAS_DETECCION` declara su `origen`, y `valoresDeDeteccion()`
lo respeta para que un dato nunca se lea del objeto equivocado:

| `origen` | De dónde sale | Ejemplos |
|---|---|---|
| `datos` | lo que arma el renderer en el alta | `numeroSerie`, `modoLectura`, `operadorCompania` |
| `sim` | `datos.sim` (`leerSim()`) | `estadoTexto`, `operadorCodigo`, `iccid` |
| `ficha` | `datos.especificaciones` (`leerEspecificaciones()`) | `ramTotalMb`, `cuentasTipos`, `androidId` |

Agregar un dato nuevo son **dos líneas**: la columna en
`scripts/celulares-adb.sql` y la entrada aquí con su `origen`.

Si la bitácora falla, **el alta ya está hecha** y el error sólo se registra en
el log: nunca se pierde una captura por un problema de auditoría.

#### `dbo.vw_CelularesEquiposAdbFicha` (sólo lectura)

Una fila por teléfono con su lectura **más reciente** (`MAX(IdEquipoAdb)` por
`IdCelular`), con la ficha completa ya unida a `CelularesEquipos`. Sirve para
consultar / exportar la ficha sin escribir JOINs:

```sql
SELECT * FROM dbo.vw_CelularesEquiposAdbFicha ORDER BY NombreTelefono;
```

La vista se crea con `CREATE OR ALTER`, así que volver a ejecutar
`scripts/celulares-adb.sql` la deja actualizada sin errores.

### Ver la ficha desde el módulo de Celulares

En la pestaña **Inventario** de `celulares.html` cada fila tiene el botón
**Ver detalle (ficha técnica USB)**. No es un módulo aparte: el listado y la
ficha salen de la misma consulta, así que no hay forma de que muestren equipos
distintos.

- Backend: `obtenerDetalleTecnico(idCelular)` en `celulares.js` → devuelve
  `{ ok, equipo, ficha, lecturas, disponible, mensaje }`.
- IPC: `cel-detalle-tecnico` (`main.js`, permiso `cel:listado:ver`) →
  `window.api.celulares.verDetalleTecnico(id)` (`preload.js`).
- Renderer: `abrirDetalleTecnico()` pinta 7 bloques
  (equipo registrado, identificación, capacidad, batería, SIM, cuentas/apps,
  compilación) más la tabla de **últimas lecturas** guardadas.

**Cómo se evita el cruce de datos**

| Riesgo | Qué hace el módulo |
|---|---|
| Mezclar lecturas viejas de otro teléfono | Se consulta la **vista**, que devuelve sólo la lectura más reciente (`MAX(IdEquipoAdb)` por `IdCelular`) |
| Buscar por número de serie y traer otro renglón | La consulta es **por `IdCelular`** (la llave del listado), nunca por serie |
| Que un teléfono reingresado se duplique | `buscarPorSerie()` avisa antes de guardar; el alta sigue siendo una sola fila en `CelularesEquipos` |
| Esquema viejo / script sin aplicar | `disponible: false` con el motivo; el detalle normal del teléfono se sigue mostrando |
| Vista borrada pero tabla viva | Se cae a leer `CelularesEquiposAdb` directamente y se anota el aviso en el modal |
| Columnas nuevas en la vista | `CAMPOS_FICHA_ADB` y `CAMPOS_HISTORIAL_ADB` son listas explícitas filtradas contra `INFORMATION_SCHEMA`: un cambio de vista no rompe la pantalla |

El IMEI que muestra ese bloque es **el capturado a mano** en `CelularesEquipos`;
nunca proviene de la ficha del teléfono.

### Regla de aislamiento

- `celulares-adb.js` **no** conoce la base de datos ni la interfaz.
- `celulares-adb-db.js` **no** conoce ADB.
- El renderer sólo habla con `window.api.celularesAdb` (canales `adb:*` y `db:*`).

---

## 5. IPC expuesto

`src/js/preload.js` → `window.api.celularesAdb`:

| Método | Canal | Permiso exigido en `main.js` |
|---|---|---|
| `listarDispositivos()` | `adb:list-devices` | `cel:crear` \| `celulares` |
| `leerPropiedades(serie, modo)` | `adb:read-properties` | `cel:crear` \| `cel:editar` \| `celulares` |
| `cargarCatalogos()` | `db:load-catalogs` | `cel:crear` \| `cel:cat:ver` \| `celulares` |
| `mapear(detectado)` | `db:map-celular` | `cel:crear` \| `cel:editar` \| `celulares` |
| `buscarPorSerie(serie)` | `db:buscar-serie` | `cel:crear` \| `cel:editar` \| `celulares` |
| `guardar(datos)` | `db:save-celular` | `cel:crear` |

Además, la página se registra en `RUTAS_MODULOS` como
`activofijo_celulares_adb` con permiso `celulares`, y tiene entrada propia en
`SECCIONES`, `REGLAS_ACTIVOFIJO` y `CONTEXTOS_ACTIVOFIJO`
(`src/js/permisos-ui.js`).

Para mostrar la ficha se usa el API del módulo de Celulares (misma sesión, mismo
permiso que el listado):

| Método | Canal | Permiso exigido en `main.js` |
|---|---|---|
| `celulares.verDetalleTecnico(id)` | `cel-detalle-tecnico` | `cel:listado:ver` \| `celulares` |

---

## 6. Códigos de error y qué hacer

Todos llegan al renderer como `{ ok: false, codigo, mensaje, ayuda }`. La
interfaz muestra `mensaje` y, debajo, `ayuda`.

Los dos códigos de «no instalado» añaden además `rutasBuscadas` (arreglo con
todas las rutas que el módulo comprobó). El renderer las imprime debajo de la
ayuda y el backend las deja en el log, así que ya no hay que adivinar dónde
espera el ejecutable.

Cuando `adb.exe` existe pero le faltan las DLL de Windows, cualquier respuesta
de error agrega `dllsFaltantes` (p. ej. `["AdbWinApi.dll"]`) y lo dice en
`ayuda`: sin esas DLL el proceso ni arranca y el error crudo no explica nada.

| Código | Significado | Acción |
|---|---|---|
| `ADB_NO_INSTALADO` | No se encontró `adb.exe` (`spawn adb.exe ENOENT`). | Copiar `adb.exe` + las dos DLL a `Extras\` o `Extras\platform-tools\` (junto al ejecutable), instalarlo en `C:\platform-tools` o fijar `ADB_PATH`. Ver nota siguiente: **no es un driver**. |
| `FASTBOOT_NO_INSTALADO` | No se encontró `fastboot.exe`. | Copiar `fastboot.exe` a `Extras\` / `Extras\platform-tools\` (vive junto a `adb.exe`) o fijar `FASTBOOT_PATH`. |
| `ADBKIT_FALTANTE` | Falta `@devicefarmer/adbkit` en el paquete. | Reinstalar dependencias / reconstruir el instalador. |
| `DISPOSITIVO_NO_AUTORIZADO` | El teléfono no aceptó la depuración USB. | Desbloquear el teléfono y aceptar el diálogo de autorización. |
| `DISPOSITIVO_OFFLINE` | El teléfono está conectado pero aparece «offline». | Reconectar el cable y reiniciar la depuración USB. |
| `DISPOSITIVO_NO_ENCONTRADO` | ADB/fastboot lo perdió. | Verificar cable y `adb devices` / `fastboot devices`. |
| `ADB_TIMEOUT` | Se agotó el tiempo de espera. | Reconectar el cable; aceptar el aviso de autorización si aparece. |
| `FASTBOOT_ERROR` | Fastboot respondió con error. | Revisar el mensaje: normalmente el teléfono no está en bootloader. |
| `ADB_ERROR` | Error no clasificado. | Revisar el log (ver abajo). |
| `SERIE_REQUERIDA` | No se seleccionó dispositivo. | Elegir un teléfono de la lista. |
| `DB_CATALOGOS` | No se pudieron cargar los catálogos. | Revisar la conexión a SQL Server. |
| `FALTA_NOMBRE` / `FALTA_MARCA` / `FALTA_PUESTO` | Falta un dato obligatorio. | Completar el formulario. |
| `SIN_SESION` | La sesión expiró. | Volver a iniciar sesión. |
| `DB_GUARDAR` | Falló el alta en la base. | Revisar el mensaje; el alta es transaccional, no queda a medias. |

### Logs

`%APPDATA%\proyectoequipos\logs\celulares-adb.log`
(misma carpeta que las credenciales cifradas). Ahí se registran los fallos de
detección, de mapeo y de la bitácora. Nunca se escribe la contraseña de la base
ni datos sensibles del teléfono.

---

## 7. Puesta en marcha

```bash
# 1. Instalar dependencias (adbkit viaja aquí)
npm install

# 2. Crear la bitácora dbo.CelularesEquiposAdb + ficha técnica (idempotente, aditivo)
npx electron scripts/_run-sql.js scripts/celulares-adb.sql

# 3. Poblar catálogos de marcas/modelos/SO y agregar IdMarcaCelular (idempotente)
npx electron scripts/_run-sql.js scripts/celulares-catalogos.sql

# 4. Crear dbo.CelularesMarcaAlias y sembrar los sinónimos de marca (idempotente)
npx electron scripts/_run-sql.js scripts/celulares-marca-alias.sql

# 5. Correr la aplicación
npm start
```

El paso **4 es opcional pero recomendado**: sin esa tabla el módulo funciona
igual (compara contra el catálogo y usa el diccionario de respaldo), pero no
aprende sinónimos nuevos. Con ella, cada equipo que se resuelve por
aproximación deja su alias guardado y la siguiente lectura es exacta.

Los scripts SQL se pueden ejecutar varias veces: comprueban la existencia de
cada tabla, columna, índice y vista antes de crearlos, y **no tocan ninguna
tabla de otro módulo** (`CelularesEquipos` sigue siendo del módulo de
Celulares).

La verificación final de `celulares-adb.sql` devuelve, entre otros resultados,
`ColumnasFichaTecnica` (debe ser **35**), `ColumnasSim` (debe ser **6**), la
confirmación de la vista y los conteos de catálogos.

**La sección 3.3 sí escribe datos, pero sólo en su propia tabla.** Normaliza las
lecturas viejas de `dbo.CelularesEquiposAdb` al formato que produce hoy la
aplicación (ver §3.5 y §3.6): estandariza los totales de RAM y almacenamiento a
la capacidad comercial y rellena/limpia `CpuModelo`. Es **idempotente**: lo ya
normalizado no cambia, así que se puede correr las veces que haga falta. Antes
de aplicar en producción conviene mirar el antes/después con un `SELECT` sobre
`RamTotalMb`, `AlmacenamientoTotalMb` y `CpuModelo`. Los equipos cuya lectura
vieja no tenga `ro.soc.*` en `PropiedadesJson` conservan su `CpuModelo` (si
tenía letras) o quedan en `NULL`; una **nueva lectura** del teléfono los completa.

Verificación rápida del entorno desde PowerShell:

```powershell
adb version
adb devices -l
fastboot devices -l        # sólo con el teléfono en bootloader
```

---

## 8. Criterios de aceptación

1. El teléfono conectado con depuración USB aparece al pulsar **Buscar
   dispositivos**, con su serie y su modo (`adb`).
2. Con el teléfono en bootloader aparece igual, marcado como `fastboot`, y
   **Leer datos** responde sin error (aunque sin marca/modelo/SO).
3. `NombreTelefono` se prellena con el nombre detectado y es editable.
4. Marca, modelo y sistema operativo se preseleccionan cuando el catálogo tiene
   coincidencia; si no, se avisa con el texto de `avisos` y se eligen a mano.
5. Si el número de serie ya existe, la pantalla lo advierte **antes** de guardar.
6. Guardar sin nombre, sin marca o sin puesto se rechaza con mensaje claro, sin
   llegar a la base.
7. El alta crea el registro en `CelularesEquipos` con `Activo = 1`,
   `IdUsuarioAlta` de la sesión y la fecha en hora de México.
8. El número (si se capturó) queda en `CelularesStockNumeros` con
   `Estado = 'Asignado'`.
9. Se inserta una fila en `CelularesEquiposAdb` con el `ModoLectura` correcto.
10. **Ningún** IMEI se lee, se muestra ni se guarda en ningún punto del flujo:
    ni en `IMEI1`/`IMEI2` (sólo manuales), ni en `PropiedadesJson`.
11. Sin Platform Tools instalado, la pantalla muestra el error con su ayuda y
    el resto de la aplicación sigue funcionando normalmente.
12. **La ficha técnica se guarda**: `SELECT RamTotalMb, AlmacenamientoTotalMb,
    CpuModelo, AppsTotales, CuentasTotal FROM dbo.vw_CelularesEquiposAdbFicha`
    devuelve datos del teléfono recién registrado.
13. Si un comando de la ficha falla (p. ej. `dumpsys account` bloqueado), el
    alta se completa igual y sólo ese dato queda `NULL`. La interfaz no muestra
    ningún error por ello.
14. La ficha desaparece sin romper el módulo si el esquema viejo se mantiene:
    sin las columnas nuevas, `registrarDeteccion()` escribe sólo la bitácora
    básica (probado con la tabla de 11 columnas).
15. **La SIM se guarda traducida**: `SELECT EstadoSim, OperadorSim, PaisSim,
    IccidSim FROM dbo.vw_CelularesEquiposAdbFicha` devuelve «Cargada (lista)»,
    el operador (o `Operador 334020` si el teléfono no publicó el nombre) y
    `MX · México`, **no** `LOADED` ni `mx`.
16. El botón **Ver detalle (ficha técnica USB)** de `celulares.html` abre la
    ficha del teléfono correcto por `IdCelular`, muestra las últimas lecturas y
    avisa —sin romperse— cuando el alta fue manual o el script no está aplicado.
17. **Las marcas salen del catálogo, no del código.** Un equipo de una marca que
    sólo existe en `CelularesMarcas` (`Mitsui`, `Along`, `MC32020`, `Zuum`…)
    queda preseleccionado en el combo sin tocar ningún archivo. Un texto raro
    (`Samsung Electronics Co., Ltd.`, `moto`, `Samsung Electronics`) resuelve a
    la marca existente y **no** crea una fila nueva.
18. **El alias se aprende solo.** Después de una lectura no literal,
    `SELECT Alias, Origen FROM dbo.CelularesMarcaAlias WHERE Origen = N'equipo'`
    devuelve la pareja, y la segunda lectura del mismo texto ya es exacta
    (sin aviso de aproximación).
19. **Nunca se inventa una marca.** Un texto que no se parece a ninguna marca
    del catálogo (`alps`, `unknown`, `Shenzhen Mystery Devices`) deja el combo
    vacío con su aviso; no se crea una marca basura.
20. `Compañía` se preselecciona cuando el operador ya está en
    `CelularesCompanias` (`NEXTOR` viene en la semilla con MCC/MNC `334140`) y
    el nombre llega con la coma del teléfono (`NEXTOR,`) recortada; si el
    operador no está, el combo queda vacío y se elige a mano o con **+ Nuevo**.
21. **Las capacidades son comerciales, no crudas.** Un teléfono de 12 GB con
    512 GB guarda `RamTotalMb = 12288` y `AlmacenamientoTotalMb = 524288`, y la
    ficha muestra `RAM total 12 GB` · `Almacenamiento total 512 GB`. Nunca
    aparece `10.9 GB` ni `464.4 GB`, de modo que dos equipos iguales producen
    exactamente el mismo valor (catálogos finitos). Lo **disponible** y lo
    **libre** siguen exactos.
22. **El procesador dice qué es.** La ficha muestra el SoC real
    (`Qualcomm Snapdragon 8 Gen 2 (SM8550)`), nunca `0`; `CpuNucleos` sigue
    saliendo del conteo de `/proc/cpuinfo` (`8 núcleos`). Si el equipo no
    publica nada del SoC, la fila «Procesador» no se dibuja (no se escribe un
    valor inventado).
