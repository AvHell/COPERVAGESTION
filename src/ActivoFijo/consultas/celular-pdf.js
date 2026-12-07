/* =========================================================
   RESPONSIVA DE CELULAR — PDF A4 DE UNA SOLA PÁGINA
   ========================================================= */
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const A4 = { ancho: 595.28, alto: 841.89 };
const MARGEN = 36;
/* Paleta sobria y corporativa: azul marino profundo sobre grises neutros.
   Un documento de resguardo formal evita colores llamativos y se apoya en
   filetes finos, buen espaciado y jerarquía tipográfica clara. */
const COLOR = {
    texto: rgb(0.09, 0.11, 0.15),
    suave: rgb(0.38, 0.42, 0.48),
    primario: rgb(0.10, 0.17, 0.30),
    acento: rgb(0.10, 0.17, 0.30),
    linea: rgb(0.80, 0.82, 0.86),
    banda: rgb(0.95, 0.96, 0.97),
    fondoCelda: rgb(1, 1, 1),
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
        fuente.widthOfTextAtSize(`${resultado}...`, tamano) > ancho) {
        resultado = resultado.slice(0, -1);
    }
    return `${resultado.trimEnd()}...`;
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
    const { equipo = {}, logo = null } = datos || {};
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

    /* Encabezado de sección formal: banda gris clara, filete vertical de
       acento y regla inferior fina, con el título en mayúsculas y color
       institucional. Misma altura que la versión anterior para no alterar
       el reparto vertical de la página. */
    const tituloSeccion = titulo => {
        pagina.drawRectangle({
            x: MARGEN, y: y - 18, width: anchoUtil, height: 18, color: COLOR.banda
        });
        pagina.drawRectangle({
            x: MARGEN, y: y - 18, width: 3.5, height: 18, color: COLOR.primario
        });
        textoPDF(titulo, MARGEN + 11, y - 12, { size: 8.4, font: negrita, color: COLOR.primario });
        pagina.drawLine({
            start: { x: MARGEN, y: y - 18 }, end: { x: MARGEN + anchoUtil, y: y - 18 },
            thickness: 0.8, color: COLOR.linea
        });
        y -= 23;
    };

    const dibujarCelda = (x, top, ancho, alto, etiqueta, valor) => {
        pagina.drawRectangle({
            x, y: top - alto, width: ancho, height: alto,
            color: COLOR.fondoCelda, borderColor: COLOR.linea, borderWidth: 0.65
        });
        pagina.drawRectangle({
            x, y: top - 1.6, width: ancho, height: 1.6, color: COLOR.acento
        });
        textoPDF(compatibleTexto(etiqueta).toUpperCase(), x + 6, top - 11,
            { size: 7, font: negrita, color: COLOR.primario });
        dividirTexto(valor, normal, 8.1, ancho - 12, 3).forEach((linea, index) =>
            textoPDF(linea, x + 6, top - 22 - index * 8.8, { size: 8.1 }));
    };

    const grilla = campos => {
        const columnas = 3;
        const espacio = 6;
        const anchoCol = (anchoUtil - espacio * (columnas - 1)) / columnas;
        for (let indice = 0; indice < campos.length; indice += columnas) {
            const grupo = campos.slice(indice, indice + columnas);
            const lineas = grupo.map(campo => dividirTexto(campo[1], normal, 8.1, anchoCol - 12, 3));
            const alto = 25 + Math.max(...lineas.map(items => items.length), 1) * 8.8;
            grupo.forEach((campo, posicion) =>
                dibujarCelda(MARGEN + posicion * (anchoCol + espacio), y, anchoCol, alto, campo[0], campo[1]));
            y -= alto + 4;
        }
    };

    const filaCompleta = (etiqueta, valor) => {
        const lineas = dividirTexto(valor, normal, 8.2, anchoUtil - 14, 3);
        const alto = 22 + lineas.length * 10;
        pagina.drawRectangle({
            x: MARGEN, y: y - alto, width: anchoUtil, height: alto,
            color: COLOR.fondoCelda, borderColor: COLOR.linea, borderWidth: 0.65
        });
        pagina.drawRectangle({
            x: MARGEN, y: y - 3, width: 3, height: alto, color: COLOR.acento
        });
        textoPDF(compatibleTexto(etiqueta).toUpperCase(), MARGEN + 9, y - 12,
            { size: 7.2, font: negrita, color: COLOR.primario });
        lineas.forEach((linea, index) =>
            textoPDF(linea, MARGEN + 9, y - 23 - index * 10, { size: 8.2 }));
        y -= alto + 7;
    };

    const cajaLogo = { x: A4.ancho - MARGEN - 82, y: y - 49, width: 82, height: 49 };
    if (!(await incrustarLogo(pdf, pagina, logo, cajaLogo))) {
        pagina.drawRectangle({
            ...cajaLogo, borderColor: COLOR.linea, borderWidth: 1, color: COLOR.blanco
        });
        textoPDF('LOGOTIPO', cajaLogo.x + 19, y - 27, { size: 8, color: COLOR.suave });
    }
    const titulo = 'Responsiva de Asignación de Teléfono Celular';
    const tamanoTitulo = 14;
    const xTitulo = (A4.ancho - negrita.widthOfTextAtSize(titulo, tamanoTitulo)) / 2;
    textoPDF(titulo, xTitulo, y - 30, { size: tamanoTitulo, font: negrita, color: COLOR.primario });
    /* Doble filete bajo el título: el clásico remate de documento oficial. */
    pagina.drawLine({
        start: { x: MARGEN, y: y - 55 }, end: { x: MARGEN + anchoUtil, y: y - 55 },
        thickness: 1.1, color: COLOR.primario
    });
    pagina.drawLine({
        start: { x: MARGEN, y: y - 57.5 }, end: { x: MARGEN + anchoUtil, y: y - 57.5 },
        thickness: 0.5, color: COLOR.linea
    });
    y -= 64;

    tituloSeccion('DATOS DEL EQUIPO');
    grilla([
        ['Teléfono', equipo.NombreTelefono],
        ['Marca', equipo.Marca],
        ['Modelo', equipo.Modelo],
        ['Sistema operativo', equipo.SistemaOperativo],
        ['IMEI 1', equipo.IMEI1],
        ['IMEI 2', equipo.IMEI2],
        ['Número telefónico', equipo.NoTelefono],
        ['Compañía', equipo.Compania],
        ['Línea nueva', equipo.LineaNueva ? 'Sí' : 'No'],
        ['Accesorios', equipo.Accesorios]
    ]);
    y -= 2;

    tituloSeccion('DATOS DE ASIGNACIÓN Y GESTIÓN');
    grilla([
        ['Usuario asignado', equipo.UsuarioAsignado],
        ['Puesto', equipo.Puesto],
        ['Correo', equipo.CorreoAsignado],
        ['Cartera', equipo.Cartera],
        ['Coordinador', equipo.Coordinador],
        ['Gerente', equipo.Gerente],
        ['Fecha de asignación', fecha(equipo.FechaAsignacion)],
        ['Asignó', equipo.Asigno]
    ]);
    y -= 2;

    tituloSeccion('LEE ANTES DE FIRMAR - RECEPCIÓN Y COMPROMISO DE RESGUARDO');
    const declaracion =
        `Yo, ${texto(equipo.UsuarioAsignado)}, confirmo que recibo el teléfono, la línea y únicamente ` +
        'los accesorios registrados arriba, y que revisé que el modelo, IMEI y número telefónico ' +
        'correspondan a lo entregado. Me comprometo a usar el equipo y la línea para actividades ' +
        'laborales autorizadas, cuidar el equipo y los accesorios, proteger la información y las ' +
        'credenciales corporativas, y reportar de inmediato al área responsable cualquier pérdida, ' +
        'robo, daño, falla o posible incidente de seguridad. Devolveré el teléfono y los accesorios ' +
        'registrados cuando termine la asignación o cuando el área responsable los solicite. ' +
        'Mi firma confirma la recepción y que leí y comprendí estos compromisos.';
    const lineasDeclaracion = dividirTexto(declaracion, normal, 8.8, anchoUtil - 24, 8);
    const altoDeclaracion = 16 + lineasDeclaracion.length * 11;
    pagina.drawRectangle({
        x: MARGEN, y: y - altoDeclaracion, width: anchoUtil, height: altoDeclaracion,
        color: COLOR.banda, borderColor: COLOR.linea, borderWidth: 0.65
    });
    pagina.drawRectangle({
        x: MARGEN, y: y - altoDeclaracion, width: 4, height: altoDeclaracion, color: COLOR.acento
    });
    lineasDeclaracion.forEach((linea, index) =>
        textoPDF(linea, MARGEN + 12, y - 14 - index * 11, { size: 8.8 }));
    y -= altoDeclaracion + 8;

    filaCompleta('Observaciones', equipo.Observaciones);

    tituloSeccion('FIRMAS DE ENTREGA Y RECEPCIÓN');
    const altoFirma = 76;
    const espacioFirma = 10;
    const anchoFirma = (anchoUtil - espacioFirma) / 2;
    if (y - altoFirma < MARGEN + 12) {
        throw new Error('Los datos de la responsiva exceden el espacio disponible en una página.');
    }
    const dibujarFirma = (x, etiqueta, nombre) => {
        pagina.drawRectangle({
            x, y: y - altoFirma, width: anchoFirma, height: altoFirma,
            color: COLOR.blanco, borderColor: COLOR.linea, borderWidth: 0.65
        });
        pagina.drawRectangle({
            x, y: y - 3, width: anchoFirma, height: 3, color: COLOR.acento
        });
        textoPDF(etiqueta, x + 8, y - 14, { size: 8, font: negrita, color: COLOR.primario });
        pagina.drawLine({
            start: { x: x + 8, y: y - 34 }, end: { x: x + anchoFirma - 8, y: y - 34 },
            thickness: 0.7, color: COLOR.suave
        });
        textoPDF('Firma', x + 8, y - 44, { size: 7, color: COLOR.suave });
        textoPDF(`Nombre: ${recortar(nombre, negrita, 8, anchoFirma - 16)}`,
            x + 8, y - 57, { size: 8, font: negrita });
        textoPDF('Fecha: ____ / ____ / ______', x + 8, y - 69, { size: 7.5, color: COLOR.suave });
    };
    dibujarFirma(MARGEN, 'RECIBE', equipo.UsuarioAsignado);
    dibujarFirma(MARGEN + anchoFirma + espacioFirma, 'ENTREGA', equipo.Asigno);

    pagina.drawLine({
        start: { x: MARGEN, y: MARGEN - 8 },
        end: { x: A4.ancho - MARGEN, y: MARGEN - 8 },
        thickness: 0.7, color: COLOR.primario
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
