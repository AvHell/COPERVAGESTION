/* =========================================================================
   FIRMA DIGITAL DE LA RESPONSIVA · JavaScript de la página
   -------------------------------------------------------------------------
   JavaScript puro, sin librerías y sin código de servidor. Hace tres cosas:

     1. Lee el token de la liga y le pide la ficha a firma.aspx.
     2. Pinta los datos del equipo y el recuadro para firmar.
     3. Manda la firma (PNG en base64) a la misma página y muestra el
        resultado.

   La validación de verdad la hace el servidor. Aquí sólo se evita un viaje
   redondo inútil y se dan mensajes claros.
   ========================================================================= */
(function () {
    'use strict';

    /* ---------- ajustes ---------- */

    var ESPERA_MS = 20000;      /* tope de espera de cada petición */

    /* Ruta de la API, ABSOLUTA desde la raíz del sitio (empieza con "/").
       Todo se publica en la raíz del hosting: el .zip se descomprime ahí y
       queda /FirmaCelular.html, /css/, /js/ y /firma.aspx. Así esta página
       no depende de la carpeta desde donde se cargue.

       Si algún día mueves firma.aspx a otra carpeta, cambia SÓLO esta línea. */
    var SERVICIO = '/firma.aspx';

    /* ---------- elementos ---------- */
    var pantallaCargando = document.getElementById('fc-cargando');
    var pantallaError    = document.getElementById('fc-error');
    var errorTitulo      = document.getElementById('fc-error-titulo');
    var errorTexto       = document.getElementById('fc-error-texto');
    var errorDetalle     = document.getElementById('fc-error-detalle');
    var pantallaExito    = document.getElementById('fc-exito');
    var exitoTitulo      = document.getElementById('fc-exito-titulo');
    var exitoTexto       = document.getElementById('fc-exito-texto');
    var firmable         = document.getElementById('fc-firmable');

    var datos = {
        equipo:      document.getElementById('fc-equipo'),
        marcaModelo: document.getElementById('fc-marca-modelo'),
        linea:       document.getElementById('fc-linea'),
        compania:    document.getElementById('fc-compania'),
        responsable: document.getElementById('fc-responsable'),
        fecha:       document.getElementById('fc-fecha'),
        obs:         document.getElementById('fc-obs'),
        obsTexto:    document.getElementById('fc-obs-texto'),
        pdfCaja:     document.getElementById('fc-pdf-caja'),
        pdf:         document.getElementById('fc-pdf'),
        pdfSin:      document.getElementById('fc-pdf-sin')
    };

    var canvas  = document.getElementById('fc-canvas');
    var contexto = canvas ? canvas.getContext('2d') : null;
    var form    = document.getElementById('fc-form');
    var boton   = document.getElementById('fc-firmar');
    var nombre  = document.getElementById('fc-nombre');
    var correo  = document.getElementById('fc-correo');
    var notaNombre = document.getElementById('fc-nombre-nota');
    var notaCorreo = document.getElementById('fc-correo-nota');
    var acepto  = document.getElementById('fc-acepto');
    var limpiar = document.getElementById('fc-limpiar');
    var mensaje = document.getElementById('fc-msg');

    var hayTrazo = false;
    var dibujando = false;
    var puntoPrevio = null;
    var enviando = false;
    var ligado = false;
    var token = '';

    /* =====================================================================
       PANTALLAS
       ===================================================================== */

    function ocultar(elemento) {
        if (elemento) { elemento.classList.add('fc-oculto'); }
    }

    function mostrar(elemento) {
        if (elemento) { elemento.classList.remove('fc-oculto'); }
    }

    function irA(elemento) {
        ocultar(pantallaCargando);
        ocultar(pantallaError);
        ocultar(pantallaExito);
        ocultar(firmable);
        mostrar(elemento);
    }

    /* titulo/texto: lo que se ve. detalle: pista técnica, sólo si viene. */
    function pantallaDeError(titulo, texto, detalle) {
        irA(pantallaError);
        if (errorTitulo) { errorTitulo.textContent = titulo || 'No se puede continuar'; }
        if (errorTexto)  { errorTexto.textContent = texto || ''; }
        if (errorDetalle) {
            if (detalle) {
                errorDetalle.textContent = detalle;
                mostrar(errorDetalle);
            } else {
                errorDetalle.textContent = '';
                ocultar(errorDetalle);
            }
        }
    }

    function pantallaDeExito(titulo, texto) {
        irA(pantallaExito);
        if (exitoTitulo) { exitoTitulo.textContent = titulo || 'Firma registrada'; }
        if (exitoTexto)  { exitoTexto.textContent = texto || 'Ya puedes cerrar esta ventana.'; }
    }

    /* Mensaje dentro del formulario (no cambia de pantalla). */
    function avisar(texto) {
        if (!mensaje) { return; }
        mensaje.textContent = texto || '';
        mensaje.className = 'fc-msg' + (texto ? ' fc-msg-error' : '');
    }

    function textoODash(valor) {
        var limpio = (valor === null || valor === undefined) ? '' : String(valor);
        limpio = limpio.replace(/^\s+|\s+$/g, '');
        return limpio.length > 0 ? limpio : '\u2014';
    }

    /* =====================================================================
       LIGA
       ===================================================================== */

    /* Se acepta el GUID con o sin guiones; lo normaliza el servidor. */
    function leerToken() {
        var busqueda = String(window.location.search || '').replace(/^\?/, '');
        var partes = busqueda.split('&');
        for (var i = 0; i < partes.length; i++) {
            var trozo = partes[i].split('=');
            if (decodeURIComponent(trozo[0] || '') === 'token') {
                return decodeURIComponent((trozo[1] || '').replace(/\+/g, ' ')).replace(/^\s+|\s+$/g, '');
            }
        }
        return '';
    }

    /* =====================================================================
       PETICIONES
       ===================================================================== */

    function pedir(url, opciones) {
        if (!window.fetch) {
            return Promise.reject({ motivo: 'NAVEGADOR', mensaje:
                'Tu navegador es demasiado viejo para firmar. Actualízalo o usa Chrome.' });
        }

        var control = window.AbortController ? new AbortController() : null;
        var ajustes = opciones || {};
        if (control) { ajustes.signal = control.signal; }

        var reloj = setTimeout(function () {
            if (control) { control.abort(); }
        }, ESPERA_MS);

        return fetch(url, ajustes).then(function (respuesta) {
            clearTimeout(reloj);
            return respuesta.text().then(function (cuerpo) {
                var datosJson = null;
                try { datosJson = JSON.parse(cuerpo); } catch (e) { datosJson = null; }

                if (!datosJson) {
                    /* Llegó una página de error del hosting, no nuestro JSON.
                       El cuerpo NO se muestra nunca: puede traer la cadena de
                       conexión. El estado sí, porque es lo que dice si falta el
                       archivo (404) o si el hosting no lo ejecuta (500). */
                    throw sinRespuesta(respuesta.status);
                }
                if (!datosJson.ok) {
                    throw {
                        motivo: datosJson.motivo || 'ERROR',
                        mensaje: datosJson.mensaje || 'No se pudo completar la operación.',
                        detalle: datosJson.detalle || ''
                    };
                }
                return datosJson;
            });
        }).then(function (datosJson) {
            clearTimeout(reloj);
            return datosJson;
        }, function (fallo) {
            clearTimeout(reloj);
            if (fallo && fallo.motivo) { throw fallo; }
            if (fallo && fallo.name === 'AbortError') {
                throw { motivo: 'TIEMPO', mensaje:
                    'La conexión tardó demasiado. Revisa tu internet y vuelve a intentarlo.' };
            }
            throw { motivo: 'RED', mensaje:
                'No se pudo conectar con el servidor. Revisa tu internet y vuelve a intentarlo.' };
        });
    }

    function motivoDe(datosJson) {
        return (datosJson && datosJson.motivo) || 'ERROR';
    }

    /* Cuando el servidor contesta algo que no es nuestro JSON (una página de
       error del hosting) el mensaje cambia según el estado HTTP, porque cada
       caso se arregla distinto:
         404 → no hay ningún archivo en la ruta SERVICIO (mal escrita o no
               subida).
         5xx → el archivo está, pero la petición murió antes de llegar al
               código: casi siempre un Web.config subido a la raíz (tumba
               todo el sitio) o la aplicación ASP.NET del panel detenida.
       El handler contesta SIEMPRE JSON, incluso cuando falla, así que si no
       llega JSON es que no llegó a correr. Se deja de adivinar si el problema
       es la ruta o el hosting. */
    function sinRespuesta(status) {
        var codigo = Number(status) || 0;
        /* SERVICIO es absoluta desde la raíz del sitio, así que ya dice por sí
           sola dónde se buscó el handler: no hay que deducir la carpeta. */
        var sitio = String(window.location.protocol || 'https:') + '//'
            + String(window.location.host || '');

        if (codigo === 404) {
            return {
                motivo: 'SIN_ARCHIVO',
                mensaje: 'La página sí cargó, pero no hay ningún archivo en '
                    + sitio + SERVICIO + '. Revisa que firma.aspx esté subido a esa '
                    + 'ruta exacta, o corrige la constante SERVICIO de '
                    + 'js/firma-celular.js para que apunte donde sí está.',
                detalle: 'HTTP 404 · ' + sitio + SERVICIO
            };
        }
        if (codigo >= 500) {
            return {
                motivo: 'SIN_EJECUTAR',
                mensaje: 'El archivo está en ' + sitio + SERVICIO + ', pero el hosting '
                    + 'cortó la petición (HTTP ' + codigo + ') antes de ejecutarlo. Si el '
                    + 'sitio antes abría y dejó de hacerlo, borra el archivo Web.config de '
                    + 'la raíz del hosting: un Web.config mal puesto ahí tumba TODO el '
                    + 'sitio. Avisa al área de sistemas con este dato: HTTP ' + codigo
                    + ' al abrir ' + SERVICIO + '.',
                detalle: 'HTTP ' + codigo + ' · ' + sitio + SERVICIO
                    + ' · diagnóstico: ' + sitio + '/prueba.aspx y '
                    + sitio + SERVICIO + '?a=ping'
            };
        }
        return {
            motivo: 'SIN_RESPUESTA',
            mensaje: 'El servidor contestó HTTP ' + codigo + ' sin los datos esperados: '
                + SERVICIO + ' no respondió como debe. Avisa al área de sistemas con este '
                + 'dato: HTTP ' + codigo + ' en ' + SERVICIO + '.',
            detalle: 'HTTP ' + codigo + ' · ' + SERVICIO
        };
    }

    /* =====================================================================
       LIENZO DE LA FIRMA
       ===================================================================== */

    /* Alto del recuadro según el ancho disponible. El piso de 140 px evita
       que en un teléfono quede una franja donde no cabe nada; el techo de
       260 px evita que en un monitor grande el recuadro se vuelva enorme y el
       trazo se vea diminuto. La proporción es la misma para los dos. */
    function altoDe(anchoCss) {
        var alto = Math.round(anchoCss / 3.2);
        if (alto < 140) { alto = 140; }
        if (alto > 260) { alto = 260; }
        return alto;
    }

    function preparar() {
        if (!canvas || !contexto) { return; }

        /* clientWidth es el ancho ÚTIL del lienzo (sin el borde de 2 px del
           marco). Con él, TODO el dibujo se hace en píxeles CSS: una unidad
           del contexto = un píxel de lo que ve el usuario, en un teléfono, en
           un monitor o con el navegador zoomeado. El tamaño físico del
           canvas se multiplica por devicePixelRatio sólo para que la firma
           salga nítida en pantallas de alta densidad. */
        var anchoCss = Math.max(canvas.clientWidth || 0, 260);
        var altoCss = altoDe(anchoCss);
        var dpr = window.devicePixelRatio || 1;

        canvas.width = Math.round(anchoCss * dpr);
        canvas.height = Math.round(altoCss * dpr);
        canvas.style.height = altoCss + 'px';

        /* La escala de la pantalla entra AQUÍ, una sola vez. */
        contexto.setTransform(dpr, 0, 0, dpr, 0, 0);
        contexto.lineWidth = 2.6;
        contexto.lineCap = 'round';
        contexto.lineJoin = 'round';
        contexto.strokeStyle = '#111827';
        contexto.fillStyle = '#ffffff';
        contexto.fillRect(0, 0, anchoCss, altoCss);

        hayTrazo = false;
        puntoPrevio = null;
        dibujando = false;
    }

    function limpiarTodo() {
        if (!canvas || !contexto) { return; }
        contexto.save();
        contexto.setTransform(1, 0, 0, 1, 0, 0);
        contexto.clearRect(0, 0, canvas.width, canvas.height);
        contexto.fillStyle = '#ffffff';
        contexto.fillRect(0, 0, canvas.width, canvas.height);
        contexto.restore();
        hayTrazo = false;
        puntoPrevio = null;
        dibujando = false;
    }

    /* Punto del lienzo donde está el dedo, el lápiz o el ratón, EN PÍXELES CSS.
       ----------------------------------------------------------------------
       Aquí estaba el error que sólo se notaba en el celular: se multiplicaba
       la distancia al borde por devicePixelRatio. Como el contexto YA está
       escalado por dpr (ver preparar), en un teléfono (dpr 2 o 3) el trazo
       salía al doble o al triple de la distancia del dedo; en escritorio, con
       dpr 1, coincidía exacto y por eso "funcionaba perfecto". Ahora se
       descuenta el borde del marco (clientLeft/clientTop) y se queda en
       píxeles CSS: el mismo cálculo sirve para dedo, lápiz y ratón, con
       cualquier zoom y en cualquier pantalla. */
    function posicion(evento) {
        var caja = canvas.getBoundingClientRect();
        return {
            x: evento.clientX - caja.left - (canvas.clientLeft || 0),
            y: evento.clientY - caja.top - (canvas.clientTop || 0)
        };
    }

    function empezar(evento) {
        if (enviando || dibujando) { return; }

        /* Sólo el botón principal del ratón (el derecho abre el menú del
           navegador y no debe dejar trazo) y sólo el primer dedo: un segundo
           dedo en la pantalla no salta el trazo del primero. */
        if (typeof evento.button === 'number' && evento.button > 0) { return; }
        if (evento.isPrimary === false) { return; }

        evento.preventDefault();
        dibujando = true;
        puntoPrevio = posicion(evento);

        /* Un punto suelto (un clic) también cuenta como firma. */
        contexto.beginPath();
        contexto.arc(puntoPrevio.x, puntoPrevio.y, 1.3, 0, Math.PI * 2);
        contexto.fillStyle = '#111827';
        contexto.fill();
        hayTrazo = true;

        /* Capturar el puntero hace que el trazo siga aunque el ratón o el
           dedo salga del recuadro: sin esto, en escritorio la firma se
           cortaba en cuanto el cursor pasaba sobre el borde. */
        if (canvas.setPointerCapture && typeof evento.pointerId === 'number') {
            try { canvas.setPointerCapture(evento.pointerId); } catch (e) { /* sin soporte */ }
        }
    }

    function trazar(desde, hasta) {
        contexto.beginPath();
        contexto.moveTo(desde.x, desde.y);
        contexto.lineTo(hasta.x, hasta.y);
        contexto.stroke();
    }

    function mover(evento) {
        if (!dibujando || !puntoPrevio) { return; }
        evento.preventDefault();

        /* A 120 Hz, o al mover el ratón rápido, el navegador agrupa varios
           movimientos en uno solo. getCoalescedEvents devuelve todos y así el
           trazo sale continuo en vez de a saltos (se nota sobre todo con
           ratón en escritorio). */
        var puntos = [];
        if (typeof evento.getCoalescedEvents === 'function') {
            try {
                var agrupados = evento.getCoalescedEvents();
                for (var i = 0; i < agrupados.length; i++) { puntos.push(agrupados[i]); }
            } catch (e) { puntos = []; }
        }
        if (puntos.length === 0) { puntos.push(evento); }

        for (var j = 0; j < puntos.length; j++) {
            var punto = posicion(puntos[j]);
            trazar(puntoPrevio, punto);
            puntoPrevio = punto;
        }
        hayTrazo = true;
    }

    function terminar() {
        dibujando = false;
        puntoPrevio = null;
    }

    function engancharLienzo() {
        if (!canvas) { return; }

        if (window.PointerEvent) {
            /* PointerEvent cubre dedo, lápiz y ratón con el mismo código, así
               que escritorio y celular se comportan igual. */
            canvas.addEventListener('pointerdown', empezar);
            canvas.addEventListener('pointermove', mover);
            canvas.addEventListener('pointerup', terminar);
            canvas.addEventListener('pointercancel', terminar);

            /* Soltar se escucha también en la ventana: si el dedo o el ratón
               terminan fuera del recuadro, el trazo se cierra igual. Antes
               bastaba con salir del recuadro para que quedara "pegado" y
               siguiera dibujando al volver. */
            window.addEventListener('pointerup', terminar);
            window.addEventListener('pointercancel', terminar);
            window.addEventListener('blur', terminar);
        } else {
            /* Navegadores viejos (iOS anterior a 13): ratón y toque aparte. */
            canvas.addEventListener('mousedown', empezar);
            canvas.addEventListener('mousemove', mover);
            window.addEventListener('mousemove', mover);
            window.addEventListener('mouseup', terminar);

            canvas.addEventListener('touchstart', function (evento) {
                if (evento.touches.length === 1) {
                    empezar(evento.touches[0] || evento);
                }
            }, { passive: false });
            canvas.addEventListener('touchmove', function (evento) {
                if (evento.touches.length === 1) {
                    mover(evento.touches[0] || evento);
                }
            }, { passive: false });
            canvas.addEventListener('touchend', terminar);
            canvas.addEventListener('touchcancel', terminar);
        }

        /* Que el dedo no arrastre la página mientras se firma (en el celular)
           ni seleccione texto mientras se dibuja (en el escritorio). */
        canvas.style.touchAction = 'none';

        if (limpiar) {
            limpiar.addEventListener('click', function () {
                limpiarTodo();
                avisar('');
            });
        }

        /* Al girar el teléfono, al cambiar el zoom o al redimensionar la
           ventana en escritorio cambia el ancho: se recalcula el lienzo y se
           pide firmar de nuevo, en vez de mandar un trazo deformado. */
        var anchoPrevio = canvas.clientWidth;
        var dprPrevio = window.devicePixelRatio || 1;
        var reloj = null;
        window.addEventListener('resize', function () {
            if (reloj) { clearTimeout(reloj); }
            reloj = setTimeout(function () {
                if (!canvas) { return; }
                var ancho = canvas.clientWidth || 0;
                var dpr = window.devicePixelRatio || 1;
                if (Math.abs(ancho - anchoPrevio) < 8 && dpr === dprPrevio) { return; }
                anchoPrevio = ancho;
                dprPrevio = dpr;
                preparar();
                avisar('Se ajustó el recuadro: vuelve a firmar.');
            }, 220);
        });
    }

    /* =====================================================================
       FORMULARIO
       ===================================================================== */

    function correoValido(valor) {
        if (!valor) { return true; }
        return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor);
    }

    function valorDe(campo) {
        return campo && campo.value ? campo.value.replace(/^\s+|\s+$/g, '') : '';
    }

    /* Nombre y correo los pone el sistema, no quien firma.
       -----------------------------------------------------------------
       Si la solicitud ya trae el dato (viene de la base), el campo SE
       BLOQUEA: se marca readOnly, se estiliza como dato fijo y queda fuera
       del alcance del usuario, igual que en la app de escritorio. Si la base
       no lo tiene (Responsable sin capturar), el campo se deja editable para
       no dejar a nadie sin poder firmar, y la nota lo explica. */
    function fijarDato(campo, nota, valor, bloquear, textoSiFalta) {
        if (!campo) { return; }

        var limpio = (valor === null || valor === undefined) ? '' : String(valor);
        limpio = limpio.replace(/^\s+|\s+$/g, '');
        if (limpio.length > 0) { campo.value = limpio; }

        var fijo = bloquear && limpio.length > 0;
        campo.readOnly = fijo;
        if (fijo) {
            campo.setAttribute('readonly', 'readonly');
            campo.setAttribute('aria-readonly', 'true');
            campo.classList.add('fc-fijo');
        } else {
            campo.removeAttribute('readonly');
            campo.removeAttribute('aria-readonly');
            campo.classList.remove('fc-fijo');
            if (nota && textoSiFalta) {
                nota.textContent = textoSiFalta;
                nota.className = 'fc-hint';
            }
        }
    }

    function limpiarMensaje() {
        avisar('');
    }

    /* Devuelve true si todo está bien; si no, deja el aviso puesto. */
    function revisarFormulario() {
        var valorNombre = valorDe(nombre);
        var valorCorreo = valorDe(correo);

        if (valorNombre.length < 5) {
            avisar('Escribe tu nombre completo.');
            if (nombre) { nombre.focus(); }
            return false;
        }
        if (valorNombre.length > 200) {
            avisar('El nombre es demasiado largo (máximo 200 caracteres).');
            return false;
        }
        if (!correoValido(valorCorreo)) {
            avisar('El correo electrónico no tiene un formato válido.');
            if (correo) { correo.focus(); }
            return false;
        }
        if (acepto && !acepto.checked) {
            avisar('Marca la casilla de aceptación antes de firmar.');
            acepto.focus();
            return false;
        }
        if (!hayTrazo) {
            avisar('Falta tu firma: dibújala en el recuadro.');
            if (canvas) { canvas.focus(); }
            return false;
        }
        return true;
    }

    /* Convierte el lienzo en un PNG con fondo TRANSPARENTE y recortado justo al
       trazo.
       ---------------------------------------------------------------------
       El recuadro se pinta con fondo blanco para que se vea como una hoja.
       Si ese PNG se guarda tal cual, al estamparlo en la responsiva tapa con
       un rectángulo blanco la línea de firma del documento y además deja el
       trazo pequeño: el marco del PDF es apaisado y la imagen completa (que
       incluye todo el aire del recuadro) se escala por la altura.

       Aquí se busca el rectángulo que ocupa la tinta, se copia a un lienzo
       del tamaño justo y el blanco se vuelve transparente. El resultado se
       apoya sobre la línea del PDF sin taparla y se escala al marco.

       Sin tinta devuelve cadena vacía: una firma en blanco no se manda. */
    function trazoActual() {
        if (!canvas || !contexto) { return ''; }
        try {
            var ancho = canvas.width;
            var alto = canvas.height;
            var origen = contexto.getImageData(0, 0, ancho, alto).data;
            var minX = ancho, minY = alto, maxX = -1, maxY = -1;

            /* Es tinta cualquier píxel que no sea blanco (o casi blanco): el
               lienzo nace blanco y el trazo es gris muy oscuro. */
            for (var y = 0; y < alto; y++) {
                var fila = y * ancho * 4;
                for (var x = 0; x < ancho; x++) {
                    var p = fila + x * 4;
                    if (origen[p] > 235 && origen[p + 1] > 235 && origen[p + 2] > 235) { continue; }
                    if (x < minX) { minX = x; }
                    if (x > maxX) { maxX = x; }
                    if (y < minY) { minY = y; }
                    if (y > maxY) { maxY = y; }
                }
            }
            if (maxX < 0 || maxY < 0) { return ''; }

            /* Un respiro de 6 px para que el trazo no quede pegado al borde. */
            var margen = 6;
            minX = Math.max(0, minX - margen);
            minY = Math.max(0, minY - margen);
            maxX = Math.min(ancho - 1, maxX + margen);
            maxY = Math.min(alto - 1, maxY + margen);

            var copia = document.createElement('canvas');
            copia.width = maxX - minX + 1;
            copia.height = maxY - minY + 1;
            var ctxCopia = copia.getContext('2d');
            ctxCopia.drawImage(canvas, minX, minY, copia.width, copia.height,
                0, 0, copia.width, copia.height);

            /* Blanco → transparente. El trazo se pintó con #111827 sobre
               blanco: la claridad de cada píxel dice qué tanto blanco tiene y
               ese tanto se convierte en transparencia. Así el borde del trazo
               queda suave en lugar de escalonado. */
            var limpio = ctxCopia.getImageData(0, 0, copia.width, copia.height);
            var d = limpio.data;
            for (var i = 0; i < d.length; i += 4) {
                var claridad = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
                if (claridad >= 244) {
                    d[i + 3] = 0;
                } else {
                    d[i] = 17;
                    d[i + 1] = 24;
                    d[i + 2] = 39;
                    d[i + 3] = Math.min(255, Math.round((255 - claridad) * 255 / 238));
                }
            }
            ctxCopia.putImageData(limpio, 0, 0);
            return copia.toDataURL('image/png');
        } catch (e) {
            /* Navegador sin permiso para leer el lienzo (no debería pasar: la
               página lo pinta ella misma): se manda tal cual. */
            try { return canvas.toDataURL('image/png'); } catch (e2) { return ''; }
        }
    }

    function enviar() {
        if (enviando) { return; }

        var trazo = trazoActual();
        /* 1200 y no 2000: el PNG viaja recortado al trazo y transparente, así
           que una firma corta ocupa menos texto que antes sin estar vacía. La
           prueba real de que hay firma ya la hizo revisarFormulario(). */
        if (!trazo || trazo.length < 1200) {
            avisar('No se pudo leer la firma. Borra el recuadro y vuelve a firmar.');
            return;
        }

        enviando = true;
        if (boton) {
            boton.disabled = true;
            boton.textContent = 'Guardando la firma…';
        }
        avisar('');

        var cuerpo = 'token=' + encodeURIComponent(token)
            + '&nombre=' + encodeURIComponent(valorDe(nombre))
            + '&correo=' + encodeURIComponent(valorDe(correo))
            + '&acepto=1'
            + '&firma=' + encodeURIComponent(trazo);

        /* El token va en DOS lugares a propósito: en la liga (?token=) y en el
           cuerpo del formulario. Con uno basta, pero así el envío funciona
           tanto con esta versión de firma.aspx como con una anterior que sólo
           miraba la liga. Nunca se manda en la URL nada más. */
        pedir(SERVICIO + '?token=' + encodeURIComponent(token), {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body: cuerpo
        }).then(function (datosJson) {
            pantallaDeExito(datosJson.titulo || 'Firma registrada', datosJson.mensaje || '');
        }, function (fallo) {
            enviando = false;
            if (boton) {
                boton.disabled = false;
                boton.textContent = 'Firmar responsiva';
            }
            /* Lo que no se arregla reintentando merece su propia pantalla. */
            var motivo = motivoDe(fallo);
            if (motivo === 'YA_FIRMADA' || motivo === 'CANCELADA'
                || motivo === 'EXPIRADA' || motivo === 'NO_EXISTE'
                || motivo === 'SIN_ARCHIVO' || motivo === 'SIN_EJECUTAR') {
                pantallaDeError(tituloDe(motivo), fallo.mensaje, fallo.detalle);
                return;
            }
            avisar(fallo.mensaje || 'No se pudo guardar la firma. Inténtalo de nuevo.');
        });
    }

    function engancharFormulario() {
        if (!form || ligado) { return; }
        ligado = true;

        /* El envío normal del navegador nunca se usa: lo hace fetch. */
        form.addEventListener('submit', function (evento) {
            evento.preventDefault();
            if (enviando) { return; }
            if (!revisarFormulario()) { return; }
            enviar();
        });

        [nombre, correo, acepto].forEach(function (campo) {
            if (!campo) { return; }
            campo.addEventListener('input', limpiarMensaje);
            campo.addEventListener('change', limpiarMensaje);
        });
    }

    /* =====================================================================
       PINTADO DE LA FICHA
       ===================================================================== */

    function tituloDe(motivo) {
        if (motivo === 'YA_FIRMADA') { return 'Ya está firmada'; }
        if (motivo === 'CANCELADA')  { return 'Esta liga ya no sirve'; }
        if (motivo === 'EXPIRADA')   { return 'Esta liga ya no sirve'; }
        if (motivo === 'NO_EXISTE')  { return 'Liga no válida'; }
        if (motivo === 'TOKEN_INVALIDO') { return 'Liga no válida'; }
        if (motivo === 'SIN_CONFIGURAR') { return 'Falta configurar la página'; }
        if (motivo === 'SIN_ARCHIVO')    { return 'Falta subir un archivo'; }
        if (motivo === 'SIN_EJECUTAR')   { return 'El hosting no puede ejecutarlo'; }
        if (motivo === 'SIN_RESPUESTA')  { return 'El servidor no responde'; }
        return 'No se puede continuar';
    }

    function pintarFicha(datosJson) {
        if (datos.equipo)      { datos.equipo.textContent = textoODash(datosJson.equipo); }
        if (datos.marcaModelo) { datos.marcaModelo.textContent = textoODash(datosJson.marcaModelo); }
        if (datos.linea)       { datos.linea.textContent = textoODash(datosJson.linea); }
        if (datos.compania)    { datos.compania.textContent = textoODash(datosJson.compania); }
        if (datos.responsable) { datos.responsable.textContent = textoODash(datosJson.responsable); }
        if (datos.fecha)       { datos.fecha.textContent = textoODash(datosJson.fechaSolicitud); }

        var observaciones = textoODash(datosJson.observaciones);
        if (datos.obs && datos.obsTexto) {
            if (observaciones === '\u2014') {
                datos.obsTexto.textContent = '';
                ocultar(datos.obs);
            } else {
                datos.obsTexto.textContent = observaciones;
                mostrar(datos.obs);
            }
        }

        if (datosJson.tienePdf && datosJson.pdf) {
            if (datos.pdf) { datos.pdf.href = datosJson.pdf; }
            mostrar(datos.pdfCaja);
            ocultar(datos.pdfSin);
        } else {
            ocultar(datos.pdfCaja);
            mostrar(datos.pdfSin);
        }

        /* Datos del responsable: los manda el servidor y aquí se BLOQUEAN.
           Si el servidor no los marca como fijos (versión vieja de
           firma.aspx), se asume que sí lo son: es el lado seguro. */
        fijarDato(nombre, notaNombre, datosJson.nombreSugerido,
            datosJson.nombreFijo !== false,
            'La solicitud no trae el nombre del responsable: escríbelo como '
            + 'aparece en tu identificación.');
        fijarDato(correo, notaCorreo, datosJson.correoSugerido,
            datosJson.correoFijo !== false,
            'La solicitud no trae correo registrado: escríbelo para que te '
            + 'llegue copia de la responsiva.');

        irA(firmable);

        /* El lienzo se mide cuando ya es visible: oculto mide 0. */
        preparar();
        engancharLienzo();
        engancharFormulario();
    }

    /* =====================================================================
       ARRANQUE
       ===================================================================== */

    token = leerToken();

    if (!token) {
        pantallaDeError('Liga no válida',
            'La liga no es válida o está incompleta. Pide a la persona que te la '
            + 'compartió que la genere de nuevo desde el sistema de celulares.', '');
        return;
    }

    if (!canvas || !contexto) {
        pantallaDeError('Falta la firma',
            'Este navegador no puede dibujar el recuadro de la firma. '
            + 'Actualízalo o abre la liga en Chrome.', '');
        return;
    }

    pedir(SERVICIO + '?token=' + encodeURIComponent(token), { method: 'GET' })
        .then(pintarFicha, function (fallo) {
            pantallaDeError(tituloDe(motivoDe(fallo)),
                fallo.mensaje || 'No se pudo cargar la solicitud.',
                fallo.detalle || '');
        });
})();
