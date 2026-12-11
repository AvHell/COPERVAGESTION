# Inventario de Equipos

Aplicación de escritorio Electron para administrar equipos, pisos, activo fijo y responsivas.

## Requisitos

- Windows 10/11 para la configuración de credenciales cifradas.
- Node.js y npm para desarrollo.
- Acceso de red al servidor SQL Server configurado por la organización.

## Inicio de sesión y conexión a SQL Server

Las credenciales de base de datos no se guardan en el código ni en un archivo `.env`. En el primer inicio, la aplicación solicita servidor, puerto (recomendado 1433), base de datos, usuario y contraseña; prueba la conexión y guarda el bloque cifrado mediante `safeStorage` de Electron, respaldado por el almacenamiento seguro del sistema operativo (DPAPI en Windows).

El archivo cifrado se guarda en el directorio de datos de usuario de Electron (`app.getPath('userData')`), fuera de la carpeta de instalación y del repositorio. Al volver a abrir el asistente, el servidor, puerto, base de datos y usuario se precargan y la contraseña queda en blanco: si se deja vacía se reutiliza la guardada, siempre que el destino (servidor, puerto, base de datos y usuario) no haya cambiado. La configuración queda ligada al perfil de Windows que la creó: ejecuta la aplicación con ese mismo usuario. No copies el archivo cifrado a otra computadora o perfil.

Para desarrollo o despliegues administrados se admite una configuración inicial por variables de entorno: `DB_SERVER`, `DB_PORT` (opcional), `DB_DATABASE`, `DB_USER` y `DB_PASSWORD`. Si están completas y todavía no hay una configuración cifrada, se guardan cifradas al iniciar. La configuración visual de primer inicio es la opción recomendada. No guardes estas variables en el repositorio, scripts compartidos, logs ni archivos `.env` distribuidos.

Para cambiar las credenciales guardadas, elimina **solo** `db-credentials.dat` del directorio de datos de usuario de la aplicación y vuelve a iniciarla para abrir el asistente de configuración. No es necesario reinstalar ni borrar otros datos de usuario.

### Actualizaciones

Las actualizaciones se anuncian mediante un cuadro de diálogo nativo y son obligatorias. Mientras se descarga e instala una nueva versión, las ventanas de la aplicación permanecen bloqueadas. La conexión cifrada se conserva entre versiones: solo se solicita de nuevo cuando cambia el usuario de Windows o el origen de la instalación (otra carpeta de instalación u otra copia portable), que se registra en `instalacion.json` dentro del directorio de datos de usuario. El resto de datos locales de la aplicación nunca se borra.

### Límite de seguridad importante

El cifrado local protege las credenciales almacenadas en reposo y evita publicarlas junto al código. No puede ocultar una contraseña que una aplicación de escritorio necesita usar: un usuario con control de la computadora puede inspeccionar el proceso o la conexión en ejecución. La solución recomendada para producción con usuarios no confiables es mover el acceso SQL a una API/backend controlado, guardar el secreto únicamente en el servidor (por ejemplo, un gestor de secretos) y autenticar cada usuario frente a esa API. Usa una cuenta SQL de mínimo privilegio. La conexión mantiene la opción TLS compatible con la versión anterior (`trustServerCertificate`); para validar certificados, instala un certificado confiable en SQL Server y cambia esa opción a `false`.

Si una credencial se incluyó alguna vez en un commit o en un repositorio remoto, quitarla del archivo actual no la elimina del historial. Rota/revoca esa contraseña en SQL Server y, si el repositorio fue público, limpia el historial y coordina la invalidación de clones y artefactos antiguos.

## Desarrollo y empaquetado

### Migración de control general de IP y movimientos futuros

Antes de usar **Control general de IP** o las propuestas del plano, ejecuta `scripts/control-general-ip.sql` en la base de datos configurada de la aplicación. El script crea los catálogos y tablas separados del inventario de clientes y del plano actual, e inserta opciones iniciales que después se pueden editar desde la aplicación. El control general muestra sus registros editables junto con las IP estáticas de equipos activos cuyo `IdCliente` corresponde a un cliente existente. En equipos de clientes, las acciones permiten editar únicamente los datos complementarios; las IP de ambas fuentes se consideran ocupadas y se bloquean al intentar registrar una IP duplicada. Al desactivar o eliminar un equipo de cliente, deja de aparecer en el control general y su IP deja de reservarse.

Si ya ejecutaste la migración anterior, ejecuta también `scripts/plano-futuros-multi-piso.sql`. Esta actualización conserva las propuestas existentes y habilita propuestas que incluyan dos pisos en la vista dual, con movimientos entre ellos sin alterar las ubicaciones actuales.

Para editar desde el control general los datos complementarios de las IP que pertenecen a clientes, ejecuta también `scripts/control-general-ip-datos-clientes.sql`. Esa tabla guarda MAC, dispositivo, tipo, site, puerto Fortinet y descripción sin cambiar la IP, hostname, cliente, piso o estado del equipo en `Equipos`.

### Migraciones de Activo Fijo

`scripts/activo-fijo-3fn.sql` normaliza el módulo de Activo Fijo a tercera forma normal (catálogos y tabla puente de accesorios) y es idempotente. Después de ejecutarlo, corre `scripts/fix-responsivas-trigger.sql` (repara el trigger de responsivas) y `scripts/estatus-pendiente.sql`, que crea o reactiva el estatus **PENDIENTE** en `ActivoFijoEstatus`. Sin ese registro, las responsivas creadas con estatus *Pendiente* fallan con el error 515 porque el trigger no encuentra el `IdEstatus`.

Ejecuta también `scripts/responsivas-liberar-activo.sql`, que reescribe el mismo trigger `trg_AFR_AfterUpdate` con la regla correcta de liberación: al **devolver** o **cancelar** una responsiva el activo queda en **DISPONIBLE y sin usuario de inventario** (quién lo tenía queda en la responsiva cerrada y en el histórico de asignaciones), y si una responsiva abierta cambia de receptor el usuario del activo se resincroniza. Sin esta regla el activo devuelto se quedaba marcado *Asignado* a la persona anterior, y como algunos tipos exigen usuario era imposible vaciarlo desde el formulario: la única salida era eliminar el activo. El script termina con una consulta que lista los activos inconsistentes que quedaron de antes (debe devolver 0 filas).

#### Personas, carteras y buscador de Responsivas

Ejecuta `scripts/activo-fijo-usuarios-carteras.sql` (idempotente y aditivo). Crea la tabla puente `dbo.ActivoFijoUsuariosCarteras`, que liga **persona ↔ cartera** —una persona puede atender varias carteras— y guarda el puesto y el correo **por cartera**. Es lo que permite que, en Responsivas, al elegir a la persona se autollenan la cartera, el puesto y el correo con un solo input de búsqueda por nombre, cartera o correo, en lugar del `select` completo más un input de filtro. El script siembra las relaciones con datos que ya existen (responsivas históricas y equipos asignados en `ActivoFijoEquipos`), marcando cada una con su `Origen` (`responsiva`, `inventario` o `manual`), y a partir de ahí cada responsiva guardada afina la relación sola. Sin el script la aplicación funciona igual: el buscador encuentra por nombre, pero no hay carteras que autollenar. Detalles de diseño en `docs/responsivas-asignacion.md`.

El mismo buscador se usa fuera de Responsivas. El componente compartido es `src/ActivoFijo/js/buscador-personas.js` (estilos en `src/ActivoFijo/css/buscador-personas.css`) y lo consumen **Celulares** (`#cel-persona-buscar`), **Alta por USB** (`#adb-persona-buscar`) e **Inventario de Activo Fijo** (`#usuario-buscar`). En las tres, el valor elegido se sigue guardando en el control de siempre —ahora oculto— (`#cel-usuario`, `#adb-usuario` y `#usuario-asignado`), así que el guardado y la carga en edición no cambiaron; al elegir persona se autollenan cartera, puesto y correo, y aparecen *chips* si atiende varias carteras. El IPC `af-resp-lista-personas` acepta el permiso de cualquiera de los tres módulos porque sólo lee el catálogo compartido. Sin la tabla puente (o sin permiso) la lista llega vacía y el campo se escribe a mano, sin error visible.

#### Detalle del activo, diademas y procedencia de IP

Ejecuta en este orden (todos son idempotentes y aditivos):

1. `scripts/activo-fijo-detalle.sql` — tablas/vistas del detalle del activo (red, cuentas, programas, piezas).
2. `scripts/activo-vivo-unificado.sql` — permite `TipoComponente = 'DIADEMA'` y agrega a las piezas `MAC`, `ConectadoA`, `EstadoConexion` y `Bateria`; agrega `OrigenIP`/`EsConfiable` a `InventarioGeneralIP` con su `CHECK` y siembra el TipoIP **WiFi (controlador)**.
3. `scripts/activo-vivo-vistas.sql` — crea las vistas de sólo lectura `vw_InventarioIPUnificado` y `vw_ActivoFijoPiezasUnificadas`, que evitan duplicar IP/hostname/MAC y series.
4. `scripts/activo-vivo-verificar.sql` — comprobación final: revisa columnas, `CHECK` y vistas, prueba la regla de procedencia y una diadema completa dentro de una transacción con `ROLLBACK` (no deja datos).

5. `scripts/activo-fijo-discos.sql` — reescribe `dbo.vw_ActivoFijoEquipoInline` **sin perder ninguna columna** y le agrega `Discos`: un renglón por **disco físico** con su capacidad legible (`3.64 TB`, nunca la suma de particiones) y sus particiones anidadas. Es aditivo e idempotente; sin él la app funciona igual, sólo que el maestro no muestra el desglose. El contrato con el colector (una fila por disco en `TipoComponente = 'DISCO'`, capacidad física en `Detalles.sizeGb` y `particiones[]` **sin** espacio libre, deduplicación por `NoSerie` intacta) y la regla única de formato están en `docs/colector-discos.md`.

Regla de la IP: lo **estático** es inventario duro (`Manual`/confiable). Lo que entregue **DHCP** o un **controlador WiFi** es volátil (`EsConfiable = 0`) y la interfaz lo oculta por defecto tras la casilla *Incluir volátiles*. Detalles de diseño en `docs/control-general-unificado.md`; el prompt para que el colector reporte diademas y los campos nuevos está en `docs/colector-diademas.md`.

### Migraciones de Celulares

El módulo de Celulares (teléfonos) y su alta por USB se montan con scripts aditivos e idempotentes, en este orden:

1. `scripts/celulares-modulo.sql` — tablas propias del módulo (`CelularesMarcas`, `CelularesModelos`, `CelularesEquipos`, `CelularesHistorial`, stock de números y SIM). Sólo lee `ActivoFijo*` y `Usuarios` por JOIN.
2. `scripts/celulares-adb.sql` — `dbo.CelularesEquiposAdb` (bitácora de la detección + **35 columnas de ficha técnica**: RAM, almacenamiento, CPU, pantalla, batería, cuentas, apps, compilación, `PropiedadesJson`) y la vista de sólo lectura `dbo.vw_CelularesEquiposAdbFicha` (última lectura por teléfono). La sección 3.3 normaliza las lecturas viejas a la capacidad comercial (`12,288 MB` = 12 GB, `524,288 MB` = 512 GB) y limpia procesadores inválidos; es idempotente.
3. `scripts/celulares-catalogos.sql` — agrega `IdMarcaCelular` a `CelularesModelos` (con índice y FK) y siembra sistemas operativos y modelos reales por marca, para que el mapeo automático de marca/modelo tenga contra qué comparar.
4. `scripts/celulares-marca-alias.sql` — `dbo.CelularesMarcaAlias`: los sinónimos de marca aprendidos del propio equipo. Opcional: sin la tabla el módulo funciona igual, pero no aprende alias nuevos.

El módulo **nunca lee el IMEI**: `IMEI1`/`IMEI2` sólo se capturan a mano. Referencia completa en `docs/celulares-adb.md`.


La fecha de mantenimiento queda fijada al día actual para los usuarios sin el permiso **Modificar fecha del mantenimiento**. Un administrador puede asignar ese permiso desde la gestión de roles.

```powershell
npm ci
npm start
npm run dist:all
```

`npm ci` instala las dependencias exactas de `package-lock.json`; úsalo también para reconstruir una instalación local incompleta antes de empaquetar. `npm run dist:all` genera el instalador NSIS y la versión portable para Windows x64 en `dist`. Ambos paquetes incluyen la plantilla `Formatos/ResponsivaCelulares.pdf` como recurso de la aplicación.

La versión de la aplicación se mantiene en `package.json` y `package-lock.json`. El publicador de actualizaciones está configurado en la sección `build.publish` de `package.json`.
