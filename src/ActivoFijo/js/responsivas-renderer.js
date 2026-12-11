/* =========================================================
   ACTIVO FIJO — RENDERER DE RESPONSIVAS
   Paleta Azul / Turquesa · Tooltips · Modales sin inputs nativos
   ========================================================= */
const Swal = window.Swal;

/* =========================================================
   ESTADO
   ========================================================= */
let responsivas      = [];
let activosDisp      = [];
let carteras         = [];
let puestos          = [];
let puestosEntrega   = [];
let usuariosEntrega  = [];
let usuariosAsignados = [];
/* Personas del catálogo ya enriquecidas con sus carteras (tabla puente
   ActivoFijoUsuariosCarteras). Es la única fuente del buscador de personas. */
let personas = [];
let personaElegida = null;
/* Últimos valores puestos por el autollenado: si el usuario no los cambió a
   mano, al elegir otra cartera se pueden reemplazar sin pisar su captura. */
let puestoAutollenado = '';
let correoAutollenado = '';
let catalogosResponsiva = {};
let modoEdicion      = false;
let idEditando       = null;
let guardando        = false;
let filtroBusqueda   = '';
let vistaActual      = 'activas';
let filtros          = { idEstatus: '' };
let activoActual     = null;

/* =========================================================
   REFERENCIAS DOM
   ========================================================= */
const tabsVista        = document.getElementById('tabs-vista');
const tablaBody        = document.getElementById('tabla-body');
const formulario       = document.getElementById('formulario');
const mensaje          = document.getElementById('mensaje');
const btnGuardar       = document.getElementById('btn-guardar');
const btnNuevo         = document.getElementById('btn-nuevo');
const sinResultados    = document.getElementById('sin-resultados');
const sinResultadosTxt = document.getElementById('sin-resultados-texto');
const inputBusqueda    = document.getElementById('input-busqueda');
const btnLimpiarBusq   = document.getElementById('btn-limpiar-busqueda');
const btnLimpiarFiltro = document.getElementById('btn-limpiar-filtros');
const btnLimpiarVacio  = document.getElementById('btn-limpiar-busqueda-vacio');
const modal            = document.getElementById('modal-responsiva');
const modalTitulo      = document.getElementById('modal-titulo');
const filtroEstatus    = document.getElementById('filtro-estatus');
const filtroEstatusWrap= document.getElementById('filtro-estatus-wrap');
const cardTabla        = document.getElementById('card-tabla');

/* Paginación de la tabla: sólo se dibujan las filas de la página vigente
   para no volcar cientos de responsivas al DOM. Si el módulo Paginador no
   se cargó, recortar() devuelve la lista completa y nada se rompe. */
const pagResponsivas = window.Paginador
    ? window.Paginador.crear(document.getElementById('paginacion-responsivas'), {
        alCambiar: () => pintarTabla()
    })
    : {
        recortar: lista => lista,
        reiniciar() {},
        mostrar() {},
        contenedor: null
    };


const selActivo        = document.getElementById('activo');
const inpFolio         = document.getElementById('folio');
const inpTipoResp      = document.getElementById('tipo-responsiva');
const inpFechaAsig     = document.getElementById('fecha-asignacion');
const inpFechaDev      = document.getElementById('fecha-devolucion');
const selEstatus       = document.getElementById('estatus');
const notaEstatus      = document.getElementById('nota-estatus');
const selMotivo        = document.getElementById('motivo');
const selProyecto      = document.getElementById('proyecto');
const selDescripcion   = document.getElementById('descripcion');
/* Persona que recibe: un solo input con coincidencias. El nombre elegido se
   guarda en `#nombre-recibe` (hidden) para no tocar el resto del formulario. */
const inpNombreRecibe  = document.getElementById('nombre-recibe');
const inpPersonaBuscar = document.getElementById('persona-buscar');
const panelPersonas    = document.getElementById('persona-coincidencias');
const contCarteraChips = document.getElementById('cartera-chips');
const selPuestoRecibe  = document.getElementById('puesto-recibe');
const inpCorreoRecibe  = document.getElementById('correo-recibe');
const selCartera       = document.getElementById('cartera');
const selNombreEntrega = document.getElementById('nombre-entrega');
const selPuestoEntrega = document.getElementById('puesto-entrega');
const selAreaEntrega   = document.getElementById('area-entrega');
const inpObservaciones = document.getElementById('observaciones');
const infoActivo       = document.getElementById('info-activo');
const btnCatalogosResp = document.getElementById('btn-catalogos-responsiva');
const inpBuscarActivo        = document.getElementById('buscar-activo');
const inpBuscarNombreEntrega = document.getElementById('buscar-nombre-entrega');

/* =========================================================
   UTILIDADES
   ========================================================= */
function escaparHTML(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fechaAInput(valor) {
    if (!valor) return '';
    if (valor instanceof Date) {
        if (isNaN(valor.getTime())) return '';
        const y = valor.getFullYear();
        const m = String(valor.getMonth() + 1).padStart(2, '0');
        const d = String(valor.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    const s = String(valor);
    const soloFecha = s.split(/[T\s]/)[0];
    if (!soloFecha) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(soloFecha)) return soloFecha;
    const d2 = new Date(valor);
    if (isNaN(d2.getTime())) return '';
    return `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, '0')}-${String(d2.getDate()).padStart(2, '0')}`;
}

function formatearFecha(f) {
    if (!f) return 'N/A';
    const d = new Date(f);
    if (isNaN(d.getTime())) return 'N/A';
    const dia = String(d.getDate()).padStart(2, '0');
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    return `${dia}/${mes}/${d.getFullYear()}`;
}

function hoyISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* =========================================================
   BUSCADOR DENTRO DE LOS <select>
   Oculta las opciones que no coinciden en vez de reconstruir la lista:
   así se conserva la selección actual y el estado que arma cada carga
   de catálogo (incluidas las opciones históricas que ya no están activas).
   ========================================================= */
function normalizarBusqueda(texto) {
    return String(texto ?? '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().trim();
}

function filtrarOpciones(select, texto) {
    if (!select) return;
    const q = normalizarBusqueda(texto);
    for (const op of select.options) {
        // La opción elegida nunca se oculta, aunque no coincida con el filtro.
        const visible = !q || op.value === select.value || normalizarBusqueda(op.textContent).includes(q);
        op.hidden = !visible;
    }
}

function limpiarBuscadorSelect(input, select) {
    if (input) {
        input.value = '';
        input.disabled = !!(select && select.disabled);
    }
    filtrarOpciones(select, '');
}

function conectarBuscadorSelect(input, select) {
    if (!input || !select) return;
    const aplicar = () => filtrarOpciones(select, input.value);
    input.addEventListener('input', aplicar);
    input.addEventListener('search', aplicar);
    input.addEventListener('keydown', (e) => {
        // Enter en el buscador filtra, no envía el formulario.
        if (e.key === 'Enter') { e.preventDefault(); aplicar(); }
    });
}

/* =========================================================
   BUSCADOR DE PERSONAS (un solo input, con coincidencias)
   ---------------------------------------------------------
   Antes había DOS controles para lo mismo: un <select> con todo el
   catálogo de usuarios y un input aparte que sólo ocultaba opciones.
   Ahora hay un único input: escribe nombre, cartera o correo y se
   despliegan las coincidencias; al elegir una, se llenan solos el
   puesto, el correo y la cartera (o los chips, si atiende varias).
   ========================================================= */
const MAX_COINCIDENCIAS_PERSONA = 40;

function personaPorNombre(nombre) {
    const buscado = normalizarBusqueda(nombre);
    if (!buscado) return null;
    return personas.find(p => normalizarBusqueda(p.Nombre) === buscado) || null;
}

/* Lo que se compara con lo que escribe el usuario: nombre, correos y el
   nombre de cada cartera que atiende. */
function textoBuscablePersona(p) {
    return normalizarBusqueda([
        p?.Nombre,
        p?.Correo,
        ...(p?.Carteras || []).flatMap(c => [c.Cartera, c.Correo])
    ].filter(Boolean).join(' '));
}

function coincidenciasPersona(texto) {
    const q = normalizarBusqueda(texto);
    const lista = q ? personas.filter(p => textoBuscablePersona(p).includes(q)) : personas.slice();
    /* Quien empieza con lo escrito va primero: es lo que se busca al teclear. */
    return lista
        .sort((a, b) => {
            const ia = q && normalizarBusqueda(a.Nombre).startsWith(q) ? 0 : 1;
            const ib = q && normalizarBusqueda(b.Nombre).startsWith(q) ? 0 : 1;
            return ia - ib || String(a.Nombre).localeCompare(String(b.Nombre), 'es');
        })
        .slice(0, MAX_COINCIDENCIAS_PERSONA);
}

function ocultarCoincidenciasPersonas() {
    if (!panelPersonas) return;
    panelPersonas.classList.add('oculto');
    inpPersonaBuscar?.setAttribute('aria-expanded', 'false');
}

function pintarCoincidenciasPersonas() {
    if (!panelPersonas) return;
    const lista = coincidenciasPersona(inpPersonaBuscar?.value || '');
    if (!lista.length) {
        panelPersonas.innerHTML = '<li class="persona-vacia">Sin coincidencias. Revisa el catálogo <b>Usuarios asignados</b>.</li>';
    } else {
        panelPersonas.innerHTML = lista.map(p => {
            const carteras = (p.Carteras || []).map(c => c.Cartera).filter(Boolean);
            const detalle = [
                carteras.length ? carteras.join(' · ') : 'Sin cartera registrada todavía',
                p.Correo || ''
            ].filter(Boolean).join(' — ');
            return `<li class="persona-opcion" role="option" aria-selected="false"
                        data-nombre="${escaparHTML(p.Nombre)}">
                        <span class="persona-opcion-nombre">${escaparHTML(p.Nombre)}</span>
                        <span class="persona-opcion-detalle">${escaparHTML(detalle)}</span>
                    </li>`;
        }).join('');
    }
    panelPersonas.classList.remove('oculto');
    inpPersonaBuscar?.setAttribute('aria-expanded', 'true');
}

/* Chips de cartera: sólo aparecen cuando la persona atiende más de una, que
   es el caso en que hay que decidir a cuál va esta responsiva. */
function pintarChipsCartera(lista) {
    if (!contCarteraChips) return;
    const carterasPersona = Array.isArray(lista) ? lista : [];
    if (carterasPersona.length < 2) {
        contCarteraChips.innerHTML = '';
        contCarteraChips.classList.add('oculto');
        return;
    }
    contCarteraChips.innerHTML =
        `<span class="cartera-chips-etiqueta">Atiende ${carterasPersona.length} carteras:</span>` +
        carterasPersona.map(c => {
            const activo = String(c.IdCartera) === String(selCartera.value);
            return `<button type="button" class="cartera-chip${activo ? ' activo' : ''}"
                        data-id-cartera="${escaparHTML(c.IdCartera)}">${escaparHTML(c.Cartera)}</button>`;
        }).join('');
    contCarteraChips.classList.remove('oculto');
}

/* Aplica la cartera elegida a los campos del formulario. Puesto y correo sólo
   se sobrescriben si siguen con el valor que puso el autollenado (o vacíos):
   así nunca se pisa una captura manual. */
function aplicarCarteraPersona(cartera) {
    if (!cartera) return;
    if (cartera.IdCartera != null &&
        [...selCartera.options].some(o => String(o.value) === String(cartera.IdCartera))) {
        selCartera.value = String(cartera.IdCartera);
    }
    if (cartera.IdPuesto != null &&
        [...selPuestoRecibe.options].some(o => String(o.value) === String(cartera.IdPuesto))) {
        if (!selPuestoRecibe.value || selPuestoRecibe.value === puestoAutollenado) {
            selPuestoRecibe.value = String(cartera.IdPuesto);
            puestoAutollenado = selPuestoRecibe.value;
        }
    }
    if (cartera.Correo) {
        const actual = inpCorreoRecibe.value.trim();
        if (!actual || actual === correoAutollenado) {
            inpCorreoRecibe.value = cartera.Correo;
            correoAutollenado = cartera.Correo;
        }
    }
}

function autollenarDesdePersona(persona) {
    const carterasPersona = persona?.Carteras || [];
    pintarChipsCartera(carterasPersona);
    const principal = carterasPersona.find(c => c.Predeterminada) || carterasPersona[0] || null;
    if (principal) aplicarCarteraPersona(principal);
}

/* Selección definitiva de la persona (clic, Enter o carga de una responsiva). */
function elegirPersona(nombre) {
    const texto = String(nombre ?? '').trim();
    personaElegida = personaPorNombre(texto) || (texto ? { Nombre: texto, Carteras: [] } : null);
    inpNombreRecibe.value = personaElegida?.Nombre || '';
    if (inpPersonaBuscar && inpPersonaBuscar.value !== inpNombreRecibe.value) {
        inpPersonaBuscar.value = inpNombreRecibe.value;
    }
    ocultarCoincidenciasPersonas();
    autollenarDesdePersona(personaElegida);
}

if (inpPersonaBuscar) {
    inpPersonaBuscar.addEventListener('input', () => {
        /* Si lo escrito ya no es la persona elegida, se invalida la selección
           hasta escoger una coincidencia: no se guarda un nombre a medias. */
        if (normalizarBusqueda(inpPersonaBuscar.value) !== normalizarBusqueda(inpNombreRecibe.value)) {
            inpNombreRecibe.value = '';
            personaElegida = null;
        }
        pintarCoincidenciasPersonas();
    });
    inpPersonaBuscar.addEventListener('focus', pintarCoincidenciasPersonas);
    inpPersonaBuscar.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { ocultarCoincidenciasPersonas(); return; }
        if (e.key !== 'Enter') return;
        /* Enter elige la primera coincidencia; nunca envía el formulario. */
        e.preventDefault();
        const primera = panelPersonas?.querySelector('.persona-opcion');
        if (primera && !panelPersonas.classList.contains('oculto')) {
            elegirPersona(primera.getAttribute('data-nombre'));
        } else if (inpPersonaBuscar.value.trim()) {
            elegirPersona(inpPersonaBuscar.value);
        }
    });
    document.addEventListener('click', (e) => {
        if (!panelPersonas || panelPersonas.classList.contains('oculto')) return;
        if (panelPersonas.contains(e.target) || e.target === inpPersonaBuscar) return;
        ocultarCoincidenciasPersonas();
    });
}

panelPersonas?.addEventListener('click', (e) => {
    const opcion = e.target.closest('.persona-opcion');
    if (opcion) elegirPersona(opcion.getAttribute('data-nombre'));
});

contCarteraChips?.addEventListener('click', (e) => {
    const chip = e.target.closest('.cartera-chip');
    if (!chip) return;
    const cartera = (personaElegida?.Carteras || [])
        .find(c => String(c.IdCartera) === chip.getAttribute('data-id-cartera'));
    if (!cartera) return;
    aplicarCarteraPersona(cartera);
    pintarChipsCartera(personaElegida.Carteras);
});

conectarBuscadorSelect(inpBuscarActivo, selActivo);
conectarBuscadorSelect(inpBuscarNombreEntrega, selNombreEntrega);

function mostrarMensaje(texto, tipo) {
    mensaje.textContent = texto;
    mensaje.className = 'alert ' + tipo;
    mensaje.classList.remove('oculto');
}
function ocultarMensaje() { mensaje.classList.add('oculto'); }

function setGuardando(v) {
    guardando = v;
    btnGuardar.disabled = v;
    const txt = btnGuardar.querySelector('.btn-text');
    const spin = btnGuardar.querySelector('.btn-spinner');
    if (txt) txt.textContent = v ? 'Guardando...' : 'Guardar';
    if (spin) spin.classList.toggle('oculto', !v);
}

/* =========================================================
   ALERTAS MODALES
   ========================================================= */
function alertaExito(titulo, mensaje = '') {
    return Swal.fire({
        icon: 'success',
        title: titulo,
        html: mensaje ? `<p style="margin:0;">${mensaje}</p>` : undefined,
        timer: 2100,
        timerProgressBar: true,
        showConfirmButton: false,
        showCloseButton: true,
        customClass: { popup: 'cl-alert' }
    });
}

/* Aviso de error: se cierra con la X roja de la esquina. Sin botonera,
   para que el texto quede centrado y nada se descuadre. */
function alertaError(titulo, mensaje = '') {
    return Swal.fire({
        icon: 'error',
        title: titulo,
        html: mensaje ? `<p style="margin:0;">${mensaje}</p>` : undefined,
        showConfirmButton: false,
        showCloseButton: true,
        buttonsStyling: false,
        customClass: { popup: 'cl-alert cl-alert-error' }
    });
}

/* =========================================================
   REGLAS DE ACTIVO
   ========================================================= */
const REGLAS_TIPO = {
    celular: { etiqueta: 'Celular / Smartphone', requiereIMEI: true, requiereTelefono: true, esLaptop: false, icono: '📱' },
    laptop:  { etiqueta: 'Laptop / Equipo de cómputo', requiereIMEI: false, requiereTelefono: false, esLaptop: true, icono: '💻' },
    otro:    { etiqueta: 'Otro activo', requiereIMEI: false, requiereTelefono: false, esLaptop: false, icono: '📦' }
};

function detectarTipoActivo(activo) {
    if (!activo) return 'otro';
    const tipoTxt = String(activo.Tipo ?? '').toLowerCase();
    const tieneIMEI = !!activo.IMEI1;
    const tieneTelefono = !!activo.NoTelefono;
    const banderaIMEI = activo.RequiereIMEI === true || activo.RequiereIMEI === 1;
    const banderaTel  = activo.RequiereTelefono === true || activo.RequiereTelefono === 1;

    if (tipoTxt.includes('cel') || tipoTxt.includes('smart') || tipoTxt.includes('móvil') || tipoTxt.includes('movil') || tipoTxt.includes('phone')) {
        return 'celular';
    }
    if (tipoTxt.includes('laptop') || tipoTxt.includes('portátil') || tipoTxt.includes('portatil') || tipoTxt.includes('pc') || tipoTxt.includes('comput') || tipoTxt.includes('macbook') || tipoTxt.includes('notebook')) {
        return 'laptop';
    }
    if (banderaIMEI || tieneIMEI || banderaTel || tieneTelefono) {
        return 'celular';
    }
    return 'otro';
}

function obtenerReglas(activo) {
    const tipo = detectarTipoActivo(activo);
    return { tipo, ...REGLAS_TIPO[tipo] };
}

function aplicarReglasActivo(activo) {
    activoActual = activo;
    const reglas = obtenerReglas(activo);

    document.querySelectorAll('[data-campo="imei"]').forEach(el => el.classList.toggle('oculto', !reglas.requiereIMEI));
    document.querySelectorAll('[data-campo="telefono"]').forEach(el => el.classList.toggle('oculto', !reglas.requiereTelefono));
    document.querySelectorAll('[data-campo="especificaciones"]').forEach(el => el.classList.toggle('oculto', !reglas.esLaptop));

    if (activo) inpTipoResp.value = activo.Tipo || '';

    if (!reglas.requiereIMEI) {
        const inpIMEI = document.getElementById('imei-1');
        if (inpIMEI) inpIMEI.value = '';
        const inpIMEI2 = document.getElementById('imei-2');
        if (inpIMEI2) inpIMEI2.value = '';
    }
    if (!reglas.requiereTelefono) {
        const inpTel = document.getElementById('telefono-receptor');
        if (inpTel) inpTel.value = '';
    }

    inpFolio.placeholder = reglas.tipo === 'celular' ? 'INC-20260914-3500' : reglas.tipo === 'laptop' ? 'INC-20260914-3501' : 'INC-20260914-3502';
}

/* =========================================================
   CARGAR CATÁLOGOS AUXILIARES
   ========================================================= */
/* Deja seleccionada a la persona que recibe. Si el valor guardado ya no
   está activo en el catálogo se respeta tal cual (no se pierde el dato al
   editar) pero sin carteras conocidas: el autollenado simplemente no aplica. */
function poblarUsuariosAsignados(valorSeleccionado = '') {
    const valor = String(valorSeleccionado ?? '').trim();
    inpNombreRecibe.value = valor;
    if (inpPersonaBuscar) inpPersonaBuscar.value = valor;
    personaElegida = personaPorNombre(valor);
    ocultarCoincidenciasPersonas();
    if (personaElegida) autollenarDesdePersona(personaElegida);
    else pintarChipsCartera([]);
}

async function cargarCatalogos() {
    try {
        const seleccionActual = {
            cartera: selCartera.value,
            puestoRecibe: selPuestoRecibe.value,
            motivo: selMotivo.value,
            proyecto: selProyecto.value,
            descripcion: selDescripcion.value,
            usuarioEntrega: selNombreEntrega.value,
            puestoEntrega: selPuestoEntrega.value,
            areaEntrega: selAreaEntrega.value,
            nombreRecibe: inpNombreRecibe.value
        };
        const [c, motivos, proyectos, descripciones, areas, usuarios, puestosLista, puestosEntregaLista, usuariosAsignadosLista, personasLista] = await Promise.all([
            window.api.activoFijo.responsivas.listarCarteras(),
            window.api.activoFijo.responsivas.listarCatalogo('motivosResponsiva'),
            window.api.activoFijo.responsivas.listarCatalogo('proyectosResponsiva'),
            window.api.activoFijo.responsivas.listarCatalogo('descripcionesResponsiva'),
            window.api.activoFijo.responsivas.listarCatalogo('areasEntregaResponsiva'),
            window.api.activoFijo.responsivas.listarUsuariosEntrega(),
            window.api.activoFijo.responsivas.listarCatalogo('puestos'),
            window.api.activoFijo.responsivas.listarCatalogo('puestosEntregaResponsiva'),
            window.api.activoFijo.responsivas.listarCatalogo('usuariosAsignados'),
            /* Personas + carteras/puesto/correo (tabla puente N:M). Si la tabla
               no está aplicada, el backend devuelve las personas sin carteras
               y todo sigue funcionando como antes. */
            window.api.activoFijo.responsivas.listarPersonas()
        ]);
        const listas = [c, motivos, proyectos, descripciones, areas, usuarios, puestosLista, puestosEntregaLista, usuariosAsignadosLista, personasLista];
        const errorCarga = listas.find(lista => !Array.isArray(lista));
        if (errorCarga) throw new Error(errorCarga?.mensaje || 'El servidor devolvió datos inválidos para los catálogos.');
        carteras = c;
        puestos = puestosLista;
        puestosEntrega = puestosEntregaLista;
        usuariosEntrega = usuarios;
        usuariosAsignados = usuariosAsignadosLista;
        personas = personasLista;
        catalogosResponsiva = {
            motivosResponsiva: motivos,
            proyectosResponsiva: proyectos,
            descripcionesResponsiva: descripciones,
            areasEntregaResponsiva: areas,
            usuariosAsignados,
            puestos,
            puestosEntregaResponsiva: puestosEntrega
        };

        selCartera.innerHTML = '<option value="">— Seleccionar cartera —</option>' +
            carteras.map(x => `<option value="${x.IdCartera}">${escaparHTML(x.Nombre)}</option>`).join('');
        const opcionesPuesto = '<option value="">— Seleccionar puesto —</option>' +
            puestos.map(x => `<option value="${x.IdPuesto}">${escaparHTML(x.Nombre)}</option>`).join('');
        selPuestoRecibe.innerHTML = opcionesPuesto;
        selPuestoEntrega.innerHTML = '<option value="">— Seleccionar puesto —</option>' +
            puestosEntrega.map(x => `<option value="${x.IdPuestoEntregaResponsiva}">${escaparHTML(x.Nombre)}</option>`).join('');
        selMotivo.innerHTML = '<option value="">— Seleccionar motivo —</option>' +
            catalogosResponsiva.motivosResponsiva.map(x => `<option value="${escaparHTML(x.Nombre)}">${escaparHTML(x.Nombre)}</option>`).join('');
        selProyecto.innerHTML = '<option value="">— Seleccionar proyecto —</option>' +
            catalogosResponsiva.proyectosResponsiva.map(x => `<option value="${escaparHTML(x.Nombre)}">${escaparHTML(x.Nombre)}</option>`).join('');
        selDescripcion.innerHTML = '<option value="">— Seleccionar descripción —</option>' +
            catalogosResponsiva.descripcionesResponsiva.map(x => `<option value="${escaparHTML(x.Nombre)}">${escaparHTML(x.Nombre)}</option>`).join('');
        selAreaEntrega.innerHTML = '<option value="">— Seleccionar área —</option>' +
            catalogosResponsiva.areasEntregaResponsiva.map(x => `<option value="${x.IdAreaEntregaResponsiva}">${escaparHTML(x.Nombre)}</option>`).join('');
        selNombreEntrega.innerHTML = '<option value="">— Seleccionar usuario —</option>' +
            usuariosEntrega.map(x => {
                const nombre = [x.Nombres, x.Apellidos].filter(Boolean).join(' ') || x.NombreUsuario;
                return `<option value="${x.IdUsuario}">${escaparHTML(nombre)}</option>`;
            }).join('');
        selCartera.value = seleccionActual.cartera;
        selPuestoRecibe.value = seleccionActual.puestoRecibe;
        selMotivo.value = seleccionActual.motivo;
        selProyecto.value = seleccionActual.proyecto;
        selDescripcion.value = seleccionActual.descripcion;
        selNombreEntrega.value = seleccionActual.usuarioEntrega;
        selPuestoEntrega.value = seleccionActual.puestoEntrega;
        selAreaEntrega.value = seleccionActual.areaEntrega;
        poblarUsuariosAsignados(seleccionActual.nombreRecibe);
        filtrarOpciones(selNombreEntrega, inpBuscarNombreEntrega?.value);
    } catch (err) {
        alertaError('No se pudieron cargar los catálogos', err.message);
    }
}

const CONFIG_CATALOGOS_RESPONSIVA = {
    carteras: { titulo: 'Carteras', max: 100, pk: 'IdCartera' },
    motivosResponsiva: { titulo: 'Motivos de salida', max: 150, pk: 'IdMotivoResponsiva' },
    proyectosResponsiva: { titulo: 'Proyectos / servicios', max: 200, pk: 'IdProyectoResponsiva' },
    descripcionesResponsiva: { titulo: 'Descripciones de solicitud', max: 300, pk: 'IdDescripcionResponsiva' },
    puestos: { titulo: 'Puestos de quien recibe', max: 100, pk: 'IdPuesto' },
    puestosEntregaResponsiva: { titulo: 'Puestos de quien entrega', max: 100, pk: 'IdPuestoEntregaResponsiva' },
    areasEntregaResponsiva: { titulo: 'Áreas de quien entrega', max: 100, pk: 'IdAreaEntregaResponsiva' },
    usuariosAsignados: { titulo: 'Usuarios asignados (quién recibe)', max: 200, pk: 'IdUsuarioAsignado' }
};

async function administrarCatalogosResponsiva() {
    let registrosPorCatalogo;
    try {
        const claves = Object.keys(CONFIG_CATALOGOS_RESPONSIVA);
        const listas = await Promise.all(
            claves.map(clave => window.api.activoFijo.responsivas.listarCatalogo(clave))
        );
        const errorCarga = listas.find(lista => !Array.isArray(lista));
        if (errorCarga) throw new Error(errorCarga?.mensaje || 'No se pudieron cargar los catálogos.');
        registrosPorCatalogo = Object.fromEntries(claves.map((clave, i) => [clave, listas[i]]));
    } catch (err) {
        await alertaError('No se pudieron cargar los catálogos', err.message);
        return;
    }

    /* Pestañas + filtro rápido: con ocho catálogos y listas de usuarios
       largas, apilarlo todo en una sola columna obligaba a bajar mucho y a
       buscar a ojo. Ahora hay una pestaña por catálogo y un buscador que
       filtra en vivo los registros del catálogo abierto. */
    const clavesCatalogo = Object.keys(CONFIG_CATALOGOS_RESPONSIVA);
    let catalogoActivo = clavesCatalogo[0];
    let filtroTexto = '';

    const coincideFiltro = registro =>
        !filtroTexto || String(registro?.Nombre || '').toLowerCase().includes(filtroTexto);

    const tabsHtml = () => clavesCatalogo.map(clave => {
        const cfg = CONFIG_CATALOGOS_RESPONSIVA[clave];
        const total = (registrosPorCatalogo[clave] || []).length;
        const activo = clave === catalogoActivo;
        return `<button type="button" class="crud-tab${activo ? ' activo' : ''}"
                    role="tab" aria-selected="${activo}" data-tab-catalogo="${clave}">
                    <span class="crud-tab-titulo">${escaparHTML(cfg.titulo)}</span>
                    <span class="crud-tab-cuenta">${total}</span>
                </button>`;
    }).join('');

    const panelesHtml = () => clavesCatalogo.map(clave => {
        const cfg = CONFIG_CATALOGOS_RESPONSIVA[clave];
        const registros = registrosPorCatalogo[clave] || [];
        const visibles = registros.filter(coincideFiltro);
        const filas = visibles.length
            ? visibles.map(registro => `
                <div class="crud-catalogo-fila" data-fila="${clave}-${registro[cfg.pk]}">
                    <span class="crud-catalogo-nombre">${escaparHTML(registro.Nombre)}</span>
                    <div class="crud-catalogo-acciones">
                        <button type="button" class="btn-ghost" data-cat-editar="${clave}" data-permiso="activofijo_responsivas" data-id="${registro[cfg.pk]}">Editar</button>
                        <button type="button" class="btn-ghost" data-cat-eliminar="${clave}" data-permiso="activofijo_responsivas" data-id="${registro[cfg.pk]}">Eliminar</button>
                    </div>
                </div>`).join('')
            : `<p class="crud-catalogo-vacio">${registros.length
                ? 'Ningún registro coincide con el filtro.'
                : 'Sin registros.'}</p>`;

        const activo = clave === catalogoActivo;
        return `
            <section class="crud-catalogo" data-catalogo="${clave}" role="tabpanel"${activo ? '' : ' hidden'}>
                <div class="crud-catalogo-alta">
                    <input type="text" maxlength="${cfg.max}" placeholder="Nuevo registro" aria-label="Nuevo registro para ${escaparHTML(cfg.titulo)}">
                    <button type="button" class="btn-primary" data-cat-agregar="${clave}" data-permiso="activofijo_responsivas">Agregar</button>
                </div>
                <div class="crud-catalogo-lista">${filas}</div>
            </section>`;
    }).join('');

    /* Cabecera + paneles juntos: se usa al abrir y al recargar tras un alta,
       para que las cuentas de las pestañas queden al día. */
    const htmlCatalogos = () => `
        <div class="crud-catalogos-tabs" role="tablist">${tabsHtml()}</div>
        <div class="crud-catalogos-barra">
            <input type="search" class="crud-catalogos-filtro" placeholder="Filtrar registros de esta lista…"
                   aria-label="Filtrar registros del catálogo abierto" autocomplete="off"
                   value="${escaparHTML(filtroTexto)}">
        </div>
        <div class="crud-catalogos-paneles">${panelesHtml()}</div>`;

    await Swal.fire({
        title: 'Administrar catálogos',
        html: `<div class="crud-catalogos-responsiva">${htmlCatalogos()}</div><p class="crud-catalogos-mensaje" role="status"></p>`,
        width: '900px',
        showConfirmButton: false,
        showCloseButton: true,
        customClass: { popup: 'cl-alert cl-crud-catalogos' },
        didOpen: popup => {
            const mensajeEstado = popup.querySelector('.crud-catalogos-mensaje');
            const mostrarError = texto => {
                mensajeEstado.textContent = texto;
                mensajeEstado.classList.add('error');
            };
            const refrescar = async () => {
                try {
                    await cargarCatalogos();
                    const claves = Object.keys(CONFIG_CATALOGOS_RESPONSIVA);
                    const listas = await Promise.all(
                        claves.map(clave => window.api.activoFijo.responsivas.listarCatalogo(clave))
                    );
                    const errorCarga = listas.find(lista => !Array.isArray(lista));
                    if (errorCarga) throw new Error(errorCarga?.mensaje || 'No se pudieron actualizar los catálogos.');
                    registrosPorCatalogo = Object.fromEntries(claves.map((clave, i) => [clave, listas[i]]));
                    const contenedor = popup.querySelector('.crud-catalogos-responsiva');
                    if (contenedor) contenedor.innerHTML = htmlCatalogos();
                    mensajeEstado.textContent = '';
                    mensajeEstado.classList.remove('error');
                } catch (err) {
                    mostrarError(err.message);
                }
            };

            /* Pestañas: cambia el catálogo visible y limpia el filtro (el
               filtro es por lista, para no dejar resultados "fantasma"). */
            popup.addEventListener('click', event => {
                const tab = event.target.closest('[data-tab-catalogo]');
                if (!tab) return;
                catalogoActivo = tab.dataset.tabCatalogo;
                filtroTexto = '';
                popup.querySelector('.crud-catalogos-responsiva').innerHTML = htmlCatalogos();
                popup.querySelector('.crud-catalogos-filtro')?.focus();
                mensajeEstado.textContent = '';
                mensajeEstado.classList.remove('error');
            });

            /* Filtro rápido: sólo se repintan los paneles, así el cursor no
               salta fuera del buscador en cada tecla. */
            popup.addEventListener('input', event => {
                const input = event.target.closest('.crud-catalogos-filtro');
                if (!input) return;
                filtroTexto = String(input.value || '').trim().toLowerCase();
                const paneles = popup.querySelector('.crud-catalogos-paneles');
                if (paneles) paneles.innerHTML = panelesHtml();
            });

            popup.addEventListener('click', async event => {
                const boton = event.target.closest('button[data-cat-agregar], button[data-cat-editar], button[data-cat-eliminar]');
                if (!boton) return;
                if (boton.disabled || boton.classList.contains('permiso-ui-oculto')) return;

                const clave = boton.dataset.catAgregar || boton.dataset.catEditar || boton.dataset.catEliminar;
                const cfg = CONFIG_CATALOGOS_RESPONSIVA[clave];
                if (!cfg || !clave) return;
                mensajeEstado.textContent = '';
                mensajeEstado.classList.remove('error');

                const buscarRegistro = () => (registrosPorCatalogo[clave] || [])
                    .find(item => Number(item[cfg.pk]) === Number(boton.dataset.id));

                /* Editar y eliminar abren su propio diálogo. Se cierra antes el
                   gestor (y se reabre después con los datos frescos) porque
                   SweetAlert no admite dos diálogos abiertos a la vez: al
                   abrir uno encima el primero, el segundo no se mostraba. */
                if (boton.dataset.catEditar || boton.dataset.catEliminar) {
                    const registro = buscarRegistro();
                    if (!registro) return;

                    /* Se espera al cierre real del gestor antes de abrir el
                       siguiente diálogo: SweetAlert no acepta dos a la vez. */
                    await Swal.close();
                    if (boton.dataset.catEditar) await editarCatalogoResponsiva(clave, cfg, registro);
                    else await eliminarCatalogoResponsiva(clave, cfg, registro);
                    await administrarCatalogosResponsiva();
                    return;
                }

                try {
                    const input = boton.closest('.crud-catalogo-alta').querySelector('input');
                    const nombre = input.value.trim();
                    if (!nombre) {
                        mostrarError('Escribe un nombre antes de agregar.');
                        input.focus();
                        return;
                    }
                    const res = await window.api.activoFijo.responsivas.crearCatalogo(clave, { Nombre: nombre });
                    if (res?.ok) await refrescar();
                    else mostrarError(res?.mensaje || 'No se pudo agregar el registro.');
                } catch (err) {
                    mostrarError(err.message);
                }
            });
        }
    });

}

btnCatalogosResp?.addEventListener('click', administrarCatalogosResponsiva);

/* =========================================================
   EDITAR / ELIMINAR UN REGISTRO DE CATÁLOGO (SweetAlert)
   ---------------------------------------------------------
   Cada acción abre su propio diálogo, igual que el resto de la
   página: se cierra con la X de la esquina cuando no hay nada que
   confirmar. Devuelven true sólo si el backend aceptó el cambio,
   para que el gestor de catálogos repinte las listas y los contadores.
   ========================================================= */
async function editarCatalogoResponsiva(clave, cfg, registro) {
    const resultado = await Swal.fire({
        title: `Editar ${cfg.titulo.toLowerCase()}`,
        html: `<div class="swal-cat-form">
            ${campoTextoSwal({
                id: 'swal-cat-editar',
                label: 'Nombre',
                valor: registro.Nombre || '',
                max: cfg.max
            })}
            <p class="swal-cat-error" role="alert" hidden></p>
        </div>`,
        focusConfirm: false,
        showCancelButton: false,
        showCloseButton: true,
        confirmButtonText: 'Guardar cambios',
        customClass: { popup: 'cl-alert cl-alta-catalogo' },
        didOpen: popup => {
            const input = popup.querySelector('.swal-cat-input');
            if (!input) return;
            input.focus();
            input.select();
            input.addEventListener('keydown', event => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                Swal.clickConfirm();
            });
        },
        preConfirm: () => {
            const input = document.getElementById('swal-cat-editar');
            const valor = (input?.value || '').trim();
            if (!valor) {
                marcarErrorSwal('El nombre no puede quedar vacío.');
                input?.focus();
                return false;
            }
            return valor;
        }
    });

    if (!resultado.isConfirmed || !resultado.value) return false;
    if (resultado.value === (registro.Nombre || '').trim()) return false;

    try {
        const res = await window.api.activoFijo.responsivas.actualizarCatalogo(
            clave, Number(registro[cfg.pk]), { Nombre: resultado.value }
        );
        if (!res?.ok) {
            await alertaError('No se pudo editar', res?.mensaje || 'Inténtalo de nuevo.');
            return false;
        }
        await toastExito(`${cfg.titulo} actualizado`);
        return true;
    } catch (err) {
        await alertaError('No se pudo editar', err.message);
        return false;
    }
}

async function eliminarCatalogoResponsiva(clave, cfg, registro) {
    const resultado = await Swal.fire({
        icon: 'warning',
        title: '¿Eliminar registro?',
        html: `<div>Se quitará <strong>${escaparHTML(registro.Nombre || '')}</strong>
               del catálogo <b>${escaparHTML(cfg.titulo)}</b>.<br><br>
               Si algún registro lo está usando, la operación se rechazará
               y no se perderá nada.</div>`,
        showCancelButton: false,
        showCloseButton: true,
        confirmButtonText: 'Sí, eliminar',
        buttonsStyling: false,
        customClass: {
            popup: 'cl-confirm cl-confirm-peligro',
            confirmButton: 'swal2-confirm swal2-styled cl-peligro'
        }
    });

    if (!resultado.isConfirmed) return false;

    try {
        const res = await window.api.activoFijo.responsivas.eliminarCatalogo(
            clave, Number(registro[cfg.pk])
        );
        if (!res?.ok) {
            await alertaError('No se pudo eliminar', res?.mensaje || 'Inténtalo de nuevo.');
            return false;
        }
        await toastExito(`${cfg.titulo} eliminado`);
        return true;
    } catch (err) {
        await alertaError('No se pudo eliminar', err.message);
        return false;
    }
}

/* =========================================================
   ALTA DIRECTA DE CATÁLOGOS DESDE LA RESPONSIVA
   ---------------------------------------------------------
   Igual que en el inventario de activo fijo: cuando al capturar la
   responsiva falta un motivo, un proyecto, un puesto o una cartera, se
   crea al vuelo con `responsivas.crearCatalogo` (af-resp-catalogo-crear)
   y la opción queda seleccionada sin cerrar el modal.
   `porId` indica si el <select> usa el Id como value (catálogos con
   tabla propia) o el Nombre (catálogos de texto).
   ========================================================= */
const CATALOGOS_INLINE_RESPONSIVA = {
    motivosResponsiva: {
        titulo: 'Motivo de salida', porId: false, max: 150,
        select: () => selMotivo, lista: () => catalogosResponsiva.motivosResponsiva,
        etiqueta: 'Nombre del motivo', placeholder: 'Ej. Reemplazo de equipo'
    },
    proyectosResponsiva: {
        titulo: 'Proyecto / servicio', porId: false, max: 200,
        select: () => selProyecto, lista: () => catalogosResponsiva.proyectosResponsiva,
        etiqueta: 'Nombre del proyecto o servicio', placeholder: 'Ej. Implementación ADAMA'
    },
    descripcionesResponsiva: {
        titulo: 'Descripción de solicitud', porId: false, max: 300,
        select: () => selDescripcion, lista: () => catalogosResponsiva.descripcionesResponsiva,
        etiqueta: 'Descripción de la solicitud', placeholder: 'Ej. Equipo de cómputo para nueva ingreso'
    },
    usuariosAsignados: {
        titulo: 'Usuario asignado', porId: false, max: 200,
        lista: () => usuariosAsignados,
        etiqueta: 'Nombre completo del usuario', placeholder: 'Ej. Juan Pérez López',
        after: (id, datos) => {
            /* La persona recién creada entra al buscador con sus datos vacíos:
               su cartera/puesto/correo se aprenden al guardar la responsiva. */
            const nombre = String(datos?.Nombre ?? '').trim();
            if (nombre && !personaPorNombre(nombre)) {
                personas.push({
                    IdUsuarioAsignado: id ?? null,
                    Nombre: nombre,
                    Carteras: [],
                    IdCartera: null, Cartera: null,
                    IdPuesto: null,  Puesto: null,
                    Correo: null
                });
            }
            poblarUsuariosAsignados(nombre);
        }
    },
    puestos: {
        titulo: 'Puesto de quien recibe', porId: true, pk: 'IdPuesto', max: 100,
        select: () => selPuestoRecibe, lista: () => puestos,
        etiqueta: 'Nombre del puesto', placeholder: 'Ej. Auxiliar de sistemas'
    },
    carteras: {
        titulo: 'Cartera', porId: true, pk: 'IdCartera', max: 100,
        select: () => selCartera, lista: () => carteras,
        etiqueta: 'Nombre de la cartera', placeholder: 'Ej. Coperva'
    },
    puestosEntregaResponsiva: {
        titulo: 'Puesto de quien entrega', porId: true, pk: 'IdPuestoEntregaResponsiva', max: 100,
        select: () => selPuestoEntrega, lista: () => puestosEntrega,
        etiqueta: 'Nombre del puesto', placeholder: 'Ej. Coordinador de TI'
    },
    areasEntregaResponsiva: {
        titulo: 'Área de quien entrega', porId: true, pk: 'IdAreaEntregaResponsiva', max: 100,
        select: () => selAreaEntrega, lista: () => catalogosResponsiva.areasEntregaResponsiva,
        etiqueta: 'Nombre del área', placeholder: 'Ej. Sistemas'
    }
};

/* Aviso breve (esquina) para no interrumpir la captura. */
function toastExito(texto) {
    return Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: texto,
        showConfirmButton: false,
        timer: 1800,
        timerProgressBar: true,
        customClass: { popup: 'cl-toast' }
    });
}

/* La hoja de esta página oculta `.swal2-validation-message` con
   `display:none !important`, así que `Swal.showValidationMessage` no se ve.
   El aviso se pinta en nuestro propio nodo `.swal-cat-error`. */
function marcarErrorSwal(texto) {
    const contenedor = Swal.getHtmlContainer?.() || document;
    const aviso = contenedor.querySelector('.swal-cat-error');
    if (!aviso) return;
    aviso.textContent = texto;
    aviso.hidden = false;
}

/* Campo de texto propio para los mini formularios de SweetAlert: la hoja
   oculta los controles nativos (`.swal2-input`) con `display:none
   !important`, de ahí que se use sólo la clase `swal-cat-input`. */
function campoTextoSwal({ id, label, valor = '', max = 100, placeholder = '' }) {
    return `
        <label class="swal-cat-label" for="${id}">${escaparHTML(label)} <span class="req">*</span></label>
        <input id="${id}" type="text" class="swal-cat-input" maxlength="${max}"
            autocomplete="off" placeholder="${escaparHTML(placeholder)}"
            value="${escaparHTML(valor)}">`;
}

async function agregarCatalogoResponsivaInline(clave) {
    const cfg = CATALOGOS_INLINE_RESPONSIVA[clave];
    if (!cfg) {
        console.error('[alta-catalogo-responsiva] Clave de catálogo desconocida:', clave);
        await alertaError('Catálogo no reconocido',
            `El botón "+ Nuevo" apunta a "${clave || 'sin clave'}". Revisa el atributo data-cat del botón.`);
        return;
    }

    const resultado = await Swal.fire({
        title: `Nuevo ${cfg.titulo.toLowerCase()}`,
        html: `<div class="swal-cat-form">
            ${campoTextoSwal({
                id: 'swal-cat-resp',
                label: cfg.etiqueta || 'Nombre',
                max: cfg.max || 100,
                placeholder: cfg.placeholder || ''
            })}
            <p class="swal-cat-error" role="alert" hidden></p>
        </div>`,
        focusConfirm: false,
        /* Sólo la X de la esquina: el pie queda con una única acción. */
        showCancelButton: false,
        showCloseButton: true,
        confirmButtonText: 'Agregar y seleccionar',
        customClass: { popup: 'cl-alert cl-alta-catalogo' },
        didOpen: popup => {
            const input = popup.querySelector('.swal-cat-input');
            if (!input) return;
            input.focus();
            input.select();
            input.addEventListener('keydown', event => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                Swal.clickConfirm();
            });
        },
        preConfirm: () => {
            const input = document.getElementById('swal-cat-resp');
            const valor = (input?.value || '').trim();
            if (!valor) {
                marcarErrorSwal(`Escribe ${(cfg.etiqueta || 'el nombre').toLowerCase()}.`);
                input?.focus();
                return false;
            }
            return { Nombre: valor };
        }
    });

    if (!resultado.isConfirmed || !resultado.value) return;

    try {
        const res = await window.api.activoFijo.responsivas.crearCatalogo(clave, resultado.value);
        if (!res || !res.ok) {
            await alertaError('No se pudo crear', res?.mensaje || 'Inténtalo de nuevo.');
            return;
        }
        colocarCatalogoResponsivaNuevo(cfg, res.id, resultado.value);
        toastExito(`${cfg.titulo} agregado`);
    } catch (err) {
        await alertaError('No se pudo crear', err.message);
    }
}

/* Inserta la opción recién creada en el control y en el arreglo en memoria,
   para que los repoblados de catálogos no la hagan desaparecer. */
function colocarCatalogoResponsivaNuevo(cfg, id, datos) {
    const nombre = datos.Nombre || '';

    const lista = cfg.lista ? cfg.lista() : null;
    if (Array.isArray(lista)) {
        lista.push(cfg.porId ? Object.assign({}, datos, { [cfg.pk]: id }) : Object.assign({}, datos));
    }

    if (cfg.after) { cfg.after(id, datos); return; }

    const select = cfg.select ? cfg.select() : null;
    if (!select) return;
    const valor = cfg.porId ? id : nombre;
    if (!Array.prototype.some.call(select.options, o => String(o.value) === String(valor))) {
        select.add(new Option(nombre, valor, true, true));
    }
    select.value = String(valor);
    select.dispatchEvent(new Event('change', { bubbles: true }));
}

/* Delegación de clic para los botones "+ Nuevo" de los catálogos.
   Se registra en `document` y en FASE DE CAPTURA a propósito:
   - el modal se vuelve a pintar (abrirEdicion/abrirModal), así que un
     listener colgado del modal podría quedarse atrás;
   - en captura nadie puede cancelar el clic antes de que lo atendamos
     (un preventDefault/stopPropagation ajeno dejaría el botón "muerto").
   La clave se lee de `data-cat` y, como respaldo, de `data-cat-inline`. */
function claveCatalogoInline(boton) {
    return boton.dataset.cat || boton.dataset.catInline || '';
}

function atenderClicCatalogoInline(evento, boton) {
    if (!boton || boton.disabled || boton.classList.contains('permiso-ui-oculto')) return;
    evento.preventDefault();
    evento.stopPropagation();

    const clave = claveCatalogoInline(boton);
    agregarCatalogoResponsivaInline(clave).catch(err => {
        console.error('[alta-catalogo-responsiva]', clave, err);
        alertaError('No se pudo crear', err?.message || String(err));
    });
}

document.addEventListener('click', event => {
    const objetivo = event.target;
    const boton = objetivo && objetivo.closest ? objetivo.closest('.btn-cat-inline') : null;
    if (!boton) return;
    atenderClicCatalogoInline(event, boton);
}, true);

/* Respaldo: si el clic llegara al botón sin pasar por la delegación (otro
   script que corte la fase de captura, por ejemplo), estos listeners
   siguen abriendo el mini formulario. Nunca se ejecutan los dos: la
   delegación corta la propagación cuando atiende el clic. */
document.querySelectorAll('.btn-cat-inline').forEach(boton => {
    boton.addEventListener('click', event => atenderClicCatalogoInline(event, boton));
});

/* =========================================================
   CARGAR ACTIVOS DISPONIBLES
   ========================================================= */
async function cargarActivosDisponibles() {
    try {
        activosDisp = await window.api.activoFijo.responsivas.activosDisponibles();
        selActivo.innerHTML = '<option value="">— Seleccionar activo —</option>' +
            activosDisp.map(a => {
                const id = [a.Marca, a.Modelo].filter(Boolean).join(' ');
                const serie = a.NoSerie || a.IMEI1 || a.NoTelefono || 'sin serie';
                const reglas = obtenerReglas(a);
                const usuarioInventario = a.UsuarioAsignado
                    ? ` · Usuario de inventario: ${escaparHTML(a.UsuarioAsignado)}`
                    : '';
                return `<option value="${a.IdActivoFijoEQ}">${reglas.icono} [${escaparHTML(a.Tipo)}] ${escaparHTML(id)} — ${escaparHTML(serie)} · Estatus: ${escaparHTML(a.Estatus)}${usuarioInventario}</option>`;
            }).join('');
        filtrarOpciones(selActivo, inpBuscarActivo?.value);
    } catch (err) {
        alertaError('No se pudieron cargar los activos', err.message);
    }
}

/* =========================================================
   CARGAR RESPONSIVAS
   ========================================================= */
async function cargarResponsivas() {
    try {
        const filtrosEnvio = { ...filtros };

        if (vistaActual === 'canceladas') {
            filtrosEnvio.soloCancelados = true;
            filtrosEnvio.idEstatus = '';
            filtros.idEstatus = '';
            filtroEstatus.value = '';
        }

        responsivas = await window.api.activoFijo.responsivas.listar(filtrosEnvio);
        renderTabla();
    } catch (err) {
        alertaError('No se pudieron cargar las responsivas', err.message);
    }
}

/* =========================================================
   ICONOS SVG
   ========================================================= */
function iconoOjo() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
}
function iconoGuardar() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>`;
}
function iconoEditar() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`;
}
function iconoDevolver() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
}
function iconoCancelar() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>`;
}
/* Purga física: mismo icono que en Activos y catálogos AF. */
function iconoPapelera() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M14.5 9.5l-5 5M9.5 9.5l5 5"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`;
}

/* =========================================================
   BOTONES DE ACCIÓN (solo icono + tooltip)
   ========================================================= */
function crearBotonAccion(icono, tooltip, clase, accion, permiso) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn-accion ${clase}`;
    if (permiso) btn.dataset.permiso = permiso;
    btn.setAttribute('data-tooltip', tooltip);
    btn.setAttribute('aria-label', tooltip);
    btn.innerHTML = icono;
    btn.addEventListener('click', accion);
    return btn;
}

/* =========================================================
   RENDER TABLA
   ========================================================= */
/* Repintado en vivo: la tabla conserva su desplazamiento y el foco del
   buscador al filtrar, crear o cancelar una responsiva. */
function renderTabla() {
    if (window.Vivo && tablaBody) {
        window.Vivo.enVivo(tablaBody, pintarTabla);
        return;
    }
    pintarTabla();
}

function pintarTabla() {
    const listaFiltrada = responsivas.filter(r => {
        if (!filtroBusqueda) return true;
        const texto = [r.FolioTicket, r.NoSerie, r.IMEI1, r.IMEI2, r.NoTelefono, r.NombreRecibe, r.Cartera, r.Tipo, r.Marca, r.Modelo].filter(Boolean).join(' ').toLowerCase();
        return texto.includes(filtroBusqueda);
    });

    tablaBody.innerHTML = '';

    if (listaFiltrada.length === 0) {
        sinResultados.classList.remove('oculto');
        if (sinResultadosTxt) {
            sinResultadosTxt.textContent = vistaActual === 'canceladas'
                ? 'No hay responsivas canceladas con ese criterio.'
                : 'No se encontraron responsivas con ese criterio.';
        }
        cardTabla.style.display = 'none';
        pagResponsivas.mostrar(false);
        return;
    }

    sinResultados.classList.add('oculto');
    cardTabla.style.display = '';
    pagResponsivas.mostrar(true);

    const esVistaCanceladas = (vistaActual === 'canceladas');
    const paginas = pagResponsivas.recortar(listaFiltrada);

    paginas.forEach(r => {
        const tr = document.createElement('tr');
        const reglas = obtenerReglas({ Tipo: r.Tipo, IMEI1: r.IMEI1, NoTelefono: r.NoTelefono });

        const tipoMarca = [r.Tipo, r.Marca, r.Modelo].filter(Boolean).join(' ');
        const serieHtml = r.NoSerie ? `<span class="serie">SN: ${escaparHTML(r.NoSerie)}</span>` : '';
        const imeiHtml  = (reglas.requiereIMEI && r.IMEI1) ? `<span class="extra">IMEI: ${escaparHTML(r.IMEI1)}</span>` : '';
        const telHtml   = (reglas.requiereTelefono && r.NoTelefono) ? `<span class="extra">Tel: ${escaparHTML(r.NoTelefono)}</span>` : '';

        const activoHtml = `
            <div class="activo-info">
                <span class="tipo-marca">${reglas.icono} ${escaparHTML(tipoMarca || '—')}</span>
                ${serieHtml}
                ${imeiHtml}
                ${telHtml}
            </div>`;

        const personaHtml = `
            <div class="persona-info">
                <span class="nombre">${escaparHTML(r.NombreRecibe)}</span>
                ${r.PuestoRecibe ? `<span class="puesto">${escaparHTML(r.PuestoRecibe)}</span>` : ''}
            </div>`;

        tr.innerHTML = `
            <td data-label="Folio"><span class="folio-ticket">${escaparHTML(r.FolioTicket)}</span></td>
            <td data-label="Activo">${activoHtml}</td>
            <td data-label="Persona">${personaHtml}</td>
            <td data-label="Cartera">${escaparHTML(r.Cartera ?? '—')}</td>
            <td data-label="F. Asignación"><span class="fecha">${formatearFecha(r.FechaAsignacion)}</span></td>
            <td data-label="F. Devolución"><span class="fecha">${formatearFecha(r.FechaDevolucionReal || r.FechaDevolucionProgramada)}</span></td>
            <td data-label="Estatus"><span class="badge-estatus badge-estatus-${escaparHTML(r.EstatusResponsiva)}">${escaparHTML(r.EstatusResponsiva)}</span></td>
            <td class="acciones-tabla" data-label="Acciones"></td>
        `;

        const celda = tr.querySelector('.acciones-tabla');

        if (esVistaCanceladas) {
            celda.appendChild(crearBotonAccion(iconoOjo(), 'Ver detalle', 'ver', () => verDetalle(r.IdResponsiva), 'af-resp:listado:ver'));
            celda.appendChild(crearBotonAccion(iconoOjo(), 'Ver PDF', 'ver', () => verPDFResponsiva(r.IdResponsiva, r.FolioTicket), 'af-resp:pdf'));
            celda.appendChild(crearBotonAccion(iconoGuardar(), 'Guardar PDF', 'guardar', () => guardarPDFResponsiva(r.IdResponsiva, r.FolioTicket), 'af-resp:pdf'));
            /* Purga física: sólo tiene sentido aquí, en Canceladas. */
            celda.appendChild(crearBotonAccion(iconoPapelera(), 'Eliminar definitivamente', 'definitivo', () => eliminarDefinitivoResponsiva(r.IdResponsiva, r.FolioTicket), 'af-resp:eliminar'));
            tablaBody.appendChild(tr);
            return;
        }

        /* ---- Vista ACTIVAS ---- */
        celda.appendChild(crearBotonAccion(iconoEditar(), 'Editar', 'editar', () => abrirEdicion(r.IdResponsiva), 'af-resp:editar'));
        celda.appendChild(crearBotonAccion(iconoOjo(), 'Ver PDF', 'ver', () => verPDFResponsiva(r.IdResponsiva, r.FolioTicket), 'af-resp:pdf'));
        celda.appendChild(crearBotonAccion(iconoGuardar(), 'Guardar PDF', 'guardar', () => guardarPDFResponsiva(r.IdResponsiva, r.FolioTicket), 'af-resp:pdf'));

        if (r.EstatusResponsiva === 'ASIGNADO' || r.EstatusResponsiva === 'PENDIENTE') {
            celda.appendChild(crearBotonAccion(iconoDevolver(), 'Registrar devolución', 'exito', () => devolverResponsiva(r.IdResponsiva, r.NombreRecibe), 'af-resp:devolver'));
            celda.appendChild(crearBotonAccion(iconoCancelar(), 'Cancelar responsiva', 'eliminar', () => cancelarResponsiva(r.IdResponsiva, r.FolioTicket), 'af-resp:eliminar'));
        }

        tablaBody.appendChild(tr);
    });
}

/* =========================================================
   TABS DE VISTA
   ========================================================= */
tabsVista.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-vista');
    if (!btn || btn.classList.contains('activo')) return;

    tabsVista.querySelectorAll('.tab-vista').forEach(t => t.classList.remove('activo'));
    btn.classList.add('activo');

    vistaActual = btn.dataset.vista;

    if (filtroEstatusWrap) {
        filtroEstatusWrap.classList.toggle('oculto', vistaActual === 'canceladas');
    }

    btnNuevo.disabled = (vistaActual === 'canceladas');
    btnNuevo.style.opacity = (vistaActual === 'canceladas') ? '0.5' : '';

    inputBusqueda.value = '';
    filtroBusqueda = '';
    btnLimpiarBusq.classList.add('oculto');
    pagResponsivas.reiniciar();

    cargarResponsivas();
});

/* =========================================================
   BUSCADOR Y FILTROS
   ========================================================= */
inputBusqueda.addEventListener('input', () => {
    filtroBusqueda = inputBusqueda.value.trim().toLowerCase();
    btnLimpiarBusq.classList.toggle('oculto', !filtroBusqueda);
    pagResponsivas.reiniciar();
    renderTabla();
});

function limpiarBusqueda() {
    inputBusqueda.value = '';
    filtroBusqueda = '';
    btnLimpiarBusq.classList.add('oculto');
    pagResponsivas.reiniciar();
    renderTabla();
}
btnLimpiarBusq.addEventListener('click', limpiarBusqueda);
btnLimpiarVacio.addEventListener('click', limpiarBusqueda);

filtroEstatus.addEventListener('change', () => {
    filtros.idEstatus = filtroEstatus.value;
    pagResponsivas.reiniciar();
    cargarResponsivas();
});

btnLimpiarFiltro.addEventListener('click', () => {
    filtros.idEstatus = '';
    filtroEstatus.value = '';
    pagResponsivas.reiniciar();
    cargarResponsivas();
});

/* =========================================================
   MODAL
   ========================================================= */
function abrirModal() {
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
}
function cerrarModal() {
    modal.style.display = 'none';
    document.body.style.overflow = '';
    ocultarMensaje();
    modoEdicion = false;
    idEditando = null;
    activoActual = null;
    selActivo.disabled = false;
}

document.getElementById('modal-cerrar').addEventListener('click', cerrarModal);
modal.addEventListener('click', (e) => { if (e.target === modal) cerrarModal(); });
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.style.display === 'flex') cerrarModal();
});

/* =========================================================
   INFO DEL ACTIVO
   ========================================================= */
selActivo.addEventListener('change', () => {
    const id = parseInt(selActivo.value, 10);
    const a = activosDisp.find(x => x.IdActivoFijoEQ === id);

    if (!a) {
        infoActivo.classList.add('oculto');
        infoActivo.innerHTML = '';
        inpTipoResp.value = '';
        aplicarReglasActivo(null);
        return;
    }

    aplicarReglasActivo(a);
    const reglas = obtenerReglas(a);
    const marcaModelo = [a.Marca, a.Modelo].filter(Boolean).join(' ') || '—';

    let html = `<div class="info-activo-tipo">${reglas.icono} <strong>${escaparHTML(a.Tipo)}</strong> — ${escaparHTML(marcaModelo)}</div><div class="info-activo-grid">`;
    if (a.NoSerie)    html += `<div><b>Serie:</b> ${escaparHTML(a.NoSerie)}</div>`;
    if (reglas.requiereIMEI && a.IMEI1) html += `<div><b>IMEI 1:</b> ${escaparHTML(a.IMEI1)}</div>`;
    if (reglas.requiereIMEI && a.IMEI2) html += `<div><b>IMEI 2:</b> ${escaparHTML(a.IMEI2)}</div>`;
    if (reglas.requiereTelefono && a.NoTelefono) html += `<div><b>Teléfono:</b> ${escaparHTML(a.NoTelefono)}</div>`;
    html += `<div><b>Usuario de inventario:</b> ${escaparHTML(a.UsuarioAsignado || 'Sin usuario registrado')}</div>`;
    html += `<div><b>Responsiva activa:</b> No; disponible para asignar</div>`;
    if (reglas.esLaptop) {
        if (a.Procesador)     html += `<div><b>Procesador:</b> ${escaparHTML(a.Procesador)}</div>`;
        if (a.MemoriaRAM)     html += `<div><b>RAM:</b> ${escaparHTML(a.MemoriaRAM)}</div>`;
        if (a.Almacenamiento) html += `<div><b>Almacenamiento:</b> ${escaparHTML(a.Almacenamiento)}</div>`;
    }
    if (a.PrecioActivo) html += `<div><b>Precio:</b> $${Number(a.PrecioActivo).toLocaleString('es-MX', { minimumFractionDigits: 2 })}</div>`;
    html += '</div>';

    infoActivo.innerHTML = html;
    infoActivo.classList.remove('oculto');
});

/* =========================================================
   LIMPIAR FORMULARIO
   ========================================================= */
function limpiarFormulario() {
    selActivo.value = '';
    inpFolio.value = '';
    inpTipoResp.value = '';
    inpFechaAsig.value = hoyISO();
    inpFechaDev.value = '';
    /* En alta el estatus sí se elige (ASIGNADO o PENDIENTE); una vez
       guardada la responsiva sólo lo mueven Devolver o Cancelar. */
    selEstatus.value = 'ASIGNADO';
    selEstatus.disabled = false;
    if (notaEstatus) notaEstatus.classList.add('oculto');
    selMotivo.value = '';
    selProyecto.value = '';
    selDescripcion.value = '';
    poblarUsuariosAsignados('');
    puestoAutollenado = '';
    correoAutollenado = '';
    selPuestoRecibe.value = '';
    inpCorreoRecibe.value = '';
    selCartera.value = '';
    inpObservaciones.value = '';
    selNombreEntrega.value = '';
    selPuestoEntrega.value = '';
    selAreaEntrega.value = '';

    const inpIMEI = document.getElementById('imei-1');
    if (inpIMEI) inpIMEI.value = '';
    const inpIMEI2 = document.getElementById('imei-2');
    if (inpIMEI2) inpIMEI2.value = '';
    const inpTel = document.getElementById('telefono-receptor');
    if (inpTel) inpTel.value = '';

    infoActivo.classList.add('oculto');
    infoActivo.innerHTML = '';
    selActivo.disabled = false;
    limpiarBuscadorSelect(inpBuscarActivo, selActivo);
    limpiarBuscadorSelect(inpBuscarNombreEntrega, selNombreEntrega);
    aplicarReglasActivo(null);
}

/* =========================================================
   NUEVO
   ========================================================= */
btnNuevo.addEventListener('click', async () => {
    if (vistaActual === 'canceladas') return;
    modoEdicion = false;
    idEditando = null;
    modalTitulo.textContent = 'Nueva responsiva';
    await cargarActivosDisponibles();
    limpiarFormulario();
    ocultarMensaje();
    abrirModal();
    selActivo.focus();
});

/* =========================================================
   EDITAR
   ========================================================= */
async function abrirEdicion(id) {
    const r = responsivas.find(x => x.IdResponsiva === id);
    if (!r) { alertaError('Responsiva no encontrada'); return; }

    modoEdicion = true;
    idEditando = id;
    modalTitulo.textContent = 'Editar responsiva';

    await cargarActivosDisponibles();

    const existe = activosDisp.find(a => a.IdActivoFijoEQ === r.IdActivoFijoEQ);
    if (!existe) {
        const opt = document.createElement('option');
        opt.value = r.IdActivoFijoEQ;
        opt.textContent = `[${r.Tipo}] ${r.Marca ?? ''} ${r.Modelo ?? ''} — ${r.NoSerie || r.IMEI1 || ''}`;
        selActivo.appendChild(opt);
    }
    selActivo.value = r.IdActivoFijoEQ;
    selActivo.disabled = true;
    // En edición el activo no se puede cambiar: el buscador también se bloquea.
    limpiarBuscadorSelect(inpBuscarActivo, selActivo);

    const activoParaReglas = existe || {
        Tipo: r.Tipo, Marca: r.Marca, Modelo: r.Modelo, NoSerie: r.NoSerie, IMEI1: r.IMEI1, IMEI2: r.IMEI2,
        NoTelefono: r.NoTelefono, PrecioActivo: r.PrecioActivo, RequiereIMEI: r.RequiereIMEI, RequiereTelefono: r.RequiereTelefono
    };
    aplicarReglasActivo(activoParaReglas);

    inpFolio.value         = r.FolioTicket ?? '';
    inpTipoResp.value      = r.TipoResponsiva ?? r.Tipo ?? '';
    inpFechaAsig.value     = fechaAInput(r.FechaAsignacion);
    inpFechaDev.value      = fechaAInput(r.FechaDevolucionProgramada);
    /* Una responsiva guardada no se cambia de estatus a mano: el backend lo
       rechaza y el activo quedaría desincronizado. Sólo Devolver o Cancelar. */
    selEstatus.value       = r.EstatusResponsiva ?? 'ASIGNADO';
    selEstatus.disabled    = true;
    if (notaEstatus) notaEstatus.classList.remove('oculto');
    selMotivo.value        = r.MotivoSalida ?? '';
    selProyecto.value      = r.NombreProyecto ?? '';
    selDescripcion.value   = r.DescripcionSolicitud ?? '';
    poblarUsuariosAsignados(r.NombreRecibe ?? '');
    /* Los datos de la responsiva guardada mandan sobre lo que autollenó el
       catálogo: sólo se respeta lo capturado en su momento. */
    puestoAutollenado = '';
    correoAutollenado = '';
    selPuestoRecibe.value  = r.IdPuesto != null ? String(r.IdPuesto) : '';
    inpCorreoRecibe.value  = r.CorreoRecibe ?? '';
    selCartera.value       = r.IdCartera != null ? String(r.IdCartera) : '';
    pintarChipsCartera(personaElegida?.Carteras || []);
    inpObservaciones.value = r.Observaciones ?? '';
    selNombreEntrega.value = r.IdUsuarioEntrega != null ? String(r.IdUsuarioEntrega) : '';
    selPuestoEntrega.value = String(puestosEntrega.find(x => x.Nombre === r.PuestoEntrega)?.IdPuestoEntregaResponsiva ?? '');
    selAreaEntrega.value = String(catalogosResponsiva.areasEntregaResponsiva.find(x => x.Nombre === r.AreaEntrega)?.IdAreaEntregaResponsiva ?? '');

    const inpIMEI = document.getElementById('imei-1');
    if (inpIMEI) inpIMEI.value = r.IMEI1 ?? '';
    const inpIMEI2 = document.getElementById('imei-2');
    if (inpIMEI2) inpIMEI2.value = r.IMEI2 ?? '';
    const inpTel = document.getElementById('telefono-receptor');
    if (inpTel) inpTel.value = r.NoTelefono ?? '';

    const reglas = obtenerReglas(activoParaReglas);
    const marcaModelo = [r.Tipo, r.Marca, r.Modelo].filter(Boolean).join(' ');
    let html = `<div class="info-activo-tipo">${reglas.icono} <strong>${escaparHTML(r.Tipo)}</strong> — ${escaparHTML(marcaModelo)}</div><div class="info-activo-grid">`;
    if (r.NoSerie) html += `<div><b>Serie:</b> ${escaparHTML(r.NoSerie)}</div>`;
    if (reglas.requiereIMEI && r.IMEI1) html += `<div><b>IMEI 1:</b> ${escaparHTML(r.IMEI1)}</div>`;
    if (reglas.requiereTelefono && r.NoTelefono) html += `<div><b>Teléfono:</b> ${escaparHTML(r.NoTelefono)}</div>`;
    html += `<div><b>Usuario de inventario:</b> ${escaparHTML(r.UsuarioAsignado || 'Sin usuario registrado')}</div>`;
    html += '</div>';
    infoActivo.innerHTML = html;
    infoActivo.classList.remove('oculto');

    ocultarMensaje();
    abrirModal();
}

/* =========================================================
   VER DETALLE
   ========================================================= */
async function verDetalle(id) {
    const r = responsivas.find(x => x.IdResponsiva === id);
    if (!r) { alertaError('Responsiva no encontrada'); return; }

    const reglas = obtenerReglas({ Tipo: r.Tipo, IMEI1: r.IMEI1, NoTelefono: r.NoTelefono });

    let activoHtml = `
        <div class="det-linea"><b>Tipo:</b> ${escaparHTML(r.Tipo ?? '—')}</div>
        <div class="det-linea"><b>Marca / Modelo:</b> ${escaparHTML([r.Marca, r.Modelo].filter(Boolean).join(' ') || '—')}</div>
        ${r.NoSerie ? `<div class="det-linea"><b>Serie:</b> ${escaparHTML(r.NoSerie)}</div>` : ''}
    `;
    if (reglas.requiereIMEI && r.IMEI1) activoHtml += `<div class="det-linea"><b>IMEI 1:</b> ${escaparHTML(r.IMEI1)}</div>`;
    if (reglas.requiereIMEI && r.IMEI2) activoHtml += `<div class="det-linea"><b>IMEI 2:</b> ${escaparHTML(r.IMEI2)}</div>`;
    if (reglas.requiereTelefono && r.NoTelefono) activoHtml += `<div class="det-linea"><b>Teléfono:</b> ${escaparHTML(r.NoTelefono)}</div>`;

    const html = `
        <div class="detalle-resp">
            <div class="det-seccion">
                <div class="det-titulo">Ticket</div>
                <div class="det-linea"><b>Folio:</b> ${escaparHTML(r.FolioTicket)}</div>
                <div class="det-linea"><b>Estatus:</b> ${escaparHTML(r.EstatusResponsiva)}</div>
                <div class="det-linea"><b>Tipo:</b> ${escaparHTML(r.TipoResponsiva ?? '—')}</div>
                <div class="det-linea"><b>Motivo de salida:</b> ${escaparHTML(r.MotivoSalida ?? '—')}</div>
                <div class="det-linea"><b>Proyecto / servicio:</b> ${escaparHTML(r.NombreProyecto ?? '—')}</div>
                <div class="det-linea"><b>Descripción:</b> ${escaparHTML(r.DescripcionSolicitud ?? '—')}</div>
                <div class="det-linea"><b>Fecha asignación:</b> ${formatearFecha(r.FechaAsignacion)}</div>
                <div class="det-linea"><b>Fecha devolución:</b> ${formatearFecha(r.FechaDevolucionReal || r.FechaDevolucionProgramada)}</div>
            </div>
            <div class="det-seccion">
                <div class="det-titulo">Activo</div>
                ${activoHtml}
            </div>
            <div class="det-seccion">
                <div class="det-titulo">Persona</div>
                <div class="det-linea"><b>Nombre:</b> ${escaparHTML(r.NombreRecibe)}</div>
                ${r.PuestoRecibe ? `<div class="det-linea"><b>Puesto:</b> ${escaparHTML(r.PuestoRecibe)}</div>` : ''}
                <div class="det-linea"><b>Cartera:</b> ${escaparHTML(r.Cartera ?? '—')}</div>
                ${r.CorreoRecibe ? `<div class="det-linea"><b>Correo:</b> ${escaparHTML(r.CorreoRecibe)}</div>` : ''}
            </div>
            <div class="det-seccion">
                <div class="det-titulo">Quien entrega</div>
                <div class="det-linea"><b>Nombre:</b> ${escaparHTML(r.NombreEntrega ?? '—')}</div>
                <div class="det-linea"><b>Puesto:</b> ${escaparHTML(r.PuestoEntrega ?? '—')}</div>
                <div class="det-linea"><b>Área:</b> ${escaparHTML(r.AreaEntrega ?? '—')}</div>
            </div>
            ${r.Observaciones ? `
            <div class="det-seccion">
                <div class="det-titulo">Observaciones</div>
                <div class="det-linea">${escaparHTML(r.Observaciones)}</div>
            </div>` : ''}
        </div>
    `;

    Swal.fire({
        title: `Folio ${escaparHTML(r.FolioTicket)}`,
        width: '820px',
        html,
        showCloseButton: true,
        showConfirmButton: false,
        customClass: { popup: 'cl-historico' }
    });
}

/* =========================================================
   GUARDAR
   ========================================================= */
formulario.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (guardando) return;

    if (!modoEdicion && !selActivo.value) {
        mostrarMensaje('Debes seleccionar un activo.', 'error');
        return;
    }
    if (!inpFolio.value.trim()) {
        mostrarMensaje('El folio es obligatorio.', 'error');
        return;
    }
    if (!inpFechaAsig.value) {
        mostrarMensaje('La fecha de asignación es obligatoria.', 'error');
        return;
    }
    /* Quien escribe el nombre completo sin pulsar una coincidencia no debe
       quedarse atorado: aquí se resuelve contra el catálogo (y de paso se
       autollenan cartera, puesto y correo). */
    if (!inpNombreRecibe.value.trim() && inpPersonaBuscar?.value.trim()) {
        elegirPersona(inpPersonaBuscar.value);
    }
    if (!inpNombreRecibe.value.trim()) {
        mostrarMensaje('El nombre de quien recibe es obligatorio.', 'error');
        return;
    }
    if (!selCartera.value) {
        mostrarMensaje('Selecciona una cartera activa.', 'error');
        return;
    }
    if (!selNombreEntrega.value || !selPuestoEntrega.value || !selAreaEntrega.value) {
        mostrarMensaje('Selecciona el usuario, puesto y área de quien entrega.', 'error');
        return;
    }

    const activo = activosDisp.find(a => a.IdActivoFijoEQ === parseInt(selActivo.value, 10)) || activoActual;
    const reglas = obtenerReglas(activo);

    const inpIMEI  = document.getElementById('imei-1');
    const inpIMEI2 = document.getElementById('imei-2');
    const inpTel   = document.getElementById('telefono-receptor');

    if (reglas.requiereIMEI) {
        if (inpIMEI && !inpIMEI.value.trim()) {
            mostrarMensaje('El IMEI 1 es obligatorio para este tipo de activo.', 'error');
            return;
        }
    }
    if (reglas.requiereTelefono) {
        if (inpTel && !inpTel.value.trim()) {
            mostrarMensaje('El teléfono es obligatorio para este tipo de activo.', 'error');
            return;
        }
    }

    const datos = {
        IdActivoFijoEQ:    parseInt(selActivo.value, 10),
        FolioTicket:       inpFolio.value.trim(),
        TipoResponsiva:    inpTipoResp.value.trim() || null,
        FechaAsignacion:   inpFechaAsig.value,
        FechaDevolucionProgramada: inpFechaDev.value || null,
        EstatusResponsiva: selEstatus.value,
        MotivoSalida:      selMotivo.value || null,
        NombreProyecto:    selProyecto.value || null,
        DescripcionSolicitud: selDescripcion.value || null,
        Observaciones:     inpObservaciones.value.trim() || null,
        NombreRecibe:      inpNombreRecibe.value.trim(),
        CorreoRecibe:      inpCorreoRecibe.value.trim() || null,
        IdCartera:         selCartera.value ? parseInt(selCartera.value, 10) : null,
        IdPuesto:          selPuestoRecibe.value ? parseInt(selPuestoRecibe.value, 10) : null,
        IdUsuarioEntrega:  selNombreEntrega.value ? parseInt(selNombreEntrega.value, 10) : null,
        IdPuestoEntrega:   selPuestoEntrega.value ? parseInt(selPuestoEntrega.value, 10) : null,
        IdAreaEntregaResponsiva: selAreaEntrega.value ? parseInt(selAreaEntrega.value, 10) : null,
        AreaEntrega:       catalogosResponsiva.areasEntregaResponsiva.find(x => String(x.IdAreaEntregaResponsiva) === selAreaEntrega.value)?.Nombre || null
    };

    setGuardando(true);
    try {
        let res;
        if (modoEdicion && idEditando !== null) {
            res = await window.api.activoFijo.responsivas.actualizar(idEditando, datos);
        } else {
            res = await window.api.activoFijo.responsivas.crear(datos);
        }

        if (res && res.ok) {
            cerrarModal();
            await cargarResponsivas();
            await cargarActivosDisponibles();
            await alertaExito('Guardado correctamente', res.mensaje || (modoEdicion ? 'Responsiva actualizada.' : 'Responsiva creada.'));
        } else {
            mostrarMensaje(res?.mensaje || 'No se pudo guardar.', 'error');
        }
    } catch (err) {
        mostrarMensaje('Error: ' + err.message, 'error');
    } finally {
        setGuardando(false);
    }
});

/* =========================================================
   VER PDF
   ========================================================= */
async function verPDFResponsiva(id, folio) {
    Swal.fire({
        title: 'Generando vista previa...',
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const res = await window.api.activoFijo.responsivas.verPDF(id);
        Swal.close();

        if (!res || !res.ok) {
            alertaError('No se pudo generar el PDF', res?.mensaje || 'Error desconocido');
            return;
        }

        await alertaExito('PDF abierto en el visor del sistema');
    } catch (err) {
        Swal.close();
        alertaError('Error al generar PDF', err.message);
    }
}

/* =========================================================
   GUARDAR PDF
   ========================================================= */
async function guardarPDFResponsiva(id, folio) {
    const conf = await Swal.fire({
        icon: 'question',
        title: '¿Guardar PDF en disco?',
        html: `Se generará el PDF del folio <strong>${escaparHTML(folio)}</strong> y podrás elegir dónde guardarlo. La ruta no se guardará en la responsiva.`,
        showCloseButton: true,
        confirmButtonText: 'Sí, guardar',
        buttonsStyling: false,
        customClass: {
            popup: 'cl-confirm',
            confirmButton: 'swal2-confirm swal2-styled'
        }
    });

    if (!conf.isConfirmed) return;

    Swal.fire({
        title: 'Generando PDF...',
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading()
    });

    try {
        const res = await window.api.activoFijo.responsivas.guardarPDF(id);
        Swal.close();

        if (res && res.ok) {
            await Swal.fire({
                icon: 'success',
                title: 'PDF guardado',
                html: `Se guardó en:<br><code>${escaparHTML(res.ruta)}</code>`,
                showCloseButton: true,
                confirmButtonText: 'Aceptar',
                buttonsStyling: false,
                customClass: {
                    popup: 'cl-confirm',
                    confirmButton: 'swal2-confirm swal2-styled'
                }
            });
        } else if (res && res.mensaje === 'Cancelado') {
            // Cancelado por el usuario
        } else {
            alertaError('No se pudo guardar el PDF', res?.mensaje || 'Error desconocido');
        }
    } catch (err) {
        Swal.close();
        alertaError('Error al guardar PDF', err.message);
    }
}

/* =========================================================
   DEVOLVER — fecha con input date custom (sin nativo)
   ========================================================= */
async function devolverResponsiva(id, nombrePersona) {
    const resultado = await Swal.fire({
        icon: 'question',
        title: '¿Registrar devolución?',
        html: `
            <div>El activo será liberado de <strong>${escaparHTML(nombrePersona)}</strong> y volverá a estar disponible para reasignar.</div>
            <div class="campo-motivo" id="fecha-dev-wrap">
                <label for="fecha-dev">Fecha de devolución</label>
                <input type="date" id="fecha-dev" value="${hoyISO()}" style="display:block;width:100%;box-sizing:border-box;height:46px;padding:0 14px;border:1.5px solid var(--gray-200);border-radius:11px;font-size:0.9rem;font-family:var(--font-sans);color:var(--gray-800);background:#fff;outline:none;transition:border-color 0.18s ease, box-shadow 0.18s ease;">
                <div class="error-texto">La fecha es obligatoria.</div>
            </div>
        `,
        showCloseButton: true,
        confirmButtonText: 'Sí, devolver',
        buttonsStyling: false,
        customClass: {
            popup: 'cl-confirm',
            confirmButton: 'swal2-confirm swal2-styled'
        },
        didOpen: () => {
            const inp = document.getElementById('fecha-dev');
            if (inp) {
                inp.focus();
                inp.addEventListener('input', () => {
                    document.getElementById('fecha-dev-wrap')?.classList.remove('error');
                });
            }
        },
        preConfirm: () => {
            const inp = document.getElementById('fecha-dev');
            const val = inp ? inp.value : '';
            if (!val) {
                document.getElementById('fecha-dev-wrap')?.classList.add('error');
                if (inp) inp.focus();
                return false;
            }
            return val;
        }
    });

    if (!resultado.isConfirmed) return;
    const fechaDev = resultado.value;

    try {
        const res = await window.api.activoFijo.responsivas.devolver(id, fechaDev, null);
        if (res && res.ok) {
            await cargarResponsivas();
            await cargarActivosDisponibles();
            await alertaExito('Devolución registrada', res.mensaje || 'El activo se liberó correctamente.');
        } else {
            alertaError('No se pudo devolver', res?.mensaje || 'Error desconocido');
        }
    } catch (err) {
        alertaError('Error al devolver', err.message);
    }
}

/* =========================================================
   CANCELAR — textarea custom (sin input nativo)
   ========================================================= */
async function cancelarResponsiva(id, folio) {
    const resultado = await Swal.fire({
        icon: 'warning',
        title: '¿Cancelar responsiva?',
        html: `
            <div>Se cancelará la responsiva del folio <strong>${escaparHTML(folio)}</strong>.<br><br>
               La responsiva quedará como <b>histórico</b> en la pestaña <b>Canceladas</b>.<br>
               El activo volverá a estar <b>disponible</b>.<br><br>
               <b>Nota:</b> si necesitas volver a asignar este activo, deberás crear una <b>nueva responsiva</b>.</div>
            <div class="campo-motivo" id="motivo-cancel-wrap">
                <label for="motivo-cancel">Motivo de la cancelación</label>
                <textarea id="motivo-cancel" maxlength="500" rows="3"
                          placeholder="Ej. Error de captura, asignación duplicada, cancelación de ticket..."></textarea>
                <div class="error-texto">El motivo es obligatorio.</div>
            </div>
        `,
        showCloseButton: true,
        confirmButtonText: 'Sí, cancelar',
        buttonsStyling: false,
        customClass: {
            popup: 'cl-confirm cl-confirm-peligro',
            confirmButton: 'swal2-confirm swal2-styled cl-peligro'
        },
        didOpen: () => {
            const ta = document.getElementById('motivo-cancel');
            if (ta) {
                ta.focus();
                ta.addEventListener('input', () => {
                    document.getElementById('motivo-cancel-wrap')?.classList.remove('error');
                });
            }
        },
        preConfirm: () => {
            const ta = document.getElementById('motivo-cancel');
            const val = ta ? ta.value.trim() : '';
            if (!val) {
                document.getElementById('motivo-cancel-wrap')?.classList.add('error');
                if (ta) ta.focus();
                return false;
            }
            return val;
        }
    });

    if (!resultado.isConfirmed) return;
    const motivo = resultado.value;

    try {
        const res = await window.api.activoFijo.responsivas.eliminar(id, motivo);
        if (res && res.ok) {
            await cargarResponsivas();
            await cargarActivosDisponibles();
            await alertaExito('Responsiva cancelada', res.mensaje || 'Se movió al histórico correctamente.');
        } else {
            alertaError('No se pudo cancelar', res?.mensaje || 'Error desconocido');
        }
    } catch (err) {
        alertaError('Error al cancelar', err.message);
    }
}

/* =========================================================
   ELIMINAR DEFINITIVAMENTE (purga física)
   Sólo para responsivas ya CANCELADAS. El backend vuelve a validarlo,
   así que el botón nunca puede borrar una responsiva activa.
   ========================================================= */
async function eliminarDefinitivoResponsiva(id, folio) {
    const nombre = folio || ('#' + id);

    const resultado = await Swal.fire({
        icon: 'error',
        title: '¿Eliminar definitivamente?',
        html: `
            <div>Se borrará de la base de datos la responsiva <strong>${escaparHTML(nombre)}</strong>
            junto con su histórico asociado.</div>
            <div style="margin-top:.65rem;"><strong>Esta acción no se puede deshacer.</strong><br>
            Si sólo querías conservarla como histórico, cierra esta ventana y déjala en esta pestaña.</div>
        `,
        showCloseButton: true,
        confirmButtonText: 'Sí, eliminar definitivamente',
        buttonsStyling: false,
        customClass: {
            popup: 'cl-confirm cl-confirm-peligro',
            confirmButton: 'swal2-confirm swal2-styled cl-peligro'
        }
    });

    if (!resultado.isConfirmed) return;

    try {
        const res = await window.api.activoFijo.responsivas.eliminarDefinitivo(id);
        if (res && res.ok) {
            await cargarResponsivas();
            await cargarActivosDisponibles();
            await alertaExito('Responsiva eliminada', res.mensaje || 'Se borró definitivamente.');
        } else {
            alertaError('No se pudo eliminar', res?.mensaje || 'Error desconocido');
        }
    } catch (err) {
        alertaError('Error al eliminar', err.message);
    }
}

/* =========================================================
   NAVEGACIÓN
   ========================================================= */
document.getElementById('btn-volver').addEventListener('click', () => {
    window.api.volverMenu();
});

/* Altas de celulares sin salir de Responsivas: el equipo que se acaba de
   asignar casi siempre es un teléfono, así que el alta por USB y el módulo
   de Celulares se abren desde aquí (mismas rutas y permisos del menú). */
document.getElementById('btn-alta-usb')?.addEventListener('click', () => {
    window.api.navegarModulo('activofijo_celulares_adb');
});
document.getElementById('btn-celulares')?.addEventListener('click', () => {
    window.api.navegarModulo('activofijo_celulares');
});

/* =========================================================
   INICIO
   ========================================================= */
(async () => {
    await cargarCatalogos();
    await cargarResponsivas();
})();