/* =========================================================
   CELULARES — ALTA POR USB (RENDERER)
   ---------------------------------------------------------
   Esta capa sólo habla con `window.api.celularesAdb` (canales adb:* y db:*
   expuestos por el preload). No usa Node, no usa ADB y no toca SQL:
   toda la lógica vive en el proceso principal.

   Flujo:
     1. Buscar dispositivos (ADB + fastboot) y elegir uno.
     2. Leer sus propiedades.
     3. Mapear marca / modelo / sistema operativo contra los catálogos.
     4. Completar a mano lo que el teléfono no puede reportar.
     5. Guardar (transacción en SQL Server + stock «Asignado»).

   Restricción del proyecto: el IMEI NO se lee del teléfono. Si el operador
   lo necesita, lo teclea a mano en los campos «IMEI 1» / «IMEI 2».
   ========================================================= */
(function () {
    'use strict';

    const $ = id => document.getElementById(id);

    /* Catálogos que llenan los combos (se llenan desde SQL Server). */
    let catalogos = {
        marcas: [], modelos: [], sistemasOperativos: [], companias: [],
        accesorios: [], coordinadores: [], gerentes: [], carteras: [],
        usuariosAsignados: [], puestos: [], usuarios: [],
        /* Gerente y coordinador de cada cartera (CelularesCarteraResponsables).
           Sirven para recortar los combos al elegir la cartera, igual que en
           la pantalla principal de Celulares. */
        responsables: []
    };

    let dispositivos = [];   // lo que devolvió adb:list-devices
    let lectura = null;      // lo que devolvió adb:read-properties
    let usuarioSesion = null;
    let guardando = false;

    /* Buscador único de personas (src/ActivoFijo/js/buscador-personas.js).
       Se crea en iniciar(), cuando el DOM ya existe. */
    let buscadorPersona = null;

    /* Líneas del teléfono que se está dando de alta. La principal es la del
       campo «No. Teléfono»; aquí se capturan las demás (WhatsApp normal y
       Business). Se guardan en CelularesEquiposLineas. */
    let lineasFormulario = [];

    const TIPOS_WHATSAPP = ['Ninguno', 'WhatsApp', 'WhatsApp Business'];
    const ETIQUETA_WHATSAPP = {
        'Ninguno':           'Sin WhatsApp',
        'WhatsApp':          'WhatsApp',
        'WhatsApp Business': 'WhatsApp Business'
    };

    /* Avisos permanentes sobre el estado de los catálogos (no dependen de la
       lectura del teléfono, así que se muestran siempre junto a los demás). */
    let avisosCatalogo = [];

    /* Nombres legibles de los campos que puede faltar reportar el teléfono. */
    const ETIQUETAS_CAMPO = {
        marca: 'Marca',
        modelo: 'Modelo',
        versionAndroid: 'Versión de Android',
        nombreDispositivo: 'Nombre del dispositivo',
        numeroSerie: 'Número de serie'
    };

    document.addEventListener('DOMContentLoaded', iniciar);

    /* =========================================================
       ARRANQUE
       ========================================================= */
    async function iniciar() {
        $('btn-volver').addEventListener('click', () => window.api.volverMenu());
        $('btn-detectar').addEventListener('click', detectar);
        $('btn-leer').addEventListener('click', leer);
        $('adb-dispositivo').addEventListener('change', () => {
            $('btn-leer').disabled = !$('adb-dispositivo').value;
        });
        $('adb-modo').addEventListener('change', poblarDispositivos);
        $('adb-marca').addEventListener('change', () => filtrarModelos());
        /* El usuario asignado se elige con un solo buscador (nombre, cartera o
           correo); #adb-usuario queda oculto como depósito del Id elegido. */
        buscadorPersona = window.BuscadorPersonas
            ? window.BuscadorPersonas.crear({
                buscar:  'adb-persona-buscar',
                panel:   'adb-persona-coincidencias',
                valor:   'adb-usuario',
                cartera: 'adb-cartera',
                puesto:  'adb-puesto',
                correo:  'adb-correo',
                chips:   'adb-cartera-chips',
                /* La cartera manda sobre gerente y coordinador. */
                alCambiarCartera: () => aplicarResponsablesCartera(false)
            })
            : null;
        $('formulario-adb').addEventListener('submit', guardar);
        $('btn-limpiar').addEventListener('click', () => limpiarFormulario(true));

        /* Líneas múltiples del teléfono. */
        $('btn-adb-agregar-linea').addEventListener('click', evento => {
            evento.preventDefault();
            agregarLinea();
        });
        $('adb-lineas-lista').addEventListener('click', evento => {
            const boton = evento.target.closest('[data-linea-quitar]');
            if (!boton) return;
            evento.preventDefault();
            quitarLinea(Number(boton.dataset.lineaQuitar));
        });
        /* Sólo dígitos por número, aunque se pegue desde otra app. */
        $('adb-lineas-lista').addEventListener('input', evento => {
            const input = evento.target.closest('.cel-linea-numero');
            if (!input) return;
            const limpio = soloDigitos(input.value);
            if (limpio !== input.value) input.value = limpio;
            sincronizarPrincipal();
        });
        $('adb-telefono').addEventListener('input', sincronizarPrincipal);

        /* Cartera → gerente y coordinador de esa cartera. */
        $('adb-cartera').addEventListener('change', () => aplicarResponsablesCartera(true));

        try {
            usuarioSesion = await window.api.usuarioActual();
        } catch (error) {
            console.error('[Alta USB] No se pudo obtener el usuario de la sesión:', error);
        }
        $('adb-asigno').value = nombreUsuario(usuarioSesion) || '—';

        /* Catálogo de personas (una sola consulta); si falla, el buscador
           permite escribir el nombre a mano. */
        window.BuscadorPersonas?.cargar();

        await cargarCatalogos();
        estado('Conecta el teléfono por USB y presiona «Buscar dispositivos».', '');
    }

    /* Refleja en el buscador la persona que ya trae el <select> (edición,
       catálogos recargados). No autollena: al editar mandan los datos
       guardados. */
    function sincronizarPersonaElegida() {
        if (!buscadorPersona) return;
        const valor = $('adb-usuario')?.value || '';
        if (!valor) { buscadorPersona.limpiar(); return; }
        if (window.BuscadorPersonas.personas().length) {
            buscadorPersona.fijar(valor);
            return;
        }
        /* El catálogo de personas todavía no llega: se reintenta en cuanto
           esté, y sólo si la persona elegida no cambió mientras tanto. */
        window.BuscadorPersonas.cargar().then(() => {
            if (($('adb-usuario')?.value || '') !== valor) return;
            if (document.activeElement === $('adb-persona-buscar')) return;
            buscadorPersona.fijar(valor);
        });
    }

    function nombreUsuario(usuario) {
        if (!usuario) return '';
        const completo = [usuario.Nombres, usuario.Apellidos].filter(Boolean).join(' ').trim();
        return completo || usuario.NombreUsuario || '';
    }

    /* =========================================================
       CATÁLOGOS
       ========================================================= */
    async function cargarCatalogos() {
        try {
            const res = await window.api.celularesAdb.cargarCatalogos();
            if (!res || res.ok === false) {
                await alertaError('No se pudieron cargar los catálogos', res?.mensaje, res?.ayuda);
                estado('Sin catálogos no se puede guardar el alta. ' + (res?.mensaje || ''), 'error');
                return false;
            }

            const datos = res.catalogos || {};
            /* Se rescatan los accesorios ya marcados antes de redibujar el
               multiselect (este método se vuelve a llamar al crear un catálogo
               desde el «+ Nuevo»). */
            const accesoriosPrevios = accesoriosSeleccionados();
            catalogos = {
                marcas:             datos.marcas             || [],
                modelos:            datos.modelos            || [],
                sistemasOperativos: datos.sistemasOperativos || [],
                companias:          datos.companias          || [],
                accesorios:         datos.accesorios         || [],
                coordinadores:      datos.coordinadores      || [],
                gerentes:           datos.gerentes           || [],
                carteras:           datos.carteras           || [],
                usuariosAsignados:  datos.usuariosAsignados  || [],
                puestos:            datos.puestos            || [],
                usuarios:           datos.usuarios           || [],
                responsables:       datos.responsables       || []
            };

            llenarSelect($('adb-marca'),              catalogos.marcas,             '— Seleccionar marca —');
            llenarSelect($('adb-sistema-operativo'),  catalogos.sistemasOperativos, '— Seleccionar sistema —');
            llenarSelect($('adb-compania'),           catalogos.companias,          '— Seleccionar compañía —');
            llenarSelect($('adb-coordinador'),        catalogos.coordinadores,      '— Seleccionar coordinador —');
            llenarSelect($('adb-gerente'),            catalogos.gerentes,           '— Seleccionar gerente —');
            llenarSelect($('adb-cartera'),            catalogos.carteras,           '— Seleccionar cartera —');
            llenarSelect($('adb-puesto'),             catalogos.puestos,            '— Seleccionar puesto —');
            llenarSelect($('adb-usuario'),            catalogos.usuariosAsignados,  '— Seleccionar usuario —');
            /* El <select> se repintó: el buscador refleja la persona elegida. */
            sincronizarPersonaElegida();
            /* «Quién asignó» y el gestor de la responsiva salen del catálogo
               de usuarios del sistema, no del de usuarios asignados. */
            llenarSelect($('adb-gestor'),             catalogos.usuarios,           '— Seleccionar gestor del sistema —');
            /* Accesorios: multiselección con lo que ya estaba marcado. */
            llenarSelectMultiple($('adb-accesorios'), catalogos.accesorios, accesoriosPrevios);
            /* Gerente y coordinador se dibujan (sin asignar) para que el
               filtro por cartera tenga de dónde recortar. */
            aplicarResponsablesCartera(false);
            filtrarModelos();
            avisosCatalogo = revisarCatalogos();
            pintarAvisos([]);
            return true;
        } catch (error) {
            console.error('[Alta USB] Error cargando catálogos:', error);
            await alertaError('Error inesperado', error.message);
            return false;
        }
    }

    /* Un catálogo vacío o con un solo renglón deja al operador sin opciones:
       el mapeo automático falla y el combo no tiene qué ofrecer, así que se
       avisa en la banda de avisos en lugar de dejarlo llegar al guardado a
       ciegas (IdMarcaCelular/IdPuesto son obligatorios en la tabla). */
    function revisarCatalogos() {
        const avisos = [];
        const revisar = (lista, tabla, ayuda) => {
            const total = Array.isArray(lista) ? lista.length : 0;
            if (total === 0) {
                avisos.push(`El catálogo ${tabla} está vacío. ${ayuda}`);
            } else if (total === 1) {
                avisos.push(`El catálogo ${tabla} sólo tiene 1 registro. ${ayuda}`);
            }
        };

        revisar(catalogos.marcas, 'de marcas (CelularesMarcas)',
            'Agrega las marcas en Celulares → Catálogos.');
        revisar(catalogos.modelos, 'de modelos (CelularesModelos)',
            'Si tu modelo no aparece, agrégalo en Celulares → Catálogos antes de guardar.');
        revisar(catalogos.sistemasOperativos, 'de sistemas operativos (CelularesSistemasOperativos)',
            'Agrega al menos la versión de Android del teléfono.');
        revisar(catalogos.puestos, 'de puestos (ActivoFijoPuestos)',
            'El puesto es obligatorio para guardar el alta.');

        return avisos;
    }

    function llenarSelect(select, items = [], textoVacio) {
        if (!select) return;
        const anterior = select.value;
        select.innerHTML = '';

        const vacio = document.createElement('option');
        vacio.value = '';
        vacio.textContent = textoVacio;
        select.appendChild(vacio);

        items.forEach(item => {
            const opcion = document.createElement('option');
            opcion.value = String(item.Id);
            opcion.textContent = item.Nombre;
            select.appendChild(opcion);
        });

        /* Se intenta conservar la selección previa (útil al filtrar). */
        if (anterior && items.some(i => String(i.Id) === anterior)) select.value = anterior;
    }

    /* Multiselección (accesorios). A diferencia de llenarSelect no hay opción
       vacía: «ninguno marcado» ya significa sin accesorios. */
    function llenarSelectMultiple(select, items = [], valoresActuales = []) {
        if (!select) return;
        const marcados = new Set((valoresActuales || []).map(String));
        select.innerHTML = (items || []).map(item =>
            `<option value="${String(item.Id)}"${marcados.has(String(item.Id)) ? ' selected' : ''}>${esc(item.Nombre)}</option>`
        ).join('');
    }

    /* Accesorios marcados ahora mismo en el combo. */
    function accesoriosSeleccionados() {
        const select = $('adb-accesorios');
        if (!select) return [];
        return [...select.selectedOptions]
            .map(opcion => Number(opcion.value))
            .filter(id => Number.isInteger(id) && id > 0);
    }

    function normalizar(valor) {
        return String(valor ?? '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
    }

    /**
     * El combo de modelos se filtra por la marca elegida.
     * Si el catálogo no trae la marca del modelo (esquema incompleto),
     * se muestran todos para no dejar el combo vacío.
     */
    function filtrarModelos(preseleccion = null) {
        const lista = modelosDeLaMarca();
        llenarSelect($('adb-modelo'), lista, '— Seleccionar modelo —');
        if (preseleccion) $('adb-modelo').value = String(preseleccion);
    }

    /**
     * Modelos que deben verse con la marca seleccionada.
     *
     * Se incluyen los que no tienen marca asignada (esquema viejo o alta
     * automática sin marca): siguen siendo opciones válidas y, si se
     * ocultaran, el modelo recién detectado podría desaparecer del combo
     * justo después de crearse. Se marcan con «(sin marca)» para que se
     * distingan de los demás.
     */
    function modelosDeLaMarca() {
        const idMarca = Number($('adb-marca').value) || null;
        const traenMarca = catalogos.modelos.some(m => m.IdMarcaCelular);
        if (!idMarca || !traenMarca) return catalogos.modelos;

        const propios = [];
        const sinMarca = [];
        catalogos.modelos.forEach(modelo => {
            const id = Number(modelo.IdMarcaCelular) || null;
            if (id === idMarca) propios.push(modelo);
            else if (!id) sinMarca.push({ ...modelo, Nombre: `${modelo.Nombre} (sin marca)` });
        });
        return [...propios, ...sinMarca];
    }

    /* =========================================================
       ALTA RÁPIDA DE CATÁLOGOS (+ Nuevo)
       ---------------------------------------------------------
       Mismo patrón que la captura normal de Celulares: el operador agrega
       la marca / modelo / sistema operativo sin salir de esta pantalla.
       Se apoya en el canal existente `cel-catalogo-crear` del preload.
       ========================================================= */
    const CATALOGOS_INLINE = {
        marcas:             { articulo: 'una marca',            select: 'adb-marca' },
        modelos:            { articulo: 'un modelo',            select: 'adb-modelo', conMarca: true },
        sistemasOperativos: { articulo: 'un sistema operativo', select: 'adb-sistema-operativo' },
        accesorios:         { articulo: 'un accesorio',         select: 'adb-accesorios' },
        companias:          { articulo: 'una compañía',         select: 'adb-compania' }
    };

    document.addEventListener('click', evento => {
        const boton = evento.target?.closest?.('.btn-cat-inline');
        if (!boton || boton.disabled || boton.classList.contains('permiso-ui-oculto')) return;
        /* "Agregar línea" reutiliza el estilo pero tiene su propio manejador:
           sin data-cat no es alta de catálogo. Como esta delegación va en fase
           de captura, sin esta salida su stopPropagation() dejaría el botón
           sin efecto. */
        const clave = boton.dataset.cat || '';
        if (!clave) return;
        evento.preventDefault();
        evento.stopPropagation();
        crearCatalogoInline(clave).catch(error => {
            console.error('[Alta USB][alta-catalogo]', clave, error);
            alertaError('No se pudo crear', error?.message || String(error));
        });
    }, true);

    async function crearCatalogoInline(clave) {
        const cfg = CATALOGOS_INLINE[clave];
        if (!cfg) return;

        const resultado = await window.Swal.fire({
            title: 'Agregar al catálogo',
            html: `<div class="swal-cat-form">
                <label class="swal-cat-label" for="adb-nuevo-cat">Nombre</label>
                <input id="adb-nuevo-cat" class="swal-cat-input" type="text" maxlength="150"
                       placeholder="Escribe ${cfg.articulo}">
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
                    window.Swal.clickConfirm();
                });
            },
            preConfirm: () => {
                const input = document.getElementById('adb-nuevo-cat');
                const valor = (input?.value || '').trim();
                if (!valor) {
                    const aviso = document.querySelector('.swal-cat-error');
                    if (aviso) { aviso.textContent = `Escribe el nombre de ${cfg.articulo}.`; aviso.hidden = false; }
                    input?.focus();
                    return false;
                }
                return { Nombre: valor };
            }
        });

        if (!resultado.isConfirmed || !resultado.value) return;

        const cuerpo = { Nombre: resultado.value.Nombre };
        /* El modelo puede colgar de la marca elegida en el formulario. */
        if (cfg.conMarca) {
            const idMarca = Number($('adb-marca').value) || null;
            if (idMarca) cuerpo.IdMarcaCelular = idMarca;
        }

        try {
            const res = await window.api.celulares.crearCatalogo(clave, cuerpo);
            if (!res || !res.ok) {
                await alertaError('No se pudo agregar', res?.mensaje || 'Inténtalo de nuevo.');
                return;
            }

            if (!(await cargarCatalogos())) return;

            /* Dejar seleccionado el registro recién creado. */
            const nuevo = (catalogos[clave] || [])
                .find(x => normalizar(x.Nombre) === normalizar(resultado.value.Nombre));
            const select = $(cfg.select);
            if (select && nuevo) {
                if (clave === 'modelos') filtrarModelos(nuevo.Id);
                else if (select.multiple) {
                    /* Multiselect (accesorios): se marca sin desmarcar el resto. */
                    [...select.options].forEach(opcion => {
                        if (opcion.value === String(nuevo.Id)) opcion.selected = true;
                    });
                } else select.value = String(nuevo.Id);
                select.dispatchEvent(new Event('change', { bubbles: true }));
            }

            await alertaExito('Registro agregado', `${resultado.value.Nombre} ya está disponible.`);
        } catch (error) {
            await alertaError('No se pudo agregar', error.message);
        }
    }

    /* =========================================================
       DETECCIÓN DE DISPOSITIVOS
       ========================================================= */
    async function detectar() {
        estado('Consultando ADB y fastboot…', 'cargando');
        alternarBoton($('btn-detectar'), true, 'Buscando…');

        try {
            const res = await window.api.celularesAdb.listarDispositivos();

            if (!res || res.ok === false) {
                dispositivos = [];
                poblarDispositivos();
                estado(res?.mensaje || 'No se pudo consultar ADB.', 'error');
                await alertaError('No se pudo detectar el teléfono', res?.mensaje, ayudaConRutas(res));
                return;
            }

            dispositivos = res.dispositivos || [];
            poblarDispositivos();

            const rutas = [];
            if (res.rutaAdb) rutas.push(`adb: ${res.rutaAdb}`);
            if (res.rutaFastboot) rutas.push(`fastboot: ${res.rutaFastboot}`);
            if (res.versionAdb) rutas.push(`versión ADB: ${res.versionAdb}`);

            if (dispositivos.length === 0) {
                estado(
                    (res.aviso || 'No se detectó ningún teléfono conectado.') +
                    (res.ayuda ? ` ${res.ayuda}` : '') +
                    (res.ayudaFastboot ? ` ${res.ayudaFastboot}` : ''),
                    'aviso', rutas
                );
                return;
            }

            const resumen = dispositivos
                .map(d => `${d.serie} (${d.modo}${d.estado && d.estado !== d.modo ? '/' + d.estado : ''})`)
                .join(', ');
            estado(`Dispositivo(s) detectado(s): ${resumen}. Elige uno y presiona «Leer datos del teléfono».`,
                'ok', rutas);

            if (Array.isArray(res.avisos) && res.avisos.length) {
                pintarAvisos(res.avisos);
            }
        } catch (error) {
            console.error('[Alta USB] Error consultando dispositivos:', error);
            estado('Error inesperado al consultar ADB: ' + error.message, 'error');
            await alertaError('Error inesperado', error.message);
        } finally {
            alternarBoton($('btn-detectar'), false, 'Buscar dispositivos');
        }
    }

    /* Llena el combo de dispositivos respetando el modo elegido. */
    function poblarDispositivos() {
        const select = $('adb-dispositivo');
        const modo = $('adb-modo').value;
        const lista = modo ? dispositivos.filter(d => d.modo === modo) : dispositivos;

        select.innerHTML = '';
        const vacio = document.createElement('option');
        vacio.value = '';
        vacio.textContent = lista.length === 0
            ? '— Sin dispositivos —'
            : '— Seleccionar dispositivo —';
        select.appendChild(vacio);

        lista.forEach(d => {
            const opcion = document.createElement('option');
            opcion.value = d.serie;
            opcion.dataset.modo = d.modo || 'adb';
            /* Estado distinto de "device" = no autorizado u offline: se
               muestra tal cual para que se entienda por qué no se puede leer. */
            const sufijo = d.estado && d.estado !== 'device' ? ` · ${d.estado}` : '';
            opcion.textContent = `${d.etiqueta || d.serie} [${d.modo}${sufijo}]`;
            select.appendChild(opcion);
        });

        /* Un solo dispositivo: se selecciona para ahorrar un clic. */
        if (lista.length === 1) select.value = lista[0].serie;
        $('btn-leer').disabled = !select.value;
    }

    /* =========================================================
       LECTURA DEL DISPOSITIVO
       ========================================================= */
    async function leer() {
        const select = $('adb-dispositivo');
        const serie = select.value;
        if (!serie) {
            await alertaAviso('Falta seleccionar el teléfono', 'Primero busca dispositivos y elige uno de la lista.');
            return;
        }

        const modoLista = select.selectedOptions[0]?.dataset.modo || '';
        const modo = $('adb-modo').value || modoLista;

        estado('Leyendo las propiedades del teléfono…', 'cargando');
        alternarBoton($('btn-leer'), true, 'Leyendo…');

        try {
            const res = await window.api.celularesAdb.leerPropiedades(serie, modo);

            if (!res || res.ok === false) {
                lectura = null;
                $('adb-ficha').classList.add('oculto');
                estado(res?.mensaje || 'No se pudo leer el teléfono.', 'error');
                await alertaError('No se pudo leer el teléfono', res?.mensaje, ayudaConRutas(res));
                return;
            }

            lectura = res;
            pintarFicha(res);

            /* Prellenado de lo que sí se pudo leer. */
            const equipo = res.dispositivo || {};
            const serieLeida = equipo.numeroSerie || equipo.serie || serie;
            if (serieLeida) $('adb-serie').value = serieLeida;
            if (res.nombreSugerido) $('adb-nombre').value = res.nombreSugerido;

            estado(
                res.modo === 'fastboot'
                    ? 'Leído en modo fastboot: marca, modelo y versión de Android pueden no estar disponibles y se capturan a mano.'
                    : 'Datos leídos del teléfono. Revisa los campos manuales antes de guardar.',
                res.modo === 'fastboot' ? 'aviso' : 'ok'
            );

            /* Mapeo contra los catálogos de la base. */
            await aplicarMapeo(equipo);

            /* Aviso si el equipo ya estaba registrado (por número de serie). */
            await revisarSerie(serieLeida);

            if (res.aviso) await alertaAviso('Aviso', res.aviso);
        } catch (error) {
            console.error('[Alta USB] Error leyendo el teléfono:', error);
            estado('Error inesperado al leer el teléfono: ' + error.message, 'error');
            await alertaError('Error inesperado', error.message);
        } finally {
            alternarBoton($('btn-leer'), false, 'Leer datos del teléfono');
        }
    }

    /**
     * Resuelve marca, modelo y sistema operativo contra los catálogos y
     * deja los combos preseleccionados. Lo que no exista se avisa y el
     * usuario lo elige a mano.
     */
    async function aplicarMapeo(equipo) {
        const avisos = [];
        try {
            const res = await window.api.celularesAdb.mapear({
                marca:          equipo?.marca,
                /* Todas las marcas y modelos que publica el equipo: el backend
                   usa la primera que ya exista en el catálogo (un POCO se
                   captura como "Xiaomi" si "Poco" no está dado de alta). */
                marcaCandidatas:  equipo?.marcaCandidatas,
                /* Textos crudos de marca y fabricante legal: el backend los
                   compara contra el catálogo REAL antes de dar de alta una
                   marca nueva (así cualquier marca capturada a mano se
                   reconoce sin tocar código). */
                marcaValores:     equipo?.marcaValores,
                fabricante:       equipo?.fabricante,
                modelo:         equipo?.modelo,
                modeloCandidatos: equipo?.modeloCandidatos,
                versionAndroid: equipo?.versionAndroid,
                /* Operador que publica la SIM: con él se preselecciona la
                   compañía. Va aparte de la versión de Android porque un
                   teléfono sin SIM no reporta ninguno de los dos. */
                operador:         equipo?.sim?.operador,
                operadorCompania: equipo?.operadorCompania
            });

            if (!res || res.ok === false) {
                avisos.push(res?.mensaje || 'No se pudo comparar lo detectado con los catálogos; selecciona marca, modelo y sistema operativo a mano.');
                pintarAvisos(avisos);
                return;
            }

            /* El backend da de alta en los catálogos lo que el teléfono
               reporta y no existía (por ejemplo el modelo Z2466 de un ZTE
               recién comprado). Esos Ids todavía no están en las listas de
               esta página, así que se agregan ANTES de tocar los combos: un
               <select> descarta un valor que no tiene opción y se quedaría
               vacío aunque el mapeo sí lo haya encontrado. */
            if (Array.isArray(res.creados) && res.creados.length) {
                avisos.push(`Se agregó al catálogo: ${res.creados.join(', ')}.`);
            }

            const marcaNueva = agregarAlCatalogo('marcas', res.marca);
            agregarAlCatalogo('modelos', res.modelo,
                res.marca?.Id ? { IdMarcaCelular: res.marca.Id } : {});
            agregarAlCatalogo('sistemasOperativos', res.sistemaOperativo);
            agregarAlCatalogo('companias', res.compania);

            /* Si se creó la marca hay que volver a dibujar su combo antes de
               seleccionarla. llenarSelect conserva la selección previa. */
            if (marcaNueva) {
                llenarSelect($('adb-marca'), catalogos.marcas, '— Seleccionar marca —');
            }

            if (res.marca) $('adb-marca').value = String(res.marca.Id);
            filtrarModelos(res.modelo ? res.modelo.Id : null);
            if (res.sistemaOperativo) $('adb-sistema-operativo').value = String(res.sistemaOperativo.Id);
            /* Compañía deducida del operador de la SIM (opcional). */
            if (res.compania) $('adb-compania').value = String(res.compania.Id);

            avisos.push(...(res.avisos || []));
        } catch (error) {
            console.error('[Alta USB] Error en el mapeo:', error);
            avisos.push('No se pudo comparar lo detectado con los catálogos: ' + error.message);
        }

        pintarAvisos(avisos);
    }

    /**
     * Mete en la lista local un elemento que el backend acaba de crear en el
     * catálogo. Devuelve true sólo si de verdad se agregó (así se sabe si hay
     * que volver a dibujar el combo).
     */
    function agregarAlCatalogo(clave, item, extra = {}) {
        if (!item || !item.Id) return false;
        if (!Array.isArray(catalogos[clave])) catalogos[clave] = [];

        const id = String(item.Id);
        if (catalogos[clave].some(x => String(x.Id) === id)) return false;

        catalogos[clave].push({ Id: item.Id, Nombre: item.Nombre, ...extra });
        return true;
    }

    async function revisarSerie(serie) {
        if (!serie) return;
        try {
            const res = await window.api.celularesAdb.buscarPorSerie(serie);
            const encontrado = res?.encontrado;
            if (!encontrado) return;

            await alertaAviso(
                'Este equipo ya está registrado',
                `El número de serie ${serie} ya aparece en el teléfono ` +
                `"${encontrado.NombreTelefono || encontrado.IdCelular}"` +
                (encontrado.NoTelefono ? ` (línea ${encontrado.NoTelefono})` : '') +
                '. Verifica antes de dar de alta otro registro.'
            );
        } catch (error) {
            /* La verificación es opcional: nunca bloquea la captura. */
            console.warn('[Alta USB] No se pudo verificar el número de serie:', error);
        }
    }

    /* Ficha con lo leído del teléfono. */
    function pintarFicha(res) {
        const equipo = res.dispositivo || {};
        const faltan = Array.isArray(res.noDisponibles) ? res.noDisponibles : [];
        const piezas = [];

        piezas.push(fichaItem('Modo de lectura',
            `<span class="adb-chip ${res.modo === 'fastboot' ? 'adb-chip-fastboot' : 'adb-chip-adb'}">${esc(res.modo || 'adb')}</span>`,
            true));

        const campos = [
            ['Marca', equipo.marca, faltan.includes('marca')],
            ['Modelo', equipo.modelo, faltan.includes('modelo')],
            ['Versión de Android', equipo.versionAndroid, faltan.includes('versionAndroid')],
            ['Nombre del dispositivo', equipo.nombreDispositivo, faltan.includes('nombreDispositivo')],
            ['Número de serie', equipo.numeroSerie || equipo.serie, faltan.includes('numeroSerie')]
        ];
        campos.forEach(([etiqueta, valor, sinDato]) => {
            piezas.push(fichaItem(etiqueta, esc(valor || 'No reportado — capturar a mano'), sinDato || !valor));
        });

        /* Filas opcionales: sólo aparecen cuando aportan un dato distinto.
           · Fabricante legal: en un POCO es Xiaomi.
           · Código de fábrica: "25078PC3EG" cuando el nombre comercial es
             "POCO C85"; sirve para rastrear el equipo. */
        const opcionales = [
            ['Fabricante', equipo.fabricante && equipo.fabricante !== equipo.marca
                ? equipo.fabricante
                : null],
            ['Código de modelo', equipo.modeloCrudo && equipo.modeloCrudo !== equipo.modelo
                ? equipo.modeloCrudo
                : null]
        ].filter(([, valor]) => valor);
        opcionales.forEach(([etiqueta, valor]) => {
            piezas.push(fichaItem(etiqueta, esc(valor), false));
        });

        /* Variables del bootloader: sólo existen en modo fastboot. */
        const detalles = res.detalles || {};
        Object.entries(detalles).forEach(([clave, valor]) => {
            if (!valor) return;
            piezas.push(fichaItem(clave, esc(valor), false));
        });

        /* Datos de la SIM leídos de `getprop`. Identifican la línea y la
           tarjeta (ICCID); el IMEI no aparece aquí porque no se lee. Sólo se
           dibuja el bloque si el teléfono reportó algo. */
        const sim = equipo.sim || null;
        if (sim) {
            /* El teléfono publica códigos crudos ("LOADED", "mx"): el backend
               ya los traduce (estadoTexto / paisNombre) y, cuando
               `gsm.operator.alpha` viene vacío, deduce el operador del
               MCC/MNC. Aquí sólo se arma la lista sin filas en blanco. */
            const filas = [
                ['SIM · estado', sim.estadoTexto || sim.estado],
                ['SIM · operador', sim.operador],
                ['SIM · código de operador', sim.operadorCodigo],
                ['SIM · compañía sugerida', equipo.operadorCompania],
                ['SIM · país', sim.pais
                    ? `${sim.pais}${sim.paisNombre ? ` · ${sim.paisNombre}` : ''}`
                    : null],
                ['SIM · ICCID', sim.iccid]
            ].filter(([, valor]) => valor);

            if (filas.length) {
                piezas.push('<div class="adb-ficha-titulo">Tarjeta SIM</div>');
                filas.forEach(([etiqueta, valor]) => {
                    piezas.push(fichaItem(etiqueta, esc(valor), false));
                });
            }
        }

        /* Ficha técnica: capacidad, procesador, batería, cuentas, apps y
           compilación. Se dibuja sólo lo que el equipo reportó de verdad. */
        piezas.push(...piezasEspecificaciones(equipo.especificaciones));

        const ficha = $('adb-ficha');
        ficha.innerHTML = piezas.join('');
        ficha.classList.remove('oculto');
    }

    /* =========================================================
       FICHA TÉCNICA
       ---------------------------------------------------------
       Se declara como datos (título → filas) para que agregar un campo
       nuevo sea una línea aquí, una en el SQL y una en la capa de datos.
       ========================================================= */
    const SECCIONES_FICHA = [
        {
            titulo: 'Capacidad y rendimiento',
            campos: [
                ['RAM total', 'ramTotalMb', mbATotal],
                ['RAM disponible', 'ramDisponibleMb', mbATexto],
                ['Almacenamiento total', 'almacenamientoTotalMb', mbATotal],
                ['Almacenamiento libre', 'almacenamientoLibreMb', mbATexto],
                ['Procesador', 'cpuModelo'],
                ['Núcleos', 'cpuNucleos', valor => `${valor} núcleos`],
                ['Pantalla', 'pantallaResolucion'],
                ['Densidad de pantalla', 'pantallaDensidad', valor => `${valor} dpi`]
            ]
        },
        {
            titulo: 'Batería',
            campos: [
                ['Nivel', 'bateriaNivel', valor => `${valor}%`],
                ['Estado', 'bateriaEstado'],
                ['Salud', 'bateriaSalud'],
                ['Temperatura', 'bateriaTemperatura', valor => `${valor} °C`],
                ['Voltaje', 'bateriaVoltaje', valor => `${valor} mV`]
            ]
        },
        {
            titulo: 'Cuentas y aplicaciones',
            campos: [
                ['Cuentas ligadas', 'cuentasTotal', valor => `${valor} en total`],
                ['Cuentas de Google', 'cuentasGoogle', valor => (valor ? `${valor} ligada(s)` : 'Ninguna')],
                ['Correo ligado (Google)', 'cuentaGoogle'],
                /* Android redacta algunos nombres incluso en `dumpsys`. Si
                   no se pudo restaurar desde las notificaciones, se muestra
                   el valor tal cual para capturarlo a mano. */
                ['Correos que Android oculta', 'correosSinCompletar'],
                ['Tipos de cuenta', 'cuentasTipos'],
                ['Aplicaciones instaladas', 'appsTotales'],
                ['Aplicaciones de usuario', 'appsUsuario'],
                ['Android ID', 'androidId']
            ]
        },
        {
            titulo: 'Sistema y compilación',
            campos: [
                ['Nivel de API (SDK)', 'versionSdk'],
                ['ID de compilación', 'buildId'],
                ['Compilación mostrada', 'buildDisplay'],
                ['Fecha de compilación', 'buildFecha'],
                ['Tipo de compilación', 'buildTipo'],
                ['Etiquetas', 'buildTags'],
                ['Parche de seguridad', 'parcheSeguridad'],
                ['Arquitectura', 'arquitectura'],
                ['Plataforma', 'plataforma'],
                ['Hardware', 'hardware'],
                ['Producto', 'producto'],
                ['Cifrado', 'cifrado'],
                ['Root', 'root', valor => (valor ? 'Sí' : 'No')]
            ]
        }
    ];

    /* MB → "128 GB (131072 MB)" cuando aplica; en cantidades chicas deja MB. */
    function mbATexto(mb) {
        const numero = Number(mb);
        if (!Number.isFinite(numero) || numero <= 0) return null;
        const gb = numero / 1024;
        if (gb < 1) return `${numero} MB`;
        return `${(Math.round(gb * 10) / 10)} GB (${numero.toLocaleString('es-MX')} MB)`;
    }

    /* Los TOTALES llegan ya estandarizados a la capacidad comercial
       (12,288 MB = 12 GB · 524,288 MB = 512 GB): se muestran limpios, sin
       decimales y sin el "MB" redundante, para que todos los equipos con la
       misma capacidad se lean igual. */
    function mbATotal(mb) {
        const numero = Number(mb);
        if (!Number.isFinite(numero) || numero <= 0) return null;
        const gb = numero / 1024;
        return gb >= 1 ? `${Math.round(gb)} GB` : `${numero} MB`;
    }

    function piezasEspecificaciones(esp) {
        const piezas = [];
        if (!esp || typeof esp !== 'object') return piezas;

        for (const seccion of SECCIONES_FICHA) {
            const filas = [];
            for (const [etiqueta, llave, formato] of seccion.campos) {
                const crudo = esp[llave];
                if (crudo === undefined || crudo === null || crudo === '') continue;
                if (Array.isArray(crudo) && !crudo.length) continue;
                if (typeof crudo === 'object') continue;

                const valor = formato ? formato(crudo) : String(crudo);
                if (valor === null || valor === '') continue;
                filas.push([etiqueta, valor]);
            }
            if (!filas.length) continue;
            piezas.push(`<div class="adb-ficha-titulo">${esc(seccion.titulo)}</div>`);
            filas.forEach(([etiqueta, valor]) => {
                piezas.push(fichaItem(etiqueta, esc(valor), false));
            });
        }
        return piezas;
    }

    function fichaItem(etiqueta, valorHTML, sinDato) {
        return `<div class="adb-ficha-item">
            <span class="adb-ficha-label">${esc(etiqueta)}</span>
            <span class="adb-ficha-valor${sinDato ? ' sin-dato' : ''}">${valorHTML}</span>
        </div>`;
    }

    function pintarAvisos(avisos = []) {
        const lista = $('adb-avisos');
        /* Los avisos de catálogo no dependen de la lectura del teléfono: se
           muestran siempre, delante de los del mapeo. */
        const todos = [...avisosCatalogo, ...avisos];
        if (!todos.length) {
            lista.innerHTML = '';
            lista.classList.add('oculto');
            return;
        }
        lista.innerHTML = todos.map(a => `<li>${esc(a)}</li>`).join('');
        lista.classList.remove('oculto');
    }

    /* =========================================================
       GUARDADO
       ========================================================= */
    function valor(id) {
        const nodo = $(id);
        const texto = (nodo?.value ?? '').trim();
        return texto === '' ? null : texto;
    }

    function numero(id) {
        const n = Number($(id)?.value);
        return Number.isInteger(n) && n > 0 ? n : null;
    }

    function construirDatos() {
        const linea = $('adb-linea-nueva').value;

        return {
            /* Datos del teléfono */
            NombreTelefono:            valor('adb-nombre'),
            IdMarcaCelular:            numero('adb-marca'),
            IdModeloCelular:           numero('adb-modelo'),
            IdSistemaOperativoCelular: numero('adb-sistema-operativo'),

            /* IMEI: NO se lee del teléfono (restricción del proyecto). Sólo
               se envía lo que el operador tecleó a mano; si los deja vacíos
               viajan como null y la columna queda igual que antes. */
            IMEI1: valor('adb-imei1'),
            IMEI2: valor('adb-imei2'),

            /* Línea */
            NoTelefono:         valor('adb-telefono'),
            IdCompaniaCelular:  numero('adb-compania'),
            NoTelefonoAnterior: valor('adb-telefono-anterior'),
            LineaNueva:         linea === '' ? null : linea === '1',

            /* Accesorios incluidos y líneas adicionales del teléfono. Viajan
               como arreglos: el backend los guarda en sus tablas puente
               dentro de la misma transacción del alta. */
            IdAccesorios:       accesoriosSeleccionados(),
            Lineas:             leerLineas(),

            /* Asignación */
            IdUsuarioAsignado:   numero('adb-usuario'),
            CorreoAsignado:      valor('adb-correo'),
            IdCartera:           numero('adb-cartera'),
            IdCoordinadorCelular: numero('adb-coordinador'),
            IdGerenteCelular:    numero('adb-gerente'),
            IdGestorCelular:     numero('adb-gestor'),
            /* Obligatorio en CelularesEquipos (IdPuesto NOT NULL). */
            IdPuesto:            numero('adb-puesto'),
            /* Quién asignó = usuario de la aplicación en sesión. */
            IdUsuarioAsigno:     usuarioSesion?.IdUsuario ?? null,
            FechaAsignacion:     valor('adb-fecha-asignacion'),

            /* Respaldo y observaciones */
            RespaldoWA:         $('adb-respaldo-wa').value === '1',
            RevisionResponsiva: Number($('adb-revision').value) || 1,
            Observaciones:      valor('adb-observaciones'),

            /* Llaves que NO van a CelularesEquipos: son la bitácora de lo
               que detectó el teléfono (CelularesEquiposAdb). */
            numeroSerie:       valor('adb-serie'),
            marcaDetectada:    lectura?.dispositivo?.marca ?? null,
            modeloDetectado:   lectura?.dispositivo?.modelo ?? null,
            versionAndroid:    lectura?.dispositivo?.versionAndroid ?? null,
            nombreDispositivo: lectura?.dispositivo?.nombreDispositivo ?? null,
            serieAdb:          lectura?.dispositivo?.serie ?? null,
            modoLectura:       lectura?.modo ?? null,
            /* Datos de la SIM (estado, operador, código MCC/MNC, país e
               ICCID). Van aparte de las especificaciones porque identifican
               la LÍNEA, no el equipo. Tampoco llevan IMEI. */
            sim:               lectura?.dispositivo?.sim ?? null,
            operadorCompania:  lectura?.dispositivo?.operadorCompania ?? null,
            /* Ficha técnica completa (RAM, almacenamiento, CPU, batería,
               cuentas, apps, compilación y propiedades crudas sin IMEI).
               El backend sólo guarda las columnas que existan. */
            especificaciones:  lectura?.dispositivo?.especificaciones ?? null
        };
    }

    /* Mismas reglas que valida el backend, para avisar antes de llamar. */
    function validar(datos) {
        if (!datos.NombreTelefono) return 'Captura el nombre del teléfono.';
        if (!datos.IdMarcaCelular) return 'Selecciona la marca del teléfono.';
        if (!datos.IdPuesto) return 'Selecciona el puesto del responsable.';
        if (datos.LineaNueva === null) return 'Indica si la línea telefónica es nueva.';
        if (datos.IdUsuarioAsignado && !datos.IdGestorCelular) {
            return 'Selecciona al gestor responsable de la responsiva.';
        }
        if (datos.NoTelefono && !/^\d{10}$/.test(datos.NoTelefono)) {
            return 'El número de teléfono debe tener exactamente 10 dígitos.';
        }
        if (datos.NoTelefonoAnterior && !/^\d{10}$/.test(datos.NoTelefonoAnterior)) {
            return 'El número de teléfono anterior debe tener exactamente 10 dígitos.';
        }
        /* Líneas adicionales: mismas reglas que aplica el backend (10 dígitos,
           sin repetir) para avisar aquí y no hasta el guardado. */
        const numerosLinea = new Set();
        for (const linea of datos.Lineas || []) {
            if (!/^\d{10}$/.test(linea.NoTelefono)) {
                return `La línea ${linea.NoTelefono || '(vacía)'} debe tener exactamente 10 dígitos.`;
            }
            if (numerosLinea.has(linea.NoTelefono)) {
                return `La línea ${linea.NoTelefono} está repetida en la lista.`;
            }
            numerosLinea.add(linea.NoTelefono);
        }
        /* El IMEI se captura a mano: se revisa el formato aquí para no llegar
           al backend con un dato que no identifica al equipo. Se permiten
           espacios porque es común copiarlo como "35 846706 398321 5". */
        for (const campo of ['IMEI1', 'IMEI2']) {
            const imei = String(datos[campo] || '').replace(/\s+/g, '');
            if (imei && !/^\d{14,16}$/.test(imei)) {
                return `${campo === 'IMEI1' ? 'El IMEI 1' : 'El IMEI 2'} debe tener 15 dígitos (sólo números). Déjalo vacío si no lo tienes.`;
            }
        }
        return null;
    }

    async function guardar(evento) {
        evento.preventDefault();
        if (guardando) return;

        const datos = construirDatos();

        const problema = validar(datos);
        if (problema) {
            mostrarMensaje(problema, 'error');
            await alertaAviso('Faltan datos', problema);
            return;
        }
        mostrarMensaje('', '');

        const confirmacion = await (window.Swal
            ? window.Swal.fire({
                title: '¿Guardar el celular?',
                html: `<div style="text-align:left;font-size:.9rem;line-height:1.6">
                    <strong>${esc(datos.NombreTelefono)}</strong><br>
                    Serie: ${esc(datos.numeroSerie || 'sin dato')}<br>
                    Línea: ${esc(datos.NoTelefono || 'sin asignar')}
                </div>`,
                icon: 'question',
                showCancelButton: true,
                confirmButtonText: 'Sí, guardar',
                cancelButtonText: 'Cancelar'
            })
            : { isConfirmed: true });

        if (!confirmacion.isConfirmed) return;

        guardando = true;
        alternarBoton($('btn-guardar'), true, 'Guardando…');

        try {
            const res = await window.api.celularesAdb.guardar(datos);

            if (!res || res.ok === false) {
                mostrarMensaje(res?.mensaje || 'No se pudo guardar el teléfono.', 'error');
                await alertaError(
                    res?.codigo === 'SIN_SESION' ? 'Sesión expirada' : 'No se pudo guardar',
                    res?.mensaje,
                    res?.ayuda
                );
                return;
            }

            estado(`Alta registrada con IdCelular ${res.id}.`, 'ok');
            await alertaExito('Celular guardado', res.mensaje || 'El teléfono quedó registrado.');
            limpiarFormulario(false);
        } catch (error) {
            console.error('[Alta USB] Error guardando el teléfono:', error);
            mostrarMensaje('Error inesperado al guardar: ' + error.message, 'error');
            await alertaError('Error inesperado', error.message);
        } finally {
            guardando = false;
            alternarBoton($('btn-guardar'), false, 'Guardar celular');
        }
    }

    /* =========================================================
       LIMPIEZA
       ========================================================= */
    /**
     * @param {boolean} preguntar  true cuando lo pide el usuario (confirma).
     */
    async function limpiarFormulario(preguntar) {
        if (preguntar && window.Swal) {
            const confirmacion = await window.Swal.fire({
                title: '¿Limpiar el formulario?',
                text: 'Se borrarán los datos capturados y la lectura del teléfono.',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonText: 'Sí, limpiar',
                cancelButtonText: 'Cancelar'
            });
            if (!confirmacion.isConfirmed) return;
        }

        lectura = null;
        $('formulario-adb').reset();
        /* reset() deja el <select> en blanco: el buscador se limpia igual. */
        sincronizarPersonaElegida();
        /* Las líneas se capturan en un arreglo aparte: reset() no las borra. */
        lineasFormulario = [];
        renderLineasFormulario();
        $('adb-revision').value = '1';
        $('adb-serie').value = '';
        $('adb-ficha').innerHTML = '';
        $('adb-ficha').classList.add('oculto');
        pintarAvisos([]);
        mostrarMensaje('', '');
        filtrarModelos();
        estado('Formulario limpio. Puedes leer otro teléfono o presionar «Buscar dispositivos».', '');
    }

    /* =========================================================
       UTILIDADES DE INTERFAZ
       ========================================================= */
    function esc(valor) {
        return String(valor ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    /* SweetAlert2 ignora los saltos de línea cuando el contenido va en `text`
       (sweetalert2#2368): por eso escapamos el texto y lo enviamos en `html`
       con los \n convertidos en <br>. */
    function htmlConSaltos(texto) {
        return esc(texto).replace(/\r?\n/g, '<br>');
    }

    /** Mensaje dentro de la página (no modal). */
    function mostrarMensaje(texto, tipo) {
        const caja = $('mensaje');
        if (!texto) {
            caja.textContent = '';
            caja.className = 'alert oculto campo-full';
            return;
        }
        caja.textContent = texto;
        caja.className = `alert ${tipo === 'error' ? 'error' : ''} campo-full`;
    }

    /** Banda de estado del panel de detección. */
    function estado(texto, tipo, rutas = []) {
        const caja = $('adb-estado');
        const clase = ['adb-estado', tipo].filter(Boolean).join(' ');
        caja.className = clase;
        caja.innerHTML = esc(texto) +
            (rutas.length ? `<span class="adb-estado-rutas">${esc(rutas.join(' · '))}</span>` : '');
    }

    function alternarBoton(boton, ocupado, textoOcupado) {
        if (!boton) return;
        boton.disabled = ocupado;

        /* Mismo patrón que setGuardando() de celulares-renderer.js. */
        const spinner = boton.querySelector('.btn-spinner');
        if (spinner) spinner.classList.toggle('oculto', !ocupado);

        const etiqueta = boton.querySelector('span:not(.btn-spinner)');
        if (!etiqueta) return;

        if (ocupado) {
            boton.dataset.textoOriginal = etiqueta.textContent;
            etiqueta.textContent = textoOcupado;
        } else {
            etiqueta.textContent = boton.dataset.textoOriginal || textoOcupado;
        }
    }

    /* Cuando falta adb.exe/fastboot.exe el backend devuelve las rutas donde
       los buscó: sin ese detalle el usuario no sabe dónde dejar el binario. */
    function ayudaConRutas(res) {
        const rutas = Array.isArray(res?.rutasBuscadas) ? res.rutasBuscadas : [];
        const detalle = rutas.length
            ? `Rutas comprobadas sin éxito:\n${rutas.join('\n')}`
            : '';
        return [res?.ayuda, detalle].filter(Boolean).join('\n\n');
    }

    function alertaError(titulo, mensaje, ayuda) {
        const texto = [mensaje, ayuda].filter(Boolean).join('\n\n');
        if (!window.Swal) {
            window.alert(`${titulo}\n\n${texto}`);
            return Promise.resolve();
        }
        return window.Swal.fire({
            title: titulo,
            html: htmlConSaltos(texto || 'Ocurrió un error inesperado.'),
            icon: 'error',
            confirmButtonText: 'Entendido'
        });
    }

    function alertaAviso(titulo, mensaje) {
        if (!window.Swal) {
            window.alert(`${titulo}\n\n${mensaje || ''}`);
            return Promise.resolve();
        }
        return window.Swal.fire({
            title: titulo,
            html: htmlConSaltos(mensaje || ''),
            icon: 'warning',
            confirmButtonText: 'Entendido'
        });
    }

    function alertaExito(titulo, mensaje) {
        if (!window.Swal) {
            window.alert(`${titulo}\n\n${mensaje || ''}`);
            return Promise.resolve();
        }
        return window.Swal.fire({
            title: titulo,
            html: htmlConSaltos(mensaje || ''),
            icon: 'success',
            confirmButtonText: 'Aceptar'
        });
    }

    /* =========================================================
       LÍNEAS MÚLTIPLES DEL TELÉFONO
       ---------------------------------------------------------
       El número principal es el del campo «No. Teléfono»; aquí se capturan
       las demás (WhatsApp normal y Business). Viajan como `Lineas` y el
       backend las guarda en CelularesEquiposLineas dentro de la misma
       transacción del alta. El desglose de la tabla vive en el DOM: se lee y
       se vuelve a pintar, igual que en la pantalla principal de Celulares.
       ========================================================= */
    function lineasLista() { return $('adb-lineas-lista'); }
    function lineasVacio() { return $('adb-lineas-vacio'); }

    function soloDigitos(valor) {
        return String(valor ?? '').replace(/\D/g, '').slice(0, 10);
    }

    function tipoWhatsapp(valor) {
        return TIPOS_WHATSAPP.includes(valor) ? valor : 'Ninguno';
    }

    function opcionesCompaniaLineaHTML(valor) {
        const actual = String(valor ?? '');
        return '<option value="">— Sin compañía —</option>' +
            (catalogos.companias || []).map(c =>
                `<option value="${esc(c.Id)}"${String(c.Id) === actual ? ' selected' : ''}>${esc(c.Nombre)}</option>`
            ).join('');
    }

    function opcionesWhatsappHTML(valor) {
        const actual = tipoWhatsapp(valor);
        return TIPOS_WHATSAPP.map(t =>
            `<option value="${esc(t)}"${t === actual ? ' selected' : ''}>${esc(ETIQUETA_WHATSAPP[t] || t)}</option>`
        ).join('');
    }

    /* La línea principal es la del campo «No. Teléfono»; el radio sólo deja
       marcada esa misma fila. Si el número principal está vacío el radio sí
       decide cuál se queda como principal. */
    function sincronizarPrincipal() {
        const lista = lineasLista();
        if (!lista) return;
        const principal = soloDigitos($('adb-telefono')?.value);
        if (!principal) return;
        [...lista.querySelectorAll('.cel-linea-fila')].forEach(fila => {
            const radio = fila.querySelector('input[type="radio"]');
            if (!radio) return;
            const numero = soloDigitos(fila.querySelector('.cel-linea-numero')?.value);
            radio.checked = numero === principal;
        });
    }

    function renderLineasFormulario() {
        const lista = lineasLista();
        if (!lista) return;

        lista.innerHTML = (lineasFormulario || []).map((linea, i) => `
            <div class="cel-linea-fila" data-indice="${i}">
                <input type="tel" class="cel-linea-numero" inputmode="numeric" maxlength="10"
                       value="${esc(linea.NoTelefono ?? '')}" placeholder="10 dígitos"
                       aria-label="Número de la línea ${i + 1}">
                <select class="cel-linea-compania" aria-label="Compañía de la línea ${i + 1}">
                    ${opcionesCompaniaLineaHTML(linea.IdCompaniaCelular)}
                </select>
                <select class="cel-linea-whatsapp" aria-label="WhatsApp de la línea ${i + 1}">
                    ${opcionesWhatsappHTML(linea.TipoWhatsapp)}
                </select>
                <label class="cel-linea-principal" title="Línea principal del teléfono">
                    <input type="radio" name="adb-linea-principal" value="${i}"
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

        lineasVacio()?.classList.toggle('oculto', lineasFormulario.length > 0);
        sincronizarPrincipal();
    }

    /* Lee lo que hay pintado en la tabla. Los renglones vacíos se ignoran (se
       pudo agregar uno y dejarlo en blanco) y el No. Teléfono se agrega como
       línea para no perderlo aunque la tabla se haya llenado por otro lado. */
    function leerLineas() {
        const lista = lineasLista();
        const filas = lista ? [...lista.querySelectorAll('.cel-linea-fila')] : [];
        const principal = soloDigitos($('adb-telefono')?.value);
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
                IdCompaniaCelular: Number($('adb-compania')?.value) || null,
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
        lineasFormulario = leerLineas();
        lineasFormulario.push({
            NoTelefono:        soloDigitos(valores.NoTelefono),
            IdCompaniaCelular: valores.IdCompaniaCelular ?? (Number($('adb-compania')?.value) || null),
            TipoWhatsapp:      tipoWhatsapp(valores.TipoWhatsapp),
            EsPrincipal:       Boolean(valores.EsPrincipal)
        });
        renderLineasFormulario();
        lineasLista()?.querySelector('.cel-linea-fila:last-child .cel-linea-numero')?.focus();
    }

    function quitarLinea(indice) {
        lineasFormulario = leerLineas();
        if (indice < 0 || indice >= lineasFormulario.length) return;
        lineasFormulario.splice(indice, 1);
        renderLineasFormulario();
    }

    /* =========================================================
       CARTERA → GERENTE Y COORDINADOR
       ---------------------------------------------------------
       Cada cartera tiene su gerente y su coordinador
       (CelularesCarteraResponsables). Al elegir la cartera se ofrecen sólo
       esos, para no capturar combinaciones que no existen en la operación.
       Si el script no está aplicado, `catalogos.responsables` viene vacío y
       los combos quedan completos, igual que antes.
       ========================================================= */
    function responsablesDeLaCartera(idCartera) {
        if (!idCartera) return null;
        const fila = (catalogos.responsables || [])
            .find(f => String(f.IdCartera) === String(idCartera));
        if (!fila || fila.Instalado === false) return null;
        const gerente     = fila.IdGerenteCelular ? Number(fila.IdGerenteCelular) : null;
        const coordinador = fila.IdCoordinadorCelular ? Number(fila.IdCoordinadorCelular) : null;
        if (!gerente && !coordinador) return null;
        return { gerente, coordinador };
    }

    /* Recorta el catálogo al responsable de la cartera. Si el teléfono ya
       tenía otro asignado se conserva junto al nuevo para no perder el dato. */
    function recortarPorResponsable(lista = [], idResponsable, idActual) {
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
        const selGerente     = $('adb-gerente');
        const selCoordinador = $('adb-coordinador');
        if (!selGerente || !selCoordinador) return;

        const resp = responsablesDeLaCartera($('adb-cartera')?.value);

        const gerenteActual     = asignar && resp?.gerente     ? String(resp.gerente)     : selGerente.value;
        const coordinadorActual = asignar && resp?.coordinador ? String(resp.coordinador) : selCoordinador.value;

        llenarSelect(selGerente,
            recortarPorResponsable(catalogos.gerentes, resp?.gerente, gerenteActual),
            '— Seleccionar gerente —');
        llenarSelect(selCoordinador,
            recortarPorResponsable(catalogos.coordinadores, resp?.coordinador, coordinadorActual),
            '— Seleccionar coordinador —');

        /* llenarSelect conserva la selección previa; aquí se fija la que
           toca (la del responsable de la cartera cuando se acaba de elegir). */
        if (gerenteActual) selGerente.value = gerenteActual;
        if (coordinadorActual) selCoordinador.value = coordinadorActual;
    }
})();
