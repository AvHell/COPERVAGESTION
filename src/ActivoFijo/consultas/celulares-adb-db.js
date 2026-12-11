/* =========================================================
   CELULARES — CAPA DE DATOS DEL ALTA POR USB (ADB)
   ---------------------------------------------------------
   Responsabilidades de este archivo:
     1. Cargar los catálogos que llenan los combos del formulario.
     2. Mapear lo que devuelve ADB (texto libre) contra los catálogos
        de la base para obtener los Ids (marca, modelo, SO).
     3. Guardar el alta reutilizando celularesDB.crear(), que ya hace
        la transacción, el INSERT en CelularesEquipos y el registro en
        CelularesStockNumeros con Estado = 'Asignado'.

   No contiene lógica de ADB (ver celulares-adb.js) ni de interfaz.

   Esquema esperado (no se inventa ninguna columna):
     scripts/celulares-modulo.sql  → CelularesEquipos y catálogos
     scripts/celulares-adb.sql     → tablas aditivas de este módulo
   ========================================================= */
const { getPool, sql } = require('../../js/db/conexion');
const celularesDB = require('./celulares');
const marcasMod = require('./celulares-marcas');
const log = require('../../js/log-local');

const LOG = 'celulares-adb.log';

/* Campos que este módulo puede escribir en CelularesEquipos. Funciona como
   lista blanca: cualquier otra llave que llegue del renderer se descarta. */
const CAMPOS_PERMITIDOS = [
    /* El IMEI NO se lee del teléfono (restricción del proyecto). Si el
       operador lo necesita, lo teclea a mano en el formulario y aquí sólo se
       almacena lo capturado: IMEI1/IMEI2 entran como dato MANUAL. */
    'IMEI1', 'IMEI2',
    'NombreTelefono', 'IdMarcaCelular', 'IdModeloCelular', 'IdSistemaOperativoCelular',
    'NoTelefono', 'IdCompaniaCelular', 'IdUsuarioAsignado', 'CorreoAsignado',
    'IdCartera', 'IdCoordinadorCelular', 'IdGerenteCelular', 'NoTelefonoAnterior',
    'IdUsuarioAsigno', 'FechaAsignacion', 'RespaldoWA', 'LineaNueva',
    'Observaciones', 'IdPuesto', 'IdGestorCelular', 'RevisionResponsiva'
];

/* Llaves que viajan como ARREGLOS y por eso no se convierten a texto:
   `Lineas` (varias líneas por teléfono) e `IdAccesorios`. Quien las valida y
   normaliza es celularesDB.crear()/actualizar(); aquí sólo se dejan pasar.
   No van en CAMPOS_PERMITIDOS para no caer en el String(...) del final. */
const CAMPOS_ARREGLO = ['Lineas', 'IdAccesorios'];

/* Llaves que son Ids numéricos: se convierten para no meter basura en SQL. */
const CAMPOS_ID = [
    'IdMarcaCelular', 'IdModeloCelular', 'IdSistemaOperativoCelular', 'IdCompaniaCelular',
    'IdUsuarioAsignado', 'IdCartera', 'IdCoordinadorCelular', 'IdGerenteCelular',
    'IdUsuarioAsigno', 'IdPuesto', 'IdGestorCelular'
];

/* Columnas BIT que el usuario marca con una casilla. */
const CAMPOS_BIT = ['RespaldoWA', 'LineaNueva'];

/* ¿CelularesModelos tiene IdMarcaCelular? null = sin comprobar todavía.
   Se comprueba una sola vez por proceso para no repetir la consulta ni
   llenar el log de avisos en cada carga de la página. */
let soporteMarcaModelos = null;

/* =========================================================
   UTILIDADES DE NORMALIZACIÓN
   ========================================================= */
/**
 * Deja un texto comparable: minúsculas, sin acentos y con un solo espacio.
 * "Samsung " / "SAMSUNG" / "samsúng" → "samsung".
 */
function normalizar(valor) {
    return String(valor ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

/* "Android 14" → "14": sirve para comparar versiones con nombres del catálogo. */
function soloVersion(valor) {
    const txt = normalizar(valor).replace(/\bandroid\b/g, '').trim();
    const m = txt.match(/\d+(?:\.\d+)?/);
    return m ? m[0] : '';
}

/**
 * Busca un valor en un catálogo [{ Id, Nombre }].
 * Devuelve { Id, Nombre, exacto } o null.
 *
 *  - exacto:  coincidencia normalizada completa.
 *  - parcial: el texto detectado contiene al del catálogo o viceversa
 *             (p. ej. ADB dice "SM-A155M" y el catálogo "A155M").
 *
 * El parcial se devuelve marcado como `exacto: false` para que la UI pueda
 * pedir confirmación o dejar el combo seleccionado pero avisando.
 */
function buscarEnCatalogo(lista, valor, comparador = normalizar) {
    const objetivo = comparador(valor);
    if (!objetivo || !Array.isArray(lista) || lista.length === 0) return null;

    const exacto = lista.find(item => comparador(item.Nombre) === objetivo);
    if (exacto) return { Id: exacto.Id, Nombre: exacto.Nombre, exacto: true };

    const parcial = lista.find(item => {
        const nombre = comparador(item.Nombre);
        if (!nombre) return false;
        return objetivo.includes(nombre) || nombre.includes(objetivo);
    });
    if (parcial) return { Id: parcial.Id, Nombre: parcial.Nombre, exacto: false };

    return null;
}

/* =========================================================
   CATÁLOGOS PARA LOS COMBOS
   ========================================================= */
/**
 * Todo lo que necesita el formulario en una sola llamada.
 * Se delega en el módulo de celulares para no duplicar consultas.
 */
async function cargarCatalogos() {
    try {
        const catalogos = await celularesDB.catalogos();

        /* El catálogo genérico de modelos sólo trae { Id, Nombre }; para el
           combo de este formulario hace falta saber a qué marca pertenece y
           así filtrarlo. Si la consulta falla, se devuelve el catálogo tal
           cual y el combo muestra todos los modelos (sin filtro). */
        catalogos.modelos = await marcarMarcaDeModelos(catalogos.modelos);

        /* Gerente y coordinador asignados a cada cartera. El formulario los
           usa para recortar los combos al elegir la cartera, igual que en la
           pantalla principal de Celulares. Si la tabla puente no existe se
           devuelve la lista con nulls y los combos quedan completos. */
        catalogos.responsables = await responsablesDeCarteras();

        /* Alias de marca: la traducción "lo que reporta el teléfono" →
           "marca del catálogo" vive en la base (dbo.CelularesMarcaAlias),
           no en el código. Se refresca en cada carga. */
        await cargarAliasMarcas();

        log.info(LOG, 'Catálogos cargados', {
            marcas: catalogos.marcas?.length,
            modelos: catalogos.modelos?.length,
            sistemasOperativos: catalogos.sistemasOperativos?.length,
            accesorios: catalogos.accesorios?.length,
            responsables: catalogos.responsables?.length
        });
        return { ok: true, catalogos };
    } catch (err) {
        log.error(LOG, 'Error al cargar catálogos: ' + err.message, err);
        return {
            ok: false,
            codigo: 'DB_CATALOGOS',
            mensaje: 'No se pudieron cargar los catálogos desde SQL Server: ' + err.message,
            ayuda: 'Revisa la conexión a la base de datos (menú de configuración) y que el script scripts/celulares-modulo.sql esté aplicado.'
        };
    }
}

/**
 * Gerente y coordinador de cada cartera (tabla puente
 * CelularesCarteraResponsables, ver scripts/celulares-carteras-responsables.sql).
 *
 * Nunca lanza: si el script no está aplicado o la consulta falla, devuelve la
 * lista de carteras sin responsables y los combos del alta quedan completos.
 */
async function responsablesDeCarteras() {
    try {
        const responsables = await celularesDB.responsablesCarteras();
        return Array.isArray(responsables) ? responsables : [];
    } catch (err) {
        log.warn(LOG, 'No se pudieron leer los responsables por cartera: ' + err.message);
        return [];
    }
}

/**
 * Añade IdMarcaCelular a cada modelo del catálogo.
 * No modifica la tabla: sólo agrega el dato para poder filtrar el combo.
 */
async function marcarMarcaDeModelos(modelos = []) {
    if (!Array.isArray(modelos) || modelos.length === 0) return modelos;

    /* Si el catálogo ya viene con la marca (consultarCatalogo la selecciona
       cuando la columna existe) no hace falta otra consulta. */
    if (modelos.every(m => m && Object.prototype.hasOwnProperty.call(m, 'IdMarcaCelular'))) {
        soporteMarcaModelos = true;
        return modelos;
    }

    if (soporteMarcaModelos === null) soporteMarcaModelos = await existeColumnaMarcaModelo();
    if (!soporteMarcaModelos) return modelos;

    try {
        const pool = await getPool();
        const r = await pool.request().query(`
            SELECT IdModeloCelular AS Id, IdMarcaCelular
            FROM dbo.CelularesModelos
        `);
        const marcaPorModelo = new Map(r.recordset.map(f => [f.Id, f.IdMarcaCelular]));
        return modelos.map(m => ({ ...m, IdMarcaCelular: marcaPorModelo.get(m.Id) ?? null }));
    } catch (err) {
        /* Si la consulta falla, el combo se queda sin filtro: nunca se rompe. */
        log.warn(LOG, 'No se pudo leer la marca de los modelos: ' + err.message);
        return modelos;
    }
}

/**
 * Comprueba en el diccionario de datos si existe la columna.
 * Evita provocar el error 207 (Invalid column name) en cada carga.
 */
async function existeColumnaMarcaModelo() {
    try {
        const pool = await getPool();
        const r = await pool.request().query(`
            SELECT 1 AS Existe
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = 'dbo'
              AND TABLE_NAME   = 'CelularesModelos'
              AND COLUMN_NAME  = 'IdMarcaCelular'
        `);
        const existe = r.recordset.length > 0;
        if (existe) {
            log.info(LOG, 'CelularesModelos tiene IdMarcaCelular: el combo de modelos se filtra por marca.');
        } else {
            log.info(LOG, 'CelularesModelos no tiene IdMarcaCelular: el combo de modelos se muestra completo.');
        }
        return existe;
    } catch (err) {
        log.warn(LOG, 'No se pudo comprobar IdMarcaCelular en CelularesModelos: ' + err.message);
        return false;
    }
}

/* =========================================================
   ALIAS DE MARCA — DATOS EN LA BASE, NO EN EL CÓDIGO
   ---------------------------------------------------------
   dbo.CelularesMarcaAlias guarda "texto que reporta el equipo" →
   "marca del catálogo" ("moto" → "Motorola", "Mi" → "Xiaomi"). Se lee una
   vez por carga de catálogos y se AMPLÍA SOLA: cada vez que un equipo se
   resuelve con un texto que no coincidía literalmente con el catálogo, se
   aprende la pareja y la siguiente lectura ya es exacta.

   Así la lista de marcas no vive en el código: una marca nueva capturada a
   mano en el catálogo (Mitsui, Along, MC32020, la que sea) se reconoce en
   la siguiente lectura sin tocar un solo archivo.

   Si la tabla no está instalada (scripts/celulares-marca-alias.sql), todo
   sigue funcionando: se compara contra el catálogo y se usa el
   diccionario de respaldo de celulares-marcas.js.
   ========================================================= */
let _aliasMarca = new Map();       // normalizado(texto) → Nombre de la marca
let _aliasInstalado = null;        // null = todavía sin comprobar

async function aliasTablaInstalada() {
    if (_aliasInstalado !== null) return _aliasInstalado;
    try {
        const pool = await getPool();
        const r = await pool.request().query(`
            SELECT 1 AS Existe
            FROM INFORMATION_SCHEMA.TABLES
            WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'CelularesMarcaAlias'
        `);
        _aliasInstalado = r.recordset.length > 0;
        if (_aliasInstalado) {
            log.info(LOG, 'CelularesMarcaAlias instalada: los alias de marca se leen de la base.');
        } else {
            log.warn(LOG, 'CelularesMarcaAlias no existe: se usa el catálogo y el diccionario de respaldo. Ejecuta scripts/celulares-marca-alias.sql.');
        }
    } catch (err) {
        _aliasInstalado = false;
        log.warn(LOG, 'No se pudo comprobar CelularesMarcaAlias: ' + err.message);
    }
    return _aliasInstalado;
}

/** Carga los alias de la base en memoria (Map normalizado → marca). */
async function cargarAliasMarcas() {
    _aliasMarca = new Map();
    if (!(await aliasTablaInstalada())) return _aliasMarca;
    try {
        const pool = await getPool();
        const r = await pool.request().query(`
            SELECT a.Alias, m.Nombre AS Marca
            FROM dbo.CelularesMarcaAlias a
            INNER JOIN dbo.CelularesMarcas m ON m.IdMarcaCelular = a.IdMarcaCelular
        `);
        for (const fila of r.recordset) {
            const clave = normalizar(fila.Alias);
            if (clave && fila.Marca) _aliasMarca.set(clave, fila.Marca);
        }
        log.info(LOG, `Alias de marca cargados: ${_aliasMarca.size}`);
    } catch (err) {
        log.warn(LOG, 'No se pudieron leer los alias de marca: ' + err.message);
    }
    return _aliasMarca;
}

/**
 * Aprende (o confirma) la pareja texto-del-equipo → marca del catálogo.
 * Nunca lanza: si falla, la lectura del teléfono sigue igual.
 */
async function recordarAliasMarca(valorCrudo, marca) {
    try {
        const alias = String(valorCrudo ?? '').trim().slice(0, 150);
        const clave = normalizar(alias);
        if (!alias || !clave || !marca?.Id) return;
        if (_aliasMarca.get(clave) === marca.Nombre) return;
        if (!(await aliasTablaInstalada())) return;

        const pool = await getPool();
        await pool.request()
            .input('alias', sql.NVarChar(150), alias)
            .input('idMarca', sql.Int, marca.Id)
            .query(`
                IF NOT EXISTS (SELECT 1 FROM dbo.CelularesMarcaAlias WHERE Alias = @alias)
                    INSERT INTO dbo.CelularesMarcaAlias (Alias, IdMarcaCelular, Origen)
                    VALUES (@alias, @idMarca, N'equipo')
            `);
        _aliasMarca.set(clave, marca.Nombre);
        log.info(LOG, `Alias de marca aprendido: "${alias}" → ${marca.Nombre}`);
    } catch (err) {
        log.warn(LOG, `No se pudo guardar el alias "${valorCrudo}": ${err.message}`);
    }
}

/* =========================================================
   MAPEO DE LO DETECTADO POR ADB
   ========================================================= */
/**
 * Operador de la SIM contra el catálogo de compañías.
 * El teléfono publica el nombre del operador ("Telcel", "AT&T MX") o el
 * MCC/MNC; la capa ADB ya traduce el código al nombre del catálogo cuando lo
 * reconoce. Si no coincide, no se inventa nada: el combo queda vacío y el
 * operador lo elige a mano.
 */
function resolverCompania(detectado = {}, companias = []) {
    const candidatos = [detectado.operadorCompania, detectado.operador]
        .filter(valor => typeof valor === 'string' && valor.trim() !== '');

    for (const candidato of candidatos) {
        const encontrada = buscarEnCatalogo(companias, candidato);
        if (encontrada) return encontrada;
    }
    return null;
}

/**
 * Busca en el catálogo la PRIMERA de varias candidatas.
 *
 * Un teléfono publica varias marcas posibles (ver celulares-marcas.js): en un
 * POCO son "Poco" y, como marca madre, "Xiaomi". El catálogo de la empresa
 * puede tener capturada cualquiera de las dos, así que se prueban en orden y
 * se usa la que ya existe: nunca se da de alta una marca nueva si alguna
 * candidata ya estaba. Lo mismo para los nombres de modelo.
 */
function buscarCandidatosEnCatalogo(lista, candidatos = [], comparador = normalizar) {
    for (const candidato of candidatos) {
        if (typeof candidato !== 'string' || candidato.trim() === '') continue;
        const encontrado = buscarEnCatalogo(lista, candidato, comparador);
        if (encontrado) return { ...encontrado, candidato };
    }
    return null;
}

/* Une el valor principal con su lista de candidatas, sin repetir. */
function listaCandidatas(principal, candidatas = []) {
    const lista = [];
    for (const valor of [principal, ...(Array.isArray(candidatas) ? candidatas : [])]) {
        if (typeof valor !== 'string' || valor.trim() === '') continue;
        const clave = normalizar(valor);
        if (!clave || lista.some(v => normalizar(v) === clave)) continue;
        lista.push(valor.trim());
    }
    return lista;
}

/* Candidatos de marca de un equipo detectado, en orden de preferencia:
   primero los textos TAL CUAL los publicó el equipo ("POCO", "moto",
   "Xiaomi Communications Co., Ltd."), después su traducción y al final la
   pista deducida del modelo (SM-… → Samsung). */
function candidatasMarca(detectado = {}) {
    const principal = detectado.marca || detectado.fabricante || null;
    return listaCandidatas(principal, [
        ...(Array.isArray(detectado.marcaValores) ? detectado.marcaValores : []),
        ...(Array.isArray(detectado.marcaCandidatas) ? detectado.marcaCandidatas : []),
        detectado.fabricante
    ].filter(Boolean));
}

/**
 * La marca del equipo, resuelta contra el catálogo REAL de la base.
 *
 * No hay ninguna lista de marcas en el código: se compara lo que reporta el
 * teléfono con lo que ya está capturado en CelularesMarcas, usando los alias
 * de dbo.CelularesMarcaAlias para los casos que no se parecen al nombre
 * comercial ("moto" → "Motorola"). Si ninguna marca del catálogo se parece,
 * devuelve `item: null` y el `nombre` con el que se debería dar de alta.
 */
function resolverMarca(detectado = {}, catalogos = {}) {
    return marcasMod.resolverMarcaEnCatalogo(candidatasMarca(detectado), {
        catalogo: catalogos.marcas || [],
        alias: _aliasMarca
    });
}

/**
 * Resuelve marca, modelo y sistema operativo contra los catálogos.
 *
 * @param {object} detectado  Salida de celulares-adb.leerPropiedades().dispositivo
 * @param {object} catalogos  Salida de cargarCatalogos().catalogos
 * @returns {{marca, modelo, sistemaOperativo, compania, avisos: string[]}}
 */
function resolverMapeos(detectado = {}, catalogos = {}) {
    const avisos = [];

    /* Marca: se resuelve contra el catálogo real (CelularesMarcas) probando
       todos los textos que publicó el equipo. */
    const resuelta = resolverMarca(detectado, catalogos);
    const marca = resuelta?.item || null;

    if (!marca) {
        const sugerida = resuelta?.nombre;
        avisos.push(sugerida
            ? `La marca "${sugerida}" no existe en CelularesMarcas: agrégala o selecciónala manualmente.`
            : (candidatasMarca(detectado)[0]
                ? `La marca "${candidatasMarca(detectado)[0]}" no existe en CelularesMarcas. Selecciónala manualmente.`
                : 'El teléfono no reportó la marca. Selecciónala manualmente.'));
    } else if (resuelta.puntaje < 99) {
        /* Coincidencia no literal: se avisa y se aprende el alias para que
           la próxima lectura de ese mismo equipo (o marca) sea exacta. */
        avisos.push(resuelta.motivo === 'parecido'
            ? `La marca se aproximó a "${marca.Nombre}" (el equipo reporta "${resuelta.valor}"). Verifica que sea correcta.`
            : `El equipo reporta "${resuelta.valor}": se usó la marca "${marca.Nombre}" del catálogo.`);
        recordarAliasMarca(resuelta.valor, marca).catch(() => {});
    }

    const modelo = buscarCandidatosEnCatalogo(
        catalogos.modelos,
        listaCandidatas(detectado.modelo, detectado.modeloCandidatos)
    );
    if (!modelo) {
        avisos.push(detectado.modelo
            ? `El modelo "${detectado.modelo}" no existe en CelularesModelos. Selecciónalo manualmente.`
            : 'El teléfono no reportó el modelo. Selecciónalo manualmente.');
    } else if (detectado.modelo && normalizar(modelo.Nombre) !== normalizar(detectado.modelo)) {
        avisos.push(`El equipo reporta "${detectado.modelo}", pero en el catálogo está como "${modelo.Nombre}": se usó ese modelo.`);
    } else if (!modelo.exacto) {
        avisos.push(`El modelo se aproximó a "${modelo.Nombre}". Verifica que sea correcto.`);
    }

    const sistemaOperativo = buscarEnCatalogo(
        catalogos.sistemasOperativos,
        detectado.versionAndroid,
        soloVersion
    );
    if (!sistemaOperativo) {
        avisos.push(detectado.versionAndroid
            ? `La versión de Android ${detectado.versionAndroid} no coincide con CelularesSistemasOperativos. Selecciona el sistema operativo manualmente.`
            : 'El teléfono no reportó la versión de Android. Selecciona el sistema operativo manualmente.');
    } else if (!sistemaOperativo.exacto) {
        avisos.push(`El sistema operativo se aproximó a "${sistemaOperativo.Nombre}". Verifica que sea correcto.`);
    }

    /* Compañía: se deduce del operador que reporta la SIM. Es opcional; si
       no se reconoce, el combo se queda vacío sin bloquear el alta. */
    const compania = resolverCompania(detectado, catalogos.companias);
    const operadorSim = detectado.operador || detectado.operadorCompania;
    if (!compania && operadorSim) {
        avisos.push(`El operador del SIM "${operadorSim}" no está en CelularesCompanias. Selecciona la compañía manualmente.`);
    }

    return { marca, modelo, sistemaOperativo, compania, avisos };
}

/* =========================================================
   ALTA AUTOMÁTICA DE CATÁLOGOS FALTANTES
   ---------------------------------------------------------
   Los teléfonos reportan el modelo de fábrica ("Z2466") o uno comercial
   que todavía no existe en el catálogo. Sin esa fila el combo de modelos
   queda vacío y el alta no se puede guardar, así que cuando el valor es
   creíble se da de alta en el catálogo del módulo reutilizando
   celularesDB.crearCatalogo (que ya comprueba duplicados).
   ========================================================= */

/* ¿El texto merece una fila nueva en el catálogo? Descarta vacíos,
   "unknown", "N/A" y cadenas sin letras ni números. */
function sirveParaCatalogo(valor) {
    const txt = String(valor ?? '').trim();
    if (txt.length < 2 || txt.length > 100) return false;
    if (/^(unknown|unbekannt|desconocid[oa]|null|nil|n\/?a|none|default|generic|oem)$/i.test(txt)) return false;
    return /[a-z0-9]/i.test(txt);
}

/**
 * Nombre con el que se da de alta una marca nueva.
 * Limpia la forma legal y el ruido ("Xiaomi Communications Co., Ltd." →
 * "Xiaomi") y descarta los textos que claramente son una razón social
 * (más de 4 palabras): en ese caso es mejor que el usuario elija a mano.
 */
function nombreCreibleDeMarca(valor) {
    const limpio = marcasMod.limpiarFabricante(valor)
        .replace(/[.,;:/\\|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!sirveParaCatalogo(limpio)) return '';
    if (limpio.split(' ').length > 4) return '';

    /* Title Case como el resto del catálogo ("mitsui" → "Mitsui"), pero
       respetando las mayúsculas cuando el equipo ya las publicó bien. */
    if (limpio === limpio.toLowerCase() || limpio === limpio.toUpperCase()) {
        return limpio.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).slice(0, 100);
    }
    return limpio.slice(0, 100);
}

/* "14" o "Android 14" → "Android 14" (el nombre que usa el catálogo). */
function nombreSistemaOperativo(version) {
    const limpio = String(version ?? '').trim().replace(/^android\s*/i, '');
    return /^\d+(\.\d+)?$/.test(limpio) ? `Android ${limpio}` : '';
}

/**
 * Da de alta en los catálogos lo que el teléfono reportó y todavía no
 * existe. Devuelve qué se creó (para avisarlo en la interfaz) y qué no se
 * pudo crear, sin lanzar nunca.
 *
 * No se crean compañías: el nombre del operador que publica la SIM es
 * demasiado variable ("AT&T MX", "Telcel MX") y duplicaría el catálogo.
 */
async function asegurarCatalogos(detectado = {}, catalogos = {}) {
    const creados = [];
    const avisos = [];

    catalogos.marcas = catalogos.marcas || [];
    catalogos.modelos = catalogos.modelos || [];
    catalogos.sistemasOperativos = catalogos.sistemasOperativos || [];

    const alta = async (clave, lista, nombre, extra, etiqueta) => {
        const limpio = String(nombre || '').trim().replace(/\s+/g, ' ').slice(0, 100);
        try {
            const res = await celularesDB.crearCatalogo(clave, { Nombre: limpio, ...extra });
            if (!res?.ok) {
                avisos.push(`No se pudo agregar ${etiqueta.toLowerCase()} "${limpio}" al catálogo: ${res?.mensaje || 'error desconocido'}. Selecciónalo manualmente.`);
                return null;
            }
            const item = { Id: res.id ?? null, Nombre: limpio, exacto: true, ...extra };
            lista.push(item);
            creados.push(`${etiqueta} "${limpio}"`);
            log.info(LOG, `Catálogo ampliado: ${etiqueta} "${limpio}"`, { clave, Id: res.id ?? null });
            /* Si el INSERT no devolvió el Id, se vuelve a buscar en la lista. */
            return item.Id ? item : buscarEnCatalogo(lista, limpio);
        } catch (err) {
            avisos.push(`No se pudo agregar ${etiqueta.toLowerCase()} "${limpio}": ${err.message}. Selecciónalo manualmente.`);
            return null;
        }
    };

    /* Marca: se busca en el catálogo real; si ninguna se parece, se da de
       alta con el nombre ya limpio (o con el alias conocido, "moto" →
       "Motorola") y se guarda el alias para las próximas lecturas. */
    const resueltaMarca = resolverMarca(detectado, catalogos);
    let marca = resueltaMarca?.item || null;
    if (marca) {
        if (resueltaMarca.puntaje < 99) {
            await recordarAliasMarca(resueltaMarca.valor, marca);
        }
    } else {
        const nueva = nombreCreibleDeMarca(
            resueltaMarca?.nombre || candidatasMarca(detectado)[0]
        );
        if (nueva) marca = await alta('marcas', catalogos.marcas, nueva, {}, 'Marca');
        if (marca && resueltaMarca?.valor) {
            await recordarAliasMarca(resueltaMarca.valor, marca);
        }
    }

    const candidatosModelo = listaCandidatas(detectado.modelo, detectado.modeloCandidatos);
    let modelo = buscarCandidatosEnCatalogo(catalogos.modelos, candidatosModelo);
    if (!modelo) {
        const nuevo = candidatosModelo.find(sirveParaCatalogo);
        if (nuevo) {
            /* El modelo se liga a su marca para que el combo lo muestre al
               elegirla. */
            modelo = await alta('modelos', catalogos.modelos, nuevo,
                marca ? { IdMarcaCelular: marca.Id } : {}, 'Modelo');
        }
    }

    let sistemaOperativo = buscarEnCatalogo(
        catalogos.sistemasOperativos,
        detectado.versionAndroid,
        soloVersion
    );
    if (!sistemaOperativo) {
        const nombreSo = nombreSistemaOperativo(detectado.versionAndroid);
        if (nombreSo) {
            sistemaOperativo = await alta('sistemasOperativos', catalogos.sistemasOperativos, nombreSo, {}, 'Sistema operativo');
        }
    }

    return { creados, avisos, marca, modelo, sistemaOperativo };
}

/**
 * Variante para IPC: recibe lo detectado y devuelve los Ids ya resueltos
 * junto con los avisos. Sólo escribe en la base cuando hay que dar de alta
 * un catálogo faltante (`crearFaltantes`, activado por omisión).
 */
async function mapearDetectado(detectado = {}) {
    try {
        const res = await cargarCatalogos();
        if (!res.ok) return res;

        /* Alta automática de catálogos faltantes. */
        const creados = [];
        const avisosCatalogo = [];
        if (detectado.crearFaltantes !== false) {
            const alta = await asegurarCatalogos(detectado, res.catalogos);
            creados.push(...alta.creados);
            avisosCatalogo.push(...alta.avisos);
        }

        const mapeos = resolverMapeos(detectado, res.catalogos);
        return {
            ok: true,
            marca:             mapeos.marca,
            modelo:            mapeos.modelo,
            sistemaOperativo:  mapeos.sistemaOperativo,
            compania:          mapeos.compania,
            /* Catálogos que se dieron de alta en esta lectura. */
            creados,
            avisos:            [...avisosCatalogo, ...mapeos.avisos]
        };
    } catch (err) {
        log.error(LOG, 'Error al mapear el equipo detectado: ' + err.message, err);
        return { ok: false, mensaje: 'No se pudo mapear el equipo contra los catálogos: ' + err.message };
    }
}

/* =========================================================
   GUARDADO
   ========================================================= */
/* Copia sólo los campos permitidos y con el tipo correcto. */
function limpiarDatos(datos = {}) {
    const salida = {};
    for (const campo of CAMPOS_PERMITIDOS) {
        if (!Object.prototype.hasOwnProperty.call(datos, campo)) continue;
        const valor = datos[campo];

        if (CAMPOS_ID.includes(campo)) {
            const num = Number(valor);
            salida[campo] = Number.isInteger(num) && num > 0 ? num : null;
            continue;
        }
        if (CAMPOS_BIT.includes(campo)) {
            salida[campo] = valor === true || valor === 1 || valor === '1' || valor === 'true';
            continue;
        }
        if (campo === 'RevisionResponsiva') {
            const num = Number(valor);
            salida[campo] = Number.isInteger(num) && num > 0 ? num : 1;
            continue;
        }
        if (campo === 'FechaAsignacion') {
            salida[campo] = valor ? String(valor).slice(0, 10) : null;
            continue;
        }
        /* IMEI capturado a mano: se quitan espacios (a veces se copia
           "35 846706 398321 5") pero no se inventan dígitos. */
        if (campo === 'IMEI1' || campo === 'IMEI2') {
            salida[campo] = valor === '' || valor == null ? null : String(valor).replace(/\s+/g, '').trim();
            continue;
        }
        salida[campo] = valor === '' || valor == null ? null : String(valor).trim();
    }

    /* Arreglos: se copian sin tocar. Si la llave NO viene en los datos se deja
       fuera del resultado a propósito: celularesDB interpreta `undefined` como
       "no toques lo ya capturado" y `[]` como "el usuario borró todo". */
    for (const campo of CAMPOS_ARREGLO) {
        if (!Object.prototype.hasOwnProperty.call(datos, campo)) continue;
        if (Array.isArray(datos[campo])) salida[campo] = datos[campo];
    }

    return salida;
}

/**
 * Guarda el alta del teléfono.
 *
 * Reutiliza celularesDB.crear(), que:
 *   - valida requeridos y duplicados (número de teléfono),
 *   - abre una transacción,
 *   - inserta en CelularesEquipos con Activo = 1 e IdUsuarioAlta,
 *   - registra el historial,
 *   - inserta en CelularesStockNumeros con Estado = 'Asignado' cuando
 *     se capturó NoTelefono.
 *
 * @param {object} datos      Datos del formulario.
 * @param {number} idUsuario  Usuario de la sesión (viene del main process).
 */
async function guardarCelular(datos = {}, idUsuario = null) {
    try {
        if (!datos || typeof datos !== 'object') {
            return { ok: false, mensaje: 'No se recibieron los datos del teléfono.' };
        }

        const limpios = limpiarDatos(datos);

        /* Validaciones de este módulo (las de tipos y longitudes las hace
           celularesDB.crear). */
        if (!limpios.NombreTelefono) {
            return { ok: false, codigo: 'FALTA_NOMBRE', mensaje: 'El nombre del teléfono es obligatorio.' };
        }
        if (!limpios.IdMarcaCelular) {
            return { ok: false, codigo: 'FALTA_MARCA', mensaje: 'Selecciona la marca del teléfono.' };
        }
        if (!limpios.IdPuesto) {
            return { ok: false, codigo: 'FALTA_PUESTO', mensaje: 'Selecciona el puesto del responsable.' };
        }
        /* El IMEI es manual; se revisa el formato antes de llegar a SQL para
           no guardar un dato que después no sirve para identificar el
           equipo (y que además tiene índice único en la tabla). */
        for (const campo of ['IMEI1', 'IMEI2']) {
            const imei = limpios[campo];
            if (imei && !/^\d{14,16}$/.test(imei)) {
                return {
                    ok: false,
                    codigo: 'IMEI_INVALIDO',
                    mensaje: `${campo === 'IMEI1' ? 'El IMEI 1' : 'El IMEI 2'} debe tener 15 dígitos (sólo números).`,
                    ayuda: 'Borra el campo si no lo tienes a la mano: no es obligatorio para guardar el alta.'
                };
            }
        }
        if (!idUsuario) {
            return { ok: false, codigo: 'SIN_SESION', mensaje: 'Tu sesión expiró: vuelve a iniciar sesión para registrar el alta.' };
        }

        /* El alta del registro se apoya en el módulo de celulares para no
           duplicar el INSERT ni la sincronización del stock. */
        const resultado = await celularesDB.crear(limpios, idUsuario);

        if (!resultado?.ok) {
            log.warn(LOG, 'Alta rechazada: ' + (resultado?.mensaje || 'sin detalle'), {
                NombreTelefono: limpios.NombreTelefono,
                NoTelefono: limpios.NoTelefono
            });
            return { ok: false, mensaje: resultado?.mensaje || 'No se pudo registrar el teléfono.' };
        }

        log.info(LOG, `Alta registrada IdCelular=${resultado.id}`, {
            NombreTelefono: limpios.NombreTelefono,
            Serie: datos.numeroSerie || null,
            IdUsuario: idUsuario
        });

        /* Bitácora de lo detectado por ADB (tabla aditiva, ver
           scripts/celulares-adb.sql). Si falla, el alta ya está hecha:
           sólo se avisa, no se revierte. */
        const bitacora = await registrarDeteccion(resultado.id, datos, idUsuario);

        return {
            ok: true,
            id: resultado.id,
            mensaje: resultado.mensaje || 'Teléfono agregado correctamente.',
            bitacora
        };
    } catch (err) {
        if (err.number === 2601 || err.number === 2627) {
            return { ok: false, mensaje: 'El número o el equipo ya está registrado en otro teléfono.' };
        }
        log.error(LOG, 'Error al guardar el teléfono: ' + err.message, err);
        return {
            ok: false,
            codigo: 'DB_GUARDAR',
            mensaje: 'No se pudo guardar en SQL Server: ' + err.message,
            ayuda: 'Verifica la conexión a la base de datos y vuelve a intentar. El registro no quedó a medias (transacción).'
        };
    }
}

/* =========================================================
   BITÁCORA DE LA DETECCIÓN (TABLA ADITIVA)
   =========================================================
   Guarda lo que ADB aportó y el número de serie, que no tiene columna
   en CelularesEquipos. Es opcional: si la tabla no existe (script no
   aplicado) el alta sigue funcionando.
   ========================================================= */
const TABLA_DETECCION = 'CelularesEquiposAdb';

/* =========================================================
   COLUMNAS DE LA BITÁCORA / FICHA TÉCNICA
   ---------------------------------------------------------
   Una sola lista describe qué se guarda y con qué tipo. Al agregar un dato
   nuevo basta con añadirlo aquí y en scripts/celulares-adb.sql.

   `origen` dice de dónde sale el valor:
     · datos → lo que arma el renderer (serie, modo de lectura…)
     · ficha → dispositivo.especificaciones que devolvió ADB
   ========================================================= */
const COLUMNAS_DETECCION = {
    /* Bitácora de la detección */
    NumeroSerie:        { tipo: 'texto', max: 120, origen: 'datos', llave: 'numeroSerie' },
    MarcaDetectada:     { tipo: 'texto', max: 150, origen: 'datos', llave: 'marcaDetectada' },
    ModeloDetectado:    { tipo: 'texto', max: 150, origen: 'datos', llave: 'modeloDetectado' },
    VersionAndroid:     { tipo: 'texto', max: 50,  origen: 'datos', llave: 'versionAndroid' },
    NombreDispositivo:  { tipo: 'texto', max: 150, origen: 'datos', llave: 'nombreDispositivo' },
    SerieAdb:           { tipo: 'texto', max: 120, origen: 'datos', llave: 'serieAdb' },
    /* 'adb' = encendido; 'fastboot' = bootloader. */
    ModoLectura:        { tipo: 'texto', max: 20,  origen: 'datos', llave: 'modoLectura' },

    /* Tarjeta SIM: identifica la LÍNEA y la tarjeta, no el equipo. Se guarda
       aparte de CelularesEquipos para no ensuciar la tabla que administra el
       módulo de Celulares y para conservar el histórico de cada lectura.
       Ninguna de estas columnas deriva del IMEI. */
    EstadoSim:          { tipo: 'texto', max: 40,  origen: 'sim', llave: 'estadoTexto' },
    OperadorSim:        { tipo: 'texto', max: 120, origen: 'sim', llave: 'operador' },
    OperadorCodigoSim:  { tipo: 'texto', max: 10,  origen: 'sim', llave: 'operadorCodigo' },
    PaisSim:            { tipo: 'texto', max: 60,  origen: 'sim', llave: 'pais' },
    IccidSim:           { tipo: 'texto', max: 40,  origen: 'sim', llave: 'iccid' },
    /* Compañía ya traducida al catálogo (TELCEL, AT&T…). */
    CompaniaSim:        { tipo: 'texto', max: 80,  origen: 'datos', llave: 'operadorCompania' },

    /* Capacidad y rendimiento */
    RamTotalMb:            { tipo: 'entero', origen: 'ficha' },
    RamDisponibleMb:       { tipo: 'entero', origen: 'ficha' },
    AlmacenamientoTotalMb: { tipo: 'entero', origen: 'ficha' },
    AlmacenamientoLibreMb: { tipo: 'entero', origen: 'ficha' },
    CpuModelo:             { tipo: 'texto', max: 200, origen: 'ficha' },
    CpuNucleos:            { tipo: 'entero', origen: 'ficha' },
    PantallaResolucion:    { tipo: 'texto', max: 40,  origen: 'ficha' },
    PantallaDensidad:      { tipo: 'entero', origen: 'ficha' },

    /* Batería */
    BateriaNivel:          { tipo: 'entero', origen: 'ficha' },
    BateriaSalud:          { tipo: 'texto', max: 40,  origen: 'ficha' },
    BateriaEstado:         { tipo: 'texto', max: 40,  origen: 'ficha' },
    BateriaTemperatura:    { tipo: 'decimal', origen: 'ficha' },
    BateriaVoltaje:        { tipo: 'entero', origen: 'ficha' },

    /* Aplicaciones y cuentas ligadas al equipo */
    AppsUsuario:           { tipo: 'entero', origen: 'ficha' },
    AppsTotales:           { tipo: 'entero', origen: 'ficha' },
    CuentasTotal:          { tipo: 'entero', origen: 'ficha' },
    CuentasGoogle:         { tipo: 'entero', origen: 'ficha' },
    CuentasTipos:          { tipo: 'texto', max: 400, origen: 'ficha' },
    /* Correo de la cuenta de Google ligada AHORA al equipo. Los conteos de
       arriba son históricos; este nombre identifica la cuenta activa. */
    CuentaGoogle:          { tipo: 'texto', max: 200, origen: 'ficha' },
    AndroidId:             { tipo: 'texto', max: 64,  origen: 'ficha', llave: 'androidId' },

    /* Compilación y sistema */
    VersionSdk:            { tipo: 'entero', origen: 'ficha' },
    BuildId:               { tipo: 'texto', max: 120, origen: 'ficha' },
    BuildDisplay:          { tipo: 'texto', max: 200, origen: 'ficha' },
    BuildFingerprint:      { tipo: 'texto', max: 400, origen: 'ficha' },
    BuildFecha:            { tipo: 'texto', max: 60,  origen: 'ficha' },
    BuildTipo:             { tipo: 'texto', max: 40,  origen: 'ficha' },
    BuildTags:             { tipo: 'texto', max: 100, origen: 'ficha' },
    ParcheSeguridad:       { tipo: 'texto', max: 30,  origen: 'ficha' },
    Arquitectura:          { tipo: 'texto', max: 60,  origen: 'ficha' },
    Plataforma:            { tipo: 'texto', max: 120, origen: 'ficha' },
    Hardware:              { tipo: 'texto', max: 120, origen: 'ficha' },
    Producto:              { tipo: 'texto', max: 120, origen: 'ficha' },
    Cifrado:               { tipo: 'texto', max: 30,  origen: 'ficha' },
    Root:                  { tipo: 'bit',   origen: 'ficha' },

    /* Todas las propiedades de `getprop` (sin IMEI), en JSON. */
    PropiedadesJson:       { tipo: 'json',  origen: 'ficha', llave: 'propiedades' }
};

/* Columnas que existen hoy en la tabla. Se consulta una sola vez por
   proceso: si el script scripts/celulares-adb.sql no está aplicado, la
   bitácora simplemente no se escribe y el alta sigue funcionando. */
let columnasDeteccion = null;

async function columnasDeDeteccion() {
    if (columnasDeteccion) return columnasDeteccion;
    const pool = await getPool();
    const r = await pool.request().query(`
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = '${TABLA_DETECCION}'
    `);
    columnasDeteccion = new Set(r.recordset.map(f => f.COLUMN_NAME));
    if (columnasDeteccion.size === 0) {
        log.warn(LOG, `La tabla ${TABLA_DETECCION} no existe: la ficha técnica no se guardará. Ejecuta scripts/celulares-adb.sql.`);
    }
    return columnasDeteccion;
}

/* Deja el valor en el tipo que espera la columna. */
function normalizarValor(valor, cfg) {
    switch (cfg.tipo) {
        case 'entero': {
            const num = Number(valor);
            return Number.isFinite(num) ? Math.round(num) : null;
        }
        case 'decimal': {
            const num = Number(valor);
            return Number.isFinite(num) ? Math.round(num * 10) / 10 : null;
        }
        case 'bit':
            if (valor === true || valor === 1 || valor === '1') return true;
            if (valor === false || valor === 0 || valor === '0') return false;
            return null;
        case 'json': {
            if (!valor || typeof valor !== 'object') return null;
            /* Segunda barrera contra el IMEI: aunque el objeto llegara con
               esa llave, no se escribe en la base. */
            const limpio = {};
            for (const [llave, dato] of Object.entries(valor)) {
                if (/imei|meid/i.test(llave)) continue;
                limpio[llave] = dato;
            }
            return Object.keys(limpio).length ? JSON.stringify(limpio) : null;
        }
        default:
            /* El recorte se hace con el ancho real de la columna
               (CuentaGoogle es NVARCHAR(200)): así SQL Server nunca recibe
               una cadena más larga de la que puede guardar. */
            return texto(valor, cfg.max || 400);
    }
}

/* Las especificaciones viajan en camelCase (ramTotalMb) y las columnas en
   PascalCase (RamTotalMb): se prueban las dos formas para no depender de
   cómo se escribió la llave. */
function valorDeFicha(ficha, llave) {
    if (llave in ficha) return ficha[llave];
    const camel = llave.charAt(0).toLowerCase() + llave.slice(1);
    if (camel in ficha) return ficha[camel];
    const pascal = llave.charAt(0).toUpperCase() + llave.slice(1);
    return ficha[pascal];
}

/* Une `datos` (renderer) con las especificaciones de ADB, ya normalizado. */
function valoresDeDeteccion(datos = {}) {
    const ficha = datos.especificaciones && typeof datos.especificaciones === 'object'
        ? datos.especificaciones
        : {};
    const salida = {};

    /* La SIM viaja en su propio objeto: son datos de la línea, no del
       equipo, y se leen de otra lista de propiedades. */
    const sim = datos.sim && typeof datos.sim === 'object' ? datos.sim : {};

    for (const [columna, cfg] of Object.entries(COLUMNAS_DETECCION)) {
        if (cfg.origen === 'datos') {
            salida[columna] = normalizarValor(datos[cfg.llave || columna], cfg);
            continue;
        }
        if (cfg.origen === 'sim') {
            salida[columna] = normalizarValor(sim[cfg.llave || columna], cfg);
            continue;
        }
        const crudo = valorDeFicha(ficha, cfg.llave || columna);
        salida[columna] = normalizarValor(crudo, cfg);
    }
    return salida;
}

/* Registra la lectura del teléfono con toda su ficha técnica.
   Es opcional: si la tabla o alguna columna no existen, el alta ya quedó
   guardada y sólo se anota el aviso en el log. */
async function registrarDeteccion(idCelular, datos = {}, idUsuario) {
    if (!idCelular) return 'omitida';
    try {
        const disponibles = await columnasDeDeteccion();
        if (!disponibles.has('IdCelular')) return 'omitida';

        const valores = valoresDeDeteccion(datos);
        /* Sólo se escriben las columnas que de verdad existen: así este
           código funciona igual con el esquema viejo y con el nuevo. */
        const columnas = Object.keys(valores).filter(columna => disponibles.has(columna));
        const omitidas = Object.keys(valores).filter(columna => !disponibles.has(columna));

        const request = (await getPool()).request().input('IdCelular', sql.Int, idCelular);
        if (disponibles.has('IdUsuarioAlta')) request.input('IdUsuarioAlta', sql.Int, idUsuario ?? null);

        for (const columna of columnas) {
            const cfg = COLUMNAS_DETECCION[columna];
            if (cfg.tipo === 'entero') request.input(columna, sql.Int, valores[columna]);
            else if (cfg.tipo === 'decimal') request.input(columna, sql.Decimal(5, 1), valores[columna]);
            else if (cfg.tipo === 'bit') request.input(columna, sql.Bit, valores[columna]);
            else if (cfg.tipo === 'json') request.input(columna, sql.NVarChar(sql.MAX), valores[columna]);
            else request.input(columna, sql.NVarChar(cfg.max || 400), valores[columna]);
        }

        const nombres = ['IdCelular', ...columnas, 'FechaAlta'];
        if (disponibles.has('IdUsuarioAlta')) nombres.push('IdUsuarioAlta');
        const marcadores = ['@IdCelular', ...columnas.map(c => `@${c}`), 'GETDATE()'];
        if (disponibles.has('IdUsuarioAlta')) marcadores.push('@IdUsuarioAlta');

        await request.query(`
            INSERT INTO dbo.${TABLA_DETECCION} (${nombres.join(', ')})
            VALUES (${marcadores.join(', ')})
        `);

        if (omitidas.length) {
            log.warn(LOG, `La bitácora no guardó ${omitidas.length} columna(s) que no existen en la tabla: ${omitidas.join(', ')}`);
        }
        return 'registrada';
    } catch (err) {
        log.warn(LOG, 'No se pudo registrar la bitácora ADB (el alta sí quedó guardada): ' + err.message);
        return 'omitida';
    }
}

function texto(valor, max = 400) {
    if (valor == null) return null;
    const v = String(valor).trim();
    if (v === '') return null;
    const tope = Number(max) > 0 ? Number(max) : 400;
    return v.slice(0, tope);
}

/* =========================================================
   CONSULTA DE APOYO
   =========================================================
   Permite saber si un número de serie (o su serie ADB) ya fue dado de
   alta, para no capturar dos veces el mismo equipo. No es obligatorio:
   el formulario funciona aunque devuelva null.
   ========================================================= */
async function buscarPorSerie(serie) {
    const valor = texto(serie);
    if (!valor) return { ok: true, encontrado: null };
    try {
        const pool = await getPool();
        const r = await pool.request()
            .input('Serie', sql.NVarChar(120), valor)
            .query(`
                SELECT TOP 1 a.IdCelular, e.NombreTelefono, e.NoTelefono
                FROM dbo.${TABLA_DETECCION} a
                INNER JOIN dbo.CelularesEquipos e ON e.IdCelular = a.IdCelular
                WHERE a.NumeroSerie = @Serie OR a.SerieAdb = @Serie
                ORDER BY a.IdCelular DESC
            `);
        return { ok: true, encontrado: r.recordset[0] || null };
    } catch (err) {
        /* Tabla ausente o BD sin conexión: no se bloquea la captura. */
        log.warn(LOG, 'No se pudo verificar el número de serie: ' + err.message);
        return { ok: true, encontrado: null };
    }
}

module.exports = {
    cargarCatalogos,
    resolverMapeos,
    resolverCompania,
    asegurarCatalogos,
    mapearDetectado,
    guardarCelular,
    buscarPorSerie,
    limpiarDatos,
    normalizar,
    soloVersion
};
