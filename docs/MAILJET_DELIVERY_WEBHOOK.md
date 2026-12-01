# Mailjet: seguimiento de entrega de notificaciones CRM

## Qué significa cada estado

- `accepted_by_mailjet`: Send API aceptó la solicitud. No prueba entrega.
- `sent_to_recipient_server`: Mailjet recibió el evento `sent`; el servidor SMTP del destinatario respondió que aceptó el mensaje. No garantiza que aparezca en Recibidos (puede ir a Spam o a otra pestaña).
- `bounced`, `blocked`, `spam` y `deferred`: eventos comunicados por Mailjet, con detalle cuando está disponible.

## Configuración requerida en Vercel

Crear `MAILJET_EVENT_TOKEN` como variable privada aleatoria, larga (al menos 32 bytes), en Production y Preview. No usar el API key ni el secret de Mailjet como token del webhook.

Después de guardar la variable, desplegar una nueva versión. El endpoint público es:

`https://codexiasystems.dpdns.org/api/mailjet/events?token=VALOR_DE_MAILJET_EVENT_TOKEN`

Sustituir el marcador por el valor exacto de la variable. No publicar la URL completa ni compartirla en tickets o repositorios.

## Configuración en Mailjet

En Mailjet → Account settings → REST API → Event notifications (webhooks), registrar la URL anterior y habilitar los eventos:

- `sent`
- `bounce`
- `blocked`
- `spam`

Usar versión 2 / grouped events si está disponible. Mailjet enviará lotes JSON mediante POST. El endpoint devuelve HTTP 200 tras guardar los eventos y valida el token antes de procesarlos.

## Comprobación

1. Enviar una notificación real únicamente cuando el propietario lo autorice.
2. Consultar Mailjet → Email Activity y confirmar que el mensaje tiene un evento.
3. Actualizar el CRM. El estado debe pasar de aceptación de Mailjet a aceptación por el servidor destinatario, o mostrar rebote/bloqueo/spam.
4. Si no aparece ningún evento, revisar que el webhook esté activo, que el token coincida y que Mailjet pueda acceder al endpoint.

## Limitaciones importantes

El evento `sent` de Mailjet significa que el servidor SMTP del destinatario aceptó el mensaje. No demuestra que el usuario lo vea en la bandeja principal. Para eso hay que revisar Spam, Todos y las pestañas del proveedor. Los eventos de apertura tampoco son prueba fiable de lectura por bloqueadores de privacidad.
