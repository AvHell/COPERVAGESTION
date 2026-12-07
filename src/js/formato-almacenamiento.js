/* =========================================================
   FORMATO DE ALMACENAMIENTO — REGLA ÚNICA DE LA APP
   ---------------------------------------------------------
   El colector entrega la capacidad de un disco físico y la de
   cada una de sus particiones. Antes la app imprimía el número
   crudo en GB ("3548 GB") y además sumaba particiones de discos
   distintos como si fueran la capacidad del equipo.

   Aquí vive UNA sola regla de presentación, reutilizada por la
   ficha del inventario, la pestaña de componentes y el Excel:

     >= 1024 GB -> TB con 2 decimales        ("3.64 TB")
     >= 1 GB    -> GB enteros o 1 decimal    ("443 GB")
     >= 1 MB    -> MB enteros                ("500 MB")

   El separador decimal es el punto, igual que el resto de la
   app (Intl es-MX para importes y fechas).

   También vive aquí la lectura del JSON que el colector deja en
   `Detalles` (una entrada por DISCO FÍSICO con `particiones[]`).
   Se usa en el renderer (navegador) y en el proceso principal
   (Excel), por eso el módulo es UMD: `module.exports` y
   `window.FormatoAlmacenamiento` a la vez.

   Compatibilidad hacia atrás:
     · inventario viejo sin `particiones` -> sólo la línea del
       disco (nunca se inventan particiones);
     · inventario viejo con `UnidadesLogicas[]` -> se mapean como
       particiones (sí venían informadas);
     · capacidad sin formatear ("3548 GB") -> se formatea aquí.
   ========================================================= */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (typeof window !== 'undefined') window.FormatoAlmacenamiento = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {

    const UNIDADES = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    const GB_EN_TB = 1024;
    const GB_EN_MB = 1 / 1024;

    /* ---------------------------------------------------------
       Lectura tolerante de un objeto del colector
       (las llaves llegan en camelCase, PascalCase o snake_case)
       --------------------------------------------------------- */
    function claveNormalizada(valor) {
        return String(valor ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    /** Primer valor no vacío de `obj` cuyas llaves se parezcan a `nombres`. */
    function leerCampo(obj, nombres) {
        if (!obj || typeof obj !== 'object') return null;
        const buscadas = (Array.isArray(nombres) ? nombres : [nombres]).map(claveNormalizada);
        for (const nombre of buscadas) {
            const clave = Object.keys(obj).find(k => claveNormalizada(k) === nombre);
            if (clave === undefined) continue;
            const valor = obj[clave];
            if (valor !== null && valor !== undefined && String(valor).trim() !== '') return valor;
        }
        return null;
    }

    /** Primer número finito y > 0 de los valores dados. */
    function primerNumero(valores) {
        for (const valor of valores) {
            const n = Number(valor);
            if (Number.isFinite(n) && n > 0) return n;
        }
        return null;
    }

    /** `Detalles` puede llegar como objeto o como JSON en texto. */
    function detalleDePieza(pieza) {
        if (!pieza || typeof pieza !== 'object') return {};
        const crudo = pieza.Detalles !== undefined ? pieza.Detalles : pieza.detalles;
        if (!crudo) return {};
        if (typeof crudo === 'object') return crudo;
        try {
            const parseado = JSON.parse(String(crudo));
            return parseado && typeof parseado === 'object' ? parseado : {};
        } catch (_) {
            return {};
        }
    }

    /** Busca un valor primero en las columnas de la pieza y luego en Detalles. */
    function valorPieza(pieza, nombres) {
        const directo = leerCampo(pieza, nombres);
        if (directo !== null) return directo;
        return leerCampo(detalleDePieza(pieza), nombres);
    }

    /* ---------------------------------------------------------
       Capacidades
       --------------------------------------------------------- */

    /** "3.64 TB" / "443 GB" / "500 MB" -> GB. `null` si no se entiende. */
    function gbDesdeTexto(valor) {
        if (valor === null || valor === undefined) return null;
        const texto = String(valor).trim().replace(',', '.');
        if (!texto) return null;
        const m = texto.match(/(-?[0-9]+(?:\.[0-9]+)?)\s*(PB|TB|GB|MB|KB|B)?/i);
        if (!m) return null;
        const numero = Number(m[1]);
        if (!Number.isFinite(numero)) return null;
        const unidad = String(m[2] || 'GB').toUpperCase();
        switch (unidad) {
            case 'PB': return numero * GB_EN_TB * GB_EN_TB;
            case 'TB': return numero * GB_EN_TB;
            case 'MB': return numero * GB_EN_MB;
            case 'KB': return numero * GB_EN_MB / 1024;
            case 'B':  return numero / (GB_EN_TB * GB_EN_TB * GB_EN_TB);
            default:   return numero;
        }
    }

    /**
     * Regla única: GB -> texto legible.
     *   3726.02 -> "3.64 TB" · 443 -> "443 GB" · 0.488 -> "500 MB"
     */
    function formatearCapacidadGb(gb) {
        const n = Number(gb);
        if (!Number.isFinite(n) || n <= 0) return '';
        if (n >= GB_EN_TB) {
            return (n / GB_EN_TB).toFixed(2).replace(',', '.') + ' TB';
        }
        if (n >= 1) {
            const valor = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
            return String(valor).replace(',', '.') + ' GB';
        }
        return Math.round(n * 1024) + ' MB';
    }

    /** Igual que formatearCapacidadGb, pero a partir de bytes. */
    function formatearBytes(bytes) {
        const n = Number(bytes);
        if (!Number.isFinite(n) || n <= 0) return '';
        return formatearCapacidadGb(n / (GB_EN_TB * GB_EN_TB * GB_EN_TB));
    }

    /**
     * Acepta número (se asume GB) o texto ("3.64 TB", "3548 GB").
     * `unidad` permite forzar la unidad del número: 'bytes' | 'TB' | 'MB'.
     */
    function formatearCapacidad(valor, unidad) {
        if (valor === null || valor === undefined || valor === '') return '';
        if (typeof valor === 'number' || /^[0-9.,]+$/.test(String(valor).trim())) {
            const n = Number(String(valor).replace(',', '.'));
            if (Number.isFinite(n)) {
                if (unidad === 'bytes') return formatearBytes(n);
                if (unidad === 'TB')    return formatearCapacidadGb(n * GB_EN_TB);
                if (unidad === 'MB')    return formatearCapacidadGb(n * GB_EN_MB);
                return formatearCapacidadGb(n);
            }
        }
        const gb = gbDesdeTexto(valor);
        if (gb !== null) return formatearCapacidadGb(gb);
        return String(valor).trim();
    }

    /* ---------------------------------------------------------
       Discos y particiones
       --------------------------------------------------------- */

    function numeroDeParticion(valor) {
        const n = Number(valor);
        return Number.isFinite(n) ? n : null;
    }

    function textoDeParticion(valor) {
        if (valor === null || valor === undefined) return '';
        return String(valor).trim();
    }

    /** Normaliza una partición del colector (JSON nuevo o `UnidadesLogicas` viejo). */
    function normalizarParticion(particion, indice) {
        const p = (particion && typeof particion === 'object') ? particion : {};
        const letraCruda = textoDeParticion(leerCampo(p, ['letra', 'unidad', 'drive', 'unidadLogica', 'nombre']));
        const letra = letraCruda && !letraCruda.endsWith(':') ? letraCruda + ':' : letraCruda;
        const numero = numeroDeParticion(leerCampo(p, ['numero', 'indice', 'partition', 'particion']))
            ?? (indice !== undefined ? indice + 1 : null);
        const gb = primerNumero([
            leerCampo(p, ['sizeGb', 'capacidadGb', 'tamanoGb', 'sizeGB']),
            gbDesdeTexto(leerCampo(p, ['capacidad', 'size', 'tamano', 'capacidadTexto']))
        ]);
        const capacidad = gb !== null
            ? formatearCapacidadGb(gb)
            : formatearCapacidad(leerCampo(p, ['capacidad', 'size', 'tamano']));
        return {
            numero,
            letra,
            etiqueta: textoDeParticion(leerCampo(p, ['etiqueta', 'label', 'nombre', 'volumeName'])),
            fs: textoDeParticion(leerCampo(p, ['fs', 'sistemaArchivos', 'filesystem', 'fileSystem', 'fsType'])),
            tipo: textoDeParticion(leerCampo(p, ['tipo', 'tipoParticion', 'type', 'partitionType'])),
            capacidad,
            gb,
            arranque: !!leerCampo(p, ['arranque', 'boot', 'esArranque']),
            sistema: !!leerCampo(p, ['sistema', 'system', 'esSistema'])
        };
    }

    function particionesDeDetalle(detalles, pieza) {
        /* El arreglo puede venir dentro de `Detalles` o como columna suelta de
           la pieza en los inventarios viejos (`UnidadesLogicas`). */
        const lista = leerCampo(detalles, ['particiones', 'partitions', 'volumenes', 'volumes'])
            || leerCampo(detalles, ['unidadesLogicas', 'unidades', 'logicalDrives'])
            || leerCampo(pieza, ['unidadesLogicas', 'unidades', 'logicalDrives']);
        if (Array.isArray(lista) && lista.length) {
            return lista.map((p, i) => normalizarParticion(p, i));
        }
        /* Inventario viejo: una sola unidad lógica como texto. Sí venía
           informada, así que se muestra; no se inventa nada más. */
        const unidadSuelta = textoDeParticion(leerCampo(pieza, ['unidadLogica', 'unidad', 'drive', 'letra']));
        if (unidadSuelta) {
            return [normalizarParticion({ letra: unidadSuelta, particion: leerCampo(pieza, ['particion', 'partition']) }, 0)];
        }
        return [];
    }

    /**
     * Un DISCO FÍSICO -> forma canónica para la UI y para el Excel.
     * La capacidad es SIEMPRE la del disco, nunca la suma de sus
     * particiones.
     */
    function normalizarDisco(pieza, indice) {
        const p = (pieza && typeof pieza === 'object') ? pieza : {};
        const detalles = detalleDePieza(p);
        const cantidad = Math.max(Math.trunc(Number(p.Cantidad) || 1), 1);

        const gbDisco = primerNumero([
            leerCampo(detalles, ['sizeGb', 'tamanoGb', 'capacidadGb', 'totalGb']),
            leerCampo(p, ['capacidadGb', 'capacidadGBTotal', 'sizeGb', 'sizeGB', 'tamanoGb']),
            gbDesdeTexto(leerCampo(detalles, ['capacidad', 'size', 'tamano'])),
            gbDesdeTexto(leerCampo(p, ['capacidad', 'size', 'tamano', 'capacity']))
        ]);
        const capacidad = gbDisco !== null
            ? formatearCapacidadGb(gbDisco)
            : formatearCapacidad(leerCampo(detalles, ['capacidad', 'size', 'tamano'])
                ?? leerCampo(p, ['capacidad', 'size', 'tamano', 'capacity']));

        const particiones = particionesDeDetalle(detalles, p);
        const totalInformado = Number(leerCampo(detalles, ['totalParticiones', 'particionesTotal']));
        const totalParticiones = Number.isFinite(totalInformado) && totalInformado > 0
            ? totalInformado
            : particiones.length;

        const modelo = textoDeParticion(leerCampo(p, ['modelo', 'model']));
        const marca = textoDeParticion(leerCampo(p, ['marca', 'fabricante', 'vendor']));
        const serie = textoDeParticion(leerCampo(p, ['serie', 'serial', 'serialNumber']));

        return {
            indice: (indice === undefined ? 0 : indice) + 1,
            marca,
            modelo,
            serie,
            cantidad,
            deviceId: textoDeParticion(leerCampo(detalles, ['deviceId', 'deviceID', 'id', 'dispositivo'])),
            mediaType: textoDeParticion(leerCampo(detalles, ['mediaType', 'tipoMedio', 'mediatype'])
                || leerCampo(p, ['tipoMedio', 'mediaType'])),
            busType: textoDeParticion(leerCampo(detalles, ['busType', 'interfaz', 'interface', 'bus'])
                || leerCampo(p, ['interfaz', 'interface', 'busType'])),
            healthStatus: textoDeParticion(leerCampo(detalles, ['healthStatus', 'estadoSalud', 'salud', 'health'])
                || leerCampo(p, ['estadoSalud', 'salud', 'health'])),
            capacidad,
            gb: gbDisco,
            totalParticiones,
            particiones,
            sinParticiones: particiones.length === 0,
            sinCapacidad: !capacidad,
            nombre: [marca, modelo].filter(Boolean).join(' ').trim()
        };
    }

    /** Componentes del colector -> lista de discos físicos. */
    function discosDeComponentes(componentes) {
        return (Array.isArray(componentes) ? componentes : [])
            .filter(p => String((p && (p.TipoComponente || p.tipo)) || '').toUpperCase() === 'DISCO')
            .map((p, i) => normalizarDisco(p, i));
    }

    /** Suma de la capacidad FÍSICA (no de particiones). Sólo para diagnósticos. */
    function capacidadFisicaGb(discos) {
        return (Array.isArray(discos) ? discos : []).reduce((total, d) => {
            const gb = Number(d && d.gb);
            if (!Number.isFinite(gb) || gb <= 0) return total;
            return total + gb * (Number(d.cantidad) || 1);
        }, 0);
    }

    /** "WD Blue · WCC6Y... · 3.64 TB" — identifica el disco en el Excel. */
    function descripcionDisco(disco) {
        if (!disco) return '';
        return [
            disco.nombre || 'Disco',
            disco.serie,
            disco.capacidad
        ].filter(Boolean).join(' · ');
    }

    /** "C: (Datos)" o "Partición 3" para el renglón de la partición. */
    function descripcionParticion(particion) {
        if (!particion) return '';
        const principal = particion.letra || (particion.numero ? `Partición ${particion.numero}` : 'Partición');
        return particion.etiqueta ? `${principal} (${particion.etiqueta})` : principal;
    }

    return {
        UNIDADES,
        leerCampo,
        detalleDePieza,
        valorPieza,
        gbDesdeTexto,
        formatearCapacidadGb,
        formatearCapacidad,
        formatearBytes,
        normalizarParticion,
        normalizarDisco,
        discosDeComponentes,
        capacidadFisicaGb,
        descripcionDisco,
        descripcionParticion
    };
});
