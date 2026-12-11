﻿<%@ Page Language="C#" %>
<%@ Assembly Name="System.Data" %>
<%@ Import Namespace="System" %>
<%@ Import Namespace="System.Data.SqlClient" %>
<%@ Import Namespace="System.IO" %>
<%@ Import Namespace="System.Text.RegularExpressions" %>
<%@ Import Namespace="System.Web" %>
<%-- =======================================================================
     SONDA · ¿este hosting puede ejecutar la API de firma (.aspx)?
     -----------------------------------------------------------------------
     Se sube junto con firma.aspx y contesta tres preguntas de una vez:

        1. ¿Se compila y ejecuta una página .aspx?
              -> si ves "OK-ASPX" y este informe, SÍ.

        2. ¿Se puede referenciar System.Data (SQL Server)?
              -> esta página lleva  <%@ Assembly Name="System.Data" %>  y usa
                 SqlConnection como TIPO EN TIEMPO DE COMPILACIÓN. Si el
                 hosting no pudiera referenciar System.Data, ESTA página no
                 compilaría y verías un 500. O sea: ver el informe ya prueba
                 que firma.aspx también va a compilar.
              -> OJO: la versión anterior de esta sonda usaba Type.GetType()
                 por reflexión y decía "System.Data NO ENCONTRADO". Era un
                 FALSO NEGATIVO: en confianza parcial la reflexión no puede
                 cargar ensamblados por nombre parcial. No le hagas caso al
                 dato viejo: vale lo que diga ESTA página.

        3. ¿Dónde quedaron los archivos?
              -> lista la raíz real del sitio (d:\...\copervaservicios\).

     CÓMO SE INTERPRETA
        OK-ASPX aquí, pero /firma.aspx?a=ping da 500
            -> raro: revisa que firma.aspx esté subido y con el tamaño que
               imprime este mismo informe en la línea "/firma.aspx bytes"
               (compáralo con el tamaño del archivo dentro del .zip).

        /firma.aspx?a=ping contesta JSON
            -> firma.aspx compila y corre. Ahí ya sólo falta la cadena de
               conexión. Si dice "configurada": true, prueba con un token.

        Las dos dan 500
            -> hay un Web.config en la raíz (bórralo) o la aplicación
               ASP.NET del panel está detenida.

     Abre:      https://TU-HOST/prueba.aspx
     Bórralo del hosting cuando termines el diagnóstico.
     ======================================================================= --%>
<script runat="server">
    void Page_Load(object sender, EventArgs e)
    {
        Response.ContentType = "text/plain; charset=utf-8";
        Response.Cache.SetCacheability(HttpCacheability.NoCache);
        Response.Write("OK-ASPX\r\n");
        Response.Write("El hosting SI compila y ejecuta paginas .aspx.\r\n\r\n");

        Linea("Framework", Environment.Version.ToString());
        Linea("App (ruta)", AppDomain.CurrentDomain.BaseDirectory);
        Linea("Web.config", AppDomain.CurrentDomain.SetupInformation.ConfigurationFile);
        Linea("Raiz fisica", Server.MapPath("/"));
        Linea("APPL_PHYSICAL", Request.ServerVariables["APPL_PHYSICAL_PATH"]);
        Linea("Peticion", Request.HttpMethod + " " + Request.Url.ToString());
        Linea("Temp ASP.NET", HttpRuntime.CodegenDir);

        /* ¿Con qué codificación compiló el hosting ESTE archivo?
           El literal de abajo está acentuado a propósito. Si contesta
           "correcto", el compilador leyó el archivo en UTF-8 y los mensajes
           salen con acentos bien. Si contesta "MAL" con dos caracteres
           (U+00C3 U+00A1), el sitio está compilando los .aspx con otra
           codificación: eso era lo que hacía que el teléfono mostrara
           "pÃ¡gina". El JSON de la API ya no depende de eso (viaja en ASCII),
           pero este dato sirve para saber si el resto del sitio sí. */
        string acentuado = "á";
        System.Text.StringBuilder hex = new System.Text.StringBuilder();
        for (int i = 0; i < acentuado.Length; i++)
        {
            if (i > 0) { hex.Append(' '); }
            hex.Append("U+").Append(((int)acentuado[i]).ToString("X4",
                System.Globalization.CultureInfo.InvariantCulture));
        }
        Linea("Acentos", (acentuado.Length == 1 && acentuado[0] == '\u00E1')
            ? "correcto (1 caracter, U+00E1)"
            : "MAL (" + acentuado.Length + " caracteres: " + hex
              + ")  <-- el hosting compila los .aspx con otra codificacion");

        /* System.Data como TIPO, no por reflexión: si el hosting no pudiera
           referenciarlo, este archivo no compilaría y no verías el informe. */
        try
        {
            Linea("System.Data", "OK ("
                + typeof(SqlConnection).Assembly.GetName().Version.ToString()
                + ")  <-- compilado contra el, no por reflexion");
        }
        catch (Exception ex)
        {
            Linea("System.Data", "FALLA -> " + ex.GetType().Name + ": " + ex.Message);
        }

        try
        {
            Linea("Confianza", AppDomain.CurrentDomain.IsFullyTrusted
                ? "Total (full trust)"
                : "PARCIAL  <-- la reflexion falla, el codigo normal no");
        }
        catch (Exception ex)
        {
            Linea("Confianza", "no se pudo saber -> " + ex.GetType().Name);
        }

        Linea("Existe firma.aspx", File.Exists(Server.MapPath("/firma.aspx"))
            ? "SI" : "NO  <-- falta la API");

        /* Lo que de verdad importa cuando la pagina dice "falta configurar":
           si la constante CADENA_DIRECTA del archivo que CORRE EL HOSTING
           tiene texto o está vacía. Así se distingue "no la pegué" de "subí
           otro archivo / el hosting sigue con el viejo". Nunca muestra la
           cadena ni la contraseña: sólo si hay o no. */
        try
        {
            string ruta = Server.MapPath("/firma.aspx");
            if (File.Exists(ruta))
            {
                string texto = File.ReadAllText(ruta);
                Match hallada = Regex.Match(texto,
                    "CADENA_DIRECTA\\s*=\\s*\"([^\"]*)\"");
                if (!hallada.Success)
                {
                    Linea("Cadena en firma", "NO ENCONTRADA  <-- firma.aspx no es el de este paquete");
                }
                else
                {
                    string valor = hallada.Groups[1].Value.Trim();
                    Linea("Cadena en firma", valor.Length == 0
                        ? "VACIA  <-- por eso dice 'falta configurar'"
                        : "PUESTA (" + valor.Length.ToString(
                              System.Globalization.CultureInfo.InvariantCulture)
                          + " caracteres)  <-- bien");
                }
                Linea("/firma.aspx bytes", new FileInfo(ruta).Length.ToString(
                    System.Globalization.CultureInfo.InvariantCulture));
            }
        }
        catch (Exception ex)
        {
            Linea("Cadena en firma", "no se pudo leer -> " + ex.GetType().Name);
        }
        Linea("Existe Web.config", File.Exists(Server.MapPath("/Web.config"))
            ? "SI  <-- OJO: borralo, es lo que tumba el sitio"
            : "NO (correcto)");

        try
        {
            string[] archivos = Directory.GetFiles(Server.MapPath("/"));
            Response.Write("Archivos en / los primeros 60 (total " + archivos.Length + "):\r\n");
            for (int i = 0; i < archivos.Length && i < 60; i++)
            {
                Response.Write("      " + Path.GetFileName(archivos[i]) + "\r\n");
            }
        }
        catch (Exception ex)
        {
            Linea("Archivos en /", "FALLA -> " + ex.GetType().Name + ": " + ex.Message);
        }

        Response.Write("\r\n========== Siguiente paso: /firma.aspx?a=ping ==========\r\n");
        Response.Write("Debe contestar JSON con \"ok\":true y \"sql\":\"System.Data ...\".\r\n");
        Response.Write("Si eso sale, la API corre y solo falta la cadena de conexion.\r\n");
    }

    void Linea(string nombre, string valor)
    {
        Response.Write(nombre.PadRight(19, '.') + " " + (valor == null ? "(vacio)" : valor) + "\r\n");
    }
</script>
