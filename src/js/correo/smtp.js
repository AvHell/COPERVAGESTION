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

/* Configuración vigente. Orden de prioridad:
     1. Cuenta fija del código (CUENTA_FIJA) → la que se usa en producción
     2. Variables SMTP_* del entorno        → sólo para pruebas
     3. Archivo cifrado                     → configuración vieja
   La cuenta fija va PRIMERO a propósito. Antes el entorno mandaba sobre
   ella y bastaba una variable SMTP_FROM olvidada en la máquina para que el
   correo saliera con un remitente distinto al de la cuenta autenticada; eso
   es justo lo que Gmail rechaza con "550 5.7.1".
   Devuelve null si no hay nada configurado. */
function configuracion() {
    const fija = credenciales.deFabrica();
    if (fija) return fija;
    const delEntorno = credenciales.desdeEntorno();
    if (delEntorno) return delEntorno;
    try {
        return credenciales.cargar();
    } catch (_) {
        return null;
    }
}

/* Gmail sólo admite como remitente la cuenta con la que se autentica (o un
   alias "Enviar como" ya verificado en esa cuenta). Si por lo que sea la
   configuración trae un remitente distinto —archivo cifrado viejo, una
   variable SMTP_FROM olvidada— Gmail contesta "550 5.7.1" y no manda nada.
   En vez de fallar, se manda con la cuenta autenticada y se deja el
   remitente configurado como "Responder a", que es lo que espera quien
   contesta el correo. */
function remitenteSeguro(config) {
    const usuario = String(config.user || '').trim();
    const configurado = String(config.remitente || '').trim() || usuario;
    if (!esGmail(config) || !usuario ||
        configurado.toLowerCase() === usuario.toLowerCase()) {
        return { from: configurado, responderA: null };
    }
    return { from: usuario, responderA: configurado };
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

/* Motivos que la interfaz necesita distinguir. `politica-dominio` es el único
   que cambia lo que la pantalla ofrece: cuando el servidor no deja entregar
   fuera del dominio, la liga se comparte por otra vía (copiar / cliente de
   correo de quien opera). */
const MOTIVO_POLITICA_DOMINIO = 'politica-dominio';

/* Bloqueo de POLÍTICA del dominio de envío. Google contesta "550 5.7.1" tanto
   para esto como para un remitente que no coincide, pero aquí la respuesta
   habla de "policy that prohibited the mail" y enlaza a
   support.google.com/a/answer/172179.
   Comprobado contra la cuenta real (soporte7@coperva.com): la autenticación
   es correcta, los envíos a @coperva.com salen, y CUALQUIER dirección externa
   —hotmail, gmail, outlook— se rechaza con este mismo 550. Es decir: no
   depende del destinatario ni de la contraseña, sino de que la cuenta no
   tiene permitido mandar fuera de su dominio. */
function esBloqueoDePolitica(texto) {
    return /policy that prohibited|answer\/172179/i.test(String(texto || ''));
}

function dominioDe(config) {
    const cuenta = String(config?.user || '').trim();
    const arroba = cuenta.lastIndexOf('@');
    return arroba > 0 ? cuenta.slice(arroba + 1) : '';
}

/* Traduce los errores típicos de SMTP a algo que un usuario pueda
   accionar. Se revisa el código de nodemailer y también el texto.

   Siempre se agrega al final la respuesta CRUDA del servidor (recortada):
   antes se perdía y era imposible saber POR QUÉ Gmail decía "5.7.1" —ese
   código lo usa para varias cosas distintas (remitente no autorizado,
   contenido bloqueado, límites de envío)— y se culpaba al remitente
   siempre, aunque no fuera esa la causa.

   Devuelve { mensaje, motivo } para que quien llama pueda reaccionar al
   motivo además de mostrar el texto. */
function diagnostico(error, config) {
    const codigo = String(error?.code || '').toUpperCase();
    const texto = String(error?.response || error?.message || '');
    const gmail = esGmail(config);
    const crudo = recortar(texto, 300);
    /* La respuesta del servidor va entre corchetes y aparte, para que se vea
       que es el mensaje original y no la explicación de la app. */
    const detalle = crudo ? `\n\nRespuesta del servidor: ${crudo}` : '';
    const conDetalle = (mensaje) => mensaje + detalle;
    /* Misma explicación, pero con el motivo para que la pantalla decida qué
       ofrecer además de mostrarla. */
    const conMotivo = (mensaje, motivo = null) => ({
        mensaje: conDetalle(mensaje),
        motivo
    });

    /* PRIMERO el bloqueo de política: es el que más se confunde con "el
       remitente no coincide" y el único que necesita otra salida en pantalla. */
    if (esBloqueoDePolitica(texto)) {
        const cuenta  = String(config?.user || '').trim() || 'esta cuenta';
        const dominio = dominioDe(config);
        return conMotivo(
            `Google no permite que ${cuenta} mande correo a direcciones de fuera de`
            + `${dominio ? ` ${dominio}` : ' su dominio'}. No es la contraseña ni la dirección de`
            + ' destino: la cuenta inicia sesión bien y los envíos internos salen; Google'
            + ' rechaza igual cualquier correo externo (política de Google Workspace de la'
            + ' empresa). Para que salga desde aquí, el administrador de Google Workspace'
            + ' tiene que habilitar el envío externo en Apps → Gmail → Configuración de'
            + ' cumplimiento. Mientras tanto, entrega la liga con «Copiar liga» o'
            + ' «Abrir en mi correo» desde tu propio buzón.',
            MOTIVO_POLITICA_DOMINIO);
    }

    if (codigo === 'EAUTH' || /535|534|5\.7\.8|WebLoginRequired|authentication/i.test(texto)) {
        if (gmail) {
            return conMotivo('Gmail rechazó el usuario o la contraseña. Gmail NO acepta la contraseña '
                 + 'normal del buzón: crea una "Contraseña de aplicación" en la cuenta de '
                 + 'Google (requiere verificación en dos pasos) y pégala aquí, sin espacios.',
                 'credenciales');
        }
        return conMotivo('El servidor de correo rechazó el usuario o la contraseña. Revisa la configuración del correo.',
            'credenciales');
    }
    /* 5.7.1 tiene varias causas y el mensaje debe distinguirlas. */
    if (/5\.7\.1/.test(texto) || /Sender address rejected|not authorized|must be the same/i.test(texto)) {
        if (/unsolicited|spam|reputation|content|blocked|rate|limit|quota/i.test(texto)) {
            return conMotivo('Gmail bloqueó el mensaje por su contenido o por la reputación de la '
                 + 'cuenta que envía (no es un problema de remitente ni de contraseña). '
                 + 'Espera unos minutos y reintenta; si sigue, revisa la cuenta '
                 + 'soporte7@coperva.com en Google Workspace.',
                 'contenido');
        }
        return conMotivo('Gmail rechazó el remitente. El remitente debe ser la misma cuenta con '
             + 'la que se inicia sesión (o un alias autorizado en esa cuenta de Google). '
             + 'La app ya envía con la cuenta autenticada; si vuelve a pasar, revisa que la '
             + 'cuenta de envío (CUENTA_FIJA) sea la misma con la que se firma en Google.',
             'remitente');
    }
    if (codigo === 'ETIMEDOUT' || codigo === 'ESOCKET' || codigo === 'ECONNECTION' ||
        /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(texto)) {
        return conMotivo('No se pudo conectar con el servidor de correo. Revisa el servidor y el puerto.',
            'conexion');
    }
    if (codigo === 'EENVELOPE' || /No recipients|Recipients/i.test(texto)) {
        return conMotivo('El servidor de correo rechazó la dirección de destino.', 'destino');
    }
    if (codigo === 'EMESSAGE' || /Invalid recipient|Mailbox|550/i.test(texto)) {
        return conMotivo('El buzón de destino no existe o no acepta correo de este remitente.', 'destino');
    }
    if (codigo === 'ETLS' || /certificate|TLS|SSL/i.test(texto)) {
        return conMotivo('La conexión segura con el servidor de correo falló. Prueba con otro puerto (587 o 465).',
            'tls');
    }
    return { mensaje: 'No se pudo enviar el correo: ' + recortar(texto, 300), motivo: null };
}

/* Compatibilidad: el texto solo (lo usa verificar() y cualquier llamada
   antigua que esperara una cadena). */
function explicar(error, config) {
    return diagnostico(error, config).mensaje;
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
    /* Mismo orden que configuracion(): la cuenta fija manda; el entorno sólo
       se usa cuando no hay cuenta fija (pruebas), y al final lo guardado. */
    const fija = credenciales.deFabrica();
    const delEntorno = fija ? null : credenciales.desdeEntorno();
    const config = fija || delEntorno || (() => {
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
        origen: delEntorno ? 'entorno' : (fija ? 'fijo' : 'archivo'),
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

    /* Gmail exige que el remitente sea la cuenta autenticada. remitenteSeguro
       lo garantiza y devuelve, si hacía falta, la dirección configurada para
       ponerla como "Responder a". */
    const remitente = remitenteSeguro(config);
    const responder = remitente.responderA
        || (responderA && credenciales.correoValido(responderA) ? responderA : undefined);

    try {
        const info = await transportador(config).sendMail({
            from: config.nombreRemitente
                ? { name: config.nombreRemitente, address: remitente.from }
                : remitente.from,
            to: destinos.join(', '),
            replyTo: responder,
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
