/* =========================================================
   CATÁLOGO DE PERMISOS
   ---------------------------------------------------------
   Convención de claves:  modulo:recurso:accion
     - 'ventas'                  → acceso al módulo (menú)
     - 'ventas:listado:ver'      → ver tabla/listado
     - 'ventas:columna:total'    → ver columna específica
     - 'ventas:crear'            → acción concreta (botón)
     - 'clientes:campo:credito'  → campo sensible de formulario
   ========================================================= */

const CATALOGO = {
  /* ---------- MÓDULOS (menú / ventanas) ---------- */
  'catalogos':                     { grupo: 'Catálogos',    etiqueta: 'Acceso al módulo' },
  'equipos':                       { grupo: 'Equipos',      etiqueta: 'Acceso al módulo' },
  'plano':                         { grupo: 'Plano',        etiqueta: 'Acceso al módulo' },
  'documentos':                    { grupo: 'Documentación', etiqueta: 'Acceso al módulo' },
  'usuarios':                      { grupo: 'Usuarios',     etiqueta: 'Acceso al módulo' },
  'historico':                     { grupo: 'Histórico',    etiqueta: 'Acceso al módulo' },
  'mantenimientos':                { grupo: 'Mantenimientos', etiqueta: 'Acceso al módulo' },

  'activofijo_catalogos':          { grupo: 'Activo Fijo',  etiqueta: 'Catálogos' },
  'activofijo_activos':            { grupo: 'Activo Fijo',  etiqueta: 'Inventario' },
  'activofijo_responsivas':        { grupo: 'Activo Fijo',  etiqueta: 'Responsivas' },
  'activofijo_importar':           { grupo: 'Activo Fijo',  etiqueta: 'Importación masiva' },
  /* Módulo aislado: los celulares no se dan de alta en el inventario
     general de Activo Fijo (ver ActivoFijo/consultas/celulares.js). */
  'celulares':                     { grupo: 'Activo Fijo',  etiqueta: 'Celulares' },

  /* ---------- CATÁLOGOS: acciones finas ---------- */
  'catalogos:clientes:crear':      { grupo: 'Catálogos',    etiqueta: 'Crear cliente' },
  'catalogos:clientes:editar':     { grupo: 'Catálogos',    etiqueta: 'Editar cliente' },
  'catalogos:clientes:eliminar':   { grupo: 'Catálogos',    etiqueta: 'Eliminar cliente' },
  'catalogos:pisos:crear':         { grupo: 'Catálogos',    etiqueta: 'Crear piso' },
  'catalogos:pisos:editar':        { grupo: 'Catálogos',    etiqueta: 'Editar piso' },
  'catalogos:pisos:eliminar':      { grupo: 'Catálogos',    etiqueta: 'Eliminar piso' },
  'catalogos:roles:crear':         { grupo: 'Catálogos',    etiqueta: 'Crear rol de equipo' },
  'catalogos:roles:editar':        { grupo: 'Catálogos',    etiqueta: 'Editar rol de equipo' },
  'catalogos:roles:eliminar':      { grupo: 'Catálogos',    etiqueta: 'Eliminar rol de equipo' },
  'catalogos:dominios:gestionar':  { grupo: 'Catálogos',    etiqueta: 'Gestionar dominios' },
  'catalogos:config:gestionar':    { grupo: 'Catálogos',    etiqueta: 'Gestionar config. de red' },
  'catalogos:rangos:crear':        { grupo: 'Catálogos',    etiqueta: 'Crear rango IP por cliente' },
  'catalogos:rangos:editar':       { grupo: 'Catálogos',    etiqueta: 'Editar rango IP por cliente' },
  'catalogos:rangos:eliminar':     { grupo: 'Catálogos',    etiqueta: 'Eliminar rango IP por cliente' },
  'catalogos:rangos:auditar':      { grupo: 'Catálogos',    etiqueta: 'Analizar y ajustar rangos IP' },

  /* ---------- EQUIPOS ---------- */
  'equipos:listado:ver':           { grupo: 'Equipos',      etiqueta: 'Ver tabla de equipos' },
  'equipos:listado:exportar':      { grupo: 'Equipos',      etiqueta: 'Exportar equipos' },
  'equipos:crear':                 { grupo: 'Equipos',      etiqueta: 'Crear equipo' },
  'equipos:editar':                { grupo: 'Equipos',      etiqueta: 'Editar equipo' },
  'equipos:eliminar':              { grupo: 'Equipos',      etiqueta: 'Eliminar equipo' },
  'equipos:rangos:crear':          { grupo: 'Equipos',      etiqueta: 'Crear rango IP por cliente' },
  'equipos:rangos:editar':         { grupo: 'Equipos',      etiqueta: 'Editar rango IP por cliente' },
  'equipos:rangos:eliminar':       { grupo: 'Equipos',      etiqueta: 'Eliminar rango IP por cliente' },
  'equipos:rangos:auditar':        { grupo: 'Equipos',      etiqueta: 'Auditar cumplimiento de rangos IP' },
  'mantenimientos:crear':          { grupo: 'Mantenimientos', etiqueta: 'Registrar mantenimiento' },
  'mantenimientos:fecha:editar':   { grupo: 'Mantenimientos', etiqueta: 'Modificar fecha del mantenimiento' },

  /* ---------- PLANO ---------- */
  'plano:ver':                     { grupo: 'Plano',        etiqueta: 'Ver plano' },
  'plano:editar-dim':              { grupo: 'Plano',        etiqueta: 'Cambiar dimensiones' },
  'plano:asignar':                 { grupo: 'Plano',        etiqueta: 'Asignar equipo a celda' },
  'plano:mover':                   { grupo: 'Plano',        etiqueta: 'Mover equipo' },
  'plano:quitar':                  { grupo: 'Plano',        etiqueta: 'Quitar equipo' },
  'plano:intercambiar':            { grupo: 'Plano',        etiqueta: 'Intercambiar equipos' },
  'plano:zonas:gestionar':         { grupo: 'Plano',        etiqueta: 'Crear/editar zonas libres' },
  'plano:zonas:eliminar':          { grupo: 'Plano',        etiqueta: 'Eliminar zonas libres' },
  'plano:exportar':                { grupo: 'Plano',        etiqueta: 'Exportar PDF' },

  /* ---------- DOCUMENTACIÓN ---------- */
  'documentos:listado:ver':        { grupo: 'Documentación', etiqueta: 'Ver documentos' },
  'documentos:subir':              { grupo: 'Documentación', etiqueta: 'Subir documentos' },
  'documentos:editar':             { grupo: 'Documentación', etiqueta: 'Editar metadatos / nuevas versiones' },
  'documentos:eliminar':           { grupo: 'Documentación', etiqueta: 'Mover a papelera / eliminar' },
  'documentos:descargar':          { grupo: 'Documentación', etiqueta: 'Abrir y descargar archivos' },
  'documentos:secciones:gestionar':{ grupo: 'Documentación', etiqueta: 'Gestionar secciones' },

  /* ---------- USUARIOS ---------- */
  'usuarios:listado:ver':          { grupo: 'Usuarios',     etiqueta: 'Ver tabla de usuarios' },
  'usuarios:crear':                { grupo: 'Usuarios',     etiqueta: 'Crear usuario' },
  'usuarios:editar':               { grupo: 'Usuarios',     etiqueta: 'Editar usuario' },
  'usuarios:eliminar':             { grupo: 'Usuarios',     etiqueta: 'Desactivar usuario' },
  'usuarios:asignar-rol':          { grupo: 'Usuarios',     etiqueta: 'Asignar rol' },

  /* ---------- ACTIVO FIJO: catálogos ---------- */
  'af-cat:listado:ver':            { grupo: 'Activo Fijo',  etiqueta: 'Ver catálogos AF' },
  'af-cat:crear':                  { grupo: 'Activo Fijo',  etiqueta: 'Crear registro catálogo' },
  'af-cat:editar':                 { grupo: 'Activo Fijo',  etiqueta: 'Editar registro catálogo' },
  'af-cat:eliminar':               { grupo: 'Activo Fijo',  etiqueta: 'Eliminar registro catálogo' },
  'af-cat:restaurar':              { grupo: 'Activo Fijo',  etiqueta: 'Restaurar registro catálogo' },

  /* ---------- ACTIVO FIJO: activos ---------- */
  'af-act:listado:ver':            { grupo: 'Activo Fijo',  etiqueta: 'Ver inventario AF' },
  'af-act:crear':                  { grupo: 'Activo Fijo',  etiqueta: 'Crear activo' },
  'af-act:editar':                 { grupo: 'Activo Fijo',  etiqueta: 'Editar activo' },
  'af-act:eliminar':               { grupo: 'Activo Fijo',  etiqueta: 'Eliminar activo' },
  'af-act:restaurar':              { grupo: 'Activo Fijo',  etiqueta: 'Restaurar activo' },
  /* Cambiar el estatus a mano desincroniza inventario y responsivas:
     por omisión sólo lo tiene el rol ADMIN. */
  'af-act:estatus':                { grupo: 'Activo Fijo',  etiqueta: 'Cambiar estatus de activo' },

  /* ---------- ACTIVO FIJO: responsivas ---------- */
  'af-resp:listado:ver':           { grupo: 'Activo Fijo',  etiqueta: 'Ver responsivas' },
  'af-resp:crear':                 { grupo: 'Activo Fijo',  etiqueta: 'Crear responsiva' },
  'af-resp:editar':                { grupo: 'Activo Fijo',  etiqueta: 'Editar responsiva' },
  'af-resp:devolver':              { grupo: 'Activo Fijo',  etiqueta: 'Registrar devolución' },
  'af-resp:eliminar':              { grupo: 'Activo Fijo',  etiqueta: 'Eliminar responsiva' },
  'af-resp:pdf':                   { grupo: 'Activo Fijo',  etiqueta: 'Generar PDF' },

  /* ---------- ACTIVO FIJO: importación ---------- */
  'af-imp:ejecutar':               { grupo: 'Activo Fijo',  etiqueta: 'Ejecutar importación' },

  /* ---------- ACTIVO FIJO: celulares ----------
     Módulo aislado del inventario general. Estas claves son las mismas
     que siembra scripts/celulares-modulo.sql y las que exige el bloque
     IPC cel-* de src/js/main.js, así que no renombrar sin tocar ambos. */
  'cel:listado:ver':               { grupo: 'Activo Fijo',  etiqueta: 'Ver listado de celulares' },
  'cel:crear':                     { grupo: 'Activo Fijo',  etiqueta: 'Dar de alta un celular' },
  'cel:editar':                    { grupo: 'Activo Fijo',  etiqueta: 'Editar celular' },
  'cel:eliminar':                  { grupo: 'Activo Fijo',  etiqueta: 'Dar de baja / eliminar definitivamente' },
  'cel:restaurar':                 { grupo: 'Activo Fijo',  etiqueta: 'Restaurar celular dado de baja' },
  'cel:historial':                 { grupo: 'Activo Fijo',  etiqueta: 'Ver historial de cambios' },
  'cel:pdf':                       { grupo: 'Activo Fijo',  etiqueta: 'Ver / generar responsiva PDF' },
  'cel:inventario:ver':            { grupo: 'Activo Fijo',  etiqueta: 'Ver inventario de números' },
  'cel:inventario:exportar':       { grupo: 'Activo Fijo',  etiqueta: 'Exportar inventario de números' },
  'cel:stock:ver':                 { grupo: 'Activo Fijo',  etiqueta: 'Ver stock de números (chips) y sus movimientos' },
  'cel:stock:crear':               { grupo: 'Activo Fijo',  etiqueta: 'Agregar números al stock' },
  'cel:stock:editar':              { grupo: 'Activo Fijo',  etiqueta: 'Editar un número del stock (número, compañía y observaciones)' },
  'cel:stock:cambiar':             { grupo: 'Activo Fijo',  etiqueta: 'Cambiar el número de un teléfono' },
  'cel:stock:baja':                { grupo: 'Activo Fijo',  etiqueta: 'Dar de baja definitiva un número del stock' },
  'cel:cat:ver':                   { grupo: 'Activo Fijo',  etiqueta: 'Ver catálogos de celulares' },
  'cel:cat:crear':                 { grupo: 'Activo Fijo',  etiqueta: 'Crear registro en catálogos de celulares' },
  'cel:cat:editar':                { grupo: 'Activo Fijo',  etiqueta: 'Editar registro en catálogos de celulares' },
  'cel:cat:eliminar':              { grupo: 'Activo Fijo',  etiqueta: 'Eliminar registro en catálogos de celulares' },
  'cel:firma:gestionar':           { grupo: 'Activo Fijo',  etiqueta: 'Solicitar / cancelar la firma digital de la responsiva' },

  /* Bitácora de carga: control diario del turno (un renglón por teléfono
     y día). Las siembra scripts/celulares-bitacora.sql y las exige el
     bloque IPC cel-bitacora-* de src/js/main.js. */
  'cel:bitacora:ver':              { grupo: 'Activo Fijo',  etiqueta: 'Ver la bitácora de carga (estado del día)' },
  'cel:bitacora:editar':           { grupo: 'Activo Fijo',  etiqueta: 'Capturar el estado de carga y las notas del día' },
  'cel:bitacora:exportar':         { grupo: 'Activo Fijo',  etiqueta: 'Exportar la bitácora de carga a Excel' }
};

const CLAVES = Object.keys(CATALOGO);

function esPermisoValido(clave) {
  return Object.prototype.hasOwnProperty.call(CATALOGO, clave);
}

/**
 * Catálogo agrupado para pintar la matriz en la UI de roles.
 * [{ grupo, items: [{ clave, etiqueta }] }, ...]
 */
function catalogoAgrupado() {
  const grupos = new Map();
  for (const [clave, meta] of Object.entries(CATALOGO)) {
    if (!grupos.has(meta.grupo)) grupos.set(meta.grupo, []);
    grupos.get(meta.grupo).push({ clave, etiqueta: meta.etiqueta });
  }
  return [...grupos.entries()].map(([grupo, items]) => ({ grupo, items }));
}

module.exports = { CATALOGO, CLAVES, esPermisoValido, catalogoAgrupado };