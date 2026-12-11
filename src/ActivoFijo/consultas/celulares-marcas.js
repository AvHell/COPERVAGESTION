/* =========================================================
   CELULARES — MAPA DE MARCAS Y NOMBRES COMERCIALES
   ---------------------------------------------------------
   Problema que resuelve este archivo:

   Un teléfono Android NO publica un nombre de marca uniforme, y el
   catálogo del módulo (dbo.CelularesMarcas) guarda nombres "comerciales"
   en Title Case ("Samsung", "Xiaomi", "Motorola"). Al leer el equipo por
   ADB llegan valores como:

       ro.product.manufacturer = "Xiaomi Communications Co., Ltd."
       ro.product.brand        = "POCO"
       ro.product.model        = "25078PC3EG"      ← código interno
       ro.product.device       = "dew"             ← nombre interno

   Comparar eso tal cual contra el catálogo falla en casi todos los
   equipos: "Xiaomi Communications Co., Ltd." ≠ "Xiaomi" y "POCO" no es
   la marca con la que se captura (en este catálogo los POCO/Redmi se
   guardan bajo la marca Xiaomi).

   Aquí vive la traducción, en un solo lugar:

     1. normalizar()          texto comparable (minúsculas, sin acentos)
     2. ALIAS_MARCA           lo que reporta el equipo → marca del catálogo
     3. MARCA_MADRE           submarca → fabricante al que pertenece
     4. PISTAS_MODELO         código de modelo → marca (cuando el equipo
                              no reporta marca o reporta una genérica)
     5. marcaCanonica()       un valor crudo → marca utilizable (o null)
     6. marcasDelTelefono()   TODAS las marcas que publica el equipo, en
                              orden de preferencia. La capa de datos elige
                              la primera que YA exista en el catálogo y
                              sólo si ninguna existe da de alta una nueva.
     7. MODELOS_CONOCIDOS     código interno → nombre comercial
                              ("25078PC3EG" → "POCO C85")
     8. modeloComercial()     resuelve el código interno de fábrica

   Este archivo NO habla con ADB ni con la base de datos: es sólo
   traducción de texto, para poder probarlo y ampliarlo sin riesgo.

   CÓMO AMPLIARLO
   --------------
   · Marca que sale mal  → agregar la llave normalizada en ALIAS_MARCA.
   · Modelo con código  → agregar la entrada en MODELOS_CONOCIDOS.
   No hace falta tocar ninguna otra parte del módulo.
   ========================================================= */

/* =========================================================
   1. NORMALIZACIÓN
   ========================================================= */
/** Texto comparable: minúsculas, sin acentos y con un solo espacio. */
function normalizar(valor) {
    return String(valor ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

/* Formas legales y ruido que acompañan al nombre del fabricante.
   "Xiaomi Communications Co., Ltd." → "Xiaomi"
   "Samsung Electronics Co., Ltd."   → "Samsung"
   "HMD Global Oy"                   → "HMD" */
const RE_FORMA_LEGAL = /\b(?:s\.?\s?a\.?\s*(?:de\s*)?c\.?\s?v\.?|s\.?\s?a\.?\s*b\.?\s*de\s*c\.?\s*v\.?|s\.?\s*de\s*r\.?\s*l\.?|s\.?\s*l\.?|gmbh|ag|kk|oy|pvt\.?\s*ltd\.?|llc|inc|corp|corporation|company|co|ltd|limited)\b\.?/gi;
const RE_RUIDO_FABRICANTE = /\b(?:communications?|electronics?|technolog(?:y|ies)|tech|mobile|mobiles|phone|phones|products?|group|holdings?|international|global|devices?|industry|industrial)\b\.?/gi;

/* Valores que el teléfono usa para decir "no sé". Nunca son una marca. */
const MARCAS_GENERICAS = new Set([
    '', 'unknown', 'desconocida', 'desconocido', 'generica', 'generico', 'generic',
    'android', 'default', 'none', 'null', 'n a', 'na', 'oem', 'other', 'otros',
    'alps', 'mediatek', 'spreadtrum', 'qualcomm', 'rockchip', 'allwinner',
    'softwinner', 'unisoc', 'sprd', 'exynos', 'mtk'
]);

/* =========================================================
   2. ALIAS DE MARCA (lo que reporta el equipo → catálogo)
   ---------------------------------------------------------
   Las llaves van NORMALIZADAS (minúsculas, sin acentos, sin puntos).
   El valor es el nombre con el que se captura en CelularesMarcas, en
   Title Case como el resto del catálogo (scripts/celulares-modulo.sql).
   ========================================================= */
const ALIAS_MARCA = {
    /* --- Xiaomi y sus submarcas ---------------------------------------
       Xiaomi fabrica tres marcas comerciales. El catálogo de la empresa
       guarda los POCO y Redmi bajo "Xiaomi" (scripts/celulares-catalogos.sql
       siembra 'POCO M3' con marca Xiaomi), pero si algún día se captura
       "Poco" como marca propia, el orden de preferencia de
       marcasDelTelefono() la respeta. */
    xiaomi: 'Xiaomi',
    'xiaomi communications': 'Xiaomi',
    'mi': 'Xiaomi',
    'miui': 'Xiaomi',
    'redmi': 'Redmi',
    'poco': 'Poco',
    'blackshark': 'Black Shark',
    'black shark': 'Black Shark',

    /* --- Samsung ------------------------------------------------------ */
    samsung: 'Samsung',
    'samsung electronics': 'Samsung',

    /* --- Motorola ----------------------------------------------------- */
    motorola: 'Motorola',
    'motorola mobility': 'Motorola',
    moto: 'Motorola',
    'lenovo motorola': 'Motorola',

    /* --- Huawei / Honor ----------------------------------------------- */
    huawei: 'Huawei',
    'huawei device': 'Huawei',
    honor: 'Honor',

    /* --- BBK: Oppo / Realme / OnePlus / Vivo / iQOO ------------------- */
    oppo: 'Oppo',
    'oppo mobile': 'Oppo',
    realme: 'Realme',
    oneplus: 'OnePlus',
    'one plus': 'OnePlus',
    vivo: 'Vivo',
    iqoo: 'iQOO',
    'i qoo': 'iQOO',

    /* --- ZTE / Nubia --------------------------------------------------- */
    zte: 'ZTE',
    'zte corporation': 'ZTE',
    nubia: 'Nubia',

    /* --- Nokia / HMD ---------------------------------------------------- */
    nokia: 'Nokia',
    hmd: 'HMD',
    'hmd global': 'HMD',

    /* --- TCL / Alcatel --------------------------------------------------- */
    tcl: 'TCL',
    alcatel: 'Alcatel',
    'alcatel one touch': 'Alcatel',
    'alcatel mobile': 'Alcatel',

    /* --- Transnacionales chinas de gama baja ---------------------------- */
    infinix: 'Infinix',
    tecno: 'Tecno',
    'tecno mobile': 'Tecno',
    itel: 'Itel',
    blackview: 'Blackview',
    oukitel: 'Oukitel',
    umidigi: 'Umidigi',
    doogee: 'Doogee',
    cubot: 'Cubot',
    ulefone: 'Ulefone',
    leeco: 'LeEco',
    'le eco': 'LeEco',
    coolpad: 'Coolpad',
    gionee: 'Gionee',
    meizu: 'Meizu',
    smartisan: 'Smartisan',
    vertu: 'Vertu',
    nothing: 'Nothing',
    'nothing phone': 'Nothing',

    /* --- Japonesas / coreanas ------------------------------------------- */
    sony: 'Sony',
    'sony ericsson': 'Sony Ericsson',
    'sony mobile': 'Sony',
    lg: 'LG',
    'lg electronics': 'LG',
    lge: 'LG',
    sharp: 'Sharp',
    kyocera: 'Kyocera',
    fujitsu: 'Fujitsu',
    panasonic: 'Panasonic',

    /* --- Americanas / europeas ------------------------------------------- */
    google: 'Google',
    apple: 'Apple',
    microsoft: 'Microsoft',
    amazon: 'Amazon',
    fairphone: 'Fairphone',
    essential: 'Essential',
    razer: 'Razer',
    'blackberry': 'BlackBerry',
    rim: 'BlackBerry',
    cat: 'CAT',
    'caterpillar': 'CAT',
    sonim: 'Sonim',
    crosscall: 'Crosscall',
    wiko: 'Wiko',
    archos: 'Archos',
    bq: 'BQ',
    'bq aquaris': 'BQ',
    hammer: 'Hammer',

    /* --- Cercanas al mercado mexicano ------------------------------------ */
    lanix: 'Lanix',
    zuum: 'Zuum',
    mitsui: 'Mitsui',
    blu: 'BLU',
    'blu products': 'BLU',
    positivo: 'Positivo',
    multilaser: 'Multilaser',
    asus: 'Asus',
    asustek: 'Asus',
    acer: 'Acer',
    lenovo: 'Lenovo',
    htc: 'HTC',
    micromax: 'Micromax',
    lava: 'Lava',
    karbonn: 'Karbonn',
    spice: 'Spice',
    energizer: 'Energizer'
};

/* =========================================================
   3. MARCA MADRE
   ---------------------------------------------------------
   Submarcas que en este catálogo pueden estar capturadas bajo el
   fabricante. Se usan como SEGUNDA opción: si el catálogo ya tiene
   "Poco", se usa "Poco"; si sólo tiene "Xiaomi", se usa "Xiaomi" en vez
   de inventar una marca nueva.
   ========================================================= */
const MARCA_MADRE = {
    Poco: 'Xiaomi',
    Redmi: 'Xiaomi',
    'Black Shark': 'Xiaomi',
    iQOO: 'Vivo',
    Honor: 'Huawei'
};

/* =========================================================
   4. PISTAS DE MARCA POR CÓDIGO DE MODELO
   ---------------------------------------------------------
   Cuando el equipo no publica marca (o publica algo genérico como
   "alps"), el código de modelo sigue siendo inequívoco en la mayoría de
   los fabricantes. Es el mismo criterio que usa cualquier catálogo
   técnico: el prefijo del modelo identifica al fabricante.

   Sólo patrones de alta confianza: si hay duda, no se adivina y el
   usuario elige la marca a mano.
   ========================================================= */
const PISTAS_MODELO = [
    { re: /^SM-[A-Z]\d/i, marca: 'Samsung' },            // SM-A155M, SM-S911B
    { re: /^GT-[A-Z]\d/i, marca: 'Samsung' },            // Galaxy antiguos
    { re: /^(?:XT\d{3,}|MOT-)/i, marca: 'Motorola' },    // XT2343, MOT-…
    { re: /^CPH\d{3,}/i, marca: 'Oppo' },                // CPH2xxx
    { re: /^RMX\d{3,}/i, marca: 'Realme' },              // RMX3xxx
    { re: /^(?:LM-|LG-)/i, marca: 'LG' },                // LM-G900
    { re: /^Pixel\b/i, marca: 'Google' },
    { re: /^(?:TA-\d{3,}|Nokia\b)/i, marca: 'Nokia' },
    /* Xiaomi: código interno con formato AÑO+MES (25078PC3EG, M2012K11AG) */
    { re: /^2\d{3}[A-Z]{2,3}\d[A-Z]{1,3}$/i, marca: 'Xiaomi' },
    { re: /^M2\d{3}[A-Z]\d/i, marca: 'Xiaomi' },
    { re: /^(?:Redmi|POCO|Mi)\s/i, marca: 'Xiaomi' },
    /* Huawei / Honor: hardware del catálogo tipo CLT-L29, HRY-LX1 */
    { re: /^(?:ANE|CLT|ELE|VOG|LYA|MAR|JSN|PRA|FIG|BLA|MHA|EVA|WAS)-/i, marca: 'Huawei' },
    { re: /^(?:HRY|BND|LLD|COL|LIO|DUA|YAL|CRT|ANY|ELI|RKY|TNY)-/i, marca: 'Honor' },
    { re: /^(?:ASUS_|ZS\d{3}|ZE\d{3})/i, marca: 'Asus' },
    { re: /^(?:TB-|Lenovo\s)/i, marca: 'Lenovo' },
    { re: /^ZTE\s/i, marca: 'ZTE' },
    { re: /^Infinix\s/i, marca: 'Infinix' },
    { re: /^TECNO\s/i, marca: 'Tecno' },
    { re: /^itel\s/i, marca: 'Itel' },
    { re: /^Nubia\s/i, marca: 'Nubia' }
];

/* =========================================================
   5. MARCA CANÓNICA
   ========================================================= */
/**
 * Limpia el nombre del fabricante que llega del teléfono.
 * "Xiaomi Communications Co., Ltd." → "Xiaomi"
 */
function limpiarFabricante(valor) {
    const txt = String(valor ?? '').trim();
    if (!txt) return '';
    return txt
        .replace(RE_FORMA_LEGAL, ' ')
        .replace(RE_RUIDO_FABRICANTE, ' ')
        .replace(/[.,;:/\\|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/* Busca el alias probando el texto completo y luego palabra por palabra,
   para que "Motorola Mobility" o "ZTE Corporation" también resuelvan. */
function buscarAlias(texto) {
    const normalizado = normalizar(texto);
    if (!normalizado) return null;
    if (ALIAS_MARCA[normalizado]) return ALIAS_MARCA[normalizado];

    for (const palabra of normalizado.split(' ')) {
        if (ALIAS_MARCA[palabra]) return ALIAS_MARCA[palabra];
    }

    /* Última pasada: alguna palabra del catálogo contenida en el texto
       ("Black Shark Technology" ya se resuelve arriba, pero por si acaso). */
    for (const [alias, canonico] of Object.entries(ALIAS_MARCA)) {
        if (alias.includes(' ') && normalizado.includes(alias)) return canonico;
    }
    return null;
}

/**
 * Un valor crudo del teléfono → marca utilizable.
 * Devuelve null cuando el valor es "sin dato" (unknown, alps, …): es
 * preferible dejar el combo vacío a inventar una marca.
 */
function marcaCanonica(valor) {
    const txt = String(valor ?? '').trim();
    if (!txt) return null;
    if (MARCAS_GENERICAS.has(normalizar(txt))) return null;

    const alias = buscarAlias(txt);
    if (alias) return alias;

    /* Sin alias conocido: se conserva el nombre limpio que reportó el
       equipo (recortado), para que el mapeo todavía pueda encontrarlo en
       el catálogo por coincidencia exacta o aproximada. */
    const limpio = limpiarFabricante(txt);
    if (!limpio || MARCAS_GENERICAS.has(normalizar(limpio))) return null;
    return limpio.slice(0, 60);
}

/* Marca deducida del código de modelo (última opción, ver PISTAS_MODELO). */
function marcaPorModelo(modelo) {
    const txt = String(modelo ?? '').trim();
    if (!txt || txt.length < 3) return null;
    for (const pista of PISTAS_MODELO) {
        if (pista.re.test(txt)) return pista.marca;
    }
    return null;
}

/* =========================================================
   6. MARCAS QUE PUBLICA EL EQUIPO
   ========================================================= */
/* Propiedades de marca, en orden de preferencia comercial.
   `ro.product.brand` es la que distingue POCO / Redmi de Xiaomi y la que
   publica "moto" en Motorola; `ro.product.manufacturer` es el fabricante
   legal ("Xiaomi Communications Co., Ltd."). Se usan las dos. */
const CAMPOS_MARCA = [
    'ro.product.brand',
    'ro.product.vendor.brand',
    'ro.product.system.brand',
    'ro.product.odm.brand',
    'ro.product.manufacturer',
    'ro.product.vendor.manufacturer',
    'ro.product.system.manufacturer',
    'ro.product.odm.manufacturer'
];

/* Propiedades del modelo, también en orden de preferencia: primero los
   nombres comerciales que publican algunas capas (Motorola, OPPO y varios
   fabricantes chinos) y al final el código interno. */
const CAMPOS_MODELO = [
    'ro.product.marketname',
    'ro.config.marketing_name',
    'ro.product.marketing_name',
    'ro.product.vendor.marketname',
    'ro.product.odm.marketname',
    'ro.system.marketname',
    'ro.vendor.marketname',
    'ro.product.model',
    'ro.product.vendor.model',
    'ro.product.odm.model'
];

/* Primer valor no vacío de una lista de propiedades. */
function primerValor(props, candidatas) {
    for (const clave of candidatas) {
        const valor = props?.[clave];
        if (valor != null && String(valor).trim() !== '') return String(valor).trim();
    }
    return null;
}

/**
 * Todas las marcas que el equipo deja entrever, en orden de preferencia:
 *   1. la marca comercial (ro.product.brand),
 *   2. su marca madre (Poco → Xiaomi),
 *   3. el fabricante legal (ro.product.manufacturer),
 *   4. la deducida del código de modelo (SM-… → Samsung).
 *
 * @param {object} props    Todas las propiedades de `getprop`.
 * @param {string} [modelo] Código/nombre de modelo, para la pista final.
 * @returns {{marca: string|null, fabricante: string|null, candidatas: string[]}}
 */
function marcasDelTelefono(props = {}, modelo = null) {
    const comerciales = [];
    const candidatas = [];

    const agregar = valor => {
        const marca = marcaCanonica(valor);
        if (!marca) return;
        const clave = normalizar(marca);
        if (candidatas.some(c => normalizar(c) === clave)) return;
        candidatas.push(marca);
    };

    for (const clave of CAMPOS_MARCA) {
        const crudo = props?.[clave];
        if (crudo == null || String(crudo).trim() === '') continue;
        const marca = marcaCanonica(crudo);
        if (!marca) continue;
        comerciales.push(marca);
        agregar(marca);
        /* Justo después de la marca comercial va su marca madre. */
        if (MARCA_MADRE[marca]) agregar(MARCA_MADRE[marca]);
    }

    const pista = marcaPorModelo(modelo || primerValor(props, CAMPOS_MODELO));
    if (pista) {
        agregar(pista);
        if (MARCA_MADRE[pista]) agregar(MARCA_MADRE[pista]);
    }

    /* Fabricante legal aparte de la marca comercial: en la ficha se ven
       los dos ("Marca: Poco", "Fabricante: Xiaomi"). */
    const fabricante = marcaCanonica(primerValor(props, [
        'ro.product.manufacturer',
        'ro.product.vendor.manufacturer',
        'ro.product.system.manufacturer',
        'ro.product.odm.manufacturer'
    ])) || pista || comerciales[0] || null;

    return {
        marca: candidatas[0] || null,
        fabricante,
        candidatas,
        /* Textos TAL CUAL los publicó el equipo ("POCO", "moto", "Xiaomi
           Communications Co., Ltd."). La capa de datos los compara contra el
           catálogo real (resolverMarcaEnCatalogo) antes de dar de alta una
           marca nueva: así cualquier marca capturada a mano se reconoce. */
        valores: valoresMarca(props)
    };
}

/* =========================================================
   7. MODELOS COMERCIALES CONOCIDOS
   ---------------------------------------------------------
   Fabricantes como Xiaomi, OPPO o Samsung sólo publican el CÓDIGO del
   modelo, no el nombre con el que se vende. Esta tabla traduce los
   códigos verificados; lo que no esté aquí se queda con el código tal
   cual (nunca se inventa un nombre comercial).

   Formato: llave = código NORMALIZADO, valor = { nombre, marca }.
   El nombre imita el estilo del catálogo (scripts/celulares-catalogos.sql):
   sin prefijo del fabricante, p. ej. "Galaxy A15", "POCO C85", "Redmi 15C".
   ========================================================= */
const MODELOS_CONOCIDOS = {
    /* Xiaomi / POCO / Redmi (código = AÑO+MES + serie + región) */
    '25078pc3eg': { nombre: 'POCO C85', marca: 'Poco' },
    '25078pc3ee': { nombre: 'POCO C85', marca: 'Poco' },
    '25078ra3ea': { nombre: 'Redmi 15C', marca: 'Redmi' }
};

/** Código de modelo → { nombre, marca } | null. */
function modeloComercial(codigo) {
    const clave = normalizar(codigo).replace(/\s+/g, '');
    if (!clave) return null;
    const encontrado = MODELOS_CONOCIDOS[clave];
    return encontrado ? { ...encontrado } : null;
}

/**
 * Resuelve el modelo que publica el equipo.
 * Devuelve:
 *   crudo      → el texto tal cual lo reportó el teléfono (para guardarlo)
 *   modelo     → el nombre comercial si el código es conocido; si no, crudo
 *   candidatos → [comercial, crudo, otros nombres comerciales publicados]
 *                para que la capa de datos pueda buscar cualquiera de ellos
 *                en el catálogo antes de dar de alta uno nuevo.
 */
function modelosDelTelefono(props = {}) {
    const crudo = primerValor(props, CAMPOS_MODELO);
    const publicados = [];
    for (const clave of CAMPOS_MODELO) {
        const valor = props?.[clave];
        if (valor == null || String(valor).trim() === '') continue;
        const texto = String(valor).trim();
        if (!publicados.some(p => normalizar(p) === normalizar(texto))) publicados.push(texto);
    }

    const comercial = modeloComercial(crudo);
    const candidatos = [];
    if (comercial?.nombre) candidatos.push(comercial.nombre);
    for (const texto of publicados) {
        if (!candidatos.some(c => normalizar(c) === normalizar(texto))) candidatos.push(texto);
    }

    return {
        modelo: comercial?.nombre || crudo,
        modeloCrudo: crudo,
        modeloComercial: comercial,
        candidatos
    };
}

/* =========================================================
   9. RESOLUCIÓN CONTRA EL CATÁLOGO REAL
   ---------------------------------------------------------
   El catálogo dbo.CelularesMarcas es la ÚNICA fuente de marcas. Aquí no
   hay ninguna lista de marcas "válidas": se compara lo que reporta el
   teléfono contra lo que YA está capturado en el catálogo, con
   tolerancia a variantes. Consecuencias:

     · Si mañana se captura "Mitsui", "Along", "MC32020" o cualquier otra
       marca en el catálogo, los equipos que la reporten se reconocen sin
       tocar este archivo.
     · Si un equipo reporta un texto que no se parece a nada del catálogo,
       se devuelve `item: null` con el nombre limpio: la capa de datos
       decide si lo da de alta.
     · Los sinónimos que NO se parecen al nombre del catálogo
       ("moto" → "Motorola") viven en dbo.CelularesMarcaAlias (datos, no
       código); ALIAS_MARCA queda sólo como respaldo si esa tabla no está
       instalada.
   ========================================================= */

/** Distancia de edición (Levenshtein): tolera dedazos y variantes.
 *  "Samsumg" → "Samsung" = 1. Los nombres son cortos, el costo es nulo. */
function distanciaEdicion(a, b) {
    if (a === b) return 0;
    if (!a) return String(b || '').length;
    if (!b) return String(a || '').length;

    let previa = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const actual = [i];
        for (let j = 1; j <= b.length; j++) {
            const costo = a[i - 1] === b[j - 1] ? 0 : 1;
            actual[j] = Math.min(previa[j] + 1, actual[j - 1] + 1, previa[j - 1] + costo);
        }
        previa = actual;
    }
    return previa[b.length];
}

/** Índice comparable del catálogo: [{ Id, Nombre, clave, palabras }]. */
function indiceDeCatalogo(catalogo = []) {
    const lista = Array.isArray(catalogo) ? catalogo : [];
    const indice = [];
    const vistas = new Set();

    for (const item of lista) {
        const nombre = String(item?.Nombre ?? item?.nombre ?? '').trim();
        if (!nombre) continue;
        const clave = normalizar(nombre);
        if (!clave || vistas.has(clave)) continue;
        vistas.add(clave);
        indice.push({
            Id: item.Id ?? item.IdMarcaCelular ?? null,
            Nombre: nombre,
            clave,
            palabras: clave.split(' ')
        });
    }
    return indice;
}

/**
 * Qué tanto se parece un valor reportado por el equipo a un nombre del
 * catálogo. 0 = no se parece (no se adivina).
 *
 *   100  iguales
 *    90  el catálogo aparece completo dentro del texto
 *        ("Samsung" ⊂ "Samsung Electronics Co., Ltd.")
 *    88  el texto aparece completo dentro del nombre del catálogo
 *        ("Xiaomi" ⊂ "Xiaomi Communications")
 *    70  prefijo de 4+ letras ("moto" ⊂ "motorola")
 *    60  una letra de diferencia (dedazo)
 *    55  dos letras de diferencia en nombres largos
 */
function puntuarMarca(valorCrudo, entrada) {
    const crudo = normalizar(valorCrudo);
    if (!crudo || !entrada?.clave) return 0;
    if (MARCAS_GENERICAS.has(crudo)) return 0;

    if (crudo === entrada.clave) return 100;

    const palabrasCrudo = crudo.split(' ');

    /* Todas las palabras del catálogo están en lo reportado. */
    if (entrada.clave.length >= 3 && entrada.palabras.every(p => palabrasCrudo.includes(p))) {
        return 90;
    }

    /* Todo lo reportado está en el nombre del catálogo. */
    if (crudo.length >= 4 && palabrasCrudo.every(p => entrada.palabras.includes(p))) {
        return 88;
    }

    const porPrefijo = entrada.clave.startsWith(crudo) ? crudo.length
        : (crudo.startsWith(entrada.clave) ? entrada.clave.length : 0);
    if (porPrefijo >= 4) return 70;

    const d = distanciaEdicion(crudo, entrada.clave);
    if (d === 1 && Math.max(crudo.length, entrada.clave.length) >= 4) return 60;
    /* Dos letras de diferencia (incluye letras cambiadas de lugar:
       "Samsnug" → "Samsung") sólo en nombres de 6+ letras, para no
       confundir marcas cortas como "Poco" con "Oppo". */
    if (d === 2 && Math.max(crudo.length, entrada.clave.length) >= 6) return 55;

    return 0;
}

/* Mapa de alias normalizado → nombre de marca (acepta Map u objeto). */
function mapaDeAlias(alias) {
    if (alias instanceof Map) return alias;
    const mapa = new Map();
    for (const [clave, valor] of Object.entries(alias || ALIAS_MARCA)) {
        const k = normalizar(clave);
        if (k && valor) mapa.set(k, valor);
    }
    return mapa;
}

/**
 * Resuelve la marca de un equipo contra el catálogo real.
 *
 * @param {string[]} valores  Lo que reporta el equipo, en orden de
 *                            preferencia (ver marcasDelTelefono().valores).
 * @param {object} opciones
 *        catalogo → [{ Id, Nombre }] leído de dbo.CelularesMarcas
 *        alias    → Map normalizado → nombre de marca
 *                   (dbo.CelularesMarcaAlias); si no se pasa, se usa
 *                   ALIAS_MARCA como respaldo.
 * @returns {null | {item, nombre, puntaje, motivo, valor, exacto}}
 *        item   → fila del catálogo ({ Id, Nombre }) o null si no existe
 *        nombre → nombre con el que se debería dar de alta (Title Case)
 */
function resolverMarcaEnCatalogo(valores = [], opciones = {}) {
    const indice = indiceDeCatalogo(opciones.catalogo);
    const aliasMapa = mapaDeAlias(opciones.alias);
    const lista = (Array.isArray(valores) ? valores : [valores])
        .map(v => String(v ?? '').trim())
        .filter(Boolean);

    let mejor = null;
    const considerar = (candidato, orden) => {
        if (!candidato) return;
        const previo = mejor;
        if (!previo
            || candidato.puntaje > previo.puntaje
            || (candidato.puntaje === previo.puntaje && orden < previo.orden)) {
            mejor = { ...candidato, orden };
        }
    };

    lista.forEach((texto, orden) => {
        const clave = normalizar(texto);
        if (!clave || MARCAS_GENERICAS.has(clave)) return;

        /* 1. Alias registrado / aprendido (dbo.CelularesMarcaAlias). */
        const porAlias = aliasMapa.get(clave);
        if (porAlias) {
            const entrada = indice.find(e => e.clave === normalizar(porAlias))
                || indice.find(e => puntuarMarca(porAlias, e) >= 70);
            considerar({
                item: entrada ? { Id: entrada.Id, Nombre: entrada.Nombre } : null,
                nombre: entrada ? entrada.Nombre : String(porAlias).trim(),
                puntaje: 99,
                motivo: 'alias',
                valor: texto
            }, orden);
            return;
        }

        /* 2. El catálogo mismo: cualquier marca capturada a mano se
              reconoce aquí sin tocar código. */
        for (const entrada of indice) {
            const puntaje = puntuarMarca(texto, entrada);
            if (!puntaje) continue;
            considerar({
                item: { Id: entrada.Id, Nombre: entrada.Nombre },
                nombre: entrada.Nombre,
                puntaje,
                motivo: puntaje === 100 ? 'exacto' : 'parecido',
                valor: texto
            }, orden);
        }

        /* 3. Sinónimos del equipo ("moto" → "Motorola"). Si el sinónimo
              no está capturado en el catálogo pero sí su marca madre
              ("Poco" → "Xiaomi", "Honor" → "Huawei"), se usa la madre: es
              preferible a dar de alta una marca nueva que en realidad es
              una submarca ya catalogada. */
        const sinonimo = buscarAlias(texto);
        if (sinonimo) {
            const entrada = indice.find(e => e.clave === normalizar(sinonimo));
            const madre = !entrada ? MARCA_MADRE[sinonimo] : null;
            const entradaMadre = madre
                ? indice.find(e => e.clave === normalizar(madre))
                : null;
            const elegida = entrada || entradaMadre || null;
            considerar({
                item: elegida ? { Id: elegida.Id, Nombre: elegida.Nombre } : null,
                nombre: elegida ? elegida.Nombre : sinonimo,
                /* La marca madre vale un poco menos que un alias literal:
                   si otro valor del equipo coincide exacto (100), gana. */
                puntaje: entrada ? 95 : (entradaMadre ? 92 : 95),
                motivo: entrada ? 'sinonimo' : (entradaMadre ? 'marca-madre' : 'sinonimo'),
                valor: texto
            }, orden);
        }
    });

    if (!mejor) return null;
    return { ...mejor, exacto: mejor.puntaje >= 99 };
}

/** Los textos de marca que publica el equipo, sin repetir y sin vacíos. */
function valoresMarca(props = {}) {
    const valores = [];
    for (const clave of CAMPOS_MARCA) {
        const valor = props?.[clave];
        const texto = String(valor ?? '').trim();
        if (!texto) continue;
        if (valores.some(v => normalizar(v) === normalizar(texto))) continue;
        valores.push(texto);
    }
    return valores;
}

module.exports = {
    normalizar,
    ALIAS_MARCA,
    MARCA_MADRE,
    PISTAS_MODELO,
    MODELOS_CONOCIDOS,
    CAMPOS_MARCA,
    CAMPOS_MODELO,
    limpiarFabricante,
    marcaCanonica,
    marcaPorModelo,
    marcasDelTelefono,
    modeloComercial,
    modelosDelTelefono,
    /* resolución contra el catálogo real */
    distanciaEdicion,
    indiceDeCatalogo,
    puntuarMarca,
    resolverMarcaEnCatalogo,
    valoresMarca
};
