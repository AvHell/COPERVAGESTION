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
    /* Carteras con su gerente y coordinador (tabla puente
       CelularesCarteraResponsables). Se carga al abrir la pestaña. */
    let responsablesCarteras = [];
    let cargandoResponsables = false;

    /* Líneas capturadas en el modal (varias por teléfono, cada una con su
       WhatsApp). Se pintan a mano porque se agregan y quitan sin salir de la
       captura; al guardar viajan como `Lineas` dentro del mismo formulario. */
    let lineasFormulario  = [];
    /* Solicitudes de firma del teléfono abierto y las pendientes de todo el
       módulo (las de la campanita). */
    let firmasEquipo      = [];
    let pendientesFirma   = [];
    let cargandoPendientes = false;


    /* Stock de números (chips / SIM) que todavía no viven en un teléfono.
       Se filtra en el servidor por estado y compañía (más la búsqueda). */
    let stock            = [];
    let stockEstado      = 'Disponible';
    let stockCompania    = '';
    /* Renglón del inventario abierto en el modal de detalle: lo usan los
       botones "Cambiar número" y "Ver movimientos". */
    let detalleInvActual = null;

    /* Bitácora de carga (pestaña de control diario). Se guarda la lista
       COMPLETA del día —todos los teléfonos activos, con o sin renglón— y
       el filtro de estado se aplica aquí en memoria: así las métricas
       siempre cuentan el día entero y no sólo lo filtrado. */
    let bitacora          = [];
    let bitacoraEstado    = '';
    let bitacoraCargando  = false;
    /* Turno de la última lectura: al escribir en el buscador se disparan
       varias y sólo la respuesta más reciente puede pintar la tabla. */
    let bitacoraTurno     = 0;
    /* La vista trabaja sobre el día en curso: mientras nadie elija una
       fecha a mano, al pasar la medianoche salta sola al día nuevo (la
       lista "se limpia" porque cada día es su propio conjunto de
       renglones; lo anterior queda intacto como histórico). */
    let bitacoraDiaAuto   = true;
    let bitacoraTimer     = null;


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
    const vistaBitacora     = $('vista-bitacora');

    /* Bitácora de carga: selector de día, métricas y tabla. */
    const bitacoraBody      = $('bitacora-body');
    const bitacoraVacio     = $('bitacora-vacio');
    const bitacoraVacioTxt  = $('bitacora-vacio-texto');
    const bitacoraFecha     = $('bitacora-fecha');
    const btnBitacoraHoy    = $('bitacora-hoy');
    const btnBitacoraExp    = $('btn-bitacora-exportar');
    const bitacoraFiltroSel = $('bitacora-filtro-estado');
    const cardBitacora      = $('card-bitacora');
    const bitacoraDiaActivo = $('bitacora-dia-activo');
    const bitacoraDiaChip   = $('bitacora-dia-chip');
    const bitacoraDiaAviso  = $('bitacora-dia-aviso');
    const bitacoraDiaRefresco = $('bitacora-dia-refresco');
    const bitacoraCuentas   = {
        'Con carga':    $('bitacora-con-carga'),
        'En carga':     $('bitacora-en-carga'),
        'Sin carga':    $('bitacora-sin-carga'),
        'Sin registrar': $('bitacora-sin-registro')
    };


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

    /* Modal de ficha técnica: lo que el teléfono reportó por USB/ADB.
       Es sólo lectura y vive aparte del detalle del inventario porque son
       dos cosas distintas: uno describe la línea, el otro el hardware. */
    const modalDetalleTec  = $('modal-detalle-tecnico');
    const detalleTecTitulo = $('detalle-tec-titulo');
    const detalleTecCuerpo = $('detalle-tec-cuerpo');
    const detalleTecAviso  = $('detalle-tec-aviso');
    const detalleTecCerrar = $('detalle-tec-cerrar');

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
    /* El usuario asignado se elige con un solo buscador (nombre, cartera o
       correo); #cel-usuario queda oculto como depósito del Id elegido. */
    const selUsuario        = $('cel-usuario');
    const inpBuscarPersona  = $('cel-persona-buscar');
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

    /* Líneas del teléfono (varias por equipo). */
    const lineasLista       = $('cel-lineas-lista');
    const lineasVacio       = $('cel-lineas-vacio');
    const btnAgregarLinea   = $('btn-agregar-linea');
    /* "Del stock": el número (o la línea) se toma del inventario de números
       en vez de teclearlo, así el mismo renglón del stock queda asignado. */
    const btnTelefonoStock  = $('btn-telefono-stock');
    const btnLineaStock     = $('btn-linea-stock');

    /* La firma de la responsiva ya no vive en el modal: se pide desde la
       acción de la fila ("Solicitar firma"), junto al resto de acciones. */
    /* Ruta de la página pública de firma: en qué carpeta del hosting están
       FirmaCelular.html y firma.aspx. También es un ajuste general. */
    const btnConfigFirmaPagina = $('btn-config-firma-pagina');

    /* Campanita de pendientes de firma (sólo este módulo). */
    const bellWrap          = $('cel-bell-wrap');
    const btnFirmasPend     = $('btn-firmas-pendientes');
    const bellBadge         = $('cel-bell-badge');
    const bellPanel         = $('cel-bell-panel');
    const bellLista         = $('cel-bell-lista');
    const bellCerrar        = $('cel-bell-cerrar');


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
        bitacora: {
            titulo: 'Bitácora de carga',
            descripcion: 'Control diario: qué teléfono se quedó cargando, cuál ya tiene batería y cuál no'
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

    /* Vistas en las que la cartera es un dato del renglón y por lo tanto su
       filtro tiene sentido: el listado de celulares y el inventario de
       números. En el resto (bitácora, eliminados, catálogos) se oculta. */
    const VISTAS_CON_CARTERA = ['celulares', 'inventario'];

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

    /* Pluma: "solicitar firma". La responsiva ya no se sube a mano, se genera
       aquí mismo, por eso la acción vive en el listado y no en un modal. */
    function iconoFirma() {
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"></path></svg>`;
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
       MENÚ "MÁS ACCIONES" DE LA FILA
       ---------------------------------------------------------
       La fila tenía hasta ocho iconos seguidos y la columna de acciones
       crecía en varias líneas. Ahora quedan a la vista las de uso diario
       (ver detalle y editar) y el resto vive en un menú que se abre pegado
       al botón "⋯".

       El menú se monta en <body> con coordenadas fijas tomadas del botón:
       la tabla vive dentro de un contenedor con desplazamiento horizontal y
       un menú posicionado en absoluto quedaría recortado por él. Se cierra
       con Escape, con un clic fuera, al desplazar la página o la tabla y al
       repintar la tabla, para que nunca quede flotando sobre otra fila.
       ========================================================= */
    let menuAcciones = null;

    function iconoMenu() {
        return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.9"></circle><circle cx="12" cy="12" r="1.9"></circle><circle cx="12" cy="19" r="1.9"></circle></svg>`;
    }

    function alClicFueraMenu(evento) {
        if (!menuAcciones) return;
        if (menuAcciones.panel.contains(evento.target)) return;
        if (menuAcciones.boton.contains(evento.target)) return;
        cerrarMenuAcciones();
    }

    function alTeclaMenu(evento) {
        if (evento.key === 'Escape') cerrarMenuAcciones();
    }

    function cerrarMenuAcciones() {
        if (!menuAcciones) return;
        const { panel, boton } = menuAcciones;
        document.removeEventListener('mousedown', alClicFueraMenu, true);
        document.removeEventListener('keydown', alTeclaMenu, true);
        window.removeEventListener('resize', cerrarMenuAcciones);
        window.removeEventListener('scroll', cerrarMenuAcciones, true);
        panel.remove();
        boton.setAttribute('aria-expanded', 'false');
        menuAcciones = null;
    }

    function abrirMenuAcciones(boton, acciones) {
        cerrarMenuAcciones();
        if (!acciones.length) return;

        const panel = document.createElement('div');
        panel.className = 'cel-menu';
        panel.setAttribute('role', 'menu');
        panel.setAttribute('aria-label', 'Más acciones');

        acciones.forEach(a => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = `cel-menu-item${a.clase ? ` cel-menu-item--${a.clase}` : ''}`;
            item.setAttribute('role', 'menuitem');
            if (a.permiso) item.dataset.permiso = a.permiso;
            item.innerHTML = `<span class="cel-menu-icono" aria-hidden="true">${a.icono}</span>`
                + `<span class="cel-menu-texto">${escaparHTML(a.texto)}</span>`;
            item.addEventListener('click', () => {
                cerrarMenuAcciones();
                a.accion();
            });
            panel.appendChild(item);
        });

        document.body.appendChild(panel);

        /* El menú se dibuja hacia arriba cuando no hay espacio debajo, y se
           pega al borde derecho de la ventana si se saldría por ese lado. */
        const caja = boton.getBoundingClientRect();
        const margen = 8;
        const alto = panel.offsetHeight;
        const ancho = panel.offsetWidth;

        let arriba = caja.bottom + 6;
        if (arriba + alto > window.innerHeight - margen) {
            arriba = Math.max(margen, caja.top - alto - 6);
        }
        const izquierda = Math.min(
            Math.max(margen, caja.right - ancho),
            Math.max(margen, window.innerWidth - ancho - margen)
        );

        panel.style.top = `${Math.round(arriba)}px`;
        panel.style.left = `${Math.round(izquierda)}px`;

        boton.setAttribute('aria-expanded', 'true');
        menuAcciones = { panel, boton };

        document.addEventListener('mousedown', alClicFueraMenu, true);
        document.addEventListener('keydown', alTeclaMenu, true);
        window.addEventListener('resize', cerrarMenuAcciones);
        window.addEventListener('scroll', cerrarMenuAcciones, true);
    }

    /* Botón "⋯". Se crea con los mismos ayudantes que los demás para que la
       barra de acciones se vea uniforme y permisos-ui.js lo trate como un
       control más (los permisos se aplican a cada opción del menú). */
    function crearBotonMasAcciones(acciones, tooltip = 'Más acciones') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-accion mas';
        btn.setAttribute('data-tooltip', tooltip);
        btn.setAttribute('aria-label', tooltip);
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = iconoMenu();
        btn.addEventListener('click', () => {
            if (menuAcciones && menuAcciones.boton === btn) {
                cerrarMenuAcciones();
                return;
            }
            abrirMenuAcciones(btn, acciones);
        });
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

    /* =========================================================
       BUSCADOR ÚNICO DE PERSONAS (nombre, cartera o correo)
       ---------------------------------------------------------
       Sustituye al par <select> + input de filtro. Al elegir a la persona se
       autollenan cartera, puesto y correo desde la tabla puente
       dbo.ActivoFijoUsuariosCarteras; si atiende varias carteras aparecen
       chips. El Id sigue guardándose en #cel-usuario, así que leerFormulario()
       y la carga en edición no cambian.
       ========================================================= */
    const buscadorPersona = window.BuscadorPersonas
        ? window.BuscadorPersonas.crear({
            buscar:  inpBuscarPersona,
            panel:   'cel-persona-coincidencias',
            valor:   selUsuario,
            cartera: selCartera,
            puesto:  selPuesto,
            correo:  inpCorreo,
            chips:   'cel-cartera-chips',
            /* La cartera manda sobre gerente y coordinador. */
            alCambiarCartera: () => aplicarResponsablesCartera(false)
        })
        : null;

    /* Refleja en el buscador la persona que ya trae el <select> (edición,
       catálogos recargados). No autollena: en edición mandan los datos
       guardados. */
    function sincronizarPersonaElegida() {
        if (!buscadorPersona) return;
        const valor = selUsuario?.value || '';
        if (!valor) { buscadorPersona.limpiar(); return; }
        if (window.BuscadorPersonas.personas().length) {
            buscadorPersona.fijar(valor);
            return;
        }
        /* El catálogo de personas todavía no llega: se reintenta en cuanto
           esté, y sólo si el campo sigue vacío (no se pisa lo que escriba el
           usuario mientras tanto). */
        window.BuscadorPersonas.cargar().then(() => {
            if ((selUsuario?.value || '') !== valor) return;
            if (document.activeElement === inpBuscarPersona) return;
            buscadorPersona.fijar(valor);
        });
    }

    /* Una sola consulta por pantalla; si falla, el campo se escribe a mano. */
    window.BuscadorPersonas?.cargar();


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
        /* conMarca: el modelo puede llevar marca (columna opcional que agrega
           scripts/celulares-catalogos.sql). Si la columna no existe, la
           pantalla simplemente no pide la marca y todo sigue funcionando. */
        { clave: 'modelos',       titulo: 'Modelos',       etiqueta: 'Modelo',       articulo: 'un',  tabla: 'CelularesModelos',       pk: 'IdModeloCelular', conMarca: true },
        { clave: 'sistemasOperativos', titulo: 'Sistemas operativos', etiqueta: 'Sistema operativo', articulo: 'un', tabla: 'CelularesSistemasOperativos', pk: 'IdSistemaOperativoCelular' },
        { clave: 'accesorios',    titulo: 'Accesorios',    etiqueta: 'Accesorio',    articulo: 'un',  tabla: 'CelularesAccesorios',    pk: 'IdAccesorioCelular' },
        { clave: 'companias',     titulo: 'Compañías',     etiqueta: 'Compañía',     articulo: 'una', tabla: 'CelularesCompanias',     pk: 'IdCompaniaCelular' },
        /* Coordinadores y gerentes NO son catálogos propios: son personas con
           un rol en una cartera (modelo unificado: ActivoFijoUsuariosAsignados
           + ActivoFijoPuestos + ActivoFijoUsuariosCarteras). `rol` dice qué
           puesto se escribe y es lo que dispara el alta unificada.
           `soloFormulario`: el botón "+ Nuevo" del formulario sigue usándolos,
           pero NO se pintan como pestaña: el dato vive una sola vez, en
           "Usuarios asignados", donde se pide cartera y rol. */
        { clave: 'coordinadores', titulo: 'Coordinadores', etiqueta: 'Coordinador',  articulo: 'un',  rol: 'COORDINADOR', soloFormulario: true },
        { clave: 'gerentes',      titulo: 'Gerentes',      etiqueta: 'Gerente',      articulo: 'un',  rol: 'GERENTE',     soloFormulario: true },
        /* Catálogos compartidos con Activo Fijo: se administran aquí igual
           que los propios (alta, edición y baja lógica), pero la tabla es la
           de Activo Fijo y el cambio se refleja también en ese módulo. La
           bandera `externo` sólo cambia el texto de ayuda del panel.
           `unificado`: la persona se captura UNA vez con su cartera y su rol
           (persona + cartera + rol), no como un nombre suelto. */
        { clave: 'usuariosAsignados', titulo: 'Usuarios asignados', etiqueta: 'Usuario asignado', articulo: 'un', externo: true, unificado: true },
        { clave: 'puestos',           titulo: 'Puestos',            etiqueta: 'Puesto',           articulo: 'un', externo: true },
        /* No es un catálogo: es la asignación de gerente y coordinador a cada
           cartera (una cartera = un renglón). Se pinta en su propio panel. */
        { clave: 'responsablesCarteras', titulo: 'Gerente y coordinador por cartera',
          etiqueta: 'Cartera', articulo: 'una', responsables: true }
    ];

    function configCatalogo(clave) {
        return OPCIONES_CATALOGO.find(c => c.clave === clave) || null;
    }

    /* Pestañas de la vista Catálogos. Coordinadores y gerentes quedan fuera:
       ya se administran dentro de "Usuarios asignados" (persona + cartera +
       rol). Así el mismo dato no aparece en dos lugares. */
    function catalogosDePantalla() {
        return OPCIONES_CATALOGO.filter(cfg => !cfg.soloFormulario);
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
        /* El <select> se repintó: el buscador refleja la persona elegida. */
        sincronizarPersonaElegida();
        actualizarRequerimientoGestor();
        /* La cartera manda sobre gerente y coordinador: al repintar los
           selects se vuelve a recortar la lista a sus responsables. */
        aplicarResponsablesCartera(false);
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
        /* Los contadores acompañan al filtro de cartera: si la tabla muestra
           una cartera, los números también son de esa cartera. La búsqueda por
           texto NO los altera (es una consulta puntual, no un cambio de
           alcance), igual que antes. */
        const visibles = filtraCartera(equipos);
        const total = visibles.length;
        const conLinea = visibles.filter(e => String(e.NoTelefono ?? '').trim()).length;
        const sinResponsable = visibles.filter(e => !String(e.UsuarioAsignado ?? '').trim()).length;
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
        if (vistaActual === 'bitacora') return cargarBitacora();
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

    /* Filtro de cartera del listado principal. Los equipos sin cartera
       (IdCartera nulo) no coinciden con ninguna cartera elegida, que es lo
       que se espera: si se quieren ver, se elige "Todas". */
    function filtraCartera(lista) {
        if (!filtroCartera) return lista;
        return lista.filter(r => String(r.IdCartera ?? '') === String(filtroCartera));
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

        /* La tabla se repinta: el menú de una fila anterior apuntaría a un
           renglón que ya no existe. */
        cerrarMenuAcciones();


        const lista = filtraCartera(filtraLocal(equipos, [
            'NombreTelefono', 'IMEI1', 'IMEI2', 'NoTelefono',
            'UsuarioAsignado', 'Puesto', 'CorreoAsignado', 'Marca', 'Modelo',
            'SistemaOperativo', 'Accesorios', 'Compania', 'Cartera',
            'Coordinador', 'Gerente', 'GestorResponsiva', 'EstadoResponsiva'
        ]));

        tablaBody.innerHTML = '';

        if (lista.length === 0) {
            sinResultados.classList.remove('oculto');
            /* Si la lista vacía se debe a la cartera elegida, el aviso lo dice:
               si no, parece que el módulo se quedó sin teléfonos. */
            sinResultadosTxt.textContent = filtroCartera
                ? 'No hay teléfonos en la cartera seleccionada. Elige «Todas» para ver el resto.'
                : 'No se encontraron teléfonos con ese criterio.';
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
                        <strong>${escaparHTML(telVisible(r.NoTelefono) || '—')}</strong>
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
            /* Ficha técnica: lo que el teléfono reportó por USB. Esa lectura
               es la fuente de la marca, modelo, SO y capacidad guardados. */
            celda.appendChild(crearBotonAccion(iconoOjo(), 'Ver detalle (ficha técnica USB)', 'ver', () => abrirDetalleTecnico(r), 'cel:listado:ver'));
            celda.appendChild(crearBotonAccion(iconoEditar(), 'Editar', 'editar', () => abrirEdicion(r.IdCelular), 'cel:editar'));

            /* El resto de acciones son de uso ocasional: viven en el menú "⋯"
               para no apilar iconos en cada renglón. */
            const masAcciones = [
                {
                    icono: iconoHistorial(), texto: 'Historial de cambios',
                    clase: 'historial', accion: () => verHistorial(r), permiso: 'cel:historial'
                }
            ];
            if (r.IdUsuarioAsignado) {
                masAcciones.push(
                    {
                        icono: iconoOjo(), texto: 'Ver responsiva (PDF)',
                        clase: 'ver', accion: () => verPDF(r.IdCelular), permiso: 'cel:pdf'
                    },
                    {
                        icono: iconoGuardar(), texto: 'Guardar responsiva (PDF)',
                        clase: 'guardar', accion: () => guardarPDF(r.IdCelular), permiso: 'cel:pdf'
                    }
                );
            }
            if (r.IdUsuarioAsignado || Number(r.TotalResponsivas) > 0) {
                masAcciones.push({
                    icono: iconoHistorial(), texto: 'Versiones de responsiva firmada',
                    clase: 'versiones', accion: () => verVersionesResponsiva(r), permiso: 'cel:pdf'
                });
            }
            if (r.IdUsuarioAsignado && r.IdGestorCelular) {
                masAcciones.push(
                    {
                        icono: iconoGuardar(), texto: 'Subir o actualizar responsiva firmada',
                        clase: 'subir-responsiva', accion: () => subirResponsiva(r), permiso: 'cel:responsiva:gestionar'
                    },
                    /* Pedir firma sin abrir el teléfono: la responsiva se
                       genera en el momento, no hay que subir ningún PDF. */
                    {
                        icono: iconoFirma(), texto: 'Solicitar firma de la responsiva',
                        clase: 'firma', accion: () => solicitarFirmaEquipo(r.IdCelular), permiso: 'cel:firma:gestionar'
                    }
                );
            }
            masAcciones.push({
                icono: iconoPapelera(), texto: 'Eliminar',
                clase: 'eliminar', accion: () => eliminarCelular(r), permiso: 'cel:eliminar'
            });

            celda.appendChild(crearBotonMasAcciones(masAcciones));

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
                <td data-label="Número"><strong class="cel-numero-tabla">${escaparHTML(telVisible(r.NoTelefono) || '—')}</strong></td>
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
                datoFicha('Teléfono',       escaparHTML(telVisible(r.NoTelefono))),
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
                datoFicha('Teléfono anterior', escaparHTML(telVisible(r.NoTelefonoAnterior))),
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
       FICHA TÉCNICA (USB / ADB)
       ---------------------------------------------------------
       Todo lo que el teléfono reportó al darlo de alta por USB quedó
       guardado en CelularesEquiposAdb; la vista vw_CelularesEquiposAdbFicha
       devuelve la última lectura de cada teléfono. Aquí sólo se muestra:
       sirve para comprobar que lo capturado coincide con el equipo físico
       antes de entregarlo. El IMEI nunca se lee del teléfono.
       ========================================================= */
    function mbAFicha(mb) {
        const numero = Number(mb);
        if (!Number.isFinite(numero) || numero <= 0) return null;
        const gb = numero / 1024;
        if (gb < 1) return `${numero} MB`;
        return `${(Math.round(gb * 10) / 10)} GB (${numero.toLocaleString('es-MX')} MB)`;
    }

    /* RAM total y Almacenamiento total llegan ya estandarizados a la
       capacidad comercial (12 GB, 512 GB): se muestran limpios para que dos
       equipos iguales se lean igual y no aparezcan "10.9 GB"/"464.4 GB". */
    function capacidadFicha(mb) {
        const numero = Number(mb);
        if (!Number.isFinite(numero) || numero <= 0) return null;
        const gb = numero / 1024;
        return gb >= 1 ? `${Math.round(gb)} GB` : `${numero} MB`;
    }

    function modoLecturaTexto(modo) {
        if (!modo) return null;
        return String(modo).toLowerCase() === 'fastboot' ? 'Fastboot' : 'ADB';
    }

    /* Secciones declaradas como datos: agregar un campo es una línea aquí.
       Los nombres son los de la vista (PascalCase) para que el detalle y la
       base usen exactamente la misma clave y no haya cruces equivocados. */
    const SECCIONES_DETALLE_TEC = [
        {
            titulo: 'Identificación del equipo',
            campos: [
                ['Serie reportada', 'NumeroSerie'],
                ['Marca detectada', 'MarcaDetectada'],
                ['Modelo detectado', 'ModeloDetectado'],
                ['Nombre del dispositivo', 'NombreDispositivo'],
                ['Android', 'VersionAndroid'],
                ['Nivel de API (SDK)', 'VersionSdk'],
                ['Modo de lectura', 'ModoLectura', modoLecturaTexto],
                ['Última lectura', 'FechaLectura', formatearFechaHora]
            ]
        },
        {
            titulo: 'Capacidad y rendimiento',
            campos: [
                ['RAM total', 'RamTotalMb', capacidadFicha],
                ['RAM disponible', 'RamDisponibleMb', mbAFicha],
                ['Almacenamiento total', 'AlmacenamientoTotalMb', capacidadFicha],
                ['Almacenamiento libre', 'AlmacenamientoLibreMb', mbAFicha],
                ['Procesador', 'CpuModelo'],
                ['Núcleos', 'CpuNucleos', valor => `${valor} núcleos`],
                ['Pantalla', 'PantallaResolucion'],
                ['Densidad de pantalla', 'PantallaDensidad', valor => `${valor} dpi`]
            ]
        },
        {
            titulo: 'Batería',
            campos: [
                ['Nivel', 'BateriaNivel', valor => `${valor}%`],
                ['Estado', 'BateriaEstado'],
                ['Salud', 'BateriaSalud'],
                ['Temperatura', 'BateriaTemperatura', valor => `${valor} °C`]
            ]
        },
        {
            titulo: 'Tarjeta SIM',
            campos: [
                ['Estado', 'EstadoSim'],
                ['Operador', 'OperadorSim'],
                ['Código de operador', 'OperadorCodigoSim'],
                ['País', 'PaisSim'],
                ['ICCID', 'IccidSim'],
                ['Compañía registrada', 'CompaniaSim']
            ]
        },
        {
            titulo: 'Cuentas y aplicaciones',
            campos: [
                ['Cuentas ligadas', 'CuentasTotal', valor => `${valor} en total`],
                ['Cuentas de Google', 'CuentasGoogle', valor => (valor ? `${valor} ligada(s)` : 'Ninguna')],
                ['Correo ligado (Google)', 'CuentaGoogle'],
                ['Tipos de cuenta', 'CuentasTipos'],
                ['Aplicaciones instaladas', 'AppsTotales'],
                ['Aplicaciones de usuario', 'AppsUsuario'],
                ['Android ID', 'AndroidId']
            ]
        },
        {
            titulo: 'Sistema y compilación',
            campos: [
                ['ID de compilación', 'BuildId'],
                ['Compilación mostrada', 'BuildDisplay'],
                ['Fecha de compilación', 'BuildFecha'],
                ['Tipo de compilación', 'BuildTipo'],
                ['Etiquetas', 'BuildTags'],
                ['Parche de seguridad', 'ParcheSeguridad'],
                ['Arquitectura', 'Arquitectura'],
                ['Plataforma', 'Plataforma'],
                ['Hardware', 'Hardware'],
                ['Producto', 'Producto'],
                ['Cifrado', 'Cifrado'],
                ['Root', 'Root', valor => (valor ? 'Sí' : 'No')]
            ]
        }
    ];

    function mostrarAvisoTec(texto) {
        if (!detalleTecAviso) return;
        if (!texto) {
            detalleTecAviso.textContent = '';
            detalleTecAviso.classList.add('oculto');
            return;
        }
        detalleTecAviso.textContent = texto;
        detalleTecAviso.classList.remove('oculto');
    }

    function seccionTec(titulo, filas) {
        if (!filas.length) return '';
        return `<section class="cel-tec-seccion">
            <h4 class="cel-tec-titulo">${escaparHTML(titulo)}</h4>
            <div class="cel-ficha">${filas.map(([etiqueta, valor]) => datoFicha(etiqueta, escaparHTML(valor))).join('')}</div>
        </section>`;
    }

    /* La ficha viene de la base: se recorren las secciones declaradas y se
       omite lo que el equipo no reportó, para no llenar el modal de "—". */
    function piezasFichaTecnica(ficha) {
        const piezas = [];
        for (const seccion of SECCIONES_DETALLE_TEC) {
            const filas = [];
            for (const [etiqueta, llave, formato] of seccion.campos) {
                const crudo = ficha[llave];
                if (crudo === undefined || crudo === null || crudo === '') continue;
                if (typeof crudo === 'object') continue;
                const valor = formato ? formato(crudo) : String(crudo);
                if (valor === undefined || valor === null || valor === '') continue;
                filas.push([etiqueta, valor]);
            }
            const html = seccionTec(seccion.titulo, filas);
            if (html) piezas.push(html);
        }
        return piezas;
    }

    /* Datos del registro (los que se capturaron a mano) para contrastarlos
       con lo que reportó el teléfono: así se detecta un cruce de equipos. */
    function piezasEquipoRegistrado(equipo) {
        const filas = [
            ['Nombre', equipo.NombreTelefono],
            ['Marca', equipo.Marca],
            ['Modelo', equipo.Modelo],
            ['Sistema operativo', equipo.SistemaOperativo],
            ['IMEI 1', equipo.IMEI1],
            ['IMEI 2', equipo.IMEI2],
            ['Línea', equipo.NoTelefono],
            ['Compañía', equipo.Compania],
            ['Usuario asignado', equipo.UsuarioAsignado],
            ['Cartera', equipo.Cartera]
        ].filter(([, valor]) => valor !== undefined && valor !== null && valor !== '')
            .map(([etiqueta, valor]) => [etiqueta, String(valor)]);
        return seccionTec('Equipo registrado', filas);
    }

    function tablaLecturasTec(lecturas) {
        if (!Array.isArray(lecturas) || lecturas.length === 0) return '';
        const filas = lecturas.map(l => `
            <tr>
                <td data-label="Fecha">${escaparHTML(formatearFechaHora(l.FechaLectura))}</td>
                <td data-label="Modo">${escaparHTML(modoLecturaTexto(l.ModoLectura) || '—')}</td>
                <td data-label="Serie">${escaparHTML(l.NumeroSerie || '—')}</td>
                <td data-label="Modelo">${escaparHTML(l.ModeloDetectado || '—')}</td>
                <td data-label="Android">${escaparHTML(l.VersionAndroid || '—')}</td>
                <td data-label="RAM">${escaparHTML(capacidadFicha(l.RamTotalMb) || '—')}</td>
                <td data-label="Almacenamiento">${escaparHTML(capacidadFicha(l.AlmacenamientoTotalMb) || '—')}</td>
                <td data-label="Operador SIM">${escaparHTML(l.OperadorSim || '—')}</td>
            </tr>`).join('');

        return `<section class="cel-tec-seccion">
            <h4 class="cel-tec-titulo">Lecturas guardadas (últimas ${lecturas.length})</h4>
            <p class="cel-tec-nota">Si el teléfono cambió de SIM, de versión o de capacidad, aquí se ve la diferencia entre lecturas.</p>
            <div class="cel-tabla-scroll">
                <table class="data-table cel-tabla-historial">
                    <thead>
                        <tr>
                            <th>Fecha</th>
                            <th>Modo</th>
                            <th>Serie</th>
                            <th>Modelo</th>
                            <th>Android</th>
                            <th>RAM</th>
                            <th>Almacenamiento</th>
                            <th>Operador SIM</th>
                        </tr>
                    </thead>
                    <tbody>${filas}</tbody>
                </table>
            </div>
        </section>`;
    }

    async function abrirDetalleTecnico(fila) {
        if (!modalDetalleTec || !detalleTecCuerpo) return;

        if (detalleTecTitulo) {
            detalleTecTitulo.textContent = `Ficha técnica · ${fila.NombreTelefono || fila.IMEI1 || 'teléfono'}`;
        }
        mostrarAvisoTec('');
        detalleTecCuerpo.innerHTML = '<p class="cel-tec-nota">Consultando la ficha guardada…</p>';
        modalDetalleTec.style.display = 'flex';
        document.body.style.overflow = 'hidden';

        let res;
        try {
            res = await window.api.celulares.verDetalleTecnico(fila.IdCelular);
        } catch (err) {
            res = { ok: false, mensaje: err.message };
        }

        if (!res || res.ok !== true) {
            detalleTecCuerpo.innerHTML = '';
            mostrarAvisoTec(mensajeDeError(res, 'No se pudo consultar la ficha técnica.'));
            return;
        }

        const piezas = [piezasEquipoRegistrado(res.equipo || fila)];

        if (res.ficha) {
            piezas.push(...piezasFichaTecnica(res.ficha));
            piezas.push(tablaLecturasTec(res.lecturas));
        } else {
            mostrarAvisoTec(res.disponible
                ? 'Este teléfono no tiene lecturas por USB guardadas: se capturó a mano o el alta no se hizo con el teléfono conectado.'
                : (res.mensaje || 'La ficha técnica todavía no está disponible.'));
        }

        if (res.disponible === false && res.ficha && res.mensaje) mostrarAvisoTec(res.mensaje);

        detalleTecCuerpo.innerHTML = piezas.filter(Boolean).join('');
    }

    function cerrarDetalleTecnico() {
        if (modalDetalleTec) modalDetalleTec.style.display = 'none';
        document.body.style.overflow = '';
        if (detalleTecCuerpo) detalleTecCuerpo.innerHTML = '';
        mostrarAvisoTec('');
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

    /* El número es un bien físico único: si el backend dice que ya vive en un
       teléfono activo, no se debe volver a asignar aunque el stock lo tenga
       como "Disponible" (desfase de capturas anteriores). */
    function enTelefonoActivo(fila) {
        return Number(fila?.EnEquipo) === 1 && fila?.Estado !== 'Asignado';
    }

    function avisoEnTelefono(fila) {
        if (!enTelefonoActivo(fila)) return '';
        const dueno = fila.NombreTelefono ? ` Está en "${fila.NombreTelefono}".` : '';
        return `<span class="cel-stock-aviso" title="Ya está en un teléfono activo.${escaparHTML(dueno)}">En un teléfono</span>`;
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
            const aviso = avisoEnTelefono(s);
            return `
                <tr data-stock-id="${s.IdStockNumero}">
                    <td data-label="Número"><strong class="cel-numero-tabla">${escaparHTML(telVisible(s.NoTelefono) || '—')}</strong></td>
                    <td data-label="Compañía">${escaparHTML(s.Compania || '—')}</td>
                    <td data-label="Estado"><span class="cel-stock-estado cel-stock-estado--${claseEstado}">${escaparHTML(s.Estado || 'Sin estado')}</span>${aviso}</td>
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

            /* Editar sólo tiene sentido en los disponibles: un número
               asignado se mueve con "Cambiar número" (deja traza en los dos
               lados) y uno dado de baja se reingresa desde "Agregar números".
               Si el stock lo da por disponible pero ya vive en un teléfono,
               tampoco se edita ni se da de baja: se corrige desde ese equipo. */
            if (fila.Estado === 'Disponible' && !enTelefonoActivo(fila)) {
                contenedor.appendChild(crearBotonAccion(
                    iconoEditar(), 'Editar número', 'editar',
                    () => editarNumeroStock(fila),
                    'cel:stock:editar'
                ));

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

    /* Edición de un número del stock. Sólo disponible: el backend rechaza
       asignados y bajas. Cada edición deja un movimiento 'Edicion'. */
    async function editarNumeroStock(fila) {
        const companias = catalogos.companias || [];
        if (companias.length === 0) {
            await alertaError('Falta el catálogo de compañías',
                'Agrega al menos una compañía en la pestaña Catálogos antes de editar números.');
            return;
        }

        const opciones = companias
            .map(c => `<option value="${escaparHTML(c.Id)}"${String(c.Id) === String(fila.IdCompaniaCelular) ? ' selected' : ''}>${escaparHTML(c.Nombre)}</option>`)
            .join('');

        const resultado = await Swal.fire({
            title: 'Editar número del stock',
            html: `
                <div class="cel-stock-form">
                    <div class="cel-swal-nota">
                        Se actualiza el número, la compañía y las observaciones.
                        Si el número cambia, no puede existir en otro renglón del
                        stock ni estar en un teléfono. Queda registrado en los
                        movimientos del número.
                    </div>
                    <label class="swal-cat-label" for="swal-edit-numero">Número <span class="req">*</span></label>
                    <input id="swal-edit-numero" type="tel" class="swal-cat-input" maxlength="10"
                        inputmode="numeric" pattern="[0-9]{10}" autocomplete="off"
                        value="${escaparHTML(fila.NoTelefono || '')}">
                    <label class="swal-cat-label" for="swal-edit-compania">Compañía <span class="req">*</span></label>
                    <select id="swal-edit-compania" class="swal-cat-input">${opciones}</select>
                    <label class="swal-cat-label" for="swal-edit-obs">Observaciones (opcional)</label>
                    <input id="swal-edit-obs" type="text" class="swal-cat-input" maxlength="200"
                        placeholder="Ej. chip en resguardo" value="${escaparHTML(fila.Observaciones || '')}">
                    <label class="swal-cat-label" for="swal-edit-motivo">Motivo del cambio (opcional)</label>
                    <input id="swal-edit-motivo" type="text" class="swal-cat-input" maxlength="200"
                        placeholder="Ej. se capturó mal el número">
                    <div class="swal-cat-error" hidden></div>
                </div>
            `,
            showCloseButton: true,
            confirmButtonText: 'Guardar cambios',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm cel-stock-modal',
                confirmButton: 'swal2-confirm swal2-styled'
            },
            didOpen: () => {
                const inputNumero = document.getElementById('swal-edit-numero');
                soloDiezDigitos(inputNumero);
                inputNumero?.focus();
                inputNumero?.select();
            },
            preConfirm: () => {
                const numero = (document.getElementById('swal-edit-numero')?.value || '').replace(/\D/g, '');
                const idCompania = document.getElementById('swal-edit-compania')?.value;
                if (!numero) {
                    marcarErrorSwal('Captura el número de 10 dígitos.');
                    return false;
                }
                if (numero.length !== 10) {
                    marcarErrorSwal('El número debe tener 10 dígitos.');
                    return false;
                }
                if (!idCompania) {
                    marcarErrorSwal('Selecciona la compañía del número.');
                    return false;
                }
                return {
                    idStockNumero: fila.IdStockNumero,
                    NoTelefono: numero,
                    IdCompaniaCelular: Number(idCompania),
                    Observaciones: texto(document.getElementById('swal-edit-obs')?.value),
                    motivo: texto(document.getElementById('swal-edit-motivo')?.value)
                };
            }
        });

        if (!resultado.isConfirmed) return;

        try {
            const res = await window.api.celulares.editarStock(resultado.value);
            if (!res || !res.ok) {
                await alertaError('No se pudo editar el número',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            await cargarStock();
            toastExito(res.mensaje || 'Número actualizado');
        } catch (err) {
            await alertaError('No se pudo editar el número', err.message);
        }
    }

    /* Opciones <optgroup> del stock: la compañía del teléfono va primero para
       que el caso normal no exija buscar entre cientos de números. */
    function opcionesStockPorCompania(lista, companiaPreferida = '') {
        const porCompania = new Map();
        (lista || []).forEach(x => {
            const clave = x.Compania || 'Sin compañía';
            if (!porCompania.has(clave)) porCompania.set(clave, []);
            porCompania.get(clave).push(x);
        });
        const claves = [...porCompania.keys()].sort((a, b) => {
            const aPropia = companiaPreferida && a === companiaPreferida;
            const bPropia = companiaPreferida && b === companiaPreferida;
            if (aPropia !== bPropia) return aPropia ? -1 : 1;
            return a.localeCompare(b, 'es');
        });
        return claves.map(clave =>
            `<optgroup label="${escaparHTML(clave)}">` +
            porCompania.get(clave).map(x =>
                `<option value="${escaparHTML(x.IdStockNumero)}">${escaparHTML(x.NoTelefono)}</option>`
            ).join('') + '</optgroup>'
        ).join('');
    }

    /* Selector de números disponibles del stock, compartido por "Cambiar
       número" y por los botones "Del stock" del formulario. Devuelve el
       renglón elegido (NoTelefono, IdCompaniaCelular) o null si se cancela.

       Existe porque el número es un bien físico único: si se teclea a mano uno
       que ya vive en otro teléfono, el guardado falla al final de la captura. */
    async function elegirNumeroDelStock(opciones = {}) {
        let disponibles;
        try {
            disponibles = await window.api.celulares.listarStock({ estado: 'Disponible' });
        } catch (err) {
            await alertaError('No se pudo consultar el stock', err.message);
            return null;
        }
        if (!esLista(disponibles)) {
            await alertaError('No se pudo consultar el stock',
                mensajeDeError(disponibles, 'Inténtalo de nuevo.'));
            return null;
        }

        /* Los números ya escritos en este formulario no se ofrecen, y tampoco
           los que ya viven en un teléfono activo aunque el stock los tenga
           como "Disponible" (desfase de capturas viejas). */
        const usados = new Set((opciones.excluir || [])
            .map(n => soloDigitos(n))
            .filter(Boolean));
        const libres = disponibles.filter(x => {
            const numero = soloDigitos(x.NoTelefono);
            if (!numero || usados.has(numero)) return false;
            return !Number(x.EnEquipo);
        });
        if (libres.length === 0) {
            await alertaError('No hay números disponibles',
                'Agrega números al stock desde Inventario de números → "Agregar números" y vuelve a intentarlo.');
            return null;
        }

        const resultado = await Swal.fire({
            title: opciones.titulo || 'Tomar un número del stock',
            html: `
                <div class="cel-stock-form">
                    <div class="cel-swal-nota">
                        ${opciones.nota || 'El número se toma del stock disponible y queda asignado a este teléfono al guardar.'}
                    </div>
                    <label class="swal-cat-label" for="swal-stock-numero">Número disponible <span class="req">*</span></label>
                    <select id="swal-stock-numero" class="swal-cat-input">
                        ${opcionesStockPorCompania(libres, opciones.companiaPreferida || '')}
                    </select>
                    <div class="swal-cat-error" hidden></div>
                </div>`,
            showCloseButton: true,
            confirmButtonText: opciones.textoConfirmar || 'Usar este número',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm cel-stock-modal',
                confirmButton: 'swal2-confirm swal2-styled'
            },
            didOpen: () => document.getElementById('swal-stock-numero')?.focus(),
            preConfirm: () => {
                const id = Number(document.getElementById('swal-stock-numero')?.value);
                if (!id) {
                    marcarErrorSwal('Selecciona un número del stock.');
                    return false;
                }
                return id;
            }
        });
        if (!resultado.isConfirmed) return null;
        return libres.find(x => Number(x.IdStockNumero) === Number(resultado.value)) || null;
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

        const opciones = opcionesStockPorCompania(libres, equipo.Compania);

        const resultado = await Swal.fire({
            title: 'Cambiar número',
            html: `
                <div class="cel-stock-form">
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
                    <textarea id="cel-motivo" class="swal-cat-input" rows="3" maxlength="400"
                        placeholder="Ej. Baja de la línea por robo / cambio de chips"></textarea>
                    <div class="swal-cat-error" hidden></div>
                </div>`,
            showCloseButton: true,
            confirmButtonText: 'Cambiar número',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm cel-stock-modal',
                confirmButton: 'swal2-confirm swal2-styled'
            },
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
                    <span class="cel-telefono-chip">${escaparHTML(telVisible(m.NoTelefono))}</span>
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
            /* El aviso va DENTRO de la tabla de eliminados. Antes se mostraba
               #sin-resultados, que pertenece a la vista Celulares: desde la
               pestaña Eliminados se veía una pantalla en blanco y parecía
               que el módulo no funcionaba. */
            if (cardEliminados) cardEliminados.style.display = '';
            tablaElimBody.innerHTML = `<tr><td class="cel-tabla-vacia" colspan="8">${
                eliminados.length === 0
                    ? 'Todavía no hay teléfonos eliminados.'
                    : 'Ningún teléfono eliminado coincide con la búsqueda.'
            }</td></tr>`;
            return;
        }

        if (cardEliminados) cardEliminados.style.display = '';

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
                        <span class="cel-sub">${escaparHTML(telVisible(r.NoTelefono) || '—')}</span>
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
        sincronizarPersonaElegida();
    }

    function limpiarFormulario() {
        if (formulario) formulario.reset();
        /* En el alta, "quién asignó" se muestra con el usuario de la sesión;
           el valor real lo vuelve a fijar el backend. */
        pintarSelectsFormulario({ asigno: nombreUsuarioSesion() });
        if (inpFechaAsig) inpFechaAsig.value = hoyISO();
        if (inpLineaNueva) inpLineaNueva.value = '';
        /* Alta nueva: una sola línea (la del No. Teléfono, si ya se escribió). */
        lineasFormulario = [];
        renderLineasFormulario();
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
        inpTelefono.value      = telVisible(equipo.NoTelefono);
        inpCorreo.value        = equipo.CorreoAsignado ?? '';
        inpTelAnterior.value   = telVisible(equipo.NoTelefonoAnterior);
        inpFechaAsig.value     = fechaAInput(equipo.FechaAsignacion);
        inpLineaNueva.value    = equipo.LineaNueva ? '1' : '0';
        inpObservaciones.value = equipo.Observaciones ?? '';

        /* Líneas guardadas (o, sin la migración, el número del equipo). El
           historial de firmas ya no se pinta aquí: la responsiva se pide y
           se consulta desde las acciones de la fila. */
        lineasFormulario = lineasDeEquipo(equipo);
        renderLineasFormulario();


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
            /* El input se ve 55 2324 3231; al backend se manda plano. */
            NoTelefono:            telPlano(inpTelefono.value),
            IdCompaniaCelular:     selCompania.value ? Number(selCompania.value) : null,
            IdUsuarioAsignado:     selUsuario.value ? Number(selUsuario.value) : null,
            IdPuesto:              selPuesto?.value ? Number(selPuesto.value) : null,
            CorreoAsignado:        texto(inpCorreo.value),
            IdCartera:             selCartera.value ? Number(selCartera.value) : null,
            IdCoordinadorCelular:  selCoordinador.value ? Number(selCoordinador.value) : null,
            IdGerenteCelular:      selGerente.value ? Number(selGerente.value) : null,
            IdGestorCelular:       selGestor.value ? Number(selGestor.value) : null,
            NoTelefonoAnterior:    telPlano(inpTelAnterior.value),
            /* "Quién asignó" NO viaja desde aquí: el backend lo toma del
               usuario de la sesión (es un dato de auditoría). */
            FechaAsignacion:       inpFechaAsig.value || null,
            LineaNueva:            inpLineaNueva.value === '' ? null : inpLineaNueva.value === '1',
            Observaciones:         texto(inpObservaciones.value),
            /* Todas las líneas con su WhatsApp. El número del equipo va
               incluido como principal, así que nunca se pierde. */
            Lineas:                leerLineasFormulario()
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

        /* Líneas adicionales: cada una con 10 dígitos y sin repetirse. */
        const lineas = Array.isArray(datos.Lineas) ? datos.Lineas : [];
        const vistas = new Set();
        for (const linea of lineas) {
            if (linea.NoTelefono.length !== 10) {
                return `La línea ${linea.NoTelefono || '(vacía)'} debe tener exactamente 10 dígitos.`;
            }
            if (vistas.has(linea.NoTelefono)) {
                return `El número ${linea.NoTelefono} está repetido en las líneas del teléfono.`;
            }
            vistas.add(linea.NoTelefono);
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
                /* Guardar puede cambiar responsable o gestor: lo pendiente de
                   firma cambia con él, así que la campanita se actualiza sin
                   esperar al siguiente ciclo. */
                cargarFirmasPendientes();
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

    /* ---------- ficha técnica (USB / ADB) ---------- */
    if (detalleTecCerrar) detalleTecCerrar.addEventListener('click', cerrarDetalleTecnico);
    if (modalDetalleTec) {
        modalDetalleTec.addEventListener('click', e => {
            if (e.target === modalDetalleTec) cerrarDetalleTecnico();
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
        if (modalDetalleTec && modalDetalleTec.style.display === 'flex') cerrarDetalleTecnico();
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
            /* La carga manual cierra la solicitud pendiente: la campanita
               tiene que dejar de contar ese teléfono de inmediato. */
            cargarFirmasPendientes();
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

        /* Coordinadores y gerentes NO son catálogos propios: son personas con un
           rol en una cartera. Por eso el alta pide también la cartera (la que
           ya está elegida en el formulario sirve de propuesta) y el backend la
           guarda como un solo renglón persona + cartera + rol. */
        const porRol = Boolean(cfg.rol || cfg.unificado);
        /* Sólo el catálogo de personas deja elegir el rol; para coordinadores y
           gerentes el rol ya viene de la pestaña (cfg.rol). */
        const pideRol = Boolean(cfg.unificado);
        const carteraSugerida = selCartera?.value || '';

        const resultado = await Swal.fire({
            title: `Nuev${genero} ${cfg.etiqueta.toLowerCase()}`,
            html: `<div class="swal-cat-form">
                ${campoTextoSwal({
                    id: 'swal-cel-cat',
                    label: `Nombre de ${articulo} ${cfg.etiqueta.toLowerCase()}`,
                    max: 150,
                    placeholder: `Ej. ${cfg.etiqueta === 'Compañía' ? 'TELCEL' : 'Nombre'}` 
                })}
                ${porRol ? `<label class="swal-cat-label" for="swal-cel-cat-cartera">Cartera</label>
                <select id="swal-cel-cat-cartera" class="swal-cat-input">
                    ${opcionesCarteraHTML(carteraSugerida)}
                </select>` : ''}
                ${pideRol ? `<label class="swal-cat-label" for="swal-cel-cat-puesto">Rol</label>
                <select id="swal-cel-cat-puesto" class="swal-cat-input">
                    ${opcionesPuestoHTML(selPuesto?.value || '')}
                </select>` : ''}
                ${porRol ? `<p class="swal-cat-nota">Se da de alta a la persona una sola vez y queda
                   asignada a esa cartera${pideRol ? ' con ese rol' : ` como ${escaparHTML(cfg.etiqueta.toLowerCase())}`}.
                   Si ya existe con ese nombre se reutiliza, no se duplica.</p>` : ''}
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
                if (!porRol) return { Nombre: valor };

                /* Sin cartera la persona quedaría suelta (el problema del
                   modelo viejo de dos catálogos): se exige aquí. */
                const selectCartera = document.getElementById('swal-cel-cat-cartera');
                const idCartera = Number(selectCartera?.value || 0);
                if (!idCartera) {
                    marcarErrorSwal(`Selecciona la cartera de ${articulo} ${cfg.etiqueta.toLowerCase()}.`);
                    selectCartera?.focus();
                    return false;
                }
                const datos = { Nombre: valor, IdCartera: idCartera };

                /* Catálogo de personas: el rol es parte del mismo registro. */
                if (pideRol) {
                    const selectPuesto = document.getElementById('swal-cel-cat-puesto');
                    const idPuesto = Number(selectPuesto?.value || 0);
                    if (!idPuesto) {
                        marcarErrorSwal('Selecciona el rol de la persona en esa cartera.');
                        selectPuesto?.focus();
                        return false;
                    }
                    datos.IdPuesto = idPuesto;
                }
                return datos;
            }
        });

        if (!resultado.isConfirmed || !resultado.value) return;

        try {
            /* El backend enruta coordinadores/gerentes al alta unificada
               (persona + cartera + rol); los demás catálogos se crean igual
               que siempre. */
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

            /* El alta de coordinador/gerente también toca la relación
               persona-cartera: el panel de responsables se refresca solo. */
            if (porRol) await cargarResponsablesCarteras({ silencioso: true });

            const select = SELECTS_CATALOGO[clave]?.();
            const nuevo = opcionesDeCatalogo(clave)
                .find(x => normalizarBusqueda(x.Nombre) === normalizarBusqueda(resultado.value.Nombre))
                /* Si la vista del catálogo todavía no refleja a la persona, el
                   backend ya devolvió su Id: se selecciona con ese Id. */
                || (porRol && res.id ? { Id: res.id, Nombre: resultado.value.Nombre } : null);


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
        /* "Agregar línea" y "Solicitar firma" reutilizan el estilo pero tienen
           su propio manejador: sin data-cat no son alta de catálogo. */
        const clave = boton.dataset.cat || '';
        if (!clave) return;
        evento.preventDefault();
        evento.stopPropagation();
        crearCatalogoInline(clave).catch(err => {
            console.error('[alta-catalogo-celular]', clave, err);
            alertaError('No se pudo crear', err?.message || String(err));
        });
    }, true);

    /* =========================================================
       VISTA: CATÁLOGOS
       ========================================================= */
    /* La marca del modelo sólo se ofrece si el catálogo la trae: cuando la
       columna IdMarcaCelular no existe (migración pendiente) el backend no la
       devuelve y la pantalla se queda exactamente como estaba. */
    function modelosTraenMarca() {
        return opcionesDeCatalogo('modelos')
            .some(m => m && Object.prototype.hasOwnProperty.call(m, 'IdMarcaCelular'));
    }

    function nombreMarca(id) {
        const marca = (catalogos.marcas || []).find(m => Number(m.Id) === Number(id));
        return marca ? marca.Nombre : '';
    }

    function opcionesMarcaHTML(seleccionada) {
        const valor = String(seleccionada ?? '');
        return '<option value="">— Sin marca —</option>' +
            (catalogos.marcas || []).map(m =>
                `<option value="${escaparHTML(m.Id)}"${String(m.Id) === valor ? ' selected' : ''}>${escaparHTML(m.Nombre)}</option>`
            ).join('');
    }

    /* Carteras para el <select> del alta de coordinador/gerente. */
    function opcionesCarteraHTML(seleccionada) {
        const valor = String(seleccionada ?? '');
        const lista = catalogos.carteras || [];
        if (!lista.length) return '<option value="">— Sin carteras activas —</option>';
        return '<option value="">— Seleccionar cartera —</option>' +
            lista.map(c =>
                `<option value="${escaparHTML(c.Id)}"${String(c.Id) === valor ? ' selected' : ''}>${escaparHTML(c.Nombre)}</option>`
            ).join('');
    }

    /* Roles (ActivoFijoPuestos) para el <select> del catálogo de personas. */
    function opcionesPuestoHTML(seleccionado) {
        const valor = String(seleccionado ?? '');
        const lista = catalogos.puestos || [];
        if (!lista.length) return '<option value="">— Sin roles en el catálogo —</option>';
        return '<option value="">— Seleccionar rol —</option>' +
            lista.map(p =>
                `<option value="${escaparHTML(p.Id)}"${String(p.Id) === valor ? ' selected' : ''}>${escaparHTML(p.Nombre)}</option>`
            ).join('');
    }

    /* ---------- Panel: gerente y coordinador por cartera ---------- */
    function opcionesResponsableHTML(lista, seleccionado) {
        const valor = String(seleccionado ?? '');
        return '<option value="">— Sin asignar —</option>' +
            (lista || []).map(x =>
                `<option value="${escaparHTML(x.Id)}"${String(x.Id) === valor ? ' selected' : ''}>${escaparHTML(x.Nombre)}</option>`
            ).join('');
    }

    function panelResponsablesCarteras(cfg, activo) {
        const filas = responsablesCarteras || [];
        const instalado = filas.length ? filas[0].Instalado !== false : true;
        /* La lista de personas es UNA: el catálogo de usuarios asignados. Antes
           cada rol tenía su propio catálogo y una persona dada de alta como
           gerente no se podía elegir como coordinador sin duplicarla. */
        const personas = catalogos.usuariosAsignados || [];

        const cuerpo = filas.length
            ? filas.map(fila => `
                <tr data-resp-fila="${escaparHTML(fila.IdCartera)}">
                    <td data-label="Cartera"><span class="crud-catalogo-nombre">${escaparHTML(fila.Cartera)}</span></td>
                    <td data-label="Gerente">
                        <select class="cel-resp-select" data-resp-gerente aria-label="Gerente de ${escaparHTML(fila.Cartera)}">
                            ${opcionesResponsableHTML(personas, fila.IdGerenteCelular)}
                        </select>
                    </td>
                    <td data-label="Coordinador">
                        <select class="cel-resp-select" data-resp-coordinador aria-label="Coordinador de ${escaparHTML(fila.Cartera)}">
                            ${opcionesResponsableHTML(personas, fila.IdCoordinadorCelular)}
                        </select>
                    </td>
                    <td class="crud-catalogo-acciones" data-label="Acciones">
                        <button type="button" class="btn-ghost" data-resp-guardar
                                data-permiso="cel:cat:editar"
                                data-cartera="${escaparHTML(fila.IdCartera)}">Guardar</button>
                    </td>
                </tr>`).join('')
            : `<tr><td class="crud-catalogo-vacio" colspan="4">Sin carteras activas.</td></tr>`;

        return `
            <section class="crud-catalogo" data-catalogo="${cfg.clave}" role="tabpanel"${activo ? '' : ' hidden'}>
                <h3 class="crud-catalogo-titulo">${escaparHTML(cfg.titulo)}</h3>
                <div class="crud-catalogo-resumen">
                    <span>Carteras activas</span>
                    <b>${filas.length}</b>
                </div>
                <p class="cel-catalogo-ayuda">Cada cartera tiene un gerente y un coordinador asignado.
                   Los teléfonos que se registren en esa cartera los toman por omisión. La persona
                   es la misma del catálogo de usuarios asignados: aquí sólo se le da su rol en la cartera.</p>
                ${instalado ? '' : `<p class="cel-catalogo-ayuda cel-resp-aviso">
                   Falta la relación persona ↔ cartera. Ejecuta
                   <code>scripts/activo-fijo-usuarios-carteras.sql</code> (y
                   <code>scripts/activo-fijo-roles-unificados.sql</code> si vienes del modelo viejo)
                   para poder guardar cambios.</p>`}
                <div class="crud-catalogo-lista">
                    <table class="data-table cel-tabla-catalogos">
                        <thead><tr><th>Cartera</th><th>Gerente</th><th>Coordinador</th><th>Acciones</th></tr></thead>
                        <tbody>${cuerpo}</tbody>
                    </table>
                </div>
            </section>`;
    }

    /* `silencioso` se usa al arrancar el módulo: si la tabla de responsables
       todavía no existe, la pantalla sigue funcionando con los catálogos
       completos en vez de recibir un aviso apenas abre. */
    async function cargarResponsablesCarteras({ silencioso = false } = {}) {
        if (cargandoResponsables) return;
        cargandoResponsables = true;
        try {
            const res = await window.api.celulares.responsablesCarteras();
            if (!res || res.ok === false) {
                responsablesCarteras = [];
                if (!silencioso) {
                    await alertaError('No se pudieron leer los responsables',
                        mensajeDeError(res, 'Inténtalo de nuevo.'));
                }
                return;
            }
            responsablesCarteras = Array.isArray(res.filas) ? res.filas : [];
        } catch (err) {
            responsablesCarteras = [];
            if (!silencioso) await alertaError('No se pudieron leer los responsables', err.message);
        } finally {
            cargandoResponsables = false;
        }
    }

    function pintarCatalogos() {
        if (!catTabs || !catPaneles) return;
        const visibles = catalogosDePantalla();
        /* Si la pestaña activa ya no se pinta (p. ej. coordinadores), se cae
           en la primera disponible para no dejar el panel en blanco. */
        if (!visibles.some(cfg => cfg.clave === catalogoActivo)) {
            catalogoActivo = visibles[0]?.clave || catalogoActivo;
        }
        catTabs.innerHTML = visibles.map(cfg => {
            const total = cfg.responsables
                ? responsablesCarteras.length
                : opcionesDeCatalogo(cfg.clave).length;
            const activo = cfg.clave === catalogoActivo;
            return `<button type="button" class="crud-tab${activo ? ' activo' : ''}"
                        role="tab" aria-selected="${activo}" data-tab-catalogo="${cfg.clave}">
                        <span class="crud-tab-titulo">${escaparHTML(cfg.titulo)}</span>
                        <span class="crud-tab-cuenta">${total}</span>
                    </button>`;
        }).join('');

        catPaneles.innerHTML = visibles.map(cfg => {
            const registros = opcionesDeCatalogo(cfg.clave);
            const activo = cfg.clave === catalogoActivo;

            if (cfg.responsables) return panelResponsablesCarteras(cfg, activo);

            /* Sólo el catálogo de modelos lleva columna de marca. */
            const conMarca = Boolean(cfg.conMarca) && modelosTraenMarca();
            /* Personas: la cartera y el rol son parte del registro. */
            const conCarteraYRol = Boolean(cfg.unificado);
            const columnas = 3 + (conMarca ? 1 : 0) + (conCarteraYRol ? 2 : 0);

            const filas = registros.length
                ? registros.map(registro => `
                    <tr>
                        <td data-label="Nombre"><span class="crud-catalogo-nombre">${escaparHTML(registro.Nombre)}</span></td>
                        ${conMarca ? `<td data-label="Marca">${registro.IdMarcaCelular
                            ? escaparHTML(nombreMarca(registro.IdMarcaCelular))
                            : '<span class="cel-catalogo-sin-marca">Sin marca</span>'}</td>` : ''}
                        ${conCarteraYRol ? `<td data-label="Cartera">${registro.Cartera
                            ? escaparHTML(registro.Cartera)
                            : '<span class="cel-catalogo-sin-marca">Sin cartera</span>'}</td>
                        <td data-label="Rol">${registro.Rol
                            ? escaparHTML(registro.Rol)
                            : '<span class="cel-catalogo-sin-marca">Sin rol</span>'}</td>` : ''}
                        <td data-label="Estado"><span class="cel-catalogo-estado ${registro.Activo === false || registro.Activo === 0 ? 'cel-catalogo-estado--inactivo' : ''}">${registro.Activo === false || registro.Activo === 0 ? 'Inactivo' : 'Activo'}</span></td>
                        <td class="crud-catalogo-acciones" data-label="Acciones">
                            <button type="button" class="btn-ghost" data-cat-editar="${cfg.clave}"
                                    data-permiso="cel:cat:editar" data-id="${registro.Id}">Editar</button>
                            <button type="button" class="btn-ghost" data-cat-eliminar="${cfg.clave}"
                                    data-permiso="cel:cat:eliminar" data-id="${registro.Id}">Eliminar</button>
                        </td>
                    </tr>`).join('')
                : `<tr><td class="crud-catalogo-vacio" colspan="${columnas}">Sin registros.</td></tr>`;

            return `
                <section class="crud-catalogo" data-catalogo="${cfg.clave}" role="tabpanel"${activo ? '' : ' hidden'}>
                    <h3 class="crud-catalogo-titulo">${escaparHTML(cfg.titulo)}</h3>
                    <div class="crud-catalogo-resumen">
                        <span>Registros de catálogo</span>
                        <b>${registros.length}</b>
                    </div>
                    <p class="cel-catalogo-ayuda">${cfg.unificado
                        ? `Esta es la lista única de personas: se capturan una sola vez con su cartera y su rol, y los mismos datos se usan en Activo Fijo, Celulares y Responsivas. Si la persona ya existe se reutiliza, no se duplica.`
                        : cfg.externo
                            ? 'Este catálogo se comparte con Activo Fijo: lo que cambies aquí también cambia allá.'
                            : cfg.rol
                                ? `Los ${escaparHTML(cfg.titulo.toLowerCase())} son personas con ese rol en una cartera. El alta pide la cartera y guarda persona + cartera + rol de una sola vez; la persona se reutiliza si ya existe.`
                                : 'Los cambios de especificación se reflejan en la responsiva vigente; al renombrar una opción se solicitará una firma actualizada.'}</p>
                    <div class="crud-catalogo-alta">
                        ${conMarca ? `<select class="crud-catalogo-marca"
                                             aria-label="Marca del nuevo modelo">
                            ${opcionesMarcaHTML('')}
                        </select>` : ''}
                        <input type="text" maxlength="150" placeholder="Nuevo registro"
                               aria-label="Nuevo registro para ${escaparHTML(cfg.titulo)}">
                        ${cfg.rol || cfg.unificado ? `<select class="crud-catalogo-cartera"
                                             aria-label="Cartera del nuevo ${escaparHTML(cfg.etiqueta.toLowerCase())}">
                            ${opcionesCarteraHTML('')}
                        </select>` : ''}
                        ${cfg.unificado ? `<select class="crud-catalogo-puesto"
                                             aria-label="Rol de la nueva persona en esa cartera">
                            ${opcionesPuestoHTML('')}
                        </select>` : ''}
                        <button type="button" class="btn-primary" data-cat-agregar="${cfg.clave}"
                                data-permiso="cel:cat:crear">Agregar</button>
                    </div>
                    <div class="crud-catalogo-lista">
                        <table class="data-table cel-tabla-catalogos">
                            <thead><tr><th>${cfg.rol || cfg.unificado ? 'Persona' : 'Nombre'}</th>${conMarca ? '<th>Marca</th>' : ''}${conCarteraYRol ? '<th>Cartera</th><th>Rol</th>' : ''}<th>Estado</th><th>Acciones</th></tr></thead>
                            <tbody>${filas}</tbody>
                        </table>
                    </div>
                </section>`;
        }).join('');
    }

    catTabs?.addEventListener('click', async evento => {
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

        /* El panel de carteras se alimenta aparte: se pide al servidor al
           abrirlo para no cargar de más al entrar a Catálogos. */
        if (catalogoActivo === 'responsablesCarteras') {
            await cargarResponsablesCarteras();
            pintarCatalogos();
        }
    });

    catPaneles?.addEventListener('click', async evento => {
        const guardarResponsables = evento.target.closest('[data-resp-guardar]');
        if (guardarResponsables) {
            const fila = guardarResponsables.closest('[data-resp-fila]');
            const datos = {
                IdCartera: Number(guardarResponsables.dataset.cartera),
                IdGerenteCelular: Number(fila?.querySelector('[data-resp-gerente]')?.value || 0),
                IdCoordinadorCelular: Number(fila?.querySelector('[data-resp-coordinador]')?.value || 0)
            };
            guardarResponsables.disabled = true;
            try {
                const res = await window.api.celulares.guardarResponsablesCartera(datos);
                if (!res || !res.ok) {
                    await alertaError('No se pudieron guardar',
                        mensajeDeError(res, 'Inténtalo de nuevo.'));
                    return;
                }
                await cargarResponsablesCarteras();
                pintarCatalogos();
                toastExito(res.mensaje || 'Responsables guardados');
            } catch (err) {
                await alertaError('No se pudieron guardar', err.message);
            } finally {
                guardarResponsables.disabled = false;
            }
            return;
        }

        const agregar = evento.target.closest('[data-cat-agregar]');
        if (agregar) {
            const clave = agregar.dataset.catAgregar;
            const cfg = configCatalogo(clave);
            const panel = agregar.closest('[data-catalogo]');
            const input = panel?.querySelector('.crud-catalogo-alta input');
            const nombre = (input?.value || '').trim();
            if (!nombre) {
                input?.focus();
                return;
            }
            /* El selector de marca sólo existe en el panel de modelos. */
            const marca = panel?.querySelector('.crud-catalogo-marca')?.value;
            /* Las personas (coordinadores, gerentes y usuarios asignados) se
               dan de alta CON su cartera y su rol: es un solo renglón, no un
               nombre suelto que después hay que ir a completar a otro lado. */
            const conCarteraYRol = Boolean(cfg?.rol || cfg?.unificado);
            const selectCartera = panel?.querySelector('.crud-catalogo-cartera');
            const selectPuesto  = panel?.querySelector('.crud-catalogo-puesto');
            const idCartera = conCarteraYRol ? Number(selectCartera?.value || 0) : null;
            /* En coordinadores/gerentes el rol es el de la pestaña; en el
               catálogo de personas lo elige el usuario. */
            const idPuesto = cfg?.unificado ? Number(selectPuesto?.value || 0) : null;
            if (conCarteraYRol && !idCartera) {
                await alertaError('Falta la cartera',
                    `Selecciona la cartera a la que pertenece ${cfg.etiqueta.toLowerCase() === 'gerente' ? 'el gerente' : 'el coordinador'}.`);
                selectCartera?.focus();
                return;
            }
            if (cfg?.unificado && !idPuesto) {
                await alertaError('Falta el rol',
                    'Selecciona el rol de la persona en esa cartera (gerente, coordinador, agente…).');
                selectPuesto?.focus();
                return;
            }
            await guardarRegistroCatalogo(clave, nombre, null, marca, idCartera, idPuesto);
            /* El alta quedó guardada: se limpia para no capturar dos veces. */
            if (input) input.value = '';
            if (selectCartera) selectCartera.value = '';
            if (selectPuesto) selectPuesto.value = '';
            return;
        }

        const editar = evento.target.closest('[data-cat-editar]');
        if (editar) {
            const clave = editar.dataset.catEditar;
            const id = Number(editar.dataset.id);
            const cfg = configCatalogo(clave);
            const registro = opcionesDeCatalogo(clave).find(x => Number(x.Id) === id);
            if (!registro) return;

            /* El catálogo de modelos puede llevar marca. Sólo se ofrece cuando
               la columna existe de verdad en la tabla; si no, el modal queda
               igual que antes. */
            const conMarca = Boolean(cfg.conMarca) && modelosTraenMarca();
            /* Personas: en el mismo modal se corrige el nombre, la cartera y
               el rol. Es el único lugar donde se edita ese dato. */
            const conPersona = Boolean(cfg.unificado);

            const resultado = await Swal.fire({
                title: `Editar ${cfg.etiqueta.toLowerCase()}`,
                html: `<div class="swal-cat-form">
                    ${campoTextoSwal({
                        id: 'swal-cel-cat',
                        label: `Nombre de la ${cfg.etiqueta.toLowerCase()}`,
                        valor: registro.Nombre,
                        max: 150
                    })}
                    ${conMarca ? `<label class="swal-cat-label" for="swal-cel-cat-marca">Marca</label>
                    <select id="swal-cel-cat-marca" class="swal-cat-input">
                        ${opcionesMarcaHTML(registro.IdMarcaCelular)}
                    </select>` : ''}
                    ${conPersona ? `<label class="swal-cat-label" for="swal-cel-cat-cartera">Cartera</label>
                    <select id="swal-cel-cat-cartera" class="swal-cat-input">
                        ${opcionesCarteraHTML(registro.IdCartera)}
                    </select>
                    <label class="swal-cat-label" for="swal-cel-cat-puesto">Rol</label>
                    <select id="swal-cel-cat-puesto" class="swal-cat-input">
                        ${opcionesPuestoHTML(registro.IdPuesto)}
                    </select>
                    <p class="swal-cat-nota">El nombre y la relación con la cartera son los
                       mismos que usan Activo Fijo, Celulares y Responsivas.</p>` : ''}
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
                    if (!conPersona) {
                        return {
                            nombre: valor,
                            marca: conMarca ? (document.getElementById('swal-cel-cat-marca')?.value || '') : ''
                        };
                    }
                    /* Sin cartera la persona quedaría suelta en el organigrama. */
                    const selectCartera = document.getElementById('swal-cel-cat-cartera');
                    const idCartera = Number(selectCartera?.value || 0);
                    if (!idCartera) {
                        marcarErrorSwal('Selecciona la cartera a la que pertenece la persona.');
                        selectCartera?.focus();
                        return false;
                    }
                    /* El rol también se pide: sin él la persona quedaría sin
                       puesto en esa cartera y nadie sabría qué es. */
                    const selectPuesto = document.getElementById('swal-cel-cat-puesto');
                    const idPuesto = Number(selectPuesto?.value || 0);
                    if (!idPuesto) {
                        marcarErrorSwal('Selecciona el rol de la persona en esa cartera.');
                        selectPuesto?.focus();
                        return false;
                    }
                    return { nombre: valor, marca: '', idCartera, idPuesto };
                }
            });

            if (!resultado.isConfirmed) return;
            await guardarRegistroCatalogo(
                clave,
                resultado.value.nombre,
                id,
                resultado.value.marca,
                resultado.value.idCartera ?? null,
                resultado.value.idPuesto ?? null,
                registro.IdUsuarioCartera ?? null
            );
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

    async function guardarRegistroCatalogo(clave, nombre, id, marca = null, idCartera = null, idPuesto = null, idUsuarioCartera = null) {
        const cfg = configCatalogo(clave);
        /* La marca sólo viaja en el catálogo que la maneja (modelos) y cuando
           la columna existe. Al editar sin tocar la marca el backend conserva
           la que ya tenía: aquí se manda el valor elegido en el modal. */
        const cuerpo = { Nombre: nombre };
        if (cfg.conMarca && modelosTraenMarca()) {
            cuerpo.IdMarcaCelular = Number(marca) > 0 ? Number(marca) : null;
        }
        /* Coordinadores y gerentes: el alta es persona + cartera + rol. */
        if (cfg.rol && !id) {
            const cartera = Number(idCartera || 0);
            if (!cartera) {
                await alertaError('Falta la cartera',
                    `Selecciona la cartera a la que pertenece ${cfg.etiqueta.toLowerCase() === 'gerente' ? 'el gerente' : 'el coordinador'}.`);
                return;
            }
            cuerpo.IdCartera = cartera;
        }
        /* Usuarios asignados: la MISMA persona con su cartera y su rol. Al
           editar se mueve la relación existente (IdUsuarioCartera), no se
           crea otra, para no dejar renglones huérfanos ni duplicados. */
        if (cfg.unificado) {
            const cartera = Number(idCartera || 0);
            if (!cartera) {
                await alertaError('Falta la cartera', 'Selecciona la cartera a la que pertenece la persona.');
                return;
            }
            cuerpo.IdCartera = cartera;
            cuerpo.IdPuesto  = Number(idPuesto) > 0 ? Number(idPuesto) : null;
            if (id) {
                cuerpo.IdUsuarioAsignado = Number(id);
                if (Number(idUsuarioCartera) > 0) cuerpo.IdUsuarioCartera = Number(idUsuarioCartera);
            }
        }
        try {
            const res = id
                ? await window.api.celulares.actualizarCatalogo(clave, id, cuerpo)
                : await window.api.celulares.crearCatalogo(clave, cuerpo);

            if (!res || !res.ok) {
                await alertaError(id ? 'No se pudo actualizar' : 'No se pudo agregar',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            await cargarCatalogos();
            if (cfg.rol) {
                /* La relación persona-cartera cambió: se refresca el panel. */
                await cargarResponsablesCarteras({ silencioso: true });
            }
            pintarCatalogos();
            toastExito(res.mensaje || `${cfg.etiqueta} guardada`);
        } catch (err) {
            await alertaError('No se pudo guardar', err.message);
        }
    }

    /* =========================================================
       BITÁCORA DE CARGA (control diario)
       ---------------------------------------------------------
       Un renglón por teléfono y día. La tabla muestra TODOS los teléfonos
       activos: los que ya se registraron hoy salen con su estado y los demás
       como "Sin registrar", para que el pase de turno se vea de un golpe sin
       tener que cruzar dos listas. El estado se cambia desde la propia fila.
       ========================================================= */
    const ESTADOS_DE_CARGA = ['En carga', 'Con carga', 'Sin carga'];
    const TONO_DE_CARGA = { 'En carga': 'cargando', 'Con carga': 'ok', 'Sin carga': 'sin' };

    /* Día que se está viendo. Si el selector viene vacío se usa el del
       equipo (el servidor valida el formato y, si no llega, resuelve "hoy"
       en hora de México). */
    function diaBitacora() {
        return (bitacoraFecha && bitacoraFecha.value) || hoyISO();
    }

    function bitacoraEsDeHoy() {
        return diaBitacora() === hoyISO();
    }

    function marcarRefrescoBitacora() {
        if (!bitacoraDiaRefresco) return;
        const ahora = new Date();
        bitacoraDiaRefresco.textContent =
            `Actualizado ${dosDigitos(ahora.getHours())}:${dosDigitos(ahora.getMinutes())} · se refresca solo`;
    }

    /* Cabecera del día: deja explícito qué día se está capturando, cuánto
       falta por registrar y si lo que se ve ya es histórico. */
    function pintarDiaBitacora() {
        const dia = diaBitacora();
        const esHoy = bitacoraEsDeHoy();
        const capturados = bitacora.filter(f => f.EstadoCarga).length;
        const total = bitacora.length;
        const pendientes = Math.max(0, total - capturados);

        if (bitacoraDiaActivo) {
            bitacoraDiaActivo.textContent =
                `${formatearFecha(dia)}${esHoy ? ' · hoy' : ' · histórico'}`;
        }
        if (bitacoraDiaChip) {
            const tono = !capturados ? 'vacio' : (pendientes ? 'parcial' : 'ok');
            bitacoraDiaChip.className = `cel-bitacora-dia-chip cel-bitacora-dia-chip--${tono}`;
            bitacoraDiaChip.textContent = total
                ? `${capturados} de ${total} capturados`
                : 'Sin equipos activos';
        }
        if (bitacoraDiaAviso) {
            if (esHoy) {
                let aviso = 'Registra <b>sólo los equipos de hoy</b>: al cambiar el día la ' +
                    'lista se limpia automáticamente y el día anterior queda guardado como ' +
                    'histórico (se consulta cambiando la fecha).';
                if (pendientes) aviso += ` Quedan <b>${pendientes}</b> equipos sin registrar.`;
                else if (total) aviso += ' <b>Día completo</b>: todos los equipos ya tienen registro.';
                bitacoraDiaAviso.innerHTML = aviso;
            } else {
                bitacoraDiaAviso.innerHTML =
                    `Estás viendo el <b>histórico</b> de ${escaparHTML(formatearFecha(dia))}. ` +
                    `La captura del turno se hace en <b>hoy</b> ` +
                    `(${escaparHTML(formatearFecha(hoyISO()))}); usa el botón «Hoy».`;
            }
        }
    }

    async function cargarBitacora(opciones = {}) {
        if (!bitacoraBody) return;
        const silencioso = opciones.silencioso === true;
        if (bitacoraFecha && !bitacoraFecha.value) bitacoraFecha.value = hoyISO();

        const turno = ++bitacoraTurno;
        bitacoraCargando = true;
        try {
            /* Sin filtro de estado: las métricas cuentan el día completo y el
               filtro se aplica al pintar (nunca se golpea la base dos veces). */
            const res = await window.api.celulares.bitacoraListar({
                fecha: diaBitacora(),
                busqueda: filtroBusqueda
            });
            if (turno !== bitacoraTurno) return;
            if (!esLista(res)) throw new Error(mensajeDeError(res, 'No se pudo cargar la bitácora.'));
            bitacora = res;
            pintarBitacora();
            marcarRefrescoBitacora();
        } catch (err) {
            if (turno !== bitacoraTurno) return;
            /* En refresco automático no se vacía la tabla ni se abre un modal:
               se conserva lo último leído y se reintenta al siguiente ciclo. */
            if (!silencioso) {
                bitacora = [];
                pintarBitacora();
                await alertaError('No se pudo cargar la bitácora', err.message);
            }
        } finally {
            if (turno === bitacoraTurno) bitacoraCargando = false;
        }
    }

    function pintarBitacora() {
        if (!bitacoraBody) return;

        pintarDiaBitacora();

        /* Métricas del día completo, antes de filtrar por estado. */
        const cuenta = { 'Con carga': 0, 'En carga': 0, 'Sin carga': 0, 'Sin registrar': 0 };
        bitacora.forEach(f => {
            const clave = f.EstadoCarga || 'Sin registrar';
            if (clave in cuenta) cuenta[clave] += 1;
        });
        Object.keys(bitacoraCuentas).forEach(clave => {
            const nodo = bitacoraCuentas[clave];
            if (nodo) nodo.textContent = String(cuenta[clave] || 0);
        });

        const lista = bitacoraEstado
            ? bitacora.filter(f => (f.EstadoCarga || 'Sin registrar') === bitacoraEstado)
            : bitacora;

        bitacoraBody.innerHTML = '';

        if (!lista.length) {
            if (bitacoraVacio) bitacoraVacio.classList.remove('oculto');
            if (bitacoraVacioTxt) {
                bitacoraVacioTxt.textContent = bitacora.length
                    ? 'Ningún teléfono está en ese estado este día.'
                    : 'No hay teléfonos activos con ese criterio.';
            }
            if (cardBitacora) cardBitacora.classList.add('oculto');
            return;
        }

        if (bitacoraVacio) bitacoraVacio.classList.add('oculto');
        if (cardBitacora) cardBitacora.classList.remove('oculto');

        lista.forEach(fila => bitacoraBody.appendChild(filaDeBitacora(fila)));
    }

    function filaDeBitacora(fila) {
        const tr = document.createElement('tr');

        /* Teléfono, número y responsable: datos congelados del equipo.
           El data-label es lo que responsivas.css usa para etiquetar cada
           celda cuando la tabla se apila como tarjetas (pantalla chica). */
        [fila.NombreTelefono, fila.NoTelefono, fila.UsuarioAsignado].forEach((valor, i) => {
            const td = document.createElement('td');
            td.textContent = texto(valor) || '—';
            td.dataset.label = ['Teléfono', 'Número', 'Asignado a'][i];
            if (i === 0) td.classList.add('cel-bitacora-nombre');
            tr.appendChild(td);
        });

        const tdEstado = document.createElement('td');
        tdEstado.dataset.label = 'Estado de carga';
        tdEstado.appendChild(selectorEstadoBitacora(fila));
        tr.appendChild(tdEstado);

        const tdNotas = document.createElement('td');
        tdNotas.className = 'cel-bitacora-notas';
        tdNotas.dataset.label = 'Notas';
        tdNotas.textContent = texto(fila.Notas) || '—';
        tr.appendChild(tdNotas);

        const tdRegistro = document.createElement('td');
        tdRegistro.className = 'cel-bitacora-registro';
        tdRegistro.dataset.label = 'Registrado';
        if (fila.FechaRegistro) {
            tdRegistro.innerHTML =
                `${escaparHTML(fila.Usuario || '—')}<br>` +
                `<span>${escaparHTML(fila.FechaRegistro)}</span>`;
        } else {
            tdRegistro.textContent = 'Sin registrar';
        }
        tr.appendChild(tdRegistro);

        const tdAcciones = document.createElement('td');
        tdAcciones.className = 'acciones-tabla cel-col-acciones cel-bitacora-celda-acciones';
        tdAcciones.dataset.label = 'Acciones';
        tdAcciones.appendChild(crearBotonAccion(iconoEditar(), 'Editar estado y notas', 'editar',
            () => editarBitacora(fila), 'cel:bitacora:editar'));
        if (fila.IdBitacora) {
            tdAcciones.appendChild(crearBotonAccion(iconoPapelera(), 'Quitar el registro del día', 'eliminar',
                () => quitarBitacora(fila), 'cel:bitacora:editar'));
        }
        tr.appendChild(tdAcciones);

        return tr;
    }

    /* Un solo control por renglón: elegir el estado guarda al instante y el
       color sigue al valor (si el guardado falla, la recarga devuelve el
       estado real de la base). "Sin registrar" quita el renglón del día. */
    function selectorEstadoBitacora(fila) {
        const estado = fila.EstadoCarga || '';
        const select = document.createElement('select');
        select.className = `cel-bitacora-select cel-bitacora-select--${TONO_DE_CARGA[estado] || 'falta'}`;
        select.dataset.permiso = 'cel:bitacora:editar';
        select.setAttribute('aria-label',
            `Estado de carga de ${fila.NombreTelefono || 'teléfono'}`);

        [['', 'Sin registrar']].concat(ESTADOS_DE_CARGA.map(e => [e, e])).forEach(([valor, etiqueta]) => {
            const opcion = document.createElement('option');
            opcion.value = valor;
            opcion.textContent = etiqueta;
            select.appendChild(opcion);
        });
        select.value = estado;

        select.addEventListener('change', () => {
            select.className = `cel-bitacora-select cel-bitacora-select--${TONO_DE_CARGA[select.value] || 'falta'}`;
            marcarBitacora(fila, select.value || null);
        });
        return select;
    }

    async function guardarBitacoraFila(fila, cambios) {
        try {
            const res = await window.api.celulares.bitacoraGuardar({
                idCelular: fila.IdCelular,
                idBitacora: fila.IdBitacora || null,
                fecha: diaBitacora(),
                estado: cambios.estado,
                notas: cambios.notas ?? fila.Notas ?? ''
            });
            if (!res || !res.ok) {
                await alertaError('No se pudo guardar la bitácora',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return false;
            }
            await cargarBitacora();
            return true;
        } catch (err) {
            await alertaError('No se pudo guardar la bitácora', err.message);
            return false;
        }
    }

    async function marcarBitacora(fila, estado) {
        /* Volver a "Sin registrar" es quitar el renglón del día. */
        if (!estado) {
            if (!fila.IdBitacora) return;
            return quitarBitacora(fila);
        }
        const guardado = await guardarBitacoraFila(fila, { estado });
        if (guardado) toastExito(`${fila.NombreTelefono || 'Teléfono'}: ${estado}.`);
    }

    async function editarBitacora(fila) {
        const estadoActual = fila.EstadoCarga || 'En carga';
        const resultado = await Swal.fire({
            title: 'Estado y notas de la bitácora',
            html: `
                <div class="cel-stock-form">
                    <p class="cel-bitacora-swal-ficha">
                        ${escaparHTML(fila.NombreTelefono || '')}${fila.NoTelefono
                            ? ' · ' + escaparHTML(fila.NoTelefono) : ''}
                    </p>
                    <label class="swal-cat-label" for="bitacora-swal-estado">Estado de carga</label>
                    <select id="bitacora-swal-estado" class="swal-cat-input">
                        ${ESTADOS_DE_CARGA.map(e =>
                            `<option value="${escaparHTML(e)}"${e === estadoActual ? ' selected' : ''}>${escaparHTML(e)}</option>`
                        ).join('')}
                    </select>
                    <label class="swal-cat-label" for="bitacora-swal-notas">Notas</label>
                    <textarea id="bitacora-swal-notas" class="swal-cat-input" rows="3"
                        maxlength="400">${escaparHTML(fila.Notas || '')}</textarea>
                </div>`,
            showCancelButton: true,
            confirmButtonText: 'Guardar',
            cancelButtonText: 'Cancelar',
            buttonsStyling: false,
            focusCancel: true,
            customClass: {
                popup: 'cl-confirm cel-stock-modal',
                confirmButton: 'swal2-confirm swal2-styled',
                cancelButton: 'swal2-cancel swal2-styled'
            },
            preConfirm: () => {
                const sel = document.getElementById('bitacora-swal-estado');
                const notas = document.getElementById('bitacora-swal-notas');
                return {
                    estado: sel ? sel.value : estadoActual,
                    notas: notas ? notas.value : ''
                };
            }
        });
        if (!resultado.isConfirmed || !resultado.value) return;
        const guardado = await guardarBitacoraFila(fila, resultado.value);
        if (guardado) toastExito('Bitácora actualizada');
    }

    async function quitarBitacora(fila) {
        if (!fila.IdBitacora) return;
        const confirmacion = await Swal.fire({
            icon: 'warning',
            title: '¿Quitar el registro del día?',
            html: `<strong>${escaparHTML(fila.NombreTelefono || '')}</strong> quedará como
                   <strong>Sin registrar</strong> en la bitácora de este día.`,
            showCloseButton: true,
            confirmButtonText: 'Sí, quitar',
            buttonsStyling: false,
            customClass: {
                popup: 'cl-confirm cl-confirm-peligro',
                confirmButton: 'swal2-confirm swal2-styled cl-peligro'
            }
        });
        if (!confirmacion.isConfirmed) return;

        try {
            const res = await window.api.celulares.bitacoraEliminar(fila.IdBitacora);
            if (!res || !res.ok) {
                await alertaError('No se pudo quitar el registro',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            await cargarBitacora();
            toastExito('Registro quitado de la bitácora');
        } catch (err) {
            await alertaError('No se pudo quitar el registro', err.message);
        }
    }

    /* Excel de UN día: es el reporte del cierre de turno. El archivo lo crea
       el proceso principal (ExcelJS + diálogo de guardado). */
    async function exportarBitacora() {
        if (!btnBitacoraExp) return;

        /* Un día sin capturas no genera reporte: el Excel es la evidencia
           de lo que se registró, no la lista de equipos pendientes. */
        const capturados = bitacora.filter(f => f.EstadoCarga).length;
        if (!capturados) {
            await alertaError('No hay nada que exportar',
                `La bitácora de ${formatearFecha(diaBitacora())} todavía no tiene ` +
                'registros de carga. Captura al menos un equipo del día antes de generar el Excel.');
            return;
        }

        const textoOriginal = btnBitacoraExp.innerHTML;
        btnBitacoraExp.disabled = true;
        btnBitacoraExp.innerHTML = '<span>Preparando Excel…</span>';
        try {
            const res = await window.api.celulares.bitacoraExportar({
                fecha: diaBitacora(),
                estado: bitacoraEstado || null,
                busqueda: filtroBusqueda
            });
            if (res && res.cancelado) return;
            if (!res || !res.ok) {
                await alertaError('No se pudo exportar la bitácora',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            toastExito(`Bitácora de ${res.dia} exportada (${res.filas} teléfonos).`);
        } catch (err) {
            await alertaError('No se pudo exportar la bitácora', err.message);
        } finally {
            btnBitacoraExp.disabled = false;
            btnBitacoraExp.innerHTML = textoOriginal;
        }
    }

    /* ---------- refresco recursivo del día ----------
       La bitácora es un control vivo: otras estaciones capturan el mismo
       día. Cada minuto se relee el día visible y, si la app quedó abierta
       pasada la medianoche, la vista salta sola al día nuevo. */
    const REFRESCO_BITACORA_MS = 60000;

    function puedeRefrescarBitacora() {
        if (vistaActual !== 'bitacora' || document.hidden || bitacoraCargando) return false;
        /* No pisar una captura a medias: con el foco dentro de la tabla (o
           un modal abierto) se espera al siguiente ciclo. */
        const foco = document.activeElement;
        if (foco && bitacoraBody && bitacoraBody.contains(foco)) return false;
        if (document.querySelector('.swal2-container')) return false;
        return true;
    }

    async function ticBitacora() {
        if (vistaActual !== 'bitacora' || document.hidden) return;

        const hoy = hoyISO();
        if (bitacoraDiaAuto && diaBitacora() !== hoy) {
            if (bitacoraFecha) bitacoraFecha.value = hoy;
            await cargarBitacora({ silencioso: true });
            toastExito(`Nuevo día: la bitácora de ${formatearFecha(hoy)} empezó en blanco.`);
            return;
        }
        if (!puedeRefrescarBitacora()) return;
        await cargarBitacora({ silencioso: true });
    }

    if (bitacoraFecha) bitacoraFecha.value = bitacoraFecha.value || hoyISO();
    if (bitacoraFecha) bitacoraFecha.addEventListener('change', () => {
        /* Elegir fecha a mano manda; volver a "hoy" reactiva el salto
           automático de día. */
        bitacoraDiaAuto = diaBitacora() === hoyISO();
        cargarBitacora();
    });
    if (btnBitacoraHoy) btnBitacoraHoy.addEventListener('click', () => {
        bitacoraDiaAuto = true;
        if (bitacoraFecha) bitacoraFecha.value = hoyISO();
        cargarBitacora();
    });
    if (bitacoraFiltroSel) bitacoraFiltroSel.addEventListener('change', () => {
        bitacoraEstado = bitacoraFiltroSel.value;
        pintarBitacora();
    });
    if (btnBitacoraExp) btnBitacoraExp.addEventListener('click', exportarBitacora);

    if (!bitacoraTimer) {
        bitacoraTimer = setInterval(ticBitacora, REFRESCO_BITACORA_MS);
        /* Al volver a la ventana se refresca de inmediato (y se corrige el
           día si estuvo cerrada toda la noche). */
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) ticBitacora();
        });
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

        /* El menú de acciones de la fila apunta a una tabla que va a
           desaparecer: se cierra antes de cambiar de vista. */
        cerrarMenuAcciones();


        const meta = VISTAS[vistaActual] || VISTAS.celulares;
        panelTitulo.textContent = meta.titulo;
        panelDescripcion.textContent = meta.descripcion;

        vistaCelulares.classList.toggle('oculto', vistaActual !== 'celulares');
        vistaInventario.classList.toggle('oculto', vistaActual !== 'inventario');
        vistaBitacora?.classList.toggle('oculto', vistaActual !== 'bitacora');
        vistaEliminados.classList.toggle('oculto', vistaActual !== 'eliminados');
        vistaCatalogos.classList.toggle('oculto', vistaActual !== 'catalogos');

        /* La bitácora siempre abre en el día de hoy y sin filtro de estado:
           es el pase de turno, no una consulta histórica. */
        if (vistaActual === 'bitacora') {
            bitacoraEstado = '';
            if (bitacoraFiltroSel) bitacoraFiltroSel.value = '';
            if (bitacoraFecha) bitacoraFecha.value = hoyISO();
            /* Abrir la pestaña es "capturar el día": se reactiva el salto
               automático de fecha. */
            bitacoraDiaAuto = true;
        }

        /* El filtro de cartera se muestra en las dos vistas que traen cartera
           por renglón. No se borra al cambiar de pestaña: el usuario elige
           una cartera y la conserva mientras navega. */
        filtroCarteraWrap.classList.toggle('oculto', !VISTAS_CON_CARTERA.includes(vistaActual));

        /* "Nuevo teléfono" no aplica en Bitácora, Eliminados ni Catálogos. */
        const sinNuevo = vistaActual === 'bitacora'
            || vistaActual === 'eliminados' || vistaActual === 'catalogos';
        btnNuevo.classList.toggle('oculto', sinNuevo);
        btnExportar?.classList.toggle('oculto', vistaActual !== 'celulares');

        sinResultados.classList.add('oculto');
        if (cardTabla) cardTabla.style.display = '';
        if (cardEliminados) cardEliminados.style.display = '';

        inputBusqueda.value = '';
        filtroBusqueda = '';
        btnLimpiarBusq.classList.add('oculto');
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
        paginador.reiniciar();
        /* Inventario de números filtra en la base (su consulta lo acepta);
           el listado principal ya tiene todos los teléfonos en memoria y se
           repinta al instante, igual que la búsqueda por texto. */
        if (vistaActual === 'inventario') return cargarInventario();
        if (vistaActual === 'celulares') {
            /* La tabla y los contadores salen de la misma lista filtrada: se
               repintan juntos para que no queden desfasados. */
            pintarResumen();
            return renderTabla();
        }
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
       LÍNEAS DEL TELÉFONO (varias por equipo)
       ---------------------------------------------------------
       El número principal sigue viviendo en CelularesEquipos.NoTelefono
       porque lo usan el listado, el stock y la responsiva. Aquí se capturan
       las demás líneas y el WhatsApp de cada una; el backend las guarda en
       CelularesEquiposLineas dentro de la misma transacción del alta.
       ========================================================= */
    const TIPOS_WHATSAPP_UI = ['Ninguno', 'WhatsApp', 'WhatsApp Business'];

    const ETIQUETA_WHATSAPP = {
        'Ninguno':           'Sin WhatsApp',
        'WhatsApp':          'WhatsApp',
        'WhatsApp Business': 'WhatsApp Business'
    };

    function soloDigitos(valor) {
        return String(valor ?? '').replace(/\D/g, '').slice(0, 10);
    }

    /* ------------------------------------------------------------------
       Teléfono: en pantalla 55 2324 3231, en la base 5523243231.
       js/telefono-formato.js es el único lugar donde vive esa diferencia;
       estas tres funciones sólo la usan (y degradan a sólo dígitos si el
       módulo no se cargó).
       ------------------------------------------------------------------ */
    const Tel = window.TelefonoFormato || null;

    /** Cadena de 10 dígitos lista para el backend (acepta '55 2324 3231'). */
    function telPlano(valor) {
        return Tel ? Tel.plano(valor) : soloDigitos(valor);
    }

    /** Cómo se muestra un número al usuario: '5523243231' → '55 2324 3231'. */
    function telVisible(valor) {
        return Tel ? Tel.formatear(valor) : soloDigitos(valor);
    }

    /** Deja los inputs formateando el número mientras se escribe. */
    function telEnganchar(...inputs) {
        if (!Tel) return;
        Tel.engancharTodos(inputs.filter(Boolean));
    }

    /* El IMEI son SÓLO dígitos (15, hasta 17 con el sufijo de verificación).
       El maxlength del HTML corta lo que se teclea, pero no lo que se pega:
       aquí se descarta cualquier otra cosa y se respeta el tope del campo,
       así una etiqueta completa pegada por error no llega a la base. */
    function engancharImei(...inputs) {
        for (const input of inputs.filter(Boolean)) {
            if (input.__soloDigitos) continue;
            input.__soloDigitos = true;
            input.addEventListener('input', () => {
                const tope = Number(input.getAttribute('maxlength')) || 0;
                const limpio = input.value.replace(/\D/g, '').slice(0, tope || input.value.length);
                if (limpio !== input.value) input.value = limpio;
            });
            input.addEventListener('blur', () => {
                input.value = input.value.replace(/\D/g, '');
            });
        }
    }

    function tipoWhatsapp(valor) {
        return TIPOS_WHATSAPP_UI.includes(valor) ? valor : 'Ninguno';
    }

    function opcionesCompaniaLineaHTML(valor) {
        const actual = String(valor ?? '');
        return '<option value="">— Sin compañía —</option>' +
            (catalogos.companias || []).map(c =>
                `<option value="${escaparHTML(c.Id)}"${String(c.Id) === actual ? ' selected' : ''}>${escaparHTML(c.Nombre)}</option>`
            ).join('');
    }

    function opcionesWhatsappHTML(valor) {
        const actual = tipoWhatsapp(valor);
        return TIPOS_WHATSAPP_UI.map(t =>
            `<option value="${escaparHTML(t)}"${t === actual ? ' selected' : ''}>${escaparHTML(ETIQUETA_WHATSAPP[t])}</option>`
        ).join('');
    }

    /* La línea principal es la del campo "No. Teléfono"; el radio sólo deja
       marcada esa misma fila. Cuando se capturan líneas sin número principal
       el radio sí elige cuál se queda como principal. */
    function sincronizarPrincipal() {
        if (!lineasLista) return;
        const principal = soloDigitos(inpTelefono?.value);
        if (!principal) return;
        [...lineasLista.querySelectorAll('.cel-linea-fila')].forEach(fila => {
            const radio = fila.querySelector('input[type="radio"]');
            if (!radio) return;
            const numero = soloDigitos(fila.querySelector('.cel-linea-numero')?.value);
            radio.checked = numero === principal;
        });
    }

    function renderLineasFormulario() {
        if (!lineasLista) return;
        lineasLista.innerHTML = lineasFormulario.map((linea, i) => `
            <div class="cel-linea-fila" data-indice="${i}">
                <input type="tel" class="cel-linea-numero" inputmode="numeric" maxlength="12"
                       value="${escaparHTML(telVisible(linea.NoTelefono))}" placeholder="55 2324 3231"
                       aria-label="Número de la línea ${i + 1}">
                <select class="cel-linea-compania" aria-label="Compañía de la línea ${i + 1}">
                    ${opcionesCompaniaLineaHTML(linea.IdCompaniaCelular)}
                </select>
                <select class="cel-linea-whatsapp" aria-label="WhatsApp de la línea ${i + 1}">
                    ${opcionesWhatsappHTML(linea.TipoWhatsapp)}
                </select>
                <label class="cel-linea-principal" title="Línea principal del teléfono">
                    <input type="radio" name="cel-linea-principal" value="${i}"
                           aria-label="Marcar como principal"${linea.EsPrincipal ? ' checked' : ''}>
                </label>
                <button type="button" class="btn-icon cel-linea-quitar" data-linea-quitar="${i}"
                        title="Quitar esta línea" aria-label="Quitar la línea ${i + 1}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                         stroke-linecap="round" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            </div>`).join('');

        lineasVacio?.classList.toggle('oculto', lineasFormulario.length > 0);
        /* Los inputs se repintan en cada cambio: se vuelven a enganchar. */
        telEnganchar(...lineasLista.querySelectorAll('.cel-linea-numero'));
        sincronizarPrincipal();
    }

    /* Líneas del teléfono abierto. Si la migración no está aplicada, el
       backend devuelve `Lineas` vacío y se usa el número del equipo para que
       la tabla nunca aparezca en blanco. */
    function lineasDeEquipo(equipo) {
        const guardadas = Array.isArray(equipo?.Lineas) ? equipo.Lineas : [];
        if (guardadas.length) {
            return guardadas.map(linea => ({
                NoTelefono:        soloDigitos(linea.NoTelefono),
                IdCompaniaCelular: linea.IdCompaniaCelular ?? null,
                TipoWhatsapp:      tipoWhatsapp(linea.TipoWhatsapp),
                EsPrincipal:       Boolean(linea.EsPrincipal)
            }));
        }
        const principal = soloDigitos(equipo?.NoTelefono);
        return principal
            ? [{
                NoTelefono:        principal,
                IdCompaniaCelular: equipo?.IdCompaniaCelular ?? null,
                TipoWhatsapp:      'Ninguno',
                EsPrincipal:       true
            }]
            : [];
    }

    /* Lee lo que hay pintado en la tabla. Los renglones vacíos se ignoran
       (se pudo agregar uno y dejarlo en blanco) y el No. Teléfono se agrega
       como línea para no perderlo si la tabla se llenó por otro lado. */
    function leerLineasFormulario() {
        const filas = lineasLista ? [...lineasLista.querySelectorAll('.cel-linea-fila')] : [];
        const principal = soloDigitos(inpTelefono?.value);
        const lineas = [];

        for (const fila of filas) {
            const numero = soloDigitos(fila.querySelector('.cel-linea-numero')?.value);
            if (!numero) continue;
            lineas.push({
                NoTelefono:        numero,
                IdCompaniaCelular: Number(fila.querySelector('.cel-linea-compania')?.value) || null,
                TipoWhatsapp:      tipoWhatsapp(fila.querySelector('.cel-linea-whatsapp')?.value),
                EsPrincipal:       principal
                    ? numero === principal
                    : Boolean(fila.querySelector('input[type="radio"]')?.checked)
            });
        }

        if (principal && !lineas.some(linea => linea.NoTelefono === principal)) {
            lineas.unshift({
                NoTelefono:        principal,
                IdCompaniaCelular: selCompania?.value ? Number(selCompania.value) : null,
                TipoWhatsapp:      'Ninguno',
                EsPrincipal:       true
            });
        }

        /* Una sola principal: la primera marcada. El backend vuelve a
           decidirla con el número del equipo. */
        let marcada = false;
        for (const linea of lineas) {
            if (!linea.EsPrincipal || marcada) linea.EsPrincipal = false;
            else marcada = true;
        }
        return lineas;
    }

    function agregarLinea(valores = {}) {
        /* Se rescata lo ya escrito antes de repintar. */
        lineasFormulario = leerLineasFormulario();
        lineasFormulario.push({
            NoTelefono:        soloDigitos(valores.NoTelefono),
            IdCompaniaCelular: valores.IdCompaniaCelular ?? (selCompania?.value ? Number(selCompania.value) : null),
            TipoWhatsapp:      tipoWhatsapp(valores.TipoWhatsapp),
            EsPrincipal:       Boolean(valores.EsPrincipal)
        });
        renderLineasFormulario();
        lineasLista?.querySelector('.cel-linea-fila:last-child .cel-linea-numero')?.focus();
    }

    function quitarLinea(indice) {
        lineasFormulario = leerLineasFormulario();
        if (indice < 0 || indice >= lineasFormulario.length) return;
        lineasFormulario.splice(indice, 1);
        renderLineasFormulario();
    }

    btnAgregarLinea?.addEventListener('click', evento => {
        evento.preventDefault();
        agregarLinea();
    });

    lineasLista?.addEventListener('click', evento => {
        const boton = evento.target.closest('[data-linea-quitar]');
        if (!boton) return;
        evento.preventDefault();
        quitarLinea(Number(boton.dataset.lineaQuitar));
    });

    /* El input lo formatea telefono-formato.js (con los guiones); aquí sólo se
       re-sincroniza cuál es la línea principal. */
    lineasLista?.addEventListener('input', evento => {
        const input = evento.target.closest('.cel-linea-numero');
        if (!input) return;
        sincronizarPrincipal();
    });

    inpTelefono?.addEventListener('input', sincronizarPrincipal);

    /* "Del stock" del No. Teléfono: llena el campo con un número disponible.
       La compañía se toma del renglón del stock si aún no se había elegido. */
    btnTelefonoStock?.addEventListener('click', async evento => {
        evento.preventDefault();

        const anterior = soloDigitos(inpTelefono?.value);
        const elegido = await elegirNumeroDelStock({
            titulo: 'No. Teléfono desde el stock',
            nota: 'El número elegido queda asignado a este teléfono al guardar; no hace falta teclearlo.',
            excluir: leerLineasFormulario().map(linea => linea.NoTelefono),
            companiaPreferida: selCompania?.value ? texto(selCompania.selectedOptions?.[0]?.textContent) : ''
        });
        if (!elegido) return;

        const nuevo = soloDigitos(elegido.NoTelefono);

        /* La tabla de líneas se lee ANTES de mover el campo: la fila que
           representaba el número anterior se renombra, para no dejar dos
           números distintos en el mismo formulario. */
        if (anterior) {
            lineasFormulario = leerLineasFormulario().map(linea =>
                linea.NoTelefono === anterior ? { ...linea, NoTelefono: nuevo } : linea
            );
            renderLineasFormulario();
        }

        if (inpTelefono) inpTelefono.value = telVisible(nuevo);
        if (selCompania && !selCompania.value && elegido.IdCompaniaCelular) {
            selCompania.value = String(elegido.IdCompaniaCelular);
        }
        sincronizarPrincipal();
        toastExito(`Número ${telVisible(nuevo)} tomado del stock`);
    });

    /* "Del stock" de las líneas: agrega una fila ya llena con el número
       elegido del inventario (antes se tecleaba y podía repetirse). */
    btnLineaStock?.addEventListener('click', async evento => {
        evento.preventDefault();

        const elegido = await elegirNumeroDelStock({
            titulo: 'Línea desde el stock',
            nota: 'La línea elegida se agrega al teléfono y queda asignada al guardar.',
            excluir: leerLineasFormulario().map(linea => linea.NoTelefono),
            companiaPreferida: selCompania?.value ? texto(selCompania.selectedOptions?.[0]?.textContent) : ''
        });
        if (!elegido) return;

        agregarLinea({
            NoTelefono: soloDigitos(elegido.NoTelefono),
            IdCompaniaCelular: elegido.IdCompaniaCelular ?? null
        });
        toastExito(`Línea ${telVisible(elegido.NoTelefono)} agregada desde el stock`);
    });

    /* =========================================================
       CARTERA → GERENTE Y COORDINADOR
       ---------------------------------------------------------
       Cada cartera tiene su gerente y su coordinador
       (CelularesCarteraResponsables). Al elegir la cartera se ofrecen sólo
       esos, para no capturar combinaciones que no existen en la operación.
       ========================================================= */
    function responsablesDeLaCartera(idCartera) {
        if (!idCartera) return null;
        const fila = (responsablesCarteras || [])
            .find(f => String(f.IdCartera) === String(idCartera));
        if (!fila || fila.Instalado === false) return null;
        const gerente     = fila.IdGerenteCelular ? Number(fila.IdGerenteCelular) : null;
        const coordinador = fila.IdCoordinadorCelular ? Number(fila.IdCoordinadorCelular) : null;
        if (!gerente && !coordinador) return null;
        return { gerente, coordinador };
    }

    /* Recorta el catálogo al responsable de la cartera. Si el teléfono ya
       tenía otro asignado se conserva junto al nuevo para no perder el dato. */
    function recortarPorResponsable(lista, idResponsable, idActual) {
        if (!idResponsable) return lista;
        const elegido = lista.find(x => Number(x.Id) === Number(idResponsable));
        if (!elegido) return lista;
        const actual = idActual && Number(idActual) !== Number(idResponsable)
            ? lista.find(x => Number(x.Id) === Number(idActual))
            : null;
        return actual ? [elegido, actual] : [elegido];
    }

    /* asignar = true cuando el usuario acaba de cambiar la cartera: ahí sí se
       propone al responsable de esa cartera. Al repintar (false) se respeta
       lo que ya estaba seleccionado. */
    function aplicarResponsablesCartera(asignar = false) {
        if (!selGerente || !selCoordinador) return;
        const resp = responsablesDeLaCartera(selCartera?.value);

        const gerenteActual     = asignar && resp?.gerente     ? String(resp.gerente)     : selGerente.value;
        const coordinadorActual = asignar && resp?.coordinador ? String(resp.coordinador) : selCoordinador.value;

        llenarSelect(selGerente,
            recortarPorResponsable(opcionesDeCatalogo('gerentes'), resp?.gerente, gerenteActual),
            '— Seleccionar gerente —', gerenteActual);
        llenarSelect(selCoordinador,
            recortarPorResponsable(opcionesDeCatalogo('coordinadores'), resp?.coordinador, coordinadorActual),
            '— Seleccionar coordinador —', coordinadorActual);
    }

    selCartera?.addEventListener('change', () => aplicarResponsablesCartera(true));

    /* =========================================================
       FIRMA DIGITAL DE LA RESPONSIVA
       ---------------------------------------------------------
       La firma se captura en la página del cliente
       (https://copervaservicios.bsite.net/FirmaCelular.html?token=…)
       contra esta misma base. Aquí sólo se solicita, se comparte la liga y
       se consulta el estado; el renderer nunca abre una URL que no venga del
       backend (main.js valida el esquema). Todo se dispara desde las acciones
       de la fila: el modal de edición ya no muestra el historial.
       ========================================================= */


    async function abrirLigaFirma(url) {
        const liga = String(url || '').trim();
        if (!liga) {
            await alertaError('Sin liga de firma',
                'La solicitud no tiene una liga guardada. Vuelve a solicitarla.');
            return;
        }
        try {
            const res = await window.api.celulares.abrirFirma(liga);
            if (res && res.ok === false) {
                await alertaError('No se pudo abrir la liga', mensajeDeError(res, 'Inténtalo de nuevo.'));
            }
        } catch (err) {
            await alertaError('No se pudo abrir la liga', err.message);
        }
    }

    async function mostrarLigaFirma(url, mensaje, idFirma) {
        const liga = String(url || '');
        if (!liga) {
            toastExito(mensaje || 'Solicitud de firma creada.');
            return;
        }
        const id = Number(idFirma);
        const puedeCorreo = Number.isInteger(id) && id > 0;

        const nota = String(mensaje || '').trim();
        const resultado = await Swal.fire({
            title: 'Liga de firma',
            html: `<div class="swal-cat-form">
                ${nota ? `<p class="cel-swal-nota">${escaparHTML(nota)}</p>` : ''}
                <p>Comparte esta liga con el responsable del teléfono.</p>
                <input id="swal-liga-firma" class="swal-cat-input" readonly
                       value="${escaparHTML(liga)}">
            </div>`,
            showCancelButton: true,
            showDenyButton: puedeCorreo,
            confirmButtonText: 'Abrir en el navegador',
            denyButtonText: 'Enviar por correo',
            cancelButtonText: 'Copiar liga',
            customClass: { popup: 'cl-alert cl-alta-catalogo' },
            didOpen: () => document.getElementById('swal-liga-firma')?.select()
        });

        if (resultado.isConfirmed) {
            await abrirLigaFirma(liga);
            return;
        }
        if (resultado.isDenied && puedeCorreo) {
            await flujoEnviarLigaCorreo(id);
            return;
        }
        if (resultado.dismiss === Swal.DismissReason.cancel) {
            try {
                await navigator.clipboard.writeText(liga);
                toastExito('Liga copiada al portapapeles.');
            } catch (_) {
                await alertaError('No se pudo copiar',
                    'Selecciona la liga en el cuadro de texto y cópiala a mano.');
            }
        }
    }

    /* =========================================================
       CORREO DE LA LIGA DE FIRMA
       ---------------------------------------------------------
       El destinatario SIEMPRE lo escribe una persona: no se deduce del
       catálogo ni del correo del responsable (se puede mandar a cualquier
       correo). La cuenta SALIENTE es fija y vive en el código: ver
       CUENTA_FIJA en src/js/correo/credenciales-smtp.js (soporte7@coperva.com,
       remitente «TI CELULARES»). Por eso esta pantalla ya no tiene formulario
       de correo: si la contraseña de aplicación caduca o cambia la cuenta
       maestra, se corrige en ese archivo.
       ========================================================= */
    const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    /* Correos escritos en un solo campo: separa por coma, punto y coma o
       salto de línea (el backend acepta exactamente lo mismo). */
    function correosDe(valor) {
        return String(valor || '').split(/[,;\n]+/).map(c => c.trim()).filter(Boolean);
    }

    /* Pregunta a quién se le manda la liga. Devuelve la lista lista para
       enviar (separada por comas) o cadena vacía si se cancela. */
    async function pedirCorreoDestino(sugerencia = '') {
        const resultado = await Swal.fire({
            title: 'Enviar la liga por correo',
            html: `
                <div class="cel-stock-form">
                    <div class="cel-swal-nota">
                        Escribe el correo de quien va a firmar. Puedes poner hasta
                        5 direcciones separadas por coma.
                    </div>
                    <label class="swal-cat-label" for="swal-firma-correo">Correo de destino <span class="req">*</span></label>
                    <input id="swal-firma-correo" type="text" class="swal-cat-input" maxlength="400"
                        autocomplete="off" placeholder="persona@coperva.com"
                        value="${escaparHTML(sugerencia)}">
                    <div class="swal-cat-error" role="alert" hidden></div>
                </div>`,
            showCloseButton: true,
            showCancelButton: true,
            confirmButtonText: 'Enviar',
            cancelButtonText: 'Cancelar',
            focusConfirm: false,
            customClass: { popup: 'cl-confirm cel-stock-modal' },
            didOpen: () => {
                const input = document.getElementById('swal-firma-correo');
                if (!input) return;
                input.focus();
                input.select();
                input.addEventListener('keydown', evento => {
                    if (evento.key !== 'Enter') return;
                    evento.preventDefault();
                    Swal.clickConfirm();
                });
            },
            preConfirm: () => {
                const input = document.getElementById('swal-firma-correo');
                const lista = correosDe(input?.value);
                if (!lista.length) {
                    marcarErrorSwal('Escribe el correo de quien va a recibir la liga.');
                    input?.focus();
                    return false;
                }
                if (lista.length > 5) {
                    marcarErrorSwal('Máximo 5 destinatarios por envío.');
                    return false;
                }
                const invalidos = lista.filter(c => !RE_CORREO.test(c));
                if (invalidos.length) {
                    marcarErrorSwal(`Estas direcciones no son válidas: ${invalidos.join(', ')}.`);
                    input?.focus();
                    return false;
                }
                return lista.join(', ');
            }
        });
        return resultado.isConfirmed ? String(resultado.value || '') : '';
    }

    /* ---------------------------------------------------------
       RUTA DE LA PÁGINA PÚBLICA DE FIRMA
       ---------------------------------------------------------
       Todo se publica en LA RAÍZ del sitio: el .zip se descomprime ahí y
       quedan estas cuatro rutas absolutas:

          /FirmaCelular.html · /css/firma-celular.css · /js/firma-celular.js
          · /firma.aspx

       Aquí sólo se indica dónde quedó la PÁGINA por si algún día hay que
       moverla; el CSS, el JavaScript y la API ya no dependen de eso.
       «Probar ruta» pide la página y la API con un token que no existe,
       así que distingue «falta subir el archivo» (404) de «el hosting no lo
       ejecuta» (500). Guardar no exige reiniciar la app: la ruta se lee en
       cada llamada. */
    async function configurarPaginaFirmaDialogo() {
        let estado = null;
        try {
            const res = await window.api.celulares.estadoPaginaFirma();
            if (res && res.ok !== false) estado = res.estado || null;
        } catch (_) { /* sin IPC se muestran los valores de siempre */ }

        /* Ruta de la API relativa a la raíz del sitio (la manda el backend
           desde celulares-firma-pagina.js). */
        const archivoHandler = estado?.handler || 'firma.aspx';
        const baseInicial    = estado?.base || 'https://copervaservicios.bsite.net/';
        const rutaInicial    = estado?.pagina || 'FirmaCelular.html';

        /* Misma regla que el backend: la base puede ser sólo el dominio o ya
           la página completa (.html); la ruta no puede llevar "?" ni "#". */
        const sinDiagonal = valor => String(valor || '').trim().replace(/\/+$/, '');
        const urlDePagina = (base, ruta) => {
            const b = sinDiagonal(base);
            const r = String(ruta || '').trim().replace(/^\/+/, '');
            if (!r || /\.html?$/i.test(b)) return b;
            return `${b}/${r}`;
        };
        /* El handler NO va junto a la página: su ruta es absoluta desde la raíz
           del sitio. Si la base ya trae el archivo .html se le quita para
           quedarse con la raíz. */
        const urlDeHandler = base => {
            let raiz = sinDiagonal(base);
            if (/\.html?$/i.test(raiz)) {
                const corte = raiz.lastIndexOf('/');
                if (corte > 0) raiz = raiz.slice(0, corte);
            }
            return `${raiz}/${archivoHandler}`;
        };

        /* Lee y valida los dos campos. Con `silencioso` (botón «Probar») el
           aviso se pinta en el recuadro del resultado en vez de bloquear:
           se puede corregir y volver a probar sin guardar nada. */
        const leerCampos = silencioso => {
            const base   = String(document.getElementById('swal-firma-pagina-base')?.value || '').trim();
            const pagina = String(document.getElementById('swal-firma-pagina-ruta')?.value || '').trim();

            let error = '';
            if (!/^https?:\/\/[^\s/?#]+/i.test(base)) {
                error = 'El sitio debe empezar con http:// o https:// y llevar un dominio.';
            } else if (/[?#]/.test(base)) {
                error = 'El sitio no debe llevar "?" ni "#": eso lo arma la aplicación.';
            } else if (!/\.html?$/i.test(base) && !/\.html?$/i.test(pagina)) {
                error = 'Escribe el archivo de la página, por ejemplo FirmaCelular.html.';
            } else if (pagina.includes('..') || /[?#]/.test(pagina)) {
                error = 'La ruta de la página no puede llevar "?" , "#" ni "..".';
            }

            if (!error) return { base, pagina };
            if (!silencioso) {
                marcarErrorSwal(error);
                return false;
            }
            const caja = document.getElementById('swal-firma-pagina-resultado');
            if (caja) {
                caja.hidden = false;
                caja.className = 'cel-firma-prueba-resultado falla';
                caja.textContent = error;
            }
            return null;
        };

        const resultado = await Swal.fire({
            title: 'Página de firma',
            html: `
                <div class="cel-stock-form">
                    <div class="cel-swal-nota">
                        Lo normal es dejar todo en la raíz del sitio: el .zip se descomprime
                        ahí y quedan <strong>FirmaCelular.html</strong>, <strong>/css/</strong>,
                        <strong>/js/</strong> y <strong>/${escaparHTML(archivoHandler)}</strong>.
                        El CSS, el JavaScript y el handler se buscan con ruta absoluta desde la
                        raíz, así que no hay que duplicar archivos.
                    </div>
                    <label class="swal-cat-label" for="swal-firma-pagina-base">Sitio (dominio) <span class="req">*</span></label>
                    <input id="swal-firma-pagina-base" type="text" class="swal-cat-input" maxlength="500"
                        autocomplete="off" spellcheck="false"
                        placeholder="https://copervaservicios.bsite.net/"
                        value="${escaparHTML(baseInicial)}">
                    <label class="swal-cat-label" for="swal-firma-pagina-ruta">Carpeta y archivo de la página <span class="req">*</span></label>
                    <input id="swal-firma-pagina-ruta" type="text" class="swal-cat-input" maxlength="300"
                        autocomplete="off" spellcheck="false"
                        placeholder="FirmaCelular.html" value="${escaparHTML(rutaInicial)}">
                    <p id="swal-firma-pagina-liga" class="cel-correo-ayuda"></p>
                    <button type="button" id="swal-firma-pagina-probar" class="cel-firma-prueba">Probar ruta</button>
                    <div id="swal-firma-pagina-resultado" class="cel-firma-prueba-resultado" hidden></div>
                    <div class="swal-cat-error" role="alert" hidden></div>
                </div>`,
            showCloseButton: true,
            showCancelButton: true,
            confirmButtonText: 'Guardar',
            cancelButtonText: 'Cancelar',
            focusConfirm: false,
            customClass: { popup: 'cl-confirm cel-stock-modal' },
            didOpen: () => {
                const inpBase = document.getElementById('swal-firma-pagina-base');
                const inpRuta = document.getElementById('swal-firma-pagina-ruta');
                const previa  = document.getElementById('swal-firma-pagina-liga');
                const caja    = document.getElementById('swal-firma-pagina-resultado');
                const btn     = document.getElementById('swal-firma-pagina-probar');

                const pintarPrevia = () => {
                    if (!previa) return;
                    const urlPagina = urlDePagina(inpBase?.value, inpRuta?.value);
                    if (!/^https?:\/\//i.test(urlPagina)) {
                        previa.textContent = 'Escribe el sitio con http:// o https:// para ver la liga.';
                        return;
                    }
                    /* Así queda la liga real (el token va al final) y dónde
                       tiene que estar el handler. */
                    previa.textContent = `Liga: ${urlPagina}?token=…\n`
                        + `Handler: ${urlDeHandler(inpBase?.value)}`;
                };
                pintarPrevia();
                inpBase?.addEventListener('input', pintarPrevia);
                inpRuta?.addEventListener('input', pintarPrevia);

                btn?.addEventListener('click', async () => {
                    const datos = leerCampos(true);
                    if (!datos) return;

                    btn.disabled = true;
                    btn.textContent = 'Probando…';
                    if (caja) {
                        caja.hidden = false;
                        caja.className = 'cel-firma-prueba-resultado';
                        caja.textContent = 'Pidiendo la página y el handler…';
                    }

                    let prueba = null;
                    try {
                        prueba = await window.api.celulares.probarPaginaFirma(datos);
                    } catch (err) {
                        prueba = { ok: false, mensaje: err.message };
                    }

                    btn.disabled = false;
                    btn.textContent = 'Probar ruta';
                    if (!caja) return;

                    const lineas = [];
                    if (prueba && prueba.pagina) lineas.push(`Página: ${prueba.pagina.mensaje}`);
                    if (prueba && prueba.handler) lineas.push(`${archivoHandler}: ${prueba.handler.mensaje}`);
                    if (!lineas.length) {
                        lineas.push(mensajeDeError(prueba, 'No se pudo probar la ruta.'));
                    }
                    caja.textContent = lineas.join('\n');
                    caja.className = 'cel-firma-prueba-resultado ' + (prueba && prueba.ok ? 'ok' : 'falla');
                });

                inpBase?.focus();
                inpBase?.select();
            },
            preConfirm: () => leerCampos(false)
        });

        if (!resultado.isConfirmed) return false;

        let respuesta = null;
        try {
            respuesta = await window.api.celulares.guardarPaginaFirma(resultado.value);
        } catch (err) {
            respuesta = { ok: false, mensaje: err.message };
        }
        if (!respuesta || respuesta.ok === false) {
            await alertaError('No se guardó la ruta',
                mensajeDeError(respuesta, 'Revisa el sitio y el nombre del archivo.'));
            return false;
        }
        toastExito(respuesta.mensaje || 'Ruta de la página de firma guardada.');
        return true;
    }

    /* Envía la liga ya con el destinatario elegido. La cuenta saliente está
       fija en el código (ver CUENTA_FIJA en src/js/correo/credenciales-smtp.js):
       si el servidor rechaza la contraseña, se avisa y se corrige ahí, no en
       un formulario de esta pantalla. */
    async function enviarLigaCorreo(idFirma, destino) {
        let respuesta = null;
        try {
            respuesta = await window.api.celulares.enviarFirmaCorreo(idFirma, destino);
        } catch (err) {
            respuesta = { ok: false, mensaje: err.message };
        }

        if (respuesta && respuesta.ok) {
            toastExito(respuesta.mensaje || 'Liga enviada.');
            return true;
        }
        if (respuesta && respuesta.faltaConfigurar) {
            await alertaError('No se pudo enviar el correo',
                (respuesta.mensaje || 'La cuenta saliente no está configurada.')
                + ' La cuenta de envío está fija en el código: revisa CUENTA_FIJA en '
                + 'src/js/correo/credenciales-smtp.js.');
            return false;
        }
        await alertaError('No se pudo enviar el correo',
            mensajeDeError(respuesta, 'Inténtalo de nuevo.'));
        return false;
    }

    /* Flujo completo: comprobar configuración → preguntar destino → enviar. */
    async function flujoEnviarLigaCorreo(idFirma, sugerencia = '') {
        const id = Number(idFirma);
        if (!Number.isInteger(id) || id <= 0) {
            await alertaError('Sin solicitud', 'La solicitud de firma no es válida.');
            return;
        }
        const destino = await pedirCorreoDestino(sugerencia);
        if (!destino) return;

        await enviarLigaCorreo(id, destino);
    }

    /* Si la responsiva YA estaba firmada, el backend contesta
       { requiereMotivo: true } con el folio, la fecha, quién firmó y los
       cambios detectados. Aquí se pide el motivo y se reintenta: sin motivo no
       se vuelve a firmar, y lo que se escriba queda en el historial (auditoría). */
    async function pedirMotivoRefirma(res) {
        const cambios = Array.isArray(res?.cambios) ? res.cambios : [];
        const lista = cambios.length
            ? '<ul class="cel-refirma-cambios">'
                + cambios.map(c => {
                    /* El backend puede mandar el nombre del campo tal cual o el
                       renglón del historial (Campo/ValorAntes/ValorDespues). */
                    if (typeof c === 'string') return `<li><strong>${escaparHTML(c)}</strong></li>`;
                    return `<li><strong>${escaparHTML(c.Campo || 'Cambio')}</strong>: `
                        + `${escaparHTML(c.ValorAntes || '—')} → ${escaparHTML(c.ValorDespues || '—')}</li>`;
                }).join('')
                + '</ul>'
            : '';
        const ficha = [
            res?.folio ? `Folio ${escaparHTML(res.folio)}` : null,
            res?.fechaFirma ? `firmada el ${escaparHTML(res.fechaFirma)}` : null,
            res?.firmante ? `por ${escaparHTML(res.firmante)}` : null
        ].filter(Boolean).join(' · ');

        const resultado = await Swal.fire({
            title: 'Volver a firmar la responsiva',
            html: `
                <div class="cel-stock-form">
                    <div class="cel-swal-nota">
                        Esta responsiva ya está firmada${ficha ? ` (${ficha})` : ''} y el teléfono
                        no ha cambiado desde entonces. Para firmarla otra vez hay que dejar
                        escrito por qué: el motivo queda en el historial del teléfono.
                    </div>
                    ${lista}
                    <label class="swal-cat-label" for="swal-refirma-motivo">Motivo de la nueva firma <span class="req">*</span></label>
                    <textarea id="swal-refirma-motivo" class="swal-cat-input" rows="3" maxlength="400"
                        placeholder="Ej. firmó quien no era; se capturó mal el puesto del responsable"></textarea>
                    <div class="swal-cat-error" role="alert" hidden></div>
                </div>`,
            showCancelButton: true,
            confirmButtonText: 'Volver a solicitar',
            cancelButtonText: 'Cancelar',
            focusConfirm: false,
            customClass: { popup: 'cl-confirm cel-stock-modal' },
            didOpen: () => document.getElementById('swal-refirma-motivo')?.focus(),
            preConfirm: () => {
                const motivo = String(document.getElementById('swal-refirma-motivo')?.value || '').trim();
                if (!motivo) {
                    marcarErrorSwal('Escribe el motivo por el que se vuelve a firmar.');
                    document.getElementById('swal-refirma-motivo')?.focus();
                    return false;
                }
                return motivo;
            }
        });
        return resultado.isConfirmed ? String(resultado.value || '') : '';
    }

    /* La firma se pide SIEMPRE desde la fila del listado (recibe el Id): el
       modal de edición ya no la ofrece. El backend genera la responsiva si
       todavía no existe, así que no hay que subir ningún PDF antes. */
    async function solicitarFirmaEquipo(idCelular) {
        const id = Number(idCelular ?? idEditando);
        if (!Number.isInteger(id) || id <= 0) {
            await alertaError('Guarda primero el teléfono',
                'La firma necesita el teléfono ya registrado, con responsable y gestor de responsiva.');
            return;
        }
        const confirmacion = await Swal.fire({
            title: 'Solicitar firma de la responsiva',
            text: 'Se genera la responsiva con los datos actuales del teléfono y una liga para que el responsable firme desde su teléfono.',
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Generar liga',
            cancelButtonText: 'Cancelar',
            customClass: { popup: 'cl-alert' }
        });
        if (!confirmacion.isConfirmed) return;

        try {
            let res = await window.api.celulares.solicitarFirma(id, {});
            /* Ya estaba firmada: se pide el motivo y se reintenta con él. */
            if (res && res.ok === false && res.requiereMotivo) {
                const motivo = await pedirMotivoRefirma(res);
                if (!motivo) return;
                res = await window.api.celulares.solicitarFirma(id, { MotivoRefirma: motivo });
            }
            if (!res || res.ok === false) {
                await alertaError('No se pudo solicitar la firma',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            /* Se repinta el listado para que el estado de la responsiva
               cambie a la vista. */
            await cargarListado();
            await cargarFirmasPendientes();
            await mostrarLigaFirma(res.firma?.UrlFirma, res.mensaje, res.firma?.IdFirmaCelular);
        } catch (err) {
            await alertaError('No se pudo solicitar la firma', err.message);
        }
    }

    async function cancelarSolicitudFirma(idFirma) {
        const resultado = await Swal.fire({
            title: 'Cancelar la solicitud',
            input: 'textarea',
            inputLabel: 'Motivo (opcional)',
            inputPlaceholder: 'Ej. se capturó mal el responsable',
            showCancelButton: true,
            confirmButtonText: 'Cancelar la solicitud',
            cancelButtonText: 'Volver',
            customClass: { popup: 'cl-alert' }
        });
        if (!resultado.isConfirmed) return;

        try {
            const res = await window.api.celulares.cancelarFirma(idFirma, resultado.value || null);
            if (!res || res.ok === false) {
                await alertaError('No se pudo cancelar',
                    mensajeDeError(res, 'Inténtalo de nuevo.'));
                return;
            }
            toastExito(res.mensaje || 'Solicitud cancelada.');
            await cargarListado();
            await cargarFirmasPendientes();
        } catch (err) {
            await alertaError('No se pudo cancelar', err.message);
        }
    }

    /* Botón "Página de firma": en qué carpeta del hosting quedaron
       FirmaCelular.html y firma.aspx. Se puede probar antes de guardar. */
    btnConfigFirmaPagina?.addEventListener('click', evento => {
        evento.preventDefault();
        configurarPaginaFirmaDialogo();
    });

    /* =========================================================
       CAMPANITA DE PENDIENTES DE FIRMA
       ========================================================= */
    async function cargarFirmasPendientes(silencioso = true) {
        if (!btnFirmasPend || cargandoPendientes) return;
        /* Sin permiso de listado el botón lo oculta permisos-ui: no se pide
           nada al servidor para no llenar la consola de rechazos. */
        if (btnFirmasPend.classList.contains('permiso-ui-oculto')) {
            pendientesFirma = [];
            pintarCampanita();
            return;
        }
        cargandoPendientes = true;
        try {
            const res = await window.api.celulares.firmasPendientes({ limite: 50 });
            if (!res || res.ok === false) {
                pendientesFirma = [];
                if (!silencioso) {
                    await alertaError('No se pudieron leer las firmas pendientes',
                        mensajeDeError(res, 'Inténtalo de nuevo.'));
                }
            } else {
                pendientesFirma = res.instalado === false ? [] : (res.filas || []);
            }
        } catch (err) {
            pendientesFirma = [];
            if (!silencioso) await alertaError('No se pudieron leer las firmas pendientes', err.message);
        } finally {
            cargandoPendientes = false;
            pintarCampanita();
        }
    }

    function pintarCampanita() {
        const total = pendientesFirma.length;
        if (bellBadge) {
            bellBadge.textContent = total > 99 ? '99+' : String(total);
            bellBadge.classList.toggle('oculto', total === 0);
        }
        if (!bellLista) return;

        bellLista.innerHTML = total
            ? pendientesFirma.map(firma => `
                <div class="cel-bell-item">
                    <div class="cel-bell-item-datos">
                        <strong>${escaparHTML(firma.NombreTelefono || 'Teléfono')}</strong>
                        <span class="cel-bell-item-meta">${escaparHTML(firma.NombreUsuarioAsignado || 'Sin responsable')}${firma.Cartera ? ' · ' + escaparHTML(firma.Cartera) : ''}</span>
                        <span class="cel-bell-item-meta cel-tenue">${escaparHTML(formatearFechaHora(firma.FechaSolicitud))}</span>
                    </div>
                    <div class="cel-bell-item-acciones">
                        <button type="button" class="btn-ghost" data-permiso="cel:listado:ver"
                                data-bell-abrir="${escaparHTML(firma.UrlFirma || '')}">Abrir liga</button>
                        <button type="button" class="btn-ghost" data-permiso="cel:firma:gestionar"
                                data-bell-correo="${escaparHTML(firma.IdFirmaCelular)}">Enviar</button>
                        <button type="button" class="btn-ghost" data-permiso="cel:listado:ver"
                                data-bell-ver="${escaparHTML(firma.IdCelular)}">Ver teléfono</button>
                    </div>
                </div>`).join('')
            : '<p class="cel-bell-vacio">No hay firmas pendientes.</p>';

        /* Las filas son HTML nuevo: hay que pasarles el filtro de permisos
           igual que al resto de la página (mismo patrón que plano-renderer). */
        window.PermisosUI?.aplicar?.(bellLista);
    }

    function cerrarPanelCampanita() {
        bellPanel?.classList.add('oculto');
    }

    btnFirmasPend?.addEventListener('click', evento => {
        evento.preventDefault();
        if (bellPanel && !bellPanel.classList.contains('oculto')) {
            cerrarPanelCampanita();
            return;
        }
        bellPanel?.classList.remove('oculto');
        cargarFirmasPendientes(false);
    });

    bellCerrar?.addEventListener('click', cerrarPanelCampanita);

    /* Clic fuera del panel: se cierra, como cualquier menú del sistema. */
    document.addEventListener('click', evento => {
        if (!bellPanel || bellPanel.classList.contains('oculto')) return;
        if (bellWrap?.contains(evento.target)) return;
        cerrarPanelCampanita();
    });

    bellLista?.addEventListener('click', evento => {
        const abrir = evento.target.closest('[data-bell-abrir]');
        if (abrir) {
            evento.preventDefault();
            cerrarPanelCampanita();
            abrirLigaFirma(abrir.dataset.bellAbrir);
            return;
        }
        const ver = evento.target.closest('[data-bell-ver]');
        if (ver) {
            evento.preventDefault();
            cerrarPanelCampanita();
            abrirEdicion(Number(ver.dataset.bellVer));
            return;
        }
        const enviar = evento.target.closest('[data-bell-correo]');
        if (enviar) {
            evento.preventDefault();
            cerrarPanelCampanita();
            flujoEnviarLigaCorreo(Number(enviar.dataset.bellCorreo)).then(() => cargarFirmasPendientes());
        }
    });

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

        /* Los dos campos de teléfono se ven 55 2324 3231 y viajan planos. */
        telEnganchar(inpTelefono, inpTelAnterior);
        /* Los IMEI se capturan a mano: sólo números y con tope de 17. */
        engancharImei(inpImei1, inpImei2);

        const listo = await cargarCatalogos();
        if (listo) {
            /* "Quién asignó" sólo muestra al usuario del sistema con la
               sesión abierta (el backend guarda ese mismo dato). */
            pintarAsigno(nombreUsuarioSesion());
        }

        btnNuevo.addEventListener('click', abrirNuevo);

        /* Los responsables por cartera alimentan el filtro gerente/coordinador
           del modal, y la campanita empieza a avisar lo que falta firmar. */
        await cargarResponsablesCarteras({ silencioso: true });
        cargarFirmasPendientes();

        /* La firma ocurre FUERA de la app (el responsable abre la liga en su
           teléfono), así que la campanita no puede depender de que alguien
           haga clic: se refresca al volver a la ventana, al hacerse visible y
           cada minuto. */
        window.addEventListener('focus', () => cargarFirmasPendientes());
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) cargarFirmasPendientes();
        });
        setInterval(() => {
            if (!document.hidden) cargarFirmasPendientes();
        }, 60000);

        cargarVistaActual();
    })();
})();
