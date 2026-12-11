/* Temporal: genera una responsiva de prueba en memoria para comprobar que la
   firma (PNG transparente recortado) se estampa en RECIBE y que las dos
   fechas salen puestas. No toca la base ni escribe archivos del proyecto.
   Se borra al terminar. */
'use strict';

const zlib = require('zlib');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const { generarPDFResponsivaCelular } = require(path.join(
  RAIZ, 'src', 'ActivoFijo', 'consultas', 'celular-pdf.js'));

/* ---------- PNG sintético: trazo oscuro sobre fondo transparente ---------- */
const TABLA = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) { c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); }
    t[n] = c;
  }
  return t;
})();
const crc32 = buf => {
  let c = -1;
  for (let i = 0; i < buf.length; i++) { c = TABLA[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); }
  return (c ^ -1) >>> 0;
};
const trozo = (tipo, datos) => {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length, 0);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo), 0);
  return Buffer.concat([largo, cuerpo, crc]);
};

const ANCHO = 240;
const ALTO = 90;
const filas = [];
for (let y = 0; y < ALTO; y++) {
  const fila = Buffer.alloc(1 + ANCHO * 4);           // filtro 0 + RGBA
  for (let x = 0; x < ANCHO; x++) {
    /* Un garabato: diagonal gruesa que cruza el lienzo. */
    const tinta = Math.abs(y - (ALTO * 0.62 - x * 0.35)) < 3 || Math.abs(y - (20 + Math.sin(x / 22) * 22)) < 2.5;
    const p = 1 + x * 4;
    if (tinta) { fila[p] = 20; fila[p + 1] = 20; fila[p + 2] = 40; fila[p + 3] = 255; }
    else { fila[p + 3] = 0; }                          // transparente
  }
  filas.push(fila);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(ANCHO, 0);
ihdr.writeUInt32BE(ALTO, 4);
ihdr[8] = 8;      // 8 bits por canal
ihdr[9] = 6;      // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
  trozo('IHDR', ihdr),
  trozo('IDAT', zlib.deflateSync(Buffer.concat(filas), { level: 9 })),
  trozo('IEND', Buffer.alloc(0))
]);
const firma = 'data:image/png;base64,' + png.toString('base64');

/* ---------- Prueba ---------- */
const equipo = {
  IdUsuarioAsignado: 7,
  NoTelefono: '5512345678',
  NombreTelefono: 'Samsung Galaxy A54',
  Marca: 'Samsung',
  Modelo: 'SM-A546E',
  UsuarioAsignado: 'Ana Martínez Ruiz',
  Asigno: 'G. Hernández',
  FechaAsignacion: '2026-12-10T09:30:00',
  Observaciones: 'Equipo entregado con cargador y funda.'
};

(async () => {
  let fallos = 0;
  const revisar = (bien, texto) => {
    if (!bien) { fallos++; }
    console.log((bien ? 'OK    ' : 'FALLA ') + texto);
  };

  const sinFirma = await generarPDFResponsivaCelular({ equipo });
  revisar(Buffer.isBuffer(sinFirma.bytes) && sinFirma.bytes.slice(0, 5).toString() === '%PDF-',
    'PDF sin firma: ' + sinFirma.bytes.length + ' bytes');
  revisar(/^Responsiva-Celular-5512345678\.pdf$/.test(sinFirma.nombreArchivo),
    'nombre de archivo: ' + sinFirma.nombreArchivo);

  const conFirma = await generarPDFResponsivaCelular({
    equipo, firma,
    fechaRecibe: '2026-12-12T18:05:00',
    fechaEntrega: '2026-12-10T09:30:00'
  });
  revisar(Buffer.isBuffer(conFirma.bytes) && conFirma.bytes.slice(0, 5).toString() === '%PDF-',
    'PDF con firma: ' + conFirma.bytes.length + ' bytes');
  revisar(conFirma.bytes.length > sinFirma.bytes.length,
    'el PDF con firma pesa más que el vacío (imagen incrustada)');

  /* Se relee con pdf-lib en vez de buscar "/Type /Page" en el texto: el
     archivo puede venir con los objetos comprimidos y la búsqueda mentiría. */
  const { PDFDocument } = require('pdf-lib');
  const releido = await PDFDocument.load(conFirma.bytes);
  revisar(releido.getPageCount() === 1, 'una sola página (' + releido.getPageCount() + ')');
  const releidoVacio = await PDFDocument.load(sinFirma.bytes);
  revisar(releidoVacio.getPageCount() === 1, 'el PDF sin firma también es de una página');

  /* Los textos van dentro de los flujos de contenido (comprimidos con
     FlateDecode): se inflan y se busca ahí. Así se comprueba de verdad que
     las dos fechas y el nombre quedaron impresos en el documento. */
  const textoPlano = (() => {
    const crudo = conFirma.bytes.toString('latin1');
    const partes = [];
    const marcador = /stream\r?\n/g;
    let m;
    while ((m = marcador.exec(crudo)) !== null) {
      const inicio = m.index + m[0].length;
      const fin = crudo.indexOf('endstream', inicio);
      if (fin < 0) { continue; }
      try {
        partes.push(zlib.inflateSync(Buffer.from(crudo.slice(inicio, fin), 'latin1')).toString('latin1'));
      } catch (_) { /* no todos los flujos son comprimidos */ }
    }
    return partes.join('\n');
  })();
  const revisarTexto = (aguja, descripcion) => {
    let aparece = textoPlano.indexOf(aguja) !== -1;
    if (!aparece) {
      /* Helvetica codifica en WinAnsi: los acentos salen escapados (\355 = í). */
      aparece = textoPlano.indexOf(aguja.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) !== -1;
    }
    revisar(aparece, 'el PDF imprime ' + descripcion);
  };
  revisarTexto('2026-12-12', 'la fecha de RECIBE (12-dic-2026)');
  revisarTexto('2026-12-10', 'la fecha de ENTREGA (10-dic-2026)');
  revisarTexto('Mart', 'el nombre del que recibe');
  revisarTexto('Hern', 'el nombre del que entrega');
  revisar(textoPlano.indexOf('Pendiente de firma') === -1,
    'con firma ya no dice "Pendiente de firma"');

  const planoVacio = (() => {
    const crudo = sinFirma.bytes.toString('latin1');
    const partes = [];
    const marcador = /stream\r?\n/g;
    let m;
    while ((m = marcador.exec(crudo)) !== null) {
      const inicio = m.index + m[0].length;
      const fin = crudo.indexOf('endstream', inicio);
      if (fin < 0) { continue; }
      try {
        partes.push(zlib.inflateSync(Buffer.from(crudo.slice(inicio, fin), 'latin1')).toString('latin1'));
      } catch (_) { /* ignorar */ }
    }
    return partes.join('\n');
  })();
  revisar(planoVacio.indexOf('Pendiente de firma') !== -1,
    'sin firma el documento dice "Pendiente de firma"');

  /* Una firma corrupta no debe tronar: cae a "Pendiente de firma". */
  const rota = await generarPDFResponsivaCelular({ equipo, firma: 'data:image/png;base64,AAAA' });
  revisar(Buffer.isBuffer(rota.bytes) && rota.bytes.slice(0, 5).toString() === '%PDF-',
    'firma corrupta: el PDF se genera igual (' + rota.bytes.length + ' bytes)');

  /* Fechas: el texto va comprimido en el PDF, así que se comprueba que no
     explote y que el documento salga; la comprobación exacta de los textos
     ya se hizo leyendo el código (RECIBE = fecha de firma, ENTREGA =
     fecha de asignación). */
  let exploto = null;
  try {
    await generarPDFResponsivaCelular({ equipo, firma, fechaRecibe: null, fechaEntrega: null });
  } catch (error) { exploto = error.message; }
  revisar(exploto === null, 'sin fechas también se genera' + (exploto ? ' -> ' + exploto : ''));

  console.log('');
  console.log(fallos === 0 ? 'PDF CORRECTO' : 'PDF CON ' + fallos + ' FALLA(S)');
  process.exit(fallos === 0 ? 0 : 1);
})().catch(error => {
  console.log('FALLA  ' + error.message);
  process.exit(1);
});
