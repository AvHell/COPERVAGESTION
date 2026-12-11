/* =========================================================
   CELULARES — LECTURA DEL DISPOSITIVO POR USB (ADB)
   ---------------------------------------------------------
   Capa AISLADA de ADB: no conoce la base de datos ni la interfaz.
   Todo lo que devuelve son objetos planos serializables por IPC.

   Se apoya en @devicefarmer/adbkit (preferido). Si la librería no
   estuviera instalada en el equipo, se informa el error en lugar de
   fallar de forma críptica.

   DOS MODOS DE LECTURA:
     · adb      → teléfono encendido y con depuración USB. Trae marca,
                  modelo, versión de Android, serie y datos de la SIM
                  (estado, operador, ICCID) desde `getprop`.
     · fastboot → teléfono en el bootloader / fastbootd. Se usa
                  child_process con `fastboot devices -l` y
                  `fastboot -s <serie> getvar all`; sólo entrega las
                  variables del bootloader (serie, producto, ranura...).

   ⚠️ RESTRICCIÓN DEL PROYECTO: no se lee el IMEI.
   No se consultan `gsm.sim.imei`, `persist.radio.*` (salvo el ICCID de la
   SIM, que identifica la tarjeta y no el equipo), `ro.ril.*` ni ninguna otra
   propiedad relacionada. Sólo se leen las propiedades listadas en
   CAMPOS_PROPIEDAD y CAMPOS_SIM. El IMEI se captura a mano en el
   formulario si hace falta.

   Script de verificación del entorno: scripts/celulares-adb.sql
   (no toca ADB, sólo la BD). La instalación de ADB se documenta en
   docs/celulares-adb.md
   ========================================================= */
const fs = require('fs');
const path = require('path');
const log = require('../../js/log-local');
/* Traducción de lo que publica el teléfono a nombres de los catálogos
   (marcas y modelos comerciales). Ver celulares-marcas.js. */
const marcas = require('./celulares-marcas');

const LOG = 'celulares-adb.log';

/* La librería se resuelve una sola vez. En producción viaja dentro de
   node_modules; si falta, `requerirAdbkit()` lanza un error con código. */
let adbkit = null;
let errorAdbkit = null;
try {
    adbkit = require('@devicefarmer/adbkit');
} catch (err) {
    adbkit = null;
    errorAdbkit = err;
}

/* Propiedades de Android que sí se leen (en orden de preferencia).
   Nótese que NO hay ninguna entrada de IMEI.
   `getprop` devuelve TODAS las propiedades en una sola llamada, así que
   ampliar estas listas no cuesta ni un proceso extra. */
const CAMPOS_PROPIEDAD = {
    /* La marca se resuelve con celulares-marcas.js: el teléfono publica el
       fabricante legal ("Xiaomi Communications Co., Ltd.") y la marca
       comercial ("POCO"), y el catálogo guarda "Xiaomi"/"Poco". La lista de
       propiedades está en `marcas.CAMPOS_MARCA`, para no duplicarla. */
    marca:              marcas.CAMPOS_MARCA,
    /* El modelo "de fábrica" (ro.product.model) suele ser el código interno
       (p. ej. "25078PC3EG"), que casi nunca coincide con el nombre comercial
       del catálogo. Se prueba primero el nombre comercial que publican
       algunas capas y al final el código interno; además, los códigos
       verificados se traducen en MODELOS_CONOCIDOS (celulares-marcas.js). */
    modelo:             marcas.CAMPOS_MODELO,
    versionAndroid:     ['ro.build.version.release'],
    nombreDispositivo:  ['ro.product.name', 'ro.product.device'],
    numeroSerie:        ['ro.serialno']
};

/* Datos de la tarjeta SIM. NO incluyen el IMEI: sólo identifican la línea
   (operador, país) y la tarjeta (ICCID). Se leen de las mismas propiedades
   que `getprop` ya devolvió, sin comandos adicionales. */
const CAMPOS_SIM = {
    estado:         ['gsm.sim.state', 'gsm.sim.state.1', 'ril.sim.state'],
    operador:       ['gsm.operator.alpha', 'gsm.sim.operator.alpha',
                     'gsm.operator.spn', 'gsm.sim.operator.spn'],
    operadorCodigo: ['gsm.operator.numeric', 'gsm.sim.operator.numeric'],
    pais:           ['gsm.operator.iso-country', 'gsm.sim.operator.iso-country'],
    /* ICCID = número de serie de la tarjeta SIM (no es el IMEI). Varios
       fabricantes no lo publican; si falta, la ficha lo indica. */
    iccid:          ['ril.iccid.sim1', 'gsm.sim.iccid', 'persist.radio.iccid']
};

/* =========================================================
   FICHA TÉCNICA (lo que el teléfono puede reportar)
   ---------------------------------------------------------
   Además de marca/modelo/SO, un Android publica muchísimo más: capacidad,
   procesador, compilación, cuentas ligadas, aplicaciones, etc. Todo eso se
   guarda en la bitácora (CelularesEquiposAdb) para que la ficha del equipo
   esté completa y no se dependa de lo que alguien recuerde capturar.

   Estas propiedades se leen de la MISMA llamada a `getprop`, así que
   ampliar la lista no cuesta ni un proceso extra.
   Ninguna de ellas contiene el IMEI.
   ========================================================= */
const CAMPOS_TECNICOS = {
    versionSdk:         ['ro.build.version.sdk'],
    buildId:            ['ro.build.id'],
    buildDisplay:       ['ro.build.display.id'],
    buildFingerprint:   ['ro.build.fingerprint'],
    buildFecha:         ['ro.build.date'],
    buildTipo:          ['ro.build.type'],
    buildTags:          ['ro.build.tags'],
    parcheSeguridad:    ['ro.build.version.security_patch'],
    arquitectura:       ['ro.product.cpu.abi', 'ro.product.cpu.abilist'],
    plataforma:         ['ro.board.platform', 'ro.boot.hardware', 'ro.hardware'],
    hardware:           ['ro.hardware'],
    producto:           ['ro.product.device', 'ro.boot.product.hardware.sku'],
    cifrado:            ['ro.crypto.state'],
    /* Señales de que el equipo está "liberado" (root). No se ejecuta
       ningún binario: sólo se interpretan propiedades. `buildTipo` ya está
       arriba (ro.build.type), aquí sólo se agregan las otras dos. */
    debuggable:         ['ro.debuggable'],
    secure:             ['ro.secure']
};

/* Comandos de shell que aportan lo que `getprop` no publica. Cada uno es
   OPCIONAL: si el teléfono lo bloquea o tarda, ese dato queda vacío y el
   resto del alta sigue igual. */
const COMANDOS_ESPECIFICACION = {
    memoria:        'cat /proc/meminfo',
    almacenamiento: 'df /data',
    cpu:            'cat /proc/cpuinfo',
    pantallaTam:    'wm size',
    pantallaDen:    'wm density',
    bateria:        'dumpsys battery',
    appsUsuario:    'pm list packages -3',
    appsTotal:      'pm list packages',
    cuentas:        'dumpsys account',
    /* Segundo volcado para las cuentas: `dumpsys account` entrega el nombre
       REDACTADO por Android ("peruslayer***@gmail.com"), pero los canales de
       notificación de Gmail publican la dirección completa. Sólo se usa para
       completar los correos enmascarados; si el equipo no permite el comando
       (o no tiene canales de Gmail), el correo se queda como lo dio Android. */
    correos:        "dumpsys notification --noredact | grep -oE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}' | sort -u",
    androidId:      'settings get secure android_id'
};

/* Tope por comando de la ficha técnica. Son varios comandos en paralelo:
   con 15 s cada uno la lectura completa nunca cuelga la interfaz. */
const MS_ESPERA_ESPECIFICACIONES = 15000;

/* Salud y estado de batería según el código numérico de Android. */
const SALUD_BATERIA = {
    1: 'Desconocida', 2: 'Buena', 3: 'Sobrecalentada', 4: 'Muerta',
    5: 'Sobrevoltaje', 6: 'Falla', 7: 'Fría'
};
const ESTADO_BATERIA = {
    1: 'Desconocido', 2: 'Cargando', 3: 'Descargando', 4: 'Sin carga', 5: 'Llena'
};

/* =========================================================
   CAPACIDADES COMERCIALES (RAM y almacenamiento)
   ---------------------------------------------------------
   Ningún teléfono reporta la capacidad que declara el fabricante: un
   equipo de 12 GB publica 11,190 MB en /proc/meminfo y uno de 512 GB
   reporta 475,594 MB en `df /data` (el sistema se reserva el resto).
   Guardar el número crudo llenaba los reportes —y cualquier catálogo que
   se arme con ellos— de valores irrepetibles ("10.9 GB", "464.4 GB").
   Por eso el TOTAL se ajusta siempre hacia arriba a la capacidad
   comercial más cercana; lo disponible y lo libre se dejan exactos,
   porque esos sí cambian de un día a otro. */
const CAPACIDADES_RAM_GB = [0.5, 1, 2, 3, 4, 6, 8, 12, 16, 18, 24, 32, 48, 64, 96, 128];
const CAPACIDADES_ALMACENAMIENTO_GB = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192];

/* Holgura del 3 %: el redondeo de `df` puede dejar la lectura un pelo por
   arriba del escalón (12.1 GB en un equipo de 12 GB). */
const HOLGURA_CAPACIDAD = 1.03;

/* =========================================================
   PROCESADOR
   ---------------------------------------------------------
   /proc/cpuinfo NO sirve para el modelo en casi ningún equipo moderno (en
   un POCO sólo imprime "processor : 0" por núcleo, y por eso el campo
   salía "0"). El SoC real lo publican las propiedades `ro.soc.*`; el
   cpuinfo queda como respaldo para equipos viejos. */
const CAMPOS_SOC = {
    fabricante: ['ro.soc.manufacturer', 'ro.soc.vendor', 'ro.chipname'],
    modelo:     ['ro.soc.model', 'ro.chipname', 'ro.board.platform'],
    plataforma: ['ro.board.platform', 'ro.product.board', 'ro.boot.hardware']
};

/* Nombre comercial del fabricante del SoC. Los equipos publican códigos
   ("QTI", "MTK", "qcom"); aquí sólo se traducen esos códigos, no marcas de
   teléfono. */
const FABRICANTES_SOC = {
    qti: 'Qualcomm', qualcomm: 'Qualcomm', qcom: 'Qualcomm',
    mediatek: 'MediaTek', mtk: 'MediaTek',
    hisilicon: 'HiSilicon', huawei: 'HiSilicon',
    samsung: 'Samsung', exynos: 'Samsung',
    google: 'Google', unisoc: 'Unisoc', spreadtrum: 'Unisoc',
    intel: 'Intel', nvidia: 'NVIDIA', amlogic: 'Amlogic',
    rockchip: 'Rockchip', broadcom: 'Broadcom', marvell: 'Marvell'
};

/* Familia comercial del SoC. Sólo se declara cuando es inequívoca: todo
   chip Qualcomm para teléfono es Snapdragon. MediaTek no se traduce porque
   puede ser Dimensity o Helio y no hay dato en el equipo que lo distinga. */
const FAMILIA_SOC = {
    Qualcomm: 'Snapdragon',
    HiSilicon: 'Kirin',
    Samsung: 'Exynos',
    Google: 'Tensor'
};

/* Nombres comerciales de plataformas Qualcomm verificadas. Es una ayuda
   para leer la ficha, NO un catálogo obligatorio: si la plataforma no está
   aquí se muestra el código real del SoC (p. ej. "SM7325"), que es lo que
   el equipo publica. */
const SOC_COMERCIAL = {
    kalama: 'Snapdragon 8 Gen 2',
    pineapple: 'Snapdragon 8 Gen 3',
    taro: 'Snapdragon 8 Gen 1',
    lahaina: 'Snapdragon 888',
    kona: 'Snapdragon 865',
    holi: 'Snapdragon 680',
    bengal: 'Snapdragon 662'
};

/* MCC/MNC de los operadores de México que usa la empresa. Es sólo un
   respaldo: primero se compara el nombre del operador contra el catálogo
   CelularesCompanias, y esto se usa cuando el teléfono sólo publica el
   código numérico. */
const OPERADORES_MX = {
    '334020': 'TELCEL',
    '334030': 'MOVISTAR',
    '334040': 'UNEFON',
    '334050': 'AT&T',
    '334070': 'AT&T',
    '334090': 'AT&T',
    /* MVNO sobre la red de Altán Redes; el POCO C85 de la empresa reporta
       este MCC/MNC (334140) con el nombre "NEXTOR," en `operator.alpha`. */
    '334140': 'NEXTOR'
};

/* `gsm.operator.iso-country` llega en minúsculas y a veces con varios
   valores separados por coma ("mx,us" cuando hay roaming). Se guarda el
   código ISO en mayúsculas y, si se reconoce, el nombre del país: en la
   ficha "mx" a secas no dice nada. */
const PAISES_SIM = {
    mx: 'México', us: 'Estados Unidos', ca: 'Canadá', gt: 'Guatemala',
    bz: 'Belice', sv: 'El Salvador', hn: 'Honduras', ni: 'Nicaragua',
    cr: 'Costa Rica', pa: 'Panamá', do: 'República Dominicana',
    co: 'Colombia', pe: 'Perú', cl: 'Chile', ar: 'Argentina',
    br: 'Brasil', ec: 'Ecuador', ve: 'Venezuela', es: 'España'
};

/* `gsm.sim.state` / `ril.sim.state` publican un código en inglés
   ("LOADED", "ABSENT", "PIN_REQUIRED"). Se traduce aquí para que la ficha
   muestre texto legible y para que el dato guardado en la base sirva de
   algo sin tener que interpretarlo después. */
const ESTADOS_SIM = {
    LOADED: 'Cargada (lista)',
    READY: 'Lista',
    ABSENT: 'Sin SIM',
    NOT_READY: 'No lista',
    UNKNOWN: 'Desconocido',
    PIN_REQUIRED: 'Requiere PIN',
    PUK_REQUIRED: 'Requiere PUK',
    NETWORK_LOCKED: 'Bloqueada por red',
    PERSO_LOCKED: 'Bloqueada por personalización',
    CARD_RESTRICTED: 'Restringida por el operador',
    ILLEGAL: 'No válida',
    NOT_AVAILABLE: 'No disponible'
};

/* Tiempo máximo de cada llamada a ADB: si un teléfono está en un estado
   raro, la interfaz no se queda esperando para siempre. */
const MS_ESPERA = 20000;

/* =========================================================
   LOCALIZACIÓN DEL EJECUTABLE `adb`
   ========================================================= */
/** ¿Existe el archivo? Nunca lanza (rutas con caracteres raros, unidades
 *  desconectadas, etc.). */
function existeArchivo(ruta) {
    try {
        return Boolean(ruta) && fs.existsSync(ruta);
    } catch (_) {
        return false;
    }
}

/* =========================================================
   CARPETA `Extras` (binarios que viajan DENTRO del instalador)
   ---------------------------------------------------------
   `adb.exe`, `fastboot.exe` y las DLL de Windows se empaquetan junto a la
   aplicación (`build.extraResources` en package.json) para que el módulo
   funcione sin Android Platform Tools instalado en el equipo.

   Carpetas que se revisan, en orden:
     · <recursos>/Extras           → instalador y portable (producción)
     · <raíz del proyecto>/Extras  → `npm start` / `electron .` (desarrollo)
     · <carpeta del .exe>/Extras   → portable desempaquetado a mano
     · <cwd>/Extras

   Dentro de cada una se prueba la carpeta tal cual y su subcarpeta
   `platform-tools`, porque Android Platform Tools se distribuye en ZIP con
   esa carpeta dentro: da igual que los binarios se dejen sueltos en
   `Extras\` o en `Extras\platform-tools\`.
   ========================================================= */
function carpetasExtras() {
    const carpetas = [];
    const agregar = (carpeta) => {
        if (!carpeta) return;
        let normal;
        try {
            normal = path.normalize(carpeta);
        } catch (_) {
            return;
        }
        /* Windows no distingue mayúsculas: se evita repetir la misma carpeta. */
        if (!carpetas.some(c => c.toLowerCase() === normal.toLowerCase())) carpetas.push(normal);
    };
    /* Primero la subcarpeta `platform-tools` (estructura del ZIP oficial) y
       después la carpeta suelta, para respetar el orden natural de búsqueda. */
    const agregarExtras = (base) => {
        agregar(path.join(base, 'platform-tools'));
        agregar(base);
    };

    /* En producción `resourcesPath` apunta a la carpeta `resources`, donde
       electron-builder copia `Extras` (queda FUERA del asar). */
    if (typeof process.resourcesPath === 'string') agregarExtras(path.join(process.resourcesPath, 'Extras'));

    /* Este archivo vive en src/ActivoFijo/consultas → tres niveles arriba
       está la raíz del proyecto (modo desarrollo). */
    agregarExtras(path.join(__dirname, '..', '..', '..', 'Extras'));

    try {
        if (process.execPath) agregarExtras(path.join(path.dirname(process.execPath), 'Extras'));
    } catch (_) { /* nada */ }

    try {
        agregarExtras(path.join(process.cwd(), 'Extras'));
    } catch (_) { /* nada */ }

    return carpetas;
}

/* DLL que Windows exige junto a `adb.exe` / `fastboot.exe`. Si no están, el
   proceso ni siquiera arranca y el error de Node ("spawn UNKNOWN") no
   explica nada; por eso se revisan aparte. */
const DLL_ADB = ['AdbWinApi.dll', 'AdbWinUsbApi.dll'];

/** Devuelve las DLL que faltan junto al ejecutable indicado (sólo Windows y
 *  sólo si la ruta es absoluta). Nunca lanza. */
function faltanDllsAdb(rutaExe) {
    if (process.platform !== 'win32') return [];
    if (!rutaExe || !path.isAbsolute(rutaExe) || !existeArchivo(rutaExe)) return [];
    const carpeta = path.dirname(rutaExe);
    return DLL_ADB.filter(dll => !existeArchivo(path.join(carpeta, dll)));
}

/**
 * Rutas donde se busca `adb`, en orden de preferencia.
 * variable ADB_PATH → carpeta Extras empaquetada → ANDROID_HOME/
 * ANDROID_SDK_ROOT → rutas típicas de instalación en Windows. Si ninguna
 * existe se recurre al PATH.
 */
function candidatosAdb() {
    const esWin = process.platform === 'win32';
    const nombres = esWin ? ['adb.exe', 'adb'] : ['adb'];
    const candidatos = [];

    if (process.env.ADB_PATH) candidatos.push(process.env.ADB_PATH);

    for (const carpeta of carpetasExtras()) {
        for (const nombre of nombres) candidatos.push(path.join(carpeta, nombre));
    }

    for (const base of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT]) {
        if (!base) continue;
        for (const nombre of nombres) candidatos.push(path.join(base, 'platform-tools', nombre));
    }

    if (esWin) {
        const local = process.env.LOCALAPPDATA;
        if (local) {
            for (const nombre of nombres) {
                candidatos.push(path.join(local, 'Android', 'Sdk', 'platform-tools', nombre));
            }
        }
        for (const nombre of nombres) {
            candidatos.push(`C:\\platform-tools\\${nombre}`);
            candidatos.push(`C:\\Android\\platform-tools\\${nombre}`);
            candidatos.push(`C:\\adb\\${nombre}`);
        }
    }

    return candidatos;
}

/** Devuelve la ruta a `adb` (o `adb.exe` en Windows). */
function resolverRutaAdb() {
    for (const ruta of candidatosAdb()) {
        if (existeArchivo(ruta)) return ruta;
    }

    /* Se deja que adbkit lo busque en el PATH. */
    return process.platform === 'win32' ? 'adb.exe' : 'adb';
}

/** Busca un binario dentro de las carpetas del PATH (Windows lo expone
 *  tanto como PATH como Path). Devuelve la ruta encontrada o null. */
function buscarEnPath(nombre) {
    const crudo = process.env.PATH || process.env.Path || '';
    for (const carpeta of crudo.split(path.delimiter).filter(Boolean)) {
        const ruta = path.join(carpeta.replace(/^"|"$/g, '').trim(), nombre);
        if (existeArchivo(ruta)) return ruta;
    }
    return null;
}

/* =========================================================
   MODO FASTBOOT (segundo modo de lectura)
   ---------------------------------------------------------
   Cuando el teléfono está en el bootloader (`adb reboot bootloader`) o en
   fastbootd, `adb devices` deja de verlo y hay que hablar con `fastboot`.
   Fastboot NO expone las propiedades de Android (ro.product.*): entrega
   variables del bootloader. Se leen las que sí sirven para prellenar el
   formulario y el resto se captura a mano en la interfaz.

   Se usa child_process (no hay librería de fastboot instalada) con
   `fastboot devices -l` y `fastboot -s <serie> getvar all`.
   ========================================================= */
const { execFile } = require('child_process');

/* Tope de tiempo propio: fastboot suele ser más lento que adb. */
const MS_ESPERA_FASTBOOT = 25000;

/* Variables de fastboot candidatas por campo. Las claves se comparan en
   minúsculas porque el parser normaliza así lo que devuelve el bootloader. */
const CAMPOS_FASTBOOT = {
    marca:             ['ro.product.manufacturer', 'ro.product.brand', 'manufacturer', 'brand', 'vendor'],
    modelo:            ['ro.product.model', 'model', 'product', 'androidboot.product.device', 'device'],
    versionAndroid:    ['ro.build.version.release', 'version-release', 'version-os', 'androidboot.version.release'],
    nombreDispositivo: ['ro.product.name', 'ro.product.device', 'product', 'device', 'androidboot.product.name'],
    numeroSerie:       ['serialno', 'ro.serialno', 'serial']
};

/**
 * Rutas donde se busca `fastboot`, en orden de preferencia. Vive en la
 * misma carpeta que `adb` (platform-tools), así que se reutiliza la ruta de
 * adb cuando se conoce.
 */
function candidatosFastboot() {
    const esWin = process.platform === 'win32';
    const nombre = esWin ? 'fastboot.exe' : 'fastboot';
    const candidatos = [];

    /* Primero la carpeta del adb ya resuelto: en Platform Tools los dos
       binarios siempre viven juntos. */
    const rutaAdb = resolverRutaAdb();
    if (rutaAdb && !/^adb(\.exe)?$/i.test(rutaAdb)) {
        candidatos.push(path.join(path.dirname(rutaAdb), nombre));
    }

    if (process.env.FASTBOOT_PATH) candidatos.push(process.env.FASTBOOT_PATH);

    /* La carpeta empaquetada trae adb y fastboot juntos. */
    for (const carpeta of carpetasExtras()) candidatos.push(path.join(carpeta, nombre));

    for (const base of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT]) {
        if (!base) continue;
        candidatos.push(path.join(base, 'platform-tools', nombre));
    }

    if (esWin) {
        const local = process.env.LOCALAPPDATA;
        if (local) candidatos.push(path.join(local, 'Android', 'Sdk', 'platform-tools', nombre));
        candidatos.push(`C:\\platform-tools\\${nombre}`);
        candidatos.push(`C:\\Android\\platform-tools\\${nombre}`);
    }

    return candidatos;
}

function resolverRutaFastboot() {
    for (const ruta of candidatosFastboot()) {
        if (existeArchivo(ruta)) return ruta;
    }

    /* Se deja que el PATH lo resuelva. */
    return process.platform === 'win32' ? 'fastboot.exe' : 'fastboot';
}

/**
 * Ejecuta un binario y devuelve TODO lo que escribió (stdout + stderr).
 * fastboot reporta casi todo por stderr, así que no se puede mirar sólo
 * stdout.
 */
function ejecutar(exe, args, ms) {
    return new Promise((resolve, reject) => {
        execFile(exe, args, { timeout: ms, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
            (err, stdout, stderr) => {
                const salida = `${stdout || ''}\n${stderr || ''}`;

                if (!err) return resolve(salida);

                if (err.code === 'ENOENT') {
                    const e = new Error('Fastboot no está instalado o no se encuentra en el PATH.');
                    e.codigo = 'FASTBOOT_NO_INSTALADO';
                    return reject(e);
                }
                if (err.killed || err.signal) {
                    const e = new Error('Fastboot no respondió a tiempo.');
                    e.codigo = 'ADB_TIMEOUT';
                    return reject(e);
                }
                /* Algunos teléfonos devuelven código de error pero con datos
                   útiles (p. ej. "FAILED (remote: ...)" tras volcar las
                   variables). Si hay variables, se aprovechan. */
                if (/^\s*\(bootloader\)/im.test(salida)) return resolve(salida);

                const e = new Error((salida.trim() || err.message || 'Fastboot devolvió un error.').slice(0, 500));
                e.codigo = 'FASTBOOT_ERROR';
                e.salida = salida;
                return reject(e);
            });
    });
}

/** Convierte la salida de `fastboot devices -l` en objetos planos. */
function parsearDevicesFastboot(salida) {
    const dispositivos = [];
    for (const linea of String(salida || '').split(/\r?\n/)) {
        const limpia = linea.trim();
        if (!limpia || /^< waiting/i.test(limpia) || /^fastboot:/i.test(limpia)) continue;

        const partes = limpia.split(/\s+/);
        const serie = partes[0];
        if (!serie) continue;

        const campos = {};
        for (const token of partes.slice(1)) {
            const i = token.indexOf(':');
            if (i > 0) campos[token.slice(0, i).toLowerCase()] = token.slice(i + 1);
        }

        dispositivos.push({
            serie,
            modo: 'fastboot',
            estado: 'fastboot',
            producto: campos.product || null,
            modelo: campos.model || null,
            etiqueta: campos.model || campos.product || serie
        });
    }
    return dispositivos;
}

/** Convierte la salida de `getvar all` en un mapa { variable: valor }. */
function parsearVariablesFastboot(salida) {
    const variables = {};
    for (const linea of String(salida || '').split(/\r?\n/)) {
        const limpia = linea.replace(/^\s*\(bootloader\)\s*/i, '').trim();
        if (!limpia) continue;
        if (/^(finished|failed|okay)\b/i.test(limpia)) continue;

        const i = limpia.indexOf(':');
        if (i <= 0) continue;

        const clave = limpia.slice(0, i).trim().toLowerCase();
        const valor = limpia.slice(i + 1).trim();
        if (clave && valor !== '') variables[clave] = valor;
    }
    return variables;
}

/**
 * Lista los teléfonos que el bootloader ve (`fastboot devices -l`).
 * Lanza si fastboot no está instalado: el llamador decide si eso es un
 * error visible o sólo un modo no disponible.
 */
async function listarFastboot() {
    const salida = await ejecutar(resolverRutaFastboot(), ['devices', '-l'], MS_ESPERA_FASTBOOT);
    return parsearDevicesFastboot(salida);
}

/**
 * Lee las variables del bootloader de un teléfono en modo fastboot.
 * Devuelve la misma forma que la lectura por ADB, más `detalles`.
 */
async function leerFastboot(serie) {
    const salida = await ejecutar(resolverRutaFastboot(), ['-s', serie, 'getvar', 'all'], MS_ESPERA_FASTBOOT);
    const variables = parsearVariablesFastboot(salida);

    if (Object.keys(variables).length === 0) {
        const err = new Error('El teléfono no devolvió variables de fastboot.');
        err.codigo = 'DISPOSITIVO_NO_ENCONTRADO';
        throw err;
    }

    const propiedades = {
        marca:             primerValor(variables, CAMPOS_FASTBOOT.marca),
        modelo:            primerValor(variables, CAMPOS_FASTBOOT.modelo),
        versionAndroid:    primerValor(variables, CAMPOS_FASTBOOT.versionAndroid),
        nombreDispositivo: primerValor(variables, CAMPOS_FASTBOOT.nombreDispositivo),
        numeroSerie:       primerValor(variables, CAMPOS_FASTBOOT.numeroSerie) || serie
    };

    return {
        propiedades,
        detalles: {
            versionBootloader: variables['version-bootloader'] || null,
            ranura:            variables['current-slot'] || null,
            desbloqueado:      variables['unlocked'] || null,
            secure:            variables['secure'] || null
        }
    };
}

/* =========================================================
   CLIENTE ADB
   ========================================================= */
function requerirAdbkit() {
    if (adbkit && typeof adbkit.Adb?.createClient === 'function') return adbkit;
    const err = new Error(
        'La librería @devicefarmer/adbkit no está instalada. ' +
        'Ejecuta "npm install @devicefarmer/adbkit" en la carpeta del proyecto.'
    );
    err.codigo = 'ADBKIT_FALTANTE';
    if (errorAdbkit) err.cause = errorAdbkit;
    throw err;
}

function crearCliente() {
    const lib = requerirAdbkit();
    const bin = resolverRutaAdb();
    return lib.Adb.createClient({ bin });
}

/**
 * Envuelve una promesa con un tope de tiempo para no colgar el IPC.
 */
function conTiempo(promesa, ms, codigoError) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            const err = new Error('ADB no respondió a tiempo. Desconecta y vuelve a conectar el cable USB.');
            err.codigo = codigoError;
            reject(err);
        }, ms);
        Promise.resolve(promesa).then(
            valor => { clearTimeout(timer); resolve(valor); },
            err => { clearTimeout(timer); reject(err); }
        );
    });
}

/* =========================================================
   CLASIFICACIÓN DE ERRORES
   =========================================================
   Traduce lo que ocurre en la práctica a un código + instrucciones
   para que la interfaz muestre algo accionable en lugar de "spawn ENOENT".
   ========================================================= */
const AYUDA_ADB_NO_INSTALADO =
    'No es un problema de "driver": no se encontró el programa adb.exe. La aplicación lo ' +
    'trae empaquetado en la carpeta "Extras" que está junto al ejecutable ' +
    '(por ejemplo: resources\\Extras\\platform-tools\\adb.exe); si esa carpeta no viaja con tu ' +
    'instalación, descarga Android Platform Tools ' +
    '(https://developer.android.com/tools/releases/platform-tools) y copia adb.exe, fastboot.exe, ' +
    'AdbWinApi.dll y AdbWinUsbApi.dll dentro de "Extras" (sueltos o en la subcarpeta ' +
    '"platform-tools"), o descomprímelo en C:\\platform-tools. ' +
    'No hace falta reiniciar ni editar el PATH. Si lo guardas en otra carpeta, define la ' +
    'variable de entorno ADB_PATH con la ruta completa a adb.exe y reabre la aplicación.';

/* =========================================================
   DIAGNÓSTICO DE RUTAS
   ---------------------------------------------------------
   Cuando el binario no aparece, "spawn adb.exe ENOENT" no dice nada útil.
   Estas funciones devuelven exactamente qué rutas se comprobaron, para que
   la interfaz (y el log) indiquen dónde se dejó de buscar.
   ========================================================= */
/* Una sola entrada por carpeta: en Windows se prueban `adb.exe` y `adb`, y
   repetir la misma carpeta dos veces sólo alarga el mensaje. */
function rutasUnicas(candidatos, nombre) {
    const porCarpeta = new Map();
    for (const ruta of candidatos) {
        const carpeta = path.dirname(ruta).toLowerCase();
        const previa = porCarpeta.get(carpeta);
        if (!previa || path.basename(ruta).toLowerCase() === nombre.toLowerCase()) {
            porCarpeta.set(carpeta, ruta);
        }
    }
    return [...porCarpeta.values()];
}

function diagnosticoBinario(nombre, candidatos) {
    const rutas = rutasUnicas(candidatos, nombre).map(ruta => ({ ruta, existe: existeArchivo(ruta) }));
    const enPath = buscarEnPath(nombre);
    const encontrada = (rutas.find(r => r.existe) || {}).ruta || enPath || null;
    return { ruta: encontrada, encontrada: Boolean(encontrada), enPath: Boolean(enPath), rutas };
}

function diagnosticoAdb() {
    const nombre = process.platform === 'win32' ? 'adb.exe' : 'adb';
    const diag = diagnosticoBinario(nombre, candidatosAdb());
    return {
        ...diag,
        dllsFaltantes: faltanDllsAdb(diag.ruta),
        adbPath: process.env.ADB_PATH || '',
        androidHome: process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || ''
    };
}

function diagnosticoFastboot() {
    const nombre = process.platform === 'win32' ? 'fastboot.exe' : 'fastboot';
    const diag = diagnosticoBinario(nombre, candidatosFastboot());
    return {
        ...diag,
        dllsFaltantes: faltanDllsAdb(diag.ruta),
        fastbootPath: process.env.FASTBOOT_PATH || ''
    };
}

const AYUDA_NO_AUTORIZADO =
    'Desbloquea el teléfono, acepta el aviso "¿Permitir depuración USB?" ' +
    '(marca "Siempre permitir desde este equipo") y vuelve a intentar.';

const AYUDA_FASTBOOT =
    'Para leer un teléfono en modo fastboot (bootloader) el equipo debe tener fastboot.exe ' +
    '(viene en Android Platform Tools junto a adb.exe). Para volver al modo normal usa ' +
    '"fastboot reboot" o desconecta el cable y enciende el teléfono normalmente.';

const AYUDA_SIN_DISPOSITIVOS =
    'Verifica el cable USB (preferentemente USB 2.0 y cable de datos), ' +
    'que el teléfono esté desbloqueado y que la depuración USB esté activada ' +
    'en Opciones de desarrollador. En el teléfono elige "Uso USB → Transferir archivos".';

function clasificarError(err) {
    const mensaje = String(err?.message || '');
    const codigo = err?.codigo || err?.code || '';

    if (['ADB_NO_INSTALADO', 'DISPOSITIVO_NO_AUTORIZADO', 'DISPOSITIVO_OFFLINE',
        'ADBKIT_FALTANTE', 'DISPOSITIVO_NO_ENCONTRADO', 'ADB_TIMEOUT',
        'FASTBOOT_NO_INSTALADO', 'FASTBOOT_ERROR'].includes(codigo)) {
        return {
            codigo,
            mensaje,
            ayuda: err.ayuda || ayudaPorCodigo(codigo)
        };
    }

    if (codigo === 'ENOENT' || /spawn.*adb\b.*ENOENT|adb\.exe.*no such file|cannot find the file|no se encuentra/i.test(mensaje)) {
        return { codigo: 'ADB_NO_INSTALADO', mensaje: 'Android Debug Bridge (ADB) no está instalado o no se encuentra en el PATH.', ayuda: AYUDA_ADB_NO_INSTALADO };
    }
    if (/unauthorized/i.test(mensaje)) {
        return { codigo: 'DISPOSITIVO_NO_AUTORIZADO', mensaje: 'El teléfono no ha autorizado a este equipo.', ayuda: AYUDA_NO_AUTORIZADO };
    }
    if (/offline/i.test(mensaje)) {
        return { codigo: 'DISPOSITIVO_OFFLINE', mensaje: 'El teléfono está conectado pero apareció como "offline".', ayuda: 'Desconecta el cable, desactiva y vuelve a activar la depuración USB y reintenta.' };
    }
    if (/no devices\/emulators found|device '.*' not found|device not found|no devices online/i.test(mensaje)) {
        return { codigo: 'DISPOSITIVO_NO_ENCONTRADO', mensaje: 'El teléfono ya no está conectado o ADB lo perdió.', ayuda: AYUDA_SIN_DISPOSITIVOS };
    }
    if (/timeout|ETIMEDOUT/i.test(mensaje)) {
        return { codigo: 'ADB_TIMEOUT', mensaje: 'ADB agotó el tiempo de espera.', ayuda: 'Desconecta y vuelve a conectar el cable USB; si el teléfono muestra un aviso de autorización, acéptalo.' };
    }
    return { codigo: 'ADB_ERROR', mensaje: mensaje || 'Error desconocido al hablar con ADB.', ayuda: 'Revisa que el teléfono esté desbloqueado y que la depuración USB siga activada.' };
}

function ayudaPorCodigo(codigo) {
    switch (codigo) {
        case 'ADB_NO_INSTALADO':        return AYUDA_ADB_NO_INSTALADO;
        case 'DISPOSITIVO_NO_AUTORIZADO': return AYUDA_NO_AUTORIZADO;
        case 'DISPOSITIVO_OFFLINE':     return 'Desconecta el cable, desactiva y vuelve a activar la depuración USB y reintenta.';
        case 'DISPOSITIVO_NO_ENCONTRADO': return AYUDA_SIN_DISPOSITIVOS;
        case 'DISPOSITIVO_NO_ENCONTRADO_ADB': return AYUDA_SIN_DISPOSITIVOS;
        case 'ADBKIT_FALTANTE':         return 'Ejecuta "npm install @devicefarmer/adbkit" en la carpeta del proyecto.';
        case 'ADB_TIMEOUT':             return 'Desconecta y vuelve a conectar el cable USB y reintenta.';
        case 'FASTBOOT_NO_INSTALADO':   return AYUDA_FASTBOOT;
        case 'FASTBOOT_ERROR':          return AYUDA_FASTBOOT;
        default:                        return '';
    }
}

/* Respuesta uniforme de error para el renderer. */
function respuestaError(err, contexto) {
    const info = clasificarError(err);

    /* "No está instalado" se acompaña con las rutas comprobadas: el mensaje
       por sí solo no dice dónde buscó la aplicación. */
    let diagnostico = null;
    if (info.codigo === 'ADB_NO_INSTALADO') diagnostico = diagnosticoAdb();
    if (info.codigo === 'FASTBOOT_NO_INSTALADO') diagnostico = diagnosticoFastboot();
    const rutasBuscadas = diagnostico && !diagnostico.encontrada
        ? diagnostico.rutas.map(r => r.ruta)
        : [];

    log.error(LOG, `${contexto}: ${info.mensaje}`, err);
    if (rutasBuscadas.length) {
        log.warn(LOG, `${contexto}: no se encontró el ejecutable`, {
            rutasComprobadas: rutasBuscadas,
            enPath: diagnostico.enPath
        });
    }

    /* Si adb.exe está pero le faltan las DLL que Windows exige al lado, el
       proceso no arranca y el error crudo no lo explica: se avisa aquí. */
    const dllsFaltantes = [...new Set([
        ...faltanDllsAdb(resolverRutaAdb()),
        ...faltanDllsAdb(resolverRutaFastboot())
    ])];
    if (dllsFaltantes.length) {
        log.warn(LOG, `${contexto}: faltan archivos junto a adb.exe`, { dllsFaltantes });
    }

    const ayuda = dllsFaltantes.length
        ? `${info.ayuda ? `${info.ayuda} ` : ''}Además faltan estos archivos junto a adb.exe: ` +
          `${dllsFaltantes.join(', ')}. Cópialos en la misma carpeta del ejecutable ` +
          `(los cuatro vienen en Android Platform Tools).`
        : (info.ayuda || '');

    return {
        ok: false,
        codigo: info.codigo,
        mensaje: info.mensaje,
        ayuda,
        ...(rutasBuscadas.length ? { rutasBuscadas } : {}),
        ...(dllsFaltantes.length ? { dllsFaltantes } : {})
    };
}

/* =========================================================
   LISTAR DISPOSITIVOS
   =========================================================
   Devuelve TODOS los dispositivos que ADB ve, incluidos los que están
   sin autorizar u offline, porque eso permite explicar en la interfaz
   exactamente por qué no se puede leer todavía.
   ========================================================= */
/** Consulta sólo ADB. Devuelve siempre un objeto; nunca lanza. */
async function leerListaAdb() {
    try {
        const cliente = crearCliente();

        /* client.version() fuerza a levantar el servidor adb y es la forma
           más fiable de detectar "ADB no está instalado". */
        const version = await conTiempo(cliente.version(), MS_ESPERA, 'ADB_TIMEOUT');

        const lista = await conTiempo(cliente.listDevices(), MS_ESPERA, 'ADB_TIMEOUT');

        const dispositivos = (lista || []).map(d => ({
            serie: String(d.id || ''),
            modo: 'adb',
            estado: d.type || 'unknown',
            /* Se muestra en el combo: modelo cuando se conoce, serie si no. */
            etiqueta: String(d.id || '')
        }));

        return { dispositivos, version, error: null };
    } catch (err) {
        return { dispositivos: [], version: null, error: err };
    }
}

/** Consulta sólo fastboot. Si fastboot no existe, devuelve lista vacía. */
async function leerListaFastboot() {
    try {
        return { dispositivos: await listarFastboot(), error: null };
    } catch (err) {
        return { dispositivos: [], error: err };
    }
}

async function listarDispositivos() {
    const rutaAdb = resolverRutaAdb();
    const rutaFastboot = resolverRutaFastboot();

    /* Las dos fuentes se consultan a la vez: un teléfono en el bootloader o
       en fastbootd NO aparece en `adb devices` y uno normal no aparece en
       `fastboot devices`. */
    const [adb, fastboot] = await Promise.all([leerListaAdb(), leerListaFastboot()]);

    /* Si el mismo teléfono aparece en las dos listas (justo después de
       `adb reboot bootloader`) gana ADB, que permite leer todo. */
    const vistos = new Set(adb.dispositivos.map(d => d.serie));
    const dispositivos = [
        ...adb.dispositivos,
        ...fastboot.dispositivos.filter(d => !vistos.has(d.serie))
    ];

    if (dispositivos.length === 0) {
        /* Sin dispositivos: si ADB ni siquiera pudo ejecutarse (no instalado
           o falta la librería), se devuelve ESE error porque es lo primero
           que debe corregirse. */
        const codigoAdb = adb.error ? clasificarError(adb.error).codigo : '';
        if (codigoAdb === 'ADB_NO_INSTALADO' || codigoAdb === 'ADBKIT_FALTANTE') {
            return respuestaError(adb.error, 'Listar dispositivos ADB');
        }

        log.warn(LOG, 'Ni ADB ni fastboot reportaron dispositivos conectados.', {
            rutaAdb, rutaFastboot, errorAdb: adb.error?.message, errorFastboot: fastboot.error?.message
        });

        const avisos = [];
        if (adb.error) avisos.push(clasificarError(adb.error).mensaje);
        if (fastboot.error) avisos.push(`Modo fastboot: ${clasificarError(fastboot.error).mensaje}`);

        return {
            ok: true,
            rutaAdb,
            rutaFastboot,
            versionAdb: adb.version,
            dispositivos: [],
            avisos,
            aviso: adb.error
                ? 'No se pudo listar los teléfonos conectados.'
                : 'ADB está instalado, pero no detecta ningún teléfono conectado.',
            ayuda: AYUDA_SIN_DISPOSITIVOS,
            ayudaFastboot: AYUDA_FASTBOOT
        };
    }

    log.info(LOG, `Dispositivos detectados: ${dispositivos.length}`, {
        estados: dispositivos.map(d => `${d.serie}:${d.modo}/${d.estado}`)
    });

    /* El aviso de fastboot sólo interesa cuando es la única vía o cuando
       ADB falló: si todo funciona por ADB no se ensucia la interfaz. */
    const avisos = [];
    if (adb.error) avisos.push(`ADB: ${clasificarError(adb.error).mensaje}`);
    if (fastboot.error && adb.error) avisos.push(`Fastboot: ${clasificarError(fastboot.error).mensaje}`);

    return {
        ok: true,
        rutaAdb,
        rutaFastboot,
        versionAdb: adb.version,
        dispositivos,
        avisos
    };
}

/* =========================================================
   LEER PROPIEDADES DEL DISPOSITIVO
   =========================================================
   Devuelve sólo los datos que el módulo necesita. El IMEI queda
   explícitamente fuera.
   ========================================================= */
async function leerPropiedades(serie, modo) {
    const serial = String(serie || '').trim();
    if (!serial) {
        return { ok: false, codigo: 'SERIE_REQUERIDA', mensaje: 'Falta el número de serie del dispositivo a leer.', ayuda: 'Selecciona un teléfono de la lista.' };
    }

    /* Lectura por ADB: es la que trae todas las propiedades de Android. */
    const leerPorAdb = async () => {
        const cliente = crearCliente();
        const dispositivo = cliente.getDevice(serial);

        /* `getProperties()` equivale a `adb shell getprop` y entrega un
           objeto { propiedad: valor }. */
        const props = await conTiempo(dispositivo.getProperties(), MS_ESPERA, 'ADB_TIMEOUT');
        if (!props || typeof props !== 'object') {
            const err = new Error('El dispositivo no devolvió sus propiedades.');
            err.codigo = 'DISPOSITIVO_OFFLINE';
            throw err;
        }

        /* La ficha técnica amplía lo leído con capacidad, procesador,
           compilación, cuentas y aplicaciones. Si algo falla aquí NO se
           pierde la lectura: el alta puede seguir con los datos básicos. */
        let especificaciones = null;
        try {
            especificaciones = await leerEspecificaciones(serial, props);
        } catch (err) {
            log.warn(LOG, `Sin ficha técnica de ${serial}: ${err.message}`);
        }

        return {
            propiedades: { ...leerCampos(props), especificaciones },
            detalles: null
        };
    };

    const modoPedido = String(modo || '').toLowerCase();

    /* Si la interfaz sabe que el teléfono está en fastboot, no se pierde
       tiempo intentando ADB primero. */
    if (modoPedido === 'fastboot') {
        try {
            return armarRespuesta(await leerFastboot(serial), 'fastboot', serial);
        } catch (err) {
            return respuestaError(err, `Leer propiedades (fastboot) de ${serial}`);
        }
    }

    try {
        return armarRespuesta(await leerPorAdb(), 'adb', serial);
    } catch (err) {
        /* Un teléfono en el bootloader no aparece para ADB: antes de
           devolver el error se prueba el modo fastboot. */
        const info = clasificarError(err);
        const valeLaPenaProbarFastboot =
            ['DISPOSITIVO_NO_ENCONTRADO', 'DISPOSITIVO_OFFLINE', 'ADB_ERROR'].includes(info.codigo);

        if (valeLaPenaProbarFastboot) {
            try {
                const res = armarRespuesta(await leerFastboot(serial), 'fastboot', serial);
                res.aviso = 'El teléfono está en modo fastboot: se leyó con el bootloader ' +
                    '(marca, modelo y versión de Android pueden no estar disponibles).';
                return res;
            } catch (_) {
                /* Se conserva el error de ADB, que explica mejor la causa. */
            }
        }
        return respuestaError(err, `Leer propiedades de ${serial}`);
    }
}

/**
 * Da forma a la respuesta IPC a partir de lo leído, sea por ADB o por
 * fastboot, y calcula qué campos quedaron sin dato para que la interfaz los
 * pida a mano.
 */
function armarRespuesta({ propiedades = {}, detalles = null }, modo, serial) {
    /* Sin IMEI no hay llave natural del equipo: se advierte en la UI
       para que el usuario revise el número de serie. */
    log.info(LOG, `Propiedades leídas de ${serial} (${modo})`, propiedades);

    const noDisponibles = Object.keys(CAMPOS_PROPIEDAD)
        .filter(campo => !propiedades[campo]);

    return {
        ok: true,
        modo,
        dispositivo: {
            serie: serial,
            marca:             propiedades.marca             || null,
            /* Fabricante legal ("Xiaomi Communications Co., Ltd." → "Xiaomi")
               y todas las marcas que publica el equipo, en orden: la capa de
               datos elige la primera que YA exista en CelularesMarcas. */
            fabricante:        propiedades.fabricante        || null,
            marcaCandidatas:   propiedades.marcaCandidatas   || [],
            /* Valores crudos de marca (sin traducir), para compararlos
               contra el catálogo real de la base. */
            marcaValores:      propiedades.marcaValores      || [],
            modelo:            propiedades.modelo            || null,
            /* Código de fábrica tal cual ("25078PC3EG") y los nombres que
               publicó el equipo: sirven para buscar el modelo en el catálogo
               sin dar de alta duplicados. */
            modeloCrudo:       propiedades.modeloCrudo       || null,
            modeloCandidatos:  propiedades.modeloCandidatos  || [],
            versionAndroid:    propiedades.versionAndroid    || null,
            nombreDispositivo: propiedades.nombreDispositivo || null,
            numeroSerie:       propiedades.numeroSerie       || null,
            /* Datos de la SIM (estado, operador, ICCID). No llevan IMEI. */
            sim:               propiedades.sim               || null,
            /* Ficha técnica: capacidad, procesador, compilación, cuentas,
               aplicaciones y propiedades crudas (sin IMEI). */
            especificaciones:  propiedades.especificaciones  || null,
            /* Nombre del operador ya traducido al catálogo, cuando el
               MCC/MNC es de un operador conocido. */
            operadorCompania:  propiedades.operadorCompania  || null
        },
        /* Variables del bootloader (sólo en modo fastboot). */
        detalles,
        /* Campos que el teléfono no pudo reportar: la interfaz los marca como
           "captura manual". */
        noDisponibles,
        /* Sugerencia para NombreTelefono: modelo en mayúsculas. Evita
           proponer un nombre vacío cuando el teléfono no publica modelo. */
        nombreSugerido: nombreTelefonoSugerido(propiedades),
        /* Datos que el ADB no puede conocer y que la interfaz debe
           pedir a mano (compañía, usuario, cartera, puesto, etc.). */
        faltantes: CAMPOS_MANUALES
    };
}

/* Campos que un teléfono Android NO expone (o que el proyecto decidió no
   leer, como el IMEI) y por eso se capturan manualmente en el formulario. */
const CAMPOS_MANUALES = [
    /* El IMEI NO se lee del teléfono (restricción del proyecto): si el
       operador lo necesita, lo teclea a mano en el formulario. */
    'IMEI1', 'IMEI2',
    'NoTelefono', 'IdCompaniaCelular', 'IdUsuarioAsignado', 'CorreoAsignado',
    'IdCartera', 'IdCoordinadorCelular', 'IdGerenteCelular', 'NoTelefonoAnterior',
    'IdUsuarioAsigno', 'FechaAsignacion', 'RespaldoWA', 'LineaNueva',
    'Observaciones', 'IdPuesto', 'IdGestorCelular', 'RevisionResponsiva'
];

/* Toma el primer valor no vacío de la lista de propiedades candidatas. */
function primerValor(props, candidatas) {
    for (const clave of candidatas) {
        const valor = props[clave];
        if (valor != null && String(valor).trim() !== '') {
            return String(valor).trim();
        }
    }
    return null;
}

function leerCampos(props) {
    const empresa = leerSim(props);

    /* El modelo se resuelve primero porque su código también sirve como
       pista de la marca (SM-… → Samsung) cuando el equipo no la publica. */
    const modelo = marcas.modelosDelTelefono(props);
    const marca = marcas.marcasDelTelefono(props, modelo.modeloCrudo);

    return {
        marca:             marca.marca,
        /* Fabricante legal y todas las marcas que reporta el equipo. La capa
           de datos usa las candidatas para elegir la que YA existe en el
           catálogo antes de dar de alta una marca nueva. */
        fabricante:        marca.fabricante,
        marcaCandidatas:   marca.candidatas,
        /* Textos tal cual los publica el equipo ("POCO", "moto",
           "Xiaomi Communications Co., Ltd."): la capa de datos los compara
           contra el catálogo real antes de inventar una marca. */
        marcaValores:      marca.valores,
        modelo:            modelo.modelo,
        modeloCrudo:       modelo.modeloCrudo,
        modeloCandidatos:  modelo.candidatos,
        versionAndroid:    primerValor(props, CAMPOS_PROPIEDAD.versionAndroid),
        nombreDispositivo: primerValor(props, CAMPOS_PROPIEDAD.nombreDispositivo),
        numeroSerie:       primerValor(props, CAMPOS_PROPIEDAD.numeroSerie),
        /* Datos de la línea. Nunca incluyen IMEI. */
        sim:               empresa.sim,
        /* Operador ya traducido al nombre del catálogo cuando se reconoce
           el MCC/MNC (p. ej. TELCEL). Se usa para preseleccionar Compañía. */
        operadorCompania:  empresa.compania
    };
}

/**
 * Lee los datos de la SIM disponibles en las propiedades del teléfono.
 * Todo es opcional: si la propiedad no existe, el campo queda en null y la
 * interfaz lo muestra como "No reportado".
 */
function leerSim(props) {
    const operadorCrudo = primerOperador(primerValor(props, CAMPOS_SIM.operador));
    const operadorCodigo = soloDigitosEstables(primerValor(props, CAMPOS_SIM.operadorCodigo));
    const compania = operadorDeCodigo(operadorCodigo);
    const estado = textoUtil(primerValor(props, CAMPOS_SIM.estado));
    const { pais, paisNombre } = normalizarPais(primerValor(props, CAMPOS_SIM.pais));
    const iccid = textoUtil(primerValor(props, CAMPOS_SIM.iccid));

    /* `gsm.operator.alpha` llega VACÍO en muchos equipos aunque la SIM esté
       puesta: el nombre del operador sólo se publica cuando hay servicio
       registrado. Por eso se cae al MCC/MNC y, si tampoco se reconoce, se
       muestra el código: nunca se deja la fila en blanco. */
    const operador = operadorCrudo || compania
        || (operadorCodigo ? `Operador ${operadorCodigo}` : null);

    return {
        sim: {
            estado,
            /* "LOADED" no dice nada en pantalla: se guarda el texto legible. */
            estadoTexto:     estado ? (ESTADOS_SIM[estado.toUpperCase()] || estado) : null,
            presente:        haySim(estado, operador, iccid),
            operador,
            operadorCodigo,
            pais,
            paisNombre,
            iccid
        },
        compania
    };
}

/* El MCC/MNC identifica al operador; se compara contra la tabla de México.
   Algunos equipos lo publican a 5 dígitos (MCC + MNC de 2), así que se
   prueba también el prefijo. */
function operadorDeCodigo(codigo) {
    if (!codigo) return null;
    return OPERADORES_MX[codigo] || OPERADORES_MX[codigo.slice(0, 5)] || null;
}

/* "mx" / "mx,us" / "MX" → { pais: 'MX', paisNombre: 'México' }. */
function normalizarPais(valor) {
    const codigo = String(valor || '').split(/[,\s;]+/).filter(Boolean)[0];
    if (!codigo) return { pais: null, paisNombre: null };
    const iso = codigo.toUpperCase().slice(0, 3);
    return { pais: iso, paisNombre: PAISES_SIM[iso.toLowerCase()] || null };
}

/* ¿De verdad hay una tarjeta puesta? `ABSENT` significa que el teléfono no
   tiene SIM; el resto de estados (o un ICCID/operador reportado) indican
   que sí la hay. */
function haySim(estado, operador, iccid) {
    if (estado) return !/^(ABSENT|NOT_AVAILABLE)$/i.test(estado);
    return Boolean(operador || iccid);
}

/* Descarta los valores que el teléfono usa como "sin dato" y que, guardados
   tal cual, ensuciarían la ficha y la base ("N/A", "unknown", "null").
   También recorta la puntuación con la que varios equipos CIERRAN el valor:
   Xiaomi/POCO publica `gsm.operator.alpha = "NEXTOR,"`, de modo que el
   nombre nunca coincidía con el catálogo de compañías y la compañía se
   quedaba sin seleccionar. */
function textoUtil(valor) {
    const v = String(valor ?? '').trim().replace(/[\s,;:]+$/, '').trim();
    if (v === '') return null;
    if (/^(n\/?a|unknown|null|none|-+|undefined)$/i.test(v)) return null;
    return v;
}

/* `gsm.operator.alpha` devuelve un valor POR RANURA de SIM, separados por
   coma: "NEXTOR,", "TELCEL,,", "AT&T MX,Telcel". Se queda con la primera
   ranura que sí trae nombre, ya limpia. */
function primerOperador(valor) {
    const crudo = textoUtil(valor);
    if (!crudo) return null;
    for (const parte of crudo.split(/[,;]+/)) {
        const nombre = textoUtil(parte);
        if (nombre) return nombre;
    }
    return null;
}

/* `gsm.operator.numeric` es un MCC+MNC de 5-6 dígitos. Se queda sólo con
   dígitos porque algunos equipos lo devuelven con espacios ("334 020"). */
function soloDigitosEstables(valor) {
    const digitos = String(valor || '').replace(/\D/g, '');
    return digitos.slice(0, 6) || null;
}

/* =========================================================
   FICHA TÉCNICA — LECTURA Y PARSEO
   ---------------------------------------------------------
   `getprop` entrega las propiedades de Android; el resto (capacidad,
   procesador, pantalla, batería, cuentas, aplicaciones) vive en el
   sistema de archivos o en `dumpsys`/`pm`, por eso se piden por shell.
   Ningún comando lee ni imprime el IMEI.
   ========================================================= */

/**
 * Ejecuta `adb shell` y devuelve el texto de la respuesta.
 * Nunca lanza y nunca rechaza: si el teléfono no permite el comando (o se
 * agota el tiempo) devuelve null y ese dato simplemente no se muestra.
 */
function ejecutarComandoAdb(serie, comando) {
    return new Promise(resolve => {
        execFile(resolverRutaAdb(), ['-s', serie, 'shell', comando],
            { timeout: MS_ESPERA_ESPECIFICACIONES, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
            (err, stdout) => {
                const salida = String(stdout || '');
                if (err && salida.trim() === '') return resolve(null);
                resolve(salida);
            });
    });
}

/* Convierte "3912345 kB" en megabytes. */
function kbAMb(kb) {
    const num = Number(String(kb || '').replace(/[^\d.]/g, ''));
    return Number.isFinite(num) && num > 0 ? Math.round(num / 1024) : null;
}

/* Capacidad comercial (en GB) a la que corresponde una lectura en MB:
   primer escalón que alcanza la lectura, con 3 % de holgura. Devuelve null
   si no hay lectura válida. */
function capacidadComercialGb(mb, escalera) {
    const gb = Number(mb) / 1024;
    if (!Number.isFinite(gb) || gb <= 0) return null;

    const escalon = escalera.find(paso => gb <= paso * HOLGURA_CAPACIDAD);
    if (escalon) return escalon;

    /* Fuera de la escalera (equipos enormes): múltiplo de 16 GB superior,
       para que nunca quede un decimal suelto. */
    return Math.ceil(gb / 16) * 16;
}

/* 11,190 MB → 12,288 MB (12 GB); 475,594 MB → 524,288 MB (512 GB). */
function estandarizarCapacidadMb(mb, escalera) {
    const gb = capacidadComercialGb(mb, escalera);
    return gb === null ? null : Math.round(gb * 1024);
}

/* Estandariza los TOTALES de memoria y almacenamiento. Lo disponible y lo
   libre se dejan como los reportó el equipo: esos números sí cambian todos
   los días y no alimentan ningún catálogo. */
function estandarizarCapacidades(medidas = {}) {
    return {
        ...medidas,
        ramTotalMb: estandarizarCapacidadMb(medidas.ramTotalMb, CAPACIDADES_RAM_GB),
        almacenamientoTotalMb: estandarizarCapacidadMb(
            medidas.almacenamientoTotalMb, CAPACIDADES_ALMACENAMIENTO_GB)
    };
}

function enteroDe(texto) {
    const num = Number(String(texto ?? '').replace(/[^\d.-]/g, ''));
    return Number.isFinite(num) ? Math.round(num) : null;
}

/* /proc/meminfo → { totalMb, disponibleMb } */
function parsearMemoria(salida) {
    const texto = String(salida || '');
    const total = texto.match(/MemTotal:\s*(\d+)\s*kB/i);
    /* MemAvailable existe desde Android 4.4; si no está se usa MemFree. */
    const libre = texto.match(/MemAvailable:\s*(\d+)\s*kB/i) || texto.match(/MemFree:\s*(\d+)\s*kB/i);
    return {
        ramTotalMb:      total ? kbAMb(total[1]) : null,
        ramDisponibleMb: libre ? kbAMb(libre[1]) : null
    };
}

/* `df /data` → { totalMb, libreMb }.
   Ejemplo de línea: "/dev/block/dm-52 115240960 45678912 69562048 40% /data"
   (las columnas están en bloques de 1 KB). */
function parsearAlmacenamiento(salida) {
    for (const linea of String(salida || '').split(/\r?\n/)) {
        if (!/\/data\b/.test(linea)) continue;

        /* Se parte por columnas y se toman sólo las que son números puros:
           el nombre del dispositivo ("/dev/block/dm-52") también lleva
           dígitos y contaminaría la lectura. El orden de `df` es
           tamaño, usado, disponible. */
        const cifras = linea.trim().split(/\s+/)
            .filter(columna => /^\d+$/.test(columna))
            .map(Number);

        if (cifras.length < 3) continue;
        return {
            almacenamientoTotalMb: kbAMb(cifras[0]),
            almacenamientoLibreMb: kbAMb(cifras[2])
        };
    }
    return { almacenamientoTotalMb: null, almacenamientoLibreMb: null };
}

/* /proc/cpuinfo → modelo del SoC (si lo publica) y número de núcleos.
   OJO: la línea "processor : 0" se repite por cada núcleo y la expresión
   anterior la tomaba como modelo, por eso el campo salía "0". Aquí nunca se
   acepta un valor sin letras. */
function parsearProcesador(salida) {
    const texto = String(salida || '');
    const modelo = texto.match(/^Hardware\s*:\s*(.+)$/im)
        || texto.match(/^model name\s*:\s*(.+)$/im)
        || texto.match(/^Processor\s*:\s*(.+)$/im);
    const nucleos = (texto.match(/^processor\s*:/gim) || []).length;
    const limpio = modelo ? String(modelo[1]).trim() : '';

    return {
        cpuCpuinfo: /[a-z]/i.test(limpio) ? limpio.slice(0, 190) : null,
        cpuNucleos: nucleos > 0 ? nucleos : null
    };
}

/* Texto del SoC a partir de las propiedades del equipo. Devuelve, por
   separado, quién lo fabrica y cómo se llama comercialmente; con eso se
   arma la etiqueta de la ficha ("Qualcomm Snapdragon 8 Gen 2 (SM8550)").
   Todo sale del equipo: las tablas de arriba sólo traducen códigos
   conocidos ("QTI" → Qualcomm) y, cuando no reconocen nada, se muestra el
   dato tal cual. */
function resolverProcesador(props = {}, salidaCpuinfo = null) {
    const cpuinfo = parsearProcesador(salidaCpuinfo);

    const fabricanteCrudo = primerValor(props, CAMPOS_SOC.fabricante);
    const modeloCrudo = primerValor(props, CAMPOS_SOC.modelo);
    const plataforma = primerValor(props, CAMPOS_SOC.plataforma);

    const fabricante = fabricanteCrudo
        ? (FABRICANTES_SOC[String(fabricanteCrudo).trim().toLowerCase()] || String(fabricanteCrudo).trim())
        : null;

    /* Código del SoC: "SM8550", "MT6833V/ZA", "Exynos 1380"… */
    const codigo = modeloCrudo && modeloCrudo !== plataforma ? modeloCrudo : null;

    const familia = FAMILIA_SOC[fabricante] || null;
    const comercial = SOC_COMERCIAL[String(plataforma || '').toLowerCase()] || null;

    /* Etiqueta final. Se arma con lo que exista, sin repetir palabras y sin
       inventar: fabricante + familia/nombre comercial + código del SoC. */
    const piezas = [];
    if (fabricante) piezas.push(fabricante);
    /* La familia ya viene dentro del nombre comercial ("Snapdragon 8 Gen 2"). */
    const nombreComercial = comercial || familia;
    if (nombreComercial) piezas.push(nombreComercial);
    if (codigo && !String(nombreComercial || '').includes(codigo)) piezas.push(`(${codigo})`);

    let cpuModelo = piezas.join(' ').trim();
    /* Respaldo: lo que diga /proc/cpuinfo (equipos viejos sin `ro.soc.*`). */
    if (!cpuModelo && cpuinfo.cpuCpuinfo) cpuModelo = cpuinfo.cpuCpuinfo;

    return {
        cpuModelo: cpuModelo ? cpuModelo.slice(0, 200) : null,
        /* Campos de apoyo: no se guardan, pero dejan ver de dónde salió el
           nombre cuando alguien revisa la ficha. */
        cpuFabricante: fabricante,
        cpuNucleos: cpuinfo.cpuNucleos
    };
}

/* `wm size` / `wm density` → resolución y densidad. */
function parsearPantalla(salidaTam, salidaDen) {
    const texto = String(salidaTam || '');
    /* Si el teléfono tiene una resolución forzada ("Override size"), esa es
       la que se ve en la práctica. */
    const m = texto.match(/Override size:\s*(\d+x\d+)/i) || texto.match(/Physical size:\s*(\d+x\d+)/i);
    const densidad = String(salidaDen || '').match(/(?:Override|Physical)\s*density:\s*(\d+)/i);
    return {
        pantallaResolucion: m ? m[1] : null,
        pantallaDensidad: densidad ? enteroDe(densidad[1]) : null
    };
}

/* `dumpsys battery` → nivel, salud, estado, temperatura y voltaje. */
function parsearBateria(salida) {
    const texto = String(salida || '');
    const nivel = texto.match(/^\s*level:\s*(-?\d+)/im);
    const salud = texto.match(/^\s*health:\s*(\d+)/im);
    const estado = texto.match(/^\s*status:\s*(\d+)/im);
    /* La temperatura viene en décimas de grado: 300 = 30.0 °C. */
    const temperatura = texto.match(/^\s*temperature:\s*(-?\d+)/im);
    const voltaje = texto.match(/^\s*voltage:\s*(\d+)/im);

    return {
        bateriaNivel:       nivel ? enteroDe(nivel[1]) : null,
        bateriaSalud:       salud ? (SALUD_BATERIA[Number(salud[1])] || null) : null,
        bateriaEstado:      estado ? (ESTADO_BATERIA[Number(estado[1])] || null) : null,
        bateriaTemperatura: temperatura ? Math.round(Number(temperatura[1])) / 10 : null,
        bateriaVoltaje:     voltaje ? enteroDe(voltaje[1]) : null
    };
}

/* `pm list packages` → cuántas aplicaciones hay. */
function contarPaquetes(salida) {
    if (!salida) return null;
    const total = (String(salida).match(/^package:/gim) || []).length;
    return total > 0 ? total : null;
}

/* `dumpsys account` → cuántas cuentas hay, cuántas son de Google y CUÁL es
   el correo ligado en este momento.
   El conteo de cuentas de Google es histórico (acumula cuentas que alguna
   app dejó registradas); el nombre sí identifica la cuenta activa, porque
   `dumpsys account` imprime:
       Account {name=juan.perez@gmail.com, type=com.google}
   Sólo se guardan tipos, conteos y ese correo: nunca contraseñas ni tokens.

   Android REDACTAN el nombre antes de mostrarlo al shell
   ("peruslayer***@gmail.com"), así que el segundo parámetro son los correos
   completos que aparecieron en otro volcado (`dumpsys notification`): con
   ellos se restauran los que quedaron a medias. Si no hay coincidencia
   única, el correo se guarda tal cual lo entregó el equipo. */
function parsearCuentas(salida, correosClaros) {
    const texto = String(salida || '');
    if (texto.trim() === '') {
        return {
            cuentasTotal: null, cuentasGoogle: null, cuentasTipos: null,
            cuentaGoogle: null, cuentasGoogleCorreos: [], correosSinCompletar: null
        };
    }

    const tipos = new Set();
    let total = 0;
    let google = 0;
    const re = /type=([\w.\-]+)/gi;
    let m;
    while ((m = re.exec(texto)) !== null) {
        total += 1;
        tipos.add(m[1]);
        if (/google/i.test(m[1])) google += 1;
    }

    /* Algunos equipos sólo imprimen el total: "Accounts: 3". */
    if (total === 0) {
        const cuenta = texto.match(/Accounts:\s*(\d+)/i);
        if (cuenta) total = enteroDe(cuenta[1]) || 0;
    }

    const completado = completarCorreosEnmascarados(
        correosDeGoogle(texto),
        correosVisibles(correosClaros)
    );

    return {
        cuentasTotal: total,
        cuentasGoogle: google,
        cuentasTipos: tipos.size ? [...tipos].sort().join(', ').slice(0, 390) : null,
        /* Correo (o correos) de la cuenta de Google ligada al equipo, ya
           completo cuando otro volcado publicó la dirección entera. */
        cuentaGoogle:        unirCorreos(completado.correos, 200),
        cuentasGoogleCorreos: completado.correos,
        /* Los que Android sigue ocultando: se muestran para que se puedan
           teclear a mano, nunca se rellenan a la brava. */
        correosSinCompletar: completado.sinCompletar.length
            ? completado.sinCompletar.join(', ')
            : null
    };
}

/* Correo electrónico completo dentro de un texto cualquiera. */
const RE_CORREO = /[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}/gi;

/* Correos completos (sin `*`) que aparecen en un volcado, sin repetir. */
function correosVisibles(texto) {
    const salida = [];
    const encontrados = String(texto || '').match(RE_CORREO) || [];
    for (const bruto of encontrados) {
        const correo = bruto.trim().toLowerCase();
        if (!correo || correo.includes('*')) continue;
        if (!salida.includes(correo)) salida.push(correo);
    }
    return salida;
}

/* Los canales de notificación de Gmail nombran la cuenta con la clave del
   canal delante ("ncg_1_account_peruslayer003@gmail.com"), así que el texto
   pegado a la izquierda no siempre es parte del correo. Se generan los
   posibles cortes por `_` del dominio local y el emparejamiento decide cuál
   es el bueno: el que empieza igual que el nombre que Android dejó visible. */
function nucleosDeCorreo(correo) {
    const arroba = String(correo || '').lastIndexOf('@');
    if (arroba < 1) return [];
    const local = correo.slice(0, arroba);
    const dominio = correo.slice(arroba);

    const nucleos = [];
    const partes = local.split('_');
    for (let i = 0; i < partes.length; i += 1) {
        const resto = partes.slice(i).join('_');
        if (!resto) continue;
        const posible = resto + dominio;
        if (!nucleos.includes(posible)) nucleos.push(posible);
    }
    return nucleos;
}

/* Android redacta los nombres al mostrarlos al shell: conserva el principio
   y el final y pone `*` en medio ("peruslayer***@gmail.com"). Aquí se busca,
   entre los correos completos que sí se vieron, el ÚNICO que empieza y
   termina igual que la parte visible. Con cero o dos candidatas se deja el
   valor original: es preferible un correo a medias que uno inventado. */
function completarCorreosEnmascarados(valores = [], visibles = []) {
    const lista = Array.isArray(valores) ? valores : [valores];
    const vistos = (Array.isArray(visibles) ? visibles : [visibles])
        .map(correo => String(correo || '').trim().toLowerCase())
        .filter(correo => correo && !correo.includes('*'));

    /* Cada correo visto se prueba tal cual y en sus posibles cortes por `_`:
       los canales de notificación de Gmail publican la cuenta pegada a la
       clave del canal ("ncg_1_account_peruslayer003@gmail.com"), así que el
       nombre real es sólo la cola. Se deduplica porque un corte puede
       coincidir con otro correo completo. */
    const claros = [];
    for (const correo of vistos) {
        for (const nucleo of nucleosDeCorreo(correo)) {
            if (!claros.includes(nucleo)) claros.push(nucleo);
        }
    }

    const correos = [];
    const sinCompletar = [];

    for (const valor of lista) {
        const enmascarado = String(valor || '').trim().toLowerCase();
        if (!enmascarado || correos.includes(enmascarado)) continue;

        if (!enmascarado.includes('*')) {
            correos.push(enmascarado);
            continue;
        }

        const partes = enmascarado.match(/^([^*]*)\*+([^*]*)$/);
        const prefijo = partes ? partes[1] : '';
        const sufijo = partes ? partes[2] : '';
        const candidatos = claros.filter(correo =>
            correo.length >= prefijo.length + sufijo.length &&
            correo.startsWith(prefijo) && correo.endsWith(sufijo));

        if (candidatos.length === 1) {
            if (!correos.includes(candidatos[0])) correos.push(candidatos[0]);
            continue;
        }

        correos.push(enmascarado);
        sinCompletar.push(enmascarado);
    }

    return { correos, sinCompletar };
}

/* Une varios correos en una sola línea sin partir ninguno a la mitad: la
   columna CuentaGoogle es NVARCHAR(200). */
function unirCorreos(correos = [], max = 200) {
    const salida = [];
    let largo = 0;
    for (const correo of (Array.isArray(correos) ? correos : [])) {
        const extra = salida.length ? 2 : 0;
        if (largo + extra + correo.length > max) break;
        salida.push(correo);
        largo += extra + correo.length;
    }
    return salida.length ? salida.join(', ') : null;
}

/* Extrae los correos de las cuentas de Google de `dumpsys account`.
   Se recorre bloque por bloque (`Account { … }`) en lugar de una sola
   expresión con orden fijo, porque el orden de los campos cambia según la
   versión de Android. Se descarta cualquier valor que no sea un correo. */
function correosDeGoogle(texto) {
    const correos = [];
    const reBloque = /Account\s*\{([^}]*)\}/gi;
    let bloque;
    while ((bloque = reBloque.exec(String(texto || ''))) !== null) {
        const contenido = bloque[1];
        const tipo = contenido.match(/(?:^|[,{\s])type=([\w.\-]+)/i);
        if (!tipo || !/google/i.test(tipo[1])) continue;

        const nombre = contenido.match(/(?:^|[,{\s])name=([^,}]+)/i);
        if (!nombre) continue;

        const correo = nombre[1]
            .trim()
            .replace(/^["']|["']$/g, '')
            .toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(correo)) continue;
        if (!correos.includes(correo)) correos.push(correo);
    }
    return correos;
}

/**
 * Copia las propiedades crudas descartando cualquier llave relacionada con
 * el IMEI/MEID (restricción del proyecto: el IMEI no se lee ni se guarda).
 * Se recortan valores muy largos para no inflar la fila.
 */
function propiedadesSeguras(props = {}) {
    const salida = {};
    const claves = Object.keys(props).sort();

    for (const clave of claves) {
        if (/imei|meid/i.test(clave)) continue;
        const valor = props[clave];
        if (valor == null || String(valor).trim() === '') continue;
        salida[clave] = String(valor).slice(0, 300);
    }
    return salida;
}

/**
 * Arma la ficha técnica completa del equipo.
 * @param {string} serie  Serie con la que ADB ve el teléfono.
 * @param {object} props  Todas las propiedades de `getprop`.
 * @returns {Promise<object>} Datos planos listos para IPC y para la tabla.
 */
async function leerEspecificaciones(serie, props = {}) {
    /* Los comandos se lanzan a la vez: la ficha tarda lo que el más lento,
       no la suma de todos. */
    const nombres = Object.keys(COMANDOS_ESPECIFICACION);
    const salidas = await Promise.all(
        nombres.map(nombre => ejecutarComandoAdb(serie, COMANDOS_ESPECIFICACION[nombre]))
    );

    const porNombre = {};
    nombres.forEach((nombre, i) => { porNombre[nombre] = salidas[i]; });

    const tecnico = {};
    for (const [campo, candidatas] of Object.entries(CAMPOS_TECNICOS)) {
        tecnico[campo] = primerValor(props, candidatas);
    }

    const memoria = parsearMemoria(porNombre.memoria);
    const almacenamiento = parsearAlmacenamiento(porNombre.almacenamiento);
    /* Los TOTALES se ajustan a la capacidad comercial (11,190 MB → 12 GB,
       475,594 MB → 512 GB) para que la ficha y cualquier catálogo que se
       arme con ellos tengan valores finitos y repetibles. */
    const capacidad = estandarizarCapacidades({ ...memoria, ...almacenamiento });
    const procesador = resolverProcesador(props, porNombre.cpu);
    const pantalla = parsearPantalla(porNombre.pantallaTam, porNombre.pantallaDen);
    const bateria = parsearBateria(porNombre.bateria);
    /* El segundo volcado sólo sirve para completar los correos que Android
       redactó en `dumpsys account`. */
    const cuentas = parsearCuentas(porNombre.cuentas, porNombre.correos);

    const androidId = String(porNombre.androidId || '').trim();

    /* Equipo con root: se deduce de propiedades, sin ejecutar nada.
       ro.debuggable=1 o ro.build.type=userdebug/eng son la señal habitual. */
    const conRoot = tecnico.debuggable === '1'
        || (tecnico.secure === '0' && tecnico.buildTipo !== 'user')
        || /userdebug|eng/i.test(tecnico.buildTipo || '');

    const ficha = {
        /* Sistema y compilación */
        versionSdk:       tecnico.versionSdk ? enteroDe(tecnico.versionSdk) : null,
        buildId:          tecnico.buildId,
        buildDisplay:     tecnico.buildDisplay,
        buildFingerprint: tecnico.buildFingerprint,
        buildFecha:       tecnico.buildFecha,
        buildTipo:        tecnico.buildTipo,
        buildTags:        tecnico.buildTags,
        parcheSeguridad:  tecnico.parcheSeguridad,
        arquitectura:     tecnico.arquitectura,
        plataforma:       tecnico.plataforma,
        hardware:         tecnico.hardware,
        producto:         tecnico.producto,
        cifrado:          tecnico.cifrado,
        root:             conRoot,

        /* Capacidad y rendimiento */
        ...capacidad,
        ...procesador,

        /* Pantalla */
        ...pantalla,

        /* Batería */
        ...bateria,

        /* Aplicaciones y cuentas */
        appsUsuario:  contarPaquetes(porNombre.appsUsuario),
        appsTotales:  contarPaquetes(porNombre.appsTotal),
        ...cuentas,

        /* Identificador del sistema (no es el IMEI). */
        androidId: androidId && androidId !== 'null' ? androidId.slice(0, 60) : null,

        /* Todas las propiedades crudas, sin nada de IMEI. */
        propiedades: propiedadesSeguras(props)
    };

    log.info(LOG, `Ficha técnica leída de ${serie}`, {
        ram: ficha.ramTotalMb,
        almacenamiento: ficha.almacenamientoTotalMb,
        procesador: ficha.cpuModelo,
        nucleos: ficha.cpuNucleos,
        apps: ficha.appsTotales,
        cuentas: ficha.cuentasTotal,
        comandos: nombres.filter(n => porNombre[n] != null).length
    });

    return ficha;
}

/**
 * Sugiere el NombreTelefono del formulario, p. ej. "SAMSUNG SM-A155M".
 * Si no hay modelo se usa el nombre interno del dispositivo y, en último
 * caso, el número de serie.
 */
function nombreTelefonoSugerido(p = {}) {
    const marca = (p.marca || '').trim();
    const modelo = (p.modelo || '').trim();
    const interno = (p.nombreDispositivo || '').trim();

    let nombre = modelo || interno || p.numeroSerie || '';
    /* Evita "samsung SM-A155M": la marca ya se ve en su propio combo. */
    if (marca && nombre && !nombre.toLowerCase().includes(marca.toLowerCase())) {
        nombre = `${marca} ${nombre}`;
    }
    return nombre.toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 150);
}

module.exports = {
    listarDispositivos,
    listarFastboot,
    leerPropiedades,
    leerFastboot,
    resolverRutaAdb,
    resolverRutaFastboot,
    carpetasExtras,
    faltanDllsAdb,
    parsearDevicesFastboot,
    parsearVariablesFastboot,
    CAMPOS_PROPIEDAD,
    CAMPOS_FASTBOOT,
    CAMPOS_SIM,
    CAMPOS_TECNICOS,
    CAMPOS_SOC,
    COMANDOS_ESPECIFICACION,
    OPERADORES_MX,
    PAISES_SIM,
    ESTADOS_SIM,
    CAMPOS_MANUALES,
    leerEspecificaciones,
    propiedadesSeguras,
    clasificarError,
    /* Utilidades puras de cuentas/correos (las usa también la verificación). */
    parsearCuentas,
    correosDeGoogle,
    correosVisibles,
    completarCorreosEnmascarados,
    unirCorreos,
    /* Utilidades puras de capacidad y procesador (también las usa la
       verificación). */
    capacidadComercialGb,
    estandarizarCapacidadMb,
    estandarizarCapacidades,
    parsearProcesador,
    resolverProcesador,
    CAPACIDADES_RAM_GB,
    CAPACIDADES_ALMACENAMIENTO_GB
};
