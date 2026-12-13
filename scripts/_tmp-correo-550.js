/* Temporal: reproduce el 550 5.7.1 para saber si el bloqueo es del
   destinatario (hotmail) o del dominio que envía. Se borra al terminar. */
const { app } = require('electron');
const path = require('path');
const smtp = require('../src/js/correo/smtp');

app.setName('proyectoequipos');
app.setPath('userData', path.join(app.getPath('appData'), 'proyectoequipos'));

const DESTINOS = ['memo_men192@hotmail.com', 'soporte7@coperva.com'];

async function main() {
    const cfg = smtp.configuracion();
    console.log('cuenta:', cfg && cfg.user, '| remitente:', cfg && cfg.remitente);

    for (const para of DESTINOS) {
        const r = await smtp.enviar({
            para,
            asunto: 'TI CELULARES · prueba de entrega',
            texto: 'Prueba de diagnóstico de entrega. Se puede ignorar.'
        });
        console.log('---');
        console.log('DESTINO:', para);
        console.log('OK:', r.ok);
        console.log('ID:', r.id || '');
        console.log('MENSAJE:', (r.mensaje || '').replace(/\n/g, ' | '));
    }
    app.quit();
}

app.whenReady().then(main).catch(e => { console.error('FALLO', e); app.quit(); });
