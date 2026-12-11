/* =========================================================
   ENVÍO DE CORREO (SMTP)
   ---------------------------------------------------------
   Único punto de la aplicación que habla con un servidor de
   correo. Usa nodemailer y la configuración cifrada de
   ./credenciales-smtp (o las variables SMTP_* del entorno).

   Reglas:
     · La contraseña nunca se devuelve al renderer: estado() sólo
       reporta si hay configuración y a qué servidor apunta.
     · Si no hay configuración, se devuelve CONFIGURAR en lugar de
       reventar: la interfaz muestra "Configurar correo".
     · Los errores del servidor se traducen a español y se cortan
       a 400 caracteres (pueden traer rutas y detalles técnicos).
   ========================================================= */
const nodemailer = require('nodemailer');
const credenciales = require('./credenciales-smtp');

const ESPERA_CONEXION_MS = 15000;
const ESPERA_SOCKET_MS = 25000;

let _transporte = null;
let _firmaConfig = '';

/* Configuración vigente: entorno primero (pruebas), luego el archivo
   cifrado. Devuelve null si no hay nada configurado. */
function configuracion() {
    const delEntorno = credenciales.desdeEntorno();
    if (delEntorno) return delEntorno;
    try {
        return credenciales.cargar();
    } catch (_) {
        return null;
    }
}

function recortar(texto, maximo = 400) {
    const t = String(texto || '').replace(/\s+/g, ' ').trim();
    return t.length > maximo ? t.slice(0, maximo - 1) + '…' : t;
}

/* Gmail (y Google Workspace con dominio propio) usa el mismo servidor y
   sólo acepta "contraseñas de aplicación": con la clave normal del buzón
   siempre responde 535. Reconocerlo aquí ahorra la llamada de soporte. */
function esGmail(config) {
    return /(^|\.)gmail\.com$/i.test(String(config?.host || '').trim());
}

/* Traduce los errores típicos de SMTP a algo que un usuario pueda
   accionar. Se revisa el código de nodemailer y también el texto. */
function explicar(error, config) {
    const codigo = String(error?.code || '').toUpperCase();
    const texto = String(error?.response || error?.message || '');
    const gmail = esGmail(config);

    if (codigo === 'EAUTH' || /535|534|5\.7\.8|authentication/i.test(texto)) {
        if (gmail) {
            return 'Gmail rechazó el usuario o la contraseña. Gmail NO acepta la contraseña '
                 + 'normal del buzón: crea una "Contraseña de aplicación" en la cuenta de '
                 + 'Google (requiere verificación en dos pasos) y pégala aquí, sin espacios.';
        }
        return 'El servidor de correo rechazó el usuario o la contraseña. Revisa la configuración del correo.';
    }
    if (gmail && /5\.7\.1|not authorized|Sender address rejected/i.test(texto)) {
        return 'Gmail rechazó el remitente. El remitente debe ser la misma cuenta con la que '
             + 'se inicia sesión (o un alias autorizado en esa cuenta de Google).';
    }
    if (codigo === 'ETIMEDOUT' || codigo === 'ESOCKET' || codigo === 'ECONNECTION' ||
        /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(texto)) {
        return 'No se pudo conectar con el servidor de correo. Revisa el servidor y el puerto.';
    }
    if (codigo === 'EENVELOPE' || /No recipients|Recipients/i.test(texto)) {
        return 'El servidor de correo rechazó la dirección de destino.';
    }
    if (codigo === 'EMESSAGE' || /Invalid recipient|Mailbox|550/i.test(texto)) {
        return 'El buzón de destino no existe o no acepta correo de este remitente.';
    }
    if (codigo === 'ETLS' || /certificate|TLS|SSL/i.test(texto)) {
        return 'La conexión segura con el servidor de correo falló. Prueba con otro puerto (587 o 465).';
    }
    return 'No se pudo enviar el correo: ' + recortar(texto, 300);
}

/* Un transporte por configuración: si cambian los datos se rehace. */
function transportador(config) {
    const firma = [config.host, config.port, config.secure, config.user, config.password].join('|');
    if (_transporte && firma === _firmaConfig) return _transporte;

    _transporte = nodemailer.createTransport({
        host: config.host,
        port: config.port,
        /* secure=true es el 465 (SSL directo). En 587 nodemailer negocia
           STARTTLS solo, por eso se deja requireTLS apagado. */
        secure: config.secure === true,
        auth: { user: config.user, pass: config.password },
        connectionTimeout: ESPERA_CONEXION_MS,
        greetingTimeout: ESPERA_CONEXION_MS,
        socketTimeout: ESPERA_SOCKET_MS
    });
    _firmaConfig = firma;
    return _transporte;
}

/* Fuerza a rehacer el transporte en el siguiente envío (tras guardar
   una configuración nueva). */
function olvidarTransporte() {
    _transporte = null;
    _firmaConfig = '';
}

/**
 * Estado para la interfaz. NUNCA incluye la contraseña.
 * @returns {{ configurado: boolean, servidor: string|null, puerto: number|null,
 *             seguro: boolean, usuario: string|null, remitente: string|null,
 *             nombreRemitente: string|null, origen: string|null,
 *             preset: string, presets: Array<object> }}
 */
function estado() {
    const delEntorno = credenciales.desdeEntorno();
    const config = delEntorno || (() => {
        try { return credenciales.cargar(); } catch (_) { return null; }
    })();

    if (!config) {
        return {
            configurado: false,
            servidor: null, puerto: null,
            seguro: false, usuario: null,
            remitente: null, nombreRemitente: null,
            origen: null, preset: '',
            presets: credenciales.presets()
        };
    }

    return {
        configurado: true,
        servidor: config.host,
        puerto: config.port,
        seguro: config.secure === true,
        usuario: config.user,
        remitente: config.remitente,
        nombreRemitente: config.nombreRemitente,
        origen: delEntorno ? 'entorno' : 'archivo',
        preset: config.preset || '',
        presets: credenciales.presets()
    };
}

/**
 * Envía un correo.
 * @param {{ para: string|string[], asunto: string, texto?: string,
 *           html?: string, responderA?: string }} mensaje
 * @returns {Promise<{ ok: true, id: string, para: string[] }
 *                 | { ok: false, faltaConfigurar?: boolean, mensaje: string }>}
 */
async function enviar(mensaje) {
    const config = configuracion();
    if (!config) {
        return {
            ok: false,
            faltaConfigurar: true,
            mensaje: 'Todavía no está configurado el correo saliente (servidor, usuario y contraseña).'
        };
    }

    const para = (Array.isArray(mensaje?.para) ? mensaje.para : [mensaje?.para])
        .map(direccion => String(direccion || '').trim())
        .filter(Boolean);

    /* Varias direcciones separadas por coma o punto y coma. */
    const destinos = para
        .flatMap(direccion => direccion.split(/[,;]+/))
        .map(direccion => direccion.trim())
        .filter(Boolean);

    if (!destinos.length) {
        return { ok: false, mensaje: 'Falta el correo de quien va a recibir la liga.' };
    }
    const invalidos = destinos.filter(direccion => !credenciales.correoValido(direccion));
    if (invalidos.length) {
        return {
            ok: false,
            mensaje: `Estas direcciones no son válidas: ${invalidos.join(', ')}.`
        };
    }
    if (destinos.length > 5) {
        return { ok: false, mensaje: 'Máximo 5 destinatarios por envío.' };
    }

    const asunto = recortar(mensaje?.asunto, 180) || 'Sin asunto';
    const responderA = credenciales.correoValido(mensaje?.responderA) ? mensaje.responderA : undefined;

    try {
        const info = await transportador(config).sendMail({
            from: config.nombreRemitente
                ? { name: config.nombreRemitente, address: config.remitente }
                : config.remitente,
            to: destinos.join(', '),
            replyTo: responderA,
            subject: asunto,
            text: String(mensaje?.texto || ''),
            html: mensaje?.html ? String(mensaje.html) : undefined
        });
        return { ok: true, id: String(info?.messageId || ''), para: destinos };
    } catch (error) {
        return { ok: false, mensaje: explicar(error, config) };
    }
}

/* Prueba la configuración sin mandar correo (verifica conexión y
   autenticación). Sirve para el botón "Probar" del formulario. */
async function verificar() {
    const config = configuracion();
    if (!config) {
        return { ok: false, faltaConfigurar: true, mensaje: 'Todavía no hay configuración de correo.' };
    }
    try {
        await transportador(config).verify();
        return {
            ok: true,
            mensaje: `El servidor de correo respondió correctamente (${config.host}:${config.port}).`
        };
    } catch (error) {
        return { ok: false, mensaje: explicar(error, config) };
    }
}

module.exports = {
    enviar, estado, verificar, configuracion, olvidarTransporte,
    explicar, credenciales
};
