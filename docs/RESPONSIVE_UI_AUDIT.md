# Auditoría responsive y experiencia de usuario

## Alcance obligatorio

La revisión cubre la web pública y todas las superficies privadas, no solamente el CRM:

- Navegación global, menú móvil, cabeceras, pie y rutas de retorno.
- Acceso, recuperación de contraseña, invitaciones, aceptación/rechazo y configuración de cuenta.
- Área privada de cliente, propietario, administrador y equipo.
- CRM: resumen, consultas, contactos, oportunidades, tareas, actividad, presupuestos y catálogo.
- Bandeja flotante de notificaciones, paneles, formularios, confirmaciones y estados vacíos.
- Formularios públicos de descubrimiento, borradores, errores, validación y confirmación de envío.
- Proyectos, documentos, descargas firmadas, requisitos y entregables cuando se complete su interfaz.
- Estados de carga, errores de red, permisos insuficientes, sesiones caducadas y pantallas sin datos.

## Defecto de cabecera del área privada

**Problema comunicado:** en móvil se observa demasiado espacio entre el bloque superior de identidad/bienvenida y las acciones «Abrir CRM» y «Cerrar sesión».

**Corrección aplicada en esta rama:**
- Reducir el padding superior del área privada en móvil.
- Reducir el espacio vertical de la cabecera.
- Compactar los márgenes del título y la descripción.
- Colocar el distintivo de rol en una fila propia y las acciones CRM/cerrar sesión en dos columnas equilibradas.
- En cuentas de cliente, el único botón de cierre ocupa una anchura cómoda en lugar de quedar en media cuadrícula.
- En tabletas pequeñas, la cabecera pasa a una composición vertical controlada.
- Las pestañas del área privada se mantienen en una sola fila desplazable con el dedo.
- Evitar que nombres largos y textos de botones provoquen desbordamientos.
- Ajustar aún más el espaciado en pantallas de 380 px o menos.

La corrección está aplicada en CSS, pero su comprobación visual real queda pendiente de una preview accesible y pruebas en dispositivos/tamaños reales. No se debe marcar como verificada solo por inspección del código.

## Matriz de tamaños para pruebas

| Perfil | Anchos de referencia |
|---|---|
| Móvil estrecho | 320, 360 y 375 px |
| Móvil habitual | 390,  Android 412 y 430 px |
| Tablet | 600, 768 y 820 px |
| Portátil | 1024, 1280 y 1366 px |
| Escritorio | 1440 y 1920 px |

Probar también orientación horizontal en móvil/tablet, zoom del navegador al 200 %, teclado virtual abierto y áreas seguras del dispositivo.

## Lista de verificación visual y funcional

### Estructura y navegación
- [ ] No hay espacios verticales injustificados entre cabecera, título, acciones y contenido.
- [ ] No hay scroll horizontal global ni elementos cortados.
- [ ] Menú móvil abre/cierra, permite navegar y no tapa controles.
- [ ] Botón atrás mantiene el contexto esperado y no abandona accidentalmente el CRM.
- [ ] Cabeceras sticky no ocultan títulos ni anclas.
- [ ] Footer no invade contenido ni acciones flotantes.

### Área privada
- [ ] Bienvenida, rol, «Abrir CRM» y «Cerrar sesión» quedan compactos y ordenados.
- [ ] En móvil, las acciones no se separan excesivamente ni se comprimen.
- [ ] El nombre del usuario puede ser largo sin romper la cuadrícula.
- [ ] Las tarjetas de métricas se reorganizan sin texto cortado.
- [ ] Pestañas accesibles mediante desplazamiento horizontal cuando sea necesario.
- [ ] Formularios de seguridad, invitaciones, usuarios activos/inactivos y confirmaciones son utilizables con tacto.
- [ ] Área de cliente no muestra acciones administrativas.
- [ ] Carga, error, vacío y sesión expirada tienen estados comprensibles.

### CRM
- [ ] Cabecera CRM y retorno al área privada se ven correctamente.
- [ ] Navegación por pestañas funciona con tacto y teclado.
- [ ] Tablas tienen desplazamiento horizontal contenido, sin ensanchar toda la página.
- [ ] Formularios y editores se convierten a una columna en móvil.
- [ ] Acciones de cada tarjeta no se solapan.
- [ ] Presupuestos, impresión y detalles no se recortan.
- [ ] La bandeja de notificaciones permanece dentro del viewport y no tapa controles importantes.
- [ ] Estados de error, confirmación y carga son distinguibles.

### Formularios y documentos
- [ ] Preguntas largas, opciones extensas y ayudas no rompen el diseño.
- [ ] Validaciones y errores aparecen junto al contexto correcto.
- [ ] Los enlaces públicos y las confirmaciones son legibles en móvil.
- [ ] Adjuntos muestran nombre, tipo, tamaño, progreso y error cuando se implemente la carga.
- [ ] Documentos privados solo ofrecen descargas autorizadas.

### Accesibilidad y calidad
- [ ] Contraste suficiente en texto, controles, estados y elementos deshabilitados.
- [ ] Foco visible en todos los controles interactivos.
- [ ] Botones táctiles con área cómoda y separación suficiente.
- [ ] Etiquetas y nombres accesibles para iconos y campos.
- [ ] Orden de tabulación lógico y sin trampas de foco.
- [ ] Respeto a prefers-reduced-motion y reducción de transparencias.
- [ ] Ningún texto importante depende solo del color.

## Estado de verificación

- **Inspección estática:** iniciada sobre PortalPage, CRMPage, CRMInbox, SiteShell y estilos globales.
- **Corrección de cabecera privada:** aplicada en esta rama.
- **Pruebas visuales en navegador y dispositivos:** pendientes; requieren preview accesible una vez disponible.
- **Build, sintaxis de API y pruebas unitarias:** aprobados en GitHub Actions (run #335 para la rama combinada). **E2E y validación visual real:** pendientes por falta de preview vigente.
- **Producción:** no desplegar desde esta tarea. Mantener cambios en `feat/unified-crm-workflow`.

## Próximas correcciones de interfaz

1. Completar inspección por componentes y corregir defectos encontrados.
2. Revisar la distribución de acciones de cabecera y navegación del CRM en móvil/tablet.
3. Revisar panel flotante de notificaciones en pantallas pequeñas y con teclado abierto.
4. Completar la interfaz de expediente, revisión de respuestas, requisitos y entregables con estados responsive.
5. Ejecutar la matriz visual y registrar capturas/resultado por tamaño antes de aprobar el PR.


## Actualización de implementación (4 dic 2026)
- La cabecera móvil del área privada ahora reduce el espacio vertical y coloca el distintivo del rol en una fila, con Abrir CRM y Cerrar sesión en dos columnas; para clientes, Cerrar sesión ocupa la fila completa.
- La navegación de pestañas del panel y del CRM se mantiene en filas horizontales desplazables en móvil. Las secciones visibles del CRM se simplificaron a Solicitudes, Presupuestos y Catálogo para owner/admin.
- Se incorporaron controles responsive para formularios públicos de descubrimiento, adjuntos, revisión de respuestas, requisitos, entregables y enlaces de repositorio.
- La auditoría funcional ahora contempla estados de formularios, respuestas, documentos privados, propuesta pública, estados de pago y progreso ponderado.
- Verificación visual real: pendiente. Las correcciones CSS están implementadas, pero no se consideran aprobadas hasta inspeccionar una preview actualizada en anchos 320–1920 px y corregir defectos observados.
- Build y pruebas: se ejecutan mediante GitHub Actions; registrar el resultado del último commit antes de aprobar.
- Producción: no desplegar hasta cerrar las pruebas y aprobar la PR.


## Matriz visual obligatoria antes de producción
- Móvil estrecho: 320 px y 360 px.
- Móvil habitual: 375 px, 390 px y 430 px.
- Tableta: 768 px y 900 px.
- Portátil: 1024 px, 1280 px y 1366 px.
- Escritorio amplio: 1600 px y 1920 px.
- En cada grupo: área privada, CRM, bandeja de notificaciones, lista de solicitudes, detalle de proyecto, formularios, adjuntos, propuestas públicas, errores, cargas y estados vacíos.
- Revisar que no exista scroll horizontal accidental, controles tapados, títulos truncados, botones fuera de pantalla ni formularios con columnas demasiado estrechas.
- Validar teclado, foco visible, contraste, labels, targets táctiles y reduced motion.


## Registro histórico de compilación automatizada (commit 32a8d2e, superado por CI posterior)
- 30/30 pruebas unitarias aprobadas.
- Comprobaciones de sintaxis de endpoints aprobadas.
- TypeScript y Vite build aprobados.
- Prerender SEO generó 26 documentos de rutas.
- Este registro corresponde a una compilación anterior. Los previews READY disponibles ahora pertenecen a commits previos a la integración actual; el check de Vercel de la rama actual está limitado por la cuota diaria gratuita, por lo que todavía no se han capturado pantallas actuales.


## Segunda pasada estática de responsive (sin recursos de pago)
Fecha de revisión: 4 dic 2026.

### Áreas revisadas en código
- Área privada: cabecera de usuario, rol, acciones CRM/salir, estadísticas, pestañas, lista y detalle de proyectos, requisitos, entregables, actualizaciones, documentos, carga de archivos, formularios, respuestas, usuarios e invitaciones.
- CRM: cabecera, navegación, métricas, formularios, tarjetas, tablas con scroll interno, editor de presupuestos, historial y estados.
- Bandeja de notificaciones: posición flotante, panel, lista, respuesta de correo y viewport móvil.
- Formularios públicos: preguntas, opciones, adjuntos, borradores, acciones y estados.
- Presupuestos públicos: tabla de conceptos, totales, respuesta y confirmación.
- Acceso, invitaciones, seguridad de cuenta y componentes comunes.

### Correcciones adicionales incluidas
- Se compactó la cabecera del área privada en móvil: menos separación vertical, título y descripción más próximos, y acciones inmediatamente debajo.
- Las acciones CRM y cerrar sesión usan columnas flexibles y targets táctiles de al menos 42–44 px.
- Ajustes específicos para 320–380 px, tabletas y escritorio; anchuras mínimas, overflow-wrap y controles que no exceden el contenedor.
- Se añadieron estados de foco visibles y ajustes de movimiento reducido en formularios y bandeja de notificaciones.
- El panel flotante de notificaciones respeta safe-area y altura dinámica del viewport.
- Formularios públicos y presupuestos se adaptan a pantallas estrechas sin comprimir campos ni totales.

### Limitación de validación visual
- No se ha creado un escritorio Vercel ni una rama de base de datos porque esos recursos pueden generar cargos. Se respeta el requisito de cero gastos.
- No se ha podido tomar una captura real de la preview ni probar flujos autenticados en navegador.
- La inspección de esta pasada es estática sobre JSX/CSS, no equivale a aprobación visual en dispositivos.
- Matriz pendiente cuando exista una preview gratuita y accesible: 320, 360, 375, 390, 430, 768, 900, 1024, 1280, 1366, 1600 y 1920 px.
- No publicar hasta que la preview pueda inspeccionarse o se complete una alternativa gratuita de prueba visual.

## Estado actualizado de la auditoría (4 dic 2026, tras la integración)

- La cabecera privada conserva la corrección CSS: en móvil usa un espacio de 6 px entre bloque de identidad y acciones, reduce el padding superior a 14 px y organiza el distintivo de rol en una fila completa. CRM y cerrar sesión ocupan dos columnas; en cuentas cliente, cerrar sesión ocupa la fila completa.
- La inspección estática confirma que las reglas finales para 320–680 px prevalecen sobre los ajustes anteriores y que la cabecera tablet (681–900 px) pasa a una composición vertical.
- La rama combinada pasó Verify application y las pruebas de migración en PostgreSQL 17. Esto valida build, sintaxis y comportamiento de base de datos, no el renderizado real del navegador.
- Los previews READY disponibles pertenecen a commits anteriores a la integración actual. El check de Vercel no pudo crear un preview nuevo por el límite diario gratuito de deployments.
- Por tanto, la corrección de cabecera sigue **pendiente de aprobación visual**. No se marcará como terminada hasta inspeccionar la preview vigente en 320, 360, 375, 390, 430, 768, 900, 1024, 1280, 1366, 1600 y 1920 px.
- No se ha desplegado a producción. Mantener el área privada y el CRM en esta rama hasta completar la prueba visual, teclado, orientación y zoom.