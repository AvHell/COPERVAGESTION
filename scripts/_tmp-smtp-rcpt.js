/* Temporal: prueba el ciclo completo hasta DATA contra varios destinatarios y
   muestra la respuesta final de Gmail. Los destinatarios externos son buzones
   inexistentes a propósito: sólo interesa el código de Google, no entregar.
   Se borra al terminar. */
const { app } = require('electron');
const path = require('path');
const tls = require('tls');

app.setName('proyectoequipos');
app.setPath('userData', path.join(app.getPath('appData'), 'proyectoequipos'));

const credenciales = require('../src/js/correo/credenciales-smtp');
const cfg = credenciales.deFabrica();

const DESTINOS = [
    'soporte7@coperva.com',
    'memo_men192@hotmail.com',
    'diagnostico-inexistente-9931@gmail.com',
    'diagnostico-inexistente-9931@outlook.com'
];

function lector(socket) {
    let buffer = '';
    let resolver = null;
    socket.on('data', datos => {
        buffer += datos.toString('utf8');
        const lineas = buffer.split(/\r?\n/).filter(Boolean);
        if (/^\d{3} /.test(lineas[lineas.length - 1] || '') && resolver) {
            const texto = buffer.trim();
            buffer = '';
            const r = resolver;
            resolver = null;
            r(texto);
        }
    });
    return () => new Promise((ok, mal) => {
        resolver = ok;
        setTimeout(() => { if (resolver === ok) { const t = buffer.trim(); buffer = ''; resolver = null; ok(t || '(sin respuesta)'); } }, 9000);
        socket.once('error', mal);
    });
}

async function main() {
    const socket = tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host });
    const leer = lector(socket);
    await new Promise((ok, mal) => { socket.once('secureConnect', ok); socket.once('error', mal); });

    await leer(); // saludo
    socket.write('EHLO diagnostico.local\r\n'); await leer();
    socket.write('AUTH LOGIN\r\n'); await leer();
    socket.write(Buffer.from(cfg.user).toString('base64') + '\r\n'); await leer();
    socket.write(Buffer.from(cfg.password).toString('base64') + '\r\n'); await leer();

    for (const destino of DESTINOS) {
        socket.write(`MAIL FROM:<${cfg.user}>\r\n`); await leer();
        socket.write(`RCPT TO:<${destino}>\r\n`); await leer();
        socket.write('DATA\r\n');
        const listo = await leer();
        if (!/^354/.test(listo)) {
            console.log(destino.padEnd(46), '→ sin DATA:', listo.split('\r\n').pop());
            socket.write('RSET\r\n'); await leer();
            continue;
        }
        const cuerpo = [
            `From: TI CELULARES <${cfg.user}>`,
            `To: ${destino}`,
            'Subject: TI CELULARES - prueba de entrega',
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=utf-8',
            '',
            'Prueba de diagnostico de entrega. Se puede ignorar.',
            '.'
        ].join('\r\n');
        socket.write(cuerpo + '\r\n');
        const fin = await leer();
        console.log(destino.padEnd(46), '→', fin.split('\r\n').filter(l => /^\d{3}/.test(l)).pop());
        socket.write('RSET\r\n'); await leer();
    }

    socket.write('QUIT\r\n');
    socket.end();
    app.quit();
}

app.whenReady().then(main).catch(e => { console.error('FALLO', e); app.quit(); });
