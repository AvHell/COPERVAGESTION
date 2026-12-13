/* =========================================================================
   QR · GENERADOR DE CÓDIGOS QR (sin dependencias)
   -------------------------------------------------------------------------
   Un solo archivo que sirve en los DOS lados donde se necesita el QR de la
   constancia de firma:

     · la app de escritorio (Node/Electron), para dibujarlo dentro del PDF de
       la responsiva      ->   require('../../js/qr')
     · la página de firma publicada en el hosting (navegador), para mostrarlo
       en pantalla         ->   <script src="/js/qr.js">  y luego window.QR

   Por eso el envoltorio es universal (UMD mínimo): si existe `module` se
   exporta como módulo y si no se cuelga de `window`.

   COPIA IDÉNTICA
   --------------
   El archivo existe dos veces y las dos copias son el MISMO texto byte por
   byte (esto se comprueba con `npm run check:qr`):

     src/js/qr.js                   <- la que empaqueta el instalador
     pagina-firma/sitio/js/qr.js    <- la que se sube al hosting

   La razón de que sean dos y no una: el instalador sólo empaqueta `src/`
   (ver package.json > build.files), así que la app no puede leer nada de
   `pagina-firma/`. Si cambias una, copia la otra.

   ALCANCE
   -------
   Modo byte (UTF-8), corrección de errores L y versiones 1 a 7 (hasta 154
   caracteres). Es justo lo que necesita una liga de verificación corta; no
   pretende ser una librería QR completa.

   API
   ---
     QR.matriz(texto)          -> { version, size, nivel, modulos }  (matriz de booleanos)
     QR.svg(texto, opciones)   -> cadena SVG autocontenida
     QR.dibujar(canvas, texto, opciones) -> true/false (navegador)
     QR.capacidad()            -> { version: { nivel: bytesLibres } }
   ========================================================================= */
(function (raiz, fabrica) {
    if (typeof module === 'object' && module.exports) {
        module.exports = fabrica();
    } else {
        raiz.QR = fabrica();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /* ---------------------------------------------------------------------
       ESTRUCTURA DE BLOQUES · nivel L
       ---------------------------------------------------------------------
       Una entrada por versión con los datos que pide el estándar:
         bloques       cuántos bloques Reed-Solomon lleva
         datos         codewords de datos POR bloque
         ecc           codewords de corrección POR bloque

       Se eligió el nivel L porque todas las versiones 1-7 quedan con bloques
       del MISMO tamaño (sin bloques mezclados), que es donde este generador
       sería más fácil de romper, y porque un QR de nivel L se lee sin
       problema impreso en un PDF y escaneado con la cámara de un teléfono. */
    var ESTRUCTURA = {
        1: { bloques: 1, datos: 19, ecc: 7 },
        2: { bloques: 1, datos: 34, ecc: 10 },
        3: { bloques: 1, datos: 55, ecc: 15 },
        4: { bloques: 1, datos: 80, ecc: 20 },
        5: { bloques: 1, datos: 108, ecc: 26 },
        6: { bloques: 2, datos: 68, ecc: 18 },
        7: { bloques: 2, datos: 78, ecc: 20 }
    };

    /* Bits del contador de caracteres en modo byte: 8 hasta la versión 9. */
    var BITS_CONTADOR = 8;

    /* Píxeles de zona de silencio que pide el estándar alrededor del código. */
    var MARGEN_ESTANDAR = 4;

    /* =====================================================================
       CAMPO DE GALOIS GF(256)  ·  base del Reed-Solomon
       ===================================================================== */

    var EXP = new Uint8Array(512);
    var LOG = new Uint8Array(256);
    (function prepararTablas() {
        var valor = 1;
        for (var i = 0; i < 255; i++) {
            EXP[i] = valor;
            LOG[valor] = i;
            valor <<= 1;
            /* Polinomio primitivo del estándar QR: x^8 + x^4 + x^3 + x^2 + 1 */
            if (valor & 0x100) { valor ^= 0x11D; }
        }
        for (var j = 255; j < 512; j++) { EXP[j] = EXP[j - 255]; }
    })();

    function multiplicar(a, b) {
        if (a === 0 || b === 0) { return 0; }
        return EXP[LOG[a] + LOG[b]];
    }

    /* Divisor del generador de Reed-Solomon para `grado` codewords de
       corrección. Devuelve los coeficientes SIN el término principal (1). */
    function divisor(grado) {
        var resultado = new Uint8Array(grado);
        resultado[grado - 1] = 1;
        var raiz = 1;
        for (var i = 0; i < grado; i++) {
            for (var j = 0; j < grado; j++) {
                resultado[j] = multiplicar(resultado[j], raiz);
                if (j + 1 < grado) { resultado[j] ^= resultado[j + 1]; }
            }
            raiz = multiplicar(raiz, 0x02);
        }
        return resultado;
    }

    function correccion(datos, grado) {
        var poli = divisor(grado);
        var resto = new Uint8Array(datos.length + grado);
        resto.set(datos);
        for (var i = 0; i < datos.length; i++) {
            var factor = resto[i];
            if (factor === 0) { continue; }
            resto[i] = 0;
            for (var j = 0; j < grado; j++) {
                resto[i + j + 1] ^= multiplicar(poli[j], factor);
            }
        }
        return resto.subarray(datos.length);
    }

    /* =====================================================================
       TEXTO -> BYTES (UTF-8, sin depender de TextEncoder)
       ===================================================================== */

    function aBytes(texto) {
        var cadena = String(texto == null ? '' : texto);
        var bytes = [];
        for (var i = 0; i < cadena.length; i++) {
            var codigo = cadena.charCodeAt(i);
            if (codigo < 0x80) {
                bytes.push(codigo);
            } else if (codigo < 0x800) {
                bytes.push(0xC0 | (codigo >> 6), 0x80 | (codigo & 0x3F));
            } else if (codigo >= 0xD800 && codigo <= 0xDBFF && i + 1 < cadena.length) {
                var bajo = cadena.charCodeAt(i + 1);
                if (bajo >= 0xDC00 && bajo <= 0xDFFF) {
                    var punto = 0x10000 + ((codigo - 0xD800) << 10) + (bajo - 0xDC00);
                    bytes.push(
                        0xF0 | (punto >> 18),
                        0x80 | ((punto >> 12) & 0x3F),
                        0x80 | ((punto >> 6) & 0x3F),
                        0x80 | (punto & 0x3F));
                    i++;
                } else {
                    bytes.push(0xEF, 0xBF, 0xBD);
                }
            } else {
                bytes.push(0xE0 | (codigo >> 12), 0x80 | ((codigo >> 6) & 0x3F), 0x80 | (codigo & 0x3F));
            }
        }
        return bytes;
    }

    /* =====================================================================
       VERSIÓN Y FLUJO DE DATOS
       ===================================================================== */

    function datosTotales(version) {
        var e = ESTRUCTURA[version];
        return e.bloques * e.datos;
    }

    function cabe(version, longitud) {
        var bits = 4 + BITS_CONTADOR + longitud * 8;
        return bits <= datosTotales(version) * 8;
    }

    function elegirVersion(longitud) {
        for (var version = 1; version <= 7; version++) {
            if (cabe(version, longitud)) { return version; }
        }
        throw new Error('El texto es demasiado largo para el QR (máximo 154 caracteres).');
    }

    /* Arma la lista final de codewords: datos + corrección, ya intercalados
       como pide el estándar (primero un codeword de cada bloque, y así). */
    function codewords(bytes, version) {
        var e = ESTRUCTURA[version];
        var total = e.bloques * e.datos;
        var bits = [];

        function empujar(valor, cuantos) {
            for (var i = cuantos - 1; i >= 0; i--) { bits.push((valor >> i) & 1); }
        }

        empujar(0x4, 4);                       /* modo byte */
        empujar(bytes.length, BITS_CONTADOR);  /* cuántos bytes */
        for (var i = 0; i < bytes.length; i++) { empujar(bytes[i], 8); }

        /* Terminador: hasta 4 ceros, y luego relleno hasta completar byte. */
        var limite = total * 8;
        var relleno = Math.min(4, limite - bits.length);
        empujar(0, relleno);
        while (bits.length % 8 !== 0) { bits.push(0); }

        /* Bytes de relleno alternos que fija el estándar. */
        var patrones = [0xEC, 0x11];
        var indice = 0;
        while (bits.length < limite) {
            empujar(patrones[indice % 2], 8);
            indice++;
        }

        /* A bytes. */
        var datos = new Uint8Array(total);
        for (var b = 0; b < total; b++) {
            var valor = 0;
            for (var k = 0; k < 8; k++) { valor = (valor << 1) | bits[b * 8 + k]; }
            datos[b] = valor;
        }

        /* Bloques + corrección. */
        var bloques = [];
        for (var n = 0; n < e.bloques; n++) {
            var trozo = datos.subarray(n * e.datos, (n + 1) * e.datos);
            bloques.push({ datos: trozo, ecc: correccion(trozo, e.ecc) });
        }

        var salida = [];
        for (var pos = 0; pos < e.datos; pos++) {
            for (var m = 0; m < bloques.length; m++) { salida.push(bloques[m].datos[pos]); }
        }
        for (var posE = 0; posE < e.ecc; posE++) {
            for (var mE = 0; mE < bloques.length; mE++) { salida.push(bloques[mE].ecc[posE]); }
        }
        return salida;
    }

    /* =====================================================================
       MATRIZ
       ===================================================================== */

    function posicionesAlineacion(version, size) {
        if (version === 1) { return []; }
        var cuantas = Math.floor(version / 7) + 2;
        var paso = version === 32
            ? 26
            : Math.floor((version * 4 + cuantas * 2 + 1) / (cuantas * 2 - 2)) * 2;
        var resultado = [6];
        for (var i = cuantas - 1, pos = size - 7; i >= 1; i--, pos -= paso) {
            resultado[i] = pos;
        }
        return resultado;
    }

    /* `opciones.mascara` (0-7) fuerza una máscara concreta. Sirve para las
       pruebas automáticas, que necesitan comparar contra otra implementación
       con la MISMA máscara; en producción se omite y se elige la mejor. */
    function matriz(texto, opciones) {
        var opcionesElegidas = opciones || {};
        var bytes = aBytes(texto);
        var version = elegirVersion(bytes.length);
        var size = version * 4 + 17;
        var modulos = [];
        var esFuncion = [];
        for (var f = 0; f < size; f++) {
            modulos.push(new Array(size).fill(false));
            esFuncion.push(new Array(size).fill(false));
        }

        function poner(x, y, oscuro) {
            if (x < 0 || y < 0 || x >= size || y >= size) { return; }
            modulos[y][x] = Boolean(oscuro);
            esFuncion[y][x] = true;
        }

        /* --- líneas de sincronía --- */
        /* Van PRIMERO y los localizadores se pintan ENCIMA: la alternancia
           nace en el módulo (6,6), que después el localizador vuelve a
           pintar. Al revés, la sincronía borraría el borde de las tres
           esquinas y el código dejaría de leerse. */
        for (var t = 0; t < size; t++) {
            poner(6, t, t % 2 === 0);
            poner(t, 6, t % 2 === 0);
        }

        /* --- patrones localizadores (las tres esquinas) --- */
        function localizador(cx, cy) {
            for (var dy = -4; dy <= 4; dy++) {
                for (var dx = -4; dx <= 4; dx++) {
                    var distancia = Math.max(Math.abs(dx), Math.abs(dy));
                    poner(cx + dx, cy + dy, distancia !== 2 && distancia !== 4);
                }
            }
        }
        localizador(3, 3);
        localizador(size - 4, 3);
        localizador(3, size - 4);

        /* --- patrones de alineación --- */
        var alineacion = posicionesAlineacion(version, size);
        for (var i = 0; i < alineacion.length; i++) {
            for (var j = 0; j < alineacion.length; j++) {
                var esquina = (i === 0 && j === 0)
                    || (i === 0 && j === alineacion.length - 1)
                    || (i === alineacion.length - 1 && j === 0);
                if (esquina) { continue; }
                for (var ady = -2; ady <= 2; ady++) {
                    for (var adx = -2; adx <= 2; adx++) {
                        poner(alineacion[i] + adx, alineacion[j] + ady,
                            Math.max(Math.abs(adx), Math.abs(ady)) !== 1);
                    }
                }
            }
        }

        /* --- información de versión (sólo desde la 7) --- */
        if (version >= 7) {
            var restoVersion = version;
            for (var rv = 0; rv < 12; rv++) {
                restoVersion = (restoVersion << 1) ^ ((restoVersion >>> 11) * 0x1F25);
            }
            var bitsVersion = (version << 12) | restoVersion;
            for (var bv = 0; bv < 18; bv++) {
                var bit = ((bitsVersion >> bv) & 1) !== 0;
                var a = size - 11 + (bv % 3);
                var b = Math.floor(bv / 3);
                poner(a, b, bit);
                poner(b, a, bit);
            }
        }

        /* --- información de formato (se reescribe tras enmascarar) --- */
        function formato(mascara) {
            /* Nivel L = 01 */
            var dato = (0x1 << 3) | mascara;
            var resto = dato;
            for (var i = 0; i < 10; i++) {
                resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
            }
            var bits = ((dato << 10) | resto) ^ 0x5412;
            var de = function (indice) { return ((bits >> indice) & 1) !== 0; };

            for (var k = 0; k <= 5; k++) { poner(8, k, de(k)); }
            poner(8, 7, de(6));
            poner(8, 8, de(7));
            poner(7, 8, de(8));
            for (var m = 9; m < 15; m++) { poner(14 - m, 8, de(m)); }

            for (var n = 0; n < 8; n++) { poner(size - 1 - n, 8, de(n)); }
            for (var o = 8; o < 15; o++) { poner(8, size - 15 + o, de(o)); }
            poner(8, size - 8, true);   /* módulo oscuro fijo */
        }
        formato(0);   /* reserva el área: la máscara real se pone al final */

        /* --- datos en zigzag --- */
        var flujo = codewords(bytes, version);
        var indiceBit = 0;
        var totalBits = flujo.length * 8;
        for (var derecha = size - 1; derecha >= 1; derecha -= 2) {
            if (derecha === 6) { derecha = 5; }
            for (var vertical = 0; vertical < size; vertical++) {
                for (var par = 0; par < 2; par++) {
                    var x = derecha - par;
                    var haciaArriba = ((derecha + 1) & 2) === 0;
                    var y = haciaArriba ? size - 1 - vertical : vertical;
                    if (esFuncion[y][x] || indiceBit >= totalBits) { continue; }
                    var octeto = flujo[indiceBit >> 3];
                    modulos[y][x] = ((octeto >> (7 - (indiceBit & 7))) & 1) !== 0;
                    indiceBit++;
                }
            }
        }

        /* --- máscara: se prueban las 8 y se queda la de menor penalización --- */
        function aplicarMascara(mascara) {
            for (var y = 0; y < size; y++) {
                for (var x = 0; x < size; x++) {
                    if (esFuncion[y][x]) { continue; }
                    var invertir;
                    switch (mascara) {
                        case 0: invertir = (x + y) % 2 === 0; break;
                        case 1: invertir = y % 2 === 0; break;
                        case 2: invertir = x % 3 === 0; break;
                        case 3: invertir = (x + y) % 3 === 0; break;
                        case 4: invertir = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
                        case 5: invertir = (x * y) % 2 + (x * y) % 3 === 0; break;
                        case 6: invertir = ((x * y) % 2 + (x * y) % 3) % 2 === 0; break;
                        default: invertir = ((x + y) % 2 + (x * y) % 3) % 2 === 0; break;
                    }
                    if (invertir) { modulos[y][x] = !modulos[y][x]; }
                }
            }
        }

        function penalizacion() {
            var puntos = 0;
            var x, y, i;

            /* Regla 1: cinco o más módulos iguales seguidos. */
            for (y = 0; y < size; y++) {
                var corrida = 1;
                for (x = 1; x < size; x++) {
                    if (modulos[y][x] === modulos[y][x - 1]) {
                        corrida++;
                        if (corrida === 5) { puntos += 3; } else if (corrida > 5) { puntos++; }
                    } else { corrida = 1; }
                }
            }
            for (x = 0; x < size; x++) {
                var corridaV = 1;
                for (y = 1; y < size; y++) {
                    if (modulos[y][x] === modulos[y - 1][x]) {
                        corridaV++;
                        if (corridaV === 5) { puntos += 3; } else if (corridaV > 5) { puntos++; }
                    } else { corridaV = 1; }
                }
            }

            /* Regla 2: bloques 2x2 del mismo color. */
            for (y = 0; y < size - 1; y++) {
                for (x = 0; x < size - 1; x++) {
                    var color = modulos[y][x];
                    if (color === modulos[y][x + 1] && color === modulos[y + 1][x]
                        && color === modulos[y + 1][x + 1]) {
                        puntos += 3;
                    }
                }
            }

            /* Regla 3: patrón 1:1:3:1:1 con cuatro claros a un lado. */
            var patron = [true, false, true, true, true, false, true];
            function patronEn(linea, desde) {
                for (var k = 0; k < 7; k++) {
                    if (linea[desde + k] !== patron[k]) { return false; }
                }
                return true;
            }
            for (y = 0; y < size; y++) {
                var fila = modulos[y];
                for (x = 0; x + 7 <= size; x++) {
                    if (!patronEn(fila, x)) { continue; }
                    var antes = true, despues = true;
                    for (var a1 = 1; a1 <= 4; a1++) {
                        if (x - a1 < 0 || fila[x - a1]) { antes = false; }
                        if (x + 6 + a1 >= size || fila[x + 6 + a1]) { despues = false; }
                    }
                    if (antes || despues) { puntos += 40; }
                }
            }
            for (x = 0; x < size; x++) {
                var columna = [];
                for (y = 0; y < size; y++) { columna.push(modulos[y][x]); }
                for (y = 0; y + 7 <= size; y++) {
                    if (!patronEn(columna, y)) { continue; }
                    var arriba = true, abajo = true;
                    for (var a2 = 1; a2 <= 4; a2++) {
                        if (y - a2 < 0 || columna[y - a2]) { arriba = false; }
                        if (y + 6 + a2 >= size || columna[y + 6 + a2]) { abajo = false; }
                    }
                    if (arriba || abajo) { puntos += 40; }
                }
            }

            /* Regla 4: proporción de módulos oscuros. */
            var oscuros = 0;
            for (y = 0; y < size; y++) {
                for (x = 0; x < size; x++) { if (modulos[y][x]) { oscuros++; } }
            }
            var porcentaje = oscuros * 100 / (size * size);
            puntos += Math.floor(Math.abs(porcentaje - 50) / 5) * 10;
            return puntos;
        }

        var forzada = Number(opcionesElegidas.mascara);
        var hayForzada = Number.isInteger(forzada) && forzada >= 0 && forzada <= 7;
        var mejorMascara = hayForzada ? forzada : 0;
        var mejorPuntos = Infinity;
        var respaldo = null;
        for (var mascara = 0; mascara < 8; mascara++) {
            if (hayForzada && mascara !== forzada) { continue; }
            aplicarMascara(mascara);
            formato(mascara);
            var puntos = penalizacion();
            if (puntos < mejorPuntos) {
                mejorPuntos = puntos;
                mejorMascara = mascara;
                respaldo = modulos.map(function (fila) { return fila.slice(); });
            }
            aplicarMascara(mascara);   /* deshacer (la máscara es su propia inversa) */
        }

        modulos = respaldo;
        formato(mejorMascara);

        return { version: version, size: size, nivel: 'L', mascara: mejorMascara, modulos: modulos };
    }

    /* =====================================================================
       SALIDAS
       ===================================================================== */

    function svg(texto, opciones) {
        var ajustes = opciones || {};
        var escala = Math.max(1, Math.round(ajustes.escala || 4));
        var margen = ajustes.margen == null ? MARGEN_ESTANDAR : ajustes.margen;
        var oscuro = ajustes.color || '#111827';
        var claro = ajustes.fondo || '#ffffff';
        var qr = matriz(texto);
        var lado = (qr.size + margen * 2) * escala;

        var partes = [];
        partes.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + lado + '" height="' + lado
            + '" viewBox="0 0 ' + lado + ' ' + lado + '" role="img" aria-label="Código QR de la constancia">');
        partes.push('<rect width="' + lado + '" height="' + lado + '" fill="' + claro + '"/>');
        for (var y = 0; y < qr.size; y++) {
            for (var x = 0; x < qr.size; x++) {
                if (!qr.modulos[y][x]) { continue; }
                partes.push('<rect x="' + ((x + margen) * escala) + '" y="' + ((y + margen) * escala)
                    + '" width="' + escala + '" height="' + escala + '" fill="' + oscuro + '"/>');
            }
        }
        partes.push('</svg>');
        return partes.join('');
    }

    function dibujar(canvas, texto, opciones) {
        if (!canvas || typeof canvas.getContext !== 'function') { return false; }
        var ajustes = opciones || {};
        var margen = ajustes.margen == null ? MARGEN_ESTANDAR : ajustes.margen;
        var qr = matriz(texto);
        var modulo = Math.max(1, Math.floor((ajustes.lado || 240) / (qr.size + margen * 2)));
        var lado = (qr.size + margen * 2) * modulo;

        canvas.width = lado;
        canvas.height = lado;
        if (canvas.style) { canvas.style.width = '100%'; canvas.style.height = 'auto'; }

        var ctx = canvas.getContext('2d');
        if (!ctx) { return false; }
        ctx.fillStyle = ajustes.fondo || '#ffffff';
        ctx.fillRect(0, 0, lado, lado);
        ctx.fillStyle = ajustes.color || '#111827';
        for (var y = 0; y < qr.size; y++) {
            for (var x = 0; x < qr.size; x++) {
                if (!qr.modulos[y][x]) { continue; }
                ctx.fillRect((x + margen) * modulo, (y + margen) * modulo, modulo, modulo);
            }
        }
        return true;
    }

    function capacidad() {
        var tabla = {};
        for (var version = 1; version <= 7; version++) {
            var bits = datosTotales(version) * 8 - 4 - BITS_CONTADOR;
            tabla[version] = { L: Math.floor(bits / 8) };
        }
        return tabla;
    }

    return { matriz: matriz, svg: svg, dibujar: dibujar, capacidad: capacidad };
});
