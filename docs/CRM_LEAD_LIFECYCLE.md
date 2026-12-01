# CRM: ciclo de vida de las solicitudes

## Estados de una solicitud

| Estado interno | Significado | Acción posterior |
| --- | --- | --- |
| `new` | Solicitud recibida | Revisar, aceptar o rechazar |
| `reviewing` | En revisión | Aceptar o rechazar |
| `proposal` | Hay una propuesta en preparación | Aceptar o rechazar |
| `accepted` | Solicitud aceptada | Seguimiento, anulación o cancelación |
| `rejected` | Nunca fue aceptada y se rechazó | Solo reintentar el correo si el envío falló |
| `acceptance_revoked` | Se había aceptado por error y se anuló | Mantener el historial; no convertirlo en rechazo |
| `cancelled` | Se aceptó y posteriormente se canceló | Mantener el contacto y el historial |
| `won`, `closed` | Estados heredados del flujo anterior | Se conservan para no reinterpretar registros antiguos |

## Contactos

- Al aceptar una solicitud, el servidor crea un contacto si no existe uno vinculado; si ya existe un vínculo válido, lo reutiliza.
- Durante la aceptación, el administrador puede añadir un teléfono opcional. Si se deja vacío, el contacto queda sin teléfono y puede completarse más adelante desde Contactos. Si se escribe un número, el servidor valida su formato y lo guarda en `crm_contacts.phone`.
- La creación del contacto y el cambio de estado ocurren en una sola función transaccional de base de datos.
- Una solicitud rechazada nunca conserva `contact_id`. Se elimina únicamente la relación, no el registro de contacto.
- Al anular una aceptación, se desvincula el contacto creado exclusivamente por esa aceptación. Ese contacto solo se elimina si no está referenciado por otra solicitud, oportunidad, presupuesto, tarea o actividad.
- Si el contacto existía antes de aceptar la solicitud, se conserva.
- Al cancelar un proyecto previamente aceptado, el contacto se conserva como relación comercial legítima.

## Correos y seguimiento

- Aceptar envía una confirmación al cliente con los próximos pasos y aclara que alcance, plazos y condiciones finales se concretan por escrito.
- Rechazar envía el motivo registrado.
- Anular una aceptación envía una corrección explícita.
- Cancelar envía una notificación de cancelación.
- Los reintentos solo se ofrecen cuando no hay aceptación de Mailjet o el webhook registra rebote, bloqueo, spam o aplazamiento.
- Los estados de Mailjet se guardan por separado para rechazo, aceptación y anulación/cancelación. `accepted_by_mailjet` significa que Mailjet aceptó el mensaje para procesarlo; no garantiza que llegó a la bandeja de entrada.

## Auditoría

Cada decisión y cada reenvío se guarda en `crm_lead_status_history`, con estado anterior y nuevo, acción, motivo, actor, contacto asociado, estado del correo y fecha. El historial es de solo lectura para el personal autenticado y las escrituras se realizan desde el servidor.

## Seguridad

El endpoint verifica sesión y rol `owner` o `admin`. La función de base de datos solo puede ejecutarse con el rol interno `service_role`; el cliente web no puede invocarla directamente.
