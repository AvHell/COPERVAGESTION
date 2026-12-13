/* =========================================================================
   FIRMA DIGITAL DE LA RESPONSIVA · JavaScript de la página del teléfono
   -------------------------------------------------------------------------
   Qué hace, en orden:
     1. Lee el token de la liga (?token=...).
     2. Pide la ficha del equipo a firma.aspx.
     3. Pinta los datos y deja escribir las observaciones.
     4. Manda el CONSENTIMIENTO (no un dibujo) a firma.aspx.
     5. Pinta el folio y el código QR de la constancia.

   LA FIRMA YA NO ES UN TRAZO
   --------------------------
   Antes se dibujaba con el dedo y se mandaba un PNG. Ahora la firma es el
   consentimiento: el servidor devuelve un folio y el texto del QR
   (firma.aspx?a=ver&token=...), y este archivo sólo lo dibuja en un <canvas>
   con /js/qr.js. Si qr.js no carga, la constancia se sigue mostrando con su
   liga: el QR es un atajo, no un requisito.

   Nada de aquí valida de verdad: el servidor vuelve a revisar el token, la
   expiración, el estado y el nombre. Este archivo sólo evita viajes inútiles y
   explica los errores en español claro.
   ========================================================================= */
(function () {
    'use strict';

    /* Endpoint. Ruta absoluta desde la raíz del sitio. */
    var SERVICIO = '/firma.aspx';

    /* Corte de espera de la red. Si no contesta en este tiempo, se avisa. */
    var ESPERA_MS = 20000;

    /* Tope de las observaciones. El servidor aplica el mismo (LIMITE_OBSERVACIONES
       en firma.aspx) y además recorta; aquí es sólo para no mandar de más. */
    var LIMITE_OBSERVACIONES = 600;

    var MAX_OBSERVACIONES = LIMITE_OBSERVACIONES;

    /* ------------------------------ elementos ------------------------------ */
    var pantallaCargando = document.getElementById('fc-cargando');
    var pantallaError    = document.getElementById('fc-error');
    var pantallaExito    = document.getElementById('fc-exito');
    var pantallaFirmable = document.getElementById('fc-firmable');

    var errorTitulo  = document.getElementById('fc-error-titulo');
    var errorTexto   = document.getElementById('fc-error-texto');
    var errorDetalle = document.getElementById('fc-error-detalle');

    var exitoTitulo = document.getElementById('fc-exito-titulo');
    var exitoTexto  = document.getElementById('fc-exito-texto');

    var cajaConstancia  = document.getElementById('fc-constancia-caja');
    var canvasQr        = document.getElementById('fc-qr');
    var textoFolio      = document.getElementById('fc-folio');
    var enlaceConstancia = document.getElementById('fc-constancia');
    var avisoConstancia = document.getElementById('fc-constancia-aviso');

    var campoEquipo      = document.getElementById('fc-equipo');
    var campoMarcaModelo = document.getElementById('fc-marca-modelo');
    var campoLinea       = document.getElementById('fc-linea');
    var campoCompania    = document.getElementById('fc-compania');
    var campoResponsable = document.getElementById('fc-responsable');
    var campoFecha       = document.getElementById('fc-fecha');
    var cajaPdf          = document.getElementById('fc-pdf-caja');
    var enlacePdf        = document.getElementById('fc-pdf');
    var avisoSinPdf      = document.getElementById('fc-pdf-sin');
    var parrafoObs       = document.getElementById('fc-obs');
    var textoObs         = document.getElementById('fc-obs-texto');

    var formulario       = document.getElementById('fc-form');
    var campoNombre      = document.getElementById('fc-nombre');
    var campoCorreo      = document.getElementById('fc-correo');
    var campoAcepto      = document.getElementById('fc-acepto');
    var campoObservaciones = document.getElementById('fc-observaciones');
    var notaObservaciones = document.getElementById('fc-observaciones-nota');
    var mensaje          = document.getElementById('fc-msg');
    var boton            = document.getElementById('fc-firmar');

    /* Corta el doble envío: al primer clic el botón se desactiva y ya no se
       vuelve a mandar nada (el servidor también lo impide, pero así no se
       duplica la petición desde un teléfono con mala señal). */
    var enviando = false;

    /* ============================ utilidades ============================ */

    function ocultar(elemento) {
        if (elemento) { elemento.classList.add('fc-oculto'); }
    }

    function mostrar(elemento) {
        if (elemento) { elemento.classList.remove('fc-oculto'); }
    }

    /* Muestra una sola de las tres pantallas grandes. */
    function irA(pantalla) {
        ocultar(pantallaCargando);
        ocultar(pantallaError);
        ocultar(pantallaExito);
        ocultar(pantallaFirmable);
        mostrar(pantalla);
    }

    function avisar(elemento, texto) {
        if (!elemento) { return; }
        elemento.textContent = texto || '';
        if (texto) { mostrar(elemento); } else { ocultar(elemento); }
    }

    function textoODash(valor) {
        var limpio = (valor === null || valor === undefined) ? '' : String(valor).trim();
        return limpio.length ? limpio : '—';
    }

    /* Une dos pedazos ("Samsung" + "Galaxy A54") sin dejar "/" colgado cuando
       falta uno de los dos. */
    function unir(parteA, parteB, separador) {
        var a = (parteA === null || parteA === undefined) ? '' : String(parteA).trim();
        var b = (parteB === null || parteB === undefined) ? '' : String(parteB).trim();
        if (a && b) { return a + separador + b; }
        return a || b;
    }

    /* Primer valor NO vacío de una lista de posibles nombres de campo.
       El servidor (firma.aspx) y esta página se escribieron en momentos
       distintos, así que se aceptan los dos nombres: el actual de la API
       ("marcaModelo", "nombreSugerido", …) y el nombre viejo, por si algún día
       se sirve una versión anterior del .aspx. Antes se leía SÓLO el viejo, así
       que la ficha salía con "—" aunque el servidor mandara el dato. */
    function valorDe(datos, nombres) {
        if (!datos) { return ''; }
        for (var i = 0; i < nombres.length; i++) {
            var valor = datos[nombres[i]];
            if (valor !== null && valor !== undefined && String(valor).trim() !== '') {
                return String(valor).trim();
            }
        }
        return '';
    }

    function leerToken() {
        try {
            var busqueda = window.location.search || '';
            if (busqueda.charAt(0) === '?') { busqueda = busqueda.substring(1); }
            var partes = busqueda.split('&');
            for (var i = 0; i < partes.length; i++) {
                var trozo = partes[i].split('=');
                if (decodeURIComponent(trozo[0] || '') === 'token') {
                    return decodeURIComponent((trozo[1] || '').replace(/\+/g, ' ')).trim();
                }
            }
        } catch (e) { /* liga mal formada: se trata como sin token */ }
        return '';
    }

    /* ========================= pantallas de error ========================= */

    /* Cada código del servidor con su explicación. Si llega uno desconocido se
       usa el mensaje del servidor tal cual. */
    var EXPLICACION = {
        SIN_TOKEN:      { titulo: 'Falta el token en la liga',
                          texto: 'Abre la liga completa que te compartieron; debe terminar en ?token=…' },
        NO_EXISTE:      { titulo: 'La liga no es válida',
                          texto: 'No encontramos esta solicitud. Puede que la liga esté incompleta o que el registro haya cambiado.' },
        EXPIRADA:       { titulo: 'La liga ya venció',
                          texto: 'La liga de firma caducó. Pide al área de sistemas que te manden una nueva.' },
        CANCELADA:      { titulo: 'La solicitud fue cancelada',
                          texto: 'Esta solicitud ya no se puede firmar. Contacta al área de sistemas.' },
        YA_FIRMADA:     { titulo: 'Ya estaba firmada',
                          texto: 'Esta responsiva ya se firmó antes. No hace falta firmarla otra vez.' },
        SIN_NOMBRE:     { titulo: 'Falta tu nombre',
                          texto: 'Escribe tu nombre completo tal como aparece en tu identificación.' },
        SIN_CORREO:     { titulo: 'Falta tu correo',
                          texto: 'Escribe un correo electrónico válido; ahí te llegará la copia.' },
        SIN_ACEPTO:     { titulo: 'Falta tu aceptación',
                          texto: 'Marca la casilla de aceptación para poder firmar la responsiva.' },
        METODO:         { titulo: 'La página se abrió mal',
                          texto: 'Abre la liga otra vez desde el principio y vuelve a intentarlo.' },
        SERVIDOR:       { titulo: 'El servidor no respondió',
                          texto: 'No se pudo guardar la firma. Revisa tu conexión y vuelve a intentarlo.' },
        RED:            { titulo: 'Sin conexión',
                          texto: 'No se pudo contactar al servidor. Revisa tu red y vuelve a intentarlo.' }
    };

    function pantallaDeError(codigo, mensajeDelServidor, detalle) {
        var clave = String(codigo || '').toUpperCase();
        var conocido = EXPLICACION[clave] || null;
        var titulo = conocido ? conocido.titulo : 'No se pudo continuar';
        var texto = (mensajeDelServidor && String(mensajeDelServidor).trim())
                  || (conocido ? conocido.texto : ''
                  || 'Ocurrió un problema al abrir la solicitud.');

        errorTitulo.textContent = titulo;
        errorTexto.textContent = texto;
        avisar(errorDetalle, detalle || '');
        irA(pantallaError);
    }

    /* ============================ red ============================ */

    /* Envuelve fetch con corte de tiempo: sin esto, con mala señal la página se
       queda "cargando" para siempre. */
    function pedir(url, opciones) {
        var control = null;
        try { control = new AbortController(); } catch (e) { control = null; }

        var opcionesFinales = opciones || {};
        if (control) { opcionesFinales.signal = control.signal; }

        var temporizador = setTimeout(function () {
            if (control) { control.abort(); }
        }, ESPERA_MS);

        return fetch(url, opcionesFinales).then(function (respuesta) {
            clearTimeout(temporizador);
            return respuesta.text().then(function (cuerpo) {
                var datos = null;
                /* Se quitan BOM y espacios ANTES de parsear. El servidor manda
                   ASCII puro, pero si algún día se le pega un carácter invisible
                   (un BOM de más, un salto), JSON.parse truena y la persona ve
                   "respuesta inesperada" sobre un JSON que se ve perfecto. */
                var limpio = String(cuerpo || '')
                    .replace(/^\uFEFF+/, '')
                    .replace(/\uFEFF+$/, '')
                    .trim();
                try { datos = limpio ? JSON.parse(limpio) : null; }
                catch (e) { datos = null; }

                if (!datos) {
                    /* Respuesta no-JSON: casi siempre un error de compilación
                       del hosting o una página de error del servidor. */
                    var crudo = String(cuerpo || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
                    throw {
                        codigo: 'SERVIDOR',
                        mensaje: 'El servidor devolvió una respuesta inesperada.',
                        detalle: crudo.slice(0, 300)
                    };
                }
                return { estado: respuesta.status, datos: datos };
            });
        }, function (errorDeRed) {
            clearTimeout(temporizador);
            var abortado = errorDeRed && (errorDeRed.name === 'AbortError');
            throw {
                codigo: 'RED',
                mensaje: abortado
                    ? 'El servidor tardó demasiado en contestar. Revisa tu conexión y vuelve a intentarlo.'
                    : 'No se pudo contactar al servidor. Revisa tu conexión y vuelve a intentarlo.',
                detalle: ''
            };
        });
    }

    /* ======================= pintar la ficha ======================= */

    function pintarFicha(datos) {
        if (!datos) { return; }

        campoEquipo.textContent      = textoODash(datos.equipo);
        campoMarcaModelo.textContent = textoODash(
            valorDe(datos, ['marcaModelo']) || unir(datos.marca, datos.modelo, ' · '));
        campoLinea.textContent       = textoODash(valorDe(datos, ['linea', 'lineaPrincipal']));
        campoCompania.textContent    = textoODash(datos.compania);
        campoResponsable.textContent = textoODash(datos.responsable);
        campoFecha.textContent       = textoODash(valorDe(datos, ['fechaSolicitud', 'solicitud']));

        /* Observaciones que el área de sistemas dejó escritas al solicitar la
           firma (distintas de las que escribe quien firma). */
        var notaSistema = (datos.observaciones === null || datos.observaciones === undefined)
            ? '' : String(datos.observaciones).trim();
        if (notaSistema) {
            if (textoObs) { textoObs.textContent = notaSistema; }
            mostrar(parrafoObs);
        } else {
            ocultar(parrafoObs);
        }

        /* PDF: se usa la liga que manda el servidor (datos.pdf) y, si no viene,
           se arma con el token. */
        var token = leerToken();
        var ligaPdf = valorDe(datos, ['pdf']);
        if (!ligaPdf && token) {
            ligaPdf = SERVICIO + '?a=pdf&token=' + encodeURIComponent(token);
        }
        if (ligaPdf) {
            if (enlacePdf) { enlacePdf.href = ligaPdf; }
            mostrar(cajaPdf);
            ocultar(avisoSinPdf);
        } else {
            ocultar(cajaPdf);
            mostrar(avisoSinPdf);
        }

        /* Nombre y correo: llegan de la base y son de sólo lectura. Sólo se
           liberan si la solicitud NO trae el dato (equipo viejo o persona sin
           correo capturado); si no, el documento podría quedar a nombre de
           otra persona. */
        if (campoNombre) {
            campoNombre.value = valorDe(datos, ['nombreSugerido', 'nombre']);
            /* Manda el dato de la base; sólo se libera si viene vacío o si el
               servidor dice explícitamente que no está fijo (nombreFijo:false). */
            if (!campoNombre.value.trim() || datos.nombreFijo === false) {
                liberar(campoNombre, 'fc-nombre-nota');
            } else {
                bloquear(campoNombre, 'fc-nombre-nota');
            }
        }
        if (campoCorreo) {
            campoCorreo.value = valorDe(datos, ['correoSugerido', 'correo']);
            if (!campoCorreo.value.trim() || datos.correoFijo === false) {
                liberar(campoCorreo, 'fc-correo-nota');
            } else {
                bloquear(campoCorreo, 'fc-correo-nota');
            }
        }

        /* Tope de observaciones: manda el servidor, para no tener dos números. */
        var limite = parseInt(datos.limiteObservaciones, 10);
        if (!isNaN(limite) && limite > 0) { MAX_OBSERVACIONES = limite; }
        if (campoObservaciones) {
            campoObservaciones.maxLength = MAX_OBSERVACIONES;
            if (notaObservaciones) {
                notaObservaciones.textContent = 'Máximo ' + MAX_OBSERVACIONES
                    + ' caracteres. Lo que escribas aquí queda en tu constancia de firma.';
            }
        }

        irA(pantallaFirmable);
    }

    function liberar(campo, idNota) {
        campo.removeAttribute('readonly');
        campo.setAttribute('aria-readonly', 'false');
        var nota = document.getElementById(idNota);
        if (nota) { nota.textContent = 'La solicitud no traía este dato: escríbelo tú.'; }
    }

    function bloquear(campo, idNota) {
        campo.setAttribute('readonly', 'readonly');
        campo.setAttribute('aria-readonly', 'true');
        var nota = document.getElementById(idNota);
        if (nota) { nota.textContent = 'Este dato lo pone el sistema: no se puede editar. Si está mal, avisa al área de sistemas.'; }
    }

    /* ===================== constancia (folio + QR) ===================== */

    /* Pinta el folio y el QR que devolvió el servidor. Si el generador de QR no
       cargó, se queda la liga a la vista: la constancia sigue siendo válida. */
    function pintarConstancia(datos) {
        if (!cajaConstancia) { return; }

        var folio = (datos && datos.folio) ? String(datos.folio) : '';
        var liga  = (datos && datos.constancia) ? String(datos.constancia) : '';

        if (textoFolio) { textoFolio.textContent = folio || '—'; }
        if (enlaceConstancia && liga) {
            enlaceConstancia.href = liga;
            mostrar(enlaceConstancia);
        } else if (enlaceConstancia) {
            ocultar(enlaceConstancia);
        }

        var dibujado = false;
        if (canvasQr && liga && window.QR && typeof window.QR.dibujar === 'function') {
            try {
                dibujado = window.QR.dibujar(canvasQr, liga, { lado: 240 }) !== false;
            } catch (e) {
                dibujado = false;
            }
        }
        if (canvasQr && !dibujado) { ocultar(canvasQr); }

        /* La firma se guardó pero la constancia no (migración sin correr o
           permiso por columna): conviene decirlo en vez de fingir que todo
           quedó perfecto. El servidor manda el motivo en `constanciaError`;
           si viene, se muestra, porque es lo que el área de sistemas necesita
           para arreglarlo. */
        if (datos && datos.constanciaGuardada === false) {
            var motivo = datos.constanciaError ? String(datos.constanciaError) : '';
            avisar(avisoConstancia,
                'Tu firma quedó registrada, pero el folio no se pudo guardar en el sistema. '
                + 'Avisa al área de sistemas con este número de folio.'
                + (motivo ? ' (' + motivo + ')' : ''));
        } else {
            avisar(avisoConstancia, '');
        }

        mostrar(cajaConstancia);
    }

    /* ===================== enviar el consentimiento ===================== */

    function revisarFormulario() {
        var nombre = (campoNombre && campoNombre.value ? campoNombre.value : '').trim();
        var correo = (campoCorreo && campoCorreo.value ? campoCorreo.value : '').trim();
        var observaciones = (campoObservaciones && campoObservaciones.value ? campoObservaciones.value : '').trim();

        if (!nombre) {
            return 'Escribe tu nombre completo antes de firmar.';
        }
        if (nombre.length < 5) {
            return 'Escribe tu nombre completo (nombre y apellidos), no sólo el primero.';
        }
        if (!correo) {
            return 'Escribe tu correo electrónico: ahí te llegará la copia de la responsiva.';
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) {
            return 'Ese correo no parece válido. Revísalo y vuelve a intentarlo.';
        }
        if (observaciones.length > MAX_OBSERVACIONES) {
            return 'Las observaciones pasan de ' + MAX_OBSERVACIONES + ' caracteres. Recórtalas un poco.';
        }
        if (!campoAcepto || !campoAcepto.checked) {
            return 'Marca la casilla de aceptación: es tu consentimiento de firma.';
        }
        return '';
    }

    function enviar(evento) {
        if (evento) { evento.preventDefault(); }
        if (enviando) { return; }

        var problema = revisarFormulario();
        if (problema) {
            avisar(mensaje, problema);
            if (problema.indexOf('casilla') >= 0 && campoAcepto) { campoAcepto.focus(); }
            else if (problema.indexOf('correo') >= 0 && campoCorreo) { campoCorreo.focus(); }
            else if (campoNombre) { campoNombre.focus(); }
            return;
        }

        avisar(mensaje, '');
        enviando = true;
        if (boton) {
            boton.disabled = true;
            boton.textContent = 'Firmando…';
        }

        var cuerpo = new URLSearchParams();
        cuerpo.set('token', leerToken());
        cuerpo.set('nombre', (campoNombre.value || '').trim());
        cuerpo.set('correo', (campoCorreo.value || '').trim());
        cuerpo.set('observaciones', (campoObservaciones && campoObservaciones.value
            ? campoObservaciones.value : '').trim());
        cuerpo.set('acepto', (campoAcepto && campoAcepto.checked) ? '1' : '0');

        pedir(SERVICIO + '?a=firmar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body: cuerpo.toString(),
            cache: 'no-store',
            credentials: 'same-origin'
        }).then(function (respuesta) {
            var datos = respuesta.datos || {};
            if (datos.ok) {
                pantallaDeExito(datos);
                return;
            }
            pantallaDeError(datos.codigo, datos.mensaje, datos.detalle);
        }, function (error) {
            pantallaDeError(
                (error && error.codigo) || 'RED',
                (error && error.mensaje) || '',
                (error && error.detalle) || ''
            );
        });
    }

    function pantallaDeExito(datos) {
        exitoTitulo.textContent = (datos && datos.titulo)
            ? String(datos.titulo) : 'Firma registrada';
        exitoTexto.textContent = (datos && datos.mensaje)
            ? String(datos.mensaje)
            : 'Tu responsiva quedó firmada. Puedes cerrar esta página.';
        irA(pantallaExito);
        pintarConstancia(datos);
        try { window.scrollTo(0, 0); } catch (e) { /* sin scroll, da igual */ }
    }

    /* ============================ arranque ============================ */

    function arrancar() {
        if (!formulario) { return; }

        var token = leerToken();
        if (!token) {
            pantallaDeError('SIN_TOKEN', '', '');
            return;
        }

        mostrar(pantallaCargando);

        pedir(SERVICIO + '?a=ficha&token=' + encodeURIComponent(token), {
            method: 'GET',
            cache: 'no-store',
            credentials: 'same-origin'
        }).then(function (respuesta) {
            var datos = respuesta.datos || {};

            if (!datos.ok) {
                /* Ya firmada y con constancia: mostrarla es más útil que un
                   error seco (la persona puede volver a escanear el QR). */
                if (String(datos.codigo || '').toUpperCase() === 'YA_FIRMADA' && datos.folio) {
                    pantallaDeExito(datos);
                    return;
                }
                pantallaDeError(datos.codigo, datos.mensaje, datos.detalle);
                return;
            }

            pintarFicha(datos);
        }, function (error) {
            pantallaDeError(
                (error && error.codigo) || 'RED',
                (error && error.mensaje) || '',
                (error && error.detalle) || ''
            );
        });

        formulario.addEventListener('submit', enviar);

        /* El texto de las observaciones se va contando sin estorbar. */
        if (campoObservaciones && notaObservaciones) {
            campoObservaciones.addEventListener('input', function () {
                var largo = (campoObservaciones.value || '').length;
                notaObservaciones.textContent = largo + ' de ' + MAX_OBSERVACIONES
                    + ' caracteres. Lo que escribas aquí queda en tu constancia de firma.';
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', arrancar);
    } else {
        arrancar();
    }
})();
