/* =========================================================
   MÓDULO CELULARES — LAYOUT DE LA RESPONSIVA EN PDF
   ---------------------------------------------------------
   Este archivo ES el layout de la nueva responsiva. Se dibuja
   completo con pdf-lib (sin plantilla AcroForm) para poder
   incluir la tabla de "Historial de cambios", que un formulario
   plano no puede crecer.

   Zona del logo: recuadro superior izquierdo. La imagen llega en
   `datos.logo` (Buffer PNG o JPEG) y se incrusta respetando su
   proporción; si no llega —o el formato no sirve— queda el
   recuadro guía con el texto "LOGOTIPO". pdf-lib no acepta .ico
   ni .svg.

   Formato: A4 vertical · márgenes de 40 pt
   ========================================================= */
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const A4 = { ancho: 595.28, alto: 841.89 };
const MARGEN = 40;

const COLOR = {
    texto:      rgb(0.13, 0.13, 0.13),
    suave:      rgb(0.42, 0.42, 0.42),
    oliva:      rgb(0.43, 0.48, 0.36),
    linea:      rgb(0.82, 0.82, 0.78),
    bandaSuave: rgb(0.96, 0.96, 0.93),
    blanco:     rgb(1, 1, 1)
};

/* ---------- utilidades de formato ---------- */

/* Las fechas del módulo ya vienen en hora de México. Las de tipo DATE
   llegan como 'YYYY-MM-DD': se leen con expresión regular para que
   `new Date()` no las interprete como UTC y recorra un día. */
function partesFecha(valor) {
    if (valor === null || valor === undefined || valor === '') return null;

    if (typeof valor === 'string') {
        const m = valor.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
        if (m) {
            return { anio: m[1], mes: m[2], dia: m[3], hh: m[4], mm: m[5] };
        }
    }

    const d = valor instanceof Date ? valor : new Date(valor);
    if (isNaN(d.getTime())) return null;
    const p = n => String(n).padStart(2, '0');
    return {
        anio: String(d.getFullYear()),
        mes:  p(d.getMonth() + 1),
        dia:  p(d.getDate()),
        hh:   p(d.getHours()),
        mm:   p(d.getMinutes())
    };
}

/* 25/11/2025 */
function fechaLarga(valor) {
    const p = partesFecha(valor);
    return p ? `${p.dia}/${p.mes}/${p.anio}` : '—';
}

/* 25/11/2025 14:30 */
function fechaHoraLarga(valor = new Date()) {
    const p = partesFecha(valor);
    if (!p) return '—';
    return `${p.dia}/${p.mes}/${p.anio} ${p.hh ?? '00'}:${p.mm ?? '00'}`;
}

function textoONa(valor) {
    if (valor === null || valor === undefined) return '—';
    const t = String(valor).trim();
    return t === '' ? '—' : t;
}

function siNo(valor) {
    return valor ? 'Sí' : 'No';
}

/* Corta un texto en líneas que caben en `ancho` con la fuente dada. */
function partirTexto(texto, fuente, tamano, ancho) {
    const palabras = String(texto ?? '').split(/\s+/).filter(Boolean);
    const lineas = [];
    let actual = '';
    for (const palabra of palabras) {
        const prueba = actual ? `${actual} ${palabra}` : palabra;
        if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho) {
            actual = prueba;
        } else {
            if (actual) lineas.push(actual);
            actual = palabra;
        }
    }
    if (actual) lineas.push(actual);
    return lineas.length ? lineas : [''];
}

/* ---------- logo ---------- */

/* pdf-lib sólo sabe leer PNG y JPEG: se detecta por los bytes mágicos,
   así no importa cómo se llame el archivo. */
function esPNG(bytes) {
    return bytes.length > 8 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

function esJPEG(bytes) {
    return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/* Dibuja el logo dentro de la caja dada, centrado y sin deformarlo.
   Devuelve true si logró incrustarlo; false deja el recuadro guía. */
async function incrustarLogo(pagina, pdf, logo, caja) {
    const bytes = logo instanceof Uint8Array ? logo : null;
    if (!bytes || (esPNG(bytes) === false && esJPEG(bytes) === false)) return false;

    let imagen = null;
    try {
        imagen = esPNG(bytes) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    } catch (err) {
        console.warn('[PDF celular] No se pudo incrustar el logo:', err.message);
        return false;
    }
    if (!imagen) return false;

    const escala = Math.min(caja.width / imagen.width, caja.height / imagen.height);
    const ancho  = imagen.width * escala;
    const alto   = imagen.height * escala;

    pagina.drawImage(imagen, {
        x: caja.x + (caja.width - ancho) / 2,
        y: caja.y + (caja.height - alto) / 2,
        width: ancho,
        height: alto
    });
    return true;
}

/* =========================================================
   GENERAR
   datos = { equipo, cambios, generadoPor, logo }
   `logo` es opcional: Buffer PNG/JPEG del logotipo.
   ========================================================= */
async function generarPDFResponsivaCelular(datos) {
    const { equipo = {}, cambios = [], generadoPor = null, logo = null } = datos || {};

    const pdf = await PDFDocument.create();
    pdf.setTitle(`Responsiva de celular - ${equipo.NombreTelefono || equipo.NoTelefono || ''}`);
    pdf.setAuthor('Coperva Servicios');
    pdf.setCreator('Módulo de Celulares');

    const normal = await pdf.embedFont(StandardFonts.Helvetica);
    const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);

    const anchoUtil = A4.ancho - MARGEN * 2;

    let pagina = pdf.addPage([A4.ancho, A4.alto]);
    let y = A4.alto - MARGEN;

    const nuevaPagina = () => {
        pagina = pdf.addPage([A4.ancho, A4.alto]);
        y = A4.alto - MARGEN;
        /* Pies de página se agregan al final sobre cada hoja. */
    };

    const asegurarEspacio = (alto) => {
        if (y - alto < MARGEN + 40) nuevaPagina();
    };

    const escribir = (texto, { x = MARGEN, tamano = 9, fuente = normal, color = COLOR.texto } = {}) => {
        pagina.drawText(String(texto ?? ''), { x, y, size: tamano, font: fuente, color });
    };

    /* ---------------------------------------------------------
       ENCABEZADO: hueco para el logo + título
       --------------------------------------------------------- */
    const ALTO_LOGO = 52;
    const ANCHO_LOGO = 110;
    const cajaLogo = { x: MARGEN, y: y - ALTO_LOGO, width: ANCHO_LOGO, height: ALTO_LOGO };

    /* Recuadro guía: sólo se queda si no hubo logo que incrustar. */
    const dibujarRecuadroLogo = () => {
        pagina.drawRectangle({
            ...cajaLogo,
            borderColor: COLOR.linea,
            borderWidth: 1,
            color: COLOR.blanco
        });
        pagina.drawText('LOGOTIPO', {
            x: MARGEN + 8,
            y: y - ALTO_LOGO + ALTO_LOGO / 2 - 3,
            size: 8,
            font: normal,
            color: COLOR.suave
        });
    };

    if (!(await incrustarLogo(pagina, pdf, logo, cajaLogo))) dibujarRecuadroLogo();

    const titulo = 'Responsiva de Asignación de Teléfono Celular';
    const tamTitulo = 14;
    pagina.drawText(titulo, {
        x: MARGEN + ANCHO_LOGO + 16,
        y: y - 18,
        size: tamTitulo,
        font: negrita,
        color: COLOR.texto
    });

    const subtitulo = `Generado el ${fechaHoraLarga(new Date())}` +
        (generadoPor ? ` por ${generadoPor}` : '');
    pagina.drawText(subtitulo, {
        x: MARGEN + ANCHO_LOGO + 16,
        y: y - 34,
        size: 8,
        font: normal,
        color: COLOR.suave
    });

    y -= ALTO_LOGO + 18;

    /* ---------------------------------------------------------
       SECCIONES DE DATOS EN DOS COLUMNAS
       --------------------------------------------------------- */
    const tituloSeccion = (texto) => {
        asegurarEspacio(30);
        pagina.drawRectangle({
            x: MARGEN, y: y - 16, width: anchoUtil, height: 16,
            color: COLOR.bandaSuave
        });
        pagina.drawText(texto, {
            x: MARGEN + 6, y: y - 12, size: 9, font: negrita, color: COLOR.oliva
        });
        y -= 22;
    };

    /* pares = [[etiqueta, valor], ...] */
    const bloqueDatos = (pares) => {
        const anchoEtiqueta = 120;
        const anchoValor = anchoUtil - anchoEtiqueta - 10;
        for (const [etiqueta, valor] of pares) {
            const lineas = partirTexto(textoONa(valor), normal, 9, anchoValor);
            const altoFila = Math.max(14, lineas.length * 11 + 3);
            asegurarEspacio(altoFila);

            pagina.drawText(etiqueta, {
                x: MARGEN + 6, y: y - 9, size: 8.5, font: negrita, color: COLOR.suave
            });
            lineas.forEach((linea, i) => {
                pagina.drawText(linea, {
                    x: MARGEN + anchoEtiqueta,
                    y: y - 9 - i * 11,
                    size: 9,
                    font: normal,
                    color: COLOR.texto
                });
            });

            y -= altoFila;
            pagina.drawLine({
                start: { x: MARGEN + 6, y: y + 3 },
                end:   { x: MARGEN + anchoUtil - 6, y: y + 3 },
                thickness: 0.5,
                color: COLOR.linea
            });
            y -= 4;
        }
        y -= 8;
    };

    tituloSeccion('Datos del equipo');
    bloqueDatos([
        ['Nombre del teléfono', equipo.NombreTelefono],
        ['Número',              equipo.NoTelefono],
        ['Marca',               equipo.Marca],
        ['IMEI 1',              equipo.IMEI1],
        ['IMEI 2',              equipo.IMEI2],
        ['Compañía',            equipo.Compania]
    ]);

    tituloSeccion('Datos de asignación');
    bloqueDatos([
        ['Usuario asignado',    equipo.UsuarioAsignado],
        ['Puesto',              equipo.Puesto],
        ['Correo asignado',     equipo.CorreoAsignado],
        ['Cartera',             equipo.Cartera],
        ['Coordinador',         equipo.Coordinador],
        ['Gerente',             equipo.Gerente],
        ['Fecha de asignación', equipo.FechaAsignacion ? fechaLarga(equipo.FechaAsignacion) : '—'],
        ['Respaldo WhatsApp',   siNo(equipo.RespaldoWA)],
        ['Línea nueva',         siNo(equipo.LineaNueva)],
        ['Observaciones',       equipo.Observaciones]
    ]);

    /* ---------------------------------------------------------
       DECLARACIÓN
       --------------------------------------------------------- */
    tituloSeccion('Declaración de responsabilidad');
    const declaracion =
        `Yo, ${textoONa(equipo.UsuarioAsignado)}, reconozco haber recibido la línea telefónica ` +
        'descrita en este documento, así como el acceso a la cuenta de WhatsApp asociada. Me ' +
        'comprometo a utilizar tanto la línea telefónica como la cuenta de WhatsApp única y ' +
        'exclusivamente para fines laborales, a resguardar la información corporativa que se ' +
        'gestione por estos medios y a notificar de inmediato al área de Sistemas ante cualquier ' +
        'incidencia, pérdida, uso indebido o sospecha de vulneración de la información.';

    for (const linea of partirTexto(declaracion, normal, 9, anchoUtil)) {
        asegurarEspacio(13);
        escribir(linea, { x: MARGEN, tamano: 9 });
        y -= 12;
    }
    y -= 10;

    /* ---------------------------------------------------------
       HISTORIAL DE CAMBIOS (tabla)
       --------------------------------------------------------- */
    tituloSeccion('Historial de cambios');

    /* "Usuario" es el nombre completo del usuario del sistema que hizo
       el movimiento (no su clave de acceso). */
    const col = {
        fecha:   { ancho: 78,  etiqueta: 'Fecha' },
        usuario: { ancho: 118, etiqueta: 'Usuario' },
        campo:   { ancho: 100, etiqueta: 'Campo' },
        antes:   { ancho: 82,  etiqueta: 'Antes' },
        despues: { ancho: 0,   etiqueta: 'Después' }
    };
    col.despues.ancho = anchoUtil - (col.fecha.ancho + col.usuario.ancho + col.campo.ancho + col.antes.ancho);

    const encabezadoTabla = () => {
        const x0 = MARGEN;
        let x = x0;
        pagina.drawRectangle({
            x: x0, y: y - 16, width: anchoUtil, height: 16, color: COLOR.oliva
        });
        for (const clave of ['fecha', 'usuario', 'campo', 'antes', 'despues']) {
            pagina.drawText(col[clave].etiqueta, {
                x: x + 4, y: y - 12, size: 8, font: negrita, color: COLOR.blanco
            });
            x += col[clave].ancho;
        }
        y -= 16;
    };

    encabezadoTabla();

    if (!cambios.length) {
        asegurarEspacio(16);
        pagina.drawText('Sin cambios registrados.', {
            x: MARGEN + 4, y: y - 11, size: 8, font: normal, color: COLOR.suave
        });
        y -= 16;
    } else {
        for (const cambio of cambios) {
            const celdas = {
                fecha:   fechaHoraLarga(cambio.Fecha),
                usuario: textoONa(cambio.Usuario),
                campo:   textoONa(cambio.Campo),
                antes:   textoONa(cambio.ValorAntes),
                despues: textoONa(cambio.ValorDespues)
            };

            /* Cada celda se parte en líneas y la fila crece según la más alta. */
            const lineas = {};
            for (const clave of Object.keys(col)) {
                lineas[clave] = partirTexto(celdas[clave], normal, 7.5, col[clave].ancho - 8);
            }
            const altoFila = Math.max(...Object.values(lineas).map(l => l.length)) * 9 + 5;

            if (y - altoFila < MARGEN + 40) {
                nuevaPagina();
                encabezadoTabla();
            }

            let x = MARGEN;
            for (const clave of Object.keys(col)) {
                lineas[clave].forEach((linea, i) => {
                    pagina.drawText(linea, {
                        x: x + 4, y: y - 10 - i * 9, size: 7.5, font: normal, color: COLOR.texto
                    });
                });
                x += col[clave].ancho;
            }

            y -= altoFila;
            pagina.drawLine({
                start: { x: MARGEN, y },
                end:   { x: MARGEN + anchoUtil, y },
                thickness: 0.5,
                color: COLOR.linea
            });
        }
    }

    /* ---------------------------------------------------------
       FIRMAS
       --------------------------------------------------------- */
    asegurarEspacio(90);
    y -= 30;

    const anchoFirma = (anchoUtil - 40) / 2;
    const firma = (x, etiqueta, nombre) => {
        pagina.drawLine({
            start: { x, y },
            end:   { x: x + anchoFirma, y },
            thickness: 0.8,
            color: COLOR.texto
        });
        pagina.drawText(etiqueta, {
            x: x + 4, y: y - 12, size: 8, font: normal, color: COLOR.suave
        });
        pagina.drawText(textoONa(nombre), {
            x: x + 4, y: y - 24, size: 9, font: negrita, color: COLOR.texto
        });
    };

    firma(MARGEN, 'Recibe', equipo.UsuarioAsignado);
    firma(MARGEN + anchoFirma + 40, 'Entrega', equipo.Asigno);

    /* ---------------------------------------------------------
       PIE DE PÁGINA EN TODAS LAS HOJAS
       --------------------------------------------------------- */
    const totalPaginas = pdf.getPageCount();
    pdf.getPages().forEach((hoja, indice) => {
        const texto = `Responsiva de celular · ${textoONa(equipo.NombreTelefono)} · ` +
                      `Página ${indice + 1} de ${totalPaginas}`;
        hoja.drawText(texto, {
            x: MARGEN,
            y: MARGEN / 2,
            size: 7,
            font: normal,
            color: COLOR.suave
        });
    });

    const bytes = await pdf.save();
    const base = (equipo.NoTelefono || equipo.NombreTelefono || 'celular')
        .toString().replace(/[^\w\-]+/g, '_');

    return {
        bytes: Buffer.from(bytes),
        nombreArchivo: `Responsiva-Celular-${base}.pdf`
    };
}

module.exports = { generarPDFResponsivaCelular };
