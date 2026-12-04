# Evolución integral del CRM y operación de Codexia Systems

**Estado:** arquitectura aprobada para implementación.  
**Rama de trabajo:** `feat/unified-crm-workflow`.  
**Producción:** no modificar hasta validar Preview, migraciones y recorridos E2E.

## Objetivo

Unificar la experiencia comercial y operativa alrededor de un expediente único que comienza como solicitud y puede evolucionar a proyecto. El cliente describe su problema en lenguaje cotidiano; Codexia y su propietario convierten esas respuestas en especificaciones técnicas. ChatGPT continúa siendo la herramienta externa de análisis y vibecoding. No se incorporará una IA propia ni se llamarán APIs de modelos desde Codexia.

## Principios de producto

1. El cliente no necesita conocer ni redactar requisitos funcionales/no funcionales, arquitectura, módulos o tecnologías.
2. La solicitud, descubrimiento, formularios, respuestas, propuesta y proyecto mantienen un mismo expediente e historial.
3. Aprobar una solicitud significa iniciar descubrimiento, no autorizar el desarrollo.
4. El cliente responde formularios cuando pueda. No se requiere chat en tiempo real ni presencia simultánea.
5. ChatGPT ayuda al propietario a convertir respuestas en requisitos, reglas de negocio, módulos, alcance, entregables y planificación. El propietario revisa y decide.
6. Cada proyecto puede vincularse a un repositorio GitHub propio. GitHub es fuente de verdad del código; Codexia es fuente de verdad comercial y del seguimiento al cliente.
7. No es obligatorio que el cliente tenga cuenta de GitHub ni acceso al repositorio.
8. Los documentos producidos por Codexia se mantienen en GitHub. Codexia enlaza a la carpeta de documentación; el acceso debe respetar la privacidad del repositorio.
9. El cliente puede seguir enviando documentos desde formularios y desde su área privada. Esos archivos se almacenan en Storage privado de Codexia, asociados al expediente/proyecto.
10. Los pagos se registran manualmente después de confirmar recepción externa. Aceptar una propuesta no significa pagar.
11. El propietario trabaja solo actualmente. Asignaciones de equipo son opcionales; la arquitectura debe soportar el crecimiento futuro.
12. Mobile-first, interfaz española. La versión inglesa permanece oculta hasta completar su traducción funcional.

## Flujo comercial y de trabajo

1. **Solicitud recibida:** el visitante describe qué problema quiere resolver, su contexto, objetivos y necesidades en términos no técnicos.
2. **Evaluación:** propietario/admin revisa, pide aclaraciones o rechaza. Se conservan los motivos e historial.
3. **Descubrimiento:** el propietario prepara un formulario adaptado usando ChatGPT fuera de Codexia.
4. **Importación del formulario:** ChatGPT devuelve texto estructurado con un formato estable y explícito. Codexia lo convierte mediante parser determinista, sin IA, en un formulario editable y con vista previa.
5. **Respuesta del cliente:** formulario seguro con guardado de borrador, reanudación, secciones, tipos de pregunta, obligatorios/opcionales, condiciones y archivos. Las respuestas se vinculan al expediente, con versión, fecha e identidad.
6. **Análisis técnico externo:** el propietario entrega a ChatGPT las respuestas y solicita requisitos funcionales/no funcionales, reglas de negocio, módulos, flujos, riesgos, dudas, arquitectura y plan. ChatGPT no se integra como servicio en Codexia.
7. **Aclaraciones:** si faltan datos, se envía un formulario adicional sin perder respuestas anteriores.
8. **Propuesta:** el propietario define alcance, entregables, precio, moneda, plazos, condiciones y versiones. El cliente acepta/rechaza mediante enlace seguro.
9. **Proyecto:** aceptar la propuesta vigente crea o transforma el mismo expediente en proyecto activo. No se vuelve a capturar manualmente cliente ni contexto.
10. **Desarrollo:** el propietario vincula o crea el repositorio GitHub y usa ChatGPT/vibecoding como hoy.
11. **Seguimiento:** requisitos se relacionan con tareas y entregables. GitHub Issues, PRs, Milestones y Releases aportan señales; no se mide progreso por líneas de código o cantidad de commits. El porcentaje es estimado, ponderado por entregables/requisitos y revisable manualmente.
12. **Entrega y cierre:** versiones, documentación, observaciones, aceptación de entregables y estado final se muestran al cliente.

## Navegación principal propuesta

- **Solicitudes:** bandeja de entrada, evaluación, formularios, respuestas, descubrimiento y propuestas.
- **Proyectos:** expediente integral con cliente, requisitos, módulos, tareas/entregables, equipo, repositorio, documentos, pagos, avances y actividad.
- **Equipo:** miembros, invitaciones, roles, asignaciones y bajas.
- **Notificaciones:** centro de avisos y acciones pendientes. La campana se ubica en la barra superior, junto a los controles de usuario, con contador discreto y panel responsive que no tape controles importantes.

Contactos y oportunidades pueden permanecer como entidades internas para reportes y compatibilidad, pero no deben ser pasos manuales obligatorios del flujo visible. La solicitud evoluciona conservando relaciones e historial.

## Formato de importación de formularios

Codexia implementará un parser determinista, versionado y validado. La especificación del formato debe documentar título, descripción, secciones, preguntas, tipo, obligatoriedad, opciones, ayuda, condiciones y archivos. Tipos iniciales: respuesta corta/larga, correo, número, fecha, selección única/múltiple, sí/no y archivos opcionales. Debe rechazar estructuras ambiguas con errores legibles y permitir corregir el formulario en un editor visual antes de enviarlo.

Los formularios enviados conservan snapshots inmutables. Editar una plantilla o crear una nueva versión no altera respuestas ya recibidas.

## GitHub y documentos

- Repositorio propio por proyecto, opcional al inicio y vinculable después.
- Guardar proveedor, repo ID, owner/name, URL, rama principal y fecha de sincronización.
- Crear repositorio o vincular uno existente desde la ficha de proyecto, sujeto a permisos de GitHub.
- Enlazar a la carpeta de documentación del proyecto.
- No conceder acceso al código fuente al cliente automáticamente. Un enlace a un repo privado solo funciona para usuarios autorizados; para compartir documentos puntuales con clientes sin darles acceso al código se requerirá publicación/compartición segura por archivo o carpeta.
- Archivos aportados por clientes permanecen en Storage privado de Codexia; nunca subirlos automáticamente al repositorio sin revisión explícita.

## Roles y bajas

- `owner`: control total, decisiones comerciales, invitaciones y asignación/cambio de roles administrativos.
- `admin`: operación comercial y coordinación dentro de límites definidos; no puede crear otro owner ni elevarse a admin.
- `team`: tareas, requisitos, entregables y proyectos asignados.
- `client`: sus formularios, respuestas, archivos, propuesta y área privada.
- Invitación de equipo: aceptar muestra una interfaz de configuración de contraseña en el mismo enlace; la cuenta/perfil se crea al enviar la contraseña válida. No enviar segundo correo.
- Rechazo: pantalla de confirmación exitosa y sin crear cuenta.
- El panel muestra estados de invitación y el propietario puede cambiar admin/team.
- Baja: retirar inmediatamente el acceso y las sesiones, sacar de miembros activos, conservar historial, autoría y documentos. Reasignar tareas/propiedad antes de la baja. No borrar físicamente el usuario por defecto.
- Los enlaces son de un solo uso, expiran, se invalidan al renovar/revocar y no ejecutan acciones por GET.
- La creación de cuenta, rol en `app_metadata`, perfil y aceptación deben quedar consistentes y auditables.

## Diagnóstico confirmado de invitaciones

El 1 de diciembre de 2026, Supabase registró tres intentos de inserción fallidos para `ivandavidtrobajo@gmail.com` con SQLSTATE `23505`: el índice parcial `account_invitations_one_pending_email_idx` detectó una fila pendiente anterior. La cuenta Auth previa fue invitada y verificada, y luego eliminada, pero quedó una invitación pendiente. La causa inmediata del conflicto al volver a invitar fue el registro pendiente residual.

El estado Mailjet `bounced` / `policy issue` es un evento distinto: no se debe afirmar entrega cuando el proveedor solo acepta el envío. Hay que distinguir fallo de inserción, aceptación del proveedor, entrega al servidor, bounce, blocked, spam y deferred. Revisar además historial Auth, registros huérfanos y políticas de destinatario.

Tres invitaciones de prueba (Iván, Iván David y Charlie) fueron eliminadas por el propietario antes de esta rama. Se verificó que no quedaban filas de invitación para sus tres direcciones y que no había cuentas Auth/perfiles correspondientes en el momento de la limpieza.

## PR #24: tratamiento

`feat/digital-quote-acceptance` sigue siendo un PR draft abierto y no fusionado. Sus seis migraciones de presupuesto no están en la lista remota de Supabase consultada el 2 de diciembre de 2026. No fusionar ni aplicar esas migraciones automáticamente. Revisar sus endpoints, RPC, pantallas y lógica de invitación contra esta arquitectura; rescatar las piezas seguras y compatibles (propuesta versionada, tokens hash, decisión transaccional, pagos manuales) y refactorizar las que creen cuentas o exijan pasos redundantes. No cerrar el PR hasta decidir cómo se conserva o reemplaza su trabajo.

## Plan de implementación por fases

### Fase 0. Auditoría y seguridad
- Inventario de rutas, componentes, tablas, RPC, políticas RLS, Storage, endpoints y migraciones.
- Comparar esquema local/remoto y revisar PR #24 por archivo.
- Mapear relaciones y estados heredados. No aplicar SQL a producción desde la auditoría.
- Añadir pruebas de regresión de invitaciones, roles, sesiones y permisos.

### Fase 1. Invitaciones y equipo
- Interfaz real de aceptación/rechazo; creación de cuenta solo al guardar contraseña.
- Idempotencia, renovación de invitación, invalidación de token anterior y limpieza de invitaciones huérfanas.
- Estados de correo y reintento sin duplicar invitaciones.
- Cambio de rol por propietario.
- Baja segura con revocación de sesiones y conservación de historial.

### Fase 2. Expediente único y CRM simplificado
- Evolución de solicitud a expediente/proyecto.
- Navegación simplificada Solicitudes/Proyectos/Equipo/Notificaciones.
- Mantener compatibilidad con contactos, oportunidades y presupuestos existentes.
- No perder datos históricos ni forzar conversiones manuales.

### Fase 3. Descubrimiento y formularios
- Formato textual estable y documentación para generar formularios con ChatGPT.
- Parser determinista, validador, editor visual, preview y plantillas.
- Envío seguro, expiración, revocación, borradores, respuestas y versionado.
- Adjuntos del cliente en Storage privado.

### Fase 4. Propuestas y transición a proyecto
- Revisión y adaptación de PR #24.
- Propuestas versionadas y aceptación/rechazo segura.
- Proyecto activo ligado al mismo expediente.
- Pagos externos registrados manualmente, separados de la aceptación.

### Fase 5. Proyectos, GitHub y progreso
- Vincular/crear repositorios.
- Carpeta/enlace de documentación.
- Requisitos, tareas, entregables y responsables opcionales.
- Sincronización GitHub con permisos mínimos.
- Progreso ponderado y revisable, sin métricas engañosas.

### Fase 6. Portal, archivos y notificaciones
- Área privada de cliente y equipo según permisos.
- Recepción y gestión de archivos del cliente.
- Centro de notificaciones y campana responsive en barra superior.
- Correos asíncronos para formularios, respuestas, propuestas, reuniones y entregas.

### Fase 7. Validación y despliegue
- Pruebas unitarias, integración, RLS multiusuario, E2E y correo real.
- Migraciones aplicadas primero a entorno de prueba; verificar lista local/remota.
- Preview de Vercel, revisión móvil/desktop y aprobación antes de producción.
- Producción solo tras confirmar build, smoke tests, migraciones y rollback.

## Criterios de aceptación global

- Un cliente no técnico puede describir una necesidad sin rellenar campos de ingeniería.
- El propietario puede usar las respuestas con ChatGPT sin copiar datos entre módulos inconexos.
- La solicitud conserva su historial al convertirse en proyecto.
- Un formulario se importa desde texto sin IA en Codexia y es editable antes de enviarse.
- El cliente puede responder después, guardar borrador y adjuntar archivos.
- Una propuesta aceptada crea el proyecto sin duplicar cliente ni expediente; pago permanece separado.
- El proyecto puede tener un repo propio y los documentos del cliente siguen privados.
- El cliente no necesita GitHub.
- La baja de un miembro bloquea acceso y sesiones sin borrar historial.
- Una invitación puede rechazarse o aceptarse, configurar contraseña en el mismo flujo y no volver a fallar por invitaciones viejas.
- Los correos muestran estado real y los errores son diagnosticables.
- Todo funciona en móvil y en español antes de reactivar inglés.


## Estado de implementación (2 de diciembre de 2026)

### Completado en la rama de trabajo
- Flujo de invitación por enlace con inspección sin decisión automática, creación de contraseña en el mismo enlace y rechazo explícito.
- Seguimiento de envío de Mailjet compatible con las columnas existentes de `account_invitations`.
- Recuperación de invitaciones en estado `processing` abandonadas: tras 15 minutos se comprueba si Auth creó la cuenta asociándola mediante `app_metadata.invitation_id`; si existe se recupera el perfil y se finaliza la invitación; si no existe se expira la invitación interrumpida.
- Endpoint de baja convertido en desactivación lógica: protege owner, bloquea el acceso, intenta cerrar sesiones, marca `profiles.is_active=false`, conserva filas e historial y bloquea la baja si quedan tareas activas asignadas.
- Endpoint POST de reactivación reservado al owner.
- Migración preparada para `profiles.is_active`, metadatos de baja, `account_invitations.processing_started_at` y funciones RLS que exigen un perfil activo.

### Pendiente antes de probar o desplegar
- La migración `20261202080000_safe_team_deactivation_and_invitation_recovery.sql` está en esta rama y **no se ha aplicado a Supabase**.
- La UI de Usuarios debe cambiar el texto/confirmación de “eliminar” a “retirar acceso”, mostrar la cantidad de tareas activas y ofrecer reactivación al owner.
- Revisar RLS de todas las tablas y funciones que consulten rol directamente, además de `private.is_staff/is_admin/is_owner`.
- Ejecutar build, TypeScript, pruebas unitarias y pruebas E2E de invitación, baja y reactivación en entorno aislado.
- No hacer merge ni desplegar a producción hasta completar estas verificaciones.


### Verificación de la rama
- Se añadieron pruebas unitarias para los permisos de baja de cuentas: únicamente owner puede retirar roles admin/team; admin puede retirar clientes; owner está protegido.
- No se ha podido completar una compilación de preview en Vercel: el proveedor devolvió `Deployment rate limited — retry in 24 hours`. Esto es un límite de despliegues, no un diagnóstico de compilación.
- No hay resultados de GitHub Actions asociados al commit consultado. Build, TypeScript y pruebas siguen pendientes de ejecución.


## Avance adicional: equipo y descubrimiento (2 de diciembre de 2026)

### Administración de usuarios
- El panel de Usuarios distingue cuentas activas e inactivas.
- La acción visible pasa a ser "Retirar acceso", no eliminar. Se conserva el perfil y el historial.
- El propietario puede retirar administradores y miembros del equipo; los administradores solo pueden retirar clientes.
- Antes de la baja, las tareas abiertas se reasignan al usuario que ejecuta la operación, con confirmación explícita en pantalla.
- El propietario puede reactivar una cuenta inactiva. La persona deberá iniciar sesión nuevamente.
- El texto de invitación del panel refleja el nuevo flujo: contraseña en el mismo enlace, sin segundo correo.

### Parser determinista de formularios
- Añadido `src/lib/discovery-form-parser.js` con tipos de pregunta, secciones, ayuda, opciones, obligatoriedad, opción "Otro" y condiciones sencillas.
- El parser rechaza texto libre que no siga el formato; no usa IA ni intenta adivinar campos.
- Añadida una primera vista previa local en el panel para pegar texto generado externamente, validar y revisar secciones/preguntas.
- Esta vista previa aún no guarda versiones ni envía enlaces.

### Modelo de expediente unificado
- Nueva migración preparada: `20261202120000_unified_work_cases_and_discovery_forms.sql`.
- `work_cases` vincula cada solicitud existente a un único expediente, sin duplicar contactos.
- Trigger de leads mantiene el expediente sincronizado con el estado de la solicitud y la relación de contacto.
- Tablas para eventos, formularios, snapshots inmutables, enlaces tokenizados, borradores/respuestas y documentos privados.
- Respuestas enviadas quedan inmutables; cada edición futura de un formulario debe crear una nueva versión.
- Las tablas de enlace/respuesta/archivos no tienen acceso directo para usuarios anónimos o autenticados; deben pasar por endpoints de servidor.

### Límites y seguridad
- Ambas migraciones nuevas siguen únicamente en GitHub, en esta rama. No se han aplicado a Supabase.
- No se ha desplegado nada a Vercel ni a producción.
- El panel guarda borradores persistentes, publica enlaces y permite revisar respuestas desde el expediente.
- Siguen pendientes la validación de migraciones en un entorno aislado, la auditoría completa de RLS, pruebas E2E y la inspección visual real en navegador.
- Vercel había comunicado límite de despliegues de 24 horas. Esperaremos a que se restablezca antes de pedir un nuevo preview.


### Requisitos, entregables y progreso ponderado
- Preparada una migración adicional para `project_requirements` y `project_deliverables`, ambos vinculados al mismo expediente y al proyecto cuando exista.
- Requisitos clasificables como funcionales, no funcionales, reglas de negocio o restricciones; con prioridad, criterios de aceptación, responsable y peso.
- Entregables con estado, responsable, fecha objetivo y referencias opcionales a Issue, Pull Request, Milestone y Release de GitHub.
- Visibilidad interna/cliente separada por registro.
- Vista `project_delivery_progress` calcula el progreso ponderado desde requisitos y entregables. No utiliza commits, líneas de código ni volumen de actividad.
- Al vincular un proyecto al expediente, la migración sincroniza el identificador del proyecto y el cliente asociado.


### Gestión persistente de formularios
- Nuevo endpoint de servidor `api/discovery/forms.js`: lista formularios por expediente, crea borradores con su primera versión y permite cerrar/revocar formularios y sus enlaces.
- Las versiones se validan nuevamente en servidor con el mismo parser determinista. El cliente no puede enviar un esquema JSON arbitrario.
- La vista previa del panel ahora permite seleccionar un expediente, guardar el borrador y ver formularios guardados.
- El endpoint exige sesión válida, rol owner/admin y perfil activo; usa service role solo en servidor.
- La publicación y envío de enlaces, respuestas públicas, reanudación de borradores y adjuntos todavía no están implementados.

### Compatibilidad con el CRM actual
- Al convertir una oportunidad existente en proyecto, un trigger vincula ese proyecto al expediente de su solicitud original mediante `crm_opportunities.lead_id`.
- El vínculo sincroniza cliente y proyecto y registra un evento, evitando crear un segundo expediente.


### Publicación y respuesta de formularios
- El propietario/admin puede publicar un borrador para un correo destinatario. El servidor crea un token aleatorio de 256 bits, guarda únicamente su SHA-256 y genera un enlace con caducidad (14 días por defecto, máximo 30).
- Mailjet registra aceptación del envío separada de entrega real; el webhook ahora actualiza el estado de los enlaces de formularios.
- Si Mailjet no acepta el correo, el enlace permanece visible para copiarlo manualmente. No se afirma que el correo llegó.
- Nueva ruta pública `/formulario?token=...`, excluida de indexación. El cliente puede revisar preguntas, guardar borrador y regresar con el mismo enlace.
- El endpoint valida respuestas por tipo, obligatoriedad y condiciones; limpia respuestas de preguntas que dejan de ser visibles.
- Al enviar, la respuesta y sus respuestas quedan inmutables. El formulario se cierra y los otros enlaces dejan de aceptar respuestas.
- Los formularios publicados no se editan; para ampliar información se crea un formulario complementario, conservando las respuestas anteriores.
- Las preguntas de archivo usan enlaces temporales de carga firmada al bucket privado project-documents (10 MB, MIME restringidos); el servidor valida el enlace, la pregunta, el borrador y el objeto antes de asociarlo al expediente. La revisión interna genera enlaces de descarga temporales.


### Propuestas y activación del proyecto
- La PR #24 (`feat/digital-quote-acceptance`) mantiene separado el flujo comercial de presupuestos: snapshots versionados, enlaces de decisión de un solo uso, aceptación/rechazo transaccional y registro manual de pagos.
- PR #24 es propietaria del flujo comercial digital: snapshots de propuestas, enlaces de decisión de un solo uso, aceptación/rechazo y confirmación manual de pagos. Sus endpoints se consolidan en dos funciones compartidas para respetar el límite de Vercel Hobby.
- PR #25 conserva el módulo CRM histórico de presupuestos (borradores, partidas, estados e impresión), pero no implementa aceptación pública, rechazo digital, pagos ni seguimiento de entrega del correo.
- La aceptación digital crea un proyecto único y no implica pago. El pago solo se registra después de verificar la recepción externa.
- La vinculación de presupuestos a expedientes y el seguimiento avanzado de entrega de correo quedan fuera de ambas PR hasta una integración posterior revisada y versionada.
- La activación de la cuenta cliente vincula los proyectos aceptados que estaban pendientes de asignación.

### Requisitos, entregables y GitHub
- El panel del proyecto permite crear y actualizar requisitos funcionales/no funcionales, reglas de negocio, restricciones y entregables.
- Los clientes solo ven los elementos con visibilidad client; el equipo puede actualizar estados y administración puede crear elementos.
- El progreso mostrado usa la vista ponderada project_delivery_progress cuando hay elementos; la estimación manual queda como alternativa inicial cuando todavía no existen.
- El proyecto guarda el enlace canónico de su repositorio GitHub. Codexia no concede acceso al código ni copia documentos del cliente a GitHub automáticamente. El token de sincronización se guarda únicamente como variable secreta de Vercel.
- Los entregables guardan referencias a Issues/PRs/Milestones/Releases y el endpoint de sincronización consulta sus estados en modo solo lectura. Requiere GITHUB_TOKEN de solo lectura en Vercel; nunca cambia automáticamente el estado de entrega ni cuenta commits/líneas como progreso.

### Revisión de expedientes
- api/discovery/review.js devuelve formularios, respuestas, documentos con enlaces temporales y eventos del expediente solo a owner/admin con perfil activo.
- El panel muestra el historial y las respuestas con el texto original de cada pregunta.
- La carga de archivos del cliente no expone la clave de servicio y los documentos permanecen en Storage privado; no se suben automáticamente al repositorio.


### Sincronización GitHub
- Endpoint protegido api/github/sync-deliverables.js consulta Issues, Pull Requests, Milestones y Releases vinculados a los entregables.
- El token se lee exclusivamente desde la variable secreta GITHUB_TOKEN del servidor Vercel. No se solicita ni se expone al navegador.
- Las señales se guardan como snapshot en project_deliverables.github_signals y se muestran en el portal.
- La sincronización es de solo lectura: no cambia el estado de los entregables, no crea tareas y no usa cantidad de commits o líneas de código como progreso.


### Compatibilidad con Vercel Hobby sin costes
- Vercel Hobby admite un máximo de 12 funciones serverless por deployment. La implementación consolida endpoints para respetar ese límite sin subir de plan.
- PR #24 consolida /api/quote, /api/quote-decision y las acciones de CRM de propuestas en dos funciones compartidas: /api/quotes y /api/crm/quotes.
- PR #25 consolida /api/discovery/forms, /respond, /review y /upload mediante rewrites explícitos a la función /api/discovery.
- Los handlers internos se mantienen fuera de api/, para que Vercel no los cuente como funciones independientes.
- vercel.json conserva las URLs públicas existentes mediante rewrites explícitos antes del fallback SPA.
- El despliegue combinado de PR #24 + PR #25 queda en 12 funciones serverless: 5 en la raíz de api/, 2 admin, 3 CRM, 1 GitHub y 1 Mailjet. No requiere Pro ni otro gasto adicional.
- Antes de publicar se debe confirmar que Vercel acepta las rutas catch-all y los rewrites en una preview READY, y probar cada endpoint.

- Los routers compartidos no confían en parámetros de query para decidir si ejecutar una acción pública o interna: presupuesto público se distingue por token + acción en el body; acciones internas de CRM por tipo de operación en el body, manteniendo autorización propia en cada handler.

- La función de descubrimiento utiliza rewrites explícitos en vercel.json en lugar de depender de rutas catch-all no verificadas en el runtime Node.js.

### Comprobación de compatibilidad de esquema existente (solo lectura)
- Se consultó information_schema en Supabase de producción sin ejecutar escrituras ni migraciones.
- Se confirmaron las columnas base utilizadas por el backfill y los triggers en leads, crm_contacts, crm_opportunities, crm_quotes, projects y profiles; también account_invitations, project_documents y project_updates.
- Se confirmó que `profiles.is_active`, `account_invitations.processing_started_at` y `projects.quote_id` todavía no existen en producción; las migraciones 080000 y 090000 los incorporan. También se confirmó que `crm_opportunities.lead_id`, `project_id` y `created_by` existen y son utilizables por los triggers.
- El vínculo `work_case_id` y el tracking comercial avanzado de correo se retiraron del conjunto, por lo que no deben aparecer en el despliegue actual.
- El historial remoto llega a `20261201222856`; ninguna de las migraciones nuevas 080000, 090000–090500, 120000, 130000, 150000 o 170000 se ha aplicado.
- Esta comprobación reduce el riesgo de referencias a columnas base inexistentes, pero no sustituye ejecutar las migraciones en un PostgreSQL/Supabase aislado.


## Auditoría de separación entre PR #25 y PR #24 (actualizada)

La separación de código ya se ejecutó en ambas ramas. El flujo comercial digital permanece en PR #24 y PR #25 conserva el CRM operativo y los nuevos flujos de expedientes, formularios, requisitos y entregables.

### Cambios aplicados

- PR #24 recibió los handlers internos `api-handlers/quote.js`, `api-handlers/quote-decision.js`, `api-handlers/crm/quote-decision.js` y `api-handlers/crm/quote-payment.js`; los endpoints administrativos de propuestas comprueban también `profiles.is_active`.
- PR #24 ahora expone los endpoints mediante `api/quotes.js` y `api/crm/quotes.js`, con rewrites explícitos en `vercel.json`. Se retiraron las cuatro funciones independientes anteriores para mantener el presupuesto de funciones de Vercel.
- PR #25 está apilada sobre PR #24: su diff no repite la página pública de propuestas, sus estilos, los routers/handlers comerciales ni las migraciones de aceptación, rechazo y pago.
- PR #25 conserva la pestaña y el módulo CRM histórico de presupuestos, pero se retiró el vínculo provisional con `work_cases`, el seguimiento de entrega del correo y los cambios comerciales adicionales que duplicaban el alcance de PR #24.
- La ruta `/propuesta` queda bajo la responsabilidad de PR #24. PR #25 conserva la regla de no indexación y agrega `/formulario` sin duplicar la página comercial.
- Las migraciones `20261202140000_link_quotes_to_work_cases.sql` y `20261202160000_quote_email_delivery_tracking.sql` también se retiraron de PR #25; esas capacidades quedan aplazadas, no se aplican parcialmente.

### Orden de migraciones después de la separación

La secuencia restante queda ordenada cronológicamente al integrar ambas PR:

1. `20261202080000_safe_team_deactivation_and_invitation_recovery.sql` (prerrequisito compartido entre PR #24 y PR #25)
2. `20261202090000` a `20261202090500` (flujo comercial, PR #24)
3. `20261202120000_unified_work_cases_and_discovery_forms.sql` (PR #25)
4. `20261202130000_project_requirements_and_deliverables.sql` (PR #25)
5. `20261202150000_project_github_repository.sql` (PR #25)
6. `20261202170000_github_delivery_signals.sql` (PR #25)

Las migraciones core de PR #25 no dependen de `crm_quotes`. La migración de vinculación presupuesto-expediente y el seguimiento avanzado de correo ya no forman parte del conjunto. No se debe renumerar la secuencia restante. La secuencia completa ya se aplicó en un PostgreSQL 17 efímero con un fixture base compatible con Supabase y aserciones funcionales; antes de producción aún debe revisarse el historial remoto y aplicarse el conjunto aprobado en una ventana controlada.

### Auditoría técnica y estado de verificación

- Separación aplicada y PR #25 apilada sobre PR #24; el diff de PR #25 contiene únicamente los cambios operativos.
- Gestión histórica de presupuestos conservada en `CRMPage.tsx`.
- Endpoints comerciales consolidados en PR #24; el árbol combinado contiene exactamente 12 funciones serverless.
- Revisión SQL/RLS ejecutada en PostgreSQL 17 efímero: las 11 migraciones nuevas se aplicaron en orden. Las aserciones verificaron aceptación/rechazo de presupuestos, pagos y su guardia de permisos, helpers de cuenta activa, políticas RLS, asociación de proyecto-expediente, unicidad de proyecto y bloqueo de modificaciones a respuestas enviadas.
- Las funciones `SECURITY DEFINER` de triggers tienen `search_path` fijo y permisos de ejecución restringidos; los helpers privados de rol se conceden a `authenticated` y `service_role`.
- La inmutabilidad de respuestas de descubrimiento comprueba tanto el envío anterior como el destino al actualizar una respuesta, evitando mover respuestas fuera de un formulario ya enviado.
- El trigger de oportunidades evita asociar un mismo proyecto a dos expedientes y provocar una violación de la restricción única.
- CI de PR #24 aprobado (run #325) y CI de la rama combinada de PR #25 aprobado (run #335), incluyendo build, pruebas unitarias, sintaxis de API y migraciones en PostgreSQL 17.
- El proveedor de autenticación comprueba `profiles.is_active` al iniciar o renovar sesión y cierra la sesión local si detecta una cuenta desactivada; API y RLS siguen siendo la autoridad de acceso.
- Las 11 rutas privilegiadas autenticadas que usan service role verifican `profiles.is_active` antes de ejecutar acciones; una prueba de regresión cubre administración, CRM, invitaciones, presupuestos, formularios y sincronización GitHub.
- La consulta de Supabase fue solo de lectura. Ninguna migración nueva se aplicó y no se modificó información de producción.
- Los previews READY existentes corresponden a commits anteriores a la integración actual; no se consideran evidencia de validación de la versión actual. No se creó otro deployment por el límite diario gratuito de Vercel.
- No se ha fusionado a `main` ni se ha desplegado a producción. Sigue pendiente un preview vigente para E2E y revisión visual; el check de Vercel está limitado temporalmente por la cuota diaria gratuita. La prueba aislada no sustituye la revisión final del historial remoto antes de aplicar migraciones.
