/* =========================================================
   ESTADO GLOBAL
   ========================================================= */

let clientes = [];
let pisos = [];
let roles = [];
let dominiosCache = {};

const clientesFiltroIzq = new Set();
const clientesFiltroDer = new Set();

const panelIzq = crearEstadoPanel('izq');
const panelDer = crearEstadoPanel('der');
let panelActivo = panelIzq;

function crearEstadoPanel(sufijo) {
    return {
        sufijo,
        idPiso: null,
        clientesDelPiso: [],
        dimensiones: { Filas: 8, Columnas: 12 },
        celdas: [],
        zonas: [],
        zonasLibres: [],
        equiposSinUbicar: [],
        escenarioFuturoId: null,
        escenariosFuturos: [],
    };
}

/* Colores por defecto de las zonas. Ya no hay paleta fija: el usuario elige
   el color con un <input type="color"> igual que en Catálogos del sistema. */
const COLOR_ZONA_DEFECTO = '#2563EB';
const COLOR_ZONA_LIBRE_DEFECTO = '#14B8A6';

/* Zona Libre: marcar celdas vacías */
let modoZonaLibre = false;
let celdasLibresSeleccionadas = [];

/* Edición */
let modoEdicion = false;
let equipoEditando = null;

let zonaLibreEditando = null;

let dragOrigen = null;
let moverPendiente = null;

let tabActivo = '__todos__';
let filtroRolActivo = '__todos__';
/* Firma de los chips de rol ya dibujados: sólo se reconstruyen cuando cambia
   el conjunto de roles presentes en "Equipos sin ubicar". */
let firmaChipsRol = null;
/* Firma de los ítems de la leyenda de roles ya dibujados: sólo se reconstruyen
   cuando cambia el conjunto de códigos del catálogo de Roles. */
let firmaLeyendaRoles = null;
let filtroBusquedaLateral = '';

let guardandoZonaLibre = false;

/* Estado del modal editar */
let edDominiosCargados = [];
let edPisosCliente = [];
let edGuardando = false;
/* true mientras el modal #modal-editar-equipo sirve para dar de alta un
   equipo nuevo (mismo formulario que la página Equipos). */
let edEsModoCreacion = false;
/* Piso del panel desde el que se abrió el alta: se preselecciona en cuanto
   el usuario elige un cliente que lo tenga entre sus pisos. */
let edPisoSugerido = null;

/* Normaliza un color almacenado a un valor CSS seguro (hex/rgb/hsl). */
function normalizarColor(c, fallback = '#e2e8f0') {
    if (!c || typeof c !== 'string') return fallback;
    const s = c.trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return s;
    if (/^(rgb|rgba|hsl|hsla)\(/i.test(s)) return s;
    return fallback;
}

/* Devuelve el color de texto que mejor contrasta sobre un fondo dado.
   Se usa tanto en la pantalla como en la vista previa y el PDF. */
function colorTextoContraste(hexColor) {
    try {
        const hex = String(hexColor || '').replace('#', '');
        const full = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
        const r = parseInt(full.substr(0, 2), 16);
        const g = parseInt(full.substr(2, 2), 16);
        const b = parseInt(full.substr(4, 2), 16);
        if ([r, g, b].some(canal => Number.isNaN(canal))) return '#1e293b';
        const luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return luminancia < 0.6 ? '#ffffff' : '#1e293b';
    } catch { return '#1e293b'; }
}

/* <input type="color"> solo acepta #rrggbb: convierte o cae al valor por defecto. */
function colorParaInput(c, fallback = COLOR_ZONA_DEFECTO) {
    const color = normalizarColor(c, fallback);
    if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(color)) {
        return '#' + color.slice(1).split('').map(x => x + x).join('').toLowerCase();
    }
    return fallback;
}

/* Color neutro cuando el cliente todavía no tiene ColorHex en Catálogos.
   No hay tabla de colores por código: la única fuente de verdad es el
   catálogo (clientes.ColorHex), igual que en el resto de páginas. */
const COLOR_CLIENTE_NEUTRO = '#0f172a';

const CELL_W = 74;
const CELL_H = 52;
const CELL_GAP = 5;
const GRID_PADDING = 10;

/* Alto de la banda con el código del cliente en planos de celdas angostas
   (p. ej. 12 × 37). Compartido por el markup y por el CSS de la vista previa
   y del PDF para que la banda y el hueco reservado siempre coincidan. */
const ALTO_BANDA_CLIENTE = 14;

/* =========================================================
   CSS EMBEBIDO PARA EL PDF
   ========================================================= */
const CSS_PDF = `
    * { box-sizing: border-box; margin: 0; padding: 0; }

    @page {
        size: A3 var(--pdf-orientation, landscape);
        margin: 6mm;
    }

    /* La hoja de la TABLA DE EQUIPOS es SIEMPRE apaisada.
       El plano hereda la orientación que le toca por su cuadrícula (un piso
       de 12 × 37 va en A3 vertical), pero la tabla tiene once columnas: en
       vertical no cabía y se salía de la hoja. Al declarar aquí su propia
       página, el documento puede mezclar hojas verticales (plano) y
       apaisadas (tabla) sin que nada se corte. */
    @page tabla {
        size: A3 landscape;
        margin: 6mm;
    }

    html, body {
        margin: 0;
        padding: 0;
        background: #fff;
        font-family: 'Poppins', 'Segoe UI', sans-serif;
        color: #1e293b;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
        font-size: 11px;
        line-height: 1.2;
    }

    .pagina-plano {
        width: 100%;
        height: 100%;
        padding: 8px 12px;
        overflow: hidden;
        page-break-after: always;
        page-break-inside: avoid;
        display: flex;
        flex-direction: column;
        background: #fff;
    }

    .pagina-tabla {
        width: 100%;
        padding: 12px 16px;
        page-break-before: always;
        break-before: page;
        /* Hoja propia (ver @page tabla): siempre apaisada. */
        page: tabla;
        background: #fff;
    }

    .encabezado {
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        padding-bottom: 6px;
        border-bottom: 3px solid #1e293b;
        margin-bottom: 10px;
        flex-shrink: 0;
    }
    .encabezado .titulo h1 { font-size: 1.4rem; color: #1e293b; margin-bottom: 2px; }
    .encabezado .titulo .sub { font-size: 0.92rem; color: #64748b; }
    .encabezado .meta { text-align: right; font-size: 0.8rem; color: #64748b; line-height: 1.5; }
    .encabezado .meta strong { color: #1e293b; }
    .marca-propuesta {
        display: inline-flex;
        flex-direction: column;
        max-width: 250px;
        margin-bottom: 5px;
        padding: 4px 8px;
        border: 1px solid #14b8a6;
        border-radius: 6px;
        background: #ccfbf1;
        color: #0f766e;
        font-size: 0.68rem;
        font-weight: 800;
        letter-spacing: 0.06em;
        line-height: 1.25;
        text-align: right;
        overflow-wrap: anywhere;
    }
    .marca-propuesta small { color: #475569; font-size: 0.66rem; font-weight: 600; letter-spacing: 0; }

    .seccion-titulo {
        font-size: 0.82rem;
        font-weight: 700;
        color: #1e293b;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        margin: 10px 0 6px;
        padding-bottom: 3px;
        border-bottom: 2px solid #e2e8f0;
    }

    .plano-wrap {
        display: flex;
        justify-content: center;
        align-items: flex-start;
        padding: 12px 8px;
        flex: 1;
        min-height: 0;
        overflow: hidden;
    }

    .grid-plano {
        display: grid;
        background: #e2e8f0;
        border-radius: 10px;
        border: 2px solid #cbd5e1;
        width: fit-content;
        position: relative;
    }

    .celda {
        background: #fff;
        border: 1px dashed #cbd5e1;
        border-radius: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
    }
    .celda.ocupada { border-style: solid; border-width: 1.5px; }
    .celda.libre { border-style: solid; border-width: 1px; }
    .celda.vacia { border-style: dashed; }

    .celda-contenido {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        width: 100%;
        height: 100%;
        padding: 2px 3px;
        text-align: center;
        line-height: 1.05;
        overflow: hidden;
    }

    .celda-hostname {
        font-weight: 700;
        color: #1e293b;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
        letter-spacing: -0.01em;
    }

    .celda-ip {
        font-family: 'Consolas', 'Monaco', monospace;
        font-weight: 600;
        color: #334155;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
        letter-spacing: -0.01em;
    }

    /* Colores por rol: sin códigos fijos. El fondo, el borde y el contraste
       del texto llegan inline desde el catálogo de Roles. */
    .celda[data-rol] {
        background: var(--rol-fondo);
        border-color: var(--rol-borde);
    }

    .tabla-equipos {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.72rem;
        table-layout: fixed;
        margin-top: 6px;
    }
    .tabla-equipos thead {
        background: #1e293b;
        color: #fff;
        display: table-header-group;
    }
    .tabla-equipos thead th {
        padding: 6px 6px;
        text-align: left;
        font-weight: 700;
        font-size: 0.62rem;
        text-transform: uppercase;
        letter-spacing: 0.03em;
    }
    /* Una fila nunca se parte entre dos hojas: si hay que paginar, el corte
       cae siempre entre filas. */
    .tabla-equipos tbody tr {
        border-bottom: 1px solid #e2e8f0;
        break-inside: avoid;
        page-break-inside: avoid;
    }
    .tabla-equipos tbody tr:nth-child(even) { background: #f8fafc; }
    .tabla-equipos .tabla-vacia {
        text-align: center;
        font-style: italic;
        color: #64748b;
        padding: 16px 6px;
        white-space: normal;
    }
    .tabla-equipos tbody td {
        padding: 3px 6px;
        color: #334155;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.3;
    }
    .tabla-equipos .center { text-align: center; }
    .tabla-equipos .bold { font-weight: 700; color: #64748b; }
    .tabla-equipos .bold-host { font-weight: 600; color: #1e293b; }
    .tabla-equipos .mono {
        font-family: 'Consolas', 'Monaco', monospace;
        font-size: 0.66rem;
        color: #475569;
    }

    .badge-rol {
        display: inline-block;
        padding: 1px 6px;
        border-radius: 3px;
        font-size: 0.6rem;
        font-weight: 700;
        color: #fff;
        background: #94a3b8;
    }

    /* Los colores de cliente provienen del catálogo y llegan como style inline. */
    .badge-cli[data-color] { border: 1px solid transparent; }

    .badge-dhcp {
        display: inline-block;
        padding: 1px 5px;
        border: 1px solid #cbd5e1;
        border-radius: 3px;
        background: #f3f6fb;
        color: #475569;
        font-family: 'Poppins', 'Segoe UI', sans-serif;
        font-size: 0.62rem;
        font-weight: 700;
        letter-spacing: 0.02em;
    }

    .badge-cli {
        display: inline-block;
        padding: 1px 6px;
        border-radius: 3px;
        font-size: 0.62rem;
        font-weight: 700;
        color: #1e293b;
        background: #e2e8f0;
    }

    /* Rejilla de columnas fijas: al no depender del ancho del texto, el número
       de líneas (y por tanto el alto del bloque) se calcula de antemano. Eso es
       lo que permite paginar la tabla de equipos en hojas exactas, idénticas en
       la vista previa y en el PDF. */
    .identificadores {
        display: grid;
        grid-template-columns: repeat(6, minmax(0, 1fr));
        gap: 5px;
        padding: 8px 10px;
        background: #f8fafc;
        border-radius: 6px;
        border: 1px solid #e2e8f0;
        margin-top: 6px;
    }
    .identificador-item {
        display: flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
        overflow: hidden;
        padding: 3px 9px;
        background: #fff;
        border-radius: 4px;
        border: 1px solid #e2e8f0;
        font-size: 0.72rem;
        white-space: nowrap;
    }
    .identificador-item .nombre-zona-libre,
    .identificador-item .badge-cli,
    .identificador-item .badge-rol {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .identificador-item .cant {
        font-weight: 700;
        color: #1e293b;
        font-size: 0.8rem;
    }
    .identificador-item .muestra-color-inline {
        display: inline-block;
        width: 13px;
        height: 13px;
        border-radius: 3px;
        border: 1px solid rgba(0,0,0,0.15);
    }
    .identificador-item .nombre-zona-libre {
        font-weight: 600;
        color: #1e293b;
        text-transform: uppercase;
        letter-spacing: 0.02em;
    }

    :root {
        --plano-fondo: #f8fafc;
        --plano-superficie: #ffffff;
        --plano-superficie-suave: #f3f6fb;
        --plano-borde: #e2e8f0;
        --plano-borde-fuerte: #cbd5e1;
        --plano-texto: #0f172a;
        --plano-texto-secundario: #475569;
        --plano-texto-suave: #64748b;
        --plano-oliva: #2563eb;
        --plano-oro: #14b8a6;
        --plano-rojo: #dc2626;
        --plano-rojo-suave: #fee2e2;
        /* ROLES: ningún color por código. El renderer inyecta el color del
           catálogo de Roles inline; estos tokens son el respaldo neutro. */
        --rol-color: #94a3b8;
        --rol-borde: #64748b;
        --rol-fondo: #f1f5f9;
        --rol-texto: #0f172a;
    }

    html, body { color: var(--plano-texto); }
    .encabezado { border-bottom-color: var(--plano-oro); }
    .encabezado .titulo h1,
    .encabezado .meta strong,
    .seccion-titulo,
    .celda-hostname,
    .identificador-item .cant,
    .identificador-item .nombre-zona-libre { color: var(--plano-texto); }
    .encabezado .titulo .sub,
    .encabezado .meta,
    .tabla-equipos .bold { color: var(--plano-texto-suave); }
    .seccion-titulo { border-bottom-color: var(--plano-borde); }
    .grid-plano {
        background: var(--plano-superficie-suave);
        border-color: var(--plano-borde-fuerte);
    }
    .celda {
        background: var(--plano-superficie);
        border-color: var(--plano-borde-fuerte);
    }
    .celda-ip,
    .tabla-equipos tbody td { color: var(--plano-texto-secundario); }
    .tabla-equipos thead { background: var(--plano-texto); }
    .tabla-equipos tbody tr { border-bottom-color: var(--plano-borde); }
    .tabla-equipos tbody tr:nth-child(even),
    .identificadores { background: var(--plano-superficie-suave); }
    .identificadores,
    .identificador-item { border-color: var(--plano-borde); }
    .identificador-item { background: var(--plano-superficie); }
    /* ------------------------------------------------------------------
       ROLES: el color NO se declara aquí.
       El renderer inyecta en la celda el fondo y el borde del color
       configurado en el catálogo de Roles, y el contraste del texto como
       --celda-texto. El fondo/borde genérico de [data-rol] ya está arriba,
       con los tokens neutros del :root como respaldo.
       ------------------------------------------------------------------ */
    .celda[data-rol] .celda-hostname,
    .celda[data-rol] .celda-ip {
        color: var(--celda-texto, var(--rol-texto, var(--plano-texto)));
    }
`;

/* =========================================================
   TOAST
   ========================================================= */
function mostrarToast(mensaje, tipo = 'exito', duracion = 2800) {
    const iconos = { exito: 'success', error: 'error', info: 'info', warn: 'warning' };
    window.Swal.fire({
        toast: true,
        position: 'bottom-end',
        icon: iconos[tipo] || 'success',
        title: String(mensaje),
        showConfirmButton: false,
        timer: duracion,
        timerProgressBar: true,
        customClass: { popup: `cl-toast cl-toast-${tipo === 'exito' ? 'success' : tipo === 'error' ? 'error' : 'info'}` },
        didOpen: toast => {
            toast.addEventListener('mouseenter', window.Swal.stopTimer);
            toast.addEventListener('mouseleave', window.Swal.resumeTimer);
        }
    });
}

/* =========================================================
   REFERENCIAS DOM
   ========================================================= */

const contenedorPrincipal = document.getElementById('contenedor-principal');

const selectLugarIzq   = document.getElementById('select-lugar-izq');
const inputFilasIzq    = document.getElementById('input-filas-izq');
const inputColumnasIzq = document.getElementById('input-columnas-izq');
const gridIzq          = document.getElementById('grid-izq');

const selectLugarDer   = document.getElementById('select-lugar-der');
const inputFilasDer    = document.getElementById('input-filas-der');
const inputColumnasDer = document.getElementById('input-columnas-der');
const gridDer          = document.getElementById('grid-der');
const panelDerDiv      = document.getElementById('panel-der');

const selectModo       = document.getElementById('select-modo');
const controlesFuturo = document.getElementById('controles-futuro');
const selectEscenarioFuturo = document.getElementById('select-escenario-futuro');
const btnCrearFuturo = document.getElementById('btn-crear-futuro');
const btnEliminarFuturo = document.getElementById('btn-eliminar-futuro');

const panelLateral     = document.getElementById('panel-lateral');
const lateralBackdrop  = document.getElementById('lateral-backdrop');
const btnToggleLateral = document.getElementById('btn-toggle-lateral');
const btnCerrarLateral = document.getElementById('btn-cerrar-lateral');
const badgeToggle      = document.getElementById('badge-toggle');

const listaSinUbicar   = document.getElementById('lista-sin-ubicar');
const listaZonasLibres = document.getElementById('lista-zonas-libres');
const lateralTabs      = document.getElementById('lateral-tabs');
const lateralFiltrosRol = document.getElementById('lateral-filtros-rol');
const buscadorLateral  = document.getElementById('buscador-lateral');

const btnModoZonaLibre    = document.getElementById('btn-modo-zona-libre');
const btnModoEdicion      = document.getElementById('btn-modo-edicion');
const btnVistaPrevia      = document.getElementById('btn-vista-previa');
const btnExportarPDFDoc   = document.getElementById('btn-exportar-pdf-doc');
const btnModoVisualizacion = document.getElementById('btn-modo-visualizacion');

/* Visor embebido: el documento de la vista previa dentro de la propia app. */
const visorPlano       = document.getElementById('visor-plano');
const visorIframe      = document.getElementById('visor-iframe');
const visorTituloPiso  = document.getElementById('visor-titulo-piso');
const visorCerrar      = document.getElementById('visor-cerrar');

const filtroClientesIzq = document.getElementById('filtro-clientes-izq');
const filtroClientesDer = document.getElementById('filtro-clientes-der');
const wrapFiltroDer     = document.getElementById('filtro-clientes-der-wrap');

const modal          = document.getElementById('modal');
const modalTitulo    = document.getElementById('modal-titulo');
const modalTexto     = document.getElementById('modal-texto');
const modalAceptar   = document.getElementById('modal-aceptar');
const modalCancelar  = document.getElementById('modal-cancelar');

const modalMover        = document.getElementById('modal-mover-piso');
const moverTitulo       = document.getElementById('mover-titulo');
const moverInfo         = document.getElementById('mover-info');
const chkMantener       = document.getElementById('chk-mantener');
const formEditarMover   = document.getElementById('form-editar-mover');
const mvCliente         = document.getElementById('mv-cliente');
const mvLugar           = document.getElementById('mv-lugar');
const mvRol             = document.getElementById('mv-rol');
const mvTipoIP          = document.getElementById('mv-tipoIP');
const mvHostname        = document.getElementById('mv-hostname');
const mvIP              = document.getElementById('mv-ip');
const mvMascara         = document.getElementById('mv-mascara');
const mvPuerta          = document.getElementById('mv-puerta');
const mvDns1            = document.getElementById('mv-dns1');
const mvDns2            = document.getElementById('mv-dns2');
const mvUsuario         = document.getElementById('mv-usuario');
const mvPassword        = document.getElementById('mv-password');
const moverMensaje      = document.getElementById('mover-mensaje');
const moverCancelar     = document.getElementById('mover-cancelar');
const moverConfirmar    = document.getElementById('mover-confirmar');

const modalZonaLibre          = document.getElementById('modal-zona-libre');
const modalZonaLibreTitulo    = document.getElementById('modal-zona-libre-titulo');
const modalZonaLibreNombre    = document.getElementById('zona-libre-nombre');
const modalZonaLibreCeldas    = document.getElementById('zona-libre-celdas');
const modalZonaLibreAceptar   = document.getElementById('modal-zona-libre-aceptar');
const modalZonaLibreCancelar  = document.getElementById('modal-zona-libre-cancelar');
const modalZonaLibreEliminar  = document.getElementById('modal-zona-libre-eliminar');
const inputColorZonaLibre     = document.getElementById('zona-libre-color');
const inputFuenteZonaLibre    = document.getElementById('zona-libre-fuente');

/* ===== Modal Editar Equipo ===== */
const modalEditarEquipo    = document.getElementById('modal-editar-equipo');
const editarTitulo         = document.getElementById('editar-titulo');
const editarInfo           = document.getElementById('editar-info');

const edCliente            = document.getElementById('ed-cliente');
const edPiso               = document.getElementById('ed-piso');
const edRol                = document.getElementById('ed-rol');
const edTipoIP             = document.getElementById('ed-tipoIP');

const edIP                 = document.getElementById('ed-ip');
const edNumeroHost         = document.getElementById('ed-numeroHost');
const edHostnamePreview    = document.getElementById('ed-hostnamePreview');
const edChkManual          = document.getElementById('ed-chk-hostname-manual');
const edFilaCheckbox       = document.getElementById('ed-filaCheckboxHostname');
const edCampoHostEst       = document.getElementById('ed-campoHostnameEstatico');
const edCampoHostDHCP      = document.getElementById('ed-campoHostnameDHCP');
const edHostnameLibre      = document.getElementById('ed-hostname-libre');

const edSeccionRed         = document.getElementById('ed-seccion-red');
const edMascara            = document.getElementById('ed-mascara');
const edPuerta             = document.getElementById('ed-puerta');
const edDns1               = document.getElementById('ed-dns1');
const edDns2               = document.getElementById('ed-dns2');

const edUsuario            = document.getElementById('ed-usuario');
const edPassword           = document.getElementById('ed-password');

const editarMensaje        = document.getElementById('editar-mensaje');
const editarCerrar         = document.getElementById('editar-cerrar');
const editarConfirmar      = document.getElementById('editar-confirmar');
const editarEliminar       = document.getElementById('editar-eliminar');
const btnNuevoEquipoPlano  = document.getElementById('btn-nuevo-equipo-plano');

/* =========================================================
   TOOLTIP
   ========================================================= */
let tooltipDiv = null;

function escaparTextoTooltip(valor) {
    return String(valor ?? '').replace(/[&<>"']/g, caracter => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[caracter]);
}

function crearTooltip() {
    tooltipDiv = document.createElement('div');
    tooltipDiv.className = 'tooltip-plano';
    tooltipDiv.style.display = 'none';
    document.body.appendChild(tooltipDiv);
}

/* Datos que alimentan el tooltip de una celda ocupada. Se arma en un único
   lugar para que mouseenter y mousemove no se desincronicen (antes el objeto
   estaba duplicado y ya divergía). No incluye la posición ni el tipo de IP:
   esos datos no aportan al hover y alargaban la tarjeta. */
function datosTooltipCelda(contenido, fila, columna, panel) {
    return {
        hostname: contenido.Hostname,
        rol: contenido.RolCodigo || '',
        ip: contenido.IP,
        cliente: contenido.ClienteCodigo || '',
        clienteNombre: contenido.ClienteNombre || '',
        usuarioAdmin: contenido.UsuarioAdminDominio || contenido.UsuarioAdmin || '',
        nombreDominio: contenido.NombreDominio || '',
        pisoNombre: pisos.find(p => Number(p.IdPiso) === Number(panel.idPiso))?.Nombre || '',
        fila,
        col: columna
    };
}

function mostrarTooltip(ev, contenido) {
    if (!tooltipDiv) crearTooltip();

    const esc = escaparTextoTooltip;

    /* Sólo el NOMBRE del cliente: el código queda como title para no ensuciar
       la tarjeta. El nombre se pinta con el color del catálogo de Clientes. */
    const clienteCodigo = String(contenido.cliente || '').toUpperCase().trim();
    const clienteNombre = contenido.clienteNombre || contenido.cliente || '—';
    const clienteHTML = clienteCodigo
        ? `<span class="tooltip-cliente" data-color="${clienteCodigo}" data-color-kind="client" title="${esc(clienteCodigo)}">${esc(clienteNombre)}</span>`
        : esc(clienteNombre);

    const ipTexto = contenido.ip ? contenido.ip : 'DHCP (sin IP estática)';

    const filas = [
        ['Cliente', clienteHTML, ''],
        ['Dirección IP', esc(ipTexto), 'mono'],
        ['Dominio', esc(contenido.nombreDominio || '—'), 'mono'],
        ['Usuario admin', esc(contenido.usuarioAdmin || '—'), ''],
        ...(contenido.pisoNombre ? [['Piso', esc(contenido.pisoNombre), '']] : [])
    ];

    /* El color del rol lo hereda del catálogo de Roles (el mismo canal que usa
       el resto del plano). Se pasa como token --rol-* para que el CSS siga
       mandando en la forma y no quede ningún color fijo aquí. */
    const rolCodigo = String(contenido.rol || '').toUpperCase().trim();
    const colorRol = window.PermisosUI?.colorRol?.(rolCodigo) || null;
    const estiloRol = /^#[0-9A-F]{6}$/i.test(colorRol || '')
        ? ` style="--rol-color:${colorRol};--rol-borde:${colorRol};--rol-texto:${colorTextoContraste(colorRol)};"`
        : '';

    tooltipDiv.innerHTML = `
        <div class="tooltip-header">
            <span class="rol-badge" data-rol="${esc(contenido.rol || '')}"${estiloRol}>${esc(contenido.rol || 'SIN ROL')}</span>
            <span class="hostname">${esc(contenido.hostname || '—')}</span>
        </div>
        <div class="tooltip-body">
            ${filas.map(([etiqueta, valor, clase]) => `
                <div class="tooltip-row">
                    <span class="label">${etiqueta}</span>
                    <span class="valor${clase ? ` ${clase}` : ''}">${valor}</span>
                </div>`).join('')}
        </div>
    `;

    /* El tooltip vive fuera del grid: hay que pedir el color del cliente aquí
       (una vez armado el HTML) para que tome el de Catálogos. */
    window.PermisosUI?.aplicarColores?.(tooltipDiv);

    tooltipDiv.classList.remove('tooltip-zona');
    posicionarTooltip(ev);
}

/* Coloca el tooltip junto al puntero sin salirse de la ventana. */
function posicionarTooltip(ev) {
    tooltipDiv.style.display = 'block';

    const x = ev.clientX + 18;
    const y = ev.clientY + 18;
    const rect = tooltipDiv.getBoundingClientRect();
    const w = rect.width, h = rect.height;

    let posX = x, posY = y;
    if (x + w > window.innerWidth - 12) posX = ev.clientX - w - 18;
    if (y + h > window.innerHeight - 12) posY = ev.clientY - h - 18;

    tooltipDiv.style.left = posX + 'px';
    tooltipDiv.style.top = posY + 'px';
}

/* Datos del grupo completo de una zona libre (todas las celdas que comparten
   Nombre+Color), no solo de la celda bajo el puntero. */
function grupoZonaLibre(panel, zl) {
    const celdas = (panel.zonasLibres || []).filter(z =>
        String(z.Nombre || '').trim() === String(zl.Nombre || '').trim() &&
        String(z.Color || '').toLowerCase() === String(zl.Color || '').toLowerCase()
    );
    return {
        nombre: zl.Nombre,
        color: normalizarColor(zl.Color, COLOR_ZONA_LIBRE_DEFECTO),
        celdas: celdas.length,
        fila: Number(zl.Fila),
        columna: Number(zl.Columna)
    };
}

/* Tooltip de una zona libre: la zona ya se ve por su color de relleno, así que
   al pasar el ratón solo se confirma el nombre y el tamaño del bloque. */
function mostrarTooltipZonaLibre(ev, grupo) {
    if (!tooltipDiv) crearTooltip();

    const esc = escaparTextoTooltip;
    tooltipDiv.classList.add('tooltip-zona');
    tooltipDiv.innerHTML = `
        <div class="tooltip-zona-header" style="--zona-color:${grupo.color};">
            <span class="tooltip-zona-muestra"></span>
            <span class="tooltip-zona-nombre">${esc(grupo.nombre || 'Zona libre')}</span>
        </div>
        <div class="tooltip-body">
            <div class="tooltip-row">
                <span class="label">Celdas</span>
                <span class="valor">${grupo.celdas}</span>
            </div>
            <div class="tooltip-row">
                <span class="label">Posición</span>
                <span class="valor mono">fila ${grupo.fila}, columna ${grupo.columna}</span>
            </div>
            <div class="tooltip-row">
                <span class="label">Estado</span>
                <span class="valor">Zona reservada</span>
            </div>
        </div>`;

    posicionarTooltip(ev);
}

function ocultarTooltip() {
    if (tooltipDiv) tooltipDiv.style.display = 'none';
}

/* =========================================================
   ETIQUETA DE ZONA LIBRE SOBRE EL CANVAS

   La zona libre se marca como un bloque de celdas. Encima del bloque se
   escribe su nombre en una etiqueta que:
     · se ajusta al bloque REALMENTE marcado (celdas del grupo, no a medidas
       fijas): ancho, alto y tamaño de letra salen de la zona;
     · toma el color elegido para la zona, con el color de texto que mejor
       contrasta sobre él.
   Se apoya en la fila con el tramo más largo de celdas de la zona para no
   invadir celdas que no forman parte de ella (zonas en L, celdas ocupadas).
   ========================================================= */

/* Caja (en filas/columnas) donde cabe la etiqueta de un grupo de zona libre.

   Se busca el RECTÁNGULO MÁXIMO formado solo por celdas marcadas (algoritmo
   clásico del histograma por filas). Así la etiqueta nunca invade celdas que no
   son de la zona, y cubre todos los casos reales del marcado:

     · rectángulo limpio (la mayoría de las veces) → todo el bloque;
     · zonas en L o en cruz → el brazo más grande;
     · varias celdas sueltas o tramos separados → la mejor zona contigua;
     · huecos interiores (celda ocupada en medio) → el bloque mayor sin hueco.

   Empate de área: gana el rectángulo más ancho, que es el que deja escribir el
   nombre con letra más grande. */
function cajaEtiquetaZona(celdas) {
    if (!celdas.length) return null;

    const marcadas = new Set(celdas.map(c => `${Number(c.fila)}:${Number(c.columna)}`));
    const filas = [...new Set(celdas.map(c => Number(c.fila)))].sort((a, b) => a - b);
    const columnas = [...new Set(celdas.map(c => Number(c.columna)))].sort((a, b) => a - b);
    const colMin = columnas[0];
    const colMax = columnas[columnas.length - 1];
    const anchoRango = colMax - colMin + 1;

    /* Las columnas se recorren sobre el rango REAL (no compactado): así un hueco
       entre celdas marcadas corta el rectángulo en lugar de unirlas. */
    const alturas = new Array(anchoRango).fill(0);
    let mejor = null;

    for (const fila of filas) {
        for (let i = 0; i < anchoRango; i++) {
            alturas[i] = marcadas.has(`${fila}:${colMin + i}`) ? alturas[i] + 1 : 0;
        }

        /* Rectángulo más grande del histograma de esta fila. */
        const pila = [];
        for (let i = 0; i <= anchoRango; i++) {
            const actual = i === anchoRango ? 0 : alturas[i];
            while (pila.length && alturas[pila[pila.length - 1]] >= actual) {
                const alto = alturas[pila.pop()];
                const desde = pila.length ? pila[pila.length - 1] + 1 : 0;
                const ancho = i - desde;
                const area = alto * ancho;
                if (alto > 0 && (!mejor || area > mejor.area ||
                    (area === mejor.area && ancho > mejor.ancho))) {
                    mejor = { area, ancho, alto, desde, hasta: i - 1, filaAbajo: fila };
                }
            }
            pila.push(i);
        }
    }

    if (!mejor) return null;
    return {
        filaMin: mejor.filaAbajo - mejor.alto + 1,
        filaMax: mejor.filaAbajo,
        columnaMin: colMin + mejor.desde,
        columnaMax: colMin + mejor.hasta
    };
}

/* Ajusta el tamaño de letra MIDIENDO la etiqueta ya montada en el DOM.

   Antes se estimaba con coeficientes fijos (0.62 px por carácter), que fallaban
   con acentos, signos y nombres largos. Ahora se hace una búsqueda binaria: se
   prueban tamaños entre el mínimo y el deseado y se queda con el mayor que
   quepa de verdad, comprobando desbordamiento horizontal (palabra que no entra)
   y vertical (demasiadas líneas). El ajuste es válido para cualquier tipografía
   y para cualquier forma del bloque. */
const FUENTE_ZONA_MIN = 6;
const FUENTE_ZONA_MAX = 96;

/* Medición de texto para las etiquetas IMPRESAS (vista previa y PDF).
   -------------------------------------------------------------------
   En el papel no hay un DOM donde medir como en pantalla, así que el ajuste se
   hace con canvas: se miden los píxeles REALES de cada palabra con la misma
   tipografía y se baja el tamaño hasta que el nombre quepa en el rectángulo de
   la zona, partido en las líneas permitidas. No hay coeficientes adivinados. */
let contextoMedicionZona = null;

function anchoTextoMedido(texto, px) {
    if (!contextoMedicionZona) {
        try {
            contextoMedicionZona = document.createElement('canvas').getContext('2d');
        } catch {
            contextoMedicionZona = null;
        }
    }
    if (!contextoMedicionZona) return String(texto).length * px * 0.55;
    contextoMedicionZona.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`;
    return contextoMedicionZona.measureText(String(texto)).width;
}

const INTERLINEA_ZONA = 1.15;

/* Cómo reparte el navegador las palabras en `ancho` px a un tamaño dado. */
function lineasQueOcupa(nombre, px, ancho) {
    const palabras = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    if (!palabras.length) return { lineas: 1, cabePalabra: true };

    const espacio = anchoTextoMedido(' ', px);
    let lineas = 1;
    let usado = 0;
    for (const palabra of palabras) {
        const anchoPalabra = anchoTextoMedido(palabra, px);
        /* Una palabra más ancha que la caja se desborda a los lados: ese tamaño
           no sirve aunque el alto permita más líneas. */
        if (anchoPalabra > ancho) return { lineas: Infinity, cabePalabra: false };
        if (usado === 0) usado = anchoPalabra;
        else if (usado + espacio + anchoPalabra <= ancho) usado += espacio + anchoPalabra;
        else { lineas++; usado = anchoPalabra; }
    }
    return { lineas, cabePalabra: true };
}

/* Tamaño final (px) para la etiqueta impresa. `preferido` = valor guardado en
   la base; si es null/inválido se calcula automático para llenar la zona. */
function ajustarFuenteEtiquetaImpresion(nombre, ancho, alto, preferido) {
    const palabras = String(nombre || '').trim().split(/\s+/).filter(Boolean).length || 1;
    const maxLineas = palabras > 1 ? 2 : 1;

    const guardado = Number(preferido);
    const pedido = Number.isFinite(guardado) && guardado > 0
        ? Math.min(FUENTE_ZONA_MAX, Math.max(FUENTE_ZONA_MIN, guardado))
        : null;
    /* Techo = tamaño que agotaría el alto disponible para las líneas permitidas
       (cota geométrica, sin coeficientes adivinados); de ahí baja la búsqueda. */
    const techo = pedido ?? Math.min(FUENTE_ZONA_MAX,
        Math.max(FUENTE_ZONA_MIN, alto / (maxLineas * INTERLINEA_ZONA)));

    const cabe = px => {
        const { lineas, cabePalabra } = lineasQueOcupa(nombre, px, ancho);
        return cabePalabra && lineas <= maxLineas && lineas * px * INTERLINEA_ZONA <= alto + 0.5;
    };

    let bajo = FUENTE_ZONA_MIN;
    let altoRango = Math.max(FUENTE_ZONA_MIN, techo);
    let elegido = null;

    if (cabe(altoRango)) {
        elegido = altoRango;
    } else {
        for (let paso = 0; paso < 9 && altoRango - bajo > 0.4; paso++) {
            const medio = (bajo + altoRango) / 2;
            if (cabe(medio)) { elegido = medio; bajo = medio; }
            else altoRango = medio;
        }
    }

    return Math.max(FUENTE_ZONA_MIN, Math.round((elegido ?? FUENTE_ZONA_MIN) * 10) / 10);
}

function etiquetaCabe(etiqueta, texto, disponibleAncho, disponibleAlto, maxLineas) {
    const rect = texto.getBoundingClientRect();
    const estiloEtiqueta = getComputedStyle(etiqueta);
    /* El relleno va en `em`, así que crece con la letra: se recalcula en cada
       prueba para no medir con el relleno del tamaño anterior. */
    const padY = (parseFloat(estiloEtiqueta.paddingTop) || 0) +
        (parseFloat(estiloEtiqueta.paddingBottom) || 0);
    const altoUtil = Math.max(4, etiqueta.clientHeight - padY);
    if (rect.height > Math.min(disponibleAlto, altoUtil) + 0.5) return false;
    /* scrollWidth > clientWidth = una palabra no se parte y se sale a los lados,
       así que ese tamaño no sirve aunque el alto lo permita. Se compara contra la
       caja real del propio texto (ya descontado el relleno de la etiqueta). */
    const anchoUtil = texto.clientWidth || disponibleAncho;
    if (texto.scrollWidth > anchoUtil + 1) return false;
    const altoLinea = parseFloat(getComputedStyle(texto).lineHeight) || rect.height;
    const lineas = altoLinea > 0 ? Math.round(rect.height / altoLinea) : 1;
    return lineas <= maxLineas;
}

/* Devuelve el tamaño final aplicado (px). `preferido` es el tamaño guardado en
   la base: si es null la etiqueta se calcula sola para ocupar el espacio. */
function ajustarTamanoEtiquetaZona(etiqueta, texto, grupo, preferido) {
    const estiloEtiqueta = getComputedStyle(etiqueta);
    const padX = (parseFloat(estiloEtiqueta.paddingLeft) || 0) +
        (parseFloat(estiloEtiqueta.paddingRight) || 0);
    const padY = (parseFloat(estiloEtiqueta.paddingTop) || 0) +
        (parseFloat(estiloEtiqueta.paddingBottom) || 0);
    const disponibleAncho = Math.max(4, etiqueta.clientWidth - padX);
    const disponibleAlto = Math.max(4, etiqueta.clientHeight - padY);

    const palabras = String(grupo.nombre || '').trim().split(/\s+/).filter(Boolean).length || 1;
    /* Nombres de una sola palabra se parten menos: se permiten menos líneas para
       que queden centrados y legibles. */
    const maxLineas = palabras > 1 ? 2 : 1;

    const guardado = Number(preferido);
    const pedido = Number.isFinite(guardado) && guardado > 0
        ? Math.min(FUENTE_ZONA_MAX, Math.max(FUENTE_ZONA_MIN, guardado))
        : null;
    /* En automático el techo es el tamaño que agotaría el alto disponible para
       las líneas permitidas (cota geométrica, sin coeficientes adivinados): la
       búsqueda binaria baja desde ahí hasta el mayor tamaño que cabe de verdad. */
    const interlinea = (parseFloat(estiloEtiqueta.lineHeight) /
        parseFloat(estiloEtiqueta.fontSize)) || 1.05;
    const techo = pedido ?? Math.min(FUENTE_ZONA_MAX,
        Math.max(FUENTE_ZONA_MIN, disponibleAlto / (maxLineas * interlinea)));

    let bajo = FUENTE_ZONA_MIN;
    let altoRango = techo;
    let elegido = null;

    etiqueta.style.fontSize = `${altoRango}px`;
    if (etiquetaCabe(etiqueta, texto, disponibleAncho, disponibleAlto, maxLineas)) {
        elegido = altoRango;
    } else {
        /* 9 pasos dejan una precisión de ~0.2px en todo el rango útil. */
        for (let paso = 0; paso < 9 && altoRango - bajo > 0.4; paso++) {
            const medio = (bajo + altoRango) / 2;
            etiqueta.style.fontSize = `${medio}px`;
            if (etiquetaCabe(etiqueta, texto, disponibleAncho, disponibleAlto, maxLineas)) {
                elegido = medio;
                bajo = medio;
            } else {
                altoRango = medio;
            }
        }
    }

    const final = Math.max(FUENTE_ZONA_MIN, Math.round((elegido ?? FUENTE_ZONA_MIN) * 10) / 10);
    etiqueta.style.fontSize = `${final}px`;
    return final;
}

function dibujarEtiquetasZonasLibres(panel, grid) {
    if (!panel || !grid) return;
    grid.querySelectorAll('.etiqueta-zona-libre').forEach(etiqueta => etiqueta.remove());
    if (!panel.zonasLibres?.length) return;

    /* Las celdas se dibujan dentro del borde del grid: el origen se toma del
       padding box para que la etiqueta cuadre al píxel con la cuadrícula. */
    const cajaGrid = grid.getBoundingClientRect();
    const origenX = cajaGrid.left + grid.clientLeft;
    const origenY = cajaGrid.top + grid.clientTop;

    const grupos = new Map();
    for (const zona of panel.zonasLibres) {
        const nombre = String(zona.Nombre || '').trim();
        const color = normalizarColor(zona.Color, COLOR_ZONA_LIBRE_DEFECTO);
        const clave = `${nombre}|${color.toLowerCase()}`;
        if (!grupos.has(clave)) grupos.set(clave, { nombre, color, celdas: [], tamanioFuente: null });
        const grupo = grupos.get(clave);
        /* El tamaño llega de PlanoZonasLibres.TamanioFuente (NULL = automático). */
        if (grupo.tamanioFuente == null && zona.TamanioFuente != null) {
            const guardado = Number(zona.TamanioFuente);
            if (Number.isFinite(guardado) && guardado > 0) grupo.tamanioFuente = guardado;
        }
        grupo.celdas.push({ fila: Number(zona.Fila), columna: Number(zona.Columna) });
    }

    for (const grupo of grupos.values()) {
        const caja = cajaEtiquetaZona(grupo.celdas);
        if (!caja) continue;

        const celdaInicio = grid.querySelector(
            `.celda[data-fila="${caja.filaMin}"][data-columna="${caja.columnaMin}"]`
        );
        const celdaFin = grid.querySelector(
            `.celda[data-fila="${caja.filaMax}"][data-columna="${caja.columnaMax}"]`
        );
        if (!celdaInicio || !celdaFin) continue;

        const inicio = celdaInicio.getBoundingClientRect();
        const fin = celdaFin.getBoundingClientRect();
        const ancho = fin.right - inicio.left;
        const alto = fin.bottom - inicio.top;
        if (ancho < 12 || alto < 12) continue;

        const etiqueta = document.createElement('div');
        etiqueta.className = 'etiqueta-zona-libre';
        etiqueta.title = `${grupo.nombre || 'Zona libre'} · ${grupo.celdas.length} celda(s)`;
        etiqueta.style.left = `${inicio.left - origenX}px`;
        etiqueta.style.top = `${inicio.top - origenY}px`;
        etiqueta.style.width = `${ancho}px`;
        etiqueta.style.height = `${alto}px`;
        /* El color de la zona manda en el fondo y decide el color del texto. */
        etiqueta.style.setProperty('--zona-color', grupo.color);
        etiqueta.style.setProperty('--zona-texto', colorTextoContraste(grupo.color));

        const texto = document.createElement('span');
        texto.className = 'etiqueta-zona-libre__texto';
        texto.textContent = grupo.nombre || 'Zona libre';
        etiqueta.appendChild(texto);
        grid.appendChild(etiqueta);

        /* Se mide ya montada en el documento: es la única forma de saber cuánto
           ocupa el texto con la tipografía real y el zoom del plano. */
        const fs = ajustarTamanoEtiquetaZona(etiqueta, texto, grupo, grupo.tamanioFuente);
        etiqueta.dataset.tamanio = String(fs);
    }
}

/* El bloque puede cambiar de tamaño con la ventana (zoom, vista de dos pisos,
   panel lateral): las etiquetas se recalculan sin volver a pintar el canvas. */
let reetiquetadoPendiente = 0;
window.addEventListener('resize', () => {
    cancelAnimationFrame(reetiquetadoPendiente);
    reetiquetadoPendiente = requestAnimationFrame(() => {
        dibujarEtiquetasZonasLibres(panelIzq, gridIzq);
        dibujarEtiquetasZonasLibres(panelDer, gridDer);
    });
});

/* =========================================================
   PANEL LATERAL
   ========================================================= */
function abrirLateral() {
    panelLateral.classList.add('abierto');
    lateralBackdrop.style.display = 'block';
    lateralBackdrop.style.pointerEvents = 'auto';
}
function cerrarLateral() {
    panelLateral.classList.remove('abierto');
    lateralBackdrop.style.display = 'none';
}

btnToggleLateral.addEventListener('click', () => {
    if (panelLateral.classList.contains('abierto')) cerrarLateral();
    else abrirLateral();
});
btnCerrarLateral.addEventListener('click', cerrarLateral);

document.addEventListener('dragstart', (ev) => {
    if (ev.target.closest('.btn-editar-equipo')) {
        ev.preventDefault();
        return;
    }
    if (lateralBackdrop) lateralBackdrop.style.pointerEvents = 'none';
}, true);
document.addEventListener('dragend', () => {
    if (lateralBackdrop) {
        setTimeout(() => { lateralBackdrop.style.pointerEvents = 'auto'; }, 100);
    }
}, true);

document.querySelectorAll('.grid-plano').forEach(grid => {
    grid.addEventListener('dragover', (ev) => {
        if (dragOrigen) {
            ev.preventDefault();
            if (lateralBackdrop) lateralBackdrop.style.pointerEvents = 'none';
        }
    });
});

/* =========================================================
   MODAL CONFIRMACIÓN
   ========================================================= */
let accionPendiente = null;

function mostrarConfirmacion(titulo, contenidoHTML, alAceptar, permiso) {
    modalTitulo.textContent = titulo;
    if (permiso) {
        modalAceptar.dataset.permiso = permiso;
        window.PermisosUI?.aplicar(modalAceptar);
    } else {
        delete modalAceptar.dataset.permiso;
        modalAceptar.hidden = false;
        modalAceptar.disabled = false;
        modalAceptar.classList.remove('permiso-ui-oculto');
        modalAceptar.removeAttribute('aria-hidden');
    }
    if (typeof contenidoHTML === 'string' && contenidoHTML.startsWith('<')) {
        modalTexto.innerHTML = contenidoHTML;
    } else {
        modalTexto.innerHTML = `<p>${contenidoHTML}</p>`;
    }
    modal.style.display = 'flex';
    accionPendiente = alAceptar;
}

modalCancelar.addEventListener('click', () => {
    modal.style.display = 'none';
    accionPendiente = null;
});

modalAceptar.addEventListener('click', async () => {
    modal.style.display = 'none';
    if (accionPendiente) {
        const fn = accionPendiente;
        accionPendiente = null;
        await fn();
    }
});

/* =========================================================
   MODAL ZONA LIBRE
   ========================================================= */

/* El tamaño de letra es propiedad de la zona (no de cada celda), así que se lee
   el primero válido de las celdas del grupo. NULL/0 = automático. */
function tamanioFuenteDelGrupo(grupo) {
    if (!grupo) return null;
    if (grupo.tamanioFuente != null) {
        const directo = Number(grupo.tamanioFuente);
        if (Number.isFinite(directo) && directo > 0) return directo;
    }
    for (const celda of grupo.celdas || []) {
        const valor = Number(celda?.TamanioFuente);
        if (Number.isFinite(valor) && valor > 0) return valor;
    }
    return null;
}

function textoFuenteZonaLibre(valor) {
    const numero = Number(valor);
    if (!Number.isFinite(numero) || numero <= 0) return '';
    /* Sin decimales inútiles: 14 en vez de 14.0 */
    return String(Math.round(numero * 10) / 10);
}

/* Lee el campo del modal. Vacío o inválido = automático (null). */
function leerFuenteZonaLibre() {
    if (!inputFuenteZonaLibre) return null;
    const crudo = String(inputFuenteZonaLibre.value ?? '').trim().replace(',', '.');
    if (!crudo) return null;
    const numero = Number(crudo);
    if (!Number.isFinite(numero) || numero <= 0) return null;
    return Math.min(FUENTE_ZONA_MAX, Math.max(FUENTE_ZONA_MIN, Math.round(numero * 10) / 10));
}

function abrirModalZonaLibre(grupo = null) {
    if (guardandoZonaLibre) return;
    if (!grupo && celdasLibresSeleccionadas.length === 0) {
        alert('Primero selecciona una o más celdas vacías.');
        return;
    }

    guardandoZonaLibre = true;
    zonaLibreEditando = grupo;
    modalZonaLibreTitulo.textContent = grupo ? 'Editar zona libre' : 'Nueva zona libre';
    modalZonaLibreNombre.value = grupo?.nombre || '';
    inputColorZonaLibre.value = colorParaInput(grupo?.color, COLOR_ZONA_LIBRE_DEFECTO);
    /* Tamaño de letra guardado (vacío = automático). Se toma del grupo completo
       porque el valor vive en todas las filas de la zona, no en una celda. */
    if (inputFuenteZonaLibre) {
        inputFuenteZonaLibre.value = grupo ? textoFuenteZonaLibre(tamanioFuenteDelGrupo(grupo)) : '';
    }
    if (grupo) {
        celdasLibresSeleccionadas = grupo.celdas.map(celda => ({
            fila: celda.Fila,
            columna: celda.Columna
        }));
    }
    if (modalZonaLibreEliminar) {
        const puedeEliminar = !window.PermisosUI || window.PermisosUI.puede('plano:zonas:eliminar');
        modalZonaLibreEliminar.hidden = !grupo || !puedeEliminar;
    }
    modalZonaLibreCeldas.textContent = `Celdas seleccionadas: ${celdasLibresSeleccionadas.length}`;
    modalZonaLibre.style.display = 'flex';

    setTimeout(() => {
        modalZonaLibreNombre.focus();
        modalZonaLibreNombre.select();
    }, 50);
}

modalZonaLibreCancelar.addEventListener('click', () => {
    modalZonaLibre.style.display = 'none';
    guardandoZonaLibre = false;
    zonaLibreEditando = null;
    celdasLibresSeleccionadas = [];
    renderGridPanel(panelIzq);
    renderGridPanel(panelDer);
});

function eliminarZonaLibreDelModal() {
    const grupo = zonaLibreEditando;
    if (!grupo) return;

    modalZonaLibre.style.display = 'none';
    guardandoZonaLibre = false;

    mostrarConfirmacion(
        'Eliminar zona libre',
        `¿Eliminar la zona libre <b>"${grupo.nombre}"</b> (${grupo.celdas.length} celda(s))?`,
        async () => {
            try {
                const res = await window.api.plano.eliminarZonaLibre(
                    panelActivo.idPiso, grupo.nombre, grupo.color
                );
                if (!res || res.ok === false) {
                    mostrarToast(res?.mensaje || 'No se pudo eliminar la zona libre', 'error', 4000);
                    return;
                }
                mostrarToast(res.mensaje || `Zona libre "${grupo.nombre}" eliminada`, 'exito');
            } catch (err) {
                mostrarToast('Error al eliminar: ' + err.message, 'error', 4000);
                return;
            }
            zonaLibreEditando = null;
            celdasLibresSeleccionadas = [];
            await recargarPanel(panelActivo);
        },
        'plano:zonas:eliminar'
    );
}

if (modalZonaLibreEliminar) {
    modalZonaLibreEliminar.addEventListener('click', eliminarZonaLibreDelModal);
}

modalZonaLibreAceptar.addEventListener('click', async () => {
    if (!guardandoZonaLibre) return;

    const nombre = modalZonaLibreNombre.value.trim();
    const color = inputColorZonaLibre.value || COLOR_ZONA_LIBRE_DEFECTO;
    const tamanioFuente = leerFuenteZonaLibre();
    if (!nombre) { alert('El texto es obligatorio.'); modalZonaLibreNombre.focus(); return; }
    if (!panelActivo.idPiso) { alert('Selecciona un piso primero.'); return; }
    if (celdasLibresSeleccionadas.length === 0) { alert('No hay celdas seleccionadas.'); return; }

    modalZonaLibreAceptar.disabled = true;

    const celdas = celdasLibresSeleccionadas.map(c => ({
        fila: Number(c.fila),
        columna: Number(c.columna)
    }));

    try {
        /* Las celdas se envían siempre: editar también puede mover el bloque. */
        const res = zonaLibreEditando
            ? await window.api.plano.actualizarZonaLibre(
                panelActivo.idPiso,
                zonaLibreEditando.nombre,
                zonaLibreEditando.color,
                nombre,
                color,
                celdas,
                tamanioFuente
            )
            : await window.api.plano.guardarZonaLibre(
                panelActivo.idPiso, nombre, color, celdas, tamanioFuente
            );
        if (!res || res.ok === false) {
            throw new Error(res?.mensaje || 'No se pudo guardar la zona libre');
        }
        mostrarToast(res.mensaje || `Zona libre "${nombre}" guardada`, 'exito');
    } catch (err) {
        mostrarToast('Error al guardar: ' + err.message, 'error', 4000);
        modalZonaLibreAceptar.disabled = false;
        return;
    }

    modalZonaLibre.style.display = 'none';
    modalZonaLibreAceptar.disabled = false;
    guardandoZonaLibre = false;
    zonaLibreEditando = null;
    celdasLibresSeleccionadas = [];
    await recargarPanel(panelActivo);
});

/* =========================================================
   MODAL EDITAR EQUIPO — FLUJO TIPO equipos.js
   ---------------------------------------------------------
   FIXES APLICADOS:
   1) edCargarPisosDelCliente ahora incluye el piso actual
      del equipo aunque no esté vinculado al cliente.
   2) edActualizarCamposSegunTipo ahora DESHABILITA y limpia
      los campos de la sección oculta (evita validaciones
      fantasma y datos residuales).
   3) Validaciones y UI según tipo IP (DHCP no pide red,
      no pide IP, no pide número host; Estática no pide
      hostname libre).
   4) Indicadores visuales de campos obligatorios y estados.
   ========================================================= */

function edLimpiarSelectConMensaje(select, msg) {
    if (!select) return;
    select.innerHTML = `<option value="">${msg}</option>`;
    select.disabled = true;
}

function edLlenarSelectConfig(select, items, placeholder) {
    if (!select) return;
    select.disabled = false;
    select.innerHTML = `<option value="">${placeholder}</option>`;

    if (!items || items.length === 0) {
        const opt = document.createElement('option');
        opt.value = ''; opt.disabled = true;
        opt.textContent = 'Sin valores. Haz clic en + para agregar uno.';
        select.appendChild(opt);
        return;
    }

    items.forEach(it => {
        const opt = document.createElement('option');
        opt.value = it.Valor;
        opt.dataset.descripcion = it.Descripcion || '';
        opt.textContent = it.Descripcion ? `${it.Valor} — ${it.Descripcion}` : it.Valor;
        select.appendChild(opt);
    });
}

function edSetSelectValorConHuerfano(select, valor, etiquetaHuerfano) {
    if (!select) return;
    if (!valor) { select.value = ''; return; }
    const existe = Array.from(select.options).some(o => o.value === String(valor));
    if (!existe) {
        const opt = document.createElement('option');
        opt.value = valor;
        opt.textContent = etiquetaHuerfano || `${valor} (valor guardado, no está en catálogo)`;
        opt.style.color = '#b7791f';
        opt.style.fontStyle = 'italic';
        select.appendChild(opt);
    }
    select.value = String(valor);
}

function edLlenarSelectClientes() {
    if (!edCliente) return;
    edCliente.innerHTML = '';
    clientes.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.IdCliente;
        opt.textContent = `${c.Codigo} - ${c.Nombre}`;
        edCliente.appendChild(opt);
    });
}

function edLlenarSelectRoles() {
    if (!edRol) return;
    edRol.innerHTML = '';
    roles.forEach(r => {
        const opt = document.createElement('option');
        opt.value = r.IdRolEquipo;
        opt.textContent = `${r.Codigo} - ${r.Nombre}`;
        edRol.appendChild(opt);
    });
}

/**
 * FIX PRINCIPAL:
 * Carga los pisos del cliente seleccionado.
 * Si se pasa `idPisoActual`, se asegura de incluirlo en la lista
 * aunque el piso ya no esté vinculado al cliente.
 */
async function edCargarPisosDelCliente(idCliente, idPisoActual = null) {
    if (!edPiso) return;
    if (!idCliente) {
        edLimpiarSelectConMensaje(edPiso, '-- Selecciona un cliente primero --');
        return;
    }
    try {
        const todos = await window.api.pisos.listar();

        // Pisos que pertenecen al cliente
        edPisosCliente = todos.filter(p =>
            (p.clientes || []).some(c => Number(c.IdCliente) === Number(idCliente))
        );

        // FIX: si el equipo tiene un piso guardado que NO está en la lista del cliente,
        // lo agregamos igual para no perder la referencia.
        if (idPisoActual != null) {
            const yaExiste = edPisosCliente.some(
                p => Number(p.IdPiso) === Number(idPisoActual)
            );
            if (!yaExiste) {
                const pisoGuardado = todos.find(
                    p => Number(p.IdPiso) === Number(idPisoActual)
                );
                if (pisoGuardado) {
                    edPisosCliente.push(pisoGuardado);
                }
            }
        }

        edPiso.disabled = false;
        edPiso.innerHTML = '<option value="">-- Selecciona un piso --</option>';

        // Ordenar por nombre para consistencia visual
        edPisosCliente.sort((a, b) =>
            String(a.Nombre).localeCompare(String(b.Nombre))
        );

        edPisosCliente.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.IdPiso;
            opt.textContent = p.Nombre;
            edPiso.appendChild(opt);
        });

        if (edPisosCliente.length === 0) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.disabled = true;
            opt.textContent = 'Este cliente no tiene pisos asignados.';
            edPiso.appendChild(opt);
        }
    } catch (err) {
        console.error(err);
        edLimpiarSelectConMensaje(edPiso, '-- Error al cargar pisos --');
    }
}

async function edCargarConfiguracionesDelCliente(idCliente) {
    if (!idCliente) {
        edLimpiarSelectConMensaje(edMascara, '-- Selecciona un cliente primero --');
        edLimpiarSelectConMensaje(edPuerta,  '-- Selecciona un cliente primero --');
        edLimpiarSelectConMensaje(edDns1,    '-- Selecciona un cliente primero --');
        edLimpiarSelectConMensaje(edDns2,    '-- Selecciona un cliente primero --');
        edLimpiarSelectConMensaje(edUsuario, '-- Selecciona un cliente primero --');
        edDominiosCargados = [];
        return;
    }
    try {
        const [mascaras, puertas, dns1s, dns2s, doms] = await Promise.all([
            window.api.config.listarPorClienteTipo(idCliente, 'Mascara'),
            window.api.config.listarPorClienteTipo(idCliente, 'PuertaEnlace'),
            window.api.config.listarPorClienteTipo(idCliente, 'DNS1'),
            window.api.config.listarPorClienteTipo(idCliente, 'DNS2'),
            window.api.dominios.listarPorCliente(idCliente)
        ]);

        edDominiosCargados = doms;
        dominiosCache[idCliente] = doms;

        edLlenarSelectConfig(edMascara, mascaras, '-- Máscara --');
        edLlenarSelectConfig(edPuerta,  puertas,  '-- Puerta de enlace --');
        edLlenarSelectConfig(edDns1,    dns1s,    '-- DNS 1 --');
        edLlenarSelectConfig(edDns2,    dns2s,    '-- DNS 2 (opcional) --');

        if (edUsuario) {
            edUsuario.disabled = false;
            edUsuario.innerHTML = '<option value="">-- Usuario admin · Dominio --</option>';
            doms.forEach(d => {
                const opt = document.createElement('option');
                opt.value = d.UsuarioAdmin || '';
                opt.disabled = !d.UsuarioAdmin;
                opt.dataset.password = d.Password;
                opt.dataset.nombreDominio = d.NombreDominio || '';
                opt.textContent = d.UsuarioAdmin
                    ? `${d.NombreDominio} · ${d.UsuarioAdmin}`
                    : `${d.NombreDominio} · sin usuario admin`;
                edUsuario.appendChild(opt);
            });
            if (doms.length === 0) {
                const opt = document.createElement('option');
                opt.value = ''; opt.disabled = true;
                opt.textContent = 'Sin dominios configurados.';
                edUsuario.appendChild(opt);
            }
        }
    } catch (err) {
        console.error('Error cargando configuraciones (editar):', err);
    }
}

function edConstruirHostname(idRol, idCli, ip) {
    if (!idRol || !idCli || !ip) return '';
    const partes = ip.split('.');
    if (partes.length !== 4) return '';
    const ultimo = parseInt(partes[3], 10);
    if (isNaN(ultimo)) return '';

    const rol = roles.find(r => Number(r.IdRolEquipo) === Number(idRol));
    const cli = clientes.find(c => Number(c.IdCliente) === Number(idCli));
    if (!rol || !cli) return '';

    return `${rol.Codigo}-${cli.Codigo}${ultimo}`;
}

function edActualizarNumeroHost() {
    if (!edIP || !edNumeroHost) return;
    const partes = edIP.value.trim().split('.');
    if (partes.length === 4) {
        const ultimo = parseInt(partes[3], 10);
        edNumeroHost.value = isNaN(ultimo) ? '' : ultimo;
    } else {
        edNumeroHost.value = '';
    }
}

function edActualizarPreviewHostname() {
    if (!edChkManual || !edHostnamePreview) return;
    if (edChkManual.checked) { edActualizarNumeroHost(); return; }
    const idRol = parseInt(edRol.value, 10);
    const idCli = parseInt(edCliente.value, 10);
    const ip = edIP.value.trim();
    edHostnamePreview.value = edConstruirHostname(idRol, idCli, ip);
    edActualizarNumeroHost();
}

/**
 * FIX: actualiza visibilidad, DISABLED y LIMPIEZA de campos
 * según el tipo de IP seleccionado.
 *
 * Estática:
 *   - Muestra: IP, Número host, Hostname (auto/manual), Red (máscara, puerta, DNS)
 *   - Oculta: hostname DHCP libre
 *
 * DHCP:
 *   - Muestra: hostname libre
 *   - Oculta y DESHABILITA: IP, Número host, Hostname auto, Red completa
 *   - Al guardar NO se envían esos campos (van como null)
 */
function edActualizarCamposSegunTipo() {
    if (!edTipoIP) return;
    const tipo = edTipoIP.value;
    const esEstatica = tipo === 'Estatica';

    if (esEstatica) {
        // Mostrar bloques de Estática
        if (edCampoHostEst) edCampoHostEst.classList.remove('campo-oculto');
        if (edCampoHostDHCP) edCampoHostDHCP.classList.add('campo-oculto');
        if (edFilaCheckbox) edFilaCheckbox.style.display = 'flex';
        if (edSeccionRed) edSeccionRed.style.display = 'block';

        // Habilitar campos de Estática
        [edIP, edNumeroHost, edHostnamePreview, edMascara, edPuerta, edDns1, edDns2]
            .forEach(el => { if (el) el.disabled = false; });

        // Deshabilitar y limpiar hostname DHCP
        if (edHostnameLibre) {
            edHostnameLibre.disabled = true;
            edHostnameLibre.value = '';
        }
    } else {
        // DHCP: ocultar bloques de Estática
        if (edCampoHostEst) edCampoHostEst.classList.add('campo-oculto');
        if (edCampoHostDHCP) edCampoHostDHCP.classList.remove('campo-oculto');
        if (edFilaCheckbox) edFilaCheckbox.style.display = 'none';
        if (edSeccionRed) edSeccionRed.style.display = 'none';

        // Deshabilitar campos de Estática
        [edIP, edNumeroHost, edHostnamePreview, edMascara, edPuerta, edDns1, edDns2]
            .forEach(el => { if (el) el.disabled = true; });

        // Limpiar valores residuales (para que no se envíen al backend)
        if (edIP) edIP.value = '';
        if (edNumeroHost) edNumeroHost.value = '';
        if (edHostnamePreview) edHostnamePreview.value = '';
        if (edMascara) edMascara.value = '';
        if (edPuerta) edPuerta.value = '';
        if (edDns1) edDns1.value = '';
        if (edDns2) edDns2.value = '';

        // Habilitar hostname DHCP
        if (edHostnameLibre) edHostnameLibre.disabled = false;
    }

    // Actualizar indicador de campos obligatorios visibles
    edActualizarIndicadoresObligatorios();
}

/**
 * FIX UI/UX: resalta visualmente los campos obligatorios según
 * el tipo de IP seleccionado.
 */
function edActualizarIndicadoresObligatorios() {
    const esEstatica = edTipoIP && edTipoIP.value === 'Estatica';

    // Marcar/desmarcar campos como "requerido" visualmente
    const camposRequeridos = esEstatica
        ? [edIP, edMascara, edPuerta, edDns1, edUsuario, edPassword]
        : [edHostnameLibre, edUsuario, edPassword];

    // Limpiar clases
    document.querySelectorAll('#modal-editar-equipo .campo-obligatorio')
        .forEach(el => el.classList.remove('campo-obligatorio'));

    camposRequeridos.forEach(el => {
        if (!el) return;
        // Buscar el wrapper del campo (div padre)
        const wrap = el.closest('div');
        if (wrap) wrap.classList.add('campo-obligatorio');
    });
}

function edConfigurarInputIP(input) {
    if (!input) return;
    input.addEventListener('input', () => {
        let valor = input.value.replace(/[^0-9.]/g, '');
        const partes = valor.split('.').slice(0, 4);
        const partesLimpias = partes.map(p => p.slice(0, 3));
        valor = partesLimpias.join('.');
        if (partesLimpias.length < 4) {
            const ultima = partesLimpias[partesLimpias.length - 1];
            const puntoYaEscrito = input.value.endsWith('.');
            if (ultima.length === 3 && !puntoYaEscrito) valor = valor + '.';
        }
        input.value = valor;
        edActualizarPreviewHostname();
    });
    input.addEventListener('blur', () => {
        const partes = input.value.split('.');
        while (partes.length < 4 && partes[0] !== '') partes.push('0');
        if (partes[0] !== '') {
            input.value = partes.slice(0, 4).join('.');
            edActualizarPreviewHostname();
        }
    });
}

/* Deja el formulario del modal como recién abierto, para dar de alta.
   Mismo criterio que limpiarFormulario() de equipos.js. */
function edLimpiarFormulario() {
    if (edCliente) edCliente.value = '';
    edLimpiarSelectConMensaje(edPiso, '-- Selecciona un cliente primero --');
    if (edRol) edRol.value = '';
    if (edTipoIP) edTipoIP.value = 'Estatica';

    edLimpiarSelectConMensaje(edMascara, '-- Selecciona un cliente primero --');
    edLimpiarSelectConMensaje(edPuerta, '-- Selecciona un cliente primero --');
    edLimpiarSelectConMensaje(edDns1, '-- Selecciona un cliente primero --');
    edLimpiarSelectConMensaje(edDns2, '-- Selecciona un cliente primero --');
    edLimpiarSelectConMensaje(edUsuario, '-- Selecciona un cliente primero --');

    if (edChkManual) edChkManual.checked = false;
    if (edHostnamePreview) {
        edHostnamePreview.value = '';
        edHostnamePreview.readOnly = true;
        edHostnamePreview.placeholder = 'Se armará automáticamente...';
    }
    if (edHostnameLibre) edHostnameLibre.value = '';
    if (edIP) edIP.value = '';
    if (edNumeroHost) edNumeroHost.value = '';
    if (edPassword) edPassword.value = '';

    limpiarHintRango(edIPHint);
    edMostrarHintRol(null);

    edActualizarCamposSegunTipo();
}

/* Si el alta se abrió desde un panel concreto, se elige ese piso en cuanto
   el cliente seleccionado lo tenga entre los suyos. */
function edPreseleccionarPisoSugerido() {
    if (!edEsModoCreacion || !edPisoSugerido || !edPiso || edPiso.value) return;
    const valor = String(edPisoSugerido);
    if (Array.from(edPiso.options).some(o => o.value === valor)) edPiso.value = valor;
}

/* Alta de equipo desde el plano: reutiliza el MISMO modal y el MISMO payload
   que la página Equipos (window.api.equipos.crear), así no hay dos caminos
   distintos para dar de alta una IP. */
async function abrirModalNuevoEquipo(panel) {
    if (!panel?.idPiso) {
        mostrarToast('Selecciona un piso primero.', 'warn', 3500);
        return;
    }

    /* La propuesta futura no puede inventar equipos: el inventario es único y
       la propuesta sólo reubica lo que ya existe. Se avisa y, si el usuario
       acepta, el alta se hace en el inventario real y luego se coloca. */
    if (panel.escenarioFuturoId) {
        const aviso = await window.Swal.fire({
            icon: 'info',
            title: 'Alta desde una propuesta',
            html: `<div style="text-align:left;font-size:0.9rem;">
                Una propuesta futura no puede crear equipos que no existan: el
                inventario es único y la propuesta sólo reubica equipos ya registrados.<br><br>
                <div style="background:#f8fafc;padding:10px;border-radius:6px;border-left:3px solid #14b8a6;">
                    El equipo se dará de alta en el <b>inventario real</b> y después
                    aparecerá en <b>Equipos sin ubicar</b> de la propuesta para
                    colocarlo donde quieras.
                </div></div>`,
            showCancelButton: true,
            confirmButtonText: 'Continuar',
            cancelButtonText: 'Cancelar',
            reverseButtons: true,
            focusCancel: true,
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm',
                confirmButton: 'swal2-confirm swal2-styled',
                cancelButton: 'swal2-cancel swal2-styled'
            }
        });
        if (!aviso.isConfirmed) return;
    }

    edInvalidarCacheRangos();
    edEsModoCreacion = true;
    edPisoSugerido = panel.idPiso;
    equipoEditando = { equipo: null, panel, creando: true };

    if (editarTitulo) editarTitulo.textContent = 'Nuevo equipo';
    if (editarInfo) editarInfo.innerHTML = `
        <div><b>Piso:</b> ${pisos.find(p => Number(p.IdPiso) === Number(panel.idPiso))?.Nombre || ''}</div>
        <div><b>Alta:</b> el equipo se registra en el inventario; después puedes colocarlo en el plano.</div>
        ${panel.escenarioFuturoId ? '<div><b>Propuesta:</b> no modifica el plano actual.</div>' : ''}
    `;
    if (editarMensaje) { editarMensaje.style.display = 'none'; editarMensaje.textContent = ''; }
    if (editarEliminar) editarEliminar.hidden = true;
    if (editarConfirmar) editarConfirmar.textContent = 'Crear equipo';

    edLlenarSelectClientes();
    edLlenarSelectRoles();
    edLimpiarFormulario();

    if (modalEditarEquipo) modalEditarEquipo.style.display = 'flex';
    setTimeout(() => { if (edCliente) edCliente.focus(); }, 60);
}

async function abrirModalEditarEquipo(equipo, panel) {
    edEsModoCreacion = false;
    edPisoSugerido = null;
    equipoEditando = { equipo, panel };

    /* Rangos vigentes en cada apertura: de ellos dependen el rol inferido
       por IP y el aviso de pertenencia al rango. */
    edInvalidarCacheRangos();

    // FIX: usar equipo.IdPiso o, si no viene, el piso del panel activo
    const idPisoReal = equipo.IdPiso ?? panel.idPiso;

    if (editarTitulo) editarTitulo.textContent = `Editar equipo — ${equipo.Hostname}`;
    const posicion = equipo._fila != null && equipo._col != null
        ? `Fila ${equipo._fila}, Columna ${equipo._col}`
        : 'Sin ubicar';
    if (editarInfo) editarInfo.innerHTML = `
        <div><b>Posición:</b> ${posicion}</div>
        <div><b>Cliente actual:</b> ${equipo.ClienteCodigo || '—'}</div>
        <div><b>Rol actual:</b> ${equipo.RolCodigo || '—'}</div>
        <div><b>Piso:</b> ${pisos.find(p => Number(p.IdPiso) === Number(idPisoReal))?.Nombre || ''}</div>
        ${panel.escenarioFuturoId ? '<div><b>Propuesta temporal:</b> los cambios no modifican el equipo original.</div>' : ''}
    `;
    editarConfirmar.textContent = panel.escenarioFuturoId ? 'Guardar en copia futura' : 'Guardar cambios';
    /* En una propuesta futura el borrado definitivo no aplica: el modal ofrece
       sólo "quitar de la propuesta" (ver eliminarEquipoDesdePlano). */
    if (editarEliminar) editarEliminar.hidden = false;

    if (editarMensaje) { editarMensaje.style.display = 'none'; editarMensaje.textContent = ''; }

    edLlenarSelectClientes();
    edLlenarSelectRoles();

    if (edCliente) edCliente.value = equipo.IdCliente != null ? String(equipo.IdCliente) : '';

    // FIX: al cargar pisos, incluir el piso actual del equipo
    if (equipo.IdCliente != null) {
        await edCargarPisosDelCliente(equipo.IdCliente, idPisoReal);
        if (idPisoReal && edPiso) {
            const pisoObj = pisos.find(p => Number(p.IdPiso) === Number(idPisoReal));
            edSetSelectValorConHuerfano(
                edPiso,
                String(idPisoReal),
                `${pisoObj?.Nombre || 'Piso ' + idPisoReal} (no vinculado al cliente)`
            );
        }
        await edCargarConfiguracionesDelCliente(equipo.IdCliente);
    } else {
        edLimpiarSelectConMensaje(edPiso, '-- Selecciona un cliente --');
        await edCargarConfiguracionesDelCliente(null);
    }

    if (edRol) edRol.value = equipo.IdRolEquipo != null ? String(equipo.IdRolEquipo) : '';
    if (edTipoIP) edTipoIP.value = equipo.TipoIP || 'Estatica';
    if (edChkManual) edChkManual.checked = false;

    if (edHostnamePreview) {
        edHostnamePreview.readOnly = true;
        edHostnamePreview.placeholder = 'Se armará automáticamente...';
    }
    if (edHostnameLibre) edHostnameLibre.value = '';

    // Primero actualizamos visibilidad/disabled según tipo
    edActualizarCamposSegunTipo();

    // Luego rellenamos valores (solo los que aplican según tipo)
    if (equipo.TipoIP === 'Estatica') {
        if (edIP) edIP.value = equipo.IP || '';
        if (edNumeroHost) edNumeroHost.value = equipo.NumeroHost ?? '';
        if (edHostnamePreview) edHostnamePreview.value = equipo.Hostname || '';

        edSetSelectValorConHuerfano(edMascara, equipo.Mascara || '');
        edSetSelectValorConHuerfano(edPuerta,  equipo.PuertaEnlace || '');
        edSetSelectValorConHuerfano(edDns1,    equipo.DNS1 || '');
        edSetSelectValorConHuerfano(edDns2,    equipo.DNS2 || '');

        // ============================================================
        // FIX PRINCIPAL: recalcular NúmeroHost y HostnamePreview
        // aunque el usuario no haya tocado el input de IP.
        // ============================================================
        edActualizarNumeroHost();
        // Si el checkbox manual está desmarcado, reconstruir el hostname
        // a partir de rol + cliente + IP (para que se vea consistente).
        // Si el checkbox está marcado, respetar el hostname guardado.
        if (!edChkManual.checked) {
            const idRol = parseInt(edRol.value, 10);
            const idCli = parseInt(edCliente.value, 10);
            const ip = edIP.value.trim();
            const autoHost = edConstruirHostname(idRol, idCli, ip);
            // Si el auto-generado coincide con el guardado, usarlo;
            // si no coincide (porque el hostname guardado era custom),
            // respetar el guardado y marcar el checkbox manual.
            if (autoHost && autoHost !== equipo.Hostname) {
                // El hostname guardado NO coincide con el auto-generado
                // → activar modo manual y dejar el guardado
                if (edChkManual) edChkManual.checked = true;
                if (edHostnamePreview) {
                    edHostnamePreview.readOnly = false;
                    edHostnamePreview.value = equipo.Hostname || '';
                }
            } else {
                // Coincide o no se pudo construir → usar el guardado
                if (edHostnamePreview) edHostnamePreview.value = equipo.Hostname || autoHost || '';
            }
        }
    } else {
        if (edHostnameLibre) edHostnameLibre.value = equipo.Hostname || '';
    }

    const dominioActual = edDominiosCargados.find(d =>
        d.UsuarioAdmin === equipo.UsuarioAdmin || d.NombreDominio === equipo.UsuarioAdmin
    );
    edSetSelectValorConHuerfano(
        edUsuario,
        equipo.UsuarioAdminDominio || dominioActual?.UsuarioAdmin || equipo.UsuarioAdmin || ''
    );
    if (edPassword) edPassword.value = equipo.PasswordAdmin ?? '';

    /* Red y administración: si el cliente tiene un único valor cargado en el
       catálogo y el campo quedó vacío, se rellena solo (nunca pisa lo guardado). */
    edAutollenarConfiguracion();

    if (modalEditarEquipo) modalEditarEquipo.style.display = 'flex';
    /* El aviso de rango se calcula con los valores ya cargados del equipo. */
    edActualizarHintRango();
    setTimeout(() => { if (edCliente) edCliente.focus(); }, 60);
}

if (edCliente) {
    edCliente.addEventListener('change', async () => {
        const id = parseInt(edCliente.value, 10);
        edLimpiarSelectConMensaje(edPiso, '-- Cargando... --');
        if (id) {
            // En cambio manual de cliente, no hay piso "actual" que preservar
            await edCargarPisosDelCliente(id, null);
            await edCargarConfiguracionesDelCliente(id);
            /* En el alta, el piso del panel desde el que se abrió el modal se
               elige solo cuando el cliente lo tiene entre los suyos. */
            edPreseleccionarPisoSugerido();
            /* Con el cliente nuevo, red y administración se rellenan solas
               cuando el catálogo ofrece un único valor. */
            edAutollenarConfiguracion();
        } else {
            edLimpiarSelectConMensaje(edPiso, '-- Selecciona un cliente primero --');
            await edCargarConfiguracionesDelCliente(null);
            edMostrarHintRol(null);
        }
        edActualizarPreviewHostname();
        edInferirRolPorIP();
    });
}

if (edRol) edRol.addEventListener('change', edActualizarPreviewHostname);

if (edUsuario) {
    edUsuario.addEventListener('change', () => {
        const opt = edUsuario.options[edUsuario.selectedIndex];
        if (edPassword) edPassword.value = (opt && opt.dataset.password) ? opt.dataset.password : '';
    });
}

if (edTipoIP) edTipoIP.addEventListener('change', edActualizarCamposSegunTipo);

if (edChkManual) {
    edChkManual.addEventListener('change', () => {
        const manual = edChkManual.checked;
        if (manual) {
            edHostnamePreview.readOnly = false;
            edHostnamePreview.focus();
            edHostnamePreview.placeholder = 'Escribe el hostname manualmente...';
        } else {
            edHostnamePreview.readOnly = true;
            edHostnamePreview.placeholder = 'Se armará automáticamente...';
            edActualizarPreviewHostname();
        }
    });
}

edConfigurarInputIP(edIP);

function cerrarModalEditarEquipo() {
    if (!modalEditarEquipo) return;
    modalEditarEquipo.style.display = 'none';
    equipoEditando = null;
    edGuardando = false;
    /* El modal sirve para editar y para dar de alta: al cerrarlo se vuelve
       siempre al modo edición. */
    edEsModoCreacion = false;
    edPisoSugerido = null;
    if (editarConfirmar) editarConfirmar.textContent = 'Guardar cambios';
    if (editarEliminar) editarEliminar.hidden = true;
}

if (editarCerrar) {
    editarCerrar.addEventListener('click', cerrarModalEditarEquipo);
}

/* Eliminar desde el modal de edición: siempre pregunta si el equipo sólo sale
   del plano o si se borra definitivamente (ver eliminarEquipoDesdePlano). */
if (editarEliminar) {
    editarEliminar.addEventListener('click', () => {
        if (!equipoEditando || edGuardando) return;
        /* En el alta todavía no existe nada que eliminar. */
        if (edEsModoCreacion) return;
        const { equipo, panel } = equipoEditando;
        eliminarEquipoDesdePlano(equipo, panel);
    });
}

/* Escape cierra el modal de Editar Equipo en cualquier estado,
   sin depender del guard de los módulos de zona. */
document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (!modalEditarEquipo || modalEditarEquipo.style.display !== 'flex') return;
    ev.preventDefault();
    ev.stopPropagation();
    cerrarModalEditarEquipo();
});

function edMostrarError(texto) {
    if (!editarMensaje) return;
    editarMensaje.textContent = texto;
    editarMensaje.className = 'mensaje error';
    editarMensaje.style.display = 'block';
}

/* =========================================================
   RANGOS IP EN EL PLANO

   La edición de equipos desde el Plano (modal Editar Equipo y modal
   Mover entre pisos → "Editar datos del equipo") aplica exactamente la
   misma norma que la página de Equipos: si el cliente tiene rangos
   declarados, la IP estática debe caer dentro del rango del perfil.
   El backend ya la bloquea; aquí se avisa en línea y se explica el
   motivo para que no haya incoherencias entre pantallas.
   ========================================================= */
const edIPHint = document.getElementById('ed-ip-hint');
const mvIPHint = document.getElementById('mv-ip-hint');
const RE_IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

let tokenHintRangoEd = 0;
let tokenHintRangoMv = 0;

function limpiarHintRango(hint) {
    if (!hint) return;
    hint.textContent = '';
    hint.className = 'ayuda-rango oculto';
}

function aplicarHintRango(hint, info) {
    if (!hint) return;
    if (!info) { limpiarHintRango(hint); return; }
    hint.textContent = info.texto;
    hint.className = 'ayuda-rango ' + info.clase;
}

/* Consulta el rango autorizado. Devuelve null cuando no aplica (DHCP, sin
   cliente, IP incompleta o error de comunicación) para no mostrar ruido. */
async function resolverHintRango(idCliente, idRol, tipoIP, ip) {
    if (tipoIP !== 'Estatica' || !idCliente || !RE_IPV4.test(ip)) return null;
    try {
        const res = await window.api.rangos.validarIP(idCliente, idRol || null, ip);
        if (res && res.ok === false && res.aplica) {
            return { clase: 'alerta', texto: res.mensaje || 'La IP está fuera del rango autorizado.' };
        }
        if (res && res.rango) {
            return {
                clase: 'ok',
                texto: `Dentro del rango permitido (${res.rango.IPInicio} – ${res.rango.IPFin}).`
            };
        }
        return {
            clase: 'neutra',
            texto: 'Este cliente no tiene rangos configurados: la IP no se restringe.'
        };
    } catch (_) {
        return null;
    }
}

async function edActualizarHintRango() {
    const token = ++tokenHintRangoEd;
    const info = await resolverHintRango(
        parseInt(edCliente.value, 10),
        parseInt(edRol.value, 10),
        edTipoIP.value,
        edIP.value.trim()
    );
    if (token !== tokenHintRangoEd) return;
    aplicarHintRango(edIPHint, info);
}

async function mvActualizarHintRango() {
    const token = ++tokenHintRangoMv;
    const info = await resolverHintRango(
        parseInt(mvCliente.value, 10),
        parseInt(mvRol.value, 10),
        mvTipoIP.value,
        mvIP.value.trim()
    );
    if (token !== tokenHintRangoMv) return;
    aplicarHintRango(mvIPHint, info);
}

/* Aviso explícito cuando el backend rechaza la IP por rango (mismo mensaje
   que ve el usuario en la página de Equipos). */
async function alertaRangoIP(res, ip) {
    const permitidos = (res?.detalle?.aplicables || [])
        .map(r => `${r.IPInicio} – ${r.IPFin}`)
        .join(', ');
    const escapar = (valor) => String(valor ?? '').replace(/[&<>"']/g, (c) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));

    await window.Swal.fire({
        icon: 'warning',
        title: 'IP fuera de rango',
        html: `<div style="text-align:left;font-size:0.9rem;">
            ${escapar(res?.mensaje || 'La IP no está dentro del rango autorizado.')}<br><br>
            <div style="background:#f8fafc;padding:10px;border-radius:6px;border-left:3px solid #14b8a6;">
                <b>IP capturada:</b> ${escapar(ip || '')}<br>
                <b>Rangos permitidos:</b> ${escapar(permitidos || 'Sin rangos para este perfil')}
            </div>
            <p style="margin-top:10px;color:#7a7563;">
                Ajusta la IP o configura el rango en <b>Equipos → Rangos IP</b>.
            </p></div>`,
        confirmButtonText: 'Entendido',
        buttonsStyling: false,
        customClass: { popup: 'cl-confirm', confirmButton: 'swal2-confirm swal2-styled' }
    });
}

if (edIP) {
    edIP.addEventListener('input', edActualizarHintRango);
    edIP.addEventListener('blur', edActualizarHintRango);
}
if (edCliente) edCliente.addEventListener('change', edActualizarHintRango);
if (edRol) edRol.addEventListener('change', edActualizarHintRango);
if (edTipoIP) edTipoIP.addEventListener('change', edActualizarHintRango);

if (mvIP) {
    mvIP.addEventListener('input', mvActualizarHintRango);
    mvIP.addEventListener('blur', mvActualizarHintRango);
}
if (mvCliente) mvCliente.addEventListener('change', mvActualizarHintRango);
if (mvRol) mvRol.addEventListener('change', mvActualizarHintRango);
if (mvTipoIP) mvTipoIP.addEventListener('change', mvActualizarHintRango);

/* =========================================================
   ROL Y CONFIGURACIÓN AUTOMÁTICOS — MODAL EDITAR EQUIPO

   Misma norma que la página de Equipos:
     1) al capturar la IP se busca el rango declarado del cliente que la
        contiene; si ese rango tiene un perfil concreto, el rol se elige solo;
     2) red y administración se rellenan con lo que el cliente ya tiene
        cargado en el catálogo, sólo cuando hay un único valor y el campo
        está vacío (nunca se pisa una elección ni se inventan valores).
   ========================================================= */
const cacheRangosEd = new Map();

/** Rangos declarados del cliente, memorizados. Nunca rechaza: devuelve []. */
function edRangosDelCliente(idCliente) {
    const id = Number(idCliente);
    if (!id) return Promise.resolve([]);
    if (!cacheRangosEd.has(id)) {
        const peticion = window.api.rangos.listar(id)
            .then(lista => (Array.isArray(lista) ? lista : []))
            .catch(() => []);
        cacheRangosEd.set(id, peticion);
    }
    return cacheRangosEd.get(id);
}

/**
 * Olvida los rangos memorizados. Se llama al abrir el modal de edición para
 * que el rol inferido y la validación de IP usen siempre los rangos vigentes
 * (pudieron crearse o modificarse desde la última vez que se abrió).
 */
function edInvalidarCacheRangos(idCliente) {
    if (idCliente == null) { cacheRangosEd.clear(); return; }
    cacheRangosEd.delete(Number(idCliente));
}

/** IPv4 → entero comparable. Devuelve null si la IP no está completa. */
function edIPValorEntero(ip) {
    const partes = String(ip || '').trim().split('.');
    if (partes.length !== 4) return null;
    let valor = 0;
    for (const parte of partes) {
        const numero = Number(parte);
        if (!Number.isInteger(numero) || numero < 0 || numero > 255) return null;
        valor = valor * 256 + numero;
    }
    return valor;
}

const edRolHint = document.getElementById('ed-rol-hint');
let tokenRolEd = 0;

function edMostrarHintRol(texto, clase) {
    if (!edRolHint) return;
    if (!texto) {
        edRolHint.textContent = '';
        edRolHint.className = 'ayuda-rango oculto';
        return;
    }
    edRolHint.textContent = texto;
    edRolHint.className = `ayuda-rango ${clase || 'neutra'}`;
}

async function edInferirRolPorIP() {
    const token = ++tokenRolEd;
    const idCliente = edCliente ? parseInt(edCliente.value, 10) : NaN;
    const ip = edIP ? edIP.value.trim() : '';

    if (!edTipoIP || edTipoIP.value !== 'Estatica' || !idCliente || !RE_IPV4.test(ip)) {
        edMostrarHintRol(null);
        return;
    }

    const listaRangos = await edRangosDelCliente(idCliente);
    if (token !== tokenRolEd) return;
    if (!listaRangos.length) { edMostrarHintRol(null); return; }

    const valor = edIPValorEntero(ip);
    if (valor === null) { edMostrarHintRol(null); return; }

    const rangosQueCubren = listaRangos.filter(r => {
        const inicio = edIPValorEntero(r.IPInicio);
        const fin = edIPValorEntero(r.IPFin);
        return inicio !== null && fin !== null && valor >= inicio && valor <= fin;
    });

    if (!rangosQueCubren.length) {
        edMostrarHintRol('La IP no cae en ningún rango declarado: elige el rol manualmente.', 'neutra');
        return;
    }

    const idsPerfil = [...new Set(
        rangosQueCubren.map(r => Number(r.IdRolEquipo) || 0).filter(Boolean)
    )];

    if (!idsPerfil.length) {
        edMostrarHintRol('La IP cae en un rango heredado (sin perfil): elige el rol manualmente.', 'neutra');
        return;
    }
    if (idsPerfil.length > 1) {
        edMostrarHintRol('La IP cae en varios rangos con perfiles distintos: elige el rol manualmente.', 'alerta');
        return;
    }

    const idRol = idsPerfil[0];
    const rol = roles.find(r => Number(r.IdRolEquipo) === idRol);
    const nombreRol = rol ? (rol.Nombre || rol.Codigo) : `perfil ${idRol}`;

    if (edRol && String(edRol.value) !== String(idRol)) {
        edRol.value = String(idRol);
        edActualizarPreviewHostname();
    }
    edMostrarHintRol(`Rol inferido por la IP: ${nombreRol}.`, 'ok');
    /* El rol cambió: el aviso de rango debe recalcularse con el perfil nuevo. */
    edActualizarHintRango();
}

/** Opciones realmente elegibles de un select (sin el placeholder vacío). */
function edOpcionesUtiles(select) {
    return Array.from(select.options).filter(o => o.value !== '' && !o.disabled);
}

/** Selecciona el valor si el catálogo trae uno solo y el campo está vacío. */
function edAutoseleccionarUnico(select) {
    if (!select || select.disabled || select.value) return false;
    const opciones = edOpcionesUtiles(select);
    if (opciones.length !== 1) return false;
    select.value = opciones[0].value;
    return true;
}

function edPasswordDelDominio(select) {
    const opt = select && select.options[select.selectedIndex];
    return (opt && opt.dataset && opt.dataset.password) ? opt.dataset.password : '';
}

/**
 * Autollenado de red y administración con la información ya cargada del
 * cliente. Sólo actúa sobre campos vacíos y catálogos de un único valor.
 */
function edAutollenarConfiguracion() {
    if (!edTipoIP || edTipoIP.value !== 'Estatica') return false;
    let cambios = false;

    [edMascara, edPuerta, edDns1, edDns2].forEach(select => {
        if (edAutoseleccionarUnico(select)) cambios = true;
    });

    if (edAutoseleccionarUnico(edUsuario)) {
        const password = edPasswordDelDominio(edUsuario);
        if (password && edPassword) edPassword.value = password;
        cambios = true;
    } else if (edUsuario && edUsuario.value && edPassword && !edPassword.value) {
        /* El equipo ya traía dominio pero sin password: se toma del catálogo. */
        const password = edPasswordDelDominio(edUsuario);
        if (password) { edPassword.value = password; cambios = true; }
    }

    return cambios;
}

if (edIP) {
    edIP.addEventListener('input', edInferirRolPorIP);
    edIP.addEventListener('blur', edInferirRolPorIP);
}
if (edCliente) edCliente.addEventListener('change', edInferirRolPorIP);
if (edTipoIP) edTipoIP.addEventListener('change', edInferirRolPorIP);
/* Al volver de DHCP a Estática los campos se limpian: se rellenan otra vez. */
if (edTipoIP) edTipoIP.addEventListener('change', edAutollenarConfiguracion);

if (editarConfirmar) {
    editarConfirmar.addEventListener('click', async () => {
        if (!equipoEditando || edGuardando) return;

        const { equipo, panel } = equipoEditando;
        const tipo = edTipoIP.value;
        const esEstatica = tipo === 'Estatica';
        let hostnameFinal;

        // === VALIDACIÓN DE HOSTNAME SEGÚN TIPO ===
        if (esEstatica) {
            if (edChkManual.checked) {
                hostnameFinal = edHostnamePreview.value.trim();
                if (!hostnameFinal) {
                    edMostrarError('Escribe el hostname manualmente o desmarca la casilla.');
                    return;
                }
            } else {
                const idRol = parseInt(edRol.value, 10);
                const idCli = parseInt(edCliente.value, 10);
                const ip = edIP.value.trim();
                hostnameFinal = edConstruirHostname(idRol, idCli, ip);
                if (!hostnameFinal) {
                    edMostrarError('No se pudo armar el hostname. Verifica cliente, rol e IP.');
                    return;
                }
            }
        } else {
            hostnameFinal = edHostnameLibre.value.trim();
            if (!hostnameFinal) {
                edMostrarError('El hostname es obligatorio.');
                return;
            }
        }

        // === CONSTRUCCIÓN DEL PAYLOAD ===
        const datos = {
            idCliente:      parseInt(edCliente.value, 10),
            idPiso:         edPiso.value ? parseInt(edPiso.value, 10) : null,
            idRolEquipo:    parseInt(edRol.value, 10),
            tipoIP:         tipo,
            hostname:       hostnameFinal,
            numeroHost:     esEstatica ? parseInt(edNumeroHost.value, 10) : null,
            ip:             esEstatica ? (edIP.value.trim() || null) : null,
            /* El rango se resuelve en el backend a partir del cliente, el
               perfil y la IP: nunca se confía en lo que mande la pantalla. */
            mascara:        esEstatica ? (edMascara.value || null) : null,
            puertaEnlace:   esEstatica ? (edPuerta.value  || null) : null,
            dns1:           esEstatica ? (edDns1.value    || null) : null,
            dns2:           esEstatica ? (edDns2.value    || null) : null,
            usuarioAdmin:   edUsuario.value || null,
            passwordAdmin:  edPassword.value.trim() || null,
            activo:         true
        };

        // === VALIDACIONES GENERALES ===
        if (!datos.idCliente)   { edMostrarError('El cliente es obligatorio.'); return; }
        if (!datos.idRolEquipo) { edMostrarError('El rol es obligatorio.'); return; }
        if (!datos.hostname)    { edMostrarError('El hostname es obligatorio.'); return; }

        // Usuario/password: obligatorios siempre (según lógica original)
        if (!datos.usuarioAdmin)  { edMostrarError('El usuario admin es obligatorio.'); return; }
        if (!datos.passwordAdmin) { edMostrarError('El password admin es obligatorio.'); return; }

        // === VALIDACIONES ESPECÍFICAS DE ESTÁTICA ===
        if (esEstatica) {
            if (!datos.idPiso)       { edMostrarError('El piso es obligatorio para equipos estáticos.'); return; }
            if (!datos.ip)           { edMostrarError('La IP es obligatoria para equipos estáticos.'); return; }
            if (!datos.mascara)      { edMostrarError('La máscara es obligatoria.'); return; }
            if (!datos.puertaEnlace) { edMostrarError('La puerta de enlace es obligatoria.'); return; }
            if (!datos.dns1)         { edMostrarError('El DNS 1 es obligatorio.'); return; }
        }
        // DHCP no valida idPiso, ip, mascara, puerta, dns1, dns2

        edGuardando = true;
        editarConfirmar.disabled = true;
        editarConfirmar.textContent = 'Guardando...';

        try {
            /* Alta y edición comparten formulario: el alta llama exactamente al
               mismo backend que la página Equipos (equipos:crear), así las dos
               pantallas validan rangos, IP duplicada y hostname igual. */
            const creando = edEsModoCreacion;

            const res = creando
                ? await window.api.equipos.crear(datos)
                : (panel.escenarioFuturoId
                    ? await window.api.plano.editarEquipoFuturo(panel.escenarioFuturoId, equipo.IdEquipo, datos)
                    : await window.api.equipos.actualizar(equipo.IdEquipo, datos));

            if (res && res.ok) {
                modalEditarEquipo.style.display = 'none';
                equipoEditando = null;
                edEsModoCreacion = false;
                edPisoSugerido = null;

                if (creando) {
                    mostrarToast(
                        panel.escenarioFuturoId
                            ? `Equipo "${datos.hostname}" creado en el inventario; ya está en "Equipos sin ubicar" de la propuesta`
                            : `Equipo "${datos.hostname}" creado; ya está en "Equipos sin ubicar"`,
                        'exito',
                        4200
                    );
                } else {
                    mostrarToast(
                        panel.escenarioFuturoId
                            ? `Equipo "${datos.hostname}" actualizado solo en la copia futura`
                            : `Equipo "${datos.hostname}" actualizado correctamente`,
                        'exito',
                        3200
                    );
                }
                await recargarPanel(panel);
                return;
            }

            if (res && res.tipo === 'ip-fuera-de-rango') {
                edMostrarError(res.mensaje || 'La IP está fuera del rango autorizado para este cliente y perfil.');
                await alertaRangoIP(res, datos.ip);
                edActualizarHintRango();
                return;
            }
            if (res && res.tipo === 'ip-duplicada') {
                edMostrarError(`IP duplicada: ${res.mensaje || ''}`);
                return;
            }
            if (res && res.tipo === 'hostname-duplicado') {
                edMostrarError(`Hostname duplicado: ${res.mensaje || ''}`);
                return;
            }

            edMostrarError(res?.mensaje || 'Error desconocido al guardar.');
        } catch (err) {
            edMostrarError('Error: ' + err.message);
        } finally {
            edGuardando = false;
            editarConfirmar.disabled = false;
            editarConfirmar.textContent = edEsModoCreacion
                ? 'Crear equipo'
                : (panel.escenarioFuturoId ? 'Guardar en copia futura' : 'Guardar cambios');
        }
    });
}

/* =========================================================
   NAVEGACIÓN
   ========================================================= */
document.getElementById('btn-volver').addEventListener('click', () => {
    window.api.volverMenu();
});

/* =========================================================
   CAMBIO DE MODO
   ========================================================= */
selectModo.addEventListener('change', () => {
    const doble = selectModo.value === 'doble';
    panelDerDiv.style.display = doble ? 'flex' : 'none';
    wrapFiltroDer.style.display = doble ? 'flex' : 'none';
    contenedorPrincipal.classList.toggle('solo-simple', !doble);
    if (!doble) panelActivo = panelIzq;
    actualizarControlesFuturos(panelActivo);

    if (doble && !panelDer.idPiso) {
        cargarPisosPanel(panelDer, false);
    } else if (doble && panelDer.idPiso) {
        /* El panel derecho estuvo oculto: sus medidas eran 0 y el riel de zonas
           no se pudo dibujar. Al mostrarlo se vuelve a renderizar. */
        renderGridPanel(panelDer);
    }
});

/* =========================================================
   MODO ZONA LIBRE
   ========================================================= */
btnModoZonaLibre.addEventListener('click', () => {
    modoZonaLibre = !modoZonaLibre;

    if (modoZonaLibre) {
        if (modoEdicion) modoEdicion = false;
        celdasLibresSeleccionadas = [];
    } else {
        celdasLibresSeleccionadas = [];
    }

    actualizarBotonesModo();
    [gridIzq, gridDer].forEach(g => {
        if (g) g.classList.toggle('modo-zona-libre', modoZonaLibre);
    });
    renderGridPanel(panelIzq);
    renderGridPanel(panelDer);
});

/* =========================================================
   MODO EDICIÓN
   ========================================================= */
btnModoEdicion.addEventListener('click', () => {
    modoEdicion = !modoEdicion;

    if (modoEdicion) {
        if (modoZonaLibre) modoZonaLibre = false;
        celdasLibresSeleccionadas = [];
        [gridIzq, gridDer].forEach(g => { if (g) g.classList.remove('modo-zona-libre'); });
    }

    actualizarBotonesModo();
    renderGridPanel(panelIzq);
    renderGridPanel(panelDer);
});

/* =========================================================
   ALTA DE EQUIPO DESDE EL PLANO

   Reutiliza el modal de Editar Equipo en modo alta y el MISMO backend
   que la página Equipos (equipos:crear), de modo que las validaciones
   de rango, IP duplicada y hostname son idénticas en las dos pantallas.
   En una propuesta futura el equipo se registra en el inventario real y
   queda en "Equipos sin ubicar" de la propuesta; el plano actual no cambia.
   ========================================================= */
if (btnNuevoEquipoPlano) {
    btnNuevoEquipoPlano.addEventListener('click', async () => {
        if (window.PermisosUI && !window.PermisosUI.puede('equipos:crear')) {
            mostrarToast('No tienes permiso para crear equipos.', 'warn', 3500);
            return;
        }
        await abrirModalNuevoEquipo(panelActivo);
    });
}

/* =========================================================
   ACTUALIZAR BOTONES DE MODO
   ========================================================= */
function actualizarBotonesModo() {
    if (modoZonaLibre) {
        btnModoZonaLibre.classList.add('activo');
        btnModoZonaLibre.innerHTML = `
            <svg class="icono-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:15px;height:15px;">
                <path d="M4 20h16M4 4h16v16"/>
                <path d="M9 4v16M4 9h16"/>
            </svg>
            Marcar Zona Libre — activo`;
    } else {
        btnModoZonaLibre.classList.remove('activo');
        btnModoZonaLibre.innerHTML = `
            <svg class="icono-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:15px;height:15px;">
                <path d="M4 20h16M4 4h16v16"/>
                <path d="M9 4v16M4 9h16"/>
            </svg>
            Marcar Zona Libre`;
    }

    if (modoEdicion) {
        btnModoEdicion.classList.add('activo');
        btnModoEdicion.innerHTML = `
            <svg class="icono-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:15px;height:15px;">
                <path d="M12 20h9"/>
                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>
            </svg>
            Editar Equipo — activo`;
    } else {
        btnModoEdicion.classList.remove('activo');
        btnModoEdicion.innerHTML = `
            <svg class="icono-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:15px;height:15px;">
                <path d="M12 20h9"/>
                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>
            </svg>
            Editar Equipo`;
    }
}

/* =========================================================
   LIMPIEZA TOTAL DE UN PANEL
   ========================================================= */
function limpiarRenderPanel(panel, conservarCeldas = false) {
    const grid = panel.sufijo === 'izq' ? gridIzq : gridDer;
    if (!grid) return;

    /* Al repintar el canvas las celdas NO se vacían: se sustituyen de golpe al
       final (ver pintarGridPanel). Un canvas vacío a medio dibujar hace que el
       navegador recorte el scroll del .plano-wrapper a 0 y el plano "salta" al
       inicio aunque después se vuelva a dibujar. */
    if (!conservarCeldas) grid.innerHTML = '';

}

/* =========================================================
   CARGA DE DATOS
   ========================================================= */

// plano-renderer.js

async function cargarClientes() {
    try {
        const res = await window.api.clientes.listar();
        if (Array.isArray(res)) {
            clientes = res;
        } else {
            console.warn('No se pudieron cargar los clientes:', res);
            clientes = [];
        }
    } catch (err) {
        console.error('Error al cargar clientes:', err);
        clientes = [];
    }
}

async function cargarPisosPanel(panel, seleccionarPrimero) {
    try {
        const todos = await window.api.pisos.listar();
        
        // VALIDACIÓN CLAVE: Si no es un array, salimos.
        if (!Array.isArray(todos)) {
            console.error('El backend no devolvió una lista de pisos:', todos);
            const select = panel.sufijo === 'izq' ? selectLugarIzq : selectLugarDer;
            select.innerHTML = '<option value="">Error al cargar pisos</option>';
            return;
        }

        pisos = todos;

        const select = panel.sufijo === 'izq' ? selectLugarIzq : selectLugarDer;
        select.innerHTML = '<option value="">-- Piso --</option>';
        todos.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.IdPiso;
            opt.textContent = p.Nombre;
            select.appendChild(opt);
        });

        if (seleccionarPrimero && todos.length > 0) {
            select.value = todos[0].IdPiso;
            panel.idPiso = todos[0].IdPiso;
            await cargarPanel(panel);
        }
    } catch (err) {
        console.error('Error en cargarPisosPanel:', err);
    }
}

/* =========================================================
   FILTRO DE CLIENTES
   ========================================================= */

function renderFiltroClientes(panel) {
    const contenedor = panel.sufijo === 'izq' ? filtroClientesIzq : filtroClientesDer;
    if (!contenedor) return;

    /* Los chips viven en una fila con desplazamiento horizontal propio:
       se repintan en vivo para no volver al primer cliente al marcar uno. */
    if (window.Vivo) {
        window.Vivo.enVivo(contenedor, () => pintarFiltroClientes(panel, contenedor));
        return;
    }
    pintarFiltroClientes(panel, contenedor);
}

function pintarFiltroClientes(panel, contenedor) {
    const setFiltro  = panel.sufijo === 'izq' ? clientesFiltroIzq : clientesFiltroDer;

    contenedor.innerHTML = '';

    if (panel.clientesDelPiso.length === 0) {
        contenedor.innerHTML = '<span class="filtro-vacio">Sin clientes en este piso</span>';
        return;
    }

    panel.clientesDelPiso.forEach(c => {
        const activo = setFiltro.has(Number(c.IdCliente));
        const chip = document.createElement('button');
        chip.className = 'chip-cliente' + (activo ? ' activo' : '');
        chip.dataset.idCliente = c.IdCliente;
        chip.dataset.color = String(c.Codigo || '').toUpperCase();
        chip.innerHTML = `
            <span class="chip-check">${activo ? '✓' : ''}</span>
            <span class="chip-codigo">${c.Codigo}</span>
            <span class="chip-nombre">${c.Nombre}</span>
        `;
        chip.addEventListener('click', () => {
            if (setFiltro.has(Number(c.IdCliente))) {
                setFiltro.delete(Number(c.IdCliente));
            } else {
                setFiltro.add(Number(c.IdCliente));
            }
            renderFiltroClientes(panel);
            renderGridPanel(panel);
        });
        contenedor.appendChild(chip);
    });
}

document.querySelectorAll('.btn-filtro-accion').forEach(btn => {
    btn.addEventListener('click', () => {
        const panelSufijo = btn.dataset.panel;
        const accion      = btn.dataset.accion;
        const panel       = panelSufijo === 'izq' ? panelIzq : panelDer;
        const setFiltro   = panelSufijo === 'izq' ? clientesFiltroIzq : clientesFiltroDer;

        if (accion === 'todos') {
            panel.clientesDelPiso.forEach(c => setFiltro.add(Number(c.IdCliente)));
        } else {
            setFiltro.clear();
        }
        renderFiltroClientes(panel);
        renderGridPanel(panel);
    });
});

/* =========================================================
   EVENTOS DE PANELES
   ========================================================= */
function conectarEventosPanel(panel, selectLugar, inputFilas, inputColumnas, btnAplicar) {
    selectLugar.addEventListener('change', async () => {
        const nuevoIdPiso = parseInt(selectLugar.value, 10) || null;

        limpiarRenderPanel(panel);

        celdasLibresSeleccionadas = [];

        panel.idPiso = nuevoIdPiso;
        panelActivo = panel;
        actualizarControlesFuturos(panel);

        if (panel.idPiso) {
            await cargarPanel(panel);
            renderPanelLateral();
        } else {
            limpiarPanel(panel);
        }
    });

    btnAplicar.addEventListener('click', async () => {
        if (!panel.idPiso) { alert('Selecciona un piso primero.'); return; }
        const nuevasFilas = parseInt(inputFilas.value, 10);
        const nuevasColumnas = parseInt(inputColumnas.value, 10);

        if (nuevasFilas < 1 || nuevasColumnas < 1) {
            alert('Filas y columnas deben ser mayor a 0.');
            return;
        }

        const expulsados = [];
        panel.celdas.forEach((fila, i) => {
            fila.forEach((celda, j) => {
                if (celda && (i + 1 > nuevasFilas || j + 1 > nuevasColumnas)) {
                    expulsados.push({ ...celda, _fila: i + 1, _col: j + 1 });
                }
            });
        });

        let contenidoModal;
        if (expulsados.length > 0) {
            const lista = expulsados.map(e =>
                `<li><b>${e.Hostname}</b> — estaba en fila ${e._fila}, columna ${e._col}</li>`
            ).join('');
            contenidoModal = `
                <p>Se cambiará el grid a <b>${nuevasFilas} × ${nuevasColumnas}</b>.</p>
                <p style="color:#dc2626;"><b>${expulsados.length} equipo(s)</b> quedarán fuera del rango y volverán a la lista:</p>
                <ul class="lista-expulsados">${lista}</ul>
                <p style="margin-top:10px;font-size:0.85rem;color:#64748b;">Los equipos seguirán existiendo, solo perderán su posición.</p>
            `;
        } else {
            contenidoModal = `<p>Se cambiará el grid a <b>${nuevasFilas} × ${nuevasColumnas}</b>. No hay equipos afectados.</p>`;
        }

        mostrarConfirmacion('Cambiar dimensiones', contenidoModal, async () => {
            const res = await window.api.plano.actualizarDim(panel.idPiso, nuevasFilas, nuevasColumnas);
            await recargarPanel(panel);

            if (res && res.expulsados && res.expulsados.length > 0) {
                mostrarToast(`Se regresaron ${res.expulsados.length} equipo(s) a la lista`, 'warn', 4000);
            } else {
                mostrarToast(`Dimensiones cambiadas a ${nuevasFilas} × ${nuevasColumnas}`, 'exito');
            }
        }, 'plano:editar-dim');
    });
}

conectarEventosPanel(panelIzq, selectLugarIzq, inputFilasIzq, inputColumnasIzq,
    document.getElementById('btn-aplicar-dim-izq'));
conectarEventosPanel(panelDer, selectLugarDer, inputFilasDer, inputColumnasDer,
    document.getElementById('btn-aplicar-dim-der'));

/* =========================================================
   CARGA DE UN PANEL
   ========================================================= */
async function cargarPanel(panel) {
    if (!panel.idPiso) return;

    const grid = panel.sufijo === 'izq' ? gridIzq : gridDer;

    /* IMPORTANTE: la limpieza del canvas ocurre dentro de cargarPanelDatos(),
       así que hay que capturar el desplazamiento ANTES de entrar. Si se
       envolviera sólo el render final, el grid ya estaría vacío y el
       navegador habría llevado el .plano-wrapper al inicio: eso era el
       "postback" que devolvía el plano a su posición original. */
    if (window.Vivo && grid) {
        await window.Vivo.enVivo(grid, () => cargarPanelDatos(panel));
        return;
    }

    await cargarPanelDatos(panel);
}

async function cargarPanelDatos(panel) {
    if (!panel.idPiso) return;

    /* conservarCeldas = true: el canvas anterior sigue visible mientras llegan
       los datos y sólo al final se sustituye de golpe. Antes se vaciaba aquí,
       el .plano-wrapper perdía su altura desplazable y el scroll caía a 0. */
    limpiarRenderPanel(panel, true);

    const piso = pisos.find(p => Number(p.IdPiso) === Number(panel.idPiso));
    panel.clientesDelPiso = piso ? piso.clientes : [];

    const setFiltro = panel.sufijo === 'izq' ? clientesFiltroIzq : clientesFiltroDer;
    setFiltro.clear();
    panel.clientesDelPiso.forEach(c => setFiltro.add(Number(c.IdCliente)));
    renderFiltroClientes(panel);

    // ============================================================
    // FIX DE RENDIMIENTO: ejecutar todas las queries en PARALELO
    // en lugar de secuencialmente. Reduce el tiempo total de
    // carga de ~5 round-trips a 1 (el más lento).
    // ============================================================
    /* La lista "Equipos sin ubicar" se calcula contra la propuesta cuando hay
       una copia futura activa: un equipo quitado del plano de la copia sigue en
       esa lista aunque en el plano actual tenga sitio. */
    const escenarioSolicitado = panel.escenarioFuturoId ? Number(panel.escenarioFuturoId) : null;
    const [
        dimensiones,
        ubicaciones,
        equiposSinUbicar,
        zonasLibres,
        escenariosFuturos
    ] = await Promise.all([
        window.api.plano.dimensiones(panel.idPiso),
        window.api.plano.listarPorLugar(panel.idPiso),
        window.api.plano.sinUbicacion(panel.idPiso, escenarioSolicitado),
        window.api.plano.listarZonasLibres(panel.idPiso),
        window.api.plano.listarFuturos(panel.idPiso)
    ]);
    if ([dimensiones, ubicaciones, equiposSinUbicar, zonasLibres, escenariosFuturos].some(respuesta =>
        respuesta?.ok === false
    )) {
        const error = [dimensiones, ubicaciones, equiposSinUbicar, zonasLibres, escenariosFuturos]
            .find(respuesta => respuesta?.ok === false);
        throw new Error(error.mensaje || 'No se pudieron cargar los datos del plano.');
    }

    panel.dimensiones = dimensiones;

    const inputFilas = panel.sufijo === 'izq' ? inputFilasIzq : inputFilasDer;
    const inputColumnas = panel.sufijo === 'izq' ? inputColumnasIzq : inputColumnasDer;
    inputFilas.value = panel.dimensiones.Filas;
    inputColumnas.value = panel.dimensiones.Columnas;

    panel.celdas = Array.from({ length: panel.dimensiones.Filas }, () =>
        Array.from({ length: panel.dimensiones.Columnas }, () => null)
    );

    ubicaciones.forEach(u => {
        const f = u.Fila - 1;
        const c = u.Columna - 1;
        if (panel.celdas[f] && panel.celdas[f][c] !== undefined) {
            panel.celdas[f][c] = {
                IdEquipo:      u.IdEquipo,
                IdCliente:     u.IdCliente,
                IdPiso:        u.IdPiso,
                IdRolEquipo:   u.IdRolEquipo,
                ClienteCodigo: u.ClienteCodigo,
                ClienteNombre: u.ClienteNombre,
                Hostname:      u.Hostname,
                TipoIP:        u.TipoIP,
                IP:            u.IP,
                Mascara:       u.Mascara,
                PuertaEnlace:  u.PuertaEnlace,
                DNS1:          u.DNS1,
                DNS2:          u.DNS2,
                UsuarioAdmin:  u.UsuarioAdmin,
                UsuarioAdminDominio: u.UsuarioAdminDominio,
                PasswordAdmin: u.PasswordAdmin,
                NombreDominio: u.NombreDominio,
                RolCodigo:     u.RolCodigo,
                _fila:         u.Fila,
                _col:          u.Columna
            };
        }
    });

    panel.equiposSinUbicar = equiposSinUbicar;
    panel.zonasLibres = zonasLibres;
    panel.escenariosFuturos = escenariosFuturos;
    if (panel.escenarioFuturoId &&
        !escenariosFuturos.some(escenario => Number(escenario.IdEscenarioFuturo) === Number(panel.escenarioFuturoId))) {
        panel.escenarioFuturoId = null;
    }
    /* La propuesta se eliminó mientras el panel estaba abierto: la lista se
       había pedido contra el escenario, así que se vuelve a pedir para el plano
       actual. */
    if (escenarioSolicitado && !panel.escenarioFuturoId) {
        panel.equiposSinUbicar = await window.api.plano.sinUbicacion(panel.idPiso, null);
    }
    if (panel.escenarioFuturoId) {
        const propuesta = await window.api.plano.ubicacionesFuturas(panel.escenarioFuturoId, panel.idPiso);
        if (!Array.isArray(propuesta)) {
            throw new Error(propuesta?.mensaje || 'No se pudo cargar la copia futura.');
        }
        const celdasPropuesta = Array.from({ length: panel.dimensiones.Filas }, () =>
            Array.from({ length: panel.dimensiones.Columnas }, () => null)
        );
        for (const ubicacion of propuesta) {
            const fila = Number(ubicacion.Fila) - 1;
            const columna = Number(ubicacion.Columna) - 1;
            if (!celdasPropuesta[fila] || celdasPropuesta[fila][columna] === undefined) continue;
            const equipo = {
                ...ubicacion,
                Cliente: ubicacion.ClienteNombre,
                Rol: ubicacion.RolNombre,
                IdPiso: Number(ubicacion.IdPisoPropuesto),
                _fila: Number(ubicacion.Fila),
                _col: Number(ubicacion.Columna),
                _movimientoFuturo:
                    Number(ubicacion.IdPisoOriginal) !== Number(ubicacion.IdPisoPropuesto) ||
                    Number(ubicacion.Fila) !== Number(ubicacion.FilaOriginal) ||
                    Number(ubicacion.Columna) !== Number(ubicacion.ColumnaOriginal)
            };
            if (ubicacion.DatosEquipoJson) {
                const cambios = JSON.parse(ubicacion.DatosEquipoJson);
                const clienteCambio = clientes.find(item => Number(item.IdCliente) === Number(cambios.idCliente));
                const rolCambio = roles.find(item => Number(item.IdRolEquipo) === Number(cambios.idRolEquipo));
                Object.assign(equipo, {
                    IdCliente: cambios.idCliente,
                    IdPiso: cambios.idPiso,
                    IdRolEquipo: cambios.idRolEquipo,
                    IdRangoIP: cambios.idRangoIP,
                    TipoIP: cambios.tipoIP,
                    Hostname: cambios.hostname,
                    NumeroHost: cambios.numeroHost,
                    IP: cambios.ip,
                    Mascara: cambios.mascara,
                    PuertaEnlace: cambios.puertaEnlace,
                    DNS1: cambios.dns1,
                    DNS2: cambios.dns2,
                    UsuarioAdmin: cambios.usuarioAdmin,
                    PasswordAdmin: cambios.passwordAdmin,
                    ClienteCodigo: clienteCambio?.Codigo || equipo.ClienteCodigo,
                    ClienteNombre: clienteCambio?.Nombre || equipo.ClienteNombre,
                    Cliente: clienteCambio?.Nombre || equipo.Cliente,
                    RolCodigo: rolCambio?.Codigo || equipo.RolCodigo,
                    RolNombre: rolCambio?.Nombre || equipo.RolNombre,
                    Rol: rolCambio?.Nombre || equipo.Rol
                });
            }
            celdasPropuesta[fila][columna] = equipo;
            const idCliente = Number(equipo.IdCliente);
            if (!panel.clientesDelPiso.some(cliente => Number(cliente.IdCliente) === idCliente)) {
                const cliente = clientes.find(item => Number(item.IdCliente) === idCliente);
                if (cliente) panel.clientesDelPiso.push(cliente);
            }
            if (idCliente) setFiltro.add(idCliente);
        }
        panel.celdas = celdasPropuesta;
        renderFiltroClientes(panel);
    }

    renderGridPanel(panel);
    if (panel === panelActivo) actualizarControlesFuturos(panel);
    if (panel === panelActivo) renderPanelLateral();
}

async function recargarPanel(panel) {
    await cargarPanel(panel);
    /* Si el modo visualización está abierto se regenera con los datos nuevos:
       nunca debe quedarse mostrando el plano de antes de mover un equipo. */
    if (panel === panelActivo) actualizarVisorPlano();
}

function actualizarControlesFuturos(panel) {
    if (!controlesFuturo) return;
    const visible = Boolean(panel?.idPiso);
    controlesFuturo.hidden = !visible;
    selectEscenarioFuturo.replaceChildren(new Option('Plano actual', ''));
    const escenarios = new Map();
    for (const fuente of [panelIzq, panelDer]) {
        for (const escenario of fuente.escenariosFuturos || []) {
            escenarios.set(Number(escenario.IdEscenarioFuturo), escenario);
        }
    }
    for (const escenario of escenarios.values()) {
        selectEscenarioFuturo.add(new Option(escenario.Nombre, String(escenario.IdEscenarioFuturo)));
    }
    const escenarioVisible = panel?.escenarioFuturoId ||
        (panelIzq.escenarioFuturoId === panelDer.escenarioFuturoId ? panelIzq.escenarioFuturoId : null);
    selectEscenarioFuturo.value = escenarioVisible ? String(escenarioVisible) : '';
    const hayPropuesta = Boolean(panel?.escenarioFuturoId);
    btnEliminarFuturo.hidden = !hayPropuesta;
    const moverDeshabilitado = hayPropuesta;
    if (btnModoZonaLibre) btnModoZonaLibre.disabled = moverDeshabilitado;
    const botonDimensiones = document.getElementById(`btn-aplicar-dim-${panel?.sufijo || 'izq'}`);
    if (botonDimensiones) botonDimensiones.disabled = moverDeshabilitado;
}

selectEscenarioFuturo.addEventListener('change', async () => {
    if (!panelActivo?.idPiso) return;
    const escenarioId = selectEscenarioFuturo.value ? Number(selectEscenarioFuturo.value) : null;
    const paneles = selectModo.value === 'doble' ? [panelIzq, panelDer] : [panelActivo];
    for (const panel of paneles) {
        const participa = escenarioId && panel.escenariosFuturos.some(
            escenario => Number(escenario.IdEscenarioFuturo) === escenarioId
        );
        panel.escenarioFuturoId = participa ? escenarioId : null;
    }
    if (escenarioId && paneles.some(panel => panel.escenarioFuturoId)) {
        modoZonaLibre = false;
        modoEdicion = false;
        celdasLibresSeleccionadas = [];
        btnModoZonaLibre.classList.remove('activo');
        btnModoEdicion.classList.remove('activo');
        [gridIzq, gridDer].forEach(grid => grid?.classList.remove('modo-zona-libre'));
        actualizarBotonesModo();
    }
    try {
        await Promise.all(paneles.filter(panel => panel.idPiso).map(cargarPanel));
    } catch (error) {
        mostrarToast(error.message, 'error', 4500);
    }
});

btnCrearFuturo.addEventListener('click', async () => {
    if (!panelActivo?.idPiso) return;
    const pisosEscenario = selectModo.value === 'doble'
        ? [panelIzq.idPiso, panelDer.idPiso]
        : [panelActivo.idPiso];
    if (pisosEscenario.some(piso => !piso) ||
        (pisosEscenario.length > 1 && Number(pisosEscenario[0]) === Number(pisosEscenario[1]))) {
        mostrarToast('Selecciona dos pisos distintos para crear una propuesta entre pisos.', 'warn', 4000);
        return;
    }
    const respuesta = await window.Swal.fire({
        title: 'Crear copia futura',
        text: pisosEscenario.length > 1
            ? 'La propuesta copiará ambos pisos y permitirá mover equipos entre ellos sin cambiar el plano actual.'
            : 'La propuesta parte de una copia independiente del plano actual.',
        input: 'text',
        inputLabel: 'Nombre de la propuesta',
        inputPlaceholder: 'Ej. Reubicación de switches - diciembre',
        inputAttributes: { maxlength: 100 },
        showCancelButton: true,
        confirmButtonText: 'Crear copia',
        cancelButtonText: 'Cancelar',
        inputValidator: valor => String(valor || '').trim() ? undefined : 'Captura un nombre.'
    });
    if (!respuesta.isConfirmed) return;
    try {
        const resultado = await window.api.plano.crearFuturo(pisosEscenario, respuesta.value.trim());
        if (!resultado?.ok) {
            mostrarToast(resultado?.mensaje || 'No se pudo crear la copia.', 'error', 4500);
            return;
        }
        for (const panel of [panelIzq, panelDer]) {
            panel.escenarioFuturoId = pisosEscenario.some(piso => Number(piso) === Number(panel.idPiso))
                ? resultado.id
                : null;
        }
        modoZonaLibre = false;
        modoEdicion = false;
        [gridIzq, gridDer].forEach(grid => grid?.classList.remove('modo-zona-libre'));
        actualizarBotonesModo();
        mostrarToast(resultado.mensaje, 'exito');
        await Promise.all(pisosEscenario.map(piso =>
            cargarPanel(Number(panelIzq.idPiso) === Number(piso) ? panelIzq : panelDer)
        ));
    } catch (error) {
        mostrarToast(error.message, 'error', 4500);
    }
});

btnEliminarFuturo.addEventListener('click', async () => {
    if (!panelActivo?.escenarioFuturoId) return;
    const idEscenario = panelActivo.escenarioFuturoId;
    const confirmacion = await window.Swal.fire({
        icon: 'warning',
        title: '¿Eliminar propuesta futura?',
        text: 'Se eliminarán la propuesta y sus movimientos; el plano actual no cambiará.',
        showCancelButton: true,
        confirmButtonText: 'Eliminar propuesta',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmacion.isConfirmed) return;
    try {
        const resultado = await window.api.plano.eliminarFuturo(
            idEscenario,
            panelActivo.idPiso
        );
        if (!resultado?.ok) {
            mostrarToast(resultado?.mensaje || 'No se pudo eliminar la propuesta.', 'error', 4500);
            return;
        }
        for (const panel of [panelIzq, panelDer]) {
            if (Number(panel.escenarioFuturoId) === Number(idEscenario)) {
                panel.escenarioFuturoId = null;
            }
        }
        const panelesARecargar = selectModo.value === 'doble'
            ? [panelIzq, panelDer]
            : [panelActivo];
        await Promise.all(panelesARecargar.filter(panel => panel.idPiso).map(cargarPanel));
        mostrarToast(resultado.mensaje, 'exito');
    } catch (error) {
        mostrarToast(error.message, 'error', 4500);
    }
});

function limpiarPanel(panel) {
    panel.celdas = [];
    panel.zonas = [];
    panel.zonasLibres = [];
    panel.equiposSinUbicar = [];
    panel.clientesDelPiso = [];
    panel.escenarioFuturoId = null;
    panel.escenariosFuturos = [];
    if (panel === panelActivo) actualizarControlesFuturos(panel);

    limpiarRenderPanel(panel);

    const contenedor = panel.sufijo === 'izq' ? filtroClientesIzq : filtroClientesDer;
    contenedor.innerHTML = '';

    if (panel === panelActivo) renderPanelLateral();
}

function zonaLibreEnCelda(panel, fila, columna) {
    return panel.zonasLibres?.find(zl => zl.Fila === fila && zl.Columna === columna);
}

/* =========================================================
   SVG ICONO PC (para el canvas en vivo)
   ========================================================= */
const SVG_PC = `
    <svg class="icono-pc" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <rect x="2" y="3" width="20" height="14" rx="2"/>
        <line x1="8" y1="21" x2="16" y2="21"/>
        <line x1="12" y1="17" x2="12" y2="21"/>
    </svg>
`;

/* =========================================================
   RENDER DEL GRID — CANVAS EN VIVO
   ========================================================= */
/* Repintado en vivo del canvas: conserva el desplazamiento de la ventana y del
   .plano-wrapper, además del foco. Mover un equipo, cambiar una zona o
   recargar el piso ya no devuelve la vista al inicio del plano. */
function renderGridPanel(panel) {
    const grid = panel.sufijo === 'izq' ? gridIzq : gridDer;
    if (!grid) return;

    if (window.Vivo) {
        window.Vivo.enVivo(grid, () => pintarGridPanel(panel, grid));
        return;
    }
    pintarGridPanel(panel, grid);
}

function pintarGridPanel(panel, grid) {
    /* conservarCeldas = true: las celdas actuales se mantienen en el DOM mientras
       se construye el repintado y se sustituyen de golpe al final. Vaciar el
       canvas a media construcción hacía que el navegador recortara el scroll
       del .plano-wrapper a 0 (el "postback" del plano). */
    limpiarRenderPanel(panel, true);

    if (!panel.dimensiones.Filas) {
        grid.replaceChildren();
        return;
    }

    grid.style.gridTemplateColumns = `repeat(${panel.dimensiones.Columnas}, 1fr)`;

    const fragmento = document.createDocumentFragment();

    const setFiltro = panel.sufijo === 'izq' ? clientesFiltroIzq : clientesFiltroDer;

    /* El grupo de una zona libre se calcula una sola vez por Nombre+Color:
       recorrer todas las zonas por cada celda del grid era O(n²). */
    const cacheGruposZona = new Map();
    const grupoDeZona = (zl) => {
        const clave = `${zl.Nombre}|${zl.Color}`;
        if (!cacheGruposZona.has(clave)) cacheGruposZona.set(clave, grupoZonaLibre(panel, zl));
        return cacheGruposZona.get(clave);
    };

    for (let f = 0; f < panel.dimensiones.Filas; f++) {
        for (let c = 0; c < panel.dimensiones.Columnas; c++) {
            const fila = f + 1;
            const columna = c + 1;
            const celda = document.createElement('div');
            const contenido = panel.celdas[f]?.[c];
            const zl = zonaLibreEnCelda(panel, fila, columna);

            celda.className = 'celda ' + (contenido ? 'ocupada' : 'vacia');
            celda.dataset.fila = fila;
            celda.dataset.columna = columna;
            celda.dataset.panel = panel.sufijo;

            if (contenido && contenido.RolCodigo) {
                celda.dataset.rol = contenido.RolCodigo;
            }
            if (contenido?._movimientoFuturo) {
                celda.classList.add('movimiento-futuro');
                celda.title = 'Movimiento propuesto; no modifica el plano actual.';
            }

            if (zl && !contenido) {
                /* La zona se reconoce por su color de relleno; el nombre y el
                   tamaño se muestran en un tooltip al pasar el ratón, sin
                   etiquetas encima del canvas. */
                celda.classList.add('celda-libre');
                celda.style.backgroundColor = normalizarColor(zl.Color, COLOR_ZONA_LIBRE_DEFECTO);
                const grupo = grupoDeZona(zl);
                celda.addEventListener('mouseenter', (ev) => mostrarTooltipZonaLibre(ev, grupo));
                celda.addEventListener('mousemove', (ev) => {
                    if (tooltipDiv && tooltipDiv.style.display === 'block') posicionarTooltip(ev);
                });
                celda.addEventListener('mouseleave', ocultarTooltip);
            }

            if (contenido) {
                const idCli = Number(contenido.IdCliente);
                celda.dataset.cliente = idCli;
                if (!setFiltro.has(idCli)) {
                    celda.classList.add('celda-filtrada');
                }
            }

            if (modoZonaLibre && panel === panelActivo) {
                const estaSeleccionada = celdasLibresSeleccionadas.some(
                    cc => cc.fila === fila && cc.columna === columna
                );
                if (estaSeleccionada) celda.classList.add('seleccionada');
            }

            if (modoEdicion && panel === panelActivo && contenido) {
                celda.classList.add('celda-editable');
            }

            if (contenido) {
                /* La ✕ también existe en las copias futuras: ahí solo quita el
                   equipo de la propuesta, nunca del plano actual. */
                celda.innerHTML = `<button class="cerrar" data-id="${contenido.IdEquipo}" title="${panel.escenarioFuturoId ? 'Quitar del plano de la propuesta (vuelve a Equipos sin ubicar)' : 'Quitar del plano'}">✕</button>
                    ${SVG_PC}
                    ${contenido._movimientoFuturo ? '<span class="marca-futuro">FUTURO</span>' : ''}`;

                celda.addEventListener('mouseenter', (ev) => {
                    if (modoZonaLibre || modoEdicion) return;
                    mostrarTooltip(ev, datosTooltipCelda(contenido, fila, columna, panel));
                });
                celda.addEventListener('mousemove', (ev) => {
                    if (modoZonaLibre || modoEdicion) return;
                    if (tooltipDiv && tooltipDiv.style.display === 'block') {
                        mostrarTooltip(ev, datosTooltipCelda(contenido, fila, columna, panel));
                    }
                });
                celda.addEventListener('mouseleave', ocultarTooltip);

                if (!modoZonaLibre && !modoEdicion) {
                    celda.draggable = true;
                    celda.addEventListener('dragstart', (ev) => {
                        if (window.PermisosUI && !window.PermisosUI.puede('plano:mover|plano:intercambiar')) {
                            ev.preventDefault();
                            return;
                        }
                        ocultarTooltip();
                        dragOrigen = {
                            tipo: 'celda',
                            idEquipo: contenido.IdEquipo,
                            fila, columna,
                            panelSufijo: panel.sufijo,
                            clienteId: contenido.IdCliente,
                            hostname: contenido.Hostname
                        };
                        ev.dataTransfer.effectAllowed = 'move';
                    });
                }

                if (modoEdicion && panel === panelActivo) {
                    celda.style.cursor = 'pointer';
                    celda.addEventListener('click', (ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        abrirModalEditarEquipo(contenido, panel);
                    });
                }

                const btnCerrar = celda.querySelector('.cerrar');
                if (btnCerrar) {
                    btnCerrar.dataset.permiso = 'plano:quitar';
                    btnCerrar.addEventListener('click', (ev) => {
                        ev.stopPropagation();
                        if (modoZonaLibre || modoEdicion) return;
                        if (panel.escenarioFuturoId) confirmarQuitarEnPropuesta(contenido, panel);
                        else confirmarQuitar(contenido, panel);
                    });
                }
            }

            if (!modoZonaLibre && !modoEdicion) {
                celda.addEventListener('dragover', (ev) => {
                    if (dragOrigen) {
                        ev.preventDefault();
                        /* Una zona libre reserva la celda: se muestra como destino
                           inválido en lugar de ofrecer el drop. */
                        if (zonaLibreEnCelda(panel, fila, columna)) {
                            ev.dataTransfer.dropEffect = 'none';
                            celda.classList.remove('destino');
                            return;
                        }
                        celda.classList.add('destino');
                    }
                });
                celda.addEventListener('dragleave', () => celda.classList.remove('destino'));
                celda.addEventListener('drop', async (ev) => {
                    ev.preventDefault();
                    celda.classList.remove('destino');
                    await manejarDrop(panel, fila, columna);
                });
            }

            if (modoZonaLibre && panel === panelActivo) {
                celda.style.cursor = contenido ? 'not-allowed' : 'pointer';
                celda.addEventListener('click', (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    if (contenido) return;

                    const idx = celdasLibresSeleccionadas.findIndex(
                        cc => cc.fila === fila && cc.columna === columna
                    );

                    if (idx >= 0) {
                        celdasLibresSeleccionadas.splice(idx, 1);
                        celda.classList.remove('seleccionada');
                    } else {
                        celdasLibresSeleccionadas.push({ fila, columna });
                        celda.classList.add('seleccionada');
                    }

                    if (modalZonaLibre.style.display === 'flex') {
                        modalZonaLibreCeldas.textContent =
                            `Celdas seleccionadas: ${celdasLibresSeleccionadas.length}`;
                    }
                });
            }

            fragmento.appendChild(celda);
        }
    }

    /* Sustitución atómica: un solo reflow, el canvas nunca queda vacío. */
    grid.replaceChildren(fragmento);

    /* Etiqueta con el nombre de cada zona libre, encima de su bloque. */
    dibujarEtiquetasZonasLibres(panel, grid);
}

/* =========================================================
   PANEL LATERAL — listas
   ========================================================= */
buscadorLateral.addEventListener('input', () => {
    filtroBusquedaLateral = buscadorLateral.value.trim().toLowerCase();
    renderPanelLateral();
});

lateralFiltrosRol.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.filtro-rol-chip');
    if (!btn) return;
    filtroRolActivo = btn.dataset.rol;
    renderPanelLateral();
});

lateralTabs.addEventListener('click', (ev) => {
    const tab = ev.target.closest('.lateral-tab');
    if (!tab) return;
    tabActivo = tab.dataset.tab;
    renderPanelLateral();
});

function renderPanelLateral() {
    /* Refresco en vivo del panel lateral: cada lista conserva su propio
       desplazamiento (incluido el horizontal de las pestañas por cliente). */
    const enVivo = (nodo, tarea) => (window.Vivo && nodo)
        ? window.Vivo.enVivo(nodo, tarea)
        : tarea();

    enVivo(lateralTabs, renderTabs);
    enVivo(listaSinUbicar, renderListaSinUbicarFiltrada);
    enVivo(listaZonasLibres, renderListaZonasLibres);

    renderFiltrosRol();
    actualizarBadge();
    window.PermisosUI?.aplicar(listaSinUbicar);
    window.PermisosUI?.aplicar(listaZonasLibres);
}

function renderTabs() {
    lateralTabs.innerHTML = '';
    const equipos = panelActivo.equiposSinUbicar || [];

    const porCliente = {};
    equipos.forEach(e => {
        if (!porCliente[e.IdCliente]) {
            porCliente[e.IdCliente] = {
                id: e.IdCliente, codigo: e.ClienteCodigo,
                nombre: e.ClienteNombre, total: 0
            };
        }
        porCliente[e.IdCliente].total++;
    });

    const tabTodos = document.createElement('button');
    tabTodos.className = 'lateral-tab' + (tabActivo === '__todos__' ? ' activo' : '');
    tabTodos.dataset.tab = '__todos__';
    tabTodos.innerHTML = `Todos <span class="tab-badge">${equipos.length}</span>`;
    lateralTabs.appendChild(tabTodos);

    Object.values(porCliente).forEach(g => {
        const tab = document.createElement('button');
        tab.className = 'lateral-tab' + (tabActivo === String(g.id) ? ' activo' : '');
        tab.dataset.tab = String(g.id);
        tab.innerHTML = `${g.codigo} <span class="tab-badge">${g.total}</span>`;
        lateralTabs.appendChild(tab);
    });
}

/* Los chips de rol se generan desde los roles que realmente tienen equipos sin
   ubicar: un rol nuevo en Catálogos aparece aquí sin tocar el HTML. "Todos" es
   el único chip fijo (está en plano.html) y actúa de reinicio del filtro. */
function renderFiltrosRol() {
    const roles = [...new Set((panelActivo?.equiposSinUbicar || [])
        .map(equipo => String(equipo.RolCodigo || '').trim().toUpperCase())
        .filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'es'));

    /* Si el rol filtrado desapareció (se ubicó su último equipo o se cambió de
       piso), el filtro vuelve a "Todos" para no dejar la lista vacía sin salida. */
    if (filtroRolActivo !== '__todos__' && !roles.includes(filtroRolActivo)) {
        filtroRolActivo = '__todos__';
    }

    const firma = roles.join('|');
    if (firma !== firmaChipsRol) {
        firmaChipsRol = firma;
        const chipTodos = lateralFiltrosRol.querySelector('.filtro-rol-chip.todos');
        const fragmento = document.createDocumentFragment();
        roles.forEach(rol => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'filtro-rol-chip';
            chip.dataset.rol = rol;
            chip.textContent = rol;
            fragmento.append(chip);
        });
        if (chipTodos) lateralFiltrosRol.replaceChildren(chipTodos, fragmento);
        else lateralFiltrosRol.replaceChildren(fragmento);
    }

    lateralFiltrosRol.querySelectorAll('.filtro-rol-chip').forEach(chip => {
        chip.classList.toggle('activo', chip.dataset.rol === filtroRolActivo);
    });
    /* El color del catálogo sólo lo lleva el chip activo, así que hay que
       repintarlos cada vez que cambia la clase .activo. */
    window.PermisosUI?.aplicarColores?.(lateralFiltrosRol);
}

function renderListaSinUbicarFiltrada() {
    listaSinUbicar.innerHTML = '';
    let equipos = panelActivo.equiposSinUbicar || [];

    if (tabActivo !== '__todos__') {
        const idCli = parseInt(tabActivo, 10);
        equipos = equipos.filter(e => Number(e.IdCliente) === idCli);
    }
    if (filtroRolActivo !== '__todos__') {
        equipos = equipos.filter(e => e.RolCodigo === filtroRolActivo);
    }
    if (filtroBusquedaLateral) {
        equipos = equipos.filter(e => e.Hostname.toLowerCase().includes(filtroBusquedaLateral));
    }

    /* En una copia futura se ocultan los equipos que ya están colocados en la
       propuesta: cada equipo ocupa una sola celda del escenario. */
    if (panelActivo?.escenarioFuturoId) {
        const enPropuesta = new Set();
        for (const fila of panelActivo.celdas || []) {
            for (const celda of fila || []) {
                if (celda) enPropuesta.add(Number(celda.IdEquipo));
            }
        }
        equipos = equipos.filter(e => !enPropuesta.has(Number(e.IdEquipo)));
    }

    if (equipos.length === 0) {
        listaSinUbicar.innerHTML = '<li class="lista-sin-ubicar-vacia">Sin equipos que coincidan con el filtro.</li>';
        return;
    }

    equipos.forEach(e => {
        const li = document.createElement('li');
        li.draggable = true;

        /* Se muestra el NOMBRE del cliente (el código va en el title) y el punto
           toma su color del catálogo, igual que los chips "Clientes del piso". */
        const clienteCodigo = String(e.ClienteCodigo || '').toUpperCase();
        const clienteNom = e.ClienteNombre || e.ClienteCodigo || '?';
        const pisoNom = pisos.find(p => Number(p.IdPiso) === Number(e.IdPiso))?.Nombre
                       || `Piso ${e.IdPiso || '?'}`;

        /* Sin código de color por rol: el color de rol solo se usa en los chips
           del filtro y en la leyenda, no en este listado. */
        li.innerHTML = `
            <div class="equipo-info">
                <div class="hostname-texto">${e.Hostname}</div>
                <div class="equipo-ubicacion" title="${clienteNom} (${clienteCodigo || 's/c'}) · ${pisoNom}">
                    <span class="punto-cliente" data-color="${clienteCodigo}" data-color-kind="client" aria-hidden="true"></span>${clienteNom} · ${pisoNom}
                </div>
            </div>
        `;
        const btnEditar = document.createElement('button');
        btnEditar.type = 'button';
        btnEditar.className = 'secundario btn-editar-equipo';
        btnEditar.dataset.permiso = 'equipos:editar';
        btnEditar.textContent = 'Editar';
        btnEditar.setAttribute('aria-label', `Editar equipo ${e.Hostname}`);
        btnEditar.draggable = false;
        btnEditar.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            abrirModalEditarEquipo(e, panelActivo);
        });
        /* Eliminar desde el listado: como el equipo no está en ninguna celda,
           sólo cabe borrarlo definitivamente (la función lo pregunta igual). */
        const btnEliminar = document.createElement('button');
        btnEliminar.type = 'button';
        btnEliminar.className = 'peligro btn-eliminar-equipo-plano';
        btnEliminar.dataset.permiso = 'equipos:eliminar';
        btnEliminar.textContent = 'Eliminar';
        btnEliminar.setAttribute('aria-label', `Eliminar equipo ${e.Hostname}`);
        btnEliminar.draggable = false;
        btnEliminar.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            eliminarEquipoDesdePlano(e, panelActivo);
        });
        if (panelActivo?.escenarioFuturoId) {
            /* Con una copia futura activa el listado solo contiene equipos que
               aún no están en la propuesta: se añaden arrastrándolos. Editarlos
               o eliminarlos antes de colocarlos escribiría en el equipo real, y
               eso está prohibido desde una propuesta. */
            li.title = 'Arrastra el equipo a una celda libre de la propuesta para colocarlo.';
        } else {
            li.appendChild(btnEditar);
            li.appendChild(btnEliminar);
        }
        li.addEventListener('dragstart', (ev) => {
            if (window.PermisosUI && !window.PermisosUI.puede('plano:asignar')) {
                ev.preventDefault();
                return;
            }
            if (ev.target.closest('button')) {
                ev.preventDefault();
                return;
            }
            dragOrigen = {
                tipo: 'lista',
                idEquipo: e.IdEquipo,
                panelSufijo: panelActivo.sufijo,
                hostname: e.Hostname
            };
            ev.dataTransfer.effectAllowed = 'move';
            if (lateralBackdrop) lateralBackdrop.style.pointerEvents = 'none';
        });
        li.addEventListener('dragend', () => {
            if (lateralBackdrop) {
                setTimeout(() => { lateralBackdrop.style.pointerEvents = 'auto'; }, 100);
            }
        });
        listaSinUbicar.appendChild(li);
    });

    /* El punto de cada cliente toma su color del catálogo (también al repintar
       en vivo, sin recargar la página). */
    window.PermisosUI?.aplicarColores?.(listaSinUbicar);
}

function actualizarBadge() {
    const total = (panelActivo.equiposSinUbicar || []).length;
    badgeToggle.textContent = total;
}

function renderListaZonasLibres() {
    listaZonasLibres.innerHTML = '';
    const zonasLibres = panelActivo.zonasLibres || [];

    if (zonasLibres.length === 0) {
        listaZonasLibres.innerHTML = '<li style="cursor:default;color:#95a5a6;background:transparent;font-size:0.8rem;">Sin zonas libres definidas</li>';
        return;
    }

    {
        /* Cada grupo es un Nombre+Color; el mismo grupo puede ocupar varias celdas. */
        const grupos = {};
        zonasLibres.forEach(zl => {
            const key = `${zl.Nombre}||${zl.Color}`;
            if (!grupos[key]) grupos[key] = { nombre: zl.Nombre, color: zl.Color, celdas: [], tamanioFuente: null };
            const g = grupos[key];
            /* El tamaño es de la zona: basta el primer valor válido del grupo. */
            if (g.tamanioFuente == null) {
                const valor = Number(zl.TamanioFuente);
                if (Number.isFinite(valor) && valor > 0) g.tamanioFuente = valor;
            }
            g.celdas.push(zl);
        });

        Object.values(grupos).forEach(g => {
            const li = document.createElement('li');
            const colorDiv = document.createElement('div');
            colorDiv.className = 'muestra-color';
            colorDiv.style.background = g.color;
            const nombreSpan = document.createElement('span');
            nombreSpan.className = 'nombre-zona-libre';
            nombreSpan.textContent = g.nombre;
            const cantSpan = document.createElement('span');
            cantSpan.className = 'cant-celdas';
            cantSpan.textContent = `${g.celdas.length} c.`;

            /* Tamaño de letra de la etiqueta: valor fijo o Automático. */
            const fuenteSpan = document.createElement('span');
            fuenteSpan.className = 'cant-celdas';
            fuenteSpan.textContent = g.tamanioFuente ? `${textoFuenteZonaLibre(g.tamanioFuente)} px` : 'Auto';
            fuenteSpan.title = g.tamanioFuente
                ? 'Tamaño de letra fijo de la etiqueta (se reduce si no cabe)'
                : 'La etiqueta ajusta su tamaño al espacio marcado';

            const btnEliminar = document.createElement('button');
            btnEliminar.type = 'button';
            btnEliminar.textContent = 'Eliminar';
            btnEliminar.className = 'peligro';
            btnEliminar.dataset.permiso = 'plano:zonas:eliminar';
            btnEliminar.addEventListener('click', () => {
                mostrarConfirmacion(
                    'Eliminar zona libre',
                    `¿Eliminar la zona libre "${g.nombre}"?`,
                    async () => {
                        await window.api.plano.eliminarZonaLibre(panelActivo.idPiso, g.nombre, g.color);
                        mostrarToast(`Zona libre "${g.nombre}" eliminada`, 'exito');
                        await recargarPanel(panelActivo);
                    },
                    'plano:zonas:eliminar'
                );
            });

            const btnEditar = document.createElement('button');
            btnEditar.type = 'button';
            btnEditar.textContent = 'Editar';
            btnEditar.className = 'secundario';
            btnEditar.dataset.permiso = 'plano:zonas:gestionar';
            btnEditar.addEventListener('click', () => abrirModalZonaLibre(g));

            li.appendChild(colorDiv);
            li.appendChild(nombreSpan);
            li.appendChild(cantSpan);
            li.appendChild(fuenteSpan);
            li.appendChild(btnEditar);
            li.appendChild(btnEliminar);
            listaZonasLibres.appendChild(li);
        });
    }
}

/* =========================================================
   DROP
   ========================================================= */
async function manejarDrop(panelDestino, filaDestino, columnaDestino) {
    if (!dragOrigen) return;

    /* Las zonas libres están reservadas: ningún equipo puede ocuparlas, ni
       arrastrado desde otra celda ni traído desde el panel lateral. */
    const zonaDestino = zonaLibreEnCelda(panelDestino, filaDestino, columnaDestino);
    if (zonaDestino) {
        dragOrigen = null;
        mostrarToast(
            `La celda (${filaDestino}, ${columnaDestino}) pertenece a la zona libre "${zonaDestino.Nombre}": está reservada y no admite equipos.`,
            'warn',
            5000
        );
        return;
    }

    const panelOrigen = dragOrigen.panelSufijo === 'izq' ? panelIzq : panelDer;
    const mismoPanel = panelOrigen === panelDestino;
    const contenidoDestino = panelDestino.celdas[filaDestino - 1][columnaDestino - 1];
    if (panelOrigen.escenarioFuturoId || panelDestino.escenarioFuturoId) {
        const origen = { ...dragOrigen };
        dragOrigen = null;
        const mismaPropuesta = panelOrigen.escenarioFuturoId &&
            Number(panelOrigen.escenarioFuturoId) === Number(panelDestino.escenarioFuturoId);
        const vistaPermitida = mismoPanel || selectModo.value === 'doble';
        const pisosDistintos = Number(panelOrigen.idPiso) !== Number(panelDestino.idPiso);

        /* Alta desde el panel lateral dentro de una propuesta: el equipo entra
           SOLO en la copia futura (EscenarioPlanoFuturo*, nunca en
           PlanoUbicaciones ni en Equipos). */
        if (origen.tipo === 'lista') {
            if (!panelDestino.escenarioFuturoId) {
                mostrarToast('La celda pertenece al plano actual; quita la propuesta para editar el plano real.', 'warn', 4500);
                return;
            }
            const equipo = (panelOrigen.equiposSinUbicar || [])
                .find(e => Number(e.IdEquipo) === Number(origen.idEquipo));
            if (!equipo) {
                mostrarToast('El equipo ya no está disponible en el panel lateral.', 'warn', 4000);
                return;
            }
            if (window.PermisosUI && !window.PermisosUI.puede('plano:asignar')) {
                mostrarToast('No tienes permiso para añadir equipos a la propuesta.', 'error');
                return;
            }
            if (contenidoDestino) {
                mostrarToast(
                    `La celda (${filaDestino}, ${columnaDestino}) ya está ocupada en la propuesta; elige una libre.`,
                    'warn', 4500
                );
                return;
            }
            mostrarConfirmacion(
                'Añadir a la propuesta',
                `¿Colocar <b>${equipo.Hostname}</b> en la celda (${filaDestino}, ${columnaDestino}) de la copia futura?<br><br>
                 <span style="color:#64748b;font-size:0.85rem;">Solo se guarda en la propuesta: el plano actual y los datos del equipo no cambian.</span>`,
                async () => {
                    try {
                        const res = await window.api.plano.agregarEquipoFuturo(
                            panelDestino.escenarioFuturoId,
                            equipo.IdEquipo,
                            panelDestino.idPiso,
                            filaDestino,
                            columnaDestino
                        );
                        if (!res || res.ok === false) {
                            mostrarToast(res?.mensaje || 'No se pudo añadir el equipo a la propuesta.', 'error', 4500);
                            return;
                        }
                        await Promise.all((selectModo.value === 'doble' ? [panelIzq, panelDer] : [panelDestino])
                            .filter(panel => panel.idPiso)
                            .map(recargarPanel));
                        mostrarToast(res.mensaje, 'exito', 4000);
                    } catch (error) {
                        mostrarToast(error.message, 'error', 4500);
                    }
                },
                'plano:asignar'
            );
            return;
        }

        if (origen.tipo !== 'celda' || !mismaPropuesta || !vistaPermitida ||
            (!mismoPanel && !pisosDistintos)) {
            mostrarToast('Para mover entre pisos, ambos paneles deben pertenecer a la misma propuesta futura.', 'warn', 4000);
            return;
        }
        const permiso = contenidoDestino ? 'plano:mover|plano:intercambiar' : 'plano:mover';
        if (window.PermisosUI && !window.PermisosUI.puede(permiso)) {
            mostrarToast('No tienes permiso para modificar la propuesta.', 'error');
            return;
        }
        if (origen.fila === filaDestino && origen.columna === columnaDestino) return;
        try {
            const resultado = await window.api.plano.moverFuturo(
                panelDestino.escenarioFuturoId,
                origen.idEquipo,
                panelDestino.idPiso,
                filaDestino,
                columnaDestino
            );
            if (!resultado?.ok) {
                mostrarToast(resultado?.mensaje || 'No se pudo guardar el movimiento futuro.', 'error', 4500);
                return;
            }
            await Promise.all((selectModo.value === 'doble' ? [panelIzq, panelDer] : [panelDestino])
                .filter(panel => panel.idPiso)
                .map(recargarPanel));
            mostrarToast(resultado.mensaje, 'exito');
        } catch (error) {
            mostrarToast(error.message, 'error', 4500);
        }
        return;
    }
    const permisoDrop = dragOrigen.tipo === 'lista'
        ? `plano:asignar${contenidoDestino ? '&plano:quitar' : ''}`
        : (contenidoDestino ? 'plano:intercambiar' : 'plano:mover');
    if (window.PermisosUI && !window.PermisosUI.puede(permisoDrop)) {
        dragOrigen = null;
        mostrarToast('No tienes permiso para realizar esta acción en el plano.', 'error');
        return;
    }

    if (dragOrigen.tipo === 'lista') {
        const idEq = dragOrigen.idEquipo;
        const equipo = panelActivo.equiposSinUbicar.find(e => Number(e.IdEquipo) === Number(idEq));
        dragOrigen = null;
        if (!equipo) return;

        if (mismoPanel) {
            if (contenidoDestino) {
                mostrarConfirmacion(
                    'Celda ocupada',
                    `La celda (${filaDestino}, ${columnaDestino}) ya tiene <b>${contenidoDestino.Hostname}</b>.<br><br>` +
                    `Si continúas, se quitará ese equipo y se colocará <b>${equipo.Hostname}</b>. ¿Continuar?`,
                    async () => {
                        await window.api.plano.quitar(contenidoDestino.IdEquipo, panelDestino.idPiso, contenidoDestino.Hostname);
                        await window.api.plano.asignar(panelDestino.idPiso, equipo.IdEquipo, filaDestino, columnaDestino);
                        mostrarToast(`"${equipo.Hostname}" asignado en (${filaDestino}, ${columnaDestino})`, 'exito');
                        await recargarPanel(panelDestino);
                    },
                    contenidoDestino
                        ? 'plano:quitar&plano:asignar'
                        : 'plano:asignar'
                );
            } else {
                mostrarConfirmacion(
                    'Asignar equipo',
                    `¿Colocar <b>${equipo.Hostname}</b> en la celda (${filaDestino}, ${columnaDestino})?`,
                    async () => {
                        await window.api.plano.asignar(panelDestino.idPiso, equipo.IdEquipo, filaDestino, columnaDestino);
                        mostrarToast(`"${equipo.Hostname}" asignado en (${filaDestino}, ${columnaDestino})`, 'exito');
                        await recargarPanel(panelDestino);
                    },
                    'plano:asignar'
                );
            }
        } else {
            if (!panelDestino.idPiso) { alert('Selecciona un piso en el panel destino primero.'); return; }

            abrirModalMoverEntrePisos({
                idEquipo: equipo.IdEquipo,
                panelOrigen: panelActivo,
                panelDestino,
                fila: filaDestino,
                columna: columnaDestino,
                equipoInfo: equipo,
                conSwap: false,
                equipoDestino: contenidoDestino || null,
                desdeLista: true
            });
        }
        return;
    }

    if (dragOrigen.tipo === 'celda') {
        const origen = { ...dragOrigen };
        dragOrigen = null;

        if (mismoPanel && origen.fila === filaDestino && origen.columna === columnaDestino) return;

        const equipoOrigen = panelOrigen.celdas[origen.fila - 1]?.[origen.columna - 1];
        if (!equipoOrigen) return;

        if (mismoPanel) {
            if (!contenidoDestino) {
                mostrarConfirmacion(
                    'Mover equipo',
                    `¿Mover <b>${equipoOrigen.Hostname}</b> de (${origen.fila}, ${origen.columna}) a (${filaDestino}, ${columnaDestino})?`,
                    async () => {
                        await window.api.plano.mover(
                            equipoOrigen.IdEquipo, filaDestino, columnaDestino,
                            origen.fila, origen.columna, panelDestino.idPiso
                        );
                        mostrarToast(`"${equipoOrigen.Hostname}" movido`, 'exito');
                        await recargarPanel(panelDestino);
                    },
                    'plano:mover'
                );
            } else {
                mostrarConfirmacion(
                    'Intercambiar posiciones',
                    `Se intercambiarán las posiciones de <b>${equipoOrigen.Hostname}</b> y <b>${contenidoDestino.Hostname}</b>.<br><br>` +
                    `Los datos de cada equipo permanecerán intactos. ¿Continuar?`,
                    async () => {
                        await window.api.plano.intercambiar(
                            equipoOrigen.IdEquipo, contenidoDestino.IdEquipo, panelDestino.idPiso,
                            equipoOrigen.Hostname, contenidoDestino.Hostname,
                            origen.fila, origen.columna, filaDestino, columnaDestino
                        );
                        mostrarToast(`"${equipoOrigen.Hostname}" ↔ "${contenidoDestino.Hostname}"`, 'exito');
                        await recargarPanel(panelDestino);
                    },
                    'plano:intercambiar'
                );
            }
            return;
        }

        if (!panelDestino.idPiso) { alert('Selecciona un piso en el panel destino primero.'); return; }

        if (contenidoDestino) {
            abrirModalMoverEntrePisos({
                idEquipo: equipoOrigen.IdEquipo,
                panelOrigen, panelDestino,
                fila: filaDestino, columna: columnaDestino,
                equipoInfo: equipoOrigen,
                conSwap: true,
                equipoDestino: contenidoDestino,
                filaOrigen: origen.fila,
                columnaOrigen: origen.columna
            });
        } else {
            abrirModalMoverEntrePisos({
                idEquipo: equipoOrigen.IdEquipo,
                panelOrigen, panelDestino,
                fila: filaDestino, columna: columnaDestino,
                equipoInfo: equipoOrigen,
                conSwap: false,
                equipoDestino: null,
                filaOrigen: origen.fila,
                columnaOrigen: origen.columna
            });
        }
    }
}
/* =========================================================
   MODAL MOVER ENTRE PISOS
   ========================================================= */
async function abrirModalMoverEntrePisos(datos) {
    moverPendiente = datos;

    const { equipoInfo, panelOrigen, panelDestino, fila, columna, conSwap, equipoDestino } = datos;

    const pisoOrigen = pisos.find(p => Number(p.IdPiso) === Number(panelOrigen.idPiso));
    const pisoDestino = pisos.find(p => Number(p.IdPiso) === Number(panelDestino.idPiso));

    let infoHTML = `
        <div><b>Equipo:</b> ${equipoInfo.Hostname}</div>
        <div><b>Cliente:</b> ${equipoInfo.ClienteCodigo || '—'}</div>
        <div><b>Desde:</b> ${pisoOrigen?.Nombre ?? 'Piso ' + panelOrigen.idPiso}${datos.filaOrigen ? ' (fila ' + datos.filaOrigen + ', col ' + datos.columnaOrigen + ')' : ''}</div>
        <div><b>Hacia:</b> ${pisoDestino?.Nombre ?? 'Piso ' + panelDestino.idPiso}, celda (${fila}, ${columna})</div>
    `;

    if (conSwap) {
        infoHTML += `
            <div style="margin-top:10px;padding-top:10px;border-top:1px solid #cbd5e1;">
                <b style="color:#dc2626;">⚠ La celda destino ya tiene:</b> ${equipoDestino.Hostname}<br>
                Se intercambiarán posiciones. Los datos de cada equipo se mantienen.
            </div>
        `;
    }

    moverInfo.innerHTML = infoHTML;
    moverTitulo.textContent = conSwap ? 'Intercambiar equipos entre pisos' : 'Mover equipo entre pisos';

    chkMantener.checked = true;
    formEditarMover.style.display = 'none';
    moverMensaje.style.display = 'none';

    const puedeEditarEquipo = window.PermisosUI?.puede('equipos:editar') ?? true;
    document.querySelector('.check-mantener').style.display =
        conSwap || !puedeEditarEquipo ? 'none' : 'block';
    actualizarPermisoMover();

    llenarSelectClientesMover();
    llenarSelectRolesMover();
    await cargarDatosEquipoEnModal(equipoInfo.IdEquipo);

    if (pisoDestino) {
        mvLugar.innerHTML = `<option value="${pisoDestino.IdPiso}">${pisoDestino.Nombre}</option>`;
        mvLugar.value = pisoDestino.IdPiso;
    } else {
        mvLugar.innerHTML = `<option value="${panelDestino.idPiso}">Piso ${panelDestino.idPiso}</option>`;
        mvLugar.value = panelDestino.idPiso;
    }

    limpiarHintRango(mvIPHint);
    modalMover.style.display = 'flex';
}

chkMantener.addEventListener('change', () => {
    formEditarMover.style.display = chkMantener.checked ? 'none' : 'block';
    actualizarPermisoMover();
    /* Al abrir la edición se muestra el aviso de rango con los datos cargados. */
    if (!chkMantener.checked) mvActualizarHintRango();
});

function actualizarPermisoMover() {
    if (!moverPendiente) return;
    const { conSwap, desdeLista, equipoDestino } = moverPendiente;
    let permiso = conSwap
        ? 'plano:intercambiar'
        : desdeLista
            ? 'plano:asignar'
            : 'plano:mover';
    if (!conSwap && desdeLista && equipoDestino) permiso += '&plano:quitar';
    if (!conSwap && !chkMantener.checked) permiso += '&equipos:editar';
    moverConfirmar.dataset.permiso = permiso;
    window.PermisosUI?.aplicar(moverConfirmar);
}

moverCancelar.addEventListener('click', () => {
    modalMover.style.display = 'none';
    moverPendiente = null;
});

moverConfirmar.addEventListener('click', async () => {
    if (!moverPendiente) return;

    const datos = moverPendiente;
    const { idEquipo, panelOrigen, panelDestino, fila, columna, conSwap, equipoDestino, filaOrigen, columnaOrigen } = datos;

    moverConfirmar.disabled = true;
    moverConfirmar.textContent = 'Guardando...';
    moverMensaje.style.display = 'none';

    try {
        if (conSwap) {
            const res = await window.api.plano.swapEntrePisos({
                idEquipoA: idEquipo,
                idEquipoB: equipoDestino.IdEquipo,
                idPisoA: panelOrigen.idPiso,
                filaA: filaOrigen,
                colA: columnaOrigen,
                idPisoB: panelDestino.idPiso,
                filaB: fila,
                colB: columna,
                hostA: datos.equipoInfo.Hostname,
                hostB: equipoDestino.Hostname
            });

            if (!res || !res.ok) {
                mostrarMensajeMover(res?.mensaje || 'No se pudo intercambiar.', 'error');
                return;
            }
            mostrarToast(`Intercambio entre pisos completado`, 'exito');
        } else {
            let nuevosDatos = null;

            if (!chkMantener.checked) {
                nuevosDatos = {
                    idCliente:    parseInt(mvCliente.value, 10),
                    idRolEquipo:  parseInt(mvRol.value, 10),
                    tipoIP:       mvTipoIP.value,
                    hostname:     mvHostname.value.trim(),
                    numeroHost:   mvTipoIP.value === 'Estatica' ? parseInt(mvIP.value.split('.')[3], 10) : null,
                    ip:           mvTipoIP.value === 'Estatica' ? mvIP.value.trim() : null,
                    mascara:      mvMascara.value.trim(),
                    puertaEnlace: mvPuerta.value.trim(),
                    dns1:         mvDns1.value.trim(),
                    dns2:         mvDns2.value.trim(),
                    usuarioAdmin: mvUsuario.value.trim(),
                    passwordAdmin:mvPassword.value.trim()
                };

                if (!nuevosDatos.idCliente || !nuevosDatos.idRolEquipo) {
                    mostrarMensajeMover('Cliente y rol son obligatorios.', 'error');
                    return;
                }
                if (!nuevosDatos.hostname) {
                    mostrarMensajeMover('El hostname es obligatorio.', 'error');
                    return;
                }
                if (nuevosDatos.tipoIP === 'Estatica' && !nuevosDatos.ip) {
                    mostrarMensajeMover('La IP es obligatoria en estáticos.', 'error');
                    return;
                }
            }

            if (datos.desdeLista) {
                /* La actualización de datos (y por tanto la validación de rango
                   IP) va PRIMERO: si la IP no está autorizada, el equipo no se
                   quita ni se asigna y el plano queda intacto. */
                if (nuevosDatos) {
                    const resUpd = await window.api.equipos.actualizar(idEquipo, {
                        ...nuevosDatos,
                        idPiso: panelDestino.idPiso,
                        activo: true
                    });
                    if (resUpd && resUpd.ok === false) {
                        if (resUpd.tipo === 'ip-fuera-de-rango') {
                            mostrarMensajeMover(resUpd.mensaje || 'La IP está fuera del rango autorizado.', 'error');
                            await alertaRangoIP(resUpd, nuevosDatos.ip);
                            mvActualizarHintRango();
                            return;
                        }
                        mostrarMensajeMover(resUpd.mensaje || 'No se pudo actualizar.', 'error');
                        return;
                    }
                }

                if (equipoDestino) {
                    await window.api.plano.quitar(equipoDestino.IdEquipo, panelDestino.idPiso, equipoDestino.Hostname);
                }
                const res = await window.api.plano.asignar(panelDestino.idPiso, idEquipo, fila, columna);

                if (!res || !res.ok) {
                    mostrarMensajeMover(res?.mensaje || 'No se pudo asignar.', 'error');
                    return;
                }
                mostrarToast(`Equipo movido a otro piso`, 'exito');
            } else {
                const res = await window.api.plano.moverEntrePisos(
                    idEquipo, panelOrigen.idPiso, panelDestino.idPiso, fila, columna, nuevosDatos
                );

                if (!res || !res.ok) {
                    if (res && res.tipo === 'ip-fuera-de-rango') {
                        mostrarMensajeMover(res.mensaje || 'La IP está fuera del rango autorizado.', 'error');
                        await alertaRangoIP(res, nuevosDatos?.ip);
                        mvActualizarHintRango();
                        return;
                    }
                    mostrarMensajeMover(res?.mensaje || 'No se pudo mover.', 'error');
                    return;
                }
                mostrarToast(`Equipo movido a otro piso`, 'exito');
            }
        }

        modalMover.style.display = 'none';
        moverPendiente = null;

        await recargarPanel(panelOrigen);
        await recargarPanel(panelDestino);

    } catch (err) {
        console.error(err);
        mostrarMensajeMover('Error: ' + err.message, 'error');
        mostrarToast('Error al mover equipo', 'error', 4000);
    } finally {
        moverConfirmar.disabled = false;
        moverConfirmar.textContent = 'Confirmar';
    }
});

function mostrarMensajeMover(texto, tipo) {
    moverMensaje.textContent = texto;
    moverMensaje.className = 'mensaje ' + tipo;
    moverMensaje.style.display = 'block';
}

/* =========================================================
   HELPERS MODAL MOVER
   ========================================================= */
function llenarSelectClientesMover() {
    mvCliente.innerHTML = '';
    clientes.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.IdCliente;
        opt.textContent = `${c.Codigo} - ${c.Nombre}`;
        mvCliente.appendChild(opt);
    });
}

function llenarSelectRolesMover() {
    mvRol.innerHTML = '';
    roles.forEach(r => {
        const opt = document.createElement('option');
        opt.value = r.IdRolEquipo;
        opt.textContent = `${r.Codigo} - ${r.Nombre}`;
        mvRol.appendChild(opt);
    });
}

async function cargarDatosEquipoEnModal(idEquipo) {
    // ✅ FIX: usar endpoint específico en lugar de listar TODOS los equipos
    const eq = await window.api.equipos.obtenerPorId(idEquipo);
    if (!eq) return;

    mvCliente.value  = eq.IdCliente != null ? String(eq.IdCliente) : '';
    mvRol.value      = eq.IdRolEquipo != null ? String(eq.IdRolEquipo) : '';
    mvTipoIP.value   = eq.TipoIP;
    mvHostname.value = eq.Hostname;
    mvIP.value       = eq.IP ?? '';
    mvMascara.value  = eq.Mascara ?? '';
    mvPuerta.value   = eq.PuertaEnlace ?? '';
    mvDns1.value     = eq.DNS1 ?? '';
    mvDns2.value     = eq.DNS2 ?? '';
    mvUsuario.value  = eq.UsuarioAdmin ?? '';
    mvPassword.value = eq.PasswordAdmin ?? '';
}

/* =========================================================
   QUITAR EQUIPO
   ========================================================= */
function confirmarQuitar(equipo, panel) {
    mostrarConfirmacion(
        'Quitar del plano',
        `¿Quitar <b>${equipo.Hostname}</b> (${equipo.ClienteCodigo || ''}) del plano?<br><br>El equipo seguirá existiendo en el sistema, solo se eliminará su ubicación física.`,
        async () => {
            await window.api.plano.quitar(equipo.IdEquipo, panel.idPiso, equipo.Hostname);
            mostrarToast(`"${equipo.Hostname}" quitado del plano`, 'exito');
            await recargarPanel(panel);
        },
        'plano:quitar'
    );
}

/* Quitar un equipo del plano de una copia futura: deja de estar colocado y
   pasa al panel "Equipos sin ubicar" de la propuesta. PlanoUbicaciones y los
   datos del equipo quedan intactos. */
function confirmarQuitarEnPropuesta(equipo, panel) {
    if (!panel?.escenarioFuturoId) return;
    mostrarConfirmacion(
        'Quitar del plano de la propuesta',
        `¿Quitar <b>${equipo.Hostname}</b> (${equipo.ClienteCodigo || ''}) del plano de esta copia futura?<br><br>
         El equipo seguirá dentro de la propuesta en <b>Equipos sin ubicar</b>, listo para colocarlo en otra celda.
         El plano actual y los datos del equipo no cambian.`,
        async () => {
            try {
                const res = await window.api.plano.quitarEquipoFuturo(
                    panel.escenarioFuturoId,
                    equipo.IdEquipo
                );
                if (!res || res.ok === false) {
                    mostrarToast(res?.mensaje || 'No se pudo quitar el equipo de la propuesta.', 'error', 4500);
                    return;
                }
                mostrarToast(res.mensaje || `"${equipo.Hostname}" quitado de la propuesta`, 'exito');
                await recargarPanel(panel);
            } catch (err) {
                mostrarToast('Error al quitar de la propuesta: ' + err.message, 'error', 4500);
            }
        },
        'plano:quitar'
    );
}

/* Eliminar el equipo abierto en el modal de edición, preguntando SIEMPRE si
   sólo sale del plano o si se borra definitivamente:
     · "Sólo quitar del plano"      → borra su ubicación (PlanoUbicaciones).
     · "Eliminar definitivamente"   → borra el equipo del inventario; con él se
                                      van todas sus ubicaciones y propuestas.
   En una copia futura sólo se ofrece la primera opción: el escenario futuro
   nunca toca el equipo original ni el plano actual. */
async function eliminarEquipoDesdePlano(equipo, panel) {
    if (!equipo || equipo.IdEquipo == null || !panel) return;

    const esPropuesta = Boolean(panel.escenarioFuturoId);
    /* Un equipo abierto desde "Equipos sin ubicar" no está en ninguna celda:
       ahí "quitar del plano" no tendría efecto. */
    const ubicado = equipo._fila != null && equipo._col != null;
    const puedeBorrar = !window.PermisosUI || window.PermisosUI.puede('equipos:eliminar');

    if (!esPropuesta && !ubicado && !puedeBorrar) {
        mostrarToast('No tienes permiso para eliminar equipos.', 'error', 4000);
        return;
    }

    const host = escaparTextoTooltip(equipo.Hostname || 'el equipo');
    const cliente = escaparTextoTooltip(equipo.ClienteCodigo || '');

    const opciones = {
        icon: 'warning',
        title: 'Eliminar equipo',
        showCancelButton: true,
        cancelButtonText: 'Cancelar',
        reverseButtons: true,
        focusCancel: true,
        buttonsStyling: false,
        customClass: {
            popup: 'cl-confirm',
            confirmButton: 'swal2-confirm swal2-styled',
            denyButton: 'swal2-deny swal2-styled cl-peligro',
            cancelButton: 'swal2-cancel swal2-styled'
        }
    };

    if (esPropuesta) {
        opciones.title = '¿Quitar de la propuesta?';
        opciones.html = `<b>${host}</b>${cliente ? ` (${cliente})` : ''} dejará de estar colocado en
            esta copia futura y volverá a <b>Equipos sin ubicar</b> de la propuesta.<br><br>
            El plano actual y el equipo original no se modifican.`;
        opciones.confirmButtonText = 'Quitar de la propuesta';
    } else if (ubicado) {
        opciones.html = `¿Qué quieres hacer con <b>${host}</b>${cliente ? ` (${cliente})` : ''}?<br><br>
            <b>Quitar del plano</b>: se libera su celda, el equipo sigue existiendo.<br>
            <b>Eliminar definitivamente</b>: se borra del inventario y de todos los planos y propuestas.`;
        opciones.confirmButtonText = 'Sólo quitar del plano';
        if (puedeBorrar) {
            opciones.showDenyButton = true;
            opciones.denyButtonText = 'Eliminar definitivamente';
        }
    } else {
        opciones.html = `Se borrará <b>${host}</b>${cliente ? ` (${cliente})` : ''} del inventario
            junto con sus ubicaciones en planos y propuestas. Esta acción no se puede deshacer.`;
        opciones.confirmButtonText = 'Eliminar definitivamente';
        opciones.customClass.confirmButton = 'swal2-confirm swal2-styled cl-peligro';
    }

    let respuesta;
    try {
        respuesta = await window.Swal.fire(opciones);
    } catch (err) {
        mostrarToast('No se pudo abrir la confirmación: ' + err.message, 'error', 4500);
        return;
    }
    if (!respuesta || respuesta.isDismissed) return;

    cerrarModalEditarEquipo();

    /* 1. Quitar sólo de la propuesta futura. */
    if (esPropuesta && respuesta.isConfirmed) {
        try {
            const res = await window.api.plano.quitarEquipoFuturo(
                panel.escenarioFuturoId,
                equipo.IdEquipo
            );
            if (!res || res.ok === false) {
                mostrarToast(res?.mensaje || 'No se pudo quitar el equipo de la propuesta.', 'error', 4500);
                return;
            }
            mostrarToast(res.mensaje || `"${equipo.Hostname}" quitado de la propuesta`, 'exito');
            await recargarPanel(panel);
        } catch (err) {
            mostrarToast('Error al quitar de la propuesta: ' + err.message, 'error', 4500);
        }
        return;
    }

    /* 2. Quitar sólo del plano actual (el equipo sigue en el inventario). */
    if (ubicado && respuesta.isConfirmed) {
        try {
            await window.api.plano.quitar(equipo.IdEquipo, panel.idPiso, equipo.Hostname);
            mostrarToast(`"${equipo.Hostname}" quitado del plano`, 'exito');
            await recargarPanel(panel);
        } catch (err) {
            mostrarToast('Error al quitar del plano: ' + err.message, 'error', 4500);
        }
        return;
    }

    /* 3. Eliminar definitivamente: desaparece del inventario, de los planos y
          de las propuestas, así que se recargan todos los paneles abiertos. */
    try {
        const res = await window.api.equipos.eliminar(equipo.IdEquipo);
        if (!res || res.ok === false) {
            mostrarToast(res?.mensaje || 'No se pudo eliminar el equipo.', 'error', 5000);
            return;
        }
        mostrarToast(res.mensaje || `"${equipo.Hostname}" eliminado definitivamente`, 'exito', 3500);

        const paneles = [panel, panelActivo, panelIzq, panelDer]
            .filter((p, indice, lista) => p && p.idPiso && lista.indexOf(p) === indice);
        for (const p of paneles) await recargarPanel(p);
    } catch (err) {
        mostrarToast('Error al eliminar el equipo: ' + err.message, 'error', 4500);
    }
}

/* =========================================================
   VISTA PREVIA
   ========================================================= */
btnVistaPrevia.addEventListener('click', () => {
    if (!panelActivo.idPiso) { alert('Selecciona un piso primero.'); return; }

    try {
        const opciones = generarHTMLVistaPrevia(panelActivo);
        const ventana = window.open('', '_blank');
        if (!ventana) {
            alert('El navegador bloqueó la ventana emergente. Permite las ventanas emergentes para ver la vista previa.');
            return;
        }
        ventana.document.open();
        ventana.document.write(opciones.html);
        ventana.document.close();
    } catch (err) {
        mostrarToast('Error al generar vista previa: ' + err.message, 'error', 4000);
    }
});

/* =========================================================
   MODO VISUALIZACIÓN (dentro de la app, sin ventana nueva)
   Es el MISMO documento de la vista previa: se genera con
   generarHTMLVistaPrevia(panel, { embebido: true }) y se muestra en un
   iframe a pantalla completa. Al compartir el generador, el visor y el PDF
   documentado nunca divergen, y la app no abre ventanas nuevas.
   ========================================================= */
function nombreDelPisoActivo() {
    const piso = pisos.find(p => Number(p.IdPiso) === Number(panelActivo.idPiso));
    return piso ? piso.Nombre : '';
}

function visorAbierto() {
    return Boolean(visorPlano && !visorPlano.hidden);
}

function marcarBotonVisor(activo) {
    if (!btnModoVisualizacion) return;
    btnModoVisualizacion.setAttribute('aria-pressed', activo ? 'true' : 'false');
}

function abrirVisorPlano() {
    if (!panelActivo.idPiso) { alert('Selecciona un piso primero.'); return; }
    if (!visorPlano || !visorIframe) return;

    try {
        const opciones = generarHTMLVistaPrevia(panelActivo, { embebido: true });
        if (visorTituloPiso) visorTituloPiso.textContent = nombreDelPisoActivo() || 'Plano';
        visorIframe.srcdoc = opciones.html;
        visorPlano.hidden = false;
        marcarBotonVisor(true);
    } catch (err) {
        mostrarToast('Error al abrir el modo visualización: ' + err.message, 'error', 4000);
    }
}

function cerrarVisorPlano() {
    if (!visorAbierto()) return;
    visorPlano.hidden = true;
    /* Vaciar el iframe libera el documento (hojas, filas y estilos) al instante. */
    if (visorIframe) visorIframe.srcdoc = '';
    marcarBotonVisor(false);
}

/* Con el visor abierto, cualquier recarga del panel lo regenera: nunca
   muestra datos viejos si se mueve un equipo o se cambia el piso. */
function actualizarVisorPlano() {
    if (!visorAbierto()) return;
    if (!panelActivo.idPiso) { cerrarVisorPlano(); return; }
    abrirVisorPlano();
}

if (btnModoVisualizacion) {
    btnModoVisualizacion.addEventListener('click', () => {
        if (visorAbierto()) cerrarVisorPlano();
        else abrirVisorPlano();
    });
}

if (visorCerrar) visorCerrar.addEventListener('click', cerrarVisorPlano);

/* El documento embebido pide cerrarse con Esc mediante postMessage: los
   atajos de dentro del iframe no llegan solos a esta ventana. */
window.addEventListener('message', (ev) => {
    if (!visorIframe || !ev || ev.source !== visorIframe.contentWindow) return;
    if (ev.data && ev.data.tipo === 'plano-visor:cerrar') cerrarVisorPlano();
});

/* =========================================================
   EXPORTAR PDF
   ========================================================= */
btnExportarPDFDoc.addEventListener('click', async () => {
    if (!panelActivo.idPiso) { alert('Selecciona un piso primero.'); return; }

    const original = btnExportarPDFDoc.innerHTML;
    btnExportarPDFDoc.disabled = true;
    btnExportarPDFDoc.innerHTML = 'Generando...';

    try {
        const opciones = generarHTMLParaPDF(panelActivo);
        const res = await window.api.plano.exportarPDF(opciones);

        if (res.ok) {
            mostrarToast('PDF Documentado generado correctamente', 'exito', 4000);
            console.log('Ruta:', res.ruta);
        } else {
            mostrarToast(res.mensaje || 'Generación cancelada', 'info');
        }
    } catch (err) {
        mostrarToast('Error al generar PDF: ' + err.message, 'error', 4000);
    } finally {
        btnExportarPDFDoc.disabled = false;
        btnExportarPDFDoc.innerHTML = original;
    }
});

/* =========================================================
   HELPERS COMPARTIDOS ENTRE VISTA PREVIA Y PDF
   ========================================================= */
function calcularLayoutPlano(panel) {
    const cols = panel.dimensiones.Columnas;
    const filas = panel.dimensiones.Filas;

    /* A3 menos los márgenes de @page (6 mm por lado), en px a 96 dpi. */
    const HOJA_A3_LANDSCAPE = { ancho: 1542, alto: 1077 };
    const HOJA_A3_PORTRAIT  = { ancho: 1077, alto: 1542 };

    const ratioGrid = cols / filas;
    const esHorizontal = ratioGrid >= 1.15;
    const hoja = esHorizontal ? HOJA_A3_LANDSCAPE : HOJA_A3_PORTRAIT;

    const GAP = 4;
    const GRID_PADDING = 14;
    const BORDE_GRID = 2;         // borde de .grid-plano (por lado)
    const ALTO_ENCABEZADO = 92;   // encabezado + margen inferior
    const PADDING_PAGINA = { x: 12, y: 8 };  // .pagina-plano
    const PADDING_WRAP   = { x: 8,  y: 12 }; // .plano-wrap

    /* IMPORTANTE: el ancho útil del canvas NO descuenta el riel de las
       etiquetas, así las celdas conservan exactamente el tamaño de siempre. */
    const anchoUtil = hoja.ancho
        - PADDING_PAGINA.x * 2
        - PADDING_WRAP.x * 2
        - BORDE_GRID * 2
        - GRID_PADDING * 2
        - GAP * (cols - 1);
    const altoUtil = hoja.alto
        - ALTO_ENCABEZADO
        - PADDING_PAGINA.y * 2
        - PADDING_WRAP.y * 2
        - BORDE_GRID * 2
        - GRID_PADDING * 2
        - GAP * (filas - 1);

    let CELL_W = Math.floor(anchoUtil / cols);
    let CELL_H = Math.floor(altoUtil / filas);

    const ANCHO_MAX_CELDA = 160;
    const ALTO_MAX_CELDA  = 100;
    CELL_W = Math.min(CELL_W, ANCHO_MAX_CELDA);
    CELL_H = Math.min(CELL_H, ALTO_MAX_CELDA);
    CELL_W = Math.max(28, CELL_W);
    CELL_H = Math.max(24, CELL_H);

    const orientacionPagina = esHorizontal ? 'landscape' : 'portrait';

    const FONT_HOST = Math.max(0.18, Math.min(0.70, CELL_H / 54)).toFixed(2);
    const FONT_IP = Math.max(0.10, Math.min(0.52, CELL_H / 70)).toFixed(2);

    return {
        cols, filas,
        esHorizontal,
        orientacionPagina,
        /* Medidas REALES de la hoja (A3 menos los márgenes de @page), en px.
           La vista previa las usa para dibujar cada página con el mismo tamaño
           con el que se compone el PDF. */
        hojaAncho: hoja.ancho,
        hojaAlto: hoja.alto,
        GAP,
        GRID_PADDING,
        BORDE_GRID,
        CELL_W,
        CELL_H,
        FONT_HOST,
        FONT_IP
    };
}

function construirBloquesPlano(panel, layout) {
    const {
        cols, filas, GAP, GRID_PADDING, CELL_W, CELL_H,
        FONT_HOST, FONT_IP, BORDE_GRID
    } = layout;

    const zonasLibresMap = new Map();
    (panel.zonasLibres || []).forEach(zl => {
        zonasLibresMap.set(`${zl.Fila}-${zl.Columna}`, zl);
    });

    const gruposLibres = {};
    (panel.zonasLibres || []).forEach(zl => {
        const key = `${zl.Nombre}||${zl.Color}`;
        if (!gruposLibres[key]) {
            gruposLibres[key] = { nombre: zl.Nombre, color: zl.Color, celdas: [], tamanioFuente: null };
        }
        const grupo = gruposLibres[key];
        /* PlanoZonasLibres.TamanioFuente: null = automático. */
        if (grupo.tamanioFuente == null && zl.TamanioFuente != null) {
            const guardado = Number(zl.TamanioFuente);
            if (Number.isFinite(guardado) && guardado > 0) grupo.tamanioFuente = guardado;
        }
        grupo.celdas.push({ fila: zl.Fila, columna: zl.Columna });
    });

    const equiposList = [];
    for (let f = 0; f < filas; f++) {
        for (let c = 0; c < cols; c++) {
            const contenido = panel.celdas[f]?.[c];
            if (contenido) {
                equiposList.push({ fila: f + 1, col: c + 1, ...contenido });
            }
        }
    }
    const totalEquipos = equiposList.length;

    /* ETIQUETAS DE CLIENTE EN CELDAS APRETADAS
       ---------------------------------------------------------
       El chip con el código del cliente se dibuja FUERA de la celda, encima
       de su borde superior. Eso solo es seguro si la celda tiene altura de
       sobra: el chip (16px) invade ~10px de la celda de arriba y, con celdas
       bajas, ahí está justo la línea de la IP → el código tapaba la IP del
       equipo vecino (caso del plano 12 × 37, celda de 33px).

       Dos casos, y en ambos el código se dibuja como banda DENTRO de su
       propia celda (nunca invade la de arriba ni las columnas vecinas):
         · celdas angostas (p. ej. 37 columnas): el código no cabe a lo ancho;
         · celdas bajas: no hay hueco de alto para el chip (ver chipCabeArriba).
       En los planos con celdas altas se conserva el chip flotante de siempre.
       Las celdas NO cambian de tamaño: el plano sigue cabiendo en una hoja. */
    const CHIP_ALTO = 16;
    const CHIP_FONT = 0.6;
    const BORDE_OFFSET = 2;

    /* ¿CABE EL CHIP FLOTANTE SIN TAPAR EL TEXTO DE LA CELDA DE ARRIBA?
       ---------------------------------------------------------------
       El chip flotante se dibuja pegado al borde superior de su propia celda,
       así que sube CHIP_ALTO - GAP px dentro de la celda de arriba (16px de
       chip menos los 4px de separación: 12px de invasión). El texto de la
       celda va centrado verticalmente, de modo que en cuanto la celda se queda
       corta de alto el chip aterriza justo sobre la línea de la IP del equipo
       vecino: es lo que pasaba en los planos con celdas de 44–54px.

       Antes había un umbral fijo (44px) que no tenía en cuenta el tamaño real
       del texto. Ahora se mide con las medidas que usa el CSS de la celda:
         · 6px fijos: padding 2px arriba + 2px abajo + gap 2px del contenido;
         · cada línea mide line-height 1.05 × su tamaño de fuente.
       El contenido (centrado) debe terminar 2×invasión + 2px de aire antes del
       borde inferior, o sea: CELL_H - altoTextoReal >= 28px.

       Planos grandes (celdas bajas) → banda dentro de la celda.
       Planos chicos (celdas altas)   → chip flotante de siempre, intacto. */
    const pxHostname = parseFloat(FONT_HOST) * 16;
    const pxIP = parseFloat(FONT_IP) * 16;
    const altoTextoReal = 6 + 1.05 * (pxHostname + pxIP);
    const invasionChip = Math.max(0, CHIP_ALTO - GAP);
    const AIRE_CHIP_TEXTO = 2;
    const chipCabeArriba = (CELL_H - altoTextoReal) >= (invasionChip * 2 + AIRE_CHIP_TEXTO * 2);

    const largoCodigoCliente = equiposList.reduce(
        (mayor, e) => Math.max(mayor, String(e.ClienteCodigo || '?').trim().length), 1);
    /* Ancho real que necesita el chip: texto (0.6rem ≈ 9.6px, ~0.66em por
       carácter en negrita con letter-spacing) + 12px de padding + 2px de borde.
       Se mide contra el ancho de la celda: si no cabe, la celda es angosta. */
    const anchoChipNecesario = Math.round(largoCodigoCliente * CHIP_FONT * 16 * 0.66) + 14;
    const celdasAngostas = chipCabeArriba && anchoChipNecesario > CELL_W;
    const chipFlotante = chipCabeArriba && !celdasAngostas;
    const bandaCliente = !chipFlotante;
    /* Banda proporcional al alto de la celda: en celdas bajas se acorta para
       no comerse el espacio del hostname y de la IP (el texto se escala lo
       justo para caber debajo; ver cssBandasCliente). Con 33px de celda queda
       en 10px, que es lo que permite conservar el tamaño de letra original. */
    const altoBanda = Math.min(ALTO_BANDA_CLIENTE, Math.max(9, Math.round(CELL_H * 0.30)));

    /* En celdas angostas conviene romper el texto por sus separadores
       naturales (puntos de la IP, guiones del hostname) antes que a mitad de
       una palabra: se ve mucho más ordenado en la hoja. */
    const partirEnCeldaAngosta = texto => celdasAngostas
        ? String(texto ?? '').replace(/([.-])/g, '$1<wbr>')
        : String(texto ?? '');

    const colorClientePorCodigo = codigo => {
        const codigoNormalizado = String(codigo || '').toUpperCase().trim();
        const colorGuardado = window.PermisosUI?.colorCliente?.(codigoNormalizado) ||
            clientes.find(cliente => String(cliente.Codigo || '').toUpperCase() === codigoNormalizado)?.ColorHex;
        if (/^#[0-9A-F]{6}$/i.test(colorGuardado || '')) return colorGuardado;
        return COLOR_CLIENTE_NEUTRO;
    };
    const colorPorCliente = new Map();
    equiposList.forEach(e => {
        const id = e.IdCliente;
        if (id == null || colorPorCliente.has(id)) return;
        colorPorCliente.set(id, colorClientePorCodigo(e.ClienteCodigo));
    });
    const colorRolPorCodigo = codigo => {
        const color = window.PermisosUI?.colorRol?.(codigo) ||
            roles.find(rol => String(rol.Codigo || '').toUpperCase() === String(codigo || '').toUpperCase())?.ColorHex;
        return /^#[0-9A-F]{6}$/i.test(color || '') ? color : null;
    };
    const colorSuave = color => {
        const canales = color.slice(1).match(/.{2}/g).map(canal => parseInt(canal, 16));
        return `#${canales.map(canal => Math.round(canal + (255 - canal) * .78).toString(16).padStart(2, '0')).join('')}`;
    };

    let celdasHTML = '';
    for (let f = 0; f < filas; f++) {
        for (let c = 0; c < cols; c++) {
            const fila = f + 1;
            const col = c + 1;
            const contenido = panel.celdas[f]?.[c];
            const zl = zonasLibresMap.get(`${fila}-${col}`);

            if (contenido) {
                const esDhcpSinIp = ['DHC', 'DHCP'].includes(String(contenido.TipoIP || '').trim().toUpperCase())
                    && !String(contenido.IP || '').trim();
                const ipMostrar = esDhcpSinIp ? 'DHCP' : (contenido.IP || '-');
                const colorRol = colorRolPorCodigo(contenido.RolCodigo);
                /* Fondo, borde y contraste del texto salen del color configurado
                   en el catálogo de Roles: no se declaran colores fijos aquí ni
                   en el CSS. --celda-texto lo consume `.celda-hostname/.celda-ip`. */
                const fondoRol = colorRol ? colorSuave(colorRol) : null;
                const estiloRol = colorRol
                    ? ` style="background-color:${fondoRol};border-color:${colorRol};--celda-texto:${colorTextoContraste(fondoRol)};"`
                    : '';
                celdasHTML += `
                    <div class="celda ocupada" data-rol="${contenido.RolCodigo || ''}"${estiloRol}>
                        <div class="celda-contenido">
                            <div class="celda-hostname">${partirEnCeldaAngosta(contenido.Hostname || '')}</div>
                            <div class="celda-ip">${partirEnCeldaAngosta(ipMostrar)}</div>
                        </div>
                    </div>`;
            } else if (zl) {
                const colorZL = normalizarColor(zl.Color, '#e2e8f0');
                celdasHTML += `<div class="celda libre" style="background:${colorZL} !important;border:1px solid rgba(0,0,0,0.25) !important;"></div>`;
            } else {
                celdasHTML += `<div class="celda vacia"></div>`;
            }
        }
    }

    let bordesEquipoHTML = '';
    let etiquetasEquipoHTML = '';

    equiposList.forEach(e => {
        const colorCli = colorPorCliente.get(e.IdCliente) || colorClientePorCodigo(e.ClienteCodigo);
        const colorTextoCliente = colorTextoContraste(colorCli);
        const x = (e.col - 1) * (CELL_W + GAP);
        const y = (e.fila - 1) * (CELL_H + GAP);

        bordesEquipoHTML += `
            <div style="position:absolute;left:${x + GRID_PADDING - BORDE_OFFSET}px;top:${y + GRID_PADDING - BORDE_OFFSET}px;width:${CELL_W + BORDE_OFFSET * 2}px;height:${CELL_H + BORDE_OFFSET * 2}px;border:2.5px solid ${colorCli};border-radius:6px;pointer-events:none;box-sizing:border-box;z-index:4;"></div>`;

        const codigoCli = String(e.ClienteCodigo || '?').toUpperCase().trim();
        if (bandaCliente) {
            /* Banda del cliente dentro de su propia celda: no toca la IP del
               equipo de arriba ni las columnas vecinas. */
            const fuenteBanda = Math.min(0.55, (altoBanda - 1) / 16).toFixed(2);
            etiquetasEquipoHTML += `
            <div class="chip-cliente-celda" data-color="${codigoCli}" data-color-kind="client" style="position:absolute;left:${x + GRID_PADDING - BORDE_OFFSET}px;top:${y + GRID_PADDING - BORDE_OFFSET}px;width:${CELL_W + BORDE_OFFSET * 2}px;height:${altoBanda}px;padding:0 3px;background-color:${colorCli} !important;color:${colorTextoCliente} !important;border-color:${colorCli} !important;border-radius:4px 4px 0 0;display:flex;align-items:center;justify-content:center;overflow:hidden;pointer-events:none;box-sizing:border-box;z-index:5;"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:${fuenteBanda}rem;line-height:1;font-weight:700;letter-spacing:0.02em;text-transform:uppercase;">${codigoCli}</span></div>`;
        } else {
            etiquetasEquipoHTML += `
            <div data-color="${codigoCli}" data-color-kind="client" style="position:absolute;left:${x + GRID_PADDING - BORDE_OFFSET}px;top:${y + GRID_PADDING - BORDE_OFFSET - CHIP_ALTO + 2}px;height:${CHIP_ALTO}px;max-width:${CELL_W + BORDE_OFFSET * 2}px;padding:0 6px;background-color:${colorCli} !important;color:${colorTextoCliente} !important;border-color:${colorCli} !important;font-size:${CHIP_FONT}rem;font-weight:700;letter-spacing:0.03em;text-transform:uppercase;border-radius:3px;display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:visible;pointer-events:none;box-sizing:border-box;z-index:5;">${codigoCli}</div>`;
        }
    });

    /* Filas de la tabla como LISTA: la tabla se pagina por hojas, así que cada
       hoja necesita su propio tramo de filas (antes se unían en un único
       string y no había forma de cortarlas sin romper una fila a medias). */
    const filasTablaHTML = equiposList.map(e => {
        const esDhcpSinIp = ['DHC', 'DHCP'].includes(String(e.TipoIP || '').trim().toUpperCase())
            && !String(e.IP || '').trim();
        const celdaRed = valor => esDhcpSinIp
            ? '<span class="badge-dhcp">DHCP</span>'
            : (valor || '-');
        const codigoCliente = String(e.ClienteCodigo || '').toUpperCase().trim();
        const colorCliente = colorClientePorCodigo(codigoCliente);
        return `
            <tr>
                <td class="bold-host">${e.Hostname || '-'}</td>
                <td class="center"><span class="badge-cli" data-color="${codigoCliente}" style="background-color:${colorCliente} !important;color:${colorTextoContraste(colorCliente)} !important;border-color:${colorCliente} !important;">${e.ClienteCodigo || '-'}</span></td>
                <td class="center"><span class="badge-rol" data-rol="${e.RolCodigo || ''}"${colorRolPorCodigo(e.RolCodigo) ? ` style="background-color:${colorRolPorCodigo(e.RolCodigo)};color:${colorTextoContraste(colorRolPorCodigo(e.RolCodigo))};"` : ''}>${e.RolCodigo || '-'}</span></td>
                <td class="mono">${celdaRed(e.IP)}</td>
                <td class="mono">${celdaRed(e.Mascara)}</td>
                <td class="mono">${celdaRed(e.PuertaEnlace)}</td>
                <td class="mono">${celdaRed(e.DNS1)}</td>
                <td class="mono">${celdaRed(e.DNS2)}</td>
                <td class="mono">${e.NombreDominio || '-'}</td>
                <td class="mono">${e.PasswordAdmin || '-'}</td>
                <td class="mono">${e.UsuarioAdmin || '-'}</td>
            </tr>
        `;
    });

    const porRol = {};
    equiposList.forEach(e => {
        const r = e.RolCodigo || 'SIN ROL';
        porRol[r] = (porRol[r] || 0) + 1;
    });
    const rolesHTML = Object.entries(porRol).sort((a, b) => b[1] - a[1])
        .map(([rol, cant]) => `
            <div class="identificador-item">
                <span class="badge-rol" data-rol="${rol}"${colorRolPorCodigo(rol) ? ` style="background-color:${colorRolPorCodigo(rol)};color:${colorTextoContraste(colorRolPorCodigo(rol))};"` : ''}>${rol}</span>
                <span class="cant">${cant}</span>
            </div>`).join('');

    const porCliente = {};
    equiposList.forEach(e => {
        const c = e.ClienteCodigo || 'SIN CLIENTE';
        porCliente[c] = (porCliente[c] || 0) + 1;
    });
    const clientesHTML = Object.entries(porCliente).sort((a, b) => b[1] - a[1])
        .map(([cli, cant]) => {
            const colorCliente = colorClientePorCodigo(cli);
            return `
            <div class="identificador-item">
                <span class="badge-cli" data-color="${String(cli).toUpperCase().trim()}" style="background-color:${colorCliente} !important;color:${colorTextoContraste(colorCliente)} !important;border-color:${colorCliente} !important;">${cli}</span>
                <span class="cant">${cant}</span>
            </div>`;
        }).join('');

    const zonasLibresGrupos = Object.values(gruposLibres);
    const zonasLibresHTML = zonasLibresGrupos.length > 0
        ? zonasLibresGrupos.map(g => `
            <div class="identificador-item">
                <span class="muestra-color-inline" style="background:${normalizarColor(g.color)};"></span>
                <span class="nombre-zona-libre">${g.nombre}</span>
                <span class="cant">${g.celdas.length}</span>
            </div>`).join('')
        : '';

    /* ETIQUETAS DE ZONA LIBRE EN LA VERSIÓN IMPRESA (vista previa y PDF)
       ------------------------------------------------------------------
       Se calculan aquí porque este es el único punto que conoce las medidas
       reales de la cuadrícula (CELL_W, CELL_H y GAP). La caja es el mismo
       rectángulo máximo que se usa en pantalla, así que tampoco en el papel la
       etiqueta invade celdas ajenas; el tamaño de letra sale del guardado en
       PlanoZonasLibres.TamanioFuente o, si está en automático, del mayor que
       quepa midiendo el texto de verdad. */
    const zonasLibresBloques = zonasLibresGrupos.map(grupo => {
        const caja = cajaEtiquetaZona(grupo.celdas);
        if (!caja) return null;

        const columnasBloque = caja.columnaMax - caja.columnaMin + 1;
        const filasBloque = caja.filaMax - caja.filaMin + 1;
        const ancho = columnasBloque * (CELL_W + GAP) - GAP;
        const alto = filasBloque * (CELL_H + GAP) - GAP;
        const color = normalizarColor(grupo.color, COLOR_ZONA_LIBRE_DEFECTO);
        const texto = String(grupo.nombre || 'Zona libre');

        return {
            texto,
            color,
            textoColor: colorTextoContraste(color),
            x: (caja.columnaMin - 1) * (CELL_W + GAP),
            y: (caja.filaMin - 1) * (CELL_H + GAP),
            ancho,
            alto,
            fontSize: ajustarFuenteEtiquetaImpresion(
                texto,
                Math.max(4, ancho - 6),
                Math.max(4, alto - 4),
                grupo.tamanioFuente
            )
        };
    }).filter(Boolean);

    return {
        celdasHTML,
        bordesEquipoHTML,
        etiquetasEquipoHTML,
        celdasAngostas,
        bandaCliente,
        altoBanda,
        filasTablaHTML,
        rolesHTML,
        clientesHTML,
        zonasLibresHTML,
        zonasLibresBloques,
        totalEquipos,
        /* Chips de la fila de identificadores: la paginación de la tabla
           necesita saber cuántas líneas ocupa ese bloque. */
        totalIdentificadores: Object.keys(porCliente).length +
            Object.keys(porRol).length +
            zonasLibresGrupos.length,
        equiposList
    };
}

/* CSS de apoyo cuando el código del cliente se dibuja como banda DENTRO de la
   celda (celdas angostas o celdas bajas). Se usa TAL CUAL en la vista previa y
   en el PDF para que ambos salgan idénticos: la banda del cliente ya ocupa la
   parte alta de la celda, así que el texto empieza por debajo sin desbordarse
   ni pisar la celda vecina. Las celdas NO cambian de tamaño, así que el plano
   sigue cabiendo en una sola hoja. */
function cssBandasCliente({ bandaCliente, celdasAngostas, altoBanda, CELL_H, FONT_HOST, FONT_IP }) {
    if (!bandaCliente) return '';

    /* Alto REAL que le queda al texto: la caja de la celda (menos el borde de
       1.5px por lado de las ocupadas), menos el padding superior que reserva
       la banda (+1px de aire) y menos 1px de padding inferior. */
    const altoTexto = Math.max(6, CELL_H - 3 - (altoBanda + 1) - 1);
    const pxHost = parseFloat(FONT_HOST) * 16;
    const pxIP   = parseFloat(FONT_IP)   * 16;
    /* Escala mínima para que hostname + IP quepan en una línea cada uno debajo
       de la banda. Es un ajuste diminuto (≈0.93 en el plano 12 × 37) y tiene
       suelo 0.70: por debajo de eso el texto dejaría de leerse y es preferible
       que el clamp recorte. */
    const escala = Math.max(0.70, Math.min(1, (altoTexto - 1) / Math.max(1, pxHost + pxIP)));
    const hostRem = (parseFloat(FONT_HOST) * escala).toFixed(3);
    const ipRem   = (parseFloat(FONT_IP)   * escala).toFixed(3);

    /* Celdas bajas: una sola línea por campo, empezando justo bajo la banda. */
    if (!celdasAngostas) {
        return `
                .celda-contenido {
                    gap: 0;
                    justify-content: flex-start;
                    padding: ${altoBanda + 1}px 2px 1px;
                    line-height: 1;
                    overflow: hidden;
                }
                .celda-hostname,
                .celda-ip {
                    flex: 0 0 auto;
                    min-height: 0;
                    max-width: 100%;
                    white-space: nowrap;
                    line-height: 1;
                }
                .celda-hostname { font-size: ${hostRem}rem; }
                .celda-ip       { font-size: ${ipRem}rem; }
        `;
    }

    /* Reparto del alto REAL de la celda. Antes se usaba un número de líneas
       fijo, que en celdas bajas dejaba la IP cortada a media línea y en celdas
       altas desaprovechaba espacio. Ahora se calcula con las fuentes que ya
       trae el layout (rem → px con la base de 16px del navegador):
       - la banda del cliente (+1px de separación) es intocable;
       - se descuentan el borde de la celda y el padding vertical;
       - el hostname se queda con ~60% del resto y la IP con ~40%, con un
         mínimo de una línea y los topes de siempre (3 y 2).
       Con `-webkit-line-clamp` + `overflow: hidden` el texto se recorta con
       puntos suspensivos DENTRO de su celda: nunca desborda ni pisa la
       vecina, y el plano sigue cabiendo en una sola hoja. */
    const altoTextoMultilinea = Math.max(0, CELL_H - 3 - altoBanda - 3);
    const pxHostLinea = pxHost * 1.02;
    const pxIPLinea   = pxIP * 1.02;
    const lineasHostname = (pxHostLinea > 0 && !Number.isNaN(pxHostLinea))
        ? Math.max(1, Math.min(3, Math.floor((altoTextoMultilinea * 0.6) / pxHostLinea)))
        : 2;
    const lineasIP = (pxIPLinea > 0 && !Number.isNaN(pxIPLinea))
        ? Math.max(1, Math.min(2, Math.floor((altoTextoMultilinea * 0.4) / pxIPLinea)))
        : 1;

    return `
                .celda-contenido {
                    gap: 1px;
                    justify-content: flex-start;
                    padding: ${altoBanda + 1}px 2px 2px;
                    overflow: hidden;
                }
                /* sin min-height: 0 un flex item no puede encogerse por debajo
                   de su contenido y el clamp no tendría efecto */
                .celda-hostname,
                .celda-ip {
                    min-height: 0;
                    max-width: 100%;
                }
                .celda-hostname {
                    white-space: normal;
                    overflow-wrap: anywhere;
                    word-break: break-word;
                    text-overflow: clip;
                    line-height: 1.02;
                    display: -webkit-box;
                    -webkit-box-orient: vertical;
                    -webkit-line-clamp: ${lineasHostname};
                    overflow: hidden;
                }
                .celda-ip {
                    white-space: normal;
                    overflow-wrap: anywhere;
                    word-break: break-word;
                    text-overflow: clip;
                    line-height: 1.02;
                    display: -webkit-box;
                    -webkit-box-orient: vertical;
                    -webkit-line-clamp: ${lineasIP};
                    overflow: hidden;
                }
    `;
}

/* =========================================================
   HOJA DE LA TABLA DE EQUIPOS (vista previa y PDF)
   ---------------------------------------------------------
   La tabla tiene once columnas. El ancho de cada una se declara en PORCENTAJE
   sobre el de la hoja: así la tabla nunca puede desbordarla, ni en el A3
   apaisado ni en cualquier otro tamaño que se imprima (antes los anchos iban
   en píxeles fijos — 1165 px en total — y en un piso con cuadrícula alta, cuya
   hoja es A3 vertical (1045 px útiles), la tabla se salía de la hoja: eso era
   el corte que se veía).

   Además la tabla se PAGINA aquí, en hojas exactas, y no se deja que el
   navegador la corte por su cuenta: cada hoja de la vista previa mide lo mismo
   que su hoja del PDF y ninguna fila queda partida entre dos páginas.
   ========================================================= */
const HOJA_TABLA = { ancho: 1542, alto: 1077 };

/* Anchos en % (suman 100). */
const COLUMNAS_TABLA = [
    { titulo: 'Hostname', ancho: 12.5 },
    { titulo: 'Cliente', ancho: 5.5 },
    { titulo: 'Rol', ancho: 5 },
    { titulo: 'IP', ancho: 9.5 },
    { titulo: 'Máscara', ancho: 9 },
    { titulo: 'Puerta enlace', ancho: 8.5 },
    { titulo: 'DNS 1', ancho: 8 },
    { titulo: 'DNS 2', ancho: 7.5 },
    { titulo: 'Dominio', ancho: 12 },
    { titulo: 'Password admin', ancho: 11 },
    { titulo: 'Usuario admin', ancho: 11.5 }
];

/* Tamaños de fila, de mayor a menor. Se usa el primero que deje toda la tabla
   en UNA hoja; si no cabe ni con el más apretado se pagina en varias. */
const ESCALAS_TABLA = [
    { altoFila: 22, fuente: '0.72rem', padFila: 3, padHead: 6 },
    { altoFila: 18, fuente: '0.62rem', padFila: 2, padHead: 5 },
    { altoFila: 16, fuente: '0.55rem', padFila: 1.5, padHead: 4 }
];

/* Medidas del cromo de una hoja de tabla, en px. Son cotas ALTAS: si sobra un
   poco de espacio la hoja queda airada, pero nunca se desborda. */
const MEDIDAS_TABLA = {
    paddingY: 24,        // .pagina-tabla (12 px arriba + 12 abajo)
    encabezado: 100,     // encabezado + borde + margen
    seccion: 38,         // .seccion-titulo con sus márgenes
    altoChip: 24,        // una celda de la rejilla de identificadores
    gapChips: 5,         // separación de la rejilla
    rellenoChips: 18,    // padding 8+8 + borde 1+1 de .identificadores
    chipsPorFila: 6,     // columnas de la rejilla .identificadores
    altoLineaHead: 12    // alto de la línea del thead (0.62rem)
};

function paginarTablaConEscala(escala, totalEquipos, totalIdentificadores) {
    const M = MEDIDAS_TABLA;
    const lineasChips = totalIdentificadores > 0
        ? Math.max(1, Math.ceil(totalIdentificadores / M.chipsPorFila))
        : 0;
    const altoChips = lineasChips > 0
        ? lineasChips * M.altoChip + (lineasChips - 1) * M.gapChips + M.rellenoChips
        : 0;

    const altoHead = escala.padHead * 2 + M.altoLineaHead;
    const cromoPrimera = M.paddingY + M.encabezado + altoHead +
        (altoChips > 0 ? M.seccion + altoChips : 0) + M.seccion;
    const cromoResto = M.paddingY + M.encabezado + altoHead + M.seccion;

    const cabenPrimera = Math.max(1,
        Math.floor((HOJA_TABLA.alto - cromoPrimera) / escala.altoFila));
    const cabenResto = Math.max(1,
        Math.floor((HOJA_TABLA.alto - cromoResto) / escala.altoFila));

    const hojas = [];
    if (totalEquipos === 0) {
        hojas.push({ inicio: 0, filas: 0, conIdentificadores: true });
    } else {
        let inicio = 0;
        while (inicio < totalEquipos) {
            const maximo = hojas.length === 0 ? cabenPrimera : cabenResto;
            const filas = Math.min(maximo, totalEquipos - inicio);
            hojas.push({ inicio, filas, conIdentificadores: hojas.length === 0 });
            inicio += filas;
        }
    }

    return { escala, hojas, cabenPrimera, cabenResto };
}

/* Devuelve el plan de hojas de la tabla: escala de fila elegida y el tramo de
   filas que va en cada hoja. */
function planificarTablaEquipos(totalEquipos, totalIdentificadores) {
    let plan = null;
    for (const escala of ESCALAS_TABLA) {
        plan = paginarTablaConEscala(escala, totalEquipos, totalIdentificadores);
        if (plan.hojas.length === 1) return plan;
    }
    return plan;
}

/* Serializa datos para incrustarlos en un <script> inline: el escape de "<"
   impide que un texto de la base cierre la etiqueta antes de tiempo. */
function jsonParaScript(valor) {
    return JSON.stringify(valor).replace(/</g, '\\u003c');
}

/* Encabezado de columnas de la tabla. Se genera desde el mismo arreglo
   COLUMNAS_TABLA que la paginación, así los anchos del PDF, de la vista previa y
   de la tabla repaginada al buscar no pueden divergir. */
function colgroupTablaHTML() {
    return `<colgroup>${COLUMNAS_TABLA
        .map(col => `<col style="width:${col.ancho}%;">`).join('')}</colgroup>`;
}

function theadTablaHTML() {
    return `<thead><tr>${COLUMNAS_TABLA
        .map(col => `<th>${col.titulo}</th>`).join('')}</tr></thead>`;
}

/* Markup de TODAS las hojas de la tabla. Lo comparten la vista previa y el PDF
   tal cual: es la garantía de que lo que se ve es lo que se imprime. */
function construirPaginasTablaHTML(datos) {
    const {
        nombrePiso, fecha, marcaPropuesta, totalEquipos, totalIdentificadores,
        filasTablaHTML, clientesHTML, rolesHTML, zonasLibresHTML, plan
    } = datos;

    const { escala, hojas } = plan;

    const colgroup = colgroupTablaHTML();
    const thead = theadTablaHTML();

    /* El tamaño de fila se aplica sólo a la tabla: el resto de la hoja conserva
       la tipografía del documento. */
    const estilo = `
                .tabla-equipos { font-size: ${escala.fuente}; }
                .tabla-equipos thead th { padding: ${escala.padHead}px 6px; }
                .tabla-equipos tbody td { padding: ${escala.padFila}px 6px; }`;

    const html = hojas.map((hoja, indice) => {
        const cuerpo = hoja.filas > 0
            ? filasTablaHTML.slice(hoja.inicio, hoja.inicio + hoja.filas).join('')
            : `<tr><td class="tabla-vacia" colspan="${COLUMNAS_TABLA.length}">Sin equipos ubicados en el plano</td></tr>`;
        const sufijoHoja = hojas.length > 1 ? ` — hoja ${indice + 1} de ${hojas.length}` : '';

        return `
                        <div class="pagina-tabla" data-hoja-tabla="${indice + 1}">
                            <div class="encabezado">
                                <div class="titulo">
                                    <h1>Tabla de Equipos</h1>
                                    <div class="sub">${nombrePiso} — ${totalEquipos} equipos</div>
                                </div>
                                <div class="meta">
                                    ${marcaPropuesta}
                                    <div><strong>Fecha:</strong> ${fecha}</div>
                                </div>
                            </div>
                            ${hoja.conIdentificadores ? `<div class="seccion-titulo">Identificadores</div>
                            <div class="identificadores">
                                ${clientesHTML}
                                ${rolesHTML}
                                ${zonasLibresHTML}
                            </div>` : ''}
                            <div class="seccion-titulo">Equipos (${totalEquipos})${sufijoHoja}</div>
                            <table class="tabla-equipos">
                                ${colgroup}
                                ${thead}
                                <tbody>${cuerpo}</tbody>
                            </table>
                        </div>`;
    }).join('');

    return { html, estilo, hojas: hojas.length };
}

/* HTML de las etiquetas de zona libre en la versión IMPRESA.
   Se posicionan con el mismo origen y las mismas medidas que las celdas
   (desplazadas por el padding de la cuadrícula), así lo que se ve en pantalla y
   lo que sale en el PDF quedan idénticos. */
function etiquetasZonasLibresHTML(bloques, GRID_PADDING) {
    if (!Array.isArray(bloques) || !bloques.length) return '';
    const escapar = texto => String(texto).replace(/[&<>"]/g, caracter => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'
    })[caracter]);

    return bloques.map(b => `
                                    <div class="etiqueta-zona-libre-print" style="left:${b.x + GRID_PADDING}px;top:${b.y + GRID_PADDING}px;width:${b.ancho}px;height:${b.alto}px;font-size:${b.fontSize}px;--zona-color:${b.color};--zona-texto:${b.textoColor};">${escapar(b.texto)}</div>`).join('');
}

/* Reglas de la etiqueta impresa. Van dentro del HTML generado (y no en una hoja
   externa) porque el PDF no carga las hojas de la app: así la vista previa y el
   documento salen con el mismo estilo garantizado. */
function cssEtiquetasZonasLibres() {
    return `
                .etiqueta-zona-libre-print {
                    position: absolute;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 0 2px;
                    box-sizing: border-box;
                    overflow: hidden;
                    background: var(--zona-color, #e2e8f0);
                    color: var(--zona-texto, #1f2937);
                    border-radius: 3px;
                    font-weight: 700;
                    line-height: 1.15;
                    letter-spacing: .02em;
                    text-align: center;
                    /* El tamaño ya se ajustó para que el texto quepa: no conviene
                       partir palabras ni meter guiones. */
                    word-break: normal;
                    overflow-wrap: normal;
                    hyphens: none;
                    pointer-events: none;
                    z-index: 3;
                }`;
}

function generarHTMLVistaPrevia(panel, opcionesVisor) {
    /* embebido: el documento se muestra dentro de la app (iframe del modo
       visualización). El contenido es idéntico; sólo se añaden las pestañas
       Plano / Tabla de equipos, porque en el visor cada hoja ocupa el ancho
       completo y no tiene sentido apilarlas. */
    const embebido = Boolean(opcionesVisor && opcionesVisor.embebido);
    const piso = pisos.find(p => Number(p.IdPiso) === Number(panel.idPiso));
    const nombrePiso = piso ? piso.Nombre : '';
    const fecha = new Date().toLocaleString('es-MX');
    const marcaPropuesta = obtenerMarcaPropuesta(panel, 'preview');

    const layout = calcularLayoutPlano(panel);
    const bloques = construirBloquesPlano(panel, layout);

    const {
        cols, filas, GAP, GRID_PADDING, CELL_W, CELL_H,
        FONT_HOST, FONT_IP, orientacionPagina, hojaAncho, hojaAlto
    } = layout;
    /* La tabla vive en su propia hoja apaisada y se pagina en hojas exactas. */
    const planTabla = planificarTablaEquipos(bloques.totalEquipos, bloques.totalIdentificadores);
    /* La vista previa usa TAL CUAL el CSS del PDF: es la única forma de que la
       pantalla y el documento no diverjan (antes enlazaba
       ../css/planorenderer.css, que no resuelve desde la ventana emergente
       about:blank: los datos se veían pero la hoja salía sin estilos). */
    const cssFinal = CSS_PDF.replace('var(--pdf-orientation, landscape)', orientacionPagina);
    const {
        celdasHTML, bordesEquipoHTML, etiquetasEquipoHTML,
        celdasAngostas, bandaCliente, altoBanda, filasTablaHTML, rolesHTML,
        clientesHTML, zonasLibresHTML, zonasLibresBloques, totalEquipos,
        totalIdentificadores
    } = bloques;

    const etiquetasZonasHTML = etiquetasZonasLibresHTML(zonasLibresBloques, GRID_PADDING);

    /* Mismas hojas de tabla que el PDF: el markup lo genera el helper
       compartido, así lo que se ve aquí es exactamente lo que se imprime. */
    const tabla = construirPaginasTablaHTML({
        nombrePiso, fecha, marcaPropuesta, totalEquipos, totalIdentificadores,
        filasTablaHTML, clientesHTML, rolesHTML, zonasLibresHTML, plan: planTabla
    });

    /* El documento ya no tiene un ancho único: el plano puede ser A3 vertical y
       la tabla A3 apaisada. El visor se dimensiona con la hoja más ancha y cada
       hoja se centra por su cuenta. */
    const anchoDoc = Math.max(hojaAncho, HOJA_TABLA.ancho);
    const altoDoc  = Math.max(hojaAlto, HOJA_TABLA.alto);

    /* Pestañas del modo visualización: el plano y la hoja de la tabla tienen
       tamaños distintos, así que dentro de la app se ven de una en una. El
       documento (contenido, medidas y estilos) es el mismo del PDF. */
    /* Búsqueda de la tabla. En la vista previa en ventana flota sobre el
       documento; en el visor se coloca en la misma franja que las pestañas
       (una sola fila de herramientas, no dos pastillas sueltas). */
    const busquedaTablaHTML = `
            <div class="barra-busqueda-tabla" id="barra-busqueda-tabla">
                <input type="search" id="buscar-tabla" placeholder="Buscar en la tabla: hostname, IP, cliente…"
                       autocomplete="off" spellcheck="false">
                <span class="contador" id="buscar-contador"></span>
                <button type="button" id="buscar-limpiar" title="Limpiar la búsqueda">Limpiar</button>
            </div>`;

    const pestanasHTML = embebido ? `
            <div class="barra-documento">
                <div class="pestanas-documento" role="tablist" aria-label="Hojas del documento">
                    <button type="button" class="pestana-documento activa" data-vista="plano"
                            role="tab" aria-selected="true">Plano</button>
                    <button type="button" class="pestana-documento" data-vista="tabla"
                            role="tab" aria-selected="false">Tabla de equipos
                        <span class="pestana-conteo">(${totalEquipos})</span></button>
                </div>
                ${busquedaTablaHTML}
            </div>` : '';

    const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>Vista previa — ${nombrePiso || 'Plano'}</title>

            <!-- 1) Las MISMAS reglas que el documento (CSS_PDF). El PDF no carga
                    hojas externas; la vista previa tampoco debe hacerlo. -->
            <style>${cssFinal}</style>

            <!-- 2) Cáscara de la vista previa: fondo, sombras y controles de zoom. -->
            <style>
                html,
                body.vista-previa-body {
                    width: 100%;
                    height: 100%;
                    overflow: hidden;
                    background: #eef2f7;
                }
                .zoom-scroll-area {
                    position: fixed;
                    inset: 0;
                    overflow: auto;
                    padding: 24px;
                    background: #eef2f7;
                }
                /* El script le fija el ancho y el alto YA escalados: así el área
                   de scroll y el centrado (margin auto) son correctos con
                   cualquier zoom, igual que en el documento. */
                .zoom-center {
                    margin: 0 auto;
                }
                #pdf-zoom-target {
                    transform-origin: top left;
                    width: ${anchoDoc}px;
                }
                .pagina-plano,
                .pagina-tabla {
                    background: #ffffff;
                    border-radius: 6px;
                    box-shadow: 0 10px 30px rgba(15, 23, 42, .14);
                    /* Cada hoja se centra por su cuenta: el plano puede ser más
                       angosto que la tabla (A3 vertical + tabla apaisada). */
                    margin: 0 auto 20px;
                }

                /* Barra de búsqueda de la tabla (sólo vista previa: no se imprime). */
                .barra-busqueda-tabla {
                    position: fixed;
                    top: 16px;
                    right: 20px;
                    z-index: 99999;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 8px 12px;
                    background: rgba(15, 23, 42, .92);
                    border-radius: 10px;
                    box-shadow: 0 12px 32px rgba(0, 0, 0, .28);
                    color: #e2e8f0;
                    font-size: 12px;
                    font-weight: 600;
                }
                .barra-busqueda-tabla input {
                    width: 260px;
                    padding: 6px 10px;
                    border: 1px solid #334155;
                    border-radius: 7px;
                    background: #0f172a;
                    color: #f8fafc;
                    font-family: inherit;
                    font-size: 12px;
                    outline: none;
                }
                .barra-busqueda-tabla input:focus { border-color: #38bdf8; }
                .barra-busqueda-tabla .contador {
                    font-variant-numeric: tabular-nums;
                    color: #94a3b8;
                    min-width: 54px;
                    text-align: right;
                }
                .barra-busqueda-tabla button {
                    padding: 5px 9px;
                    border: 1px solid #334155;
                    border-radius: 7px;
                    background: #1e293b;
                    color: #e2e8f0;
                    font-family: inherit;
                    font-size: 11px;
                    font-weight: 700;
                    cursor: pointer;
                }
                .barra-busqueda-tabla button:hover { background: #334155; }

                @media print {
                    .barra-documento,
                    .barra-busqueda-tabla,
                    .pestanas-documento,
                    .zoom-indicador,
                    .zoom-hint { display: none !important; }
                }

                /* Pestañas Plano / Tabla de equipos: sólo en el visor embebido
                   (dentro de la app la hoja ocupa todo el ancho, así que cada
                   una se muestra por separado). Pestañas y búsqueda forman UNA
                   sola franja de herramientas de ancho completo pegada al
                   borde superior: así no tapan la hoja, no se solapan entre sí
                   y no quedan como dos pastillas flotantes. */
                .barra-documento {
                    position: fixed;
                    inset: 0 0 auto 0;
                    z-index: 99999;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 16px;
                    height: 54px;
                    padding: 0 18px;
                    background: #ffffff;
                    border-bottom: 1px solid #dbe3ef;
                    box-shadow: 0 1px 2px rgba(15, 23, 42, .06);
                }
                .pestanas-documento {
                    display: flex;
                    flex: 0 1 auto;
                    gap: 4px;
                    min-width: 0;
                }
                .pestana-documento {
                    padding: 7px 14px;
                    border: 1px solid transparent;
                    border-radius: 8px;
                    background: transparent;
                    color: #475569;
                    font-family: inherit;
                    font-size: 12px;
                    font-weight: 700;
                    letter-spacing: .02em;
                    white-space: nowrap;
                    cursor: pointer;
                }
                .pestana-documento:hover { background: #eef2f7; color: #0f172a; }
                .pestana-documento.activa { background: #dbeafe; border-color: #bfdbfe; color: #1d4ed8; }
                .pestana-documento:focus-visible { outline: 2px solid #2563eb; outline-offset: 1px; }
                .pestana-documento .pestana-conteo { font-weight: 600; opacity: .72; }

                /* La búsqueda vive en la franja del visor: fondo blanco, mismo
                   lenguaje visual que la barra de la aplicación. */
                body.vista-previa-embebida .barra-busqueda-tabla {
                    position: static;
                    padding: 0;
                    background: transparent;
                    box-shadow: none;
                    border-radius: 0;
                    color: #475569;
                }
                body.vista-previa-embebida .barra-busqueda-tabla input {
                    width: 300px;
                    max-width: 42vw;
                    border: 1px solid #cbd5e1;
                    background: #f8fafc;
                    color: #0f172a;
                }
                body.vista-previa-embebida .barra-busqueda-tabla input::placeholder { color: #94a3b8; }
                body.vista-previa-embebida .barra-busqueda-tabla input:focus {
                    border-color: #2563eb;
                    background: #fff;
                }
                body.vista-previa-embebida .barra-busqueda-tabla .contador { color: #64748b; }
                body.vista-previa-embebida .barra-busqueda-tabla button {
                    border: 1px solid #cbd5e1;
                    background: #fff;
                    color: #334155;
                }
                body.vista-previa-embebida .barra-busqueda-tabla button:hover { background: #f1f5f9; }

                /* La franja es fija: el área de scroll deja su hueco (54 + 24). */
                body.vista-previa-embebida .zoom-scroll-area { padding-top: 78px; }
                /* Con pestañas se ve UNA hoja a la vez: dentro de la app cada
                   hoja ocupa el ancho completo, así que apilarlas obligaría a
                   desplazarse en dos direcciones sin aportar nada. */
                body.vista-previa-embebida.vista-plano #paginas-tabla { display: none; }
                body.vista-previa-embebida.vista-tabla .pagina-plano { display: none; }

                .marca-plano-actual {
                    display: inline-block; margin-bottom: 5px; padding: 4px 8px;
                    border: 1px solid #cbd5e1; border-radius: 6px;
                    background: #dbeafe; color: #1d4ed8;
                    font-size: .68rem; font-weight: 800; letter-spacing: .06em;
                }

                /* Indicador de zoom y ayuda (sólo vista previa) */
                .zoom-indicador {
                    position: fixed;
                    bottom: 20px;
                    right: 20px;
                    background: rgba(15, 23, 42, .92);
                    color: #fff;
                    padding: 10px 16px;
                    border-radius: 10px;
                    font-size: 13px;
                    font-weight: 600;
                    letter-spacing: .02em;
                    z-index: 99999;
                    display: none;
                    align-items: center;
                    gap: 8px;
                    box-shadow: 0 12px 32px rgba(0, 0, 0, .4), 0 4px 12px rgba(0, 0, 0, .25);
                    pointer-events: none;
                    user-select: none;
                }
                .zoom-indicador.visible { display: flex; }
                .zoom-indicador .zoom-valor {
                    background: rgba(255, 255, 255, .18);
                    padding: 3px 10px;
                    border-radius: 5px;
                    font-variant-numeric: tabular-nums;
                }
                .zoom-hint {
                    position: fixed;
                    bottom: 20px;
                    left: 20px;
                    background: rgba(15, 23, 42, .82);
                    color: #cbd5e1;
                    padding: 8px 14px;
                    border-radius: 10px;
                    font-size: 12px;
                    font-weight: 500;
                    z-index: 99999;
                    pointer-events: none;
                    user-select: none;
                    box-shadow: 0 8px 24px rgba(0, 0, 0, .25);
                    transition: opacity .6s ease, transform .6s ease;
                }
                .zoom-hint.oculto { opacity: 0; transform: translateY(10px); }
                body.zoom-activo { cursor: zoom-in; }
            </style>

            <!-- 3) Medidas del piso: las mismas que usa el PDF. Cada página toma
                    el tamaño REAL de la hoja para la que se calculó la
                    cuadrícula, así nada se desborda ni se recorta. -->
            <style>
                .grid-plano {
                    grid-template-columns: repeat(${cols}, ${CELL_W}px);
                    grid-template-rows: repeat(${filas}, ${CELL_H}px);
                    gap: ${GAP}px;
                    padding: ${GRID_PADDING}px;
                }
                .celda {
                    width: ${CELL_W}px;
                    height: ${CELL_H}px;
                }
                .celda-hostname { font-size: ${FONT_HOST}rem; }
                .celda-ip       { font-size: ${FONT_IP}rem; }
                ${cssBandasCliente({ bandaCliente, celdasAngostas, altoBanda, CELL_H, FONT_HOST, FONT_IP })}
                ${cssEtiquetasZonasLibres()}
                .pagina-plano { width: ${hojaAncho}px; height: ${hojaAlto}px; }
                /* Hoja de la tabla: el tamaño REAL de su hoja apaisada. Las
                   filas ya vienen repartidas por hoja, así que nunca crece. */
                .pagina-tabla {
                    width: ${HOJA_TABLA.ancho}px;
                    height: ${HOJA_TABLA.alto}px;
                    overflow: hidden;
                }
                ${tabla.estilo}
            </style>
        </head>
        <body class="vista-previa-body${embebido ? ' vista-previa-embebida vista-plano' : ''}">
${pestanasHTML}
            <div class="zoom-scroll-area" id="zoom-scroll-area">
                <div class="zoom-center" id="zoom-center">
                    <div id="pdf-zoom-target">

                        <div class="pagina-plano">
                            <div class="encabezado">
                                <div class="titulo">
                                    <h1>Plano de Equipos</h1>
                                    <div class="sub">${nombrePiso}</div>
                                </div>
                                <div class="meta">
                                    ${marcaPropuesta}
                                    <div><strong>Fecha:</strong> ${fecha}</div>
                                    <div><strong>Total equipos:</strong> ${totalEquipos}</div>
                                    <div><strong>Dimensiones:</strong> ${cols} × ${filas}</div>
                                </div>
                            </div>

                            <div class="plano-wrap">
                                <div class="grid-plano">
                                    ${celdasHTML}
                                    ${bordesEquipoHTML}
                                    ${etiquetasEquipoHTML}
                                    ${etiquetasZonasHTML}
                                </div>
                            </div>
                        </div>

                        <!-- Las hojas de la tabla se repaginan aquí mismo al
                             buscar: arrancan idénticas al PDF y, mientras hay
                             búsqueda, sólo se dibujan las hojas necesarias. -->
                        <div id="paginas-tabla">${tabla.html}</div>

                    </div>
                </div>
            </div>

            <!-- Búsqueda en la tabla. Filtra en el propio documento (las filas ya
                 están en pantalla): no hay viaje a la base, es instantáneo.
                 No se imprime: es una ayuda de la vista previa. En el visor ya
                 se dibujó dentro de la franja de herramientas de arriba. -->
            ${embebido ? '' : busquedaTablaHTML}

            <div class="zoom-indicador" id="zoom-indicador">
                Zoom: <span class="zoom-valor" id="zoom-valor">100%</span>
            </div>

            <div class="zoom-hint" id="zoom-hint">
                Ctrl + rueda del ratón para hacer zoom · Ctrl + 0 para ajustar a la ventana
            </div>

            <script>
            (function() {
                const MIN_ZOOM = 0.2, MAX_ZOOM = 4, PASO = 0.1;
                /* Medidas del documento: la hoja MÁS ANCHA y la MÁS ALTA. El
                   plano puede ser A3 vertical y la tabla apaisada, así que el
                   zoom de arranque se calcula con la que manda (la tabla) para
                   que nada quede recortado en pantalla. */
                /* Medidas del documento. Sin pestañas se usa la hoja MÁS ANCHA y
                   la MÁS ALTA (el plano puede ser A3 vertical y la tabla
                   apaisada). Con pestañas manda la hoja visible, así cada una
                   se ajusta sola a la ventana. */
                const ANCHO_DOC = ${anchoDoc}, ALTO_DOC = ${altoDoc};
                const ANCHO_PLANO = ${hojaAncho}, ALTO_PLANO = ${hojaAlto};
                const ANCHO_TABLA = ${HOJA_TABLA.ancho}, ALTO_TABLA = ${HOJA_TABLA.alto};
                const MODO_PESTANAS = ${embebido ? 'true' : 'false'};
                let vistaActiva = 'plano';

                function medidasVista() {
                    if (!MODO_PESTANAS) return { ancho: ANCHO_DOC, alto: ALTO_DOC };
                    return vistaActiva === 'tabla'
                        ? { ancho: ANCHO_TABLA, alto: ALTO_TABLA }
                        : { ancho: ANCHO_PLANO, alto: ALTO_PLANO };
                }
                const scrollArea = document.getElementById('zoom-scroll-area');
                const centro     = document.getElementById('zoom-center');
                const target     = document.getElementById('pdf-zoom-target');
                const indicador  = document.getElementById('zoom-indicador');
                const valorTxt   = document.getElementById('zoom-valor');
                const hint       = document.getElementById('zoom-hint');
                let ocultarTimer = null, hintTimer = null;
                let zoom = 1;
                /* Mientras nadie mueva el zoom, la hoja se mantiene ajustada a la
                   ventana (el documento se adapta igual al imprimirse). */
                let sigueVentana = true;

                function ajusteAVentana() {
                    /* El área útil es el alto/ancho MENOS su propio relleno: en
                       el visor la franja de herramientas ya ocupa la parte de
                       arriba, así que restar un margen fijo dejaba la hoja más
                       alta que el hueco y aparecía la barra de desplazamiento. */
                    const estilo = getComputedStyle(scrollArea);
                    const rellenoX = (parseFloat(estilo.paddingLeft) || 0) + (parseFloat(estilo.paddingRight) || 0);
                    const rellenoY = (parseFloat(estilo.paddingTop) || 0) + (parseFloat(estilo.paddingBottom) || 0);
                    const ancho = Math.max(240, scrollArea.clientWidth - rellenoX);
                    const alto  = Math.max(240, scrollArea.clientHeight - rellenoY);
                    /* Se ajusta a la hoja VISIBLE: con pestañas, el plano y la
                       tabla tienen tamaños distintos y cada uno debe caber. */
                    const medidas = medidasVista();
                    const escala = Math.min(ancho / medidas.ancho, alto / medidas.alto, 1);
                    return Math.max(MIN_ZOOM, escala);
                }

                function aplicarZoom(avisar) {
                    const medidas = medidasVista();
                    target.style.transform = 'scale(' + zoom + ')';
                    /* El contenedor toma el tamaño YA escalado: así el área de
                       scroll y el centrado siguen siendo correctos. */
                    centro.style.width  = Math.round(medidas.ancho * zoom) + 'px';
                    centro.style.height = Math.round(target.offsetHeight * zoom) + 'px';
                    valorTxt.textContent = Math.round(zoom * 100) + '%';

                    if (avisar !== false) {
                        indicador.classList.add('visible');
                        clearTimeout(ocultarTimer);
                        ocultarTimer = setTimeout(() => indicador.classList.remove('visible'), 1200);
                        if (hint) {
                            hint.classList.remove('oculto');
                            clearTimeout(hintTimer);
                            hintTimer = setTimeout(() => hint.classList.add('oculto'), 2500);
                        }
                    }
                }

                function ajustarALaVentana() {
                    sigueVentana = true;
                    zoom = ajusteAVentana();
                    aplicarZoom();
                    scrollArea.scrollTo(0, 0);
                }

                /* =====================================================
                   PESTAÑAS PLANO / TABLA (sólo modo visualización)
                   Cada pestaña muestra su hoja y reajusta el zoom a ella:
                   el plano puede ser A3 vertical y la tabla apaisada, así que
                   una misma escala no serviría para ambas.
                   ===================================================== */
                const pestanas = Array.prototype.slice.call(
                    document.querySelectorAll('.pestana-documento')
                );

                function setVista(vista, opciones) {
                    const nueva = vista === 'tabla' ? 'tabla' : 'plano';
                    if (!MODO_PESTANAS && nueva === 'tabla') return false;
                    vistaActiva = nueva;
                    document.body.classList.toggle('vista-plano', nueva === 'plano');
                    document.body.classList.toggle('vista-tabla', nueva === 'tabla');
                    pestanas.forEach(function(boton) {
                        const activa = boton.getAttribute('data-vista') === nueva;
                        boton.classList.toggle('activa', activa);
                        boton.setAttribute('aria-selected', activa ? 'true' : 'false');
                        boton.tabIndex = activa ? 0 : -1;
                    });
                    sigueVentana = true;
                    zoom = ajusteAVentana();
                    aplicarZoom(false);
                    scrollArea.scrollTo(0, 0);
                    if (opciones && opciones.enfocar) {
                        /* Se busca el input en el DOM (y no por la variable del
                           cierre) para no depender del orden de declaración. */
                        const caja = document.getElementById('buscar-tabla');
                        if (caja) { try { caja.focus(); } catch (e) { /* sin foco */ } }
                    }
                    return true;
                }

                pestanas.forEach(function(boton) {
                    boton.addEventListener('click', function() {
                        const destino = boton.getAttribute('data-vista');
                        setVista(destino, { enfocar: destino === 'tabla' });
                    });
                });

                zoom = ajusteAVentana();
                aplicarZoom(false);

                if (hint) setTimeout(() => hint.classList.add('oculto'), 5000);

                document.addEventListener('wheel', function(ev) {
                    if (!ev.ctrlKey && !ev.metaKey) return;
                    ev.preventDefault();
                    sigueVentana = false;
                    const delta = ev.deltaY > 0 ? -PASO : PASO;
                    zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom + delta));
                    aplicarZoom();
                }, { passive: false });

                document.addEventListener('keydown', function(ev) {
                    if (!ev.ctrlKey && !ev.metaKey) return;
                    if (ev.key === '0') { ev.preventDefault(); ajustarALaVentana(); return; }
                    if (ev.key === '+' || ev.key === '=' || ev.key === 'Add') {
                        ev.preventDefault();
                        sigueVentana = false;
                        zoom = Math.min(MAX_ZOOM, zoom + PASO);
                        aplicarZoom();
                        return;
                    }
                    if (ev.key === '-' || ev.key === 'Subtract') {
                        ev.preventDefault();
                        sigueVentana = false;
                        zoom = Math.max(MIN_ZOOM, zoom - PASO);
                        aplicarZoom();
                        return;
                    }
                });

                document.addEventListener('keydown', function(ev) {
                    if (ev.ctrlKey || ev.metaKey) document.body.classList.add('zoom-activo');
                });
                document.addEventListener('keyup', function(ev) {
                    if (!ev.ctrlKey && !ev.metaKey) document.body.classList.remove('zoom-activo');
                });
                window.addEventListener('blur', function() { document.body.classList.remove('zoom-activo'); });

                window.addEventListener('resize', function() {
                    if (!sigueVentana) { aplicarZoom(false); return; }
                    zoom = ajusteAVentana();
                    aplicarZoom(false);
                });

                /* Con las fuentes ya cargadas el alto real de la hoja puede
                   cambiar unos píxeles: se recalcula el contenedor escalado. */
                window.addEventListener('load', function() { aplicarZoom(false); });

                /* =====================================================
                   DATOS PARA REPAGINAR LA TABLA AL BUSCAR
                   Las filas ya vienen del documento (no hay viaje a la base).
                   Con estas medidas la vista previa vuelve a repartir las
                   coincidencias en hojas EXACTAS, con la misma escala de fila y
                   los mismos anchos que usa el PDF: nunca queda una hoja a
                   medias ni una fila cortada.
                   ===================================================== */
                const CFG_TABLA = ${jsonParaScript({
                    filas: filasTablaHTML,
                    colgroup: colgroupTablaHTML(),
                    thead: theadTablaHTML(),
                    ids: `${clientesHTML}${rolesHTML}${zonasLibresHTML}`,
                    columnas: COLUMNAS_TABLA.length,
                    cabenPrimera: planTabla.cabenPrimera,
                    cabenResto: planTabla.cabenResto,
                    totalEquipos,
                    nombrePiso,
                    fecha,
                    marcaPropuesta
                })};

                /* =====================================================
                   BÚSQUEDA EN LA TABLA
                   Las filas ya están en el documento, así que el filtro es
                   local e instantáneo: no se consulta la base ni se vuelve a
                   generar nada. Se comparan los datos normalizados (sin acentos
                   ni mayúsculas) de la fila completa, así sirve igual para
                   hostname, IP, cliente, rol, dominio o usuario.
                   ===================================================== */
                const entrada  = document.getElementById('buscar-tabla');
                const contador = document.getElementById('buscar-contador');
                const limpiar  = document.getElementById('buscar-limpiar');

                /* Contenedor de las hojas de la tabla. Se guarda el markup
                   original (idéntico al PDF) para restaurarlo al vaciar la
                   búsqueda sin regenerar el documento. */
                const paginas = document.getElementById('paginas-tabla');
                const htmlOriginal = paginas ? paginas.innerHTML : '';

                function normalizar(texto) {
                    return String(texto == null ? '' : texto)
                        .toLowerCase()
                        .normalize('NFD')
                        .replace(/[\\u0300-\\u036f]/g, '');
                }

                /* Texto plano de cada fila, calculado UNA vez: buscar es
                   comparar cadenas, nunca volver a leer el DOM entero. */
                const medidor = document.createElement('tbody');
                const filasTablaDoc = (CFG_TABLA.filas || []).map(function(html) {
                    medidor.innerHTML = html;
                    return { html: html, texto: normalizar(medidor.textContent) };
                });

                /* Reparte n filas en hojas con las MISMAS medidas que el
                   documento: la primera lleva la rejilla de identificadores
                   (ocupa alto), las demás no. */
                function paginarFilas(total) {
                    if (total === 0) return [{ inicio: 0, filas: 0, conIds: true }];
                    const hojas = [];
                    let inicio = 0;
                    while (inicio < total) {
                        const maximo = hojas.length === 0
                            ? CFG_TABLA.cabenPrimera
                            : CFG_TABLA.cabenResto;
                        const filas = Math.min(maximo, total - inicio);
                        hojas.push({ inicio: inicio, filas: filas, conIds: hojas.length === 0 });
                        inicio += filas;
                    }
                    return hojas;
                }

                /* Una hoja de tabla con el mismo cromo que la del documento. */
                function hojaTablaHTML(opciones) {
                    const sufijo = opciones.totalHojas > 1
                        ? ' — hoja ' + (opciones.indice + 1) + ' de ' + opciones.totalHojas
                        : '';
                    const identificadores = opciones.mostrarIds
                        ? '<div class="seccion-titulo">Identificadores</div>' +
                          '<div class="identificadores">' + CFG_TABLA.ids + '</div>'
                        : '';
                    return '<div class="pagina-tabla" data-hoja-tabla="' + (opciones.indice + 1) + '">' +
                            '<div class="encabezado">' +
                                '<div class="titulo">' +
                                    '<h1>Tabla de Equipos</h1>' +
                                    '<div class="sub">' + opciones.subtitulo + '</div>' +
                                '</div>' +
                                '<div class="meta">' + CFG_TABLA.marcaPropuesta +
                                    '<div><strong>Fecha:</strong> ' + CFG_TABLA.fecha + '</div>' +
                                '</div>' +
                            '</div>' +
                            identificadores +
                            '<div class="seccion-titulo">Equipos (' + opciones.conteo + ')' + sufijo + '</div>' +
                            '<table class="tabla-equipos">' +
                                CFG_TABLA.colgroup +
                                CFG_TABLA.thead +
                                '<tbody>' + opciones.cuerpo + '</tbody>' +
                            '</table>' +
                        '</div>';
                }

                /* Vuelve a dibujar SÓLO las hojas que necesitan las
                   coincidencias: la tabla se limpia sola, sin páginas en blanco
                   ni huecos, y sin cortar ninguna fila. */
                function repaginarTabla(coincidencias) {
                    const total = coincidencias.length;
                    const hojas = paginarFilas(total);
                    const subtitulo = CFG_TABLA.nombrePiso + ' — ' + (
                        total === CFG_TABLA.totalEquipos
                            ? total + ' equipos'
                            : total + ' de ' + CFG_TABLA.totalEquipos + ' equipos'
                    );
                    const conteo = total === CFG_TABLA.totalEquipos
                        ? String(total)
                        : total + ' de ' + CFG_TABLA.totalEquipos;

                    let html = '';
                    hojas.forEach(function(hoja, indice) {
                        let cuerpo;
                        if (hoja.filas > 0) {
                            cuerpo = coincidencias
                                .slice(hoja.inicio, hoja.inicio + hoja.filas)
                                .map(function(fila) { return fila.html; })
                                .join('');
                        } else {
                            cuerpo = '<tr><td class="tabla-vacia" colspan="' + CFG_TABLA.columnas + '">' +
                                (CFG_TABLA.totalEquipos > 0
                                    ? 'Ningún equipo coincide con la búsqueda'
                                    : 'Sin equipos ubicados en el plano') +
                                '</td></tr>';
                        }
                        html += hojaTablaHTML({
                            indice: indice,
                            totalHojas: hojas.length,
                            mostrarIds: hoja.conIds,
                            cuerpo: cuerpo,
                            subtitulo: subtitulo,
                            conteo: conteo
                        });
                    });

                    paginas.innerHTML = html;
                }

                let buscando = false;

                function filtrarTabla() {
                    if (!paginas) return;
                    const consulta = normalizar(entrada ? entrada.value.trim() : '');

                    if (!consulta) {
                        /* Sin búsqueda se restaura el documento tal cual se
                           imprime: mismas hojas que el PDF. */
                        if (buscando) paginas.innerHTML = htmlOriginal;
                        buscando = false;
                        if (contador) contador.textContent = '';
                        aplicarZoom(false);
                        return;
                    }

                    const coincidencias = filasTablaDoc.filter(function(fila) {
                        return fila.texto.indexOf(consulta) !== -1;
                    });

                    /* Si se busca desde la pestaña Plano, se salta a la de la
                       tabla: es donde aparecen los resultados. */
                    if (MODO_PESTANAS && vistaActiva !== 'tabla') setVista('tabla');

                    repaginarTabla(coincidencias);

                    if (contador) {
                        contador.textContent = coincidencias.length === 0
                            ? 'Sin resultados'
                            : coincidencias.length + ' de ' + filasTablaDoc.length;
                    }

                    /* Sin pestañas (vista previa en ventana) el documento se
                       desplaza hasta la primera hoja de la tabla. */
                    if (!MODO_PESTANAS && !buscando) {
                        const destino = (paginas.offsetTop - 16) * zoom;
                        scrollArea.scrollTo(0, Math.max(0, destino));
                    }
                    buscando = true;

                    /* Cambió el número de hojas (y con ello el alto real del
                       documento): hay que reajustar el contenedor escalado. */
                    aplicarZoom(false);
                }

                if (entrada) {
                    entrada.addEventListener('input', filtrarTabla);
                    entrada.addEventListener('keydown', function(ev) {
                        if (ev.key === 'Escape') {
                            ev.preventDefault();
                            entrada.value = '';
                            filtrarTabla();
                        }
                    });
                }
                if (limpiar) {
                    limpiar.addEventListener('click', function() {
                        if (entrada) { entrada.value = ''; entrada.focus(); }
                        filtrarTabla();
                    });
                }

                /* Esc dentro del visor cierra el modo visualización: los
                   atajos del iframe no llegan solos a la ventana de la app.
                   Si el foco está en la búsqueda, Esc sólo la limpia (ese
                   manejador ya marcó el evento como atendido). */
                document.addEventListener('keydown', function(ev) {
                    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
                    if (window.parent && window.parent !== window) {
                        window.parent.postMessage({ tipo: 'plano-visor:cerrar' }, '*');
                    }
                });
            })();
            <\/script>
        </body>
        </html>
    `;

    const nombreArchivo = `Plano-${nombrePiso || 'Piso'}-${Date.now()}.pdf`;
    return { html, nombreArchivo };
}

function generarHTMLParaPDF(panel) {
    const piso = pisos.find(p => Number(p.IdPiso) === Number(panel.idPiso));
    const nombrePiso = piso ? piso.Nombre : '';
    const fecha = new Date().toLocaleString('es-MX');
    const marcaPropuesta = obtenerMarcaPropuesta(panel, 'documento');

    const layout = calcularLayoutPlano(panel);
    const bloques = construirBloquesPlano(panel, layout);

    const {
        cols, filas, GAP, GRID_PADDING, CELL_W, CELL_H,
        FONT_HOST, FONT_IP, orientacionPagina
    } = layout;
    const {
        celdasHTML, bordesEquipoHTML, etiquetasEquipoHTML,
        celdasAngostas, bandaCliente, altoBanda, filasTablaHTML, rolesHTML,
        clientesHTML, zonasLibresHTML, zonasLibresBloques, totalEquipos,
        totalIdentificadores
    } = bloques;

    const etiquetasZonasHTML = etiquetasZonasLibresHTML(zonasLibresBloques, GRID_PADDING);

    /* Mismas hojas de tabla que la vista previa (helper compartido): la tabla
       va en hojas apaisadas y ninguna fila se parte entre dos páginas. */
    const planTabla = planificarTablaEquipos(totalEquipos, totalIdentificadores);
    const tabla = construirPaginasTablaHTML({
        nombrePiso, fecha, marcaPropuesta, totalEquipos, totalIdentificadores,
        filasTablaHTML, clientesHTML, rolesHTML, zonasLibresHTML, plan: planTabla
    });

    const cssFinal = CSS_PDF.replace('var(--pdf-orientation, landscape)', orientacionPagina);

    const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>PDF — ${nombrePiso || 'Plano'}</title>
            <style>${cssFinal}</style>
            <style>
                .grid-plano {
                    grid-template-columns: repeat(${cols}, ${CELL_W}px);
                    grid-template-rows: repeat(${filas}, ${CELL_H}px);
                    gap: ${GAP}px;
                    padding: ${GRID_PADDING}px;
                }
                .celda {
                    width: ${CELL_W}px;
                    height: ${CELL_H}px;
                }
                .celda-hostname { font-size: ${FONT_HOST}rem; }
                .celda-ip       { font-size: ${FONT_IP}rem; }
                ${cssBandasCliente({ bandaCliente, celdasAngostas, altoBanda, CELL_H, FONT_HOST, FONT_IP })}
                ${cssEtiquetasZonasLibres()}
                ${tabla.estilo}
            </style>
        </head>
        <body>

            <div class="pagina-plano">
                <div class="encabezado">
                    <div class="titulo">
                        <h1>Plano de Equipos</h1>
                        <div class="sub">${nombrePiso}</div>
                    </div>
                    <div class="meta">
                        ${marcaPropuesta}
                        <div><strong>Fecha:</strong> ${fecha}</div>
                        <div><strong>Total equipos:</strong> ${totalEquipos}</div>
                        <div><strong>Dimensiones:</strong> ${cols} × ${filas}</div>
                    </div>
                </div>

                <div class="plano-wrap">
                    <div class="grid-plano">
                        ${celdasHTML}
                        ${bordesEquipoHTML}
                        ${etiquetasEquipoHTML}
                        ${etiquetasZonasHTML}
                    </div>
                </div>
            </div>

            ${tabla.html}

        </body>
        </html>
    `;

    const prefijoPropuesta = panel.escenarioFuturoId ? 'Propuesta-' : '';
    const nombreArchivo = `${prefijoPropuesta}Plano-Documentado-${nombrePiso || 'Piso'}-${Date.now()}.pdf`;
    return { html, nombreArchivo, orientacion: orientacionPagina };
}

function obtenerMarcaPropuesta(panel, tipo) {
    if (!panel?.escenarioFuturoId) {
        return tipo === 'preview' ? '<div class="marca-plano-actual">PLANO ACTUAL</div>' : '';
    }
    const escenario = (panel.escenariosFuturos || []).find(
        item => Number(item.IdEscenarioFuturo) === Number(panel.escenarioFuturoId)
    );
    const nombre = escenario?.Nombre || 'Escenario futuro';
    const nombreSeguro = String(nombre).replace(/[&<>"']/g, caracter => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[caracter]);
    const etiqueta = tipo === 'documento' ? 'DOCUMENTO · PROPUESTA FUTURA' : 'VISTA PREVIA · PROPUESTA FUTURA';
    return `<div class="marca-propuesta">${etiqueta}<small>${nombreSeguro}</small></div>`;
}

/* =========================================================
   ATAJOS: ENTER guarda la zona libre; Escape cancela el modo activo
   ========================================================= */
document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
        const hayModoActivo = modoZonaLibre || modoEdicion;
        if (!hayModoActivo) return;
        if (modalZonaLibreAceptar.disabled || edGuardando) return;

        ev.preventDefault();
        if (modalZonaLibre.style.display === 'flex') modalZonaLibreCancelar.click();
        if (modalEditarEquipo.style.display === 'flex') cerrarModalEditarEquipo();

        modoZonaLibre = false;
        modoEdicion = false;
        celdasLibresSeleccionadas = [];
        [gridIzq, gridDer].forEach(grid => {
            if (grid) grid.classList.remove('modo-zona-libre');
        });
        actualizarBotonesModo();
        renderGridPanel(panelIzq);
        renderGridPanel(panelDer);
        return;
    }

    if (ev.key !== 'Enter') return;

    /* Los modales de nombre son <div>, no <form>: sin esto, escribir "MESA 1"
       y pulsar Enter no hacía nada y obligaba a buscar el botón Guardar. */
    if (modalZonaLibre.style.display === 'flex' && !modalZonaLibreAceptar.disabled) {
        ev.preventDefault();
        modalZonaLibreAceptar.click();
        return;
    }

    /* Con el foco en otro campo (buscador lateral, filas/columnas) Enter es del
       campo, no un atajo del plano. */
    const enfocado = document.activeElement;
    if (enfocado && (
        enfocado.tagName === 'INPUT' ||
        enfocado.tagName === 'TEXTAREA' ||
        enfocado.tagName === 'SELECT' ||
        enfocado.isContentEditable
    )) return;

    if (modoZonaLibre && celdasLibresSeleccionadas.length > 0 && !guardandoZonaLibre) {
        ev.preventDefault();
        abrirModalZonaLibre();
        return;
    }
});

/* =========================================================
   ATAJOS: Escape cierra SIEMPRE el modal abierto
   El atajo anterior solo responde cuando hay un modo activo (Zona Libre o
   Edición). Los modales que se abren desde el panel lateral —confirmación,
   mover entre pisos, nombre de la zona— quedaban sin salida con Escape.
   Se cierran en el mismo orden de apilado en que se muestran.
   ========================================================= */
document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    /* Un diálogo de SweetAlert abierto manda: su Escape no debe cerrar además
       el modal que está detrás. */
    if (document.querySelector('.swal2-container')) return;
    /* Con un modo activo (Zona Libre / Edición) el Escape ya lo cancela el
       atajo de arriba: aquí no se cierra nada más para no hacer dos cosas. */
    if (modoZonaLibre || modoEdicion) return;

    if (modalZonaLibre.style.display === 'flex') {
        if (modalZonaLibreAceptar.disabled) return;
        ev.preventDefault();
        modalZonaLibreCancelar.click();
        return;
    }
    if (modalMover && modalMover.style.display === 'flex') {
        ev.preventDefault();
        moverCancelar.click();
        return;
    }
    if (modal.style.display === 'flex') {
        ev.preventDefault();
        modalCancelar.click();
        return;
    }
    if (panelLateral?.classList.contains('abierto')) {
        ev.preventDefault();
        cerrarLateral();
    }
});

/* =========================================================
   LEYENDA DE ROLES
   El color de cada punto sale del catálogo de Roles: primero
   PermisosUI.colorRol() (colores cargados desde `catalogos:colores`) y, si no
   llega, el ColorHex del propio catálogo. Sin colores fijos en el CSS.
   ========================================================= */
function colorDeRol(codigo) {
    const clave = String(codigo || '').trim().toUpperCase();
    const guardado = window.PermisosUI?.colorRol?.(clave) ||
        roles.find(rol => String(rol.Codigo || '').trim().toUpperCase() === clave)?.ColorHex;
    return /^#[0-9A-F]{6}$/i.test(guardado || '') ? guardado : '';
}

/* Dibuja un ítem de la leyenda por cada rol del catálogo (los carga el INICIO
   con roles.listar()), de modo que un rol nuevo aparece sin tocar el HTML.
   Sólo se reconstruye el DOM cuando cambia el conjunto de códigos; el color se
   repinta siempre aparte, porque el catálogo puede cambiar sin cambiar códigos. */
function renderLeyendaRoles() {
    const contenedor = document.getElementById('leyenda-roles');
    if (!contenedor) return;

    const vistos = new Set();
    const items = [];
    (Array.isArray(roles) ? roles : []).forEach(rol => {
        const codigo = String(rol.Codigo || '').trim().toUpperCase();
        if (!codigo || vistos.has(codigo)) return;
        vistos.add(codigo);
        items.push({ codigo, nombre: String(rol.Nombre || '').trim() });
    });
    items.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es'));

    const firma = items.map(item => item.codigo).join('|');
    if (firma !== firmaLeyendaRoles) {
        firmaLeyendaRoles = firma;
        const fragmento = document.createDocumentFragment();
        items.forEach(({ codigo, nombre }) => {
            const item = document.createElement('div');
            item.className = 'leyenda-item';
            item.dataset.rolLeyenda = codigo;
            if (nombre) item.title = `${codigo} — ${nombre}`;

            const punto = document.createElement('span');
            punto.className = 'color-punto';
            const etiqueta = document.createElement('span');
            etiqueta.className = 'codigo';
            etiqueta.textContent = codigo;

            item.append(punto, etiqueta);
            fragmento.append(item);
        });

        /* Se conserva el título "Roles:" que ya está en plano.html. */
        const titulo = contenedor.querySelector('.titulo-leyenda');
        if (titulo) contenedor.replaceChildren(titulo, fragmento);
        else contenedor.replaceChildren(fragmento);
    }

    pintarLeyendaRoles();
}

function pintarLeyendaRoles() {
    document.querySelectorAll('.leyenda-item[data-rol-leyenda]').forEach(item => {
        const color = colorDeRol(item.dataset.rolLeyenda);
        if (color) item.style.setProperty('--rol-color', color);
        else item.style.removeProperty('--rol-color');
    });
}

/* =========================================================
   INICIO
   ========================================================= */
(async () => {
    // 1. INICIALIZAR PERMISOS PRIMERO (Oculta/deshabilita botones)
    if (window.PermisosUI) {
        await window.PermisosUI.init();
    }

    // 2. Cargar el resto de datos
    await cargarClientes();
    roles = await window.api.roles.listar();
    renderLeyendaRoles();
    await cargarPisosPanel(panelIzq, false);
    renderPanelLateral();
    crearTooltip();
    actualizarBotonesModo();

    /* Re-render con debounce: el riel de zonas se mide con el canvas ya
       reposicionado, y no se reconstruye la grilla en cada píxel del arrastre. */
    let temporizadorResize = null;
    window.addEventListener('resize', () => {
        if (temporizadorResize) clearTimeout(temporizadorResize);
        temporizadorResize = setTimeout(() => {
            temporizadorResize = null;
            if (panelIzq.idPiso) renderGridPanel(panelIzq);
            if (panelDer.idPiso && panelDerDiv.style.display !== 'none') renderGridPanel(panelDer);
        }, 140);
    });
})();