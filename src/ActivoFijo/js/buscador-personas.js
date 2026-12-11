/* =========================================================
   BUSCADOR ÚNICO DE PERSONAS (compartido por Activo Fijo y Celulares)
   ---------------------------------------------------------
   PROBLEMA QUE RESUELVE
   Cada pantalla pedía la persona en un <select> con TODO el catálogo
   (38+ nombres) y, aparte, un input que sólo ocultaba opciones. Además la
   cartera se elegía en OTRO <select> sin relación con la persona, así que
   nada se autollenaba.

   AHORA
   Un solo input: se escribe nombre, cartera o correo y se despliegan las
   coincidencias. Al elegir a la persona se llenan solos la cartera, el
   puesto y el correo que le corresponden, leídos de la tabla puente
   dbo.ActivoFijoUsuariosCarteras (ver
   scripts/activo-fijo-usuarios-carteras.sql). Si la persona atiende varias
   carteras aparecen chips para escoger a cuál va el registro.

   El valor elegido se sigue guardando en el control de siempre (el <select>
   de cada formulario, ahora oculto), de modo que el guardado, la carga en
   edición y los permisos NO cambian.

   USO
       await BuscadorPersonas.cargar();          // una sola consulta por página
       const buscador = BuscadorPersonas.crear({
           buscar:  'cel-persona-buscar',        // input visible
           panel:   'cel-persona-coincidencias', // <ul> de coincidencias
           valor:   'cel-usuario',               // control que guarda el valor
           cartera: 'cel-cartera',               // <select> de cartera
           puesto:  'cel-puesto',                // <select> de puesto
           correo:  'cel-correo',                // <input> de correo
           chips:   'cel-cartera-chips'          // contenedor de chips
       });
       buscador.fijar(selUsuario.value);         // sincroniza al abrir/editar

   Todo degrada limpio: si la tabla puente no está aplicada o el usuario no
   puede leerla, las personas llegan sin carteras y el campo se puede
   escribir a mano como antes.
   ========================================================= */
(function (global) {
    'use strict';

    const MAX_COINCIDENCIAS = 40;

    /* Caché compartida: las cuatro pantallas piden lo mismo, así que se
       consulta una vez por documento. */
    let personas = [];
    let cargada = false;
    let enCurso = null;

    function escapar(valor) {
        return String(valor ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizar(txt) {
        return String(txt ?? '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase().trim();
    }

    /* El catálogo llama IdUsuarioAsignado a la clave; se expone también como
       Id para poder reutilizar los pintores de <select> que ya existen. */
    function normalizarPersona(p) {
        const id = p?.IdUsuarioAsignado ?? p?.Id ?? null;
        return {
            Id:                id,
            IdUsuarioAsignado: id,
            Nombre:            p?.Nombre ?? '',
            Correo:            p?.Correo ?? null,
            Carteras:          Array.isArray(p?.Carteras) ? p.Carteras : []
        };
    }

    function cargar(forzar = false) {
        if (cargada && !forzar) return Promise.resolve(personas);
        if (enCurso) return enCurso;

        enCurso = (async () => {
            try {
                const api = global.api?.activoFijo?.responsivas;
                const res = await api?.listarPersonas?.();
                if (Array.isArray(res)) {
                    personas = res.map(normalizarPersona);
                    cargada = true;
                } else {
                    /* {ok:false} por permisos o error: se deja la lista vacía
                       (false para reintentar en la próxima apertura). */
                    personas = [];
                    cargada = false;
                }
            } catch (err) {
                console.error('[BuscadorPersonas] No se pudo leer el catálogo de personas:', err?.message || err);
                personas = [];
                cargada = false;
            }
            enCurso = null;
            return personas;
        })();

        return enCurso;
    }

    function elemento(ref) {
        if (!ref) return null;
        if (typeof ref === 'string') return global.document.getElementById(ref);
        return ref;
    }

    function esSelect(el) {
        return !!el && String(el.tagName || '').toUpperCase() === 'SELECT';
    }

    /* Escribe el valor elegido en el control de siempre. Si es un <select> y
       el valor todavía no está entre sus opciones (persona recién creada o
       catálogo desactualizado) se agrega, para que el guardado nunca pierda
       el dato. */
    function escribirValor(control, valor, etiqueta) {
        if (!control) return;
        const v = String(valor ?? '');
        if (!esSelect(control)) {
            control.value = v;
            return;
        }
        if (v && ![...control.options].some(o => String(o.value) === v)) {
            control.add(new Option(etiqueta || v, v, false, false));
        }
        control.value = v;
    }

    function crear(conf = {}) {
        const inpBuscar  = elemento(conf.buscar);
        const panel      = elemento(conf.panel);
        const selValor   = elemento(conf.valor);
        const selCartera = elemento(conf.cartera);
        const selPuesto  = elemento(conf.puesto);
        const inpCorreo  = elemento(conf.correo);
        const chips      = elemento(conf.chips);

        /* 'id' (por defecto) guarda IdUsuarioAsignado; 'nombre' guarda el
           nombre, que es lo que usan los formularios heredados. */
        const tipoValor = conf.tipoValor === 'nombre' ? 'nombre' : 'id';

        let elegida     = null;
        let puestoAuto  = null;
        let correoAuto  = null;

        /* ---------- búsqueda ---------- */
        function textoBuscable(p) {
            return normalizar([
                p?.Nombre,
                p?.Correo,
                ...(p?.Carteras || []).flatMap(c => [c.Cartera, c.Correo])
            ].filter(Boolean).join(' '));
        }

        function coincidencias(texto) {
            const q = normalizar(texto);
            const lista = q ? personas.filter(p => textoBuscable(p).includes(q)) : personas.slice();
            /* Quien empieza con lo escrito va primero: es lo que se busca al
               teclear. */
            return lista
                .sort((a, b) => {
                    const ia = q && normalizar(a.Nombre).startsWith(q) ? 0 : 1;
                    const ib = q && normalizar(b.Nombre).startsWith(q) ? 0 : 1;
                    return ia - ib || String(a.Nombre).localeCompare(String(b.Nombre), 'es');
                })
                .slice(0, MAX_COINCIDENCIAS);
        }

        function porClave(clave) {
            const v = String(clave ?? '').trim();
            if (!v) return null;
            return personas.find(p => String(p.Id) === v)
                || personas.find(p => normalizar(p.Nombre) === normalizar(v))
                || null;
        }

        /* ---------- panel de coincidencias ---------- */
        function ocultar() {
            if (!panel) return;
            panel.classList.add('oculto');
            inpBuscar?.setAttribute('aria-expanded', 'false');
        }

        function pintar() {
            if (!panel) return;
            const lista = coincidencias(inpBuscar?.value || '');
            if (!lista.length) {
                panel.innerHTML = '<li class="persona-vacia">Sin coincidencias. Revisa el catálogo <b>Usuarios asignados</b>.</li>';
            } else {
                panel.innerHTML = lista.map(p => {
                    const carteras = (p.Carteras || []).map(c => c.Cartera).filter(Boolean);
                    const detalle = [
                        carteras.length ? carteras.join(' · ') : 'Sin cartera registrada todavía',
                        p.Correo || ''
                    ].filter(Boolean).join(' — ');
                    return `<li class="persona-opcion" role="option" aria-selected="false"
                                data-clave="${escapar(p.Id ?? p.Nombre)}"
                                data-nombre="${escapar(p.Nombre)}">
                                <span class="persona-opcion-nombre">${escapar(p.Nombre)}</span>
                                <span class="persona-opcion-detalle">${escapar(detalle)}</span>
                            </li>`;
                }).join('');
            }
            panel.classList.remove('oculto');
            inpBuscar?.setAttribute('aria-expanded', 'true');
        }

        /* ---------- chips de cartera ---------- */
        function pintarChips(lista) {
            if (!chips) return;
            const suyas = Array.isArray(lista) ? lista : [];
            if (suyas.length < 2) {
                chips.innerHTML = '';
                chips.classList.add('oculto');
                return;
            }
            const actual = String(selCartera?.value ?? '');
            chips.innerHTML =
                `<span class="cartera-chips-etiqueta">Atiende ${suyas.length} carteras:</span>` +
                suyas.map(c => {
                    const activo = String(c.IdCartera) === actual;
                    return `<button type="button" class="cartera-chip${activo ? ' activo' : ''}"
                                data-id-cartera="${escapar(c.IdCartera)}">${escapar(c.Cartera)}</button>`;
                }).join('');
            chips.classList.remove('oculto');
        }

        /* ---------- autollenado ---------- */
        function asignarSelect(select, valor) {
            if (!select || valor == null) return false;
            const v = String(valor);
            if (![...select.options].some(o => String(o.value) === v)) return false;
            select.value = v;
            return true;
        }

        /* Puesto y correo sólo se sobrescriben si siguen con el valor que puso
           el autollenado (o vacíos): nunca se pisa una captura manual. */
        function aplicarCartera(cartera) {
            if (!cartera) return;
            asignarSelect(selCartera, cartera.IdCartera);

            if (cartera.IdPuesto != null && selPuesto) {
                if (!selPuesto.value || selPuesto.value === puestoAuto) {
                    if (asignarSelect(selPuesto, cartera.IdPuesto)) puestoAuto = selPuesto.value;
                }
            }
            if (cartera.Correo && inpCorreo) {
                const actual = String(inpCorreo.value || '').trim();
                if (!actual || actual === correoAuto) {
                    inpCorreo.value = cartera.Correo;
                    correoAuto = cartera.Correo;
                }
            }
            conf.alCambiarCartera?.(cartera);
        }

        function autollenar(persona) {
            const suyas = persona?.Carteras || [];
            pintarChips(suyas);
            const principal = suyas.find(c => c.Predeterminada) || suyas[0] || null;
            if (principal) aplicarCartera(principal);
            conf.alElegir?.(persona);
        }

        /* ---------- selección ---------- */
        function elegir(clave) {
            const texto = String(clave ?? '').trim();
            const encontrada = porClave(texto);
            elegida = encontrada || (texto ? { Id: null, Nombre: texto, Carteras: [] } : null);

            escribirValor(selValor, tipoValor === 'nombre'
                ? (elegida?.Nombre || '')
                : (elegida?.Id ?? ''), elegida?.Nombre);

            if (inpBuscar && inpBuscar.value !== (elegida?.Nombre || '')) {
                inpBuscar.value = elegida?.Nombre || '';
            }
            ocultar();
            autollenar(elegida);
            return elegida;
        }

        /* Fija la persona que ya venía guardada (alta, edición, carga). No
           autollena por defecto: en edición mandan los datos guardados. */
        function fijar(clave, opciones = {}) {
            const persona = porClave(clave);
            elegida = persona;
            /* Sin persona en el catálogo (todavía no cargó, o el valor viene
               del formulario) no se escribe la clave cruda salvo que el campo
               guarde nombres: mostrar un Id suelto confunde. */
            if (inpBuscar) {
                inpBuscar.value = persona?.Nombre
                    || (tipoValor === 'nombre' ? String(clave ?? '') : '');
            }
            if (opciones.autollenar && persona) autollenar(persona);
            else {
                pintarChips(opciones.carteras ?? persona?.Carteras ?? []);
                conf.alElegir?.(persona);
            }
            ocultar();
            return persona;
        }

        function limpiar() {
            elegida = null;
            puestoAuto = null;
            correoAuto = null;
            if (inpBuscar) inpBuscar.value = '';
            escribirValor(selValor, '', '');
            if (chips) {
                chips.innerHTML = '';
                chips.classList.add('oculto');
            }
            ocultar();
        }

        /* ---------- eventos ---------- */
        if (inpBuscar) {
            inpBuscar.addEventListener('input', () => {
                /* Si lo escrito ya no es la persona elegida se invalida la
                   selección hasta escoger una coincidencia: nunca se guarda
                   un nombre a medias. */
                const actual = String(selValor?.value ?? '');
                if (normalizar(inpBuscar.value) !== normalizar(actual)) {
                    escribirValor(selValor, '', '');
                    elegida = null;
                }
                pintar();
            });
            inpBuscar.addEventListener('focus', pintar);
            inpBuscar.addEventListener('keydown', e => {
                if (e.key === 'Escape') { ocultar(); return; }
                if (e.key !== 'Enter') return;
                /* Enter elige la primera coincidencia; nunca envía el
                   formulario. */
                e.preventDefault();
                const primera = panel?.querySelector('.persona-opcion');
                if (primera && !panel.classList.contains('oculto')) {
                    elegir(primera.getAttribute('data-clave'));
                } else if (inpBuscar.value.trim()) {
                    elegir(inpBuscar.value);
                }
            });
            global.document.addEventListener('click', e => {
                if (!panel || panel.classList.contains('oculto')) return;
                if (panel.contains(e.target) || e.target === inpBuscar) return;
                ocultar();
            });
        }

        panel?.addEventListener('click', e => {
            const opcion = e.target.closest('.persona-opcion');
            if (opcion) elegir(opcion.getAttribute('data-clave'));
        });

        chips?.addEventListener('click', e => {
            const chip = e.target.closest('.cartera-chip');
            if (!chip) return;
            const cartera = (elegida?.Carteras || [])
                .find(c => String(c.IdCartera) === chip.getAttribute('data-id-cartera'));
            if (!cartera) return;
            aplicarCartera(cartera);
            pintarChips(elegida?.Carteras || []);
        });

        return { fijar, limpiar, elegir, pintar, ocultar, persona: () => elegida };
    }

    global.BuscadorPersonas = { cargar, crear, personas: () => personas, normalizar, escapar };
})(window);
