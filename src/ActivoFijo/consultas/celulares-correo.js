/* =========================================================
   CORREO DE LA FIRMA DIGITAL
   ---------------------------------------------------------
   Manda por correo la liga de firma de la responsiva y deja
   constancia en la base.

   Quién escribe qué:
     · Aquí se lee la solicitud (SELECT) y se actualiza SÓLO la
       fila de la solicitud con los datos del envío.
     · El estado de la firma (Pendiente → Firmada) lo cambia la
       página externa, nunca este módulo.
     · La firma NO se invalida al reenviar el correo: la liga es
       la misma y sigue viva mientras esté 'Pendiente'.

   Columnas de seguimiento (scripts/celulares-correo-firma.sql):
     CelularesFirmas.CorreoEnvio    → a quién se le mandó por última vez
     CelularesFirmas.FechaEnvio     → cuándo
     CelularesFirmas.EnviosCorreo   → cuántas veces
   Si la migración no está aplicada el envío funciona igual: sólo
   no queda el rastro en la tabla (queda en el historial).
   ========================================================= */
const { getPool, sql } = require('../../js/db/conexion');
const smtp = require('../../js/correo/smtp');
const { correoValido } = require('../../js/correo/credenciales-smtp');
const { ligaFirma, alinearLigasFirma } = require('./celulares');

const TABLA_FIRMAS = 'CelularesFirmas';
const TABLA_HIST   = 'CelularesHistorial';
const AHORA_MEXICO = 'DATEADD(HOUR, -6, SYSUTCDATETIME())';
const MAX_DESTINATARIOS = 5;

/* ¿Ya existe la columna de seguimiento? Se pregunta una vez por proceso;
   mientras la respuesta sea "no" se vuelve a preguntar, para que baste con
   correr el script sin reiniciar la aplicación. */
let _columnasCorreo = null;
async function columnasDeCorreo(pool) {
    if (_columnasCorreo === true) return true;
    try {
        const r = await pool.request().query(`
            SELECT CASE WHEN COL_LENGTH(N'dbo.${TABLA_FIRMAS}', N'CorreoEnvio') IS NULL
                        THEN 0 ELSE 1 END AS Tiene`);
        _columnasCorreo = Boolean(r.recordset[0] && r.recordset[0].Tiene);
    } catch (_) {
        _columnasCorreo = false;
    }
    return _columnasCorreo;
}

function escapar(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function texto(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
}

/* Mismo criterio que celulares.js (Nombre + Apellido, con NombreUsuario
   de respaldo) para que la bitácora muestre el mismo nombre. */
async function nombreUsuarioSistema(pool, idUsuario) {
    if (!idUsuario) return null;
    try {
        const u = await pool.request()
            .input('IdUsuario', sql.Int, idUsuario)
            .query(`SELECT TOP 1
                        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.Nombres, ' ', u.Apellidos))), ''),
                                 u.NombreUsuario) AS Nombre
                    FROM dbo.Usuarios u WHERE u.IdUsuario = @IdUsuario`);
        return u.recordset[0]?.Nombre ?? null;
    } catch (_) {
        /* El esquema de Usuarios no es de este módulo: si cambia, el
           historial se guarda igual con el usuario en NULL. */
        return null;
    }
}

/* Liga que va DENTRO DEL CORREO.
   Se arma SIEMPRE con el token y la ruta VIGENTE (ligaFirma), nunca con
   CelularesFirmas.UrlFirma: esa columna guarda la liga de cuando se creó la
   solicitud y, si la página se movió de carpeta, el correo salía con una
   liga muerta (HTTP 404 en el teléfono de quien iba a firmar). El token es
   el dato que no cambia; la ruta se resuelve al enviar.
   Si por lo que sea no hubiera token, se usa lo guardado como último
   recurso, y si tampoco hay, la ruta base configurada. */
function ligaDe(fila) {
    const token = texto(fila.Token);
    if (token) {
        try {
            return ligaFirma(token);
        } catch (_) {
            /* ligaFirma ya cae a los valores por omisión; si ni así, sigue. */
        }
    }
    const guardada = texto(fila.UrlFirma);
    if (/^https?:\/\//i.test(guardada)) return guardada;
    return ligaFirma(token);
}

/* Primera parte fija del asunto: identifica el buzón de TI en la bandeja. */
const ASUNTO_BASE = 'TI CELULARES';

function asuntoDe(fila) {
    const equipo = texto(fila.NombreTelefono) || texto(fila.NoTelefono) || 'tu equipo';
    return `${ASUNTO_BASE} · Firma pendiente: responsiva de ${equipo}`;
}

function cuerpoDe(fila) {
    const liga = ligaDe(fila);
    const equipo = texto(fila.NombreTelefono) || texto(fila.NoTelefono) || 'Teléfono';
    const responsable = texto(fila.UsuarioAsignado) || texto(fila.NombreFirmante) || '';
    const modelo = [texto(fila.Marca), texto(fila.Modelo)].filter(Boolean).join(' ');
    const version = fila.NumeroVersion ? `Versión ${fila.NumeroVersion}` : '';

    const filas = [
        ['Teléfono',        equipo],
        ['Responsable',     responsable],
        ['Marca y modelo',  modelo],
        ['Cartera',         texto(fila.Cartera)],
        ['Responsiva',      version]
    ].filter(([, valor]) => valor);

    const detalleHtml = filas.map(([etiqueta, valor]) => `
        <tr>
            <td style="padding:6px 0;color:#64748b;font:14px Arial,sans-serif;">${escapar(etiqueta)}</td>
            <td style="padding:6px 0;color:#0f172a;font:bold 14px Arial,sans-serif;">${escapar(valor)}</td>
        </tr>`).join('');

    const detalleTexto = filas.map(([etiqueta, valor]) => `${etiqueta}: ${valor}`).join('\n');

    const textoPlano = [
        'Firma de responsiva',
        '',
        `Hola${responsable ? ' ' + responsable : ''}:`,
        'Tienes pendiente firmar la responsiva del equipo que tienes asignado.',
        '',
        detalleTexto,
        '',
        'Abre esta liga para firmar:',
        liga,
        '',
        'La liga es personal y deja de funcionar cuando la responsiva se firma o se cancela la solicitud.'
    ].join('\n');

    const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px;background:#f1f5f9;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
         style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;
                border:1px solid #e2e8f0;padding:24px;">
    <tr><td>
      <p style="margin:0 0 4px;color:#2563eb;font:bold 12px Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;">
        Coperva Servicios · Inventario de celulares
      </p>
      <h1 style="margin:0 0 12px;color:#0f172a;font:bold 20px Arial,sans-serif;">Firma de responsiva</h1>
      <p style="margin:0 0 16px;color:#334155;font:14px Arial,sans-serif;">
        Hola${responsable ? ' <strong>' + escapar(responsable) + '</strong>' : ''}:
        tienes pendiente firmar la responsiva del equipo que tienes asignado.
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 20px;">
        ${detalleHtml}
      </table>
      <p style="margin:0 0 20px;text-align:center;">
        <a href="${escapar(liga)}"
           style="display:inline-block;padding:12px 22px;background:#2563eb;color:#ffffff;
                  font:bold 15px Arial,sans-serif;text-decoration:none;border-radius:8px;">
          Firmar ahora
        </a>
      </p>
      <p style="margin:0 0 6px;color:#64748b;font:12px Arial,sans-serif;">
        Si el botón no abre, copia y pega esta liga en el navegador:
      </p>
      <p style="margin:0 0 16px;word-break:break-all;color:#0f172a;font:12px Consolas,monospace;">
        ${escapar(liga)}
      </p>
      <p style="margin:0;color:#94a3b8;font:12px Arial,sans-serif;">
        La liga es personal. Deja de funcionar cuando la responsiva se firma
        o cuando se cancela la solicitud en el sistema.
      </p>
    </td></tr>
  </table>
</body></html>`;

    return { texto: textoPlano, html };
}

/* Estado del correo saliente para la interfaz (sin contraseña). */
function estadoCorreo() {
    return smtp.estado();
}

/* Guarda (cifrada) la configuración del correo saliente y prueba que el
   servidor responda. Si la prueba falla, la configuración NO se guarda:
   es mejor no dejar un correo a medias que descubrirlo al enviar. */
async function configurarCorreo(datos) {
    try {
        smtp.credenciales.guardar(datos || {});
    } catch (error) {
        return { ok: false, mensaje: error.message };
    }
    smtp.olvidarTransporte();

    const prueba = await smtp.verificar();
    if (!prueba.ok) {
        /* Se revierte para no dejar una configuración que no funciona. */
        try { smtp.credenciales.eliminar(); } catch (_) { /* nada que borrar */ }
        smtp.olvidarTransporte();
        return {
            ok: false,
            mensaje: `${prueba.mensaje} La configuración no se guardó.`
        };
    }
    return {
        ok: true,
        mensaje: 'Correo saliente configurado.',
        estado: smtp.estado()
    };
}

async function probarCorreo() {
    return smtp.verificar();
}

/* Lee la solicitud con lo necesario para armar el correo. */
async function leerSolicitud(pool, idFirma) {
    const r = await pool.request()
        .input('Id', sql.Int, idFirma)
        .query(`
            SELECT f.IdFirmaCelular, CONVERT(varchar(36), f.Token) AS Token,
                   f.Estado, f.UrlFirma, f.CorreoFirmante, f.NombreFirmante,
                   CONVERT(varchar(19), f.FechaSolicitud, 120) AS FechaSolicitud,
                   f.IdCelular,
                   e.NombreTelefono, e.NoTelefono, e.CorreoAsignado,
                   ma.Nombre AS Marca, mo.Nombre AS Modelo,
                   ua.Nombre AS UsuarioAsignado,
                   car.Nombre AS Cartera,
                   rv.NumeroVersion
            FROM dbo.${TABLA_FIRMAS} f
            INNER JOIN dbo.CelularesEquipos e ON e.IdCelular = f.IdCelular
            LEFT JOIN dbo.CelularesMarcas  ma ON ma.IdMarcaCelular = e.IdMarcaCelular
            LEFT JOIN dbo.CelularesModelos mo ON mo.IdModeloCelular = e.IdModeloCelular
            LEFT JOIN dbo.ActivoFijoUsuariosAsignados ua
                   ON ua.IdUsuarioAsignado = e.IdUsuarioAsignado
            LEFT JOIN dbo.ActivoFijoCarteras car ON car.IdCartera = e.IdCartera
            LEFT JOIN dbo.CelularesResponsivaVersiones rv
                   ON rv.IdVersionResponsiva = f.IdResponsivaVersion
            WHERE f.IdFirmaCelular = @Id
        `);
    return r.recordset[0] || null;
}

/**
 * Manda la liga de firma al correo indicado por el usuario del sistema.
 *
 * @param {number} idFirma          Solicitud (CelularesFirmas.IdFirmaCelular).
 * @param {string} correoDestino    Lo escribe el usuario en el diálogo.
 * @param {number} idUsuario        Quién manda el correo (para el historial).
 * @returns {Promise<{ ok: boolean, mensaje: string, correo?: string,
 *                     faltaConfigurar?: boolean }>}
 */
async function enviarFirmaPorCorreo(idFirma, correoDestino, idUsuario) {
    const id = Number(idFirma);
    if (!Number.isInteger(id) || id <= 0) {
        return { ok: false, mensaje: 'La solicitud de firma no es válida.' };
    }

    /* El destinatario SIEMPRE lo escribe una persona: no se deduce del
       catálogo ni del usuario asignado. Varias direcciones separadas por
       coma o punto y coma, máximo MAX_DESTINATARIOS. */
    const destinos = String(correoDestino || '')
        .split(/[,;]+/)
        .map(direccion => direccion.trim())
        .filter(Boolean);

    if (!destinos.length) {
        return { ok: false, mensaje: 'Escribe el correo de quien va a recibir la liga.' };
    }
    if (destinos.length > MAX_DESTINATARIOS) {
        return { ok: false, mensaje: `Máximo ${MAX_DESTINATARIOS} destinatarios por envío.` };
    }
    const invalidos = destinos.filter(direccion => !correoValido(direccion));
    if (invalidos.length) {
        return { ok: false, mensaje: `Estas direcciones no son válidas: ${invalidos.join(', ')}.` };
    }

    try {
        const pool = await getPool();
        const fila = await leerSolicitud(pool, id);
        if (!fila) return { ok: false, mensaje: 'La solicitud de firma ya no existe.' };
        if (fila.Estado !== 'Pendiente') {
            return {
                ok: false,
                mensaje: `La solicitud ya está "${fila.Estado}": no hace falta mandarla.`
            };
        }

        /* Antes de armar el correo se recalcula la liga con la ruta vigente y
           se deja corregida en la fila (misma función que usa el listado).
           Así lo que se envía y lo que abre el botón «Abrir liga» son la
           misma URL, aunque la solicitud se haya creado cuando la página
           estaba en otra carpeta. Si el UPDATE no se pudiera hacer, el correo
           sale igual: ligaDe() no depende de la columna guardada. */
        await alinearLigasFirma(pool, [fila]);

        const envio = await smtp.enviar({
            para: destinos,
            asunto: asuntoDe(fila),
            ...cuerpoDe(fila)
        });
        if (!envio.ok) {
            return {
                ok: false,
                faltaConfigurar: envio.faltaConfigurar === true,
                mensaje: envio.mensaje
            };
        }

        const correo = destinos.join(', ');

        /* Rastro en la solicitud (si la migración está aplicada). */
        if (await columnasDeCorreo(pool)) {
            await pool.request()
                .input('Id',     sql.Int,           id)
                .input('Correo', sql.NVarChar(400), correo)
                .query(`
                    UPDATE dbo.${TABLA_FIRMAS}
                       SET CorreoEnvio   = @Correo,
                           FechaEnvio    = ${AHORA_MEXICO},
                           EnviosCorreo  = ISNULL(EnviosCorreo, 0) + 1
                     WHERE IdFirmaCelular = @Id
                `);
        }

        /* Bitácora del teléfono: misma forma que el resto del módulo. */
        try {
            const nombre = await nombreUsuarioSistema(pool, idUsuario);
            await pool.request()
                .input('IdCelular', sql.Int,           fila.IdCelular)
                .input('IdUsuario', sql.Int,           idUsuario ?? null)
                .input('Usuario',   sql.NVarChar(150), nombre)
                .input('Valor',     sql.NVarChar(400), correo)
                .query(`
                    INSERT INTO dbo.${TABLA_HIST}
                        (IdCelular, Fecha, IdUsuario, Usuario, Campo, ValorDespues)
                    VALUES (@IdCelular, ${AHORA_MEXICO}, @IdUsuario, @Usuario,
                            N'Liga de firma enviada por correo', @Valor)
                `);
        } catch (_) {
            /* El correo ya salió: un fallo de bitácora no lo convierte en error. */
        }

        return {
            ok: true,
            correo,
            mensaje: destinos.length === 1
                ? `Liga enviada a ${correo}.`
                : `Liga enviada a ${destinos.length} destinatarios.`
        };
    } catch (error) {
        return { ok: false, mensaje: 'No se pudo enviar el correo: ' + error.message };
    }
}

module.exports = {
    enviarFirmaPorCorreo, estadoCorreo, configurarCorreo, probarCorreo,
    columnasDeCorreo
};
