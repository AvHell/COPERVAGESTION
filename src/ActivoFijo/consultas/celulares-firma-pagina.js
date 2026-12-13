/* =========================================================
   PÁGINA DE FIRMA — RUTA DONDE VIVE (FirmaCelular.html)
   ---------------------------------------------------------
   La liga que se comparte con quien firma apunta a una página
   estática publicada en un hosting. Esa ruta cambia según cómo se
   subieron los archivos —en la raíz del sitio o dentro de una
   carpeta (por ejemplo /aspx/)— y hasta hoy sólo se podía mover con
   una variable de entorno y reiniciando la app. Aquí vive en un
   archivo de configuración que el usuario cambia desde el botón
   «Página de firma» del módulo.

   No hay secretos en este archivo (es una URL pública), así que se
   guarda en texto plano: firma-pagina.json dentro de userData. Se
   sigue el patrón de src/js/correo/credenciales-smtp.js, pero sin
   cifrar porque aquí no hay contraseña que proteger.

   Orden de resolución de `leer()`:
     1. Variables de entorno (CELULARES_FIRMA_BASE / _PAGINA)
     2. Archivo firma-pagina.json
     3. Valores por omisión (raíz del sitio, tal como se publica hoy)
   ========================================================= */
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { app } = require('electron');

const ARCHIVO = 'firma-pagina.json';
const VERSION_FORMATO = 1;

/* Sitio del cliente. `pagina` es relativa a la raíz: se puede dejar
   vacía si `base` ya trae la página completa (.html). */
const DEFECTOS = {
    base: 'https://copervaservicios.bsite.net/',
    pagina: 'FirmaCelular.html'
};

/* Nombre del archivo de la API. */
const ARCHIVO_HANDLER = 'firma.aspx';

/* Ruta de la API, relativa a `base`.
   Se publica en la RAÍZ del sitio: el .zip se descomprime ahí y queda
   /FirmaCelular.html, /css/firma-celular.css, /js/firma-celular.js y
   /firma.aspx. Es el MISMO valor que la constante SERVICIO de
   pagina-firma/sitio/js/firma-celular.js: si algún día mueves firma.aspx,
   cambia los dos (aquí y allí) y nada más.

   ¿Por qué .aspx y no .ashx? Porque en este hosting una página .aspx se
   ejecuta (probado con /prueba.aspx) y los handlers .ashx devolvían HTTP 500
   sin cuerpo. La versión .ashx se borró del paquete: no hay plan B por esa
   vía. */
const RUTA_HANDLER = 'firma.aspx';

/* Token de prueba: un GUID con formato válido que no existe en la base.
   Sirve para comprobar que el handler responde (JSON) sin firmar nada. */
const TOKEN_PRUEBA = '00000000-0000-0000-0000-000000000000';

function obtenerRuta() {
    return path.join(app.getPath('userData'), ARCHIVO);
}

function texto(valor) {
    return String(valor === undefined || valor === null ? '' : valor).trim();
}

/* Quita la diagonal final pero conserva el esquema: 'https://x/' → 'https://x'. */
function sinDiagonal(valor) {
    return String(valor || '').replace(/\/+$/, '');
}

/**
 * Normaliza y valida la ruta de la página de firma.
 * Se aceptan tres formas, igual que antes en celulares.js:
 *   1. raíz + página     base = https://sitio/   pagina = FirmaCelular.html
 *   2. página completa   base = https://sitio/FirmaCelular.html  (pagina vacía)
 *   3. carpeta + página  base = https://sitio/   pagina = <carpeta>/FirmaCelular.html
 */
function normalizar(datos = {}) {
    const base = sinDiagonal(texto(datos.base) || DEFECTOS.base);
    let pagina = texto(datos.pagina).replace(/^\/+/, '');

    if (!/^https?:\/\/[^\s/?#]+/i.test(base)) {
        throw new Error('El sitio debe empezar con http:// o https:// y llevar un dominio.');
    }
    if (/[?#]/.test(base)) {
        throw new Error('El sitio no debe llevar "?" ni "#": eso lo arma la aplicación.');
    }

    /* Si la base ya termina en la página, no se le pega otra. */
    const baseEsPagina = /\.html?$/i.test(base);
    if (!baseEsPagina && !pagina) {
        throw new Error('Escribe el nombre del archivo de la página (por ejemplo FirmaCelular.html).');
    }
    if (!baseEsPagina && !/\.html?$/i.test(pagina)) {
        throw new Error('La página debe terminar en .html (por ejemplo FirmaCelular.html).');
    }
    if (/[?#]/.test(pagina) || pagina.includes('..')) {
        throw new Error('La ruta de la página no puede llevar "?", "#" ni "..".');
    }
    if (baseEsPagina) pagina = '';

    if (base.length > 500 || pagina.length > 300) {
        throw new Error('La ruta de la página es demasiado larga.');
    }

    return { base, pagina };
}

/** Ruta de la página (sin token). */
function componerPagina(config) {
    const cfg = config || leer();
    const base = sinDiagonal(cfg.base);
    const pagina = texto(cfg.pagina).replace(/^\/+/, '');
    if (!pagina || /\.html?$/i.test(base)) return base;
    return `${base}/${pagina}`;
}

/**
 * URL del handler: `base` + RUTA_HANDLER.
 * Antes se tomaba la carpeta de la página; ahora la ruta es absoluta desde la
 * raíz del sitio, así que NO depende de dónde se publicó FirmaCelular.html.
 */
function urlHandler(config) {
    const cfg = config || leer();
    let base = sinDiagonal(cfg.base);
    /* Forma 2: si la base ya es la página completa, se le quita el archivo y
       queda su carpeta (que dentro del sitio es la raíz configurada). */
    if (/\.html?$/i.test(base)) {
        const corte = base.lastIndexOf('/');
        if (corte > 0) base = base.slice(0, corte);
    }
    return `${base}/${RUTA_HANDLER}`;
}

/** Liga que se comparte con quien firma. */
function ligaConToken(token, config) {
    const pagina = componerPagina(config);
    return `${pagina}?token=${encodeURIComponent(String(token || ''))}`;
}

function leerArchivo() {
    const ruta = obtenerRuta();
    if (!fs.existsSync(ruta)) return null;
    try {
        const contenido = JSON.parse(fs.readFileSync(ruta, 'utf8'));
        if (!contenido || contenido.version !== VERSION_FORMATO || !contenido.config) return null;
        return normalizar(contenido.config);
    } catch (_) {
        /* Un archivo corrupto no debe dejar la app sin liga: se ignoran
           sus valores y se usan los de por omisión. */
        return null;
    }
}

/**
 * Configuración vigente.
 * @returns {{ base: string, pagina: string, origen: 'entorno'|'archivo'|'defecto' }}
 */
function leer() {
    const delArchivo = leerArchivo();
    const envBase = texto(process.env.CELULARES_FIRMA_BASE);
    const envPagina = texto(process.env.CELULARES_FIRMA_PAGINA);

    const base = envBase || (delArchivo && delArchivo.base) || DEFECTOS.base;
    const pagina = envPagina || (delArchivo && delArchivo.pagina) || DEFECTOS.pagina;

    let origen = 'defecto';
    if (envBase || envPagina) origen = 'entorno';
    else if (delArchivo) origen = 'archivo';

    try {
        return { ...normalizar({ base, pagina }), origen };
    } catch (_) {
        /* Si lo configurado quedó inválido no se rompe la liga: se cae a
           los valores por omisión para que la app siga funcionando. */
        return { ...normalizar(DEFECTOS), origen };
    }
}

/** Guarda la ruta. Devuelve lo guardado (ya normalizado). */
function guardar(datos = {}) {
    const config = normalizar(datos);
    const destino = obtenerRuta();
    const temporal = `${destino}.tmp`;
    const contenido = JSON.stringify({ version: VERSION_FORMATO, config }, null, 2);

    try {
        fs.writeFileSync(temporal, contenido, { encoding: 'utf8', mode: 0o600 });
        fs.renameSync(temporal, destino);
    } catch (error) {
        if (fs.existsSync(temporal)) {
            try { fs.unlinkSync(temporal); } catch (_) { /* nada que borrar */ }
        }
        throw new Error(`No se pudo guardar la ruta de la página de firma: ${error.message}`);
    }
    return config;
}

function eliminar() {
    const ruta = obtenerRuta();
    if (fs.existsSync(ruta)) fs.unlinkSync(ruta);
    const temporal = `${ruta}.tmp`;
    if (fs.existsSync(temporal)) fs.unlinkSync(temporal);
}

/* GET sencillo con límite de tiempo. Devuelve el cuerpo (recortado) y el
   estado HTTP, sin lanzar: la comprobación debe informar, no romper. */
function pedir(url, timeoutMs = 10000) {
    return new Promise(resolve => {
        let destino = null;
        try {
            destino = new URL(url);
        } catch (_) {
            return resolve({ ok: false, status: 0, cuerpo: '', error: 'La ruta no es una URL válida.' });
        }

        const lib = destino.protocol === 'https:' ? https : http;
        let terminado = false;
        const cerrar = datos => {
            if (terminado) return;
            terminado = true;
            resolve(datos);
        };

        const solicitud = lib.request(destino, {
            method: 'GET',
            headers: {
                'User-Agent': 'InventarioEquipos/1.0 (+comprobacion de la pagina de firma)',
                'Accept': 'application/json, text/html;q=0.9, */*;q=0.8'
            }
        }, respuesta => {
            const partes = [];
            let bytes = 0;
            respuesta.on('data', trozo => {
                bytes += trozo.length;
                /* Basta con leer el principio: el JSON del handler es corto y,
                   si es una página de error, no se quiere bajar entera. */
                if (bytes <= 16 * 1024) partes.push(trozo);
                if (bytes > 16 * 1024) respuesta.destroy();
            });
            respuesta.on('end', () => cerrar({
                ok: true,
                status: Number(respuesta.statusCode) || 0,
                cuerpo: Buffer.concat(partes).toString('utf8'),
                url: destino.href
            }));
            respuesta.on('error', error => cerrar({
                ok: false, status: Number(respuesta.statusCode) || 0, cuerpo: '', error: error.message
            }));
        });

        solicitud.setTimeout(timeoutMs, () => {
            solicitud.destroy();
            cerrar({
                ok: false, status: 0, cuerpo: '',
                error: `No respondió en ${Math.round(timeoutMs / 1000)} segundos.`
            });
        });
        solicitud.on('error', error => cerrar({ ok: false, status: 0, cuerpo: '', error: error.message }));
        solicitud.end();
    });
}

/* Esqueleto de la cadena de conexión armado con los MISMOS datos que ya usa
   la aplicación (servidor, puerto, base y usuario), para que nadie tenga que
   averiguarlos ni escribirlos a mano. La contraseña NO sale nunca: en su
   lugar va el texto LA_CLAVE_DE_LA_APP. Si la app todavía no tiene
   credenciales guardadas, se devuelve el ejemplo genérico. */
function cadenaDeEjemplo() {
    try {
        const { crearConfig } = require('../../js/db/conexion');
        const cfg = crearConfig();
        if (cfg && cfg.server && cfg.database && cfg.user) {
            const servidor = cfg.port ? `${cfg.server},${cfg.port}` : cfg.server;
            return `"Server=${servidor};Database=${cfg.database};User Id=${cfg.user};`
                + 'Password=LA_CLAVE_DE_LA_APP;Connect Timeout=15;"';
        }
    } catch (_) {
        /* sin credenciales: se usa el ejemplo genérico de abajo */
    }
    return '"Server=SERVIDOR,PUERTO;Database=copervaservicios_;User Id=copervaservicios_;'
        + 'Password=LA_CLAVE;Connect Timeout=15;"';
}

function mensajeSinConfigurar() {
    return 'La API corre, pero le falta la cadena de conexión a SQL Server. '
        + `Abre ${RUTA_HANDLER}, pega esto entre las comillas de CADENA_DIRECTA `
        + `y vuelve a subir el archivo: ${cadenaDeEjemplo()}`;
}

/* Motivos que puede devolver firma.aspx, explicados en español. */
const MOTIVOS = {
    TOKEN_INVALIDO: 'La API corre y contestó "token inválido" (es lo esperado con el token de prueba).',
    NO_EXISTE: 'La API corre y contestó "solicitud no encontrada" (es lo esperado con el token de prueba).',
    NO_ENCONTRADO: 'La API corre y contestó "solicitud no encontrada" (es lo esperado con el token de prueba).',
    NO_INSTALADO: 'La API corre, pero faltan las tablas de firmas en la base.',
    ERROR_INTERNO: 'La API corre, pero falló al conectar o consultar la base.'
};

function interpretarHandler(respuesta) {
    if (!respuesta.ok && !respuesta.status) {
        return { estado: 'sin_respuesta', mensaje: `No se pudo conectar con ${RUTA_HANDLER}: ${respuesta.error || 'sin detalle'}` };
    }

    const status = respuesta.status;
    const cuerpo = String(respuesta.cuerpo || '').trim();
    let datos = null;
    if (cuerpo.startsWith('{')) {
        try { datos = JSON.parse(cuerpo); } catch (_) { datos = null; }
    }

    if (datos && typeof datos === 'object') {
        const motivo = texto(datos.motivo).toUpperCase();
        if (datos.ok === true) {
            return { estado: 'ok', status, motivo, mensaje: `${RUTA_HANDLER} responde y puede leer la base.` };
        }
        if (motivo === 'SIN_CONFIGURAR' || motivo === 'NO_INSTALADO' || motivo === 'ERROR_INTERNO') {
            return {
                estado: 'falla', status, motivo,
                mensaje: motivo === 'SIN_CONFIGURAR'
                    ? mensajeSinConfigurar()
                    : (MOTIVOS[motivo] || texto(datos.mensaje) || 'La API reportó un problema.')
            };
        }
        return {
            estado: 'ok', status, motivo,
            mensaje: (MOTIVOS[motivo] || texto(datos.mensaje)) || `${RUTA_HANDLER} responde correctamente.`
        };
    }

    if (status === 404) {
        return {
            estado: 'falta', status, motivo: 'NO_ESTA',
            mensaje: `No hay ningún archivo en /${RUTA_HANDLER}. La página sí cargó, pero la API no está en esa ruta.`
        };
    }
    if (status >= 500) {
        /* La API siempre contesta JSON (aunque falle), así que un 5xx sin
           JSON quiere decir que el archivo nunca llegó a ejecutarse: lo cortó
           IIS antes (aplicación ASP.NET detenida, versión de .NET del panel o
           error de compilación). No es la ruta: la ruta ya se comprobó con la
           página, que sí respondió. */
        return {
            estado: 'falla', status, motivo: 'HTTP_500',
            mensaje: `${RUTA_HANDLER} no llegó a ejecutarse (HTTP ${status} sin cuerpo): `
                + 'el hosting cortó la petición antes. No es la ruta, es la aplicación '
                + 'ASP.NET del sitio (detenida, versión de .NET, un Web.config en la raíz '
                + 'o error de compilación). Abre /prueba.aspx y /' + RUTA_HANDLER + '?a=ping '
                + 'para saber cuál es. Dato para sistemas: HTTP ' + status + ' en ' + RUTA_HANDLER + '.'
        };
    }
    return {
        estado: 'falla', status, motivo: `HTTP_${status}`,
        mensaje: `${RUTA_HANDLER} contestó HTTP ${status} sin los datos esperados.`
    };
}

/**
 * Comprueba de verdad la ruta configurada: pide la página y pide el
 * handler con un token de prueba. Sirve para dejar de adivinar qué
 * error es de ruta y qué error es del hosting.
 */
async function probar(datos = null) {
    let config;
    try {
        /* Si llegan datos del formulario se prueban ESOS, antes de guardar:
           así se puede corregir la ruta sin dejar basura guardada. */
        config = datos ? normalizar(datos) : leer();
    } catch (error) {
        return { ok: false, mensaje: error.message, pagina: null, handler: null };
    }
    const urlPagina = componerPagina(config);
    const urlServicio = `${urlHandler(config)}?token=${encodeURIComponent(TOKEN_PRUEBA)}`;

    const [pagina, handler] = await Promise.all([
        pedir(urlPagina),
        pedir(urlServicio)
    ]);

    let estadoPagina;
    if (!pagina.ok && !pagina.status) {
        estadoPagina = {
            estado: 'sin_respuesta', status: 0,
            mensaje: `No se pudo abrir la página: ${pagina.error || 'sin detalle'}`
        };
    } else if (pagina.status === 200) {
        estadoPagina = { estado: 'ok', status: 200, mensaje: 'La página responde (HTTP 200).' };
    } else if (pagina.status === 404) {
        estadoPagina = {
            estado: 'falta', status: 404,
            mensaje: 'No hay ninguna página en esa ruta. Revisa en qué carpeta subiste FirmaCelular.html.'
        };
    } else {
        estadoPagina = {
            estado: 'falla', status: pagina.status,
            mensaje: `La página contestó HTTP ${pagina.status}.`
        };
    }

    const estadoHandler = interpretarHandler(handler);

    /* Resumen en una línea: es lo que se le muestra al usuario. */
    let mensaje;
    if (estadoPagina.estado === 'ok' && estadoHandler.estado === 'ok') {
        mensaje = 'Todo en orden: la página y la API responden.';
    } else if (estadoPagina.estado !== 'ok') {
        mensaje = `Página: ${estadoPagina.mensaje}`;
    } else {
        mensaje = `Página: bien. API: ${estadoHandler.mensaje}`;
    }

    return {
        ok: estadoPagina.estado === 'ok' && estadoHandler.estado === 'ok',
        config,
        urlPagina,
        urlServicio,
        pagina: estadoPagina,
        handler: estadoHandler,
        mensaje
    };
}

module.exports = {
    DEFECTOS, ARCHIVO_HANDLER, RUTA_HANDLER, TOKEN_PRUEBA, MOTIVOS,
    obtenerRuta, normalizar, componerPagina, urlHandler, ligaConToken,
    leer, guardar, eliminar, probar
};
