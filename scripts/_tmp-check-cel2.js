/* Verificación temporal del módulo Celulares:
   - IDs que el renderer busca con $('...') deben existir en celulares.html
   - clases cel-* usadas en renderer/HTML deben estar definidas en celulares.css
   Se puede borrar después de usarlo. */
const fs = require('fs');
const path = require('path');

const RUTA = path.join(__dirname, '..', 'src', 'ActivoFijo');
const leer = p => fs.readFileSync(path.join(RUTA, p), 'utf8');

const renderer = leer('js/celulares-renderer.js');
const html = leer('html/celulares.html');
const css = leer('css/celulares.css');

/* ---------- IDs ---------- */
const idsRenderer = new Set();
for (const m of renderer.matchAll(/\$\('([^']+)'\)/g)) idsRenderer.add(m[1]);

const idsHtml = new Set();
for (const m of html.matchAll(/id="([^"]+)"/g)) idsHtml.add(m[1]);

const faltanIds = [...idsRenderer].filter(id => !idsHtml.has(id));

/* ---------- Clases cel-* ---------- */
const clasesCss = new Set();
for (const m of css.matchAll(/\.(cel-[A-Za-z0-9_-]+)/g)) clasesCss.add(m[1]);

const usadas = new Set();
for (const src of [renderer, html]) {
    for (const m of src.matchAll(/class="([^"]+)"/g)) {
        m[1].split(/\s+/).filter(Boolean).forEach(c => usadas.add(c));
    }
    for (const m of src.matchAll(/class=\\?"([^"\\]+)/g)) {
        m[1].split(/\s+/).filter(Boolean).forEach(c => usadas.add(c));
    }
}

const faltanClases = [...usadas]
    .filter(c => c.startsWith('cel-') && !clasesCss.has(c))
    .sort();

/* ---------- Reporte ---------- */
console.log('IDs buscados por el renderer:', idsRenderer.size);
console.log('IDs faltantes en el HTML :', faltanIds.length ? faltanIds : '(ninguno)');
console.log('Clases cel-* definidas   :', clasesCss.size);
console.log('Clases cel-* sin CSS     :', faltanClases.length ? faltanClases : '(ninguna)');

process.exit(faltanIds.length || faltanClases.length ? 1 : 0);
