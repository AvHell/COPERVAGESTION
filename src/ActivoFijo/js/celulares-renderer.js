/* =========================================================
   ACTIVO FIJO — RENDERER DE CELULARES
   ---------------------------------------------------------
   Módulo aislado del inventario general (ver
   src/ActivoFijo/consultas/celulares.js y scripts/celulares-modulo.sql).

   Vistas: Celulares · Inventario de números · Eliminados · Catálogos
   Reutiliza el tema de responsivas.css y sólo los detalles propios
   de celulares.css (.cel-*).
   ========================================================= */
(function () {
    'use strict';

    const Swal = window.Swal;

    /* =========================================================
       ESTADO
       ========================================================= */
    let equipos          = [];
    let inventario       = [];
    let eliminados       = [];
    /* usuariosAsignados: catálogo ActivoFijoUsuariosAsignados (responsable
       del teléfono). usuarios: Usuarios del sistema (sólo lectura; sirve
       para saber quién hace el movimiento). */
    let catalogos        = { marcas: [], modelos: [], sistemasOperativos: [], accesorios: [], companias: [], coordinadores: [], gerentes: [], carteras: [], usuariosAsignados: [], puestos: [], usuarios: [] };
    let vistaActual      = 'celulares';
    let filtroBusqueda   = '';
    let filtroCartera    = '';
    let modoEdicion      = false;
    let idEditando       = null;
    let guardando        = false;
    let usuarioSesion    = null;
    let catalogoActivo   = 'marcas';

    /* Stock de números (chips / SIM) que todavía no viven en un teléfono.
       Se filtra en el servidor por estado y compañía (más la búsqueda). */
    let stock            = [];
    let stockEstado      = 'Disponible';
    let stockCompania    = '';
    /* Renglón del inventario abierto en el modal de detalle: lo usan los
       botones "Cambiar número" y "Ver movimientos". */
    let detalleInvActual = null;

    /* =========================================================
       REFERENCIAS DOM
       ========================================================= */
    const $ = id => document.getElementById(id);

    const tabsVista         = $('tabs-vista');
    const panelTitulo       = $('panel-titulo');
    const panelDescripcion  = $('panel-descripcion');
    const btnNuevo          = $('btn-nuevo');
    const btnExportar       = $('btn-exportar');
    const btnLimpiarFiltros = $('btn-limpiar-filtros');
    const filtroCarteraWrap = $('filtro-cartera-wrap');
    const filtroCarteraSel  = $('filtro-cartera');
    const inputBusqueda     = $('input-busqueda');
    const btnLimpiarBusq    = $('btn-limpiar-busqueda');
    const btnLimpiarVacio   = $('btn-limpiar-busqueda-vacio');
    const sinResultados     = $('sin-resultados');
    const sinResultadosTxt  = $('sin-resultados-texto');

    const vistaCelulares    = $('vista-celulares');
    const vistaInventario   = $('vista-inventario');
    const vistaEliminados   = $('vista-eliminados');
    const vistaCatalogos    = $('vista-catalogos');

    const tablaBody         = $('tabla-body');
    const inventarioCarteras= $('inventario-carteras');
    const tablaElimBody     = $('tabla-eliminados-body');
    const cardTabla         = $('card-tabla');
    const cardEliminados    = $('card-tabla-eliminados');
    const inventarioLineasCuenta = $('inventario-lineas-cuenta');
    const inventarioStockCuenta = $('inventario-stock-cuenta');
    const eliminadosCuenta  = $('eliminados-cuenta');

    const catTabs           = $('cat-tabs');
    const catPaneles        = $('cat-paneles');

    const modal             = $('modal-celular');
    const modalTitulo       = $('modal-titulo');
    const formulario        = $('formulario');
    const mensaje           = $('mensaje');
    const btnGuardar        = $('btn-guardar');

    const modalHistorial    = $('modal-historial');
    const historialTitulo   = $('historial-titulo');
    const historialBody     = $('historial-body');
    const historialVacio    = $('historial-vacio');
    const historialCerrar   = $('historial-cerrar');

    /* Modal de detalle del inventario de números: se abre al dar clic en
       una fila (nombre + teléfono) de las tarjetas por cartera. */
    const modalDetalleInv   = $('modal-detalle-inventario');
    const detalleInvTitulo  = $('detalle-inv-titulo');
    const detalleInvFicha   = $('detalle-inv-ficha');
    const detalleInvCerrar  = $('detalle-inv-cerrar');
    const btnCambiarNumero  = $('btn-cambiar-numero');
    const btnVerMovimientos = $('btn-ver-movimientos');

    /* Stock de números dentro de la vista Inventario. */
    const stockLista        = $('stock-lista');
    const stockVacio        = $('stock-vacio');
    const stockCuenta       = $('stock-cuenta');
    const stockFiltroEstado = $('stock-filtro-estado');
    const stockFiltroCompania = $('stock-filtro-compania');
    const btnAgregarNumeros = $('btn-agregar-numeros');

    /* Campos del formulario */
    const inpNombre         = $('cel-nombre');
    const selMarca          = $('cel-marca');
    const selModelo         = $('cel-modelo');
    const selSistemaOperativo = $('cel-sistema-operativo');
    const selAccesorios     = $('cel-accesorios');
    const inpImei1          = $('cel-imei1');
    const inpImei2          = $('cel-imei2');
    const inpTelefono       = $('cel-telefono');
    const selCompania       = $('cel-compania');
    const selUsuario        = $('cel-usuario');
    const inpBuscarUsuario  = $('buscar-cel-usuario');
    /* Puesto del responsable: catálogo dbo.ActivoFijoPuestos (obligatorio). */
    const selPuesto         = $('cel-puesto');
    const inpCorreo         = $('cel-correo');
    const selCartera        = $('cel-cartera');
    const selCoordinador    = $('cel-coordinador');
    const selGerente        = $('cel-gerente');
    const selGestor         = $('cel-gestor');
    const inpTelAnterior    = $('cel-telefono-anterior');
    /* "Quién asignó" ya no se elige: es el usuario del sistema que hace el
       movimiento, así que el campo es de sólo lectura. */
    const inpAsigno         = $('cel-asigno');
    const inpFechaAsig      = $('cel-fecha-asignacion');
    const inpLineaNueva     = $('cel-linea-nueva');
    const inpObservaciones  = $('cel-observaciones');

    /* Paginación de la tabla principal. Si el módulo Paginador no se
       cargó, el respaldo devuelve la lista completa y nada se rompe. */
    const paginador = window.Paginador && $('paginacion-celulares')
        ? window.Paginador.crear($('paginacion-celulares'), { alCambiar: () => pintarTabla() })
        : { recortar: lista => lista, reiniciar() {}, mostrar() {} };

    /* El inventario de números lleva una tabla y paginación por línea. */
    const paginadorInv = window.Paginador && $('paginacion-inventario')
        ? window.Paginador.crear($('paginacion-inventario'), { alCambiar: () => renderInventario() })
        : { recortar: lista => lista, reiniciar() {}, mostrar() {} };

    const VISTAS = {
        celulares: {
            titulo: 'Celulares',
            descripcion: 'Teléfonos registrados con su línea y responsable'
        },
        inventario: {
            titulo: 'Inventario de números',
            descripcion: 'Líneas activas con su IMEI, asesor y datos de la asignación'
        },
        eliminados: {
            titulo: 'Eliminados',
            descripcion: 'Teléfonos dados de baja; puedes restaurarlos o eliminarlos definitivamente'
        },
        catalogos: {
            titulo: 'Catálogos',
            descripcion: 'Marcas, modelos, sistemas operativos, accesorios y catálogos de gestión'
        }
    };

    /* =========================================================
       UTILIDADES
       ========================================================= */
    function escaparHTML(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function texto(valor) {
        const v = String(valor ?? '').trim();
        return v === '' ? null : v;
    }

    /* Las fechas llegan del backend como TEXTO ya en hora de México
       ('YYYY-MM-DD HH:mm:ss'). Se parten por regex a propósito: pasarlas por
       `new Date()` las interpretaría como hora local del equipo y las
       desplazaría 6 h (o las recorrería un día). Date queda como último
       recurso por si alguna fuente todavía entrega un objeto Date. */
    function partesFecha(valor) {
        if (valor instanceof Date) {
            if (isNaN(valor.getTime())) return null;
            return {
                anio: valor.getFullYear(), mes: valor.getMonth() + 1, dia: valor.getDate(),
                hora: valor.getHours(), minuto: valor.getMinutes()
            };
        }
        const s = String(valor ?? '').trim();
        if (!s) return null;
        const coincide = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
        if (coincide) {
            return {
                anio: Number(coincide[1]), mes: Number(coincide[2]), dia: Number(coincide[3]),
                hora: Number(coincide[4] || 0), minuto: Number(coincide[5] || 0)
            };
        }
        const d = new Date(s);
        if (isNaN(d.getTime())) return null;
        return {
            anio: d.getFullYear(), mes: d.getMonth() + 1, dia: d.getDate(),
            hora: d.getHours(), minuto: d.getMinutes()
        };
    }

    function dosDigitos(n) {
        return String(n).padStart(2, '0');
    }

    function formatearFecha(valor) {
        const f = partesFecha(valor);
        if (!f) return '—';
        return `${dosDigitos(f.dia)}/${dosDigitos(f.mes)}/${f.anio}`;
    }

    function formatearFechaHora(valor) {
        const f = partesFecha(valor);
        if (!f) return '—';
        return `${dosDigitos(f.dia)}/${dosDigitos(f.mes)}/${f.anio} ${dosDigitos(f.hora)}:${dosDigitos(f.minuto)}`;
    }

    function fechaAInput(valor) {
        const f = partesFecha(valor);
        if (!f) return '';
        return `${f.anio}-${dosDigitos(f.mes)}-${dosDigitos(f.dia)}`;
    }

    function hoyISO() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    /* La API devuelve array en las lecturas y { ok, mensaje } cuando
       rechaza por permisos o porque falta el esquema. */
    function esLista(res) {
        return Array.isArray(res);
    }

    function mensajeDeError(res, respaldo) {
        if (res && typeof res === 'object' && res.mensaje) return res.mensaje;
        return respaldo;
    }

    /* Nombre completo del usuario del sistema con la sesión abierta.
       Es el mismo criterio que usa el backend para el historial y el PDF
       (Nombres + Apellidos, con NombreUsuario de respaldo). */
    function nombreUsuarioSesion() {
        if (!usuarioSesion) return '';
        return ([usuarioSesion.Nombres, usuarioSesion.Apellidos].filter(Boolean).join(' ').trim()
            || usuarioSesion.NombreUsuario || '');
    }

    /* "Quién asignó" es de sólo lectura: lo pone el backend a partir de la
       sesión, aquí únicamente se muestra. */
    function pintarAsigno(valor) {
        if (!inpAsigno) return;
        inpAsigno.value = String(valor ?? '');
        inpAsigno.title = inpAsigno.value;
    }

    /* =========================================================
       MENSAJES DEL FORMULARIO
       ========================================================= */
    function mostrarMensaje(txt, tipo) {
        if (!mensaje) return;
        mensaje.textContent = txt;
        mensaje.className = 'alert ' + tipo;
        mensaje.classList.remove('oculto');
    }

    function ocultarMensaje() {
        if (!mensaje) return;
        mensaje.classList.add('oculto');
        mensaje.textContent = '';
    }

    function setGuardando(valor) {
        guardando = valor;
        if (!btnGuardar) return;
        btnGuardar.disabled = valor;
        const txt = btnGuardar.querySelector('.btn-text');
        const spin = btnGuardar.querySelector('.btn-spinner');
        if (txt) txt.textContent = valor ? 'Guardando...' : 'Guardar';
        if (spin) spin.classList.toggle('oculto', !valor);
    }

    /* =========================================================
       ALERTAS
       ========================================================= */
    function alertaExito(titulo, detalle = '') {
        return Swal.fire({
            icon: 'success',
            title: titulo,
            html: detalle ? `<p style="margin:0;">${escaparHTML(detalle)}</p>` : undefined,
            timer: 2100,
            timerProgressBar: true,
            showConfirmButton: false,
            showCloseButton: true,
            customClass: { popup: 'cl-alert' }
        });
    }

    function alertaError(titulo, detalle = '') {
        return Swal.fire({
            icon: 'error',
            title: titulo,
            html: detalle ? `<p style="margin:0;">${escaparHTML(detalle)}</p>` : undefined,
            showConfirmButton: false,
            showCloseButton: true,
            buttonsStyling: false,
            customClass: { popup: 'cl-alert cl-alert-error' }
        });
    }

    function toastExito(txt) {
        return Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'success',
            title: txt,
            showConfirmButton: false,
            timer: 1800,
            timerProgressBar: true,
            customClass: { popup: 'cl-toast' }
        });
    }

    /* La hoja oculta `.swal2-validation-message`; el aviso se pinta en
       nuestro propio nodo `.swal-cat-error` (patrón de responsivas). */
    function marcarErrorSwal(txt) {
        const contenedor = Swal.getHtmlContainer?.() || document;
        const aviso = contenedor.querySelector('.swal-cat-error');
        if (!aviso) return;
        aviso.textContent = txt;
        aviso.hidden = false;
    }

    function campoTextoSwal({ id, label, valor = '', max = 100, placeholder = '' }) {
        return `
            <label class="swal-cat-label" for="${id}">${escaparHTML(label)} <span class="req">*</span></label>
            <input id="${id}" type="text" class="swal-cat-input" maxlength="${max}"
                autocomplete="off" placeholder="${escaparHTML(placeholder)}"
                value="${escaparHTML(valor)}">`;
    }

    /* =========================================================
       ICONOS Y BOTONES DE ACCIÓN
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
    function iconoHistorial() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline></svg>`;
    }
    function iconoRestaurar() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>`;
    }
    function iconoPapelera() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M14.5 9.5l-5 5M9.5 9.5l5 5"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`;
    }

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
       BUSCADOR DENTRO DE LOS <select>
       ========================================================= */
    function normalizarBusqueda(txt) {
        return String(txt ?? '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase().trim();
    }

    function filtrarOpciones(select, txt) {
        if (!select) return;
        const q = normalizarBusqueda(txt);
        for (const op of select.options) {
            const visible = !q || op.value === select.value || normalizarBusqueda(op.textContent).includes(q);
            op.hidden = !visible;
        }
    }

    function conectarBuscadorSelect(input, select) {
        if (!input || !select) return;
        const aplicar = () => filtrarOpciones(select, input.value);
        input.addEventListener('input', aplicar);
        input.addEventListener('search', aplicar);
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); aplicar(); }
        });
    }

    conectarBuscadorSelect(inpBuscarUsuario, selUsuario);

    /* Las líneas telefónicas sólo aceptan dígitos y máximo 10: respaldo del
       pattern del HTML cuando el valor se pega desde otra aplicación
       (guiones, espacios, lada). El backend vuelve a normalizar. */
    function soloDiezDigitos(input) {
        if (!input) return;
        const limpiar = () => {
            const limpio = input.value.replace(/\D/g, '').slice(0, 10);
            if (limpio !== input.value) input.value = limpio;
        };
        input.addEventListener('input', limpiar);
        input.addEventListener('paste', () => setTimeout(limpiar, 0));
    }
    soloDiezDigitos(inpTelefono);
    soloDiezDigitos(inpTelAnterior);

    /* =========================================================
       CATÁLOGOS
       ========================================================= */
    const OPCIONES_CATALOGO = [
        { clave: 'marcas',        titulo: 'Marcas',        etiqueta: 'Marca',        articulo: 'una', tabla: 'CelularesMarcas',        pk: 'IdMarcaCelular' },
        { clave: 'modelos',       titulo: 'Modelos',       etiqueta: 'Modelo',       articulo: 'un',  tabla: 'CelularesModelos',       pk: 'IdModeloCelular' },
        { clave: 'sistemasOperativos', titulo: 'Sistemas operativos', etiqueta: 'Sistema operativo', articulo: 'un', tabla: 'CelularesSistemasOperativos', pk: 'IdSistemaOperativoCelular' },
        { clave: 'accesorios',    titulo: 'Accesorios',    etiqueta: 'Accesorio',    articulo: 'un',  tabla: 'CelularesAccesorios',    pk: 'IdAccesorioCelular' },
        { clave: 'companias',     titulo: 'Compañías',     etiqueta: 'Compañía',     articulo: 'una', tabla: 'CelularesCompanias',     pk: 'IdCompaniaCelular' },
        { clave: 'coordinadores', titulo: 'Coordinadores', etiqueta: 'Coordinador',  articulo: 'un',  tabla: 'CelularesCoordinadores', pk: 'IdCoordinadorCelular' },
        { clave: 'gerentes',      titulo: 'Gerentes',      etiqueta: 'Gerente',      articulo: 'un',  tabla: 'CelularesGerentes',      pk: 'IdGerenteCelular' }
    ];

    /* Catálogos que NO son del módulo: se administran en Activo Fijo y aquí
       sólo se leen (y se dan de alta al vuelo desde el formulario). Se
       mantienen fuera de OPCIONES_CATALOGO para que la pestaña Catálogos
       siga mostrando únicamente los catálogos propios de celulares. */
    const CATALOGOS_EXTERNOS_FRONT = {
        usuariosAsignados: { clave: 'usuariosAsignados', etiqueta: 'Usuario asignado', articulo: 'un' },
        puestos:           { clave: 'puestos',           etiqueta: 'Puesto',           articulo: 'un' }
    };

    function configCatalogo(clave) {
        return OPCIONES_CATALOGO.find(c => c.clave === clave) ||
               CATALOGOS_EXTERNOS_FRONT[clave] ||
               null;
    }

    function opcionesDeCatalogo(clave) {
        return Array.isArray(catalogos[clave]) ? catalogos[clave] : [];
    }

    function llenarSelect(select, lista, marcador, valorActual) {
        if (!select) return;
        const valor = String(valorActual ?? '');
        const opciones = lista.map(x => `<option value="${escaparHTML(x.Id)}">${escaparHTML(x.Nombre)}</option>`).join('');
        /* Si el Id guardado ya no está activo, se conserva como opción
           histórica: editar un teléfono nunca debe perder su dato. */
        const faltaHistorico = valor && !lista.some(x => String(x.Id) === valor);
        select.innerHTML = `<option value="">${escaparHTML(marcador)}</option>` + opciones +
            (faltaHistorico ? `<option value="${escaparHTML(valor)}" selected>(no está en el catálogo)</option>` : '');
        select.value = valor;
    }

    function llenarSelectMultiple(select, lista, valoresActuales = []) {
        if (!select) return;
        const seleccionados = new Set((valoresActuales || []).map(String));
        select.innerHTML = (lista || []).map(x =>
            `<option value="${escaparHTML(x.Id)}"${seleccionados.has(String(x.Id)) ? ' selected' : ''}>${escaparHTML(x.Nombre)}${x.Activo === false || x.Activo === 0 ? ' (inactivo)' : ''}</option>`
        ).join('');
    }

    function pintarSelectsFormulario(seleccion = {}) {
        llenarSelect(selMarca,       opcionesDeCatalogo('marcas'),        '— Seleccionar marca —',        seleccion.marca);
        llenarSelect(selModelo,      opcionesDeCatalogo('modelos'),       '— Seleccionar modelo —',       seleccion.modelo);
        llenarSelect(selSistemaOperativo, opcionesDeCatalogo('sistemasOperativos'), '— Seleccionar sistema —', seleccion.sistemaOperativo);
        llenarSelectMultiple(selAccesorios, opcionesDeCatalogo('accesorios'), seleccion.accesorios);
        llenarSelect(selCompania,    opcionesDeCatalogo('companias'),     '— Seleccionar compañía —',     seleccion.compania);
        llenarSelect(selCoordinador, opcionesDeCatalogo('coordinadores'), '— Seleccionar coordinador —',  seleccion.coordinador);
        llenarSelect(selGerente,     opcionesDeCatalogo('gerentes'),      '— Seleccionar gerente —',      seleccion.gerente);
        llenarSelect(selCartera,     catalogos.carteras || [],            '— Seleccionar cartera —',      seleccion.cartera);
        /* El responsable sale del catálogo Usuarios asignados; "quién asignó"
           es un dato de auditoría, no una elección. */
        llenarSelect(selUsuario,     catalogos.usuariosAsignados || [],   '— Seleccionar usuario —',      seleccion.usuario);
        llenarSelect(selPuesto,      catalogos.puestos || [],             '— Seleccionar puesto —',       seleccion.puesto);
        llenarSelect(selGestor,      catalogos.usuarios || [],            '— Seleccionar gestor del sistema —', seleccion.gestor);
        pintarAsigno(seleccion.asigno);
        filtrarOpciones(selUsuario, inpBuscarUsuario?.value);
        actualizarRequerimientoGestor();
    }

    function actualizarRequerimientoGestor() {
        const asignado = Boolean(selUsuario?.value);
        const wrap = $('cel-gestor-wrap');
        wrap?.classList.toggle('oculto', !asignado);
        if (selGestor) selGestor.required = asignado;
    }

    selUsuario?.addEventListener('change', actualizarRequerimientoGestor);

    async function cargarCatalogos() {
        try {
            const res = await window.api.celulares.catalogos();
            if (!res || res.ok === false || !Array.isArray(res.marcas)) {
                throw new Error(mensajeDeError(res, 'El servidor devolvió datos inválidos para los catálogos.'));
            }
            catalogos = {
                marcas: res.marcas || [],
                modelos: res.modelos || [],
                sistemasOperativos: res.sistemasOperativos || [],
                accesorios: res.accesorios || [],
                companias: res.companias || [],
                coordinadores: res.coordinadores || [],
                gerentes: res.gerentes || [],
                carteras: res.carteras || [],
                usuariosAsignados: res.usuariosAsignados || [],
                puestos: res.puestos || [],
                usuarios: res.usuarios || []
            };
            poblarFiltroCarteras();
            poblarFiltroStockCompanias();
            pintarSelectsFormulario({
                marca: selMarca.value,
                modelo: selModelo.value,
                sistemaOperativo: selSistemaOperativo.value,
                accesorios: [...selAccesorios.selectedOptions].map(option => option.value),
                compania: selCompania.value,
                coordinador: selCoordinador.value,
                gerente: selGerente.value,
                cartera: selCartera.value,
                usuario: selUsuario.value,
                puesto: selPuesto?.value,
                gestor: selGestor?.value,
                asigno: inpAsigno?.value
            });
            return true;
        } catch (err) {
            await alertaError('No se pudieron cargar los catálogos', err.message);
            return false;
        }
    }

    function poblarFiltroCarteras() {
        if (!filtroCarteraSel) return;
        const actual = filtroCarteraSel.value;
        filtroCarteraSel.innerHTML = '<option value="">Todas</option>' +
            (catalogos.carteras || [])
                .map(x => `<option value="${escaparHTML(x.Id)}">${escaparHTML(x.Nombre)}</option>`)
                .join('');
        filtroCarteraSel.value = actual;
    }

    /* Filtro de compañía del stock: mismas compañías del catálogo del módulo. */
    function poblarFiltroStockCompanias() {
        if (!stockFiltroCompania) return;
        const actual = stockFiltroCompania.value;
        stockFiltroCompania.innerHTML = '<option value="">Todas</option>' +
            (catalogos.companias || [])
                .map(x => `<option value="${escaparHTML(x.Id)}">${escaparHTML(x.Nombre)}</option>`)
                .join('');
        stockFiltroCompania.value = actual;
    }

    /* =========================================================
       CARGA DE DATOS
       ========================================================= */
    async function cargarListado() {
        try {
            const res = await window.api.celulares.listar({ busqueda: filtroBusqueda });
            if (!esLista(res)) throw new Error(mensajeDeError(res, 'No se pudo cargar el listado de celulares.'));
            equipos = res;
            paginador.reiniciar();
            pintarResumen();
            renderTabla();
        } catch (err) {
            await alertaError('No se pudieron cargar los celulares', err.message);
        }
    }

    function pintarResumen() {
        const total = equipos.length;
        const conLinea = equipos.filter(e => String(e.NoTelefono ?? '').trim()).length;
        const sinResponsable = equipos.filter(e => !String(e.UsuarioAsignado ?? '').trim()).length;
        $('resumen-total').textContent = String(total);
        $('resumen-linea').textContent = String(conLinea);
        $('resumen-sin-linea').textContent = String(total - conLinea);
        $('resumen-sin-responsable').textContent = String(sinResponsable);
    }

    async function cargarInventario() {
        try {
            /* El stock se refresca junto con las líneas: los dos bloques
               viven en la misma vista. */
            cargarStock();
            const res = await window.api.celulares.inventario({
                busqueda: filtroBusqueda,
                idCartera: filtroCartera ? Number(filtroCartera) : null
            });
            if (!esLista(res)) throw new Error(mensajeDeError(res, 'No se pudo cargar el inventario de números.'));
            inventario = res;
            /* Página 1 para el criterio nuevo y renderInventario() (no
               pintarInventario) para conservar el desplazamiento horizontal
               cuando la tabla ya estaba pintada. */
            paginadorInv.reiniciar();
            renderInventario();
        } catch (err) {
            await alertaError('No se pudo cargar el inventario', err.message);
        }
    }

    async function cargarEliminados() {
        try {
            const res = await window.api.celulares.listar({ soloEliminados: true, busqueda: filtroBusqueda });
            if (!esLista(res)) throw new Error(mensajeDeError(res, 'No se pudo cargar la lista de eliminados.'));
            eliminados = res;
            pintarEliminados();
        } catch (err) {
            await alertaError('No se pudieron cargar los eliminados', err.message);
        }
    }

    function cargarVistaActual() {
        if (vistaActual === 'inventario') return cargarInventario();
        if (vistaActual === 'eliminados') return cargarEliminados();
        if (vistaActual === 'catalogos') return pintarCatalogos();
        return cargarListado();
    }

    /* =========================================================
       TABLA PRINCIPAL
       ========================================================= */
    function filtraLocal(lista, campos) {
        if (!filtroBusqueda) return lista;
        const q = normalizarBusqueda(filtroBusqueda);
        return lista.filter(r => campos.some(c => normalizarBusqueda(r[c]).includes(q)));
    }

    function renderTabla() {
        if (window.Vivo && tablaBody) {
            window.Vivo.enVivo(tablaBody, pintarTabla);
            return;
        }
        pintarTabla();
    }

    function pintarTabla() {
        if (!tablaBody) return;

        const lista = filtraLocal(equipos, [
            'NombreTelefono', 'IMEI1', 'IMEI2', 'NoTelefono',
            'UsuarioAsignado', 'Puesto', 'CorreoAsignado', 'Marca', 'Modelo',
            'SistemaOperativo', 'Accesorios', 'Compania', 'Cartera',
            'Coordinador', 'Gerente', 'GestorResponsiva', 'EstadoResponsiva'
        ]);

        tablaBody.innerHTML = '';

        if (lista.length === 0) {
            sinResultados.classList.remove('oculto');
            sinResultadosTxt.textContent = 'No se encontraron teléfonos con ese criterio.';
            cardTabla.style.display = 'none';
            paginador.mostrar(false);
            return;
        }

        sinResultados.classList.add('oculto');
        cardTabla.style.display = '';
        paginador.mostrar(true);

        paginador.recortar(lista).forEach(r => {
            const tr = document.createElement('tr');

            const imeiSecundario = r.IMEI2 ? `<span class="cel-sub">IMEI 2: ${escaparHTML(r.IMEI2)}</span>` : '';
            const compania = r.Compania ? `<span class="cel-sub">${escaparHTML(r.Compania)}</span>` : '';
            const especificaciones = [r.Modelo, r.SistemaOperativo].filter(Boolean).join(' · ');
            const estadoAsignacion = r.EstadoAsignacion || (r.IdUsuarioAsignado ? 'Asignado' : 'Disponible');
            const firma = r.EstadoResponsiva || 'No requerida';
            const claseFirma = firma === 'Firmada' ? 'firmada'
                : firma === 'No requerida' ? 'no-requerida' : 'pendiente';

            tr.innerHTML = `
                <td data-label="Teléfono">
                    <div class="cel-ident">
                        <strong>${escaparHTML(r.NombreTelefono ?? '—')}</strong>
                        ${r.Marca ? `<span class="cel-sub">${escaparHTML(r.Marca)}</span>` : ''}
                    </div>
                </td>
                <td data-label="Estado de asignación">
                    <span class="cel-badge cel-badge--${estadoAsignacion === 'Asignado' ? 'asignado' : 'disponible'}">${escaparHTML(estadoAsignacion)}</span>
                </td>
                <td data-label="Especificaciones">
                    <div class="cel-ident">
                        <span>${escaparHTML(especificaciones || '—')}</span>
                        ${r.Accesorios ? `<span class="cel-sub">Accesorios: ${escaparHTML(r.Accesorios)}</span>` : ''}
                    </div>
                </td>
                <td data-label="IMEI">
                    <div class="cel-ident">
                        <span>${escaparHTML(r.IMEI1 ?? '—')}</span>
                        ${imeiSecundario}
                    </div>
                </td>
                <td data-label="Línea">
                    <div class="cel-ident">
                        <strong>${escaparHTML(r.NoTelefono ?? '—')}</strong>
                        ${compania}
                    </div>
                </td>
                <td data-label="Usuario asignado">
                    <span>${escaparHTML(r.UsuarioAsignado ?? '—')}</span>
                </td>
                <td data-label="Responsiva">
                    <div class="cel-ident">
                        <span class="cel-badge cel-badge--firma-${claseFirma}">${escaparHTML(firma)}</span>
                        ${r.VersionResponsiva ? `<span class="cel-sub">Versión ${escaparHTML(r.VersionResponsiva)}</span>` : ''}
                    </div>
                </td>
                <td data-label="Gestor">${escaparHTML(r.GestorResponsiva ?? '—')}</td>
                <td class="acciones-tabla" data-label="Acciones"></td>
            `;

            const celda = tr.querySelector('.acciones-tabla');
            celda.appendChild(crearBotonAccion(iconoEditar(), 'Editar', 'editar', () => abrirEdicion(r.IdCelular), 'cel:editar'));
            celda.appendChild(crearBotonAccion(iconoHistorial(), 'Historial de cambios', 'historial', () => verHistorial(r), 'cel:historial'));
            if (r.IdUsuarioAsignado) {
                celda.appendChild(crearBotonAccion(iconoOjo(), 'Ver responsiva (PDF)', 'ver', () => verPDF(r.IdCelular), 'cel:pdf'));
                celda.appendChild(crearBotonAccion(iconoGuardar(), 'Guardar responsiva (PDF)', 'guardar', () => guardarPDF(r.IdCelular), 'cel:pdf'));
            }
            if (r.IdUsuarioAsignado || Number(r.TotalResponsivas) > 0) {
                celda.appendChild(crearBotonAccion(iconoHistorial(), 'Versiones de responsiva firmada', 'versiones', () => verVersionesResponsiva(r), 'cel:pdf'));
            }
            if (r.IdUsuarioAsignado && r.IdGestorCelular) {
                celda.appendChild(crearBotonAccion(iconoGuardar(), 'Subir o actualizar responsiva firmada', 'subir-responsiva', () => subirResponsiva(r), 'cel:responsiva:gestionar'));
            }
            celda.appendChild(crearBotonAccion(iconoPapelera(), 'Eliminar', 'eliminar', () => eliminarCelular(r), 'cel:eliminar'));

            tablaBody.appendChild(tr);
        });
    }

    async function exportarReporte() {
        if (!btnExportar) return;
        const textoOriginal = btnExportar.innerHTML;
        btnExportar.disabled = true;
        btnExportar.innerHTML = '<span>Preparando Excel…</span>';
        try {
            const res = await window.api.celulares.exportarExcel({ busqueda: filtroBusqueda });
            if (res && res.cancelado) return;
            if (!res || !res.ok) {
                await alertaError('No se pudo exportar el reporte', mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            toastExito('Reporte de celulares exportado correctamente.');
        } catch (err) {
            await alertaError('No se pudo exportar el reporte', err.message);
        } finally {
            btnExportar.disabled = false;
            btnExportar.innerHTML = textoOriginal;
        }
    }

    /* =========================================================
       INVENTARIO DE NÚMEROS
       ========================================================= */
    function chipSiNo(valor, etiquetaSi, etiquetaNo) {
        return valor
            ? `<span class="cel-chip cel-chip--si">${escaparHTML(etiquetaSi)}</span>`
            : `<span class="cel-chip cel-chip--no">${escaparHTML(etiquetaNo)}</span>`;
    }

    /* Igual que renderTabla(): conserva el foco mientras se repinta. */
    function renderInventario() {
        if (window.Vivo && inventarioCarteras) {
            window.Vivo.enVivo(inventarioCarteras, pintarInventario);
            return;
        }
        pintarInventario();
    }

    /* La tabla conserva los datos clave a la vista; el detalle completo
       sigue disponible desde la acción de cada fila. */
    function pintarInventario() {
        if (!inventarioCarteras) return;

        const lista = filtraLocal(inventario, [
            'NombreTelefono', 'Marca', 'Modelo', 'SistemaOperativo', 'Accesorios',
            'IMEI1', 'IMEI2', 'NoTelefono', 'UsuarioAsignado', 'Puesto',
            'CorreoAsignado', 'Cartera', 'NoTelefonoAnterior', 'Asigno'
        ]);
        if (inventarioLineasCuenta) inventarioLineasCuenta.textContent = String(lista.length);

        if (lista.length === 0) {
            inventarioCarteras.innerHTML = '';
            inventarioCarteras.closest('.cel-tabla-scroll')?.classList.add('oculto');
            sinResultados.classList.remove('oculto');
            sinResultadosTxt.textContent = 'No hay líneas activas con ese criterio.';
            paginadorInv.mostrar(false);
            return;
        }

        sinResultados.classList.add('oculto');
        inventarioCarteras.closest('.cel-tabla-scroll')?.classList.remove('oculto');
        paginadorInv.mostrar(true);

        inventarioCarteras.innerHTML = '';
        paginadorInv.recortar(lista).forEach(r => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td data-label="Número"><strong class="cel-numero-tabla">${escaparHTML(r.NoTelefono || '—')}</strong></td>
                <td data-label="Teléfono">${escaparHTML(r.NombreTelefono || '—')}</td>
                <td data-label="IMEI">${escaparHTML(r.IMEI1 || '—')}</td>
                <td data-label="Compañía">${escaparHTML(r.Compania || '—')}</td>
                <td data-label="Usuario asignado">${escaparHTML(r.UsuarioAsignado || '—')}</td>
                <td data-label="Cartera">${escaparHTML(r.Cartera || '—')}</td>
                <td data-label="Estado"><span class="cel-stock-estado cel-stock-estado--asignado">${escaparHTML(r.EstadoNumero || 'Asignado')}</span></td>
                <td class="acciones-tabla" data-label="Acciones"></td>
            `;
            tr.querySelector('.acciones-tabla').appendChild(crearBotonAccion(
                iconoOjo(), 'Ver detalle', 'ver',
                () => abrirDetalleInventario(r.IdCelular),
                'cel:inventario:ver'
            ));
            inventarioCarteras.appendChild(tr);
        });
    }

    /* =========================================================
       DETALLE DEL INVENTARIO (modal)
       ========================================================= */
    function datoFicha(etiqueta, valorHtml) {
        return `<div class="cel-ficha-dato">
            <span class="cel-ficha-label">${escaparHTML(etiqueta)}</span>
            <span class="cel-ficha-valor">${valorHtml || '<span class="cel-tenue">—</span>'}</span>
        </div>`;
    }

    function abrirDetalleInventario(id) {
        const r = inventario.find(x => String(x.IdCelular) === String(id));
        if (!r || !modalDetalleInv) return;
        detalleInvActual = r;

        if (detalleInvTitulo) {
            detalleInvTitulo.textContent = `Detalle · ${r.NombreTelefono || r.NoTelefono || 'teléfono'}`;
        }
        /* Sin número actual no hay nada que reemplazar: el cambio se
           deshabilita en lugar de dejar un botón que siempre falla. */
        if (btnCambiarNumero) {
            btnCambiarNumero.disabled = !r.NoTelefono;
            btnCambiarNumero.title = r.NoTelefono
                ? `Cambiar el número ${r.NoTelefono} por uno del stock disponible`
                : 'El teléfono no tiene número que reemplazar';
        }
        if (detalleInvFicha) {
            detalleInvFicha.innerHTML = [
                datoFicha('Estado de la línea',
                    `<span class="cel-stock-estado cel-stock-estado--asignado">${escaparHTML(r.EstadoNumero || 'Asignado')}</span>`),
                datoFicha('Teléfono',       escaparHTML(r.NoTelefono ?? '')),
                datoFicha('IMEI 1',         escaparHTML(r.IMEI1 ?? '')),
                datoFicha('IMEI 2',         escaparHTML(r.IMEI2 ?? '')),
                datoFicha('Marca',          escaparHTML(r.Marca ?? '')),
                datoFicha('Modelo',         escaparHTML(r.Modelo ?? '')),
                datoFicha('Sistema operativo', escaparHTML(r.SistemaOperativo ?? '')),
                datoFicha('Accesorios',     escaparHTML(r.Accesorios ?? '')),
                datoFicha('Compañía',       escaparHTML(r.Compania ?? '')),
                datoFicha('Usuario asignado', escaparHTML(r.UsuarioAsignado ?? '')),
                datoFicha('Puesto',         escaparHTML(r.Puesto ?? '')),
                datoFicha('Correo asignado', escaparHTML(r.CorreoAsignado ?? '')),
                datoFicha('Cartera',        escaparHTML(r.Cartera ?? '')),
                datoFicha('Coordinador',    escaparHTML(r.Coordinador ?? '')),
                datoFicha('Gerente',        escaparHTML(r.Gerente ?? '')),
                datoFicha('Teléfono anterior', escaparHTML(r.NoTelefonoAnterior ?? '')),
                datoFicha('Quién asignó',   escaparHTML(r.Asigno ?? '')),
                datoFicha('Fecha de asignación', formatearFecha(r.FechaAsignacion)),
                datoFicha('Línea nueva',    chipSiNo(r.LineaNueva, 'Sí', 'No')),
                datoFicha('Gestor responsiva', escaparHTML(r.GestorResponsiva ?? '')),
                datoFicha('Estado de responsiva', escaparHTML(r.EstadoResponsiva ?? 'No requerida')),
                datoFicha('Observaciones',  escaparHTML(r.Observaciones ?? ''))
            ].join('');
        }

        modalDetalleInv.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    function cerrarDetalleInventario() {
        if (modalDetalleInv) modalDetalleInv.style.display = 'none';
        document.body.style.overflow = '';
        detalleInvActual = null;
    }

    /* =========================================================
       STOCK DE NÚMEROS (chips sin teléfono)
       ---------------------------------------------------------
       Un número puede existir sin equipo: se captura aquí por lote y se
       queda "Disponible" hasta que se asigna (al dar de alta un teléfono o
       al cambiar el número de uno existente). Cada alta, cambio, reingreso
       y baja queda en CelularesNumerosMovimientos.
       ========================================================= */
    async function cargarStock() {
        if (!stockLista) return;
        try {
            const res = await window.api.celulares.listarStock({
                estado: stockEstado,
                idCompania: stockCompania ? Number(stockCompania) : null,
                busqueda: filtroBusqueda
            });
            if (!esLista(res)) {
                stock = [];
                pintarStock(mensajeDeError(res, 'No se pudo cargar el stock de números.'));
                return;
            }
            stock = res;
            pintarStock();
        } catch (err) {
            stock = [];
            pintarStock(err.message);
        }
    }

    function pintarStock(mensajeError = '') {
        if (!stockLista) return;
        const tabla = stockLista.closest('.cel-tabla-scroll');
        if (stockCuenta) stockCuenta.textContent = String(stock.length);
        if (inventarioStockCuenta) inventarioStockCuenta.textContent = String(stock.length);

        if (stock.length === 0) {
            stockLista.innerHTML = '';
            tabla?.classList.add('oculto');
            if (stockVacio) {
                stockVacio.textContent = mensajeError ||
                    (stockEstado === 'Disponible'
                        ? 'No hay números disponibles. Usa "Agregar números" para capturar los chips que tienes en resguardo.'
                        : 'No hay números en el stock con ese filtro.');
                stockVacio.classList.remove('oculto');
            }
            return;
        }

        stockVacio?.classList.add('oculto');
        tabla?.classList.remove('oculto');

        stockLista.innerHTML = stock.map(s => {
            const claseEstado = s.Estado === 'Disponible' ? 'disponible'
                : s.Estado === 'Asignado' ? 'asignado'
                    : s.Estado === 'Baja' ? 'baja' : 'desconocido';
            return `
                <tr data-stock-id="${s.IdStockNumero}">
                    <td data-label="Número"><strong class="cel-numero-tabla">${escaparHTML(s.NoTelefono)}</strong></td>
                    <td data-label="Compañía">${escaparHTML(s.Compania || '—')}</td>
                    <td data-label="Estado"><span class="cel-stock-estado cel-stock-estado--${claseEstado}">${escaparHTML(s.Estado || 'Sin estado')}</span></td>
                    <td data-label="Teléfono asignado">${escaparHTML(s.NombreTelefono || '—')}</td>
                    <td data-label="IMEI">${escaparHTML(s.IMEI1 || '—')}</td>
                    <td data-label="Usuario">${escaparHTML(s.UsuarioAsignado || '—')}</td>
                    <td data-label="Cartera">${escaparHTML(s.Cartera || '—')}</td>
                    <td data-label="Observaciones">${escaparHTML(s.Observaciones || '—')}</td>
                    <td class="acciones-tabla cel-stock-acciones" data-label="Acciones"></td>
                </tr>`;
        }).join('');

        stockLista.querySelectorAll('[data-stock-id]').forEach(nodo => {
            const fila = stock.find(x => String(x.IdStockNumero) === nodo.dataset.stockId);
            const contenedor = nodo.querySelector('.cel-stock-acciones');
            if (!fila || !contenedor) return;

            contenedor.appendChild(crearBotonAccion(
                iconoHistorial(), 'Movimientos del número', 'historial',
                () => verMovimientos({ idStockNumero: fila.IdStockNumero }, fila.NoTelefono),
                'cel:stock:ver'
            ));

            if (fila.Estado === 'Disponible') {
                contenedor.appendChild(crearBotonAccion(
                    iconoPapelera(), 'Dar de baja definitiva', 'eliminar',
                    () => bajaNumeroStock(fila),
                    'cel:stock:baja'
                ));
            }
        });
    }

    /* Alta por lote: se pega la lista (coma, espacio, punto y coma o salto
       de línea) y todos los números entran con la misma compañía. */
    async function agregarNumeros() {
        const companias = catalogos.companias || [];
        if (companias.length === 0) {
            await alertaError('Falta el catálogo de compañías',
                'Agrega al menos una compañía en la pestaña Catálogos antes de capturar números.');
            return;
        }

        const opciones = companias
            .map(c => `<option value="${escaparHTML(c.Id)}">${escaparHTML(c.Nombre)}</option>`)
            .join('');
        const preseleccion = stockCompania || '';

        const resultado = await Swal.fire({
            title: 'Agregar números al stock',
            html: `
                <div class="cel-stock-form">
                    <div class="cel-swal-nota">
                        Pega los números separados por coma, espacio o salto de línea
                        (sirve una columna copiada de Excel). Se guardan como
                        <b>disponibles</b> hasta que los asignes a un teléfono.
                    </div>
                    <label class="swal-cat-label" for="swal-stock-numeros">Números <span class="req">*</span></label>
                    <textarea id="swal-stock-numeros" class="swal-cat-input cel-swal-textarea" rows="4"
                        placeholder="5512345678, 5512345679"></textarea>
                    <label class="swal-cat-label" for="swal-stock-compania">Compañía <span class="req">*</span></label>
                    <select id="swal-stock-compania" class="swal-cat-input">${opciones}</select>
                    <label class="swal-cat-label" for="swal-stock-obs">Observaciones (opcional)</label>
                    <input id="swal-stock-obs" type="text" class="swal-cat-input" maxlength="200"
                        placeholder="Ej. chips nuevos en resguardo">
                    <div class="swal-cat-error" hidden></div>
                </div>
            `,
            showCloseButton: true,
            confirmButtonText: 'Agregar',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm cel-stock-modal',
                confirmButton: 'swal2-confirm swal2-styled'
            },
            didOpen: () => {
                const select = document.getElementById('swal-stock-compania');
                if (select && preseleccion) select.value = preseleccion;
                document.getElementById('swal-stock-numeros')?.focus();
            },
            preConfirm: () => {
                const numeros = (document.getElementById('swal-stock-numeros')?.value || '').trim();
                const idCompania = document.getElementById('swal-stock-compania')?.value;
                if (!numeros) {
                    marcarErrorSwal('Captura al menos un número.');
                    return false;
                }
                if (!idCompania) {
                    marcarErrorSwal('Selecciona la compañía de los números.');
                    return false;
                }
                return {
                    numeros,
                    idCompaniaCelular: Number(idCompania),
                    observaciones: texto(document.getElementById('swal-stock-obs')?.value)
                };
            }
        });

        if (!resultado.isConfirmed) return;

        try {
            const res = await window.api.celulares.altaNumeros(resultado.value);
            if (!res || !res.ok) {
                await alertaError('No se pudieron agregar', mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            await cargarStock();
            /* Si hubo omitidos (repetidos, ya asignados, etc.) se muestran
               uno por uno: el usuario necesita saber cuáles quedaron fuera. */
            if (Array.isArray(res.omitidos) && res.omitidos.length > 0) {
                await Swal.fire({
                    icon: 'info',
                    title: 'Números agregados con avisos',
                    html: `<p style="margin:0 0 .6rem;">${escaparHTML(res.mensaje || '')}</p>
                        <ul class="cel-mov-lista">${res.omitidos.map(o =>
                            `<li>${escaparHTML(o.numero)} — ${escaparHTML(o.motivo)}</li>`).join('')}</ul>`,
                    showCloseButton: true,
                    confirmButtonText: 'Entendido',
                    buttonsStyling: false,
                    customClass: { popup: 'cl-confirm', confirmButton: 'swal2-confirm swal2-styled' }
                });
                return;
            }
            toastExito(res.mensaje || 'Números agregados');
        } catch (err) {
            await alertaError('No se pudieron agregar', err.message);
        }
    }

    /* Baja definitiva de un número que está en el stock (no está en un
       teléfono). Si estuviera asignado, el backend pide usar el cambio. */
    async function bajaNumeroStock(fila) {
        const resultado = await pedirMotivo(
            '¿Dar de baja el número?',
            `El número <strong>${escaparHTML(fila.NoTelefono)}</strong> saldrá del stock
             como <strong>baja definitiva</strong>. Seguirá visible en el historial de
             movimientos y podrás volver a darlo de alta más adelante.`,
            'Sí, dar de baja',
            true
        );
        if (!resultado.isConfirmed) return;

        try {
            const res = await window.api.celulares.bajaNumero({
                idStockNumero: fila.IdStockNumero,
                motivo: resultado.value
            });
            if (!res || !res.ok) {
                await alertaError('No se pudo dar de baja', mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            await cargarStock();
            toastExito(res.mensaje || 'Número dado de baja');
        } catch (err) {
            await alertaError('No se pudo dar de baja', err.message);
        }
    }

    /* Cambio de número de un teléfono: el nuevo SIEMPRE sale del stock
       disponible y el anterior se puede reingresar al stock o dar de baja
       definitiva. Ambos movimientos quedan trazados. */
    async function cambiarNumeroDeEquipo(equipo) {
        if (!equipo) return;
        if (!equipo.NoTelefono) {
            await alertaError('Sin número que reemplazar',
                'Este teléfono no tiene número actual. Asígnalo desde Editar.');
            return;
        }

        let disponibles;
        try {
            disponibles = await window.api.celulares.listarStock({ estado: 'Disponible' });
        } catch (err) {
            await alertaError('No se pudo consultar el stock', err.message);
            return;
        }
        if (!esLista(disponibles)) {
            await alertaError('No se pudo consultar el stock',
                mensajeDeError(disponibles, 'Inténtalo de nuevo.'));
            return;
        }

        const libres = disponibles.filter(x => x.NoTelefono !== equipo.NoTelefono);
        if (libres.length === 0) {
            await alertaError('No hay números disponibles',
                'Agrega números al stock desde la pestaña Inventario de números antes de hacer un cambio.');
            return;
        }

        /* Se agrupan por compañía poniendo primero la del teléfono, para que
           el cambio normal no exija buscar entre cientos de números. */
        const porCompania = new Map();
        libres.forEach(x => {
            const clave = x.Compania || 'Sin compañía';
            if (!porCompania.has(clave)) porCompania.set(clave, []);
            porCompania.get(clave).push(x);
        });
        const claves = [...porCompania.keys()].sort((a, b) => {
            const aPropia = equipo.Compania && a === equipo.Compania;
            const bPropia = equipo.Compania && b === equipo.Compania;
            if (aPropia !== bPropia) return aPropia ? -1 : 1;
            return a.localeCompare(b, 'es');
        });
        const opciones = claves.map(clave =>
            `<optgroup label="${escaparHTML(clave)}">` +
            porCompania.get(clave).map(x =>
                `<option value="${escaparHTML(x.IdStockNumero)}">${escaparHTML(x.NoTelefono)}</option>`
            ).join('') + '</optgroup>'
        ).join('');

        const resultado = await Swal.fire({
            title: 'Cambiar número',
            html: `
                <div class="cel-swal-nota">
                    Teléfono <b>${escaparHTML(equipo.NombreTelefono || '')}</b> ·
                    número actual <b>${escaparHTML(equipo.NoTelefono)}</b>.
                    El nuevo número se toma del stock disponible.
                </div>
                <label class="swal-cat-label" for="swal-cambio-numero">Número nuevo <span class="req">*</span></label>
                <select id="swal-cambio-numero" class="swal-cat-input">${opciones}</select>
                <fieldset class="cel-cambio-destino">
                    <legend>¿Qué pasa con el número anterior?</legend>
                    <label>
                        <input type="radio" name="swal-destino" value="Disponible" checked>
                        Regresa al stock disponible
                    </label>
                    <label>
                        <input type="radio" name="swal-destino" value="Baja">
                        Baja definitiva
                    </label>
                </fieldset>
                <label class="swal-cat-label" for="cel-motivo">Motivo <span class="req">*</span></label>
                <textarea id="cel-motivo" rows="3" maxlength="400"
                    placeholder="Ej. Baja de la línea por robo / cambio de chips"></textarea>
                <div class="swal-cat-error" hidden></div>`,
            showCloseButton: true,
            confirmButtonText: 'Cambiar número',
            buttonsStyling: false,
            customClass: { popup: 'cl-confirm', confirmButton: 'swal2-confirm swal2-styled' },
            didOpen: () => document.getElementById('cel-motivo')?.focus(),
            preConfirm: () => {
                const idStockNumero = Number(document.getElementById('swal-cambio-numero')?.value);
                const destino = document.querySelector('input[name="swal-destino"]:checked')?.value || 'Disponible';
                const motivo = (document.getElementById('cel-motivo')?.value || '').trim();
                if (!idStockNumero) {
                    marcarErrorSwal('Selecciona el número nuevo.');
                    return false;
                }
                if (!motivo) {
                    marcarErrorSwal('Escribe el motivo del cambio: queda en la trazabilidad.');
                    document.getElementById('cel-motivo')?.focus();
                    return false;
                }
                return { idCelular: equipo.IdCelular, idStockNumero, destino, motivo };
            }
        });
        if (!resultado.isConfirmed) return;

        try {
            const res = await window.api.celulares.cambiarNumero(resultado.value);
            if (!res || !res.ok) {
                await alertaError('No se pudo cambiar el número', mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            cerrarDetalleInventario();
            await cargarInventario();
            toastExito(res.mensaje || 'Número cambiado');
        } catch (err) {
            await alertaError('No se pudo cambiar el número', err.message);
        }
    }

    /* Trazabilidad: quién tenía cada número y a dónde se fue. */
    async function verMovimientos(filtros, titulo = '') {
        let lista;
        try {
            lista = await window.api.celulares.movimientosNumero(filtros);
        } catch (err) {
            await alertaError('No se pudo cargar el historial', err.message);
            return;
        }
        if (!esLista(lista)) {
            await alertaError('No se pudo cargar el historial',
                mensajeDeError(lista, 'Inténtalo de nuevo.'));
            return;
        }

        const filas = lista.map(m => {
            const origen = [m.NombreCelularOrigen, m.UsuarioOrigen, m.CarteraOrigen]
                .filter(Boolean).join(' · ');
            const destino = [m.NombreCelularDestino, m.UsuarioDestino, m.CarteraDestino]
                .filter(Boolean).join(' · ');
            return `<li class="cel-mov-item">
                <div class="cel-mov-cabecera">
                    <span class="cel-telefono-chip">${escaparHTML(m.NoTelefono || '')}</span>
                    <span class="cel-chip cel-chip--si">${escaparHTML(m.Accion || '')}</span>
                    <span class="cel-mov-fecha">${formatearFechaHora(m.Fecha)}</span>
                </div>
                ${origen ? `<div class="cel-sub">De: ${escaparHTML(origen)}</div>` : ''}
                ${destino ? `<div class="cel-sub">A: ${escaparHTML(destino)}</div>` : ''}
                ${m.Motivo ? `<div class="cel-mov-motivo">${escaparHTML(m.Motivo)}</div>` : ''}
                <div class="cel-sub">Registró: ${escaparHTML(m.Usuario || '—')}</div>
            </li>`;
        }).join('');

        await Swal.fire({
            title: titulo ? `Movimientos · ${titulo}` : 'Movimientos del número',
            html: lista.length === 0
                ? '<p style="margin:0;">Este número todavía no tiene movimientos registrados.</p>'
                : `<ul class="cel-mov-lista">${filas}</ul>`,
            showCloseButton: true,
            confirmButtonText: 'Cerrar',
            buttonsStyling: false,
            customClass: { popup: 'cl-confirm', confirmButton: 'swal2-confirm swal2-styled', htmlContainer: 'cel-mov-contenedor' }
        });
    }

    /* =========================================================
       ELIMINADOS
       ========================================================= */
    function pintarEliminados() {
        if (!tablaElimBody) return;

        const lista = filtraLocal(eliminados, [
            'NombreTelefono', 'IMEI1', 'IMEI2', 'NoTelefono',
            'UsuarioAsignado', 'Cartera', 'MotivoBaja'
        ]);
        if (eliminadosCuenta) eliminadosCuenta.textContent = String(lista.length);

        tablaElimBody.innerHTML = '';

        if (lista.length === 0) {
            if (cardEliminados) cardEliminados.style.display = 'none';
            sinResultados.classList.remove('oculto');
            sinResultadosTxt.textContent = 'No hay teléfonos eliminados con ese criterio.';
            return;
        }

        if (cardEliminados) cardEliminados.style.display = '';
        sinResultados.classList.add('oculto');

        lista.forEach(r => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td data-label="Teléfono">
                    <div class="cel-ident">
                        <strong>${escaparHTML(r.NombreTelefono ?? '—')}</strong>
                        ${r.Marca ? `<span class="cel-sub">${escaparHTML(r.Marca)}</span>` : ''}
                    </div>
                </td>
                <td data-label="Estado"><span class="cel-registro-eliminado">Eliminado</span></td>
                <td data-label="IMEI / Línea">
                    <div class="cel-ident">
                        <span>${escaparHTML(r.IMEI1 ?? '—')}</span>
                        <span class="cel-sub">${escaparHTML(r.NoTelefono ?? '—')}</span>
                    </div>
                </td>
                <td data-label="Usuario asignado">${escaparHTML(r.UsuarioAsignado ?? '—')}</td>
                <td data-label="Cartera">${escaparHTML(r.Cartera ?? '—')}</td>
                <td data-label="Fecha de baja">${formatearFecha(r.FechaBaja)}</td>
                <td data-label="Motivo">${r.MotivoBaja ? escaparHTML(r.MotivoBaja) : '<span class="cel-tenue">—</span>'}</td>
                <td class="acciones-tabla" data-label="Acciones"></td>
            `;

            const celda = tr.querySelector('.acciones-tabla');
            celda.appendChild(crearBotonAccion(iconoRestaurar(), 'Restaurar', 'restaurar', () => restaurarCelular(r), 'cel:restaurar'));
            celda.appendChild(crearBotonAccion(iconoHistorial(), 'Historial de cambios', 'historial', () => verHistorial(r), 'cel:historial'));
            if (Number(r.TotalResponsivas) > 0) {
                celda.appendChild(crearBotonAccion(iconoHistorial(), 'Versiones de responsiva firmada', 'versiones', () => verVersionesResponsiva(r), 'cel:pdf'));
            }
            celda.appendChild(crearBotonAccion(iconoPapelera(), 'Eliminar definitivamente', 'definitivo', () => purgarCelular(r), 'cel:eliminar'));

            tablaElimBody.appendChild(tr);
        });
    }

    /* =========================================================
       MODAL DE ALTA / EDICIÓN
       ========================================================= */
    function abrirModal() {
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        ocultarMensaje();
        setTimeout(() => inpNombre?.focus(), 60);
    }

    function cerrarModal() {
        modal.style.display = 'none';
        document.body.style.overflow = '';
        ocultarMensaje();
        modoEdicion = false;
        idEditando = null;
        if (formulario) formulario.reset();
        if (inpBuscarUsuario) inpBuscarUsuario.value = '';
        filtrarOpciones(selUsuario, '');
    }

    function limpiarFormulario() {
        if (formulario) formulario.reset();
        if (inpBuscarUsuario) inpBuscarUsuario.value = '';
        filtrarOpciones(selUsuario, '');
        /* En el alta, "quién asignó" se muestra con el usuario de la sesión;
           el valor real lo vuelve a fijar el backend. */
        pintarSelectsFormulario({ asigno: nombreUsuarioSesion() });
        if (inpFechaAsig) inpFechaAsig.value = hoyISO();
        if (inpLineaNueva) inpLineaNueva.value = '';
    }

    function abrirNuevo() {
        modoEdicion = false;
        idEditando = null;
        modalTitulo.textContent = 'Nuevo teléfono';
        limpiarFormulario();
        abrirModal();
    }

    async function abrirEdicion(id) {
        let equipo = equipos.find(e => Number(e.IdCelular) === Number(id)) ||
                     eliminados.find(e => Number(e.IdCelular) === Number(id));

        try {
            const res = await window.api.celulares.obtener(id);
            if (res && !Array.isArray(res) && res.ok === false) {
                await alertaError('No se pudo abrir el teléfono', res.mensaje);
                return;
            }
            if (res && !Array.isArray(res)) equipo = res;
        } catch (err) {
            await alertaError('No se pudo abrir el teléfono', err.message);
            return;
        }

        if (!equipo) {
            await alertaError('Teléfono no encontrado', 'Puede que lo haya eliminado otro usuario.');
            return;
        }

        modoEdicion = true;
        idEditando = equipo.IdCelular;
        modalTitulo.textContent = `Editar ${equipo.NombreTelefono || 'teléfono'}`;
        if (formulario) formulario.reset();
        if (inpBuscarUsuario) inpBuscarUsuario.value = '';

        pintarSelectsFormulario({
            marca: equipo.IdMarcaCelular ?? '',
            modelo: equipo.IdModeloCelular ?? '',
            sistemaOperativo: equipo.IdSistemaOperativoCelular ?? '',
            accesorios: equipo.IdAccesorios || [],
            compania: equipo.IdCompaniaCelular ?? '',
            coordinador: equipo.IdCoordinadorCelular ?? '',
            gerente: equipo.IdGerenteCelular ?? '',
            cartera: equipo.IdCartera ?? '',
            usuario: equipo.IdUsuarioAsignado ?? '',
            puesto: equipo.IdPuesto ?? '',
            gestor: equipo.IdGestorCelular ?? '',
            asigno: equipo.Asigno ?? ''
        });

        inpNombre.value        = equipo.NombreTelefono ?? '';
        inpImei1.value         = equipo.IMEI1 ?? '';
        inpImei2.value         = equipo.IMEI2 ?? '';
        inpTelefono.value      = equipo.NoTelefono ?? '';
        inpCorreo.value        = equipo.CorreoAsignado ?? '';
        inpTelAnterior.value   = equipo.NoTelefonoAnterior ?? '';
        inpFechaAsig.value     = fechaAInput(equipo.FechaAsignacion);
        inpLineaNueva.value    = equipo.LineaNueva ? '1' : '0';
        inpObservaciones.value = equipo.Observaciones ?? '';

        abrirModal();
    }

    function leerFormulario() {
        return {
            NombreTelefono:        texto(inpNombre.value),
            IdMarcaCelular:        selMarca.value ? Number(selMarca.value) : null,
            IdModeloCelular:       selModelo.value ? Number(selModelo.value) : null,
            IdSistemaOperativoCelular: selSistemaOperativo.value ? Number(selSistemaOperativo.value) : null,
            IdAccesorios:          [...selAccesorios.selectedOptions].map(option => Number(option.value)),
            IMEI1:                 texto(inpImei1.value),
            IMEI2:                 texto(inpImei2.value),
            NoTelefono:            texto(inpTelefono.value),
            IdCompaniaCelular:     selCompania.value ? Number(selCompania.value) : null,
            IdUsuarioAsignado:     selUsuario.value ? Number(selUsuario.value) : null,
            IdPuesto:              selPuesto?.value ? Number(selPuesto.value) : null,
            CorreoAsignado:        texto(inpCorreo.value),
            IdCartera:             selCartera.value ? Number(selCartera.value) : null,
            IdCoordinadorCelular:  selCoordinador.value ? Number(selCoordinador.value) : null,
            IdGerenteCelular:      selGerente.value ? Number(selGerente.value) : null,
            IdGestorCelular:       selGestor.value ? Number(selGestor.value) : null,
            NoTelefonoAnterior:    texto(inpTelAnterior.value),
            /* "Quién asignó" NO viaja desde aquí: el backend lo toma del
               usuario de la sesión (es un dato de auditoría). */
            FechaAsignacion:       inpFechaAsig.value || null,
            LineaNueva:            inpLineaNueva.value === '' ? null : inpLineaNueva.value === '1',
            Observaciones:         texto(inpObservaciones.value)
        };
    }

    function validar(datos) {
        if (!datos.NombreTelefono) return 'Escribe el nombre del teléfono.';
        if (!datos.IdPuesto)       return 'El puesto del responsable es obligatorio.';
        if (datos.LineaNueva === null) return 'Indica si la línea telefónica es nueva.';
        if (datos.IdUsuarioAsignado && !datos.IdGestorCelular) {
            return 'Selecciona el gestor responsable de la responsiva.';
        }
        if (datos.NoTelefono && datos.NoTelefono.replace(/\D/g, '').length !== 10) {
            return 'El número de teléfono debe tener exactamente 10 dígitos.';
        }
        if (datos.NoTelefonoAnterior && datos.NoTelefonoAnterior.replace(/\D/g, '').length !== 10) {
            return 'El número anterior debe tener exactamente 10 dígitos.';
        }
        return null;
    }

    formulario.addEventListener('submit', async evento => {
        evento.preventDefault();
        if (guardando) return;

        const datos = leerFormulario();
        const falta = validar(datos);
        if (falta) {
            mostrarMensaje(falta, 'error');
            return;
        }

        setGuardando(true);
        try {
            const res = modoEdicion && idEditando !== null
                ? await window.api.celulares.actualizar(idEditando, datos)
                : await window.api.celulares.crear(datos);

            if (res && res.ok) {
                const editando = modoEdicion;
                cerrarModal();
                await cargarListado();
                await alertaExito('Guardado correctamente',
                    res.mensaje || (editando ? 'Teléfono actualizado.' : 'Teléfono registrado.'));
            } else {
                mostrarMensaje(mensajeDeError(res, 'No se pudo guardar el teléfono.'), 'error');
            }
        } catch (err) {
            mostrarMensaje('Error: ' + err.message, 'error');
        } finally {
            setGuardando(false);
        }
    });

    $('modal-cerrar').addEventListener('click', cerrarModal);
    modal.addEventListener('click', e => { if (e.target === modal) cerrarModal(); });

    /* =========================================================
       HISTORIAL
       ========================================================= */
    async function verHistorial(equipo) {
        historialTitulo.textContent = `Historial · ${equipo.NombreTelefono || 'teléfono'}`;
        historialBody.innerHTML = '';
        historialVacio.classList.add('oculto');
        modalHistorial.style.display = 'flex';
        document.body.style.overflow = 'hidden';

        try {
            const res = await window.api.celulares.historial(equipo.IdCelular);
            const cambios = esLista(res) ? res : [];
            if (!esLista(res) && res && res.ok === false) {
                throw new Error(res.mensaje);
            }

            if (cambios.length === 0) {
                historialVacio.classList.remove('oculto');
                return;
            }

            historialBody.innerHTML = cambios.map(c => `
                <tr>
                    <td>${formatearFechaHora(c.Fecha)}</td>
                    <td>${escaparHTML(c.Usuario ?? '—')}</td>
                    <td>${escaparHTML(c.Campo ?? '—')}</td>
                    <td>${c.ValorAntes ? escaparHTML(c.ValorAntes) : '<span class="cel-tenue">—</span>'}</td>
                    <td>${c.ValorDespues ? escaparHTML(c.ValorDespues) : '<span class="cel-tenue">—</span>'}</td>
                </tr>
            `).join('');
        } catch (err) {
            cerrarHistorial();
            await alertaError('No se pudo cargar el historial', err.message);
        }
    }

    function cerrarHistorial() {
        modalHistorial.style.display = 'none';
        document.body.style.overflow = '';
    }

    historialCerrar.addEventListener('click', cerrarHistorial);
    modalHistorial.addEventListener('click', e => { if (e.target === modalHistorial) cerrarHistorial(); });

    if (detalleInvCerrar) detalleInvCerrar.addEventListener('click', cerrarDetalleInventario);
    if (modalDetalleInv) {
        modalDetalleInv.addEventListener('click', e => {
            if (e.target === modalDetalleInv) cerrarDetalleInventario();
        });
    }

    /* ---------- stock de números ---------- */
    if (btnAgregarNumeros) btnAgregarNumeros.addEventListener('click', agregarNumeros);

    if (stockFiltroEstado) {
        stockFiltroEstado.addEventListener('change', () => {
            stockEstado = stockFiltroEstado.value || 'Disponible';
            cargarStock();
        });
    }
    if (stockFiltroCompania) {
        stockFiltroCompania.addEventListener('change', () => {
            stockCompania = stockFiltroCompania.value;
            cargarStock();
        });
    }

    /* ---------- acciones del detalle del inventario ---------- */
    if (btnCambiarNumero) {
        btnCambiarNumero.addEventListener('click', () => {
            if (detalleInvActual) cambiarNumeroDeEquipo(detalleInvActual);
        });
    }
    if (btnVerMovimientos) {
        btnVerMovimientos.addEventListener('click', () => {
            if (!detalleInvActual) return;
            /* Por teléfono: incluye entradas y salidas (idCelular cubre los
               dos lados del movimiento). */
            verMovimientos({ idCelular: detalleInvActual.IdCelular }, detalleInvActual.NoTelefono || '');
        });
    }

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (modal.style.display === 'flex') cerrarModal();
        if (modalHistorial.style.display === 'flex') cerrarHistorial();
        if (modalDetalleInv && modalDetalleInv.style.display === 'flex') cerrarDetalleInventario();
    });

    /* =========================================================
       BAJA / RESTAURAR / PURGAR
       ========================================================= */
    function pedirMotivo(titulo, textoAyuda, boton, obligatorio) {
        return Swal.fire({
            icon: 'warning',
            title: titulo,
            html: `
                <div style="text-align:left;">${textoAyuda}</div>
                <div class="campo-motivo" id="cel-motivo-wrap">
                    <label for="cel-motivo">Motivo${obligatorio ? '' : ' (opcional)'}</label>
                    <textarea id="cel-motivo" rows="3" maxlength="400"
                        placeholder="Ej. Equipo reemplazado por falla"></textarea>
                    ${obligatorio ? '<div class="error-texto">El motivo es obligatorio.</div>' : ''}
                </div>`,
            showCloseButton: true,
            confirmButtonText: boton,
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm cl-confirm-peligro',
                confirmButton: 'swal2-confirm swal2-styled cl-peligro'
            },
            didOpen: () => document.getElementById('cel-motivo')?.focus(),
            preConfirm: () => {
                const valor = (document.getElementById('cel-motivo')?.value || '').trim();
                if (obligatorio && !valor) {
                    document.getElementById('cel-motivo-wrap')?.classList.add('error');
                    document.getElementById('cel-motivo')?.focus();
                    return false;
                }
                return valor || null;
            }
        });
    }

    async function eliminarCelular(equipo) {
        const resultado = await pedirMotivo(
            '¿Eliminar teléfono?',
            `El teléfono <strong>${escaparHTML(equipo.NombreTelefono || '')}</strong> pasará a la pestaña
             <strong>Eliminados</strong>. Podrás restaurarlo cuando quieras.`,
            'Sí, eliminar',
            false
        );
        if (!resultado.isConfirmed) return;

        try {
            const res = await window.api.celulares.eliminar(equipo.IdCelular, resultado.value);
            if (res && res.ok) {
                await cargarListado();
                await alertaExito('Teléfono eliminado', res.mensaje || '');
            } else {
                await alertaError('No se pudo eliminar', mensajeDeError(res, 'Inténtalo de nuevo.'));
            }
        } catch (err) {
            await alertaError('No se pudo eliminar', err.message);
        }
    }

    async function restaurarCelular(equipo) {
        const confirmacion = await Swal.fire({
            icon: 'question',
            title: '¿Restaurar teléfono?',
            html: `El teléfono <strong>${escaparHTML(equipo.NombreTelefono || '')}</strong> volverá al listado activo.`,
            showCloseButton: true,
            confirmButtonText: 'Sí, restaurar',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm',
                confirmButton: 'swal2-confirm swal2-styled'
            }
        });
        if (!confirmacion.isConfirmed) return;

        try {
            const res = await window.api.celulares.restaurar(equipo.IdCelular);
            if (res && res.ok) {
                await cargarEliminados();
                await alertaExito('Teléfono restaurado', res.mensaje || '');
            } else {
                await alertaError('No se pudo restaurar', mensajeDeError(res, 'Inténtalo de nuevo.'));
            }
        } catch (err) {
            await alertaError('No se pudo restaurar', err.message);
        }
    }

    async function purgarCelular(equipo) {
        const confirmacion = await Swal.fire({
            icon: 'warning',
            title: '¿Eliminar definitivamente?',
            html: `Se borrará <strong>${escaparHTML(equipo.NombreTelefono || '')}</strong>
                   y todo su historial de cambios. <strong>Esta acción no se puede deshacer.</strong>`,
            showCloseButton: true,
            confirmButtonText: 'Sí, borrar',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm cl-confirm-peligro',
                confirmButton: 'swal2-confirm swal2-styled cl-peligro'
            }
        });
        if (!confirmacion.isConfirmed) return;

        try {
            const res = await window.api.celulares.eliminarDefinitivo(equipo.IdCelular);
            if (res && res.ok) {
                await cargarEliminados();
                await alertaExito('Eliminado definitivamente', res.mensaje || '');
            } else {
                await alertaError('No se pudo eliminar', mensajeDeError(res, 'Inténtalo de nuevo.'));
            }
        } catch (err) {
            await alertaError('No se pudo eliminar', err.message);
        }
    }

    /* =========================================================
       PDF DE LA RESPONSIVA
       ========================================================= */
    async function verPDF(id) {
        Swal.fire({
            title: 'Generando vista previa...',
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const res = await window.api.celulares.verPDF(id);
            Swal.close();
            if (!res || !res.ok) {
                await alertaError('No se pudo generar el PDF', mensajeDeError(res, 'Error desconocido'));
                return;
            }
            await alertaExito('PDF abierto en el visor del sistema');
        } catch (err) {
            Swal.close();
            await alertaError('Error al generar el PDF', err.message);
        }
    }

    async function guardarPDF(id) {
        const confirmacion = await Swal.fire({
            icon: 'question',
            title: '¿Guardar la responsiva en disco?',
            html: 'Se generará el PDF del teléfono y podrás elegir dónde guardarlo.',
            showCloseButton: true,
            confirmButtonText: 'Sí, guardar',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm',
                confirmButton: 'swal2-confirm swal2-styled'
            }
        });
        if (!confirmacion.isConfirmed) return;

        Swal.fire({
            title: 'Generando PDF...',
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const res = await window.api.celulares.guardarPDF(id);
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
                /* El usuario cerró el diálogo del sistema. */
            } else {
                await alertaError('No se pudo guardar el PDF', mensajeDeError(res, 'Error desconocido'));
            }
        } catch (err) {
            Swal.close();
            await alertaError('Error al guardar el PDF', err.message);
        }
    }

    async function verVersionesResponsiva(equipo) {
        let versiones;
        try {
            versiones = await window.api.celulares.listarResponsivas(equipo.IdCelular);
        } catch (error) {
            await alertaError('No se pudieron cargar las responsivas', error.message);
            return;
        }
        if (!esLista(versiones)) {
            await alertaError('No se pudieron cargar las responsivas',
                mensajeDeError(versiones, 'Inténtalo de nuevo.'));
            return;
        }

        const filas = versiones.map(version => {
            const vigente = Boolean(equipo.IdUsuarioAsignado) &&
                Number(version.IdUsuarioAsignado) === Number(equipo.IdUsuarioAsignado) &&
                Number(version.RevisionResponsiva) === Number(equipo.RevisionResponsiva);
            return `
            <tr>
                <td>v${escaparHTML(version.NumeroVersion)}</td>
                <td>${escaparHTML(version.NombreOriginal)}</td>
                <td>${formatearFechaHora(version.FechaCarga)}</td>
                <td>${escaparHTML(version.NombreGestor || '—')}</td>
                <td>${escaparHTML(version.NombreUsuarioCarga || '—')}</td>
                <td><span class="cel-catalogo-estado ${vigente ? '' : 'cel-catalogo-estado--inactivo'}">${vigente ? 'Vigente' : 'Histórica'}</span></td>
                <td>
                    <button type="button" class="btn-ghost" data-resp-abrir="${version.IdVersionResponsiva}">Ver</button>
                    <button type="button" class="btn-ghost" data-resp-descargar="${version.IdVersionResponsiva}">Descargar</button>
                </td>
            </tr>`;
        }).join('');
        const botonSubir = equipo.IdUsuarioAsignado && equipo.IdGestorCelular
            ? '<button type="button" class="btn-primary" id="btn-resp-nueva">Subir o actualizar firma</button>'
            : '';

        await Swal.fire({
            title: `Responsivas · ${escaparHTML(equipo.NombreTelefono || 'teléfono')}`,
            html: `<div class="cel-responsivas-versiones">
                ${versiones.length
                    ? `<table class="data-table"><thead><tr><th>Versión</th><th>Archivo</th><th>Fecha</th><th>Gestor</th><th>Cargó</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>${filas}</tbody></table>`
                    : '<p class="cel-responsivas-vacio">Aún no se ha cargado una responsiva firmada.</p>'}
                ${botonSubir}
            </div>`,
            showCloseButton: true,
            confirmButtonText: 'Cerrar',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm cel-modal-versiones',
                confirmButton: 'swal2-confirm swal2-styled'
            },
            didOpen: popup => {
                popup.querySelectorAll('[data-resp-abrir]').forEach(button => {
                    button.addEventListener('click', () => {
                        Swal.close();
                        abrirVersionResponsiva(equipo, Number(button.dataset.respAbrir), false);
                    });
                });
                popup.querySelectorAll('[data-resp-descargar]').forEach(button => {
                    button.addEventListener('click', () => {
                        Swal.close();
                        abrirVersionResponsiva(equipo, Number(button.dataset.respDescargar), true);
                    });
                });
                popup.querySelector('#btn-resp-nueva')?.addEventListener('click', () => {
                    Swal.close();
                    subirResponsiva(equipo);
                });
            }
        });
    }

    async function abrirVersionResponsiva(equipo, idVersion, descargar) {
        try {
            const accion = descargar
                ? window.api.celulares.guardarResponsiva
                : window.api.celulares.abrirResponsiva;
            const res = await accion(equipo.IdCelular, idVersion);
            if (res?.cancelado) return;
            if (!res || !res.ok) {
                await alertaError('No se pudo abrir la responsiva',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            toastExito(descargar ? 'Responsiva descargada.' : 'Responsiva abierta en el visor del sistema.');
        } catch (error) {
            await alertaError('No se pudo abrir la responsiva', error.message);
        }
    }

    async function subirResponsiva(equipo) {
        if (!equipo?.IdUsuarioAsignado) {
            await alertaError('Teléfono Disponible', 'Asigna primero el teléfono a un usuario.');
            return;
        }
        if (!equipo.IdGestorCelular) {
            await alertaError('Falta el gestor', 'Asigna un gestor de responsiva antes de subir la firma.');
            return;
        }
        const confirmacion = await Swal.fire({
            icon: 'question',
            title: 'Cargar responsiva firmada',
            html: `Se guardará una nueva versión de la responsiva de <strong>${escaparHTML(equipo.NombreTelefono)}</strong>. Las versiones anteriores se conservarán.`,
            showCancelButton: true,
            showCloseButton: true,
            confirmButtonText: 'Seleccionar PDF',
            cancelButtonText: 'Cancelar',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm',
                confirmButton: 'swal2-confirm swal2-styled',
                cancelButton: 'swal2-cancel swal2-styled'
            }
        });
        if (!confirmacion.isConfirmed) return;

        Swal.fire({
            title: 'Validando y guardando PDF…',
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => Swal.showLoading()
        });
        try {
            const res = await window.api.celulares.subirResponsiva(equipo.IdCelular);
            Swal.close();
            if (res?.cancelado) return;
            if (!res || !res.ok) {
                await alertaError('No se pudo guardar la responsiva',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            await cargarListado();
            toastExito(res.mensaje || 'Responsiva firmada guardada.');
        } catch (error) {
            Swal.close();
            await alertaError('No se pudo guardar la responsiva', error.message);
        }
    }

    /* =========================================================
       ALTA RÁPIDA DE CATÁLOGOS DESDE EL FORMULARIO
       ---------------------------------------------------------
       Los botones "+ Nuevo" del modal (data-cat) crean la marca,
       compañía, coordinador o gerente sin cerrar la captura.
       El backend de celulares devuelve { ok, mensaje } SIN el Id
       nuevo, así que se recargan los catálogos y se reselecciona
       por nombre en vez de insertar la opción a ciegas.
       ========================================================= */
    const SELECTS_CATALOGO = {
        marcas:            () => selMarca,
        modelos:           () => selModelo,
        sistemasOperativos:() => selSistemaOperativo,
        accesorios:        () => selAccesorios,
        companias:         () => selCompania,
        coordinadores:     () => selCoordinador,
        gerentes:          () => selGerente,
        usuariosAsignados: () => selUsuario,
        puestos:           () => selPuesto
    };

    async function crearCatalogoInline(clave) {
        const cfg = configCatalogo(clave);
        if (!cfg) {
            await alertaError('Catálogo no reconocido', `El botón "+ Nuevo" apunta a "${clave || 'sin clave'}".`);
            return;
        }

        const articulo = cfg.articulo || 'un';
        const genero   = articulo === 'una' ? 'a' : 'o';

        const resultado = await Swal.fire({
            title: `Nuev${genero} ${cfg.etiqueta.toLowerCase()}`,
            html: `<div class="swal-cat-form">
                ${campoTextoSwal({
                    id: 'swal-cel-cat',
                    label: `Nombre de ${articulo} ${cfg.etiqueta.toLowerCase()}`,
                    max: 150,
                    placeholder: `Ej. ${cfg.etiqueta === 'Compañía' ? 'TELCEL' : 'Nombre'}` 
                })}
                <p class="swal-cat-error" role="alert" hidden></p>
            </div>`,
            focusConfirm: false,
            showCancelButton: false,
            showCloseButton: true,
            confirmButtonText: 'Agregar y seleccionar',
            customClass: { popup: 'cl-alert cl-alta-catalogo' },
            didOpen: popup => {
                const input = popup.querySelector('.swal-cat-input');
                if (!input) return;
                input.focus();
                input.select();
                input.addEventListener('keydown', e => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    Swal.clickConfirm();
                });
            },
            preConfirm: () => {
                const input = document.getElementById('swal-cel-cat');
                const valor = (input?.value || '').trim();
                if (!valor) {
                    marcarErrorSwal(`Escribe el nombre de ${articulo} ${cfg.etiqueta.toLowerCase()}.`);
                    input?.focus();
                    return false;
                }
                return { Nombre: valor };
            }
        });

        if (!resultado.isConfirmed || !resultado.value) return;

        try {
            const res = await window.api.celulares.crearCatalogo(clave, resultado.value);
            if (!res || !res.ok) {
                await alertaError('No se pudo crear', mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }

            /* Recargar catálogos y dejar seleccionada la opción recién creada. */
            const seleccion = {
                marca: selMarca.value,
                modelo: selModelo.value,
                sistemaOperativo: selSistemaOperativo.value,
                accesorios: [...selAccesorios.selectedOptions].map(option => option.value),
                compania: selCompania.value,
                coordinador: selCoordinador.value,
                gerente: selGerente.value,
                cartera: selCartera.value,
                usuario: selUsuario.value,
                puesto: selPuesto?.value,
                gestor: selGestor?.value,
                asigno: inpAsigno?.value
            };
            if (!(await cargarCatalogos())) return;

            const select = SELECTS_CATALOGO[clave]?.();
            const nuevo = opcionesDeCatalogo(clave)
                .find(x => normalizarBusqueda(x.Nombre) === normalizarBusqueda(resultado.value.Nombre));

            if (select && nuevo) {
                if (select === selAccesorios) {
                    [...select.options].forEach(option => {
                        if (option.value === String(nuevo.Id)) option.selected = true;
                    });
                } else {
                    select.value = String(nuevo.Id);
                }
                select.dispatchEvent(new Event('change', { bubbles: true }));
            } else {
                pintarSelectsFormulario(seleccion);
            }

            toastExito(`${cfg.etiqueta} agregad${genero}`);
            if (vistaActual === 'catalogos') pintarCatalogos();
        } catch (err) {
            await alertaError('No se pudo crear', err.message);
        }
    }

    /* Delegación en fase de captura: el modal se repinta al editar y así
       ningún preventDefault ajeno deja el botón "muerto". */
    document.addEventListener('click', evento => {
        const boton = evento.target?.closest?.('.btn-cat-inline');
        if (!boton || boton.disabled || boton.classList.contains('permiso-ui-oculto')) return;
        evento.preventDefault();
        evento.stopPropagation();
        const clave = boton.dataset.cat || '';
        crearCatalogoInline(clave).catch(err => {
            console.error('[alta-catalogo-celular]', clave, err);
            alertaError('No se pudo crear', err?.message || String(err));
        });
    }, true);

    /* =========================================================
       VISTA: CATÁLOGOS
       ========================================================= */
    function pintarCatalogos() {
        if (!catTabs || !catPaneles) return;

        catTabs.innerHTML = OPCIONES_CATALOGO.map(cfg => {
            const total = opcionesDeCatalogo(cfg.clave).length;
            const activo = cfg.clave === catalogoActivo;
            return `<button type="button" class="crud-tab${activo ? ' activo' : ''}"
                        role="tab" aria-selected="${activo}" data-tab-catalogo="${cfg.clave}">
                        <span class="crud-tab-titulo">${escaparHTML(cfg.titulo)}</span>
                        <span class="crud-tab-cuenta">${total}</span>
                    </button>`;
        }).join('');

        catPaneles.innerHTML = OPCIONES_CATALOGO.map(cfg => {
            const registros = opcionesDeCatalogo(cfg.clave);
            const activo = cfg.clave === catalogoActivo;

            const filas = registros.length
                ? registros.map(registro => `
                    <tr>
                        <td data-label="Nombre"><span class="crud-catalogo-nombre">${escaparHTML(registro.Nombre)}</span></td>
                        <td data-label="Estado"><span class="cel-catalogo-estado ${registro.Activo === false || registro.Activo === 0 ? 'cel-catalogo-estado--inactivo' : ''}">${registro.Activo === false || registro.Activo === 0 ? 'Inactivo' : 'Activo'}</span></td>
                        <td class="crud-catalogo-acciones" data-label="Acciones">
                            <button type="button" class="btn-ghost" data-cat-editar="${cfg.clave}"
                                    data-permiso="cel:cat:editar" data-id="${registro.Id}">Editar</button>
                            <button type="button" class="btn-ghost" data-cat-eliminar="${cfg.clave}"
                                    data-permiso="cel:cat:eliminar" data-id="${registro.Id}">Eliminar</button>
                        </td>
                    </tr>`).join('')
                    : '<tr><td class="crud-catalogo-vacio" colspan="3">Sin registros.</td></tr>';

            return `
                <section class="crud-catalogo" data-catalogo="${cfg.clave}" role="tabpanel"${activo ? '' : ' hidden'}>
                    <h3 class="crud-catalogo-titulo">${escaparHTML(cfg.titulo)}</h3>
                    <div class="crud-catalogo-resumen">
                        <span>Registros de catálogo</span>
                        <b>${registros.length}</b>
                    </div>
                    <p class="cel-catalogo-ayuda">Los cambios de especificación se reflejan en la responsiva vigente; al renombrar una opción se solicitará una firma actualizada.</p>
                    <div class="crud-catalogo-alta">
                        <input type="text" maxlength="150" placeholder="Nuevo registro"
                               aria-label="Nuevo registro para ${escaparHTML(cfg.titulo)}">
                        <button type="button" class="btn-primary" data-cat-agregar="${cfg.clave}"
                                data-permiso="cel:cat:crear">Agregar</button>
                    </div>
                    <div class="crud-catalogo-lista">
                        <table class="data-table cel-tabla-catalogos">
                            <thead><tr><th>Nombre</th><th>Estado</th><th>Acciones</th></tr></thead>
                            <tbody>${filas}</tbody>
                        </table>
                    </div>
                </section>`;
        }).join('');
    }

    catTabs?.addEventListener('click', evento => {
        const boton = evento.target.closest('[data-tab-catalogo]');
        if (!boton) return;
        catalogoActivo = boton.dataset.tabCatalogo;

        catTabs.querySelectorAll('[data-tab-catalogo]').forEach(b => {
            const activo = b.dataset.tabCatalogo === catalogoActivo;
            b.classList.toggle('activo', activo);
            b.setAttribute('aria-selected', String(activo));
        });
        catPaneles.querySelectorAll('[data-catalogo]').forEach(panel => {
            panel.hidden = panel.dataset.catalogo !== catalogoActivo;
        });
    });

    catPaneles?.addEventListener('click', async evento => {
        const agregar = evento.target.closest('[data-cat-agregar]');
        if (agregar) {
            const clave = agregar.dataset.catAgregar;
            const panel = agregar.closest('[data-catalogo]');
            const input = panel?.querySelector('.crud-catalogo-alta input');
            const nombre = (input?.value || '').trim();
            if (!nombre) {
                input?.focus();
                return;
            }
            await guardarRegistroCatalogo(clave, nombre, null);
            return;
        }

        const editar = evento.target.closest('[data-cat-editar]');
        if (editar) {
            const clave = editar.dataset.catEditar;
            const id = Number(editar.dataset.id);
            const cfg = configCatalogo(clave);
            const registro = opcionesDeCatalogo(clave).find(x => Number(x.Id) === id);
            if (!registro) return;

            const resultado = await Swal.fire({
                title: `Editar ${cfg.etiqueta.toLowerCase()}`,
                html: `<div class="swal-cat-form">
                    ${campoTextoSwal({
                        id: 'swal-cel-cat',
                        label: `Nombre de la ${cfg.etiqueta.toLowerCase()}`,
                        valor: registro.Nombre,
                        max: 150
                    })}
                    <p class="swal-cat-error" role="alert" hidden></p>
                </div>`,
                focusConfirm: false,
                showCancelButton: false,
                showCloseButton: true,
                confirmButtonText: 'Guardar',
                customClass: { popup: 'cl-alert cl-alta-catalogo' },
                didOpen: popup => {
                    const input = popup.querySelector('.swal-cat-input');
                    if (!input) return;
                    input.focus();
                    input.select();
                    input.addEventListener('keydown', e => {
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        Swal.clickConfirm();
                    });
                },
                preConfirm: () => {
                    const input = document.getElementById('swal-cel-cat');
                    const valor = (input?.value || '').trim();
                    if (!valor) {
                        marcarErrorSwal('Escribe un nombre.');
                        input?.focus();
                        return false;
                    }
                    return valor;
                }
            });

            if (!resultado.isConfirmed) return;
            await guardarRegistroCatalogo(clave, resultado.value, id);
            return;
        }

        const eliminar = evento.target.closest('[data-cat-eliminar]');
        if (eliminar) {
            const clave = eliminar.dataset.catEliminar;
            const id = Number(eliminar.dataset.id);
            const cfg = configCatalogo(clave);
            const registro = opcionesDeCatalogo(clave).find(x => Number(x.Id) === id);

            const confirmacion = await Swal.fire({
                icon: 'warning',
                title: `¿Eliminar ${cfg.etiqueta.toLowerCase()}?`,
                html: `Se desactivará <strong>${escaparHTML(registro?.Nombre || '')}</strong>.
                       Los teléfonos que ya la usan conservan el dato como histórico.`,
                showCloseButton: true,
                confirmButtonText: 'Sí, eliminar',
                buttonsStyling: false,
                customClass: {
                    popup: 'cl-confirm cl-confirm-peligro',
                    confirmButton: 'swal2-confirm swal2-styled cl-peligro'
                }
            });
            if (!confirmacion.isConfirmed) return;

            try {
                const res = await window.api.celulares.eliminarCatalogo(clave, id);
                if (!res || !res.ok) {
                    await alertaError('No se pudo eliminar', mensajeDeError(res, 'Inténtalo de nuevo.'));
                    return;
                }
                await cargarCatalogos();
                pintarCatalogos();
                toastExito(`${cfg.etiqueta} desactivada`);
            } catch (err) {
                await alertaError('No se pudo eliminar', err.message);
            }
        }
    });

    catPaneles?.addEventListener('keydown', evento => {
        if (evento.key !== 'Enter') return;
        const input = evento.target.closest('.crud-catalogo-alta input');
        if (!input) return;
        evento.preventDefault();
        input.closest('.crud-catalogo-alta')?.querySelector('[data-cat-agregar]')?.click();
    });

    async function guardarRegistroCatalogo(clave, nombre, id) {
        const cfg = configCatalogo(clave);
        try {
            const res = id
                ? await window.api.celulares.actualizarCatalogo(clave, id, { Nombre: nombre })
                : await window.api.celulares.crearCatalogo(clave, { Nombre: nombre });

            if (!res || !res.ok) {
                await alertaError(id ? 'No se pudo actualizar' : 'No se pudo agregar',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            await cargarCatalogos();
            pintarCatalogos();
            toastExito(`${cfg.etiqueta} guardada`);
        } catch (err) {
            await alertaError('No se pudo guardar', err.message);
        }
    }

    /* =========================================================
       TABS DE VISTA
       ========================================================= */
    tabsVista.addEventListener('click', evento => {
        const boton = evento.target.closest('.tab-vista');
        if (!boton || boton.classList.contains('activo')) return;

        tabsVista.querySelectorAll('.tab-vista').forEach(t => t.classList.remove('activo'));
        boton.classList.add('activo');
        vistaActual = boton.dataset.vista || 'celulares';

        const meta = VISTAS[vistaActual] || VISTAS.celulares;
        panelTitulo.textContent = meta.titulo;
        panelDescripcion.textContent = meta.descripcion;

        vistaCelulares.classList.toggle('oculto', vistaActual !== 'celulares');
        vistaInventario.classList.toggle('oculto', vistaActual !== 'inventario');
        vistaEliminados.classList.toggle('oculto', vistaActual !== 'eliminados');
        vistaCatalogos.classList.toggle('oculto', vistaActual !== 'catalogos');

        /* El filtro de cartera sólo aplica al inventario de números (el
           listado principal se filtra en cliente por texto). */
        filtroCarteraWrap.classList.toggle('oculto', vistaActual !== 'inventario');

        /* "Nuevo teléfono" no aplica en Eliminados ni en Catálogos. */
        const sinNuevo = vistaActual === 'eliminados' || vistaActual === 'catalogos';
        btnNuevo.classList.toggle('oculto', sinNuevo);
        btnExportar?.classList.toggle('oculto', vistaActual !== 'celulares');

        sinResultados.classList.add('oculto');
        if (cardTabla) cardTabla.style.display = '';
        if (cardEliminados) cardEliminados.style.display = '';

        inputBusqueda.value = '';
        filtroBusqueda = '';
        btnLimpiarBusq.classList.add('oculto');
        if (vistaActual !== 'inventario') {
            filtroCartera = '';
            filtroCarteraSel.value = '';
        }
        paginador.reiniciar();

        /* El paginador del inventario lo reinicia cargarInventario() al
           recibir los datos, junto con el criterio nuevo. */
        cargarVistaActual();
    });

    /* =========================================================
       BUSCADOR Y FILTROS
       ========================================================= */
    function limpiarBusqueda() {
        inputBusqueda.value = '';
        filtroBusqueda = '';
        btnLimpiarBusq.classList.add('oculto');
        paginador.reiniciar();
        cargarVistaActual();
    }

    inputBusqueda.addEventListener('input', () => {
        filtroBusqueda = inputBusqueda.value.trim();
        btnLimpiarBusq.classList.toggle('oculto', !filtroBusqueda);
        paginador.reiniciar();

        /* En Celulares y Eliminados ya se tiene la lista completa: se
           filtra en memoria para no golpear la base en cada tecla. */
        if (vistaActual === 'celulares') return renderTabla();
        if (vistaActual === 'eliminados') return pintarEliminados();
        if (vistaActual === 'inventario') return cargarInventario();
        return cargarVistaActual();
    });

    btnLimpiarBusq.addEventListener('click', limpiarBusqueda);
    btnLimpiarVacio.addEventListener('click', limpiarBusqueda);
    if (btnExportar) btnExportar.addEventListener('click', exportarReporte);

    filtroCarteraSel.addEventListener('change', () => {
        filtroCartera = filtroCarteraSel.value;
        if (vistaActual === 'inventario') cargarInventario();
    });

    btnLimpiarFiltros.addEventListener('click', () => {
        filtroCartera = '';
        filtroCarteraSel.value = '';
        /* El stock tiene sus propios filtros: se regresan a "Disponibles" +
           "Todas las compañías" para que el botón limpie toda la vista. */
        stockEstado = 'Disponible';
        stockCompania = '';
        if (stockFiltroEstado) stockFiltroEstado.value = stockEstado;
        if (stockFiltroCompania) stockFiltroCompania.value = '';
        limpiarBusqueda();
    });

    $('btn-volver').addEventListener('click', () => window.api.volverMenu());

    /* =========================================================
       INICIO
       ========================================================= */
    (async () => {
        try {
            usuarioSesion = await window.api.usuarioActual();
        } catch (_) {
            usuarioSesion = null;
        }

        if (inpFechaAsig) inpFechaAsig.value = hoyISO();

        const listo = await cargarCatalogos();
        if (listo) {
            /* "Quién asignó" sólo muestra al usuario del sistema con la
               sesión abierta (el backend guarda ese mismo dato). */
            pintarAsigno(nombreUsuarioSesion());
        }

        btnNuevo.addEventListener('click', abrirNuevo);
        cargarVistaActual();
    })();
})();
