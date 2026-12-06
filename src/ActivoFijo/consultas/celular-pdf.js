/* =========================================================
   RESPONSIVA DE CELULAR — PDF A4 DE UNA SOLA PÁGINA
   ========================================================= */
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const A4 = { ancho: 595.28, alto: 841.89 };
const MARGEN = 36;
const COLOR = {
    texto: rgb(0.13, 0.13, 0.13),
    suave: rgb(0.42, 0.42, 0.42),
    oliva: rgb(0.43, 0.48, 0.36),
    linea: rgb(0.82, 0.82, 0.78),
    banda: rgb(0.96, 0.96, 0.93),
    blanco: rgb(1, 1, 1)
};

function texto(valor) {
    const resultado = compatibleTexto(valor).trim();
    return resultado || '—';
}

function compatibleTexto(valor) {
    return String(valor ?? '')
        .normalize('NFC')
        .replace(/[—–−]/g, '-')
        .replace(/…/g, '...')
        .replace(/·/g, '-')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
}

function fecha(valor) {
    if (!valor) return '—';
    const coincidencia = String(valor).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (coincidencia) return `${coincidencia[3]}/${coincidencia[2]}/${coincidencia[1]}`;
    const date = valor instanceof Date ? valor : new Date(valor);
    return Number.isNaN(date.getTime()) ? '—' :
        `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

function recortar(valor, fuente, tamano, ancho) {
    let resultado = texto(valor);
    if (fuente.widthOfTextAtSize(resultado, tamano) <= ancho) return resultado;
    while (resultado.length > 1 &&
        fuente.widthOfTextAtSize(`${resultado}…`, tamano) > ancho) {
        resultado = resultado.slice(0, -1);
    }
    return `${resultado.trimEnd()}…`;
}

function dividirTexto(valor, fuente, tamano, ancho, limite = 2) {
    const palabras = texto(valor).split(/\s+/);
    const lineas = [];
    let actual = '';
    for (const palabra of palabras) {
        const prueba = actual ? `${actual} ${palabra}` : palabra;
        if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho) {
            actual = prueba;
        } else if (actual) {
            lineas.push(actual);
            actual = palabra;
        } else {
            lineas.push(recortar(palabra, fuente, tamano, ancho));
        }
        if (lineas.length === limite) break;
    }
    if (lineas.length < limite && actual) lineas.push(actual);
    if (lineas.length === limite && palabras.join(' ').length > lineas.join(' ').length) {
        lineas[limite - 1] = recortar(`${lineas[limite - 1]}…`, fuente, tamano, ancho);
    }
    return lineas.length ? lineas : ['—'];
}

function esPNG(bytes) {
    return bytes?.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 &&
        bytes[2] === 0x4e && bytes[3] === 0x47;
}

function esJPEG(bytes) {
    return bytes?.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

async function incrustarLogo(pdf, pagina, logo, caja) {
    if (!(logo instanceof Uint8Array) || (!esPNG(logo) && !esJPEG(logo))) return false;
    try {
        const imagen = esPNG(logo) ? await pdf.embedPng(logo) : await pdf.embedJpg(logo);
        const escala = Math.min(caja.width / imagen.width, caja.height / imagen.height);
        const width = imagen.width * escala;
        const height = imagen.height * escala;
        pagina.drawImage(imagen, {
            x: caja.x + (caja.width - width) / 2,
            y: caja.y + (caja.height - height) / 2,
            width,
            height
        });
        return true;
    } catch (error) {
        console.warn('[PDF celular] No se pudo insertar el logotipo:', error.message);
        return false;
    }
}

async function generarPDFResponsivaCelular(datos) {
    const { equipo = {}, generadoPor = null, logo = null } = datos || {};
    if (!equipo.IdUsuarioAsignado) {
        throw new Error('No se puede generar una responsiva para un teléfono Disponible.');
    }

    const pdf = await PDFDocument.create();
    pdf.setTitle(`Responsiva de celular - ${equipo.NombreTelefono || equipo.NoTelefono || ''}`);
    pdf.setAuthor('Coperva Servicios');
    pdf.setCreator('Módulo de Celulares');

    const normal = await pdf.embedFont(StandardFonts.Helvetica);
    const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
    const pagina = pdf.addPage([A4.ancho, A4.alto]);
    const anchoUtil = A4.ancho - MARGEN * 2;
    let y = A4.alto - MARGEN;

    const textoPDF = (valor, x, baseline, opciones = {}) => pagina.drawText(compatibleTexto(valor), {
        x, y: baseline, size: opciones.size || 9, font: opciones.font || normal,
        color: opciones.color || COLOR.texto
    });

    const tituloSeccion = titulo => {
        pagina.drawRectangle({
            x: MARGEN, y: y - 16, width: anchoUtil, height: 16, color: COLOR.banda
        });
        textoPDF(titulo, MARGEN + 7, y - 11, { size: 8.5, font: negrita, color: COLOR.oliva });
        y -= 22;
    };

    const par = (etiqueta, valor, x, baseline, ancho) => {
        const anchoEtiqueta = Math.min(75, ancho * 0.34);
        textoPDF(etiqueta, x, baseline, { size: 7.3, font: negrita, color: COLOR.suave });
        textoPDF(recortar(valor, normal, 8.2, ancho - anchoEtiqueta), x + anchoEtiqueta, baseline - 0.5,
            { size: 8.2 });
    };

    const fila = (izquierda, derecha) => {
        const espacio = 16;
        const anchoCol = (anchoUtil - espacio) / 2;
        par(izquierda[0], izquierda[1], MARGEN + 4, y, anchoCol);
        if (derecha) par(derecha[0], derecha[1], MARGEN + anchoCol + espacio, y, anchoCol);
        y -= 22;
    };

    const filaCompleta = (etiqueta, valor) => {
        const lineas = dividirTexto(valor, normal, 8.2, anchoUtil - 105, 2);
        textoPDF(etiqueta, MARGEN + 4, y, { size: 7.3, font: negrita, color: COLOR.suave });
        lineas.forEach((linea, index) =>
            textoPDF(linea, MARGEN + 105, y - index * 10, { size: 8.2 }));
        y -= Math.max(19, lineas.length * 10 + 3);
    };

    const cajaLogo = { x: MARGEN, y: y - 48, width: 96, height: 48 };
    if (!(await incrustarLogo(pdf, pagina, logo, cajaLogo))) {
        pagina.drawRectangle({
            ...cajaLogo, borderColor: COLOR.linea, borderWidth: 1, color: COLOR.blanco
        });
        textoPDF('LOGOTIPO', MARGEN + 27, y - 27, { size: 8, color: COLOR.suave });
    }
    textoPDF('Responsiva de Asignación', MARGEN + 111, y - 15, { size: 15, font: negrita });
    textoPDF('de Teléfono Celular', MARGEN + 111, y - 33, { size: 13, font: negrita });
    textoPDF(`Generada: ${fecha(new Date())}${generadoPor ? `  ·  ${generadoPor}` : ''}`,
        MARGEN + 111, y - 47, { size: 7.8, color: COLOR.suave });
    y -= 64;

    tituloSeccion('DATOS DEL EQUIPO');
    fila(['Teléfono', equipo.NombreTelefono], ['Marca', equipo.Marca]);
    fila(['Modelo', equipo.Modelo], ['Sistema operativo', equipo.SistemaOperativo]);
    fila(['IMEI 1', equipo.IMEI1], ['IMEI 2', equipo.IMEI2]);
    fila(['Número telefónico', equipo.NoTelefono], ['Compañía', equipo.Compania]);
    fila(['Línea nueva', equipo.LineaNueva ? 'Sí' : 'No'], ['Accesorios', equipo.Accesorios]);
    y -= 2;

    tituloSeccion('DATOS DE ASIGNACIÓN Y GESTIÓN');
    fila(['Usuario asignado', equipo.UsuarioAsignado], ['Puesto', equipo.Puesto]);
    fila(['Correo', equipo.CorreoAsignado], ['Cartera', equipo.Cartera]);
    fila(['Coordinador', equipo.Coordinador], ['Gerente', equipo.Gerente]);
    fila(['Fecha de asignación', fecha(equipo.FechaAsignacion)], ['Asignó', equipo.Asigno]);
    y -= 2;

    tituloSeccion('DECLARACIÓN');
    const declaracion =
        `Yo, ${texto(equipo.UsuarioAsignado)}, confirmo haber recibido el equipo y la línea descritos. ` +
        'Me comprometo a utilizarlos para fines laborales, resguardar la información corporativa y ' +
        'reportar de inmediato cualquier pérdida, daño o incidente al área responsable.';
    const lineasDeclaracion = dividirTexto(declaracion, normal, 8.2, anchoUtil - 8, 3);
    lineasDeclaracion.forEach((linea, index) =>
        textoPDF(linea, MARGEN + 4, y - index * 11, { size: 8.2 }));
    y -= lineasDeclaracion.length * 11 + 12;

    filaCompleta('Observaciones', equipo.Observaciones);

    const yFirma = Math.max(105, y - 45);
    const anchoFirma = (anchoUtil - 36) / 2;
    const dibujarFirma = (x, etiqueta, nombre) => {
        pagina.drawLine({
            start: { x, y: yFirma }, end: { x: x + anchoFirma, y: yFirma },
            thickness: 0.8, color: COLOR.texto
        });
        textoPDF(etiqueta, x + 3, yFirma - 13, { size: 7.5, color: COLOR.suave });
        textoPDF(recortar(nombre, negrita, 8.5, anchoFirma - 6), x + 3, yFirma - 26,
            { size: 8.5, font: negrita });
    };
    dibujarFirma(MARGEN + 4, 'Recibe', equipo.UsuarioAsignado);
    dibujarFirma(MARGEN + anchoFirma + 32, 'Entrega', equipo.Asigno);

    pagina.drawLine({
        start: { x: MARGEN, y: MARGEN - 8 },
        end: { x: A4.ancho - MARGEN, y: MARGEN - 8 },
        thickness: 0.5, color: COLOR.linea
    });
    textoPDF(`Responsiva de celular · ${texto(equipo.NombreTelefono)}`,
        MARGEN, MARGEN - 20, { size: 7, color: COLOR.suave });

    if (pdf.getPageCount() !== 1) {
        throw new Error('La responsiva debe generarse en una sola página.');
    }
    const bytes = await pdf.save();
    const base = String(equipo.NoTelefono || equipo.NombreTelefono || 'celular')
        .replace(/[^\w-]+/g, '_');
    return {
        bytes: Buffer.from(bytes),
        nombreArchivo: `Responsiva-Celular-${base}.pdf`
    };
}

module.exports = { generarPDFResponsivaCelular };
