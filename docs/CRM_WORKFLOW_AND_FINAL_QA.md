# Flujo funcional completo y checklist de validación · Codexia Systems

**Estado de referencia:** 1 de diciembre de 2026. La aplicación está desplegada en producción en `https://codexiasystems.dpdns.org`. Este documento separa las funciones implementadas de las comprobaciones manuales que todavía hacen falta para declarar el lanzamiento validado.

## 1. Recorrido público: visitante a solicitud

1. El visitante entra en Inicio y navega por Servicios, Productos, Proyectos, Nosotros, Recursos, Preguntas frecuentes, Soporte o Cómo trabajamos.
2. Desde Contacto o Presupuesto prepara una solicitud.
3. El formulario valida los datos, exige consentimiento, incluye honeypot y ofrece copiar el resumen como alternativa.
4. El navegador envía los datos a `POST /api/contact`.
5. El servidor valida y aplica el límite de solicitudes; guarda primero el registro en `public.leads`.
6. Después intenta enviar mediante Mailjet:
   - aviso al Gmail personal (`CONTACT_TO_EMAIL`);
   - aviso al segundo Gmail (`CONTACT_BUSINESS_EMAIL`);
   - copia al buzón corporativo (`CONTACT_CC_EMAIL`);
   - confirmación al visitante.
7. El formulario informa el resultado del registro y del envío. La solicitud permanece guardada aunque falle el correo.
8. La confirmación de recepción no significa que Codexia haya aceptado el proyecto.

## 2. Recorrido de administración: solicitud a contacto

1. El propietario o administrador abre `/acceso` e inicia sesión.
2. Entra en `/panel/crm` y revisa Consultas activas.
3. Comprueba nombre, correo, servicio, presupuesto, plazo, descripción y funcionalidades.
4. Puede responder una consulta por correo desde el CRM.
5. Para aceptar, pulsa **Aceptar solicitud**. Aparece un campo **Teléfono (opcional)**:
   - puede escribir el número del cliente;
   - puede dejarlo vacío;
   - puede completar o corregirlo más tarde en Contactos.
6. Al confirmar, el servidor valida el teléfono si se proporcionó, cambia la solicitud a `accepted`, crea o reutiliza el contacto y guarda el teléfono opcional. El cambio de estado y el contacto se procesan en una transacción de base de datos.
7. Se envía al cliente un correo de aceptación con los próximos pasos. El correo aclara que alcance, entregables, plazos y condiciones finales se concretarán por escrito.
8. La solicitud aceptada permanece visible en Consultas activas y su contacto aparece en Contactos.
9. Si el envío falla, la solicitud no se pierde y el CRM ofrece reintentar el correo según el estado registrado.

## 3. Rechazo, anulación y cancelación

### Rechazar una solicitud pendiente
- Solo se rechaza una solicitud que todavía no fue aceptada.
- El motivo es obligatorio (mínimo 8 caracteres).
- Se guarda `rejected`, se elimina solo el vínculo con `contact_id` y se envía el correo de rechazo.
- Un contacto preexistente no se elimina.
- La solicitud pasa al Archivo.

### Anular una aceptación errónea
- Solo se permite desde `accepted`.
- Exige motivo, guarda `acceptance_revoked` y envía un correo de corrección.
- Si el contacto fue creado por esa aceptación, se desvincula y solo se elimina cuando ninguna solicitud, oportunidad, presupuesto, tarea o actividad lo utiliza.
- Si el contacto existía antes, se conserva.
- La solicitud pasa al Archivo.

### Cancelar un proyecto aceptado
- Solo se permite desde `accepted`.
- Exige motivo, guarda `cancelled` y envía aviso de cancelación.
- El contacto se conserva porque la relación comercial sí existió.
- La solicitud pasa al Archivo.

Todas las decisiones y reenvíos quedan registrados en `crm_lead_status_history`. El estado de Mailjet es independiente del estado comercial: `accepted_by_mailjet` solo significa que el proveedor aceptó el mensaje para procesarlo.

## 4. Recorrido comercial del contacto al proyecto

1. En Contactos se puede crear, consultar, buscar y editar el registro: tipo, nombre, organización, correo, teléfono, dirección, identificación fiscal, ciudad, país y notas.
2. Desde el contacto se puede iniciar una oportunidad comercial.
3. La oportunidad se sigue por sus etapas comerciales, con valor, moneda, probabilidad y fecha estimada.
4. Se registran tareas y actividades para documentar llamadas, notas y seguimientos.
5. Se configura el catálogo de servicios y sus rangos o notas de precio.
6. Se prepara una propuesta/presupuesto seleccionando contacto, oportunidad, partidas, cantidades, precios, descuento, vigencia y notas.
7. La propuesta se guarda como borrador y puede imprimirse. El envío al cliente se realiza fuera de la aplicación; actualmente no hay un botón de envío de presupuestos ni un portal para que el cliente acepte/rechace la propuesta directamente.
8. Cuando el cliente responde por el canal acordado, el administrador actualiza manualmente el estado del presupuesto. Puede marcarlo como enviado, aceptado, vencido o cancelado. El rechazo utiliza una acción separada que exige motivo y envía un correo al cliente.
9. Si el presupuesto está vinculado a una oportunidad, al marcarlo aceptado el administrador puede confirmar que también desea marcar la oportunidad como ganada. Si no está vinculado o no se promovió, la oportunidad se actualiza manualmente.
10. Cuando la oportunidad está ganada, el equipo puede crear el proyecto correspondiente y asociarlo a una cuenta cliente existente cuyo correo coincida con el contacto.
11. El proyecto se gestiona desde el panel: asignación, estado/progreso, actualizaciones y documentos.
12. El cliente inicia sesión en /acceso y entra en /panel; solo debe ver sus proyectos, las actualizaciones con visibilidad de cliente y los documentos que se le compartieron.

## 5. Usuarios y permisos

| Rol | Alcance esperado |
| --- | --- |
| `owner` | Control total, incluido invitar o asignar administradores. |
| `admin` | Gestión comercial y de equipo dentro de los límites del rol; no puede crear otro owner ni asignar admin. |
| `team` | Trabajo operativo en CRM y proyectos según permisos RLS. |
| `client` | Solo sus proyectos, actualizaciones visibles y documentos compartidos. |

La autorización debe depender del rol firmado en `app_metadata.role`, nunca de `user_metadata` editable por el usuario. La interfaz no sustituye la protección del servidor y de las políticas RLS.

## 6. Pruebas manuales necesarias antes de declarar 100 %

Usar cuentas y solicitudes de prueba controladas. No hacer pruebas destructivas con el propietario ni con clientes reales.

### A. Formularios y correo
- [ ] Enviar una solicitud de prueba desde Contacto.
- [ ] Enviar otra desde Presupuesto.
- [ ] Verificar que cada una aparece una sola vez en Consultas.
- [ ] Comprobar recepción en los tres buzones internos y en el correo de prueba del visitante.
- [ ] Confirmar en Mailjet Activity el estado real de cada destinatario; no confundir aceptación del proveedor con entrega.
- [ ] Probar campo obligatorio, correo inválido, falta de consentimiento, honeypot y límite de frecuencia.

### B. CRM y ciclo de solicitud
- [ ] Aceptar una solicitud de prueba con teléfono y comprobar que aparece en Contactos.
- [ ] Aceptar otra sin teléfono y confirmar que queda vacío.
- [ ] Editar después el teléfono desde Contactos.
- [ ] Rechazar una solicitud pendiente y confirmar que aparece en Archivo sin vínculo a contacto.
- [ ] Anular una aceptación de prueba y comprobar historial, correo y limpieza segura del contacto generado.
- [ ] Cancelar otra aceptación y comprobar que el contacto se conserva.
- [ ] Simular o verificar un fallo/rebote de correo y comprobar el botón de reintento.
- [ ] Confirmar que una segunda acción simultánea no duplica decisiones ni contactos.

### C. Oportunidades, presupuestos y proyectos
- [ ] Crear oportunidad desde un contacto.
- [ ] Cambiar etapas, valor, moneda, probabilidad y fecha.
- [ ] Crear tarea y actividad, editar y completar una tarea.
- [ ] Crear servicio y revisar el catálogo de precios.
- [ ] Crear propuesta con varias partidas, cantidades, descuento y vigencia.
- [ ] Imprimir la propuesta y revisar el documento.
- [ ] Rechazar una propuesta con motivo y verificar el correo.
- [ ] Marcar oportunidad ganada y crear proyecto.
- [ ] Publicar actualización interna y otra visible al cliente.
- [ ] Cargar, compartir y descargar documento; probar la eliminación y limpieza de Storage en datos de prueba.

### D. Acceso, roles y aislamiento
- [ ] Probar inicio de sesión, cierre de sesión, recuperación y establecimiento de contraseña.
- [ ] Probar invitación de cliente y miembro del equipo.
- [ ] Confirmar que solo owner puede crear/asignar administradores.
- [ ] Confirmar que team no puede ejecutar acciones reservadas a admin/owner.
- [ ] Crear dos clientes de prueba y dos proyectos; verificar que cada cliente no puede leer el proyecto, las actualizaciones privadas ni los documentos del otro.
- [ ] Verificar sesiones caducadas y acceso a endpoints sin token.
- [ ] Probar eliminación de usuario/proyecto en entorno de prueba, incluyendo documentos y sesiones.

### E. Web pública, responsive, accesibilidad y SEO
- [ ] Abrir todas las rutas públicas y sus subrutas directamente, recargar y usar atrás/adelante.
- [ ] Revisar menú, footer, enlaces sociales, formularios y 404.
- [ ] Probar anchos 320, 360, 390, 768, 1024 y 1440 px.
- [ ] Probar zoom 200 %, navegación solo con teclado, foco visible y lector de pantalla.
- [ ] Revisar contraste WCAG 2.2 AA, etiquetas, mensajes de error y objetivos táctiles.
- [ ] Verificar `robots.txt`, sitemap, canonical, títulos, descripciones y Open Graph.
- [ ] Ejecutar Lighthouse móvil y revisar rendimiento, accesibilidad y SEO.
- [ ] Revisar la política de privacidad con los datos legales reales del responsable, canal de privacidad y plazos de conservación.

## 7. Funciones comerciales aún manuales

- El envío de presupuestos y su aceptación por parte del cliente no están automatizados dentro del portal. Hoy el equipo entrega la propuesta externamente y actualiza su estado en el CRM cuando recibe la respuesta.
- Si se desea un ciclo completamente digital, faltaría un enlace seguro de propuesta para el cliente, con vista de partidas, aceptación/rechazo explícito, identidad del aprobador, fecha/hora y registro auditable. No es necesario para operar con el flujo manual actual, pero sí para afirmar que la aceptación comercial es de extremo a extremo dentro de la app.

## 8. Criterio de cierre

La aplicación puede considerarse **implementada y desplegada**, pero no debe declararse **100 % validada** hasta completar las pruebas manuales anteriores, especialmente aislamiento RLS entre dos clientes, Auth/SMTP, entrega de correos, Storage y revisión visual/accesible en dispositivos reales.

El build y CI verdes demuestran que el código compila y supera las pruebas automatizadas existentes. No prueban por sí solos todos los recorridos de usuario ni la entrega de correo en cada bandeja de entrada.
