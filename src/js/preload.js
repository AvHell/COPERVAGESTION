const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    /* =========================================================
       SESIÓN
       ========================================================= */
    login:         (u, p) => ipcRenderer.invoke('login', u, p),
    logout:        ()     => ipcRenderer.invoke('logout'),
    usuarioActual: ()     => ipcRenderer.invoke('usuario-actual'),
    haySesion:     ()     => ipcRenderer.invoke('sesion:hay'),
    version:       ()     => ipcRenderer.invoke('app:version'),

    consumirMotivoLogin: () => ipcRenderer.invoke('login:motivo-consumir'),
    onLoginMotivo:       (cb) => ipcRenderer.on('login:motivo', (_e, m) => cb(m)),
    onSesionCerrada:     (cb) => ipcRenderer.on('sesion:cerrada', (_e, data) => cb(data)),

    /* =========================================================
       CONFIGURACIÓN DE BASE DE DATOS
       ========================================================= */
    abrirConfiguracionDB: () => ipcRenderer.invoke('db-config:abrir'),

    /* =========================================================
       PERMISOS
       ========================================================= */
    permisos: {
        mios:            ()                    => ipcRenderer.invoke('permisos:mios'),
        miRol:           ()                    => ipcRenderer.invoke('permisos:mi-rol'),
        puedo:           (clave)               => ipcRenderer.invoke('permisos:puedo', clave),
        catalogo:        ()                    => ipcRenderer.invoke('permisos:catalogo'),
        listarRoles:     ()                    => ipcRenderer.invoke('permisos:listar-roles'),
        listarTodos:     ()                    => ipcRenderer.invoke('permisos:listar-todos'),
        actualizar:      (idRol, modulo, perm) => ipcRenderer.invoke('permisos:actualizar', idRol, modulo, perm),
        asignarRol:      (idUsuario, idRol)    => ipcRenderer.invoke('permisos:asignar-rol', idUsuario, idRol),
        crearRol:        (datos)               => ipcRenderer.invoke('permisos:crear-rol', datos),
        actualizarRol:   (idRol, datos)        => ipcRenderer.invoke('permisos:actualizar-rol', idRol, datos),
        cambiarEstadoRol:(idRol, activo)       => ipcRenderer.invoke('permisos:cambiar-estado-rol', idRol, activo),
        eliminarRol:     (idRol)               => ipcRenderer.invoke('permisos:eliminar-rol', idRol)
    },

    /* =========================================================
       NAVEGACIÓN / VENTANAS
       ========================================================= */
    abrirMenu:      () => ipcRenderer.invoke('abrir-menu'),
    abrirCatalogos: () => ipcRenderer.invoke('abrir-catalogos'),
    abrirEquipos:   () => ipcRenderer.invoke('abrir-equipos'),
    abrirPlano:     () => ipcRenderer.invoke('abrir-plano'),
    abrirDocumentacion: () => ipcRenderer.invoke('abrir-documentacion'),
    abrirUsuarios:  () => ipcRenderer.invoke('abrir-usuarios'),
    abrirHistorico: () => ipcRenderer.invoke('abrir-historico'),
    abrirMantenimientos: () => ipcRenderer.invoke('abrir-mantenimientos'),
    volverMenu:     () => ipcRenderer.invoke('volver-menu'),
    cerrarVentana:  () => ipcRenderer.invoke('ventana:cerrar-actual'),
    navegarModulo:  (modulo) => ipcRenderer.invoke('navegar-modulo', modulo),

    /* =========================================================
       MÓDULO ACTIVO FIJO
       ========================================================= */
    abrirActivoFijoActivos:     () => ipcRenderer.invoke('abrir-activofijo-activos'),
    abrirActivoFijoResponsivas: () => ipcRenderer.invoke('abrir-activofijo-responsivas'),
    abrirActivoFijoImportar:    () => ipcRenderer.invoke('abrir-activofijo-importar'),
    abrirCelulares:             () => ipcRenderer.invoke('abrir-activofijo-celulares'),

    /* =========================================================
       MÓDULO CELULARES (aislado del inventario general)
       ========================================================= */
    celulares: {
        listar:        filtros      => ipcRenderer.invoke('cel-listar', filtros),
        inventario:    filtros      => ipcRenderer.invoke('cel-inventario', filtros),
        exportarExcel: filtros      => ipcRenderer.invoke('cel-exportar-excel', filtros),
        obtener:       id           => ipcRenderer.invoke('cel-obtener', id),
        crear:         datos        => ipcRenderer.invoke('cel-crear', datos),
        actualizar:    (id, datos)  => ipcRenderer.invoke('cel-actualizar', id, datos),
        eliminar:      (id, motivo) => ipcRenderer.invoke('cel-eliminar', id, motivo),
        restaurar:     id           => ipcRenderer.invoke('cel-restaurar', id),
        eliminarDefinitivo: id      => ipcRenderer.invoke('cel-eliminar-definitivo', id),
        historial:     id           => ipcRenderer.invoke('cel-historial', id),
        /* Ficha técnica leída por USB (ADB/fastboot) + últimas lecturas */
        verDetalleTecnico: id       => ipcRenderer.invoke('cel-detalle-tecnico', id),
        verPDF:        id           => ipcRenderer.invoke('cel-ver-pdf', id),
        guardarPDF:    id           => ipcRenderer.invoke('cel-guardar-pdf', id),
        listarResponsivas: id       => ipcRenderer.invoke('cel-responsivas-listar', id),
        subirResponsiva: id         => ipcRenderer.invoke('cel-responsiva-subir', id),
        abrirResponsiva: (id, version) => ipcRenderer.invoke('cel-responsiva-abrir', id, version),
        guardarResponsiva: (id, version) => ipcRenderer.invoke('cel-responsiva-guardar', id, version),
        /* Catálogos propios + carteras/usuarios del sistema (sólo lectura) */
        catalogos:     ()           => ipcRenderer.invoke('cel-catalogos'),
        listarCatalogo: (clave, filtros) => ipcRenderer.invoke('cel-catalogo-listar', clave, filtros),
        crearCatalogo: (clave, datos)    => ipcRenderer.invoke('cel-catalogo-crear', clave, datos),
        actualizarCatalogo: (clave, id, datos) => ipcRenderer.invoke('cel-catalogo-actualizar', clave, id, datos),
        eliminarCatalogo:   (clave, id)  => ipcRenderer.invoke('cel-catalogo-eliminar', clave, id),
        /* Gerente y coordinador asignados a cada cartera */
        responsablesCarteras:    ()      => ipcRenderer.invoke('cel-responsables-carteras'),
        guardarResponsablesCartera: datos => ipcRenderer.invoke('cel-responsables-cartera-guardar', datos),
        /* Alta unificada: persona + cartera + rol (coordinador / gerente) */
        altaPersonaCartera: datos => ipcRenderer.invoke('cel-persona-cartera-guardar', datos),

        /* Líneas del teléfono (varias por equipo, cada una con su WhatsApp) */
        lineas:           id          => ipcRenderer.invoke('cel-lineas-listar', id),

        /* Firma digital de la responsiva (se firma en la página del cliente) */
        solicitarFirma:   (id, datos) => ipcRenderer.invoke('cel-firma-solicitar', id, datos),
        firmas:           id          => ipcRenderer.invoke('cel-firma-listar', id),
        firmasPendientes: filtros     => ipcRenderer.invoke('cel-firma-pendientes', filtros),
        cancelarFirma:    (id, motivo) => ipcRenderer.invoke('cel-firma-cancelar', id, motivo),
        abrirFirma:       url         => ipcRenderer.invoke('cel-firma-abrir', url),

        /* Correo de la liga de firma. El destinatario lo escribe el usuario
           del sistema; la configuración SMTP vive cifrada en el proceso
           principal (aquí sólo se ven servidor/remitente, nunca la clave). */
        enviarFirmaCorreo: (idFirma, correo) => ipcRenderer.invoke('cel-firma-enviar-correo', idFirma, correo),
        estadoCorreo:      ()            => ipcRenderer.invoke('cel-correo-estado'),
        configurarCorreo:  datos         => ipcRenderer.invoke('cel-correo-configurar', datos),
        probarCorreo:      ()            => ipcRenderer.invoke('cel-correo-probar'),

        /* Ruta de la página pública de firma (FirmaCelular.html). Es un
           ajuste general del módulo: dice en qué carpeta del hosting está
           publicada la página. El handler se busca aparte, con ruta absoluta
           desde la raíz del sitio. Se aplica al instante. */
        estadoPaginaFirma:   ()      => ipcRenderer.invoke('cel-firma-pagina-estado'),
        guardarPaginaFirma:  datos   => ipcRenderer.invoke('cel-firma-pagina-guardar', datos),
        probarPaginaFirma:   datos   => ipcRenderer.invoke('cel-firma-pagina-probar', datos),

        /* Stock de números (chips) y trazabilidad */
        listarStock:      filtros     => ipcRenderer.invoke('cel-stock-listar', filtros),
        altaNumeros:      datos       => ipcRenderer.invoke('cel-stock-alta', datos),
        bajaNumero:       datos       => ipcRenderer.invoke('cel-stock-baja', datos),
        editarStock:      datos       => ipcRenderer.invoke('cel-stock-editar', datos),
        cambiarNumero:    datos       => ipcRenderer.invoke('cel-numero-cambiar', datos),
        movimientosNumero: filtros    => ipcRenderer.invoke('cel-numero-movimientos', filtros),

        /* Bitácora de carga: control diario de qué teléfono se quedó
           cargando y si tiene batería. No es inventario. */
        bitacoraListar:   filtros     => ipcRenderer.invoke('cel-bitacora-listar', filtros),
        bitacoraGuardar:  datos       => ipcRenderer.invoke('cel-bitacora-guardar', datos),
        bitacoraEliminar: id          => ipcRenderer.invoke('cel-bitacora-eliminar', id),
        bitacoraExportar: filtros     => ipcRenderer.invoke('cel-bitacora-exportar', filtros)
    },

    /* =========================================================
       ALTA DE CELULARES POR USB (ADB)
       Única vía del renderer hacia ADB y hacia las tablas del módulo.
       Canales: adb:* (teléfono) y db:* (SQL Server).
       ========================================================= */
    celularesAdb: {
        listarDispositivos: ()      => ipcRenderer.invoke('adb:list-devices'),
        /* `modo` (opcional): 'adb' lee las propiedades del teléfono
           encendido; 'fastboot' lee las variables del bootloader. */
        leerPropiedades:    (serie, modo) => ipcRenderer.invoke('adb:read-properties', serie, modo),
        cargarCatalogos:    ()      => ipcRenderer.invoke('db:load-catalogs'),
        mapear:             detectado => ipcRenderer.invoke('db:map-celular', detectado),
        buscarPorSerie:     serie   => ipcRenderer.invoke('db:buscar-serie', serie),
        guardar:            datos   => ipcRenderer.invoke('db:save-celular', datos)
    },

    /* =========================================================
       CLIENTES
       ========================================================= */
    clientes: {
        listar:     ()                       => ipcRenderer.invoke('clientes:listar'),
        crear:      (codigo, nombre, color)  => ipcRenderer.invoke('clientes:crear', codigo, nombre, color),
        actualizar: (id, codigo, nombre, color) => ipcRenderer.invoke('clientes:actualizar', id, codigo, nombre, color),
        eliminar:   (id)                     => ipcRenderer.invoke('clientes:eliminar', id)
    },

    /* =========================================================
       ROLES (equipos)
       ========================================================= */
    roles: {
        listar:     ()                                  => ipcRenderer.invoke('roles:listar'),
        crear:      (codigo, nombre, descripcion, color) => ipcRenderer.invoke('roles:crear', codigo, nombre, descripcion, color),
        actualizar: (id, codigo, nombre, descripcion, color) => ipcRenderer.invoke('roles:actualizar', id, codigo, nombre, descripcion, color),
        eliminar:   (id)                                => ipcRenderer.invoke('roles:eliminar', id)
    },

    catalogosColores: () => ipcRenderer.invoke('catalogos:colores'),

    /* =========================================================
       PISOS
       ========================================================= */
    pisos: {
        listar:                ()                                              => ipcRenderer.invoke('pisos:listar'),
        obtener:               (id)                                            => ipcRenderer.invoke('pisos:obtener', id),
        listarPorCliente:      (idCliente)                                     => ipcRenderer.invoke('pisos:listarPorCliente', idCliente),
        clientesDePiso:        (idPiso)                                        => ipcRenderer.invoke('pisos:clientesDePiso', idPiso),
        crear:                 (nombre, filas, cols, ids)                      => ipcRenderer.invoke('pisos:crear', nombre, filas, cols, ids),
        actualizarConClientes: (id, nombre, filas, cols, ids)                  => ipcRenderer.invoke('pisos:actualizarConClientes', id, nombre, filas, cols, ids),
        eliminar:              (id)                                            => ipcRenderer.invoke('pisos:eliminar', id)
    },

    /* =========================================================
       RANGOS IP POR CLIENTE (módulo Equipos)
       ========================================================= */
    rangos: {
        listar:     (idCliente = null)      => ipcRenderer.invoke('rangos:listar', idCliente),
        crear:      (datos)                 => ipcRenderer.invoke('rangos:crear', datos),
        actualizar: (id, datos)             => ipcRenderer.invoke('rangos:actualizar', id, datos),
        eliminar:   (id)                    => ipcRenderer.invoke('rangos:eliminar', id),
        auditar:    (idCliente = null)      => ipcRenderer.invoke('rangos:auditar', idCliente),
        analizar:   (idCliente = null)      => ipcRenderer.invoke('rangos:analizar', idCliente),
        aplicarAjuste: (idCliente = null)   => ipcRenderer.invoke('rangos:aplicarAjuste', idCliente),
        validarIP:  (idCliente, idRol, ip)  => ipcRenderer.invoke('rangos:validarIP', idCliente, idRol, ip),
        reservadoIP: (ip)                   => ipcRenderer.invoke('rangos:reservadoIP', ip)
    },

    /* =========================================================
       EQUIPOS
       ========================================================= */
    equipos: {
        listar:               ()                => ipcRenderer.invoke('equipos:listar'),
        exportarExcel:        (opciones)        => ipcRenderer.invoke('equipos:exportarExcel', opciones),
        crear:                (datos)           => ipcRenderer.invoke('equipos:crear', datos),
        obtenerPorId:         (id)              => ipcRenderer.invoke('equipos:obtenerPorId', id),
        actualizar:           (id, datos)       => ipcRenderer.invoke('equipos:actualizar', id, datos),
        eliminar:             (id)              => ipcRenderer.invoke('equipos:eliminar', id),
        verificarIPDuplicada: (ip, idExcluir)   => ipcRenderer.invoke('equipos:verificarIPDuplicada', ip, idExcluir),
        listarOcupacionSegmento: (segmento, idExcluir = null) => ipcRenderer.invoke('equipos:listarOcupacionSegmento', segmento, idExcluir),
        listarIPsAsignadasEnSegmento: (segmento, idExcluir) => ipcRenderer.invoke('equipos:listarIPsAsignadasEnSegmento', segmento, idExcluir)
    },

    inventarioIP: {
        listar: () => ipcRenderer.invoke('inventario-ip:listar'),
        listarCatalogos: origen => ipcRenderer.invoke('inventario-ip:catalogos', origen),
        crearCatalogo: (tipo, nombre, origen) =>
            ipcRenderer.invoke('inventario-ip:catalogo:crear', tipo, nombre, origen),
        actualizarCatalogo: (id, tipo, nombre, origen) =>
            ipcRenderer.invoke('inventario-ip:catalogo:actualizar', id, tipo, nombre, origen),
        eliminarCatalogo: id => ipcRenderer.invoke('inventario-ip:catalogo:eliminar', id),
        /* Plantilla Excel con los encabezados que reconoce el importador. */
        plantilla: () => ipcRenderer.invoke('inventario-ip:plantilla'),
        crear: datos => ipcRenderer.invoke('inventario-ip:crear', datos),
        actualizar: (id, datos) => ipcRenderer.invoke('inventario-ip:actualizar', id, datos),
        actualizarDatosEquipoCliente: (idEquipo, datos) =>
            ipcRenderer.invoke('inventario-ip:cliente:actualizar', idEquipo, datos),
        /* Datos que el colector no puede saber de un adaptador (piso,
           cliente, puerto del Fortinet, descripción). Se guardan aparte y
           no duplican la IP: ver dbo.InventarioIPGestion. */
        actualizarGestion: (clave, datos) =>
            ipcRenderer.invoke('inventario-ip:gestion:actualizar', clave, datos),
        quitarGestion: clave =>
            ipcRenderer.invoke('inventario-ip:gestion:quitar', clave),
        eliminar: id => ipcRenderer.invoke('inventario-ip:eliminar', id),
        exportarExcel: opciones => ipcRenderer.invoke('inventario-ip:exportarExcel', opciones),
        importarExcel: () => ipcRenderer.invoke('inventario-ip:importarExcel'),
        aplicarImportacion: (registros, opciones) =>
            ipcRenderer.invoke('inventario-ip:importarAplicar', registros, opciones)
    },

    /* =========================================================
       DOMINIOS
       ========================================================= */
    dominios: {
        listarPorCliente: (idCliente)          => ipcRenderer.invoke('dominios:listarPorCliente', idCliente),
        listarTodas:      (filtros)            => ipcRenderer.invoke('dominios:listarTodas', filtros),
        crear:            (idCliente, nombreDominio, password, usuarioAdmin) => ipcRenderer.invoke('dominios:crear', idCliente, nombreDominio, password, usuarioAdmin),
        actualizar:       (id, nombreDominio, password, usuarioAdmin) => ipcRenderer.invoke('dominios:actualizar', id, nombreDominio, password, usuarioAdmin),
        eliminar:         (id)                 => ipcRenderer.invoke('dominios:eliminar', id)
    },

    /* =========================================================
       CONFIGURACIONES DE RED
       ========================================================= */
    config: {
        listarPorClienteTipo: (idCliente, tipo)              => ipcRenderer.invoke('config:listarPorClienteTipo', idCliente, tipo),
        listarTodas:          (filtros)                      => ipcRenderer.invoke('config:listarTodas', filtros),
        crear:                (idCliente, tipo, valor, desc) => ipcRenderer.invoke('config:crear', idCliente, tipo, valor, desc),
        actualizar:           (id, valor, desc)              => ipcRenderer.invoke('config:actualizar', id, valor, desc),
        eliminar:             (id)                           => ipcRenderer.invoke('config:eliminar', id)
    },

    /* =========================================================
       USUARIOS
       ========================================================= */
    usuarios: {
        listar:     ()              => ipcRenderer.invoke('usuarios:listar'),
        crear:      (datos)         => ipcRenderer.invoke('usuarios:crear', datos),
        actualizar: (id, datos)     => ipcRenderer.invoke('usuarios:actualizar', id, datos),
        eliminar:   (id)            => ipcRenderer.invoke('usuarios:eliminar', id)
    },

    /* =========================================================
       HISTÓRICOS
       ========================================================= */
    historicos: {
        listar:        (idCliente, idPiso) => ipcRenderer.invoke('historicos:listar', idCliente, idPiso),
        listarPorPiso: (idPiso)            => ipcRenderer.invoke('historicos:listarPorPiso', idPiso)
    },

    /* =========================================================
       MANTENIMIENTOS
       ========================================================= */
    mantenimientos: {
        listarPisos: () => ipcRenderer.invoke('mantenimientos:listarPisos'),
        listarUsuarios: () => ipcRenderer.invoke('mantenimientos:listarUsuarios'),
        obtenerPlano: (idPiso) => ipcRenderer.invoke('mantenimientos:obtenerPlano', idPiso),
        listarRegistros: (idPiso) => ipcRenderer.invoke('mantenimientos:listarRegistros', idPiso),
        crear: (datos) => ipcRenderer.invoke('mantenimientos:crear', datos),
        exportarExcel: (idPiso) => ipcRenderer.invoke('mantenimientos:exportarExcel', idPiso)
    },

    /* =========================================================
       PLANO
       ========================================================= */
    plano: {
        dimensiones:    (idPiso)                 => ipcRenderer.invoke('plano:dimensiones', idPiso),
        actualizarDim:  (idPiso, f, c)           => ipcRenderer.invoke('plano:actualizarDim', idPiso, f, c),

        listarPorLugar: (idPiso)                 => ipcRenderer.invoke('plano:listarPorLugar', idPiso),
        sinUbicacion:   (idPiso, idEscenarioFuturo = null) =>
            ipcRenderer.invoke('plano:sinUbicacion', idPiso, idEscenarioFuturo),
        listarFuturos: (idPiso) => ipcRenderer.invoke('plano:futuros:listar', idPiso),
        ubicacionesFuturas: (idEscenario, idPiso) => ipcRenderer.invoke('plano:futuros:ubicaciones', idEscenario, idPiso),
        crearFuturo: (idPisos, nombre) => ipcRenderer.invoke('plano:futuros:crear', idPisos, nombre),
        moverFuturo: (idEscenario, idEquipo, idPisoDestino, fila, columna) => ipcRenderer.invoke('plano:futuros:mover', idEscenario, idEquipo, idPisoDestino, fila, columna),
        editarEquipoFuturo: (idEscenario, idEquipo, datos) => ipcRenderer.invoke('plano:futuros:editar-equipo', idEscenario, idEquipo, datos),
        quitarEquipoFuturo: (idEscenario, idEquipo) => ipcRenderer.invoke('plano:futuros:quitar-equipo', idEscenario, idEquipo),
        agregarEquipoFuturo: (idEscenario, idEquipo, idPiso, fila, columna) =>
            ipcRenderer.invoke('plano:futuros:agregar-equipo', idEscenario, idEquipo, idPiso, fila, columna),
        eliminarFuturo: (idEscenario, idPiso) => ipcRenderer.invoke('plano:futuros:eliminar', idEscenario, idPiso),

        asignar:        (idPiso, idEquipo, fila, col)                              => ipcRenderer.invoke('plano:asignar', idPiso, idEquipo, fila, col),
        mover:          (idEquipo, fila, col, filaAnt, colAnt, idPiso)             => ipcRenderer.invoke('plano:mover', idEquipo, fila, col, filaAnt, colAnt, idPiso),
        quitar:         (idEquipo, idPiso, hostname)                               => ipcRenderer.invoke('plano:quitar', idEquipo, idPiso, hostname),
        intercambiar:   (a, b, idPiso, hostA, hostB, filaA, colA, filaB, colB)     => ipcRenderer.invoke('plano:intercambiar', a, b, idPiso, hostA, hostB, filaA, colA, filaB, colB),

        moverEntrePisos: (idEquipo, idPisoOrigen, idPisoDestino, fila, columna, nuevosDatos) =>
            ipcRenderer.invoke('plano:moverEntrePisos', idEquipo, idPisoOrigen, idPisoDestino, fila, columna, nuevosDatos),

        swapEntrePisos: (datos) =>
            ipcRenderer.invoke('plano:swapEntrePisos', datos),


        listarZonasLibres:  (idPiso)                          => ipcRenderer.invoke('plano:listarZonasLibres', idPiso),
        guardarZonaLibre:   (idPiso, nombre, color, celdas, tamanioFuente)   =>
            ipcRenderer.invoke('plano:guardarZonaLibre', idPiso, nombre, color, celdas, tamanioFuente),
        actualizarZonaLibre: (idPiso, nombreActual, colorActual, nombre, color, celdas, tamanioFuente) =>
            ipcRenderer.invoke('plano:actualizarZonaLibre', idPiso, nombreActual, colorActual, nombre, color, celdas, tamanioFuente),
        eliminarZonaLibre:  (idPiso, nombre, color)           => ipcRenderer.invoke('plano:eliminarZonaLibre', idPiso, nombre, color),

        exportarPDF: (opciones) => ipcRenderer.invoke('plano:exportarPDF', opciones)
    },

    /* =========================================================
       DOCUMENTACIÓN
       ========================================================= */
    documentos: {
        listar:        (opciones)              => ipcRenderer.invoke('documentos:listar', opciones),
        obtener:       (id)                    => ipcRenderer.invoke('documentos:obtener', id),
        subir:         (datos)                 => ipcRenderer.invoke('documentos:subir', datos),
        actualizar:    (id, datos)             => ipcRenderer.invoke('documentos:actualizar', id, datos),
        versiones:     (id)                    => ipcRenderer.invoke('documentos:versiones', id),
        agregarVersion:(id, archivo)           => ipcRenderer.invoke('documentos:agregarVersion', id, archivo),
        abrir:         (nombreGuardado)        => ipcRenderer.invoke('documentos:abrir', nombreGuardado),
        guardarComo:   (nombreGuardado, nombreSugerido) => ipcRenderer.invoke('documentos:guardarComo', nombreGuardado, nombreSugerido),
        papelera:      (id)                    => ipcRenderer.invoke('documentos:papelera', id),
        restaurar:     (id)                    => ipcRenderer.invoke('documentos:restaurar', id),
        eliminar:      (id)                    => ipcRenderer.invoke('documentos:eliminar', id),
        etiquetas:     ()                      => ipcRenderer.invoke('documentos:etiquetas'),
        secciones: {
            listar:     ()           => ipcRenderer.invoke('documentos:secciones'),
            crear:      (datos)      => ipcRenderer.invoke('documentos:seccion:crear', datos),
            actualizar: (id, datos)  => ipcRenderer.invoke('documentos:seccion:actualizar', id, datos),
            eliminar:   (id)         => ipcRenderer.invoke('documentos:seccion:eliminar', id)
        }
    },

    /* =========================================================
       ACTIVO FIJO
       ========================================================= */
    activoFijo: {
        catalogos: {
            listar: (clave, filtros) => ipcRenderer.invoke('af-catalogos-listar', clave, filtros),
            crear: (clave, datos) => ipcRenderer.invoke('af-catalogos-crear', clave, datos),
            actualizar: (clave, id, datos) => ipcRenderer.invoke('af-catalogos-actualizar', clave, id, datos),
            eliminar: (clave, id) => ipcRenderer.invoke('af-catalogos-eliminar', clave, id),
            restaurar: (clave, id) => ipcRenderer.invoke('af-catalogos-restaurar', clave, id),
            /* Purga física desde la pestaña Eliminados (sólo inactivos y sin uso) */
            eliminarDefinitivo: (clave, id) => ipcRenderer.invoke('af-catalogos-eliminar-definitivo', clave, id)
        },
        activos: {
            listar: filtros => ipcRenderer.invoke('af-activos-listar', filtros),
            obtener: id => ipcRenderer.invoke('af-activos-obtener', id),
            crear: datos => ipcRenderer.invoke('af-activos-crear', datos),
            actualizar: (id, datos) => ipcRenderer.invoke('af-activos-actualizar', id, datos),
            eliminar: (id, motivo) => ipcRenderer.invoke('af-activos-eliminar', id, motivo),
            restaurar: (id, motivo) => ipcRenderer.invoke('af-activos-restaurar', id, motivo),
            eliminarDefinitivo: id => ipcRenderer.invoke('af-activos-eliminar-definitivo', id),
            historico: id => ipcRenderer.invoke('af-activos-historico', id),
            componentes: id => ipcRenderer.invoke('af-activos-componentes', id),
            /* Inventario general: un libro con una hoja por cartera. */
            exportarExcel: () => ipcRenderer.invoke('af-activos-exportar-excel'),
            listarTipos: () => ipcRenderer.invoke('af-activos-lista-tipos'),
            listarMarcas: () => ipcRenderer.invoke('af-activos-lista-marcas'),
            listarEstados: () => ipcRenderer.invoke('af-activos-lista-estados'),
            listarEstatus: () => ipcRenderer.invoke('af-activos-lista-estatus'),
            listarCarteras: () => ipcRenderer.invoke('af-activos-lista-carteras'),
            listarSitios: () => ipcRenderer.invoke('af-activos-lista-sitios'),
            listarSubtipos: () => ipcRenderer.invoke('af-activos-lista-subtipos'),
            listarVoltajes: () => ipcRenderer.invoke('af-activos-lista-voltajes'),
            listarClasificaciones: () => ipcRenderer.invoke('af-activos-lista-clasificaciones'),
            listarTamanios: () => ipcRenderer.invoke('af-activos-lista-tamanios'),
            listarCapacidades: () => ipcRenderer.invoke('af-activos-lista-capacidades'),
            listarCatalogosExtendidos: () => ipcRenderer.invoke('af-activos-lista-catalogos-especificaciones'),
            /* Contexto automático por hostname: cartera del cliente
               (TOY, DIDI, TPLAY…) y sitio por defecto COPERVA. */
            inferir: id => ipcRenderer.invoke('af-activos-inferir', id),
            autoasignar: () => ipcRenderer.invoke('af-activos-autoasignar'),
            /* Cascada Tipo → marca/modelo/especificaciones del formulario */
            cascadaTipo: idTipo => ipcRenderer.invoke('af-activos-cascada-tipo', idTipo)
        },
        responsivas: {
            listar: filtros => ipcRenderer.invoke('af-resp-listar', filtros),
            obtener: id => ipcRenderer.invoke('af-resp-obtener', id),
            activosDisponibles: () => ipcRenderer.invoke('af-resp-activos-disponibles'),
            crear: datos => ipcRenderer.invoke('af-resp-crear', datos),
            actualizar: (id, datos) => ipcRenderer.invoke('af-resp-actualizar', id, datos),
            devolver: (id, fecha, obs) => ipcRenderer.invoke('af-resp-devolver', id, fecha, obs),
            eliminar: (id, motivo) => ipcRenderer.invoke('af-resp-eliminar', id, motivo),
            eliminarDefinitivo: id => ipcRenderer.invoke('af-resp-eliminar-definitivo', id),
            verPDF: id => ipcRenderer.invoke('af-resp-ver-pdf', id),
            guardarPDF: id => ipcRenderer.invoke('af-resp-guardar-pdf', id),
            listarCarteras: () => ipcRenderer.invoke('af-resp-lista-carteras'),
            listarPuestos: () => ipcRenderer.invoke('af-resp-lista-puestos'),
            listarCatalogo: clave => ipcRenderer.invoke('af-resp-lista-catalogo', clave),
            crearCatalogo: (clave, datos) => ipcRenderer.invoke('af-resp-catalogo-crear', clave, datos),
            actualizarCatalogo: (clave, id, datos) => ipcRenderer.invoke('af-resp-catalogo-actualizar', clave, id, datos),
            eliminarCatalogo: (clave, id) => ipcRenderer.invoke('af-resp-catalogo-eliminar', clave, id),
            listarUsuariosEntrega: () => ipcRenderer.invoke('af-resp-lista-usuarios-entrega'),
            /* Personas con sus carteras (tabla puente persona ↔ cartera) */
            listarPersonas: () => ipcRenderer.invoke('af-resp-lista-personas'),
            guardarPersonaCartera: datos => ipcRenderer.invoke('af-resp-persona-cartera-guardar', datos)
        },
        importacion: {
            opciones: () => ipcRenderer.invoke('af-import-opciones'),
            listarLayouts: () => ipcRenderer.invoke('af-import-layouts'),
            obtenerLayout: clave => ipcRenderer.invoke('af-import-layout', clave),
            importar: datos => ipcRenderer.invoke('af-import-procesar', datos)
        }
    }
});