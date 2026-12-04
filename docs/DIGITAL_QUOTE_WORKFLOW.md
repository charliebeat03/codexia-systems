# Flujo digital de presupuestos y activación de clientes

## Decisiones funcionales aprobadas
- La aceptación de la versión vigente por el cliente crea el proyecto automáticamente con estado `active` (En curso) y progreso inicial 0.
- La aceptación no registra pagos. Los pagos se anotan manualmente solo después de verificar su recepción externa.
- La cuenta de cliente se activa por separado mediante invitación segura. El cliente no recibe ni necesita una contraseña temporal conocida por Codexia.

## Flujo implementado en esta rama
1. El equipo crea el presupuesto desde el CRM como hasta ahora.
2. La acción **Enviar al cliente** crea un snapshot inmutable de las partidas, importes, notas y vigencia.
3. Se genera un token aleatorio de 256 bits. Solo se guarda su SHA-256, vinculado a una versión y con expiración.
4. Mailjet envía el enlace privado `/propuesta?token=...`.
5. La página pública muestra la versión exacta y permite aceptar o rechazar. El correo introducido debe coincidir con el del contacto.
6. Las funciones SQL transaccionales reclaman el token, bloquean el presupuesto, validan vigencia y versión, guardan la evidencia y consumen el enlace.
7. Al aceptar, la misma transacción marca el presupuesto aceptado, gana la oportunidad vinculada y crea un proyecto único en estado `active`.
8. Se envía confirmación y se crea una invitación de cliente si aún no existe cuenta ni invitación pendiente.
9. Cuando el cliente acepta esa invitación, `api/invitations.js` vincula a su perfil los proyectos aceptados que coinciden con su correo.
10. El CRM permite registrar importes pagados externamente. Cada movimiento se guarda por separado y el estado agregado queda como pendiente, parcial o pagado.

## Seguridad e integridad
- Los tokens de propuesta nunca se guardan en claro.
- Los enlaces están ligados a una versión. Enviar una versión nueva revoca los enlaces no utilizados anteriores.
- Los enlaces se consumen una sola vez y las decisiones se guardan con versión, nombre, correo, fecha del servidor e importe.
- La aceptación y el rechazo se ejecutan mediante RPC transaccionales con bloqueo de filas.
- La base de datos bloquea cambios directos de estado a aceptado y cambios directos de estado de pago por usuarios autenticados.
- El proyecto tiene un índice único por presupuesto para evitar duplicados.
- El importe del pago no puede exceder el saldo pendiente.
- El estado de pago solo cambia desde el endpoint de administración, no desde el navegador.

## Operación y configuración
- Se reutilizan `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (o `SUPABASE_SERVICE_ROLE_KEY`), `PUBLIC_SITE_URL`, `MAILJET_API_KEY`, `MAILJET_SECRET_KEY` y `CONTACT_FROM_EMAIL`.
- Aplicar las migraciones nuevas en orden:
  - `20261202090000_digital_quote_acceptance.sql`
  - `20261202090100_digital_quote_rejection.sql`
  - `20261202090200_guard_quote_acceptance_and_payments.sql`
  - `20261202090300_atomic_quote_payment_recording.sql`
  - `20261202090400_quote_service_role_grants.sql`
  - `20261202090500_revoke_quote_links_on_status_change.sql`
- No aplicar las migraciones manualmente en producción hasta revisar el diff y confirmar el estado de migraciones remotas.
- Los endpoints nuevos son `POST /api/quote` (envío por personal autorizado), `GET /api/quote?token=...` (consulta pública), `POST /api/quote-decision` (decisión pública) y `POST /api/crm/quote-payment` (registro interno de pago confirmado).

## Validación pendiente
Esta rama contiene la implementación, pero no debe considerarse lista para producción hasta:
- Ejecutar `pnpm verify` y corregir cualquier fallo de build o pruebas.
- Aplicar las migraciones primero en un entorno de prueba y comprobar RPC, RLS y triggers.
- Probar enlaces expirados, reutilizados, revocados y de versión sustituida.
- Probar aceptación/rechazo simultáneos y confirmar que solo una decisión se registra.
- Probar aceptación y creación de proyecto sin duplicados.
- Probar aceptación con cliente que ya tiene cuenta y con cliente que debe activar su cuenta.
- Confirmar que la invitación de cliente llega y, al activarse, el proyecto aparece en su portal.
- Registrar pagos parciales, completos, repetidos y superiores al saldo.
- Verificar entrega real de Mailjet y aislamiento entre dos clientes distintos.

La aceptación del presupuesto nunca debe interpretarse como comprobante de pago ni como garantía de entrega del correo en la bandeja de entrada.


## Integración con expediente unificado (actualización 4 dic 2026)
- El editor de presupuestos permite seleccionar un expediente con contacto asociado. Al elegirlo, el contacto se completa y la oportunidad queda desactivada para evitar vincular expedientes distintos.
- La migración 20261202140000_link_quotes_to_work_cases.sql añade crm_quotes.work_case_id. La aceptación activa ese mismo expediente como proyecto, sin crear un expediente duplicado.
- La activación de la cuenta de cliente enlaza proyectos aceptados que todavía no tenían client_id; los triggers propagan el cliente al expediente.
- Se añadieron campos de seguimiento Mailjet a crm_quotes y el webhook persiste sent, delivered, bounced, blocked, spam y deferred para la versión actual.
- El CRM diferencia accepted_by_mailjet de delivered. La aceptación por Mailjet no se presenta como confirmación de llegada a la bandeja.
- La navegación del CRM oculta Contactos, Oportunidades, Tareas y Actividad como pasos principales. Los registros siguen existiendo para compatibilidad e informes; el flujo visible prioriza Solicitudes y Presupuestos.

Migraciones adicionales:
- 20261202140000_link_quotes_to_work_cases.sql
- 20261202150000_project_github_repository.sql
- 20261202160000_quote_email_delivery_tracking.sql
