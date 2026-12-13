/* =========================================================
   FORMATO DE TELÉFONO (compartido)
   ---------------------------------------------------------
   En pantalla el número se lee 55 2324 3231 (2 + 4 + 4); en la base y en
   todo lo que viaja al backend vale 5523243231. Este módulo es el ÚNICO
   lugar donde vive esa diferencia:

     TelefonoFormato.formatear('5523243231')  → '55 2324 3231'
     TelefonoFormato.plano('55 2324 3231')    → '5523243231'
     TelefonoFormato.esValido('55 2324 3231') → true
     TelefonoFormato.enganchar(input)         → formatea mientras se escribe

   Lo usan Celulares, Alta por USB (ADB) y Responsivas de celular.
   ========================================================= */
(function () {
    'use strict';

    /* 2-4-4: la lógica mexicana (lada + conmutador + extensión).
       El separador es un espacio: el número se lee igual que se marca
       (55 2324 3231), sin guiones. */
    const GRUPOS = [2, 4, 4];
    const SEPARADOR = ' ';
    const LARGO = GRUPOS.reduce((total, n) => total + n, 0);

    function soloDigitos(valor) {
        return String(valor ?? '').replace(/\D/g, '');
    }

    /** Diez dígitos, ni uno más: el resto se descarta. */
    function plano(valor) {
        return soloDigitos(valor).slice(0, LARGO);
    }

    /** Valor listo para mostrar: '5523243231' → '55 2324 3231'. */
    function formatear(valor) {
        const digitos = plano(valor);
        const partes = [];
        let i = 0;
        for (const tamano of GRUPOS) {
            if (i >= digitos.length) break;
            partes.push(digitos.slice(i, i + tamano));
            i += tamano;
        }
        return partes.join(SEPARADOR);
    }

    function esValido(valor) {
        return plano(valor).length === LARGO;
    }

    /* Formatea respetando dónde está el cursor: sin esto, escribir en medio
       del número brincaría siempre al final y sería imposible corregir. */
    function aplicarConCursor(input) {
        const posicion = input.selectionStart ?? input.value.length;
        const digitosAntes = soloDigitos(input.value.slice(0, posicion)).length;
        const formateado = formatear(input.value);
        if (formateado === input.value) return;
        input.value = formateado;

        let vistos = 0;
        let nuevo = formateado.length;
        for (let i = 0; i < formateado.length; i++) {
            if (vistos >= digitosAntes) { nuevo = i; break; }
            if (/\d/.test(formateado[i])) vistos++;
        }
        if (digitosAntes === 0) nuevo = 0;
        try { input.setSelectionRange(nuevo, nuevo); } catch (_) { /* input sin foco */ }
    }

    /** Deja un input formateando el número mientras se escribe. */
    function enganchar(input) {
        if (!input || input.__telefonoFormato) return input;
        input.__telefonoFormato = true;
        input.setAttribute('maxlength', String(LARGO + (GRUPOS.length - 1) * SEPARADOR.length));
        if (input.hasAttribute('pattern')) input.removeAttribute('pattern');
        input.addEventListener('input', () => aplicarConCursor(input));
        input.addEventListener('blur', () => { input.value = formatear(input.value); });
        if (input.value) input.value = formatear(input.value);
        return input;
    }

    /** Engancha varios inputs de una vez (acepta ids o elementos). */
    function engancharTodos(lista) {
        for (const item of lista || []) {
            enganchar(typeof item === 'string' ? document.getElementById(item) : item);
        }
    }

    window.TelefonoFormato = { formatear, plano, esValido, soloDigitos, enganchar, engancharTodos };
})();
