<%@ Page Language="C#" ValidateRequest="false" EnableViewState="false"
    ResponseEncoding="utf-8" %>
<%@ Assembly Name="System.Data" %>
<%@ Import Namespace="System" %>
<%@ Import Namespace="System.Data" %>
<%@ Import Namespace="System.Data.SqlClient" %>
<%@ Import Namespace="System.Text" %>
<%@ Import Namespace="System.Web" %>
<%@ Import Namespace="System.Security.Cryptography" %>
<%@ Import Namespace="System.Text.RegularExpressions" %>
<%@ Import Namespace="System.Globalization" %>
<%-- =========================================================================
     FIRMA DIGITAL DE LA RESPONSIVA · API EN UNA SOLA PÁGINA (.aspx)
     -------------------------------------------------------------------------
     Un solo archivo. No hay .cs, no hay carpeta bin/, no hay proyecto y no
     hay que subir ningún Web.config: se sube tal cual y el hosting lo compila
     solo la primera vez que alguien abre la liga.

     ¿POR QUÉ .aspx Y NO .ashx?
     Porque en este hosting una página .aspx SÍ se ejecuta (probado con
     /prueba.aspx: imprimió el informe) y el handler .ashx devolvía 500 sin
     cuerpo. Una página .aspx recorre el mismo compilador pero por la vía que
     sí está habilitada, así que aquí no se depende del mapeo de handlers.

     Además lleva  <%@ Assembly Name="System.Data" %>  explícito: la sonda
     /prueba.aspx no pudo resolver System.Data por reflexión ("NO
     ENCONTRADO"), y sin esa referencia el compilador no compila el archivo
     (eso produce justo un 500 sin cuerpo). Declararla aquí quita la duda:
     no se depende de las referencias que traiga la configuración del hosting.

     Rutas que atiende (todas en este mismo archivo):

       GET  firma.aspx?token=<Token>            -> ficha en JSON
       GET  firma.aspx?token=<Token>&a=pdf      -> el PDF de la responsiva
       GET  firma.aspx?a=ping                   -> prueba de vida (sin SQL)
       POST firma.aspx                          -> guarda la firma

     FirmaCelular.html (HTML + JS puro) es la que muestra todo esto y llama
     aquí por fetch.

     Reglas del contrato (las mismas de la app de escritorio):
       · NUNCA se inserta: el token ya existe, lo creó la aplicación.
       · El UPDATE lleva siempre "AND Estado = N'Pendiente'", así que dos
         envíos simultáneos no pueden pisarse ni firmar dos veces.
       · La IP la toma el servidor, jamás el navegador.

     La versión .ashx de este mismo código YA NO EXISTE en el paquete: se
     probó que este hosting devuelve 500 en /firma.ashx y en /prueba.ashx,
     así que por esa vía no hay plan B. Si algún día también fallara lo que
     va por .aspx, el problema sería del proveedor, no de este archivo.
     ========================================================================= --%>
<script runat="server">

    /* =====================================================================
       LO ÚNICO QUE SE EDITA
       ===================================================================== */

    /* Cadena de conexión a SQL Server, entre las comillas.
       Ya viene puesta y COMPROBADA contra la base real el 12-dic-2026:

         - Server=sql.bsite.net,49758   el puerto va con COMA y va probado.
           El nombre de instancia (\MSSQL2016, el que usa SSMS) también llega
           al servidor, pero desde la web daba error de certificado, así que
           aquí se usa el puerto directo.
         - Database=copervaservicios_     con guion bajo final.
         - User Id=copervaservicios_      la misma cuenta de la aplicación.
         - Encrypt=False                  el servidor tiene certificado propio
                                          (autofirmado); con Encrypt=True la
                                          .NET 4 rechazaría la conexión.

       Si se queda vacía, la página contesta "falta configurar".
       ?a=ping dice si está puesta y a qué servidor/base/usuario apunta
       (nunca muestra la contraseña).
       OJO: este archivo lleva la contraseña. No lo publiques en un repo
       compartido ni lo pegues en un chat. */
    const string CADENA_DIRECTA = "Server=sql.bsite.net,49758;Database=copervaservicios_;User Id=copervaservicios_;Password=Yn@zaqXSW#28;Encrypt=False;TrustServerCertificate=True;Connect Timeout=15;";

    /* Marca del paquete. ?a=ping la publica: si el hosting sigue sirviendo
       un archivo viejo, aquí se ve de inmediato cuál está corriendo. */
    const string VERSION_PAQUETE = "2026-12-12e (trazo recortado sin fondo)";

    /* Días que vive una liga de firma antes de marcarse como Expirada. */
    const int DIAS_VIGENCIA = 30;

    /* Tope del trazo recibido (PNG en base64). 900 KB sobra para una firma. */
    const int LIMITE_FIRMA = 900000;

    /* Mínimo razonable de un PNG con algo dibujado. */
    const int MINIMO_FIRMA = 1200;

    /* =====================================================================
       EXPRESIONES REGULARES
       ===================================================================== */

    static readonly Regex RE_GUID = new Regex(
        "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    static readonly Regex RE_CORREO = new Regex(
        @"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$",
        RegexOptions.CultureInvariant);

    /* =====================================================================
       CONSULTAS  (un SELECT por token y UN solo UPDATE)
       ===================================================================== */

    const string SQL_SOLICITUD = @"
SELECT f.IdFirmaCelular,
       f.Estado,
       f.IdCelular,
       f.IdResponsivaVersion,
       CONVERT(varchar(19), f.FechaSolicitud, 120) AS FechaSolicitud,
       CONVERT(varchar(19), f.FechaFirma,     120) AS FechaFirma,
       DATEDIFF(DAY, f.FechaSolicitud, GETDATE())   AS Dias,
       f.Observaciones,
       e.NombreTelefono,
       e.NoTelefono,
       ma.Nombre AS Marca,
       mo.Nombre AS Modelo,
       co.Nombre AS Compania,
       ua.Nombre AS Responsable,
       /* ActivoFijoUsuariosAsignados sólo tiene IdUsuarioAsignado, Nombre y
          Activo: no existe la columna Correo. El correo vive en el teléfono. */
       e.CorreoAsignado AS CorreoUsuario,
       e.CorreoAsignado,
       f.NombreFirmante,
       f.CorreoFirmante,
       CASE WHEN EXISTS (SELECT 1 FROM dbo.CelularesResponsivaVersiones v
                          WHERE v.IdCelular = f.IdCelular) THEN 1 ELSE 0 END AS TienePdf
FROM dbo.CelularesFirmas f
INNER JOIN dbo.CelularesEquipos e             ON e.IdCelular = f.IdCelular
LEFT  JOIN dbo.CelularesMarcas ma             ON ma.IdMarcaCelular     = e.IdMarcaCelular
LEFT  JOIN dbo.CelularesModelos mo            ON mo.IdModeloCelular    = e.IdModeloCelular
LEFT  JOIN dbo.CelularesCompanias co          ON co.IdCompaniaCelular  = e.IdCompaniaCelular
LEFT  JOIN dbo.ActivoFijoUsuariosAsignados ua ON ua.IdUsuarioAsignado  = e.IdUsuarioAsignado
WHERE f.Token = @Token";

    const string SQL_FIRMAR = @"
UPDATE dbo.CelularesFirmas
   SET Estado          = N'Firmada',
       FechaFirma      = GETDATE(),
       NombreFirmante  = @Nombre,
       CorreoFirmante  = @Correo,
       FirmaTexto      = @Firma,
       HashDocumento   = @Hash,
       IpCliente       = @Ip
 WHERE Token = @Token
   AND Estado = N'Pendiente'";

    const string SQL_EXPIRAR = @"
UPDATE dbo.CelularesFirmas
   SET Estado = N'Expirada'
 WHERE Token = @Token
   AND Estado = N'Pendiente'";

    const string SQL_PDF = @"
SELECT TOP (1) v.MimeType, v.NombreOriginal, v.Contenido
FROM dbo.CelularesResponsivaVersiones v
INNER JOIN dbo.CelularesFirmas f ON f.IdCelular = v.IdCelular
WHERE f.Token = @Token
  AND (f.IdResponsivaVersion IS NULL OR v.IdVersionResponsiva = f.IdResponsivaVersion)
ORDER BY v.NumeroVersion DESC";

    /* =====================================================================
       ARRANQUE  (equivale al ProcessRequest del handler)
       ===================================================================== */

    void Page_Load(object sender, EventArgs e)
    {
        HttpContext ctx = Context;

        /* Una liga firmada no debe quedarse en la caché del teléfono. */
        ctx.Response.Cache.SetCacheability(HttpCacheability.NoCache);
        ctx.Response.Cache.SetNoStore();
        ctx.Response.Cache.SetExpires(new DateTime(1990, 1, 1));

        try
        {
            string accion = (ctx.Request.QueryString["a"] ?? "").Trim().ToLowerInvariant();

            /* Prueba de vida: no toca SQL ni revela nada. Sirve para saber si
               el archivo compila y corre ANTES de pegar la cadena. */
            if (accion == "ping")
            {
                Ping(ctx);
                return;
            }

            string cadena = CADENA_DIRECTA.Trim();
            if (cadena.Length == 0)
            {
                /* El mensaje visible es para quien está firmando; el detalle
                   (letra chica, también visible en el teléfono) es el dato que
                   necesita el área de sistemas para arreglarlo sin adivinar. */
                Fallo(ctx, 500, "SIN_CONFIGURAR",
                    "Esta página todavía no está configurada. Avisa al área de sistemas.",
                    "Falta la cadena de conexión: abre firma.aspx y pega la cadena "
                    + "entre las comillas de CADENA_DIRECTA (Server, Database, User Id y "
                    + "Password), después vuelve a subir el archivo. Comprobación: "
                    + ctx.Request.Path + "?a=sql. Si ya la pegaste, el hosting "
                    + "todavía está sirviendo el archivo viejo: /prueba.aspx dice si "
                    + "la cadena que ve el servidor está puesta o vacía.");
                return;
            }

            /* Prueba de conexión: dice QUÉ dato de la cadena falla (sin
               mostrar la cadena ni el nombre del servidor). Se usa después
               de pegar CADENA_DIRECTA, sin necesitar un token válido. */
            if (accion == "sql")
            {
                ProbarSql(ctx);
                return;
            }

            bool esPost = string.Equals(ctx.Request.HttpMethod, "POST",
                                        StringComparison.OrdinalIgnoreCase);

            /* El token puede viajar en DOS lugares y se miran los dos:
                 - en la LIGA (?token=...): lo usan el GET de la ficha y el PDF.
                 - en el CUERPO del formulario: así lo manda el envío de la firma
                   (la página hace fetch a firma.aspx sin ?token=).

               Antes sólo se aceptaba el de la liga y se rechazaba ANTES de
               llegar a Guardar(): la ficha se veía completa, pero al pulsar
               "Firmar responsiva" salía "la liga no es válida o está
               incompleta". Por eso ahora, en POST, manda el token del cuerpo. */
            string token = NormalizarToken(ctx.Request.QueryString["token"]);

            if (esPost)
            {
                string enCuerpo = NormalizarToken(ctx.Request.Form["token"]);
                if (enCuerpo.Length > 0)
                {
                    /* Si llegan los dos y no son el mismo, no se adivina cuál
                       es el bueno: se rechaza el envío. */
                    if (token.Length > 0 && !string.Equals(enCuerpo, token, StringComparison.Ordinal))
                    {
                        Fallo(ctx, 400, "TOKEN_INVALIDO",
                            "La liga no coincide con los datos del envío. Abre otra vez la "
                            + "liga original y vuelve a firmar.", "");
                        return;
                    }
                    token = enCuerpo;
                }
            }

            if (token.Length == 0)
            {
                Fallo(ctx, 400, "TOKEN_INVALIDO",
                    "La liga no es válida o está incompleta. Pide a la persona que te la "
                    + "compartió que la genere de nuevo desde el sistema de celulares.", "");
                return;
            }

            if (accion == "pdf")
            {
                ServirPdf(ctx, cadena, token);
                return;
            }

            if (esPost)
            {
                Guardar(ctx, cadena, token);
                return;
            }

            DevolverFicha(ctx, cadena, token);
        }
        catch (HttpRequestValidationException)
        {
            /* ASP.NET bloquea cuerpos con "<" o "&#". Se contesta en JSON en
               vez de dejar caer un 500 feo del hosting. */
            Fallo(ctx, 400, "CARACTERES",
                "Los datos enviados contienen caracteres que no están permitidos. "
                + "Revisa el nombre y vuelve a intentarlo.", "");
        }
        catch (System.Threading.ThreadAbortException)
        {
            throw;
        }
        catch (Exception ex)
        {
            Fallo(ctx, 500, "ERROR_INTERNO",
                "No se pudo completar la operación. Avisa al área de sistemas.", ex.Message);
        }
    }

    /* Respuesta de vida. Contesta sólo lo que ya es público (versión del
       framework) y comprueba que System.Data quedó referenciado de verdad. */
    static void Ping(HttpContext ctx)
    {
        string sql;
        try
        {
            sql = "System.Data " + typeof(SqlConnection).Assembly.GetName().Version.ToString();
        }
        catch (Exception ex)
        {
            sql = "FALLA -> " + ex.GetType().Name;
        }

        StringBuilder b = new StringBuilder();
        b.Append("{\"ok\":true");
        Campo(b, "ping", "firma.aspx");
        Campo(b, "version", VERSION_PAQUETE);
        Campo(b, "framework", Environment.Version.ToString());
        Campo(b, "sql", sql);
        b.Append(",\"configurada\":").Append(CADENA_DIRECTA.Trim().Length > 0 ? "true" : "false");

        /* Huella de lo que quedó PUBLICADO. Sirve para distinguir "ya subí el
           archivo configurado" de "el hosting sigue sirviendo el viejo", que
           era justo la duda: el mensaje de "falta configurar" sólo aparece si
           la constante está vacía EN EL ARCHIVO QUE CORRE EL HOSTING.
           Se muestra servidor, base y usuario (no son secretos: el usuario se
           llama igual que la base) y sólo SI hay contraseña, nunca cuál. */
        string servidor = "VACIA";
        string baseDatos = "";
        string usuario = "";
        string hayClave = "false";
        string cadenaActual = CADENA_DIRECTA.Trim();
        if (cadenaActual.Length > 0)
        {
            try
            {
                SqlConnectionStringBuilder armador = new SqlConnectionStringBuilder(cadenaActual);
                servidor = armador.DataSource;
                baseDatos = armador.InitialCatalog;
                usuario = armador.UserID;
                hayClave = armador.Password.Length > 0 ? "true" : "false";
            }
            catch (Exception)
            {
                servidor = "CADENA_MAL_FORMADA";
            }
        }
        Campo(b, "servidor", servidor);
        Campo(b, "base", baseDatos);
        Campo(b, "usuario", usuario);
        b.Append(",\"clavePuesta\":").Append(hayClave);
        b.Append("}");
        EscribirJson(ctx, 200, b.ToString());
    }

    /* Prueba de conexión. Abre y cierra una conexión de verdad y traduce el
       error de SQL Server a una etiqueta corta: así se sabe CUÁL de los cuatro
       datos está mal sin revelar la cadena, el usuario ni el servidor.
       Siempre contesta 200 con JSON (el hosting borra los cuerpos de error). */
    static void ProbarSql(HttpContext ctx)
    {
        string clase = "OK";
        int numero = 0;

        try
        {
            using (SqlConnection conexion = new SqlConnection(CADENA_DIRECTA.Trim()))
            {
                conexion.Open();
                using (SqlCommand orden = new SqlCommand("SELECT 1", conexion))
                {
                    orden.CommandTimeout = 10;
                    orden.ExecuteScalar();
                }
            }
        }
        catch (SqlException ex)
        {
            numero = ex.Number;
            clase = ClaseSql(ex.Number);
        }
        catch (Exception ex)
        {
            /* Timeout, formato de cadena inválido, etc. */
            clase = ex.GetType().Name;
        }

        StringBuilder b = new StringBuilder();
        b.Append("{\"ok\":").Append(clase == "OK" ? "true" : "false");
        Campo(b, "clase", clase);
        b.Append(",\"numero\":").Append(numero.ToString());
        Campo(b, "ayuda", AyudaSql(clase));
        b.Append("}");
        EscribirJson(ctx, 200, b.ToString());
    }

    static string ClaseSql(int numero)
    {
        if (numero == 18456) { return "USUARIO_O_CLAVE"; }
        if (numero == 4060) { return "SIN_ACCESO_A_LA_BASE"; }
        if (numero == 229 || numero == 230 || numero == 262 || numero == 300) { return "SIN_PERMISO"; }
        if (numero == 40615 || numero == 40532) { return "FIREWALL"; }
        if (numero == 53 || numero == 2 || numero == 26 || numero == 11001) { return "SERVIDOR_NO_ENCONTRADO"; }
        if (numero == 40 || numero == 35 || numero == 20 || numero == 233 || numero == 64) { return "CIFRADO_O_TLS"; }
        if (numero == 10054 || numero == 10060) { return "CONEXION_CORTADA"; }
        return "OTRO";
    }

    static string AyudaSql(string clase)
    {
        if (clase == "OK") { return "La cadena funciona: ya se puede firmar."; }
        if (clase == "USUARIO_O_CLAVE") { return "Revisa User Id y Password (clave vencida o mal copiada)."; }
        if (clase == "SIN_ACCESO_A_LA_BASE") { return "Revisa Database: debe ser copervaservicios_ con guion bajo final."; }
        if (clase == "SIN_PERMISO") { return "El usuario existe pero no puede leer la base: pide permisos al proveedor."; }
        if (clase == "SERVIDOR_NO_ENCONTRADO") { return "Revisa Server y el puerto; van juntos con coma, sin espacios."; }
        if (clase == "CIFRADO_O_TLS" || clase == "CONEXION_CORTADA")
        {
            return "Agrega Encrypt=True;TrustServerCertificate=True; al final de la cadena.";
        }
        if (clase == "FIREWALL") { return "El servidor rechaza esta IP: permite el rango del hosting."; }
        return "Revisa la cadena completa; el numero es el error de SQL Server.";
    }

    /* =====================================================================
       TOKEN
       ===================================================================== */

    static string NormalizarToken(string crudo)
    {
        string valor = (crudo ?? "").Trim();
        if (valor.Length == 0) { return ""; }
        if (RE_GUID.IsMatch(valor)) { return valor.ToLowerInvariant(); }

        /* Tolerancia: un GUID sin guiones también se acepta y se rearma. */
        string limpio = Regex.Replace(valor, "[^0-9a-fA-F]", "");
        if (limpio.Length != 32) { return ""; }
        return (limpio.Substring(0, 8) + "-" + limpio.Substring(8, 4) + "-"
              + limpio.Substring(12, 4) + "-" + limpio.Substring(16, 4) + "-"
              + limpio.Substring(20)).ToLowerInvariant();
    }

    /* =====================================================================
       LECTURA DE LA SOLICITUD  (sólo SELECT)
       ===================================================================== */

    static DataRow LeerSolicitud(string cadena, string token)
    {
        using (SqlConnection conexion = new SqlConnection(cadena))
        using (SqlCommand orden = new SqlCommand(SQL_SOLICITUD, conexion))
        {
            orden.Parameters.Add("@Token", SqlDbType.UniqueIdentifier).Value = new Guid(token);
            using (SqlDataAdapter adaptador = new SqlDataAdapter(orden))
            {
                DataTable tabla = new DataTable();
                adaptador.Fill(tabla);
                return tabla.Rows.Count > 0 ? tabla.Rows[0] : null;
            }
        }
    }

    /* Devuelve null si la solicitud se puede firmar. Si no, deja el código
       HTTP, el motivo y el mensaje para el teléfono. */
    static string RevisarEstado(DataRow fila, out int codigo, out string motivo)
    {
        codigo = 409;
        motivo = "ESTADO";

        string estado = Texto(fila["Estado"]);
        string fecha = Texto(fila["FechaFirma"]);

        if (estado.Length == 0
            || string.Equals(estado, "Pendiente", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        if (string.Equals(estado, "Firmada", StringComparison.OrdinalIgnoreCase))
        {
            codigo = 409;
            motivo = "YA_FIRMADA";
            return "Esta responsiva ya fue firmada"
                + (fecha.Length > 0 ? " el " + fecha : "")
                + ". No hace falta firmarla otra vez: ya puedes cerrar esta ventana.";
        }

        if (string.Equals(estado, "Cancelada", StringComparison.OrdinalIgnoreCase))
        {
            codigo = 409;
            motivo = "CANCELADA";
            return "Esta solicitud de firma fue cancelada desde el sistema. "
                + "Pide que te generen una nueva liga.";
        }

        if (string.Equals(estado, "Expirada", StringComparison.OrdinalIgnoreCase))
        {
            codigo = 410;
            motivo = "EXPIRADA";
            return "La liga de firma expiró: duran "
                + DIAS_VIGENCIA.ToString(CultureInfo.InvariantCulture)
                + " días. Pide que te compartan una nueva.";
        }

        return "La solicitud está en un estado que no permite firmar (" + estado + ").";
    }

    /* =====================================================================
       GET -> ficha en JSON
       ===================================================================== */

    static void DevolverFicha(HttpContext ctx, string cadena, string token)
    {
        DataRow fila = LeerSolicitud(cadena, token);
        if (fila == null)
        {
            Fallo(ctx, 404, "NO_EXISTE",
                "Esta liga de firma no existe o fue eliminada. Pide que te compartan una nueva.", "");
            return;
        }

        /* Liga vencida: se marca en la base y se avisa. */
        if (Entero(fila["Dias"]) > DIAS_VIGENCIA)
        {
            MarcarExpirada(cadena, token);
            Fallo(ctx, 410, "EXPIRADA",
                "La liga de firma expiró: duran "
                + DIAS_VIGENCIA.ToString(CultureInfo.InvariantCulture)
                + " días. Pide que te compartan una nueva.", "");
            return;
        }

        int codigo;
        string motivo;
        string bloqueo = RevisarEstado(fila, out codigo, out motivo);
        if (bloqueo != null)
        {
            Fallo(ctx, codigo, motivo, bloqueo, "");
            return;
        }

        string marca  = Texto(fila["Marca"]);
        string modelo = Texto(fila["Modelo"]);

        /* Nombre y correo: lo que ya sabemos del responsable. La página los
           muestra BLOQUEADOS, así que esto es lo único que el firmante ve. */
        string nombre = NombreDeLaFicha(fila);
        string correo = CorreoDeLaFicha(fila);

        StringBuilder b = new StringBuilder();
        b.Append("{\"ok\":true");
        Campo(b, "equipo",         Texto(fila["NombreTelefono"]));
        Campo(b, "marcaModelo",    (marca.Length == 0 && modelo.Length == 0) ? "" : marca + " / " + modelo);
        Campo(b, "linea",          Texto(fila["NoTelefono"]));
        Campo(b, "compania",       Texto(fila["Compania"]));
        Campo(b, "responsable",    Texto(fila["Responsable"]));
        Campo(b, "fechaSolicitud", Texto(fila["FechaSolicitud"]));
        Campo(b, "observaciones",  Texto(fila["Observaciones"]));
        Campo(b, "nombreSugerido", nombre);
        Campo(b, "correoSugerido", correo);
        /* ¿Se pueden editar en el teléfono? NO cuando el dato ya existe: lo
           que viene de la base es el dato del responsable y la firma no puede
           quedar a nombre de otra persona. Sólo se libera si viene vacío. */
        b.Append(",\"nombreFijo\":").Append(nombre.Length > 0 ? "true" : "false");
        b.Append(",\"correoFijo\":").Append(correo.Length > 0 ? "true" : "false");
        b.Append(",\"tienePdf\":").Append(Entero(fila["TienePdf"]) == 1 ? "true" : "false");
        /* Ruta ABSOLUTA de este propio archivo (p. ej. /firma.aspx). Se toma de
           la petición para que el enlace del PDF apunte siempre donde el
           archivo quedó publicado de verdad, sin repetir la ruta a mano. */
        Campo(b, "pdf", ctx.Request.Path + "?a=pdf&token=" + HttpUtility.UrlEncode(token));
        b.Append("}");

        EscribirJson(ctx, 200, b.ToString());
    }

    /* =====================================================================
       POST -> guardar la firma  (el único UPDATE)
       ===================================================================== */

    /* El token llega YA resuelto (cuerpo del formulario o liga): lo decide
       Page_Load, en un solo lugar, para que el GET y el POST no puedan
       discrepar. Aquí ya se sabe que es un GUID con formato válido. */
    static void Guardar(HttpContext ctx, string cadena, string token)
    {
        /* La firma y la aceptación sí vienen del navegador y se revisan
           primero: son comprobaciones baratas que evitan tocar la base cuando
           el envío viene incompleto. */
        string firma  = Texto(ctx.Request.Form["firma"]);
        string acepto = Texto(ctx.Request.Form["acepto"]);

        if (acepto != "1")
        {
            Fallo(ctx, 400, "SIN_ACEPTO",
                "Marca la casilla de aceptación antes de firmar.", "");
            return;
        }
        if (!firma.StartsWith("data:image/png;base64,", StringComparison.OrdinalIgnoreCase))
        {
            Fallo(ctx, 400, "SIN_FIRMA", "Falta tu firma: dibújala otra vez en el recuadro.", "");
            return;
        }
        if (firma.Length < MINIMO_FIRMA)
        {
            Fallo(ctx, 400, "FIRMA_VACIA",
                "El recuadro de la firma está vacío. Dibújala y vuelve a intentarlo.", "");
            return;
        }
        if (firma.Length > LIMITE_FIRMA)
        {
            Fallo(ctx, 400, "FIRMA_GRANDE",
                "La firma es demasiado grande. Borra el recuadro y vuelve a firmar.", "");
            return;
        }

        DataRow fila = LeerSolicitud(cadena, token);
        if (fila == null)
        {
            Fallo(ctx, 404, "NO_EXISTE",
                "Esta liga de firma no existe o fue eliminada. Pide que te compartan una nueva.", "");
            return;
        }

        /* NOMBRE Y CORREO: mandan los de la base.
           En la página esos dos campos están bloqueados, así que un envío con
           otro nombre sólo puede venir de alguien que editó la página a mano
           (o de un navegador viejo). Por eso aquí NO se confía en el
           formulario: se guarda el dato del responsable tal como está en la
           base. Lo que llegue del navegador se usa únicamente cuando la base
           no tiene el dato, para no dejar a nadie sin poder firmar. */
        string nombre = NombreDeLaFicha(fila);
        if (nombre.Length == 0) { nombre = Texto(ctx.Request.Form["nombre"]); }
        string correo = CorreoDeLaFicha(fila);
        if (correo.Length == 0) { correo = Texto(ctx.Request.Form["correo"]); }

        if (nombre.Length < 5)
        {
            Fallo(ctx, 400, "SIN_NOMBRE", "Escribe tu nombre completo.", "");
            return;
        }
        if (nombre.Length > 200)
        {
            Fallo(ctx, 400, "NOMBRE_LARGO",
                "El nombre es demasiado largo (máximo 200 caracteres).", "");
            return;
        }
        if (correo.Length > 200 || !CorreoValido(correo))
        {
            Fallo(ctx, 400, "CORREO", "El correo electrónico no tiene un formato válido.", "");
            return;
        }

        if (Entero(fila["Dias"]) > DIAS_VIGENCIA)
        {
            MarcarExpirada(cadena, token);
            Fallo(ctx, 410, "EXPIRADA",
                "La liga de firma expiró: duran "
                + DIAS_VIGENCIA.ToString(CultureInfo.InvariantCulture)
                + " días. Pide que te compartan una nueva.", "");
            return;
        }

        int codigo;
        string motivo;
        string bloqueo = RevisarEstado(fila, out codigo, out motivo);
        if (bloqueo != null)
        {
            Fallo(ctx, codigo, motivo, bloqueo, "");
            return;
        }

        string hash = Sha256Hex(firma + "|" + token);
        int filas = GuardarFirma(cadena, token, nombre, correo, firma, hash);

        if (filas == 0)
        {
            /* Sólo se llega aquí si el estado cambió entre la lectura y el
               UPDATE: el "AND Estado = 'Pendiente'" lo atajó. */
            Fallo(ctx, 409, "CAMBIADA",
                "La solicitud cambió de estado mientras firmabas. "
                + "Pide que te compartan una liga nueva.", "");
            return;
        }

        StringBuilder b = new StringBuilder();
        b.Append("{\"ok\":true");
        Campo(b, "titulo", "Firma registrada");
        Campo(b, "mensaje", "Listo, " + nombre + ". Tu firma quedó registrada el "
            + DateTime.Now.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)
            + ". Ya puedes cerrar esta ventana.");
        b.Append("}");
        EscribirJson(ctx, 200, b.ToString());
    }

    static int GuardarFirma(string cadena, string token, string nombre,
                            string correo, string firma, string hash)
    {
        using (SqlConnection conexion = new SqlConnection(cadena))
        using (SqlCommand orden = new SqlCommand(SQL_FIRMAR, conexion))
        {
            orden.Parameters.Add("@Token", SqlDbType.UniqueIdentifier).Value = new Guid(token);
            orden.Parameters.Add("@Nombre", SqlDbType.NVarChar, 200).Value = nombre;
            orden.Parameters.Add("@Correo", SqlDbType.NVarChar, 200).Value =
                correo.Length > 0 ? (object)correo : DBNull.Value;
            orden.Parameters.Add("@Firma", SqlDbType.NVarChar, -1).Value = firma;
            orden.Parameters.Add("@Hash", SqlDbType.VarChar, 128).Value = hash;

            string ip = IpCliente();
            orden.Parameters.Add("@Ip", SqlDbType.VarChar, 64).Value =
                ip.Length > 0 ? (object)ip : DBNull.Value;

            conexion.Open();
            return orden.ExecuteNonQuery();
        }
    }

    static void MarcarExpirada(string cadena, string token)
    {
        try
        {
            using (SqlConnection conexion = new SqlConnection(cadena))
            using (SqlCommand orden = new SqlCommand(SQL_EXPIRAR, conexion))
            {
                orden.Parameters.Add("@Token", SqlDbType.UniqueIdentifier).Value = new Guid(token);
                conexion.Open();
                orden.ExecuteNonQuery();
            }
        }
        catch (Exception)
        {
            /* Si el usuario de la web no tuviera permiso de UPDATE, el aviso
               de liga vencida se da igual: no vale la pena romper la página. */
        }
    }

    /* =====================================================================
       PDF DE LA RESPONSIVA  (sólo lectura)
       ===================================================================== */

    static void ServirPdf(HttpContext ctx, string cadena, string token)
    {
        string tipo = "application/pdf";
        string nombreArchivo = "responsiva.pdf";
        byte[] contenido = null;

        using (SqlConnection conexion = new SqlConnection(cadena))
        using (SqlCommand orden = new SqlCommand(SQL_PDF, conexion))
        {
            orden.Parameters.Add("@Token", SqlDbType.UniqueIdentifier).Value = new Guid(token);
            conexion.Open();
            using (SqlDataReader lector = orden.ExecuteReader())
            {
                if (lector.Read())
                {
                    if (!lector.IsDBNull(0)) { tipo = Texto(lector.GetValue(0)); }
                    if (!lector.IsDBNull(1)) { nombreArchivo = Texto(lector.GetValue(1)); }
                    contenido = lector.IsDBNull(2) ? null : (byte[])lector.GetValue(2);
                }
            }
        }

        if (contenido == null || contenido.Length == 0)
        {
            Fallo(ctx, 404, "SIN_PDF",
                "Esta solicitud no tiene un PDF de responsiva adjunto, "
                + "así que no hay nada que descargar.", "");
            return;
        }

        if (tipo.Length == 0) { tipo = "application/pdf"; }
        if (nombreArchivo.Length == 0) { nombreArchivo = "responsiva.pdf"; }
        nombreArchivo = Regex.Replace(nombreArchivo, "[\r\n\"\\\\/:*?<>|]", "_");

        ctx.Response.Clear();
        ctx.Response.ClearHeaders();
        ctx.Response.StatusCode = 200;
        ctx.Response.ContentType = tipo;
        ctx.Response.AddHeader("Content-Disposition", "inline; filename=\"" + nombreArchivo + "\"");
        ctx.Response.AddHeader("X-Content-Type-Options", "nosniff");
        ctx.Response.BinaryWrite(contenido);
        ctx.Response.Flush();
    }

    /* =====================================================================
       AYUDAS
       ===================================================================== */

    static void EscribirJson(HttpContext ctx, int codigo, string cuerpo)
    {
        /* El estado HTTP va SIEMPRE en 200, aunque `codigo` diga otra cosa.
           Motivo: los hostings compartidos (el nuestro incluido) sustituyen el
           cuerpo de las respuestas 4xx/5xx por su propia página de error, con
           lo que una página que SÍ corre pero no puede conectar a SQL se ve
           exactamente igual que una que no compila: "500 sin cuerpo". Con 200
           el JSON siempre llega y el motivo real se puede leer desde el
           teléfono y desde el botón «Probar» de la aplicación. El código
           pensado para el cliente viaja en el campo "codigo". */
        ctx.Response.Clear();
        ctx.Response.StatusCode = 200;
        ctx.Response.TrySkipIisCustomErrors = true;
        ctx.Response.ContentType = "application/json; charset=utf-8";
        ctx.Response.AddHeader("X-Content-Type-Options", "nosniff");
        ctx.Response.AddHeader("X-Firma-Codigo", codigo.ToString());
        ctx.Response.Write(cuerpo);
        ctx.Response.Flush();
    }

    static void Fallo(HttpContext ctx, int codigo, string motivo, string mensaje, string detalle)
    {
        StringBuilder b = new StringBuilder();
        b.Append("{\"ok\":false");
        b.Append(",\"codigo\":").Append(codigo);
        Campo(b, "motivo", motivo);
        Campo(b, "mensaje", mensaje);
        if (!string.IsNullOrEmpty(detalle)) { Campo(b, "detalle", detalle); }
        b.Append("}");
        EscribirJson(ctx, codigo, b.ToString());
    }

    /* Agrega  ,"clave":"valor"  (siempre escapado). */
    static void Campo(StringBuilder b, string clave, string valor)
    {
        b.Append(",\"").Append(Esc(clave)).Append("\":\"").Append(Esc(valor)).Append("\"");
    }

    static string Esc(string valor)
    {
        /* El JSON sale SIEMPRE en ASCII puro: todo lo que no sea imprimible
           ASCII se manda como \uXXXX (lo entiende cualquier navegador).
           Motivo real, medido en este hosting: el compilador de ASP.NET lee
           el .aspx con una codificación distinta de UTF-8 (el sitio tiene un
           web.config heredado arriba de la raíz), así que "página" quedaba
           guardado en el ensamblado como "pÃ¡gina" y el teléfono lo mostraba
           así. Con ASCII puro el problema desaparece sin tocar la
           configuración del hosting, y de paso protege los nombres con
           acentos que vienen de la base (p. ej. "José Pérez"). */
        if (string.IsNullOrEmpty(valor)) { return ""; }
        StringBuilder b = new StringBuilder(valor.Length + 8);
        for (int i = 0; i < valor.Length; i++)
        {
            char c = valor[i];
            switch (c)
            {
                case '"':  b.Append("\\\""); break;
                case '\\': b.Append("\\\\"); break;
                case '\b': b.Append("\\b"); break;
                case '\f': b.Append("\\f"); break;
                case '\n': b.Append("\\n"); break;
                case '\r': b.Append("\\r"); break;
                case '\t': b.Append("\\t"); break;
                default:
                    if (c < ' ' || c > '\u007E' || c == '\u2028' || c == '\u2029')
                    {
                        b.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                    }
                    else
                    {
                        b.Append(c);
                    }
                    break;
            }
        }
        return b.ToString();
    }

    /* La IP la pone el servidor: nunca se confía en lo que mande el teléfono.
       Se prefiere la IP real de la conexión (UserHostAddress). Sólo cuando esa
       IP es interna o de loopback (IIS detrás de un proxy) se recurre a la
       ÚLTIMA entrada de X-Forwarded-For: es la que agregó el proxy más cercano,
       mientras que las de la izquierda las puede inventar el cliente. */
    static string IpCliente()
    {
        string valor = "";
        try
        {
            HttpContext ctx = HttpContext.Current;
            string conexion = (ctx.Request.UserHostAddress ?? "").Trim();
            if (conexion.Length > 0 && !EsIpInterna(conexion)) { valor = conexion; }
            if (valor.Length == 0)
            {
                string reenviada = ctx.Request.ServerVariables["HTTP_X_FORWARDED_FOR"];
                if (!string.IsNullOrEmpty(reenviada))
                {
                    int coma = reenviada.LastIndexOf(',');
                    valor = coma >= 0 ? reenviada.Substring(coma + 1) : reenviada;
                }
            }
            if (valor.Length == 0) { valor = conexion; }
        }
        catch (Exception)
        {
            valor = "";
        }
        valor = (valor ?? "").Trim();
        if (valor.Length > 64) { valor = valor.Substring(0, 64); }
        return valor;
    }

    /* Rangos que no identifican al cliente en internet. */
    static bool EsIpInterna(string ip)
    {
        if (ip == null || ip.Length == 0) { return true; }
        if (ip == "::1") { return true; }
        if (ip.StartsWith("127.", StringComparison.Ordinal)) { return true; }
        if (ip.StartsWith("10.", StringComparison.Ordinal)) { return true; }
        if (ip.StartsWith("192.168.", StringComparison.Ordinal)) { return true; }
        if (ip.StartsWith("169.254.", StringComparison.Ordinal)) { return true; }
        if (ip.StartsWith("fe80", StringComparison.OrdinalIgnoreCase)) { return true; }
        /* 172.16.0.0 - 172.31.255.255 */
        if (ip.StartsWith("172.", StringComparison.Ordinal))
        {
            int punto = ip.IndexOf('.', 4);
            if (punto > 4)
            {
                int segundo;
                string trozo = ip.Substring(4, punto - 4);
                if (int.TryParse(trozo, out segundo) && segundo >= 16 && segundo <= 31) { return true; }
            }
        }
        return false;
    }

    static string Sha256Hex(string texto)
    {
        using (SHA256 algoritmo = SHA256.Create())
        {
            byte[] hash = algoritmo.ComputeHash(Encoding.UTF8.GetBytes(texto ?? ""));
            StringBuilder armado = new StringBuilder(hash.Length * 2);
            for (int i = 0; i < hash.Length; i++)
            {
                armado.Append(hash[i].ToString("x2", CultureInfo.InvariantCulture));
            }
            return armado.ToString();
        }
    }

    /* El correo es opcional: vacío es válido. */
    static bool CorreoValido(string valor)
    {
        if (string.IsNullOrEmpty(valor)) { return true; }
        return RE_CORREO.IsMatch(valor);
    }

    /* Nombre y correo del responsable, con el mismo orden de preferencia en
       los dos lados (ficha y guardado):
         nombre: lo que ya se firmó antes -> el Responsable del equipo.
         correo: lo que ya se firmó antes -> la cuenta del usuario -> el
                 correo anotado en el teléfono.
       Se usan en la ficha (para mostrarlos) y al guardar (para no confiar en
       lo que mande el navegador). */
    static string NombreDeLaFicha(DataRow fila)
    {
        string nombre = Texto(fila["NombreFirmante"]);
        if (nombre.Length == 0) { nombre = Texto(fila["Responsable"]); }
        return nombre;
    }

    static string CorreoDeLaFicha(DataRow fila)
    {
        string correo = Texto(fila["CorreoFirmante"]);
        if (correo.Length == 0) { correo = Texto(fila["CorreoUsuario"]); }
        if (correo.Length == 0) { correo = Texto(fila["CorreoAsignado"]); }
        return correo;
    }

    static string Texto(object valor)
    {
        if (valor == null || valor == DBNull.Value) { return ""; }
        return Convert.ToString(valor, CultureInfo.InvariantCulture).Trim();
    }

    static int Entero(object valor)
    {
        int numero;
        return int.TryParse(Texto(valor), NumberStyles.Integer,
                            CultureInfo.InvariantCulture, out numero) ? numero : 0;
    }
</script>
