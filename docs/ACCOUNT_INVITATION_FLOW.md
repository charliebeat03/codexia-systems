# Flujo de invitaciones de cuentas

## Estados
- `pending`: invitación válida y esperando decisión.
- `processing`: el servidor reclamó la invitación para completar una decisión; evita aceptar/rechazar simultáneamente.
- `accepted`: cuenta Auth y perfil creados después de que la persona haya enviado su contraseña.
- `rejected`: la persona rechazó; no se crea cuenta.
- `expired`: venció el enlace.
- `revoked`: el propietario renovó la invitación o la revocó; el token anterior deja de servir.

## Flujo de aceptación
1. El propietario/admin autorizado envía una invitación.
2. Se guarda un token aleatorio de alta entropía; solo se almacena su hash.
3. El correo contiene enlaces de aceptación y rechazo.
4. Al abrir el enlace, la interfaz consulta el estado sin ejecutar una decisión por GET.
5. Al aceptar, la persona configura y confirma su contraseña en esa misma pantalla.
6. El servidor reclama la invitación atómicamente, comprueba que no exista ya una cuenta, crea Auth con el password elegido y rol en `app_metadata`, crea/sincroniza el perfil y, si es cliente, vincula los proyectos aceptados que todavía no tienen propietario.
7. La invitación se marca como aceptada solo después de completar los pasos anteriores.
8. El navegador inicia sesión con esas credenciales y redirige al área privada `/panel`.
9. No se envía un segundo correo de configuración de contraseña.

## Rechazo
- La persona confirma el rechazo desde la pantalla abierta por el enlace.
- El servidor marca la invitación como rechazada y registra actividad.
- Se muestra una confirmación clara: «La invitación ha sido rechazada correctamente. Ya puedes cerrar esta pestaña».
- No se crea usuario Auth ni perfil.

## Renovación y conflictos históricos
- Antes de crear una invitación nueva, el backend busca invitaciones `pending`/`processing` para el correo.
- Una invitación pendiente previa se invalida como `revoked` y su token se sustituye por un hash aleatorio no utilizable.
- Una invitación expirada pasa a `expired`.
- Si otra operación está en `processing`, se evita emitir otra invitación hasta resolverla.
- Si una aceptación queda interrumpida después de crear Auth, la recuperación comprueba el `invitation_id` en `app_metadata`, repara el perfil y vuelve a intentar la vinculación de proyectos antes de cerrar la invitación.
- La vinculación de proyectos aceptados es idempotente: solo asigna proyectos sin `client_id`.
- Si falla el cierre final de la invitación, se revierten los vínculos provisionales, el perfil y el usuario Auth antes de restaurar la invitación. Si la compensación también falla, se solicita revisión manual y no se recomienda reenviar el correo.
- El índice único parcial `account_invitations_one_pending_email_idx` garantiza que no haya dos invitaciones pendientes/procesándose para el mismo correo.
- Si ya existe una cuenta Auth, se impide crear otra invitación y se orienta a cambiar rol o recuperar acceso.
- Los registros históricos aceptados/rechazados/revocados se conservan para auditoría.
- Un error Mailjet `bounced`, `blocked`, `spam` o `deferred` no equivale a conflicto de base de datos. Se muestran como estados distintos y no se declara entregado un mensaje solo porque el proveedor acepte la solicitud.

## Roles
- Cliente: acceso a sus proyectos, avances y documentos compartidos.
- Equipo: colaboración operativa según asignaciones.
- Administrador: gestión interna con permisos elevados.
- Solo el propietario puede invitar administradores y modificar roles administrativos.

## Seguridad
- La decisión no se procesa por GET.
- Token de un solo uso, hash en reposo, expiración de siete días y revocación al renovar.
- Las operaciones sensibles se ejecutan en backend con credenciales de servidor.
- El rol de autorización se establece en `app_metadata.role`; nunca confiar en `user_metadata`.
- Si la creación de Auth, perfil o vinculación de proyectos falla, se intenta revertir el alta y se restaura la invitación para permitir reintento seguro.
- La recuperación de una operación interrumpida no crea un segundo usuario y vuelve a comprobar los proyectos aceptados pendientes.

## Variables requeridas
- `SUPABASE_URL` y `SUPABASE_SECRET_KEY` (o `SUPABASE_SERVICE_ROLE_KEY`) solo en backend.
- `PUBLIC_SITE_URL` con dominio HTTPS.
- `MAILJET_API_KEY`, `MAILJET_SECRET_KEY` y `CONTACT_FROM_EMAIL`.
- Webhook Mailjet con `MAILJET_EVENT_TOKEN`.

## Pruebas obligatorias
- Invitar team/admin, rechazar y comprobar que no existe usuario Auth/perfil.
- Aceptar y crear contraseña en el mismo flujo, comprobar login automático y redirección a `/panel`.
- Reutilizar token y comprobar rechazo.
- Reenviar a un correo con invitación pendiente y comprobar revocación del enlace anterior.
- Reinvitar después de rechazo, vencimiento, baja o eliminación de cuenta.
- Simular Mailjet failed/bounced y comprobar que el estado no se confunde con el estado comercial.
- Intentar dos aceptaciones simultáneas y aceptar/rechazar concurrentemente.
- Simular interrupción después de crear Auth y comprobar que la recuperación repara perfil y proyectos sin duplicar cuenta.
- Simular fallo al marcar la invitación como aceptada y comprobar que se eliminan los vínculos provisionales, perfil y usuario Auth; verificar también que un fallo de compensación exige revisión manual.
- Verificar que la invitación no crea cuenta antes de enviar contraseña.

## Baja de cuentas y sesiones existentes

- `profiles.is_active` es la fuente de verdad para permitir operaciones de equipo. Los helpers privados `is_active_account`, `is_staff`, `is_admin` e `is_owner` incorporan ese estado a las políticas RLS.
- Los endpoints privilegiados que usan service role comprueban también el perfil del actor; no basta con que el JWT conserve `app_metadata.role`.
- La baja bloquea la cuenta en Auth y revoca sesiones globales. El proveedor de autenticación del cliente comprueba `profiles.is_active` al iniciar o renovar sesión y cierra la sesión local si detecta una cuenta desactivada.
- La comprobación estática de regresión cubre las rutas de administración, decisiones CRM, respuestas, invitaciones, presupuestos, formularios y sincronización GitHub.
- La reactivación vuelve a habilitar el perfil y Auth, pero requiere iniciar sesión de nuevo.