/* Verificación temporal contra el teléfono conectado: lee la ficha real y
   comprueba que las capacidades quedaron comerciales y el SoC identificado.
   Se borra después de usarse. */
const adb = require('../src/ActivoFijo/consultas/celulares-adb');

(async () => {
    const lista = await adb.listarDispositivos();
    if (!lista.ok) {
        console.log('SIN_DISPOSITIVO:', lista.codigo, lista.mensaje);
        process.exit(0);
    }
    const equipos = lista.dispositivos || [];
    if (!equipos.length) {
        console.log('SIN_DISPOSITIVO: no hay teléfonos conectados');
        process.exit(0);
    }

    for (const equipo of equipos) {
        const serie = equipo.serie || equipo.numeroSerie;
        const lectura = await adb.leerDispositivo(serie);
        const ficha = lectura?.especificaciones || lectura;
        console.log('\n=== ' + serie + ' ===');
        console.log('Marca       :', lectura?.marcaDetectada || lectura?.marca);
        console.log('Modelo      :', lectura?.modeloDetectado || lectura?.modelo);
        console.log('RAM total   :', ficha?.ramTotalMb, 'MB');
        console.log('RAM libre   :', ficha?.ramDisponibleMb, 'MB');
        console.log('Almac. total:', ficha?.almacenamientoTotalMb, 'MB');
        console.log('Almac. libre:', ficha?.almacenamientoLibreMb, 'MB');
        console.log('Procesador  :', ficha?.cpuModelo);
        console.log('Núcleos     :', ficha?.cpuNucleos);
        console.log('Correo      :', ficha?.cuentaGoogle);
    }
    process.exit(0);
})().catch(error => {
    console.log('ERROR:', error.message);
    process.exit(0);
});
