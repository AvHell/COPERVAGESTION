const $ = (id) => document.getElementById(id);
const mapa = $('mapa');
const selectPiso = $('select-piso');
const dialogo = $('dialog-equipo');
const form = $('form-mantenimiento');
const Swal = window.Swal;

function permitirEscape(dialogo) {
    dialogo.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !dialogo.open) return;
        event.preventDefault();
        dialogo.close();
    });
}

permitirEscape(dialogo);
permitirEscape($('dialog-historial'));

let pisos = [];
let pisoActual = null;
let planoActual = null;
let registrosActuales = [];
let equipoSeleccionado = null;
let puedeRegistrar = false;
let puedeEditarFecha = false;
let idUsuarioSesion = null;

/* Los <dialog> abiertos con showModal() viven en la capa superior del navegador,
   así que un SweetAlert insertado en <body> queda SIEMPRE detrás de ellos.
   Para que el aviso se vea por encima del modal, se crea una capa <dialog>
   temporal (también en la capa superior) y ahí se monta el SweetAlert. */
let capaSwal = null;

function abrirCapaSwal() {
    if (!document.querySelector('dialog[open]')) return null;
    if (!capaSwal) {
        capaSwal = document.createElement('dialog');
        capaSwal.className = 'mt-swal-layer';
        capaSwal.setAttribute('aria-label', 'Aviso de mantenimientos');
        document.body.append(capaSwal);
    }
    if (!capaSwal.open) capaSwal.showModal();
    return capaSwal;
}

function cerrarCapaSwal() {
    if (!capaSwal) return;
    if (capaSwal.open) capaSwal.close();
    capaSwal.remove();
    capaSwal = null;
}

function mostrarMensaje(texto, error = false, detalle = '') {
    if (!texto) return;
    const capa = abrirCapaSwal();
    Swal.fire({
        toast: !error,
        position: error ? 'center' : 'bottom-end',
        icon: error ? 'error' : 'success',
        title: error ? 'No se pudo completar' : texto,
        text: error ? texto : detalle || undefined,
        showConfirmButton: error,
        confirmButtonText: 'Entendido',
        timer: error ? undefined : 3000,
        timerProgressBar: !error,
        customClass: {
            popup: error ? 'mt-swal-popup' : 'mt-toast',
            confirmButton: 'mt-swal-confirm'
        },
        ...(capa ? { target: capa } : {}),
        didClose: () => cerrarCapaSwal()
    });
}

function fechaLocal(fecha) {
    if (!fecha) return '';
    if (fecha instanceof Date) {
        return `${String(fecha.getDate()).padStart(2, '0')}/${String(fecha.getMonth() + 1).padStart(2, '0')}/${fecha.getFullYear()}`;
    }
    const isoDate = String(fecha).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoDate) return `${isoDate[3]}/${isoDate[2]}/${isoDate[1]}`;
    const date = new Date(fecha);
    if (Number.isNaN(date.getTime())) return String(fecha);
    return new Intl.DateTimeFormat('es-MX').format(date);
}

function fechaInputHoy() {
    const ahora = new Date();
    return `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
}

function crearBadge(value, badgeClass, color = 'BOTON', nestedClass = '') {
    const badge = document.createElement('span');
    badge.className = `badge-mantenimiento ${badgeClass}`;
    badge.dataset.color = String(color || 'BOTON').trim().toUpperCase();
    if (nestedClass) {
        const content = document.createElement('span');
        content.className = nestedClass;
        content.textContent = value || '—';
        badge.append(content);
    } else {
        badge.textContent = value || '—';
    }
    return badge;
}

function appendBadgeDetail(dl, label, value, badgeClass, color = 'BOTON', nestedClass = '') {
    const item = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    item.className = 'detalle-badge';
    term.textContent = label;
    description.append(crearBadge(value, badgeClass, color, nestedClass));
    item.append(term, description);
    dl.append(item);
}

function crearCelda(fila, columna, equipo, zonaLibre = null) {
    const celda = document.createElement('button');
    celda.type = 'button';
    celda.className = `celda${equipo ? '' : ' vacia'}`;
    celda.dataset.fila = String(fila);
    celda.dataset.columna = String(columna);
    if (equipo?.UltimoMantenimiento) celda.classList.add('con-mantenimiento');
    if (equipo?.UltimoMantenimiento && equipo.UltimoFueClonacion) celda.classList.add('ultimo-clonacion');
    /* Igual que el plano visual: la zona libre solo colorea celdas sin equipo. */
    const zonaLibreVisible = zonaLibre && !equipo ? zonaLibre : null;
    if (zonaLibreVisible) {
        celda.classList.add('celda-libre');
        if (/^#[0-9a-f]{6}$/i.test(String(zonaLibreVisible.Color || ''))) {
            celda.style.backgroundColor = zonaLibreVisible.Color;
        }
    }
    celda.setAttribute('aria-label', equipo
        ? `${equipo.Hostname}, cliente ${equipo.ClienteCodigo || 'sin código'}, IP ${equipo.IP || 'DHCP'}${equipo.UltimoMantenimiento ? ', mantenimiento registrado' : ''}${equipo.UltimoFueClonacion ? ', clonación realizada en el último mantenimiento' : ''}`
        : `${zonaLibreVisible ? `Zona libre ${zonaLibreVisible.Nombre}, ` : 'Celda vacía, '}fila ${fila}, columna ${columna}`);
    celda.title = equipo
        ? `${equipo.Hostname} · ${equipo.IP || 'DHCP'}${equipo.UltimoMantenimiento ? ` · Último mantenimiento: ${fechaLocal(equipo.UltimoMantenimiento)}` : ''}`
        : `${zonaLibreVisible ? `${zonaLibreVisible.Nombre} · ` : ''}Fila ${fila}, columna ${columna}`;
    if (equipo) {
        celda.dataset.rol = String(equipo.RolCodigo || '').toUpperCase();
        const hostname = document.createElement('span');
        hostname.className = 'hostname';
        hostname.textContent = equipo.Hostname || 'Sin hostname';
        const cliente = document.createElement('span');
        cliente.className = 'cliente badge-mantenimiento badge-cliente';
        cliente.dataset.color = String(equipo.ClienteCodigo || '').toUpperCase();
        cliente.dataset.colorKind = 'client';
        cliente.textContent = equipo.ClienteCodigo || 'Código no disponible';
        const ip = document.createElement('span');
        ip.className = 'ip';
        ip.textContent = equipo.IP || 'DHCP';
        celda.append(hostname, cliente, ip);

        if (equipo.UltimoMantenimiento) {
            const marca = document.createElement('span');
            marca.className = 'marca-mantenimiento';
            marca.textContent = 'REALIZADO';
            celda.append(marca);
        }
        if (equipo.UltimoMantenimiento) {
            const fecha = document.createElement('span');
            fecha.className = 'fecha-marca';
            fecha.textContent = fechaLocal(equipo.UltimoMantenimiento);
            celda.append(fecha);
        }

        celda.addEventListener('click', () => abrirEquipo(equipo, fila, columna));
    } else {
        if (!zonaLibreVisible) {
            const coordenada = document.createElement('span');
            coordenada.className = 'coordenada';
            coordenada.textContent = `${fila},${columna}`;
            celda.append(coordenada);
        }
        celda.disabled = true;
    }
    return celda;
}

/* =========================================================
   ETIQUETAS DE ZONA LIBRE (heredadas del plano visual)
   El mapa de mantenimientos comparte con el plano el criterio completo:
     · la caja es el RECTÁNGULO MÁXIMO formado solo por celdas marcadas, así la
       etiqueta nunca invade celdas ajenas (zonas en L, en cruz, tramos sueltos
       o huecos interiores);
     · el tamaño de letra es el guardado en PlanoZonasLibres.TamanioFuente y
       solo se reduce si no cabe en el espacio marcado; si está en automático se
       busca el mayor que quepa midiendo la etiqueta ya montada (sin coeficientes
       adivinados, con la tipografía real del mapa).
   ========================================================= */
const FUENTE_ZONA_MIN = 6;
const FUENTE_ZONA_MAX = 96;

/* Mismo criterio que el plano visual: sobre un color oscuro la etiqueta se
   escribe en blanco (y sin la sombra clara, que la emborronaría) para que el
   nombre se lea sobre cualquier color elegido en el plano. */
function colorTextoContraste(color) {
    const hex = String(color || '').trim().replace('#', '');
    const completo = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
    if (!/^[0-9a-f]{6}$/i.test(completo)) return '#1e293b';
    const r = parseInt(completo.substr(0, 2), 16);
    const g = parseInt(completo.substr(2, 2), 16);
    const b = parseInt(completo.substr(4, 2), 16);
    const luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminancia < 0.6 ? '#ffffff' : '#1e293b';
}

function cajaEtiquetaZona(celdas) {
    if (!celdas.length) return null;

    const marcadas = new Set(celdas.map(c => `${Number(c.fila)}:${Number(c.columna)}`));
    const filas = [...new Set(celdas.map(c => Number(c.fila)))].sort((a, b) => a - b);
    const columnas = [...new Set(celdas.map(c => Number(c.columna)))].sort((a, b) => a - b);
    const colMin = columnas[0];
    const colMax = columnas[columnas.length - 1];
    const anchoRango = colMax - colMin + 1;

    /* Se recorre el rango REAL de columnas (no compactado): un hueco entre
       celdas marcadas corta el rectángulo en lugar de unirlas. */
    const alturas = new Array(anchoRango).fill(0);
    let mejor = null;

    for (const fila of filas) {
        for (let i = 0; i < anchoRango; i++) {
            alturas[i] = marcadas.has(`${fila}:${colMin + i}`) ? alturas[i] + 1 : 0;
        }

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

/* Devuelve el tamaño final (px) de la etiqueta. `preferido` es el valor guardado
   en la base; con null se calcula automático para llenar el espacio. */
function ajustarFuenteZonaLibre(etiqueta, texto, preferido) {
    const estilo = getComputedStyle(etiqueta);
    /* El relleno de la etiqueta no es espacio útil: clientWidth/scrollWidth lo
       incluyen, así que se descuenta para medir solo el texto. */
    const padX = (parseFloat(estilo.paddingLeft) || 0) + (parseFloat(estilo.paddingRight) || 0);
    const padY = (parseFloat(estilo.paddingTop) || 0) + (parseFloat(estilo.paddingBottom) || 0);
    const disponibleAncho = Math.max(4, etiqueta.clientWidth - padX);
    const disponibleAlto = Math.max(4, etiqueta.clientHeight - padY);
    /* Interlineado relativo real del CSS (line-height 1.1 hoy), sin fijarlo aquí. */
    const ratioInterlinea = (parseFloat(estilo.lineHeight) / parseFloat(estilo.fontSize)) || 1.1;

    const palabras = String(texto?.textContent || etiqueta.textContent || '')
        .trim().split(/\s+/).filter(Boolean);
    /* Nombres de una sola palabra no se parten en varias líneas: quedarían
       cortados a mitad de letra. */
    const maxLineas = palabras.length > 1 ? 2 : 1;

    const guardado = Number(preferido);
    const pedido = Number.isFinite(guardado) && guardado > 0
        ? Math.min(FUENTE_ZONA_MAX, Math.max(FUENTE_ZONA_MIN, guardado))
        : null;
    /* En automático el techo es el tamaño que agotaría el alto disponible para
       las líneas permitidas (cota geométrica, sin coeficientes adivinados). */
    const techo = pedido ?? Math.min(FUENTE_ZONA_MAX,
        Math.max(FUENTE_ZONA_MIN, disponibleAlto / (maxLineas * ratioInterlinea)));

    /* Se mide el span del texto (no el contenedor flex): un texto centrado que
       desborda hacia arriba no siempre suma en scrollHeight, y ahí se colarían
       tamaños demasiado grandes. */
    const medida = texto || etiqueta;
    const cabe = px => {
        etiqueta.style.fontSize = `${px}px`;
        const altoTexto = medida.getBoundingClientRect().height;
        /* scrollWidth > clientWidth = una palabra no se parte y se sale a los
           lados; ese tamaño no sirve aunque el alto lo permita. */
        const anchoUtil = medida.clientWidth || disponibleAncho;
        if (medida.scrollWidth > anchoUtil + 1) return false;
        /* Alto real del texto contra el alto útil de la etiqueta (clientHeight del
           span es su propia altura: ahí no sirve de referencia). */
        if (altoTexto > disponibleAlto + 0.5) return false;
        const lineas = Math.max(1, Math.round(altoTexto / (px * ratioInterlinea)));
        return lineas <= maxLineas;
    };

    let bajo = FUENTE_ZONA_MIN;
    let altoRango = techo;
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

/* Posición calculada midiendo las celdas reales del mapa (no con medidas fijas)
   para que siempre cuadre con la cuadrícula, sea cual sea el tamaño de la
   ventana. */
function dibujarZonasLibres() {
    const contenedor = $('mapa-scroll');
    if (!contenedor) return;
    contenedor.querySelectorAll('.texto-zona-libre').forEach(elemento => elemento.remove());
    const zonas = planoActual?.zonasLibres || [];
    if (!zonas.length) return;

    const grupos = new Map();
    for (const zona of zonas) {
        const clave = `${zona.Nombre}||${zona.Color || ''}`;
        if (!grupos.has(clave)) {
            grupos.set(clave, { nombre: zona.Nombre || '', color: zona.Color, celdas: [], tamanioFuente: null });
        }
        const grupo = grupos.get(clave);
        /* PlanoZonasLibres.TamanioFuente: null = automático. */
        if (grupo.tamanioFuente == null && zona.TamanioFuente != null) {
            const guardado = Number(zona.TamanioFuente);
            if (Number.isFinite(guardado) && guardado > 0) grupo.tamanioFuente = guardado;
        }
        grupo.celdas.push({ fila: Number(zona.Fila), columna: Number(zona.Columna) });
    }

    const contenedorRect = contenedor.getBoundingClientRect();
    for (const grupo of grupos.values()) {
        const caja = cajaEtiquetaZona(grupo.celdas);
        if (!caja) continue;

        const celdaInicio = mapa.querySelector(
            `.celda[data-fila="${caja.filaMin}"][data-columna="${caja.columnaMin}"]`
        );
        const celdaFin = mapa.querySelector(
            `.celda[data-fila="${caja.filaMax}"][data-columna="${caja.columnaMax}"]`
        );
        if (!celdaInicio || !celdaFin) continue;

        const inicio = celdaInicio.getBoundingClientRect();
        const fin = celdaFin.getBoundingClientRect();

        const etiqueta = document.createElement('div');
        etiqueta.className = 'texto-zona-libre';
        etiqueta.dataset.zona = grupo.nombre;
        /* Sobre colores oscuros el texto va en blanco y sin la sombra clara. */
        const colorTexto = colorTextoContraste(grupo.color);
        etiqueta.style.color = colorTexto;
        if (colorTexto === '#ffffff') etiqueta.style.textShadow = 'none';
        etiqueta.style.left = `${inicio.left - contenedorRect.left - contenedor.clientLeft + contenedor.scrollLeft}px`;
        etiqueta.style.top = `${inicio.top - contenedorRect.top - contenedor.clientTop + contenedor.scrollTop}px`;
        etiqueta.style.width = `${fin.right - inicio.left}px`;
        etiqueta.style.height = `${fin.bottom - inicio.top}px`;

        /* El texto va en su propio span para poder medirlo con exactitud. */
        const textoEtiqueta = document.createElement('span');
        textoEtiqueta.className = 'texto-zona-libre__texto';
        textoEtiqueta.textContent = grupo.nombre;
        etiqueta.appendChild(textoEtiqueta);
        contenedor.append(etiqueta);

        /* Se mide ya montada en el documento: es la única forma de saber cuánto
           ocupa el texto con la tipografía real del mapa. */
        etiqueta.style.fontSize = `${ajustarFuenteZonaLibre(etiqueta, textoEtiqueta, grupo.tamanioFuente)}px`;
    }
}

function renderizarPlano() {
    /* Refresco en vivo: el mapa se redibuja conservando el desplazamiento de
       #mapa-scroll (y de la ventana), así registrar un mantenimiento no
       devuelve la vista al origen del piso. */
    if (window.Vivo && mapa) {
        window.Vivo.enVivo(mapa, pintarPlano);
        return;
    }
    pintarPlano();
}

function pintarPlano() {
    mapa.replaceChildren();
    if (!planoActual) {
        $('mapa-vacio').hidden = false;
        return;
    }

    $('mapa-vacio').hidden = true;
    $('titulo-piso').textContent = `${planoActual.Nombre} · ${planoActual.Filas} × ${planoActual.Columnas}`;
    mapa.style.gridTemplateColumns = `repeat(${planoActual.Columnas}, 112px)`;
    const equiposPorUbicacion = new Map(
        planoActual.equipos.map(e => [`${e.Fila}:${e.Columna}`, e])
    );
    const zonasPorCelda = new Map(
        (planoActual.zonasLibres || []).map(zl => [`${Number(zl.Fila)}:${Number(zl.Columna)}`, zl])
    );

    for (let fila = 1; fila <= planoActual.Filas; fila += 1) {
        for (let columna = 1; columna <= planoActual.Columnas; columna += 1) {
            mapa.append(crearCelda(
                fila,
                columna,
                equiposPorUbicacion.get(`${fila}:${columna}`),
                zonasPorCelda.get(`${fila}:${columna}`)
            ));
        }
    }

    dibujarZonasLibres();
}

function renderizarHistorial() {
    // Refresco en vivo: el repintado conserva el desplazamiento del historial.
    const cuerpoHistorial = $('historial-body');
    if (window.Vivo && cuerpoHistorial) {
        window.Vivo.enVivo(cuerpoHistorial, pintarHistorial);
        return;
    }
    pintarHistorial();
}

function pintarHistorial() {
    const body = $('historial-body');
    body.replaceChildren();
    $('contador-registros').textContent = String(registrosActuales.length);
    $('btn-ver-historial').setAttribute(
        'aria-label',
        `Abrir historial de ${registrosActuales.length} ${registrosActuales.length === 1 ? 'registro' : 'registros'}`
    );
    const consulta = normalizarTexto($('filtro-historial').value);
    const registrosFiltrados = registrosActuales.filter(registro => {
        if (!consulta) return true;
        const fechaCruda = registro.FechaMantenimiento instanceof Date
            ? registro.FechaMantenimiento.toISOString().slice(0, 10)
            : String(registro.FechaMantenimiento || '');
        const campos = [
            registro.Hostname,
            registro.IP,
            registro.Cliente,
            registro.ClienteCodigo,
            registro.Rol,
            registro.RolCodigo,
            registro.PisoNombre,
            registro.RealizadoPor,
            registro.Responsable,
            registro.NombreUsuario,
            registro.UsuarioNombre,
            registro.Observaciones,
            fechaLocal(registro.FechaMantenimiento),
            fechaCruda
        ];
        return campos.some(valor => normalizarTexto(valor).includes(consulta));
    });
    $('historial-resultados').textContent = `Mostrando ${registrosFiltrados.length} de ${registrosActuales.length} registros`;
    const historialVacio = $('historial-vacio');
    historialVacio.hidden = registrosFiltrados.length > 0;
    historialVacio.textContent = registrosActuales.length && consulta
        ? 'No hay resultados que coincidan con el filtro.'
        : 'No hay mantenimientos registrados para este piso.';

    for (const registro of registrosFiltrados) {
        const row = document.createElement('tr');
        const values = [
            { value: fechaLocal(registro.FechaMantenimiento) || '—', badge: 'badge-fecha', color: 'FECHA' },
            { value: registro.Hostname, badge: 'hostname-badge', color: registro.RolCodigo },
            { value: registro.IP || 'DHCP', badge: 'badge-ip' },
            { value: registro.Cliente, badge: 'badge-cliente', color: registro.ClienteCodigo, nested: 'nombre' },
            { value: registro.Rol, badge: 'rol-pill', color: registro.RolCodigo }
        ];
        for (const { value, badge, color, nested } of values) {
            const cell = document.createElement('td');
            cell.className = 'historial-badge-cell';
            const badgeElement = crearBadge(value, badge, color, nested);
            badgeElement.classList.add('historial-badge');
            cell.append(badgeElement);
            row.append(cell);
        }
        const ubicacion = document.createElement('td');
        ubicacion.className = 'historial-badge-cell';
        const badgeUbicacion = crearBadge(registro.PisoNombre, 'badge-ubicacion', 'UBICACION');
        badgeUbicacion.classList.add('historial-badge');
        ubicacion.append(badgeUbicacion);
        row.append(ubicacion);
        const responsable = document.createElement('td');
        responsable.textContent = registro.RealizadoPor || '—';
        row.append(responsable);
        const observaciones = document.createElement('td');
        observaciones.textContent = registro.Observaciones;
        row.append(observaciones);
        body.append(row);
    }
}

function normalizarTexto(valor) {
    return String(valor ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function abrirEquipo(equipo, fila, columna) {
    equipoSeleccionado = { ...equipo, Fila: fila, Columna: columna };
    $('equipo-titulo').textContent = equipo.Hostname || 'Equipo';
    const detalle = $('equipo-detalle');
    detalle.replaceChildren();
    appendBadgeDetail(detalle, 'Fecha', fechaLocal(equipo.UltimoMantenimiento) || 'Sin registro', 'badge-fecha', 'FECHA');
    appendBadgeDetail(detalle, 'Equipo', equipo.Hostname, 'hostname-badge', equipo.RolCodigo);
    appendBadgeDetail(detalle, 'IP', equipo.IP || 'DHCP', 'badge-ip');
    appendBadgeDetail(detalle, 'Cliente', equipo.Cliente || 'Cliente no disponible', 'badge-cliente', equipo.ClienteCodigo, 'nombre');
    appendBadgeDetail(detalle, 'Rol', equipo.Rol || 'Rol no disponible', 'rol-pill', equipo.RolCodigo);
    appendBadgeDetail(detalle, 'Ubicación', planoActual.Nombre, 'badge-ubicacion', 'UBICACION');

    const ultimo = $('ultimo-registro');
    ultimo.classList.toggle('clonado', Boolean(equipo.UltimoFueClonacion));
    if (equipo.UltimoMantenimiento) {
        const trabajo = equipo.UltimoFueClonacion ? 'Clonación' : 'Mantenimiento';
        ultimo.textContent = `Último ${trabajo.toLowerCase()} realizado por ${equipo.UltimoRealizadoPor || 'Responsable no disponible'}.`;
    } else {
        ultimo.textContent = 'Este equipo aún no tiene mantenimientos registrados.';
    }

    $('fecha-mantenimiento').value = fechaInputHoy();
    $('fecha-mantenimiento').max = puedeEditarFecha ? '' : fechaInputHoy();
    for (const option of $('usuario-realizo').options) {
        option.selected = Number(option.value) === idUsuarioSesion;
    }
    $('observaciones').value = '';
    $('btn-guardar').hidden = !puedeRegistrar;
    $('fecha-mantenimiento').disabled = !puedeEditarFecha;
    $('fecha-mantenimiento').readOnly = !puedeEditarFecha;
    $('usuario-realizo').disabled = !puedeRegistrar;
    $('observaciones').disabled = !puedeRegistrar;
    dialogo.showModal();
}

async function cargarPiso(idPiso) {
    mapa.replaceChildren();
    $('mapa-vacio').hidden = true;
    $('historial-body').replaceChildren();
    try {
        const [plano, registros] = await Promise.all([
            window.api.mantenimientos.obtenerPlano(idPiso),
            window.api.mantenimientos.listarRegistros(idPiso)
        ]);
        if (plano?.ok === false || registros?.ok === false) {
            const response = plano?.ok === false ? plano : registros;
            throw new Error(response.mensaje || 'No se pudo consultar la información.');
        }
        planoActual = plano;
        registrosActuales = registros || [];
        if (!planoActual) {
            mostrarMensaje('El piso no existe o está inactivo.', true);
            $('titulo-piso').textContent = 'Piso no disponible';
            $('mapa-vacio').hidden = false;
            $('mapa-vacio').textContent = 'No se encontró el piso seleccionado.';
            renderizarHistorial();
            return;
        }
        renderizarPlano();
        renderizarHistorial();
    } catch (error) {
        console.error('[Mantenimientos] Error cargando piso:', error);
        mostrarMensaje(`No se pudo cargar el plano o el historial. Verifica que la tabla Mantenimientos exista y vuelve a intentar. Detalle: ${error.message}`, true);
        $('mapa-vacio').hidden = false;
        $('mapa-vacio').textContent = 'No se pudo cargar el plano.';
    }
}

async function inicializar() {
    $('btn-volver').addEventListener('click', () => window.api.volverMenu());
    const mapaScroll = $('mapa-scroll');
    mapaScroll.addEventListener('wheel', event => {
        const puedeDesplazarVerticalmente = mapaScroll.scrollHeight > mapaScroll.clientHeight;
        const puedeDesplazarHorizontalmente = mapaScroll.scrollWidth > mapaScroll.clientWidth;
        if (!event.shiftKey && event.deltaX === 0 &&
            !puedeDesplazarVerticalmente && puedeDesplazarHorizontalmente) {
            mapaScroll.scrollLeft += event.deltaY;
            event.preventDefault();
        }
    }, { passive: false });
    $('btn-actualizar').addEventListener('click', () => cargarPiso(pisoActual));
    window.addEventListener('resize', () => {
        if (planoActual) dibujarZonasLibres();
    });
    $('btn-ver-historial').addEventListener('click', () => $('dialog-historial').showModal());
    $('btn-cerrar-historial').addEventListener('click', () => $('dialog-historial').close());
    $('filtro-historial').addEventListener('input', renderizarHistorial);
    $('dialog-historial').addEventListener('click', event => {
        if (event.target === $('dialog-historial')) $('dialog-historial').close();
    });
    $('btn-exportar-excel').addEventListener('click', async () => {
        const button = $('btn-exportar-excel');
        button.disabled = true;
        try {
            const result = await window.api.mantenimientos.exportarExcel(pisoActual);
            if (!result?.ok && result?.mensaje !== 'Cancelado') {
                mostrarMensaje(result?.mensaje || 'No se pudo exportar a Excel.', true);
                return;
            }
            if (result.ok) mostrarMensaje('Excel exportado', false, result.ruta ? `Guardado en: ${result.ruta}` : '');
        } catch (error) {
            console.error('[Mantenimientos] Error exportando Excel:', error);
            mostrarMensaje(`No se pudo exportar a Excel: ${error.message}`, true);
        } finally {
            button.disabled = false;
        }
    });
    selectPiso.addEventListener('change', async () => {
        pisoActual = Number(selectPiso.value);
        await cargarPiso(pisoActual);
    });
    $('usuario-realizo').addEventListener('change', event => {
        const seleccionados = [...event.target.selectedOptions];
        if (seleccionados.length <= 2) return;
        const opcionReciente = [...seleccionados].find(option => option.value === event.target.value);
        if (opcionReciente) opcionReciente.selected = false;
        mostrarMensaje('Puedes seleccionar como máximo dos personas por mantenimiento.', true);
    });
    $('btn-cerrar-dialogo').addEventListener('click', () => dialogo.close());
    $('btn-cancelar').addEventListener('click', () => dialogo.close());
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!equipoSeleccionado || !puedeRegistrar) return;
        const idUsuarios = [...$('usuario-realizo').selectedOptions]
            .map(option => Number(option.value))
            .filter(id => Number.isInteger(id) && id > 0);
        if (idUsuarios.length < 1 || idUsuarios.length > 2) {
            mostrarMensaje('Selecciona una o dos personas que realizaron el mantenimiento.', true);
            return;
        }
        if (!$('fecha-mantenimiento').value || !$('observaciones').value.trim()) {
            mostrarMensaje('Captura la fecha y las observaciones del mantenimiento.', true);
            return;
        }
        const save = $('btn-guardar');
        save.disabled = true;
        try {
            const result = await window.api.mantenimientos.crear({
                idEquipo: equipoSeleccionado.IdEquipo,
                idPiso: pisoActual,
                fila: equipoSeleccionado.Fila,
                columna: equipoSeleccionado.Columna,
                idUsuarios,
                fechaMantenimiento: $('fecha-mantenimiento').value,
                observaciones: $('observaciones').value
            });
            if (!result?.ok) {
                mostrarMensaje(result?.mensaje || 'No se pudo registrar el mantenimiento.', true);
                return;
            }
            dialogo.close();
            mostrarMensaje(result.mensaje || 'Mantenimiento registrado.');
            await cargarPiso(pisoActual);
        } catch (error) {
            console.error('[Mantenimientos] Error al guardar:', error);
            mostrarMensaje(`No se pudo registrar el mantenimiento: ${error.message}`, true);
        } finally {
            save.disabled = false;
        }
    });

    try {
        const [permisoRegistro, permisoFecha, usuarios, usuarioSesion] = await Promise.all([
            window.api.permisos.puedo('mantenimientos:crear'),
            window.api.permisos.puedo('mantenimientos:fecha:editar'),
            window.api.mantenimientos.listarUsuarios(),
            window.api.usuarioActual()
        ]);
        puedeRegistrar = permisoRegistro?.permitido === true;
        puedeEditarFecha = permisoFecha?.permitido === true;
        if (usuarios?.ok === false) throw new Error(usuarios.mensaje || 'No se pudieron cargar los usuarios.');
        const selectorUsuarios = $('usuario-realizo');
        selectorUsuarios.replaceChildren();
        for (const usuario of usuarios) {
            const option = document.createElement('option');
            option.value = usuario.IdUsuario;
            const nombre = `${usuario.Nombres || ''} ${usuario.Apellidos || ''}`.trim();
            option.textContent = nombre
                ? `${nombre} (${usuario.NombreUsuario})`
                : usuario.NombreUsuario;
            selectorUsuarios.append(option);
        }
        if (usuarioSesion?.IdUsuario) {
            idUsuarioSesion = Number(usuarioSesion.IdUsuario);
            const opcionSesion = [...selectorUsuarios.options].find(option => Number(option.value) === idUsuarioSesion);
            if (opcionSesion) opcionSesion.selected = true;
        }
        pisos = await window.api.mantenimientos.listarPisos();
        if (pisos?.ok === false) throw new Error(pisos.mensaje || 'No se pudieron cargar los pisos.');
        selectPiso.replaceChildren();
        for (const piso of pisos) {
            const option = document.createElement('option');
            option.value = piso.IdPiso;
            option.textContent = piso.Nombre;
            selectPiso.append(option);
        }
        if (!pisos.length) {
            mostrarMensaje('No hay pisos activos para mostrar.');
            $('mapa-vacio').hidden = false;
            return;
        }
        pisoActual = Number(pisos[0].IdPiso);
        selectPiso.value = String(pisoActual);
        await cargarPiso(pisoActual);
    } catch (error) {
        console.error('[Mantenimientos] Error inicializando módulo:', error);
        mostrarMensaje(`No se pudo iniciar el módulo de mantenimientos: ${error.message}`, true);
    }
}

inicializar();
