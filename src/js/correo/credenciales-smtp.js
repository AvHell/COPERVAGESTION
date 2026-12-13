/* =========================================================
   CREDENCIALES DEL CORREO SALIENTE (SMTP)
   ---------------------------------------------------------
   Mismo patrón que src/js/db/credenciales.js: la contraseña del
   buzón NUNCA se escribe en el código ni en un archivo de texto.
   Se cifra con safeStorage (DPAPI en Windows) y vive en
   %APPDATA%\proyectoequipos\smtp-credentials.dat.

   Orden de resolución (lo decide src/js/correo/smtp.js):
     1. Variables de entorno  (SMTP_*)  → útil para pruebas
     2. Archivo cifrado                 → lo normal en producción
   ========================================================= */
const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

const ARCHIVO_CREDENCIALES = 'smtp-credentials.dat';
const VERSION_FORMATO = 1;
const REMITENTE_NOMBRE_DEFECTO = 'Inventario de Equipos';
const PUERTO_DEFECTO = 587;

/* =========================================================
   CUENTA FIJA DEL CORREO SALIENTE  (temporal)
   ---------------------------------------------------------
   La cuenta maestra desde la que salen las ligas de firma va escrita
   aquí, en el código, porque hoy no hay un almacén central de
   credenciales.

   PENDIENTE PARA DESPUÉS: mover estas credenciales a un lugar seguro
   (variable de entorno, secretos del instalador o un servicio propio) y
   dejar CUENTA_FIJA = null. Con CUENTA_FIJA en null el módulo vuelve a su
   comportamiento anterior: usa las variables SMTP_* o el archivo cifrado
   smtp-credentials.dat y la interfaz pide configurarlo.

   Mientras tenga valor, manda sobre el archivo cifrado (ver cargar()), así
   que la aplicación nunca se queda sin correo aunque el equipo sea nuevo.

   >>> SI EL CORREO DEJA DE SALIR, SE CORRIGE AQUÍ (no hay pantalla para
   >>> esto): los dos casos reales son
   >>>   1. Google caduca o revoca la contraseña de aplicación → generar una
   >>>      nueva en la cuenta de Google (Seguridad → Verificación en dos
   >>>      pasos → Contraseñas de aplicación) y pegar las 16 letras en
   >>>      `password`, sin espacios.
   >>>   2. Cambia la cuenta maestra de soporte → actualizar `user`,
   >>>      `remitente` y `password` (el `nombreRemitente` es el que ve quien
   >>>      recibe: hoy «TI CELULARES»).
   >>> Tras editar este archivo hay que reiniciar la aplicación (el módulo se
   >>> carga en el proceso principal, no se recarga solo).
   ========================================================= */
const CUENTA_FIJA = {
    preset: 'gmail',
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    user: 'soporte7@coperva.com',
    /* Contraseña de aplicación de la cuenta (Gmail exige las 16 letras). */
    password: 'asxftwuzwkbyalit',
    remitente: 'soporte7@coperva.com',
    /* Lo que ve quien recibe el correo. */
    nombreRemitente: 'TI CELULARES'
};

/* Configuración de fábrica ya normalizada (misma forma que cargar()). */
function deFabrica() {
    if (!CUENTA_FIJA) return null;
    return validar(CUENTA_FIJA);
}

/* Servidores conocidos: evitan que alguien tenga que saberse el host y el
   puerto de memoria. Gmail es el caso real: la cuenta de soporte de la
   empresa (soporte7@coperva.com) es de Google, así que se manda por
   smtp.gmail.com en el 465 con SSL directo (el más fiable en Windows,
   porque no depende de que el antivirus deje pasar STARTTLS). */
const PRESETS = {
    gmail: {
        preset: 'gmail',
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        ayuda: 'Gmail no acepta la contraseña normal del buzón: hay que crear una '
             + '"Contraseña de aplicación" en la cuenta de Google (requiere verificación '
             + 'en dos pasos) y pegar aquí esas 16 letras.'
    }
};

function obtenerRuta() {
    return path.join(app.getPath('userData'), ARCHIVO_CREDENCIALES);
}

function correoValido(valor) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(valor || '').trim());
}

/**
 * Normaliza y valida la configuración del correo saliente.
 *
 * @param {object} datos Campos del formulario o del entorno.
 * @param {{ passwordOpcional?: boolean }} opciones
 *   passwordOpcional: permite enviar la contraseña en blanco para conservar
 *   la que ya estaba guardada (el llamador debe rellenarla antes de guardar).
 */
function validar(datos, opciones = {}) {
    const passwordOpcional = opciones.passwordOpcional === true;

    /* Un preset sólo rellena lo que no venga escrito: si el usuario ya puso
       un servidor, su valor manda. */
    const preset = PRESETS[String(datos?.preset || '').trim().toLowerCase()] || null;
    const sinPuerto = datos?.port === undefined || datos?.port === null || datos?.port === '';
    const sinSecure = datos?.secure === undefined || datos?.secure === null || datos?.secure === '';

    const config = {
        preset: preset ? preset.preset : '',
        host: String(datos?.host || preset?.host || '').trim(),
        port: sinPuerto ? (preset ? preset.port : PUERTO_DEFECTO) : Number(datos.port),
        secure: sinSecure
            ? Boolean(preset?.secure)
            : (datos.secure === true || datos.secure === 'true' || datos.secure === 1),
        user: String(datos?.user || '').trim(),
        password: String(datos?.password ?? ''),
        remitente: String(datos?.remitente || datos?.user || '').trim(),
        nombreRemitente: String(datos?.nombreRemitente || '').trim() || REMITENTE_NOMBRE_DEFECTO
    };

    const requeridos = ['host', 'user', 'remitente'];
    if (!passwordOpcional) requeridos.push('password');

    const faltantes = requeridos.filter(campo => !config[campo]);
    if (faltantes.length) {
        throw new Error(passwordOpcional
            ? 'Completa el servidor, el usuario y el remitente del correo.'
            : 'Completa el servidor, el usuario, la contraseña y el remitente del correo.');
    }

    /* Google muestra la contraseña de aplicación en cuatro grupos
       ("abcd efgh ijkl mnop"). Se pega tal cual, con espacios: aquí se
       quitan porque el SMTP de Gmail espera las 16 letras seguidas. Sólo
       se hace con Gmail, para no tocar nunca la contraseña de otro servidor. */
    if (/(^|\.)gmail\.com$/i.test(config.host)) {
        config.password = config.password.replace(/\s+/g, '');
    }

    if (config.host.length > 255 || config.user.length > 255 ||
        config.password.length > 1024 || config.remitente.length > 255 ||
        config.nombreRemitente.length > 120) {
        throw new Error('Uno o más campos del correo exceden el tamaño permitido.');
    }

    if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
        throw new Error('El puerto del correo debe ser un número entre 1 y 65535.');
    }

    if (!correoValido(config.remitente)) {
        throw new Error('El remitente no tiene un formato de correo válido.');
    }

    return config;
}

function guardar(datos) {
    if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('El cifrado seguro del sistema operativo no está disponible.');
    }

    /* Si el usuario deja la contraseña en blanco se conserva la guardada:
       así se puede corregir el puerto sin volver a escribirla. */
    let password = String(datos?.password ?? '');
    if (!password) {
        try {
            const previa = cargar();
            if (previa) password = previa.password;
        } catch (_) { /* sin configuración previa: se valida como obligatoria */ }
    }

    const config = validar({ ...datos, password });
    const contenido = JSON.stringify({ version: VERSION_FORMATO, config });
    const cifrado = safeStorage.encryptString(contenido).toString('base64');
    const destino = obtenerRuta();
    const temporal = `${destino}.tmp`;

    try {
        fs.writeFileSync(temporal, cifrado, { encoding: 'utf8', mode: 0o600 });
        fs.renameSync(temporal, destino);
    } catch (error) {
        if (fs.existsSync(temporal)) fs.unlinkSync(temporal);
        throw new Error(`No se pudo guardar la configuración cifrada del correo: ${error.message}`);
    }

    return config;
}

function eliminar() {
    const ruta = obtenerRuta();
    if (fs.existsSync(ruta)) fs.unlinkSync(ruta);
    const temporal = `${ruta}.tmp`;
    if (fs.existsSync(temporal)) fs.unlinkSync(temporal);
}

function cargar() {
    /* La cuenta fija (mientras exista) manda sobre el archivo cifrado: así
       ninguna instalación se queda sin correo. Cuando se mueva a un almacén
       seguro y CUENTA_FIJA quede en null, se vuelve a leer el archivo. */
    const fabrica = deFabrica();
    if (fabrica) return fabrica;

    const ruta = obtenerRuta();
    if (!fs.existsSync(ruta)) return null;
    if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('El cifrado seguro del sistema operativo no está disponible.');
    }

    try {
        const cifrado = fs.readFileSync(ruta, 'utf8');
        const contenido = JSON.parse(safeStorage.decryptString(Buffer.from(cifrado, 'base64')));
        if (contenido.version !== VERSION_FORMATO) {
            throw new Error('La configuración cifrada usa una versión no compatible.');
        }
        return validar(contenido.config);
    } catch (error) {
        throw new Error(`No se pudo leer la configuración cifrada del correo: ${error.message}`);
    }
}

function desdeEntorno(env = process.env) {
    const requeridas = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'];
    if (!requeridas.every(nombre => env[nombre])) return null;
    return validar({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        user: env.SMTP_USER,
        password: env.SMTP_PASSWORD,
        remitente: env.SMTP_FROM || env.SMTP_USER,
        nombreRemitente: env.SMTP_FROM_NAME
    });
}

/* Copia de los servidores conocidos para que la interfaz precargue el
   formulario sin duplicar host y puerto en dos archivos. */
function presets() {
    return Object.keys(PRESETS).map(clave => ({ ...PRESETS[clave] }));
}

module.exports = {
    guardar, cargar, eliminar, desdeEntorno, validar, correoValido,
    obtenerRuta, presets, deFabrica, CUENTA_FIJA,
    PRESETS, PUERTO_DEFECTO, REMITENTE_NOMBRE_DEFECTO
};
