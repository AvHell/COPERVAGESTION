/* =========================================================================
   PERMISOS MÍNIMOS PARA LA PÁGINA DE FIRMA (hosting)
   -------------------------------------------------------------------------
   La página publicada NO entra con el usuario de la aplicación: necesita su
   propio usuario de SQL Server, con los permisos más chicos que alcanzan
   para leer la solicitud y guardar la firma.

   Qué hace la página (y nada más):
       SELECT en  dbo.CelularesFirmas
       SELECT en  dbo.CelularesEquipos
       SELECT en  dbo.CelularesResponsivaVersiones   (para mostrar el PDF)
       SELECT en  dbo.CelularesMarcas / Modelos / Companias
       SELECT en  dbo.ActivoFijoUsuariosAsignados
       SELECT en  dbo.ActivoFijoCarteras             (la cartera del equipo,
                                                     sale en la constancia)
       UPDATE en  dbo.CelularesFirmas                (sólo al firmar)

   Orden obligatorio: primero se corre la migración
   scripts/celulares-firma-constancia.sql (agrega FolioFirma, QrTexto,
   ObservacionesFirmante y FirmaMetodo) y DESPUÉS este script. Al revés
   falla el GRANT por columna porque todavía no existen.

   Lo que NO puede hacer: INSERT, DELETE, ni tocar ninguna otra tabla.
   -------------------------------------------------------------------------
   Ejecutar con un usuario administrador (sysadmin) sobre copervaservicios_.
   Cambia la clave antes de correrlo.

   OJO · EN bsite.net ESTE SCRIPT NO SIRVE
   La cuenta que da el proveedor es db_owner de su base pero NO es sysadmin:
   CREATE LOGIN contesta "CREATE LOGIN permission denied". Comprobado con
   HAS_PERMS_BY_NAME(NULL,NULL,'CREATE LOGIN') = 0.
   En bsite.net la página de firma usa la MISMA cuenta que la aplicación y
   este script se guarda sólo como referencia para un servidor propio.
   ========================================================================= */

SET NOCOUNT ON;
GO

USE [copervaservicios_];
GO

/* ---------- 1. Usuario de la página web ---------- */

IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'usuario_web_firma')
BEGIN
    CREATE LOGIN [usuario_web_firma]
        WITH PASSWORD = N'CAMBIA_ESTA_CLAVE_2025!',
             CHECK_POLICY = ON,
             CHECK_EXPIRATION = OFF;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'usuario_web_firma')
BEGIN
    CREATE USER [usuario_web_firma] FOR LOGIN [usuario_web_firma];
END
GO

/* ---------- 2. Permisos: lo mínimo indispensable ---------- */

GRANT SELECT ON dbo.CelularesFirmas                TO [usuario_web_firma];
GRANT SELECT ON dbo.CelularesEquipos               TO [usuario_web_firma];
GRANT SELECT ON dbo.CelularesResponsivaVersiones   TO [usuario_web_firma];
GRANT SELECT ON dbo.CelularesMarcas                TO [usuario_web_firma];
GRANT SELECT ON dbo.CelularesModelos               TO [usuario_web_firma];
GRANT SELECT ON dbo.CelularesCompanias             TO [usuario_web_firma];
GRANT SELECT ON dbo.ActivoFijoUsuariosAsignados    TO [usuario_web_firma];
GRANT SELECT ON dbo.ActivoFijoCarteras             TO [usuario_web_firma];
GO

/* Sólo puede actualizar estas columnas, no toda la fila.
   FirmaTexto queda por las firmas viejas (PNG dibujado); las nuevas ya no
   escriben ahí. Las cuatro últimas las agrega la migración
   scripts/celulares-firma-constancia.sql. */
GRANT UPDATE (Estado, FechaFirma, NombreFirmante, CorreoFirmante,
              FirmaTexto, HashDocumento, IpCliente,
              FolioFirma, QrTexto, ObservacionesFirmante, FirmaMetodo)
    ON dbo.CelularesFirmas TO [usuario_web_firma];
GO

/* ---------- 3. Comprobación ---------- */

SELECT p.permission_name,
       p.state_desc,
       o.name AS Objeto
FROM sys.database_permissions p
INNER JOIN sys.objects o ON o.object_id = p.major_id
WHERE p.grantee_principal_id = USER_ID(N'usuario_web_firma')
ORDER BY o.name, p.permission_name;
GO
