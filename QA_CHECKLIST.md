# Checklist de calidad y lanzamiento · Codexia Systems

**Estado actualizado:** 1 de diciembre de 2026  
**Producción:** https://codexiasystems.dpdns.org/  
**Despliegue:** Vercel Production READY.  
**Backend:** Supabase activo, migraciones aplicadas.  
**Correo:** Mailjet configurado para formularios y decisiones CRM.

## Validaciones automatizadas y técnicas completadas
- [x] Build de producción en Vercel completado.
- [x] GitHub Actions CI de la última publicación completado correctamente.
- [x] Endpoints serverless incluidos en validación de sintaxis y pruebas Node existentes.
- [x] Supabase conectado y migraciones de CRM aplicadas.
- [x] RLS habilitado en tablas de la plataforma.
- [x] Funciones de decisión CRM protegidas para ejecución server-side.
- [x] Solicitudes rechazadas sin vínculo a contactos.
- [x] Pruebas transaccionales de aceptación, anulación y cancelación.
- [x] Prueba transaccional del nuevo teléfono opcional: con número se guarda en el contacto; sin número permanece vacío.
- [x] Variables de entorno de Mailjet y destinatarios internos presentes en los entornos configurados (sin revelar sus valores).
- [x] Dominio principal asignado al deployment de producción.

## Cambio actual incluido en esta rama
- [x] Captura opcional del teléfono al aceptar una solicitud.
- [x] Validación server-side del teléfono.
- [x] Si se deja vacío, el contacto se crea sin teléfono y puede editarse después.
- [x] Documentación del ciclo de vida y del recorrido completo.
- [ ] Esperar CI y Preview de esta rama; después integrar y verificar producción.

## Pruebas manuales pendientes para cerrar el lanzamiento
- [ ] Contacto y Presupuesto: probar un envío real controlado desde cada formulario.
- [ ] Verificar entrega de notificaciones a los tres buzones internos y confirmación al correo de prueba.
- [ ] Verificar eventos Mailjet sent, delivered, bounce, blocked, spam y deferred con mensajes de prueba controlados.
- [ ] CRM: aceptar una solicitud con teléfono, otra sin teléfono y editar el teléfono posteriormente.
- [ ] CRM: probar rechazo, anulación, cancelación y reintentos con solicitudes de prueba.
- [ ] CRM: probar respuestas, propuestas, partidas, impresión y rechazo de propuestas.
- [ ] Confirmar el registro manual del estado de aceptación de presupuestos después de la respuesta externa del cliente; no existe aún aceptación dentro del portal.
- [ ] CRM: probar oportunidad ganada y creación del proyecto.
- [ ] Portal: probar actualizaciones internas y visibles al cliente, carga/descarga de documentos.
- [ ] Crear dos clientes de prueba y comprobar aislamiento de proyectos, actualizaciones y Storage mediante RLS.
- [ ] Probar invitaciones, establecimiento de contraseña y recuperación de cuenta con Supabase Auth SMTP.
- [ ] Probar permisos owner/admin/team/client, incluyendo intentos directos a endpoints sin permisos.
- [ ] Probar eliminación de proyecto y limpieza de Storage en entorno de prueba.
- [ ] Revisar rutas públicas, enlaces, 404 y recarga directa en navegador.
- [ ] Revisar responsive en 320, 360, 390, 768, 1024 y 1440 px.
- [ ] Revisar teclado, foco, lector de pantalla, zoom 200 % y contraste WCAG 2.2 AA.
- [ ] Ejecutar Lighthouse móvil y revisar rendimiento, SEO, canonical, sitemap y robots.
- [ ] Revisar legalmente la página de privacidad: responsable, canal de contacto y plazos de conservación.
- [ ] Verificar respaldo y procedimiento de restauración de Supabase.

## Riesgos / asuntos que no se deben dar por probados
- Un build exitoso no prueba cada flujo de usuario.
- accepted_by_mailjet significa que Mailjet aceptó el mensaje, no que llegó al inbox.
- La vista del cliente no debe aprobarse hasta probar aislamiento con dos cuentas distintas.
- No ejecutar pruebas destructivas con el propietario ni con datos reales de clientes.
- La lista de pendientes requiere pruebas de navegador y cuentas controladas; no se resuelve solo con CI.

## Criterio de cierre
Se puede declarar implementada y desplegada cuando las funciones estén en producción. Solo se puede declarar 100 % validada para lanzamiento cuando se completen los casos manuales críticos, especialmente correo real, ciclo completo de CRM, roles/RLS entre dos clientes, Storage, responsive, accesibilidad y privacidad.
