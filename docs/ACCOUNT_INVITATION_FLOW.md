# Flujo de invitaciones de cuentas

## Estados
- `pending`: se envió el correo, pero no existe todavía una cuenta Auth ni un perfil.
- `processing`: el servidor está registrando una decisión. Evita que aceptar y rechazar se procesen simultáneamente.
- `accepted`: se creó la cuenta, se asignó el rol desde el servidor y se envió el enlace de configuración de contraseña.
- `rejected`: la persona rechazó la invitación. No se crea ninguna cuenta.
- `expired`: vencieron los siete días sin respuesta.
- `revoked`: estado reservado para una revocación administrativa futura.

## Envío y aceptación
1. Un administrador autorizado registra nombre, correo y rol.
2. Se guarda un token aleatorio de alta entropía, almacenando únicamente su hash.
3. Mailjet envía un correo con enlaces independientes de aceptación y rechazo. Los enlaces solo muestran una pantalla de confirmación; no ejecutan la decisión mediante una simple petición GET.
4. La aceptación reclama atómicamente la invitación y crea la cuenta Auth, con rol en `app_metadata`. El trigger de perfiles crea el perfil y el backend sincroniza el rol.
5. Se genera un enlace de recuperación de un solo uso para que el usuario establezca su contraseña. Nunca se envía una contraseña permanente en texto claro.
6. La invitación pasa a `accepted` y el panel refleja el estado.

## Rechazo y notificación
- El rechazo actualiza la invitación a `rejected` sin crear una fila en Auth ni en `profiles`.
- Se registra una actividad dirigida al usuario que invitó.
- El portal actualiza los estados periódicamente y muestra una notificación cuando detecta un nuevo rechazo.
- Las invitaciones se muestran en una lista separada de los usuarios reales.

## Mensajes por rol
- Cliente: explica el acceso al área privada, proyectos, avances y documentos.
- Equipo: explica la colaboración y herramientas internas.
- Administrador: explica los permisos elevados para gestionar usuarios y operaciones.

## Contraseña
El identificador de acceso es el correo electrónico. El usuario crea su propia contraseña mediante un enlace temporal. Puede cambiarla desde «Seguridad de mi cuenta» en el portal y utilizar el flujo de recuperación de acceso.

## Configuración requerida
- `SUPABASE_URL` y `SUPABASE_SECRET_KEY` (o la variable heredada `SUPABASE_SERVICE_ROLE_KEY`) solo en backend.
- `PUBLIC_SITE_URL` con el dominio HTTPS público.
- `MAILJET_API_KEY`, `MAILJET_SECRET_KEY` y `CONTACT_FROM_EMAIL`.
- Aplicar la migración `20261201203247_secure_account_invitations.sql`.

## Pruebas manuales pendientes
- Invitar un cliente, un miembro de equipo y un administrador (este último solo desde owner).
- Verificar que ninguno aparece en Usuarios antes de aceptar.
- Rechazar una invitación y confirmar que no existe usuario Auth ni perfil; verificar notificación del invitador.
- Aceptar una invitación y comprobar creación de cuenta, rol, perfil y correo de creación de contraseña.
- Confirmar que el enlace caduca, no se reutiliza y no permite aceptar y rechazar simultáneamente.
- Cambiar contraseña desde el portal y recuperar acceso desde el formulario de acceso.
- Verificar que los correos y sus enlaces funcionan en producción, no solo que Mailjet acepte el envío.


# Seguimiento de correo de invitaciones

Las invitaciones registran el estado del intento de correo y los eventos de Mailjet en `account_invitations`. Se distingue el envío aceptado por Mailjet de la entrega confirmada al servidor destinatario. Los eventos webhook se asocian mediante `CustomID=account-invitation:<UUID>`, nunca con el token secreto del enlace.

Estados de correo: `not_attempted`, `sent`, `sent_to_recipient_server`, `delivered`, `failed`, `bounced`, `blocked`, `spam`, `deferred`. `delivered` significa que Mailjet registró la entrega al servidor destinatario, no garantiza la bandeja de entrada.

Un fallo de envío conserva el registro de invitación para que no se pierda el diagnóstico. El panel muestra el estado y detalle.