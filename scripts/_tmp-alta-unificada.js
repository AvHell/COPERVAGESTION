/* =========================================================
   VERIFICACIÓN TEMPORAL — alta unificada persona + cartera + rol
   ---------------------------------------------------------
   Corre la MISMA capa de datos que usa la pantalla de Celulares
   (src/ActivoFijo/consultas/celulares.js) contra la base real:

     1. catálogos: coordinadores y gerentes salen de las vistas
        (personas con su rol), con Id de persona.
     2. altaPersonaCartera: crea/reutiliza la persona y escribe el
        renglón persona + cartera + rol.
     3. no duplica: la misma persona con otra cartera reutiliza el Id.
     4. catalogos.gerentes ya lista a la persona recién asignada.
     5. limpia todo lo que escribió (deja la base como estaba).

   Uso: npx electron scripts/_tmp-alta-unificada.js
   ========================================================= */

const path = require('path');
const { app } = require('electron');

const RAIZ = path.join(__dirname, '..');
const PKG = require(path.join(RAIZ, 'package.json'));

app.setName(PKG.name);
app.setPath('userData', path.join(app.getPath('appData'), PKG.name));

const NOMBRE_PRUEBA = 'PRUEBA ALTA UNIFICADA (temporal)';

let fallas = 0;
function ok(condicion, texto, detalle) {
    if (condicion) {
        console.log(`OK    ${texto}`);
    } else {
        fallas += 1;
        console.log(`FALLA ${texto}${detalle === undefined ? '' : '  →  ' + JSON.stringify(detalle)}`);
    }
}

async function main() {
    const celulares = require(path.join(RAIZ, 'src/ActivoFijo/consultas/celulares'));
    const { getPool, cerrarPool } = require(path.join(RAIZ, 'src/js/db/conexion'));
    const pool = await getPool();

    /* ---------- estado inicial ---------- */
    const catalogos = await celulares.catalogos();
    const carteras = catalogos.carteras || [];
    ok(carteras.length > 0, `hay carteras activas (${carteras.length})`);
    if (!carteras.length) return;

    ok(Array.isArray(catalogos.gerentes) && Array.isArray(catalogos.coordinadores),
        'catálogos gerentes/coordinadores llegan como listas');

    /* Los Id que publican las vistas deben ser IdUsuarioAsignado reales. */
    const muestra = [...(catalogos.gerentes || []), ...(catalogos.coordinadores || [])].slice(0, 5);
    for (const fila of muestra) {
        const r = await pool.request()
            .input('Id', fila.Id)
            .query('SELECT 1 AS Ok FROM dbo.ActivoFijoUsuariosAsignados WHERE IdUsuarioAsignado = @Id');
        ok(r.recordset.length === 1, `${fila.Nombre}: Id ${fila.Id} es una persona del catálogo único`);
    }

    /* ---------- 1. alta nueva ---------- */
    const alta = await celulares.altaPersonaCartera({
        Nombre: NOMBRE_PRUEBA,
        IdCartera: carteras[0].Id,
        Rol: 'COORDINADOR'
    });
    ok(alta.ok === true, 'altaPersonaCartera responde ok', alta);
    ok(Boolean(alta.IdUsuarioAsignado), 'devuelve el Id de la persona', alta);

    const idPersona = alta.IdUsuarioAsignado;

    /* ---------- 2. el renglón quedó escrito ---------- */
    const fila = await pool.request()
        .input('Id', idPersona)
        .input('IdCartera', carteras[0].Id)
        .query(`SELECT uc.IdPuesto, uc.Activo, p.Nombre AS Puesto
                FROM dbo.ActivoFijoUsuariosCarteras uc
                INNER JOIN dbo.ActivoFijoPuestos p ON p.IdPuesto = uc.IdPuesto
                WHERE uc.IdUsuarioAsignado = @Id AND uc.IdCartera = @IdCartera`);
    ok(fila.recordset.length === 1, 'quedó UN renglón persona + cartera', fila.recordset);
    ok(fila.recordset[0]?.Puesto === 'COORDINADOR',
        'el rol guardado es COORDINADOR', fila.recordset[0]);

    /* ---------- 3. no duplica a la persona ---------- */
    const carteraExtra = carteras.find(c => c.Id !== carteras[0].Id);
    if (carteraExtra) {
        const otra = await celulares.altaPersonaCartera({
            Nombre: NOMBRE_PRUEBA,
            IdCartera: carteraExtra.Id,
            Rol: 'GERENTE'
        });
        ok(otra.ok === true, 'alta en una segunda cartera responde ok', otra);
        ok(otra.IdUsuarioAsignado === idPersona,
            'la misma persona reutiliza su Id (no se duplica)', { esperado: idPersona, obtenido: otra.IdUsuarioAsignado });
    }

    /* ---------- 4. la vista y el catálogo ya la publican ---------- */
    const vista = await pool.request()
        .input('Id', idPersona)
        .query('SELECT 1 AS Ok FROM dbo.CelularesCoordinadores WHERE IdCoordinadorCelular = @Id');
    ok(vista.recordset.length === 1, 'la vista CelularesCoordinadores ya la publica');

    const catalogos2 = await celulares.catalogos();
    ok((catalogos2.coordinadores || []).some(c => String(c.Id) === String(idPersona)),
        'catalogos.coordinadores la incluye (el formulario puede seleccionarla)');

    const responsivas = await celulares.responsablesCarteras();
    const renglon = responsivas.find(r => r.IdCartera === carteras[0].Id);
    ok(renglon && String(renglon.IdCoordinadorCelular) === String(idPersona),
        'responsablesCarteras la muestra como coordinador de la cartera', renglon);

    /* ---------- 5. falta de cartera / rol se rechaza ---------- */
    const sinCartera = await celulares.altaPersonaCartera({ Nombre: NOMBRE_PRUEBA, Rol: 'GERENTE' });
    ok(sinCartera.ok === false && /cartera/i.test(sinCartera.mensaje || ''),
        'sin cartera se rechaza con mensaje claro', sinCartera);

    const sinRol = await celulares.altaPersonaCartera({ Nombre: NOMBRE_PRUEBA, IdCartera: carteras[0].Id });
    ok(sinRol.ok === false && /rol/i.test(sinRol.mensaje || ''),
        'sin rol se rechaza con mensaje claro', sinRol);

    /* ---------- limpieza ---------- */
    await pool.request()
        .input('Id', idPersona)
        .query('DELETE FROM dbo.ActivoFijoUsuariosCarteras WHERE IdUsuarioAsignado = @Id');
    await pool.request()
        .input('Id', idPersona)
        .query('DELETE FROM dbo.ActivoFijoUsuariosAsignados WHERE IdUsuarioAsignado = @Id');

    const limpio = await pool.request()
        .query(`SELECT COUNT(*) AS N FROM dbo.ActivoFijoUsuariosAsignados
                WHERE Nombre = N'${NOMBRE_PRUEBA}'`);
    ok(limpio.recordset[0].N === 0, 'la prueba se limpió (la base quedó como estaba)');

    await cerrarPool();
}

app.whenReady().then(async () => {
    try {
        await main();
        console.log(fallas ? `FALLAS=${fallas}` : 'ALTA_UNIFICADA_OK');
        app.exit(fallas ? 1 : 0);
    } catch (error) {
        console.error('Fallo: ' + (error && error.stack ? error.stack : error));
        app.exit(1);
    }
});
