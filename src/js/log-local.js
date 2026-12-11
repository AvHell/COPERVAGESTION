/* =========================================================
   LOG LOCAL DE LA APLICACIÓN
   ---------------------------------------------------------
   Escribe líneas en un archivo de texto dentro de la carpeta de
   datos del usuario (%APPDATA%\proyectoequipos\logs en Windows), para
   que un error visto en producción se pueda revisar después.

   Se usa desde el main process (por ejemplo el módulo de celulares
   por USB). Nunca lanza: si no se puede escribir el archivo, el error
   sólo se reporta por consola para no romper la operación del usuario.
   ========================================================= */
const fs = require('fs');
const os = require('os');
const path = require('path');

/* Misma carpeta que usan las credenciales cifradas (ver db/credenciales),
   así que no se crea un directorio nuevo en la raíz del usuario. */
function carpetaLogs() {
    const base = process.env.APPDATA
        || process.env.XDG_CONFIG_HOME
        || path.join(os.homedir(), '.config');
    return path.join(base, 'proyectoequipos', 'logs');
}

function fechaISO() {
    /* Hora local del equipo, en formato legible y ordenable. */
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
        `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Agrega una línea al log de un módulo.
 *
 * @param {string} archivo   Nombre del archivo, p. ej. 'celulares-adb.log'.
 * @param {string} nivel     'INFO' | 'WARN' | 'ERROR'.
 * @param {string} mensaje   Texto principal (sin saltos de línea).
 * @param {object} [extra]   Datos adicionales serializables.
 */
function registrar(archivo, nivel, mensaje, extra = null) {
    const linea = `[${fechaISO()}] [${nivel}] ${String(mensaje ?? '').replace(/\s+/g, ' ')}` +
        (extra ? ` | ${serializar(extra)}` : '');

    /* La consola siempre, porque en desarrollo es lo primero que se mira. */
    if (nivel === 'ERROR') console.error(`[Log] ${linea}`);
    else if (nivel === 'WARN') console.warn(`[Log] ${linea}`);
    else console.log(`[Log] ${linea}`);

    try {
        const carpeta = carpetaLogs();
        fs.mkdirSync(carpeta, { recursive: true });
        const destino = path.join(carpeta, archivo);
        /* Rotación simple: si el archivo pasa de 2 MB se reinicia. */
        try {
            const st = fs.statSync(destino);
            if (st.size > 2 * 1024 * 1024) fs.writeFileSync(destino, '');
        } catch (_) { /* el archivo aún no existe */ }
        fs.appendFileSync(destino, linea + os.EOL, 'utf8');
        return destino;
    } catch (err) {
        console.error('[Log] No se pudo escribir el archivo de log:', err.message);
        return null;
    }
}

/* Convierte los datos extra en una sola línea: los objetos (incluido Error)
   se serializan a JSON acotado para que el log siga siendo legible. */
function serializar(valor) {
    if (valor instanceof Error) {
        return JSON.stringify({ mensaje: valor.message, codigo: valor.code, sql: valor.number })
            .slice(0, 900);
    }
    try {
        return JSON.stringify(valor).slice(0, 900);
    } catch (_) {
        return String(valor).slice(0, 900);
    }
}

const info  = (archivo, mensaje, extra) => registrar(archivo, 'INFO',  mensaje, extra);
const warn  = (archivo, mensaje, extra) => registrar(archivo, 'WARN',  mensaje, extra);
const error = (archivo, mensaje, extra) => registrar(archivo, 'ERROR', mensaje, extra);

module.exports = { registrar, info, warn, error, carpetaLogs };
