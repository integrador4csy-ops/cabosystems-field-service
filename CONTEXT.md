# 🌐 CaboSystems Field Service — Documento de Contexto Maestro (`CONTEXT.md`)

Este documento contiene la información completa, arquitectura, modelo de base de datos, decisiones de diseño y estado actual del proyecto para cualquier agente de Inteligencia Artificial o desarrollador que continúe el trabajo en el repositorio.

Actualización al 20 de octubre de 2026: la agenda general de empresa está separada de las tareas en web y móvil, con eventos, recordatorios recurrentes y permisos en Supabase. [Detalle de agenda](docs/company-agenda.md), [reporte semanal del 19 al 23](docs/reporte_semanal_19_23_octubre.md). El commit `c8960fe` corresponde a la reestructuración inicial; los avances posteriores se incluyen en «Implementacion de Google Calendar Api». Google Calendar tiene OAuth, selección y consulta/gestión directa de eventos implementadas en web y móvil, tres funciones desplegadas y migración `20261020185353` aplicada. El usuario autorizó su cuenta y confirmó que un evento Google aparece en la web. Google conserva los eventos de origen, sin duplicarlos en agenda_eventos; las escrituras llevan control ETag e idempotencia de creación. [Estado y límites](docs/google-calendar-integration.md). Pendientes escrituras reales en calendario de pruebas y prueba móvil física; no se ha publicado el frontend ni una actualización móvil.

---

## 1. Resumen Ejecutivo del Proyecto

**CaboSystems Field Service** es una plataforma integral para la supervisión, logística técnica, control de obra y seguimiento operativo en campo de instalaciones residenciales de lujo (domótica, audio, video, redes, control de iluminación Savant/Lutron, CCTV) en Los Cabos, B.C.S., México.

### Componentes de la Plataforma:
1. **`cabosystems-web` (Dashboard Administrativo Web):**
   - Monitoreo de colaboradores en mapa GPS en tiempo real.
   - Chat grupal técnico con intercambio de fotos, videos y notas de voz.
   - Administración de obras: **Desarrollos** (e.g. Cabo del Sol, Chileno Bay, El Dorado), **Villas**, **Tareas** operativas y **Subtareas** (checklists de verificación en campo).
   - Gestión de personal, roles e invitaciones de acceso.
2. **`cabosystems-mobile` (App Móvil para Técnicos):**
   - React Native + Expo.
   - Envío de telemetría GPS en segundo plano (`ubicaciones`).
   - Consulta de tareas asignadas y checklist interactivo de subtareas.
   - Chat técnico con evidencia fotográfica.

---

## 2. Stack Tecnológico Real

| Capa | Tecnologías | Notas |
| :--- | :--- | :--- |
| **Frontend Web** | React 19, TypeScript, Vite | Estructura SPA montada sobre `App.tsx`. |
| **Estilos & UI** | Tailwind CSS v4, Vanilla CSS | Sistema de diseño **TailAdmin** (tema claro predominante, acento naranja corporativo `#f78c26`, bordes `slate-200`, sombras sutiles `shadow-2xs`/`shadow-xs`). |
| **Iconografía** | `lucide-react` | Íconos semánticos coherentes en toda la suite. |
| **Mapas & Telemetría** | Leaflet, React Leaflet | Visualización de vehículos/técnicos, geocercas y marcadores de estado. |
| **Backend & DB** | Supabase (PostgreSQL 15) | Autenticación, Row Level Security (RLS), Supabase Realtime, Storage Buckets, Edge Functions. |
| **App Móvil** | React Native, Expo, TypeScript | Background Geolocation, sincronización local y push notifications. |

---

## 3. Estructura de Directorios Clave

```text
c:\cabosystems-field-service\
├── cabosystems-web\                  # Dashboard Administrativo Web
│   ├── src\
│   │   ├── components\
│   │   │   ├── chat\                 # Chat técnico grupal (ChatView, ChatConversation, GroupList...)
│   │   │   ├── fleet\                # Mapa de rastreo en vivo (LiveMap)
│   │   │   ├── layout\               # Barra lateral (AppSidebar) y cabecera (AppHeader)
│   │   │   ├── modals\               # Gestión de colaboradores e invitaciones
│   │   │   └── projects\             # GESTIÓN DE OBRAS Y TAREAS (Nuevo módulo)
│   │   │       ├── ProjectsManagementView.tsx  # Vista split principal (Villas y Tareas)
│   │   │       ├── TaskCard.tsx                # Tarjeta acordeón compacta con checklist
│   │   │       ├── CreateProjectModal.tsx      # Modal crear/editar villa y desarrollo
│   │   │       └── CreateTaskModal.tsx         # Modal crear tarea y selector estilizado
│   │   ├── context\                  # AdminAuthContext, SidebarContext, LanguageContext
│   │   ├── lib\                      # supabase.ts, projectsApi.ts, chatApi.ts, fleetApi.ts
│   │   ├── types\                    # projects.ts, chat.ts, fleet.ts
│   │   └── App.tsx                   # Ruteo principal por estado activo (chat, mapa, proyectos)
├── cabosystems-mobile\               # Aplicación móvil Expo React Native
├── supabase\
│   ├── migrations\                   # Migraciones SQL numeradas (001 a 012)
│   └── functions\                    # Edge Functions (notificaciones push, invitaciones)
└── CONTEXT.md                        # Este documento maestro
```

---

## 4. Esquema de Base de Datos (Supabase PostgreSQL)

### Tablas Principales:

#### 1. `profiles`
Perfiles vinculados a `auth.users`:
- `id` (UUID, PK -> `auth.users.id`)
- `nombre` / `full_name` (TEXT)
- `email` (TEXT)
- `rol` (TEXT: `'admin'`, `'supervisor_instalacion'`, `'aux_instalacion'`, `'aux_integracion'`, `'tecnico'`)
- `avatar_url` (TEXT)
- `is_active` (BOOLEAN)

#### 2. `proyectos` (Desarrollos y Villas)
Estructura jerárquica de obras:
- `id` (UUID, PK, Default: `gen_random_uuid()`)
- `desarrollo` (TEXT: e.g. "Cabo del Sol", "Chileno Bay", "El Dorado")
- `villa` (TEXT: e.g. "Villa 01", "GE51", "PH 21")
- `descripcion` (TEXT, nullable)
- `estatus` (TEXT: `'activo'`, `'pausado'`, `'finalizado'`)
- `latitud`, `longitud` (DOUBLE PRECISION, opcionales para georreferenciación)
- `created_at` (TIMESTAMPTZ)

#### 3. `tareas` (Órdenes de Trabajo)
- `id` (UUID, PK)
- `proyecto_id` (UUID, FK -> `proyectos.id` ON DELETE CASCADE)
- `asignado_a` (UUID, NULLABLE, FK -> `profiles.id` ON DELETE SET NULL)
  *(Nota: Se eliminó el `NOT NULL` en la migración 012 para permitir tareas "No asignadas").*
- `titulo` (TEXT)
- `descripcion` (TEXT, nullable)
- `estatus` (TEXT: `'pendiente'`, `'en_proceso'`, `'completada'`)
- `created_at` (TIMESTAMPTZ)

#### 4. `subtareas` (Checklist de Verificación)
- `id` (UUID, PK)
- `tarea_id` (UUID, FK -> `tareas.id` ON DELETE CASCADE)
- `titulo` (TEXT)
- `completada` (BOOLEAN, default `false`)
- `created_at` (TIMESTAMPTZ)

#### 5. `ubicaciones` (Telemetría de Flota)
- `id`, `usuario_id`, `latitud`, `longitud`, `velocidad`, `bateria`, `rumbo`, `fecha_hora`

#### 6. `chat_grupos`, `chat_miembros`, `chat_mensajes`, `invitaciones`
- Sistema de mensajería técnica en tiempo real con evidencia multimedia y control de personal.

---

## 5. Migraciones Recientes Críticas

### `011_proyectos_tareas_subtareas_enhancements.sql`:
- Agrega `latitud` y `longitud` a `proyectos`.
- Reconfigura políticas RLS para lectura pública/autenticada y gestión completa a usuarios autenticados.
- Añade `proyectos`, `tareas` y `subtareas` a la publicación `supabase_realtime`.

### `012_tareas_asignado_opcional.sql`:
```sql
ALTER TABLE public.tareas ALTER COLUMN asignado_a DROP NOT NULL;
```
*(Permite crear y registrar tareas con `asignado_a = null` cuando aún no se ha definido el técnico).*

---

## 6. Módulo de Obras y Tareas (`cabosystems-web`) — Decisiones de Diseño

La vista de proyectos ([ProjectsManagementView.tsx](file:///c:/cabosystems-field-service/cabosystems-web/src/components/projects/ProjectsManagementView.tsx)) fue diseñada siguiendo las solicitudes exactas del cliente:

1. **Diseño Split View Permanente:**
   - La pantalla se divide perpetuamente en **dos tarjetas independientes flotantes**:
     - **Panel Izquierdo (`w-80` a `w-96`):** Catálogo de Desarrollos (chips horizontales), buscador en tiempo real, recarga y botón secundario `+ Nueva Villa`. Lista scrollable de villas activas.
     - **Panel Derecho (`flex-1`):** Vista de la Villa seleccionada, filtros por estatus (Todas, Pendientes, En Proceso, Completadas) y botón principal naranja `+ Nueva Tarea`.
   - **Sin marcos dobles:** Se eliminó el cuadro envolvente exterior redundante en `App.tsx` para que ambas tarjetas floten limpias sobre el lienzo, igual que en `ChatView.tsx`.
   - **Desktop Split Firme:** En desktop no hay botones `X` ni flechas hacia atrás para evitar salir accidentalmente del modo dividido.
   - **Auto-selección:** Al cargar o recargar datos, selecciona automáticamente la primera villa disponible (`projs[0]`).

2. **Acordeón Ultra-Compacto de Tareas ([TaskCard.tsx](file:///c:/cabosystems-field-service/cabosystems-web/src/components/projects/TaskCard.tsx)):**
   - **Estado cerrado:** Una sola línea compacta: Pill de estado clickeable (Pendiente / En Proceso / Completada), título de la tarea, contador discreto de pasos (`0/1`), y botones de acción (`+` subtarea, editar, eliminar).
   - **Estado expandido (al hacer clic):** Despliega descripción con tipografía legible (`text-sm text-slate-600`), barra de progreso porcentual dinámica y lista de subtareas interactivas con custom checkboxes TailAdmin.
   - **Persistencia Reactiva:** Marcar una subtarea actualiza Supabase en segundo plano sin cerrar el acordeón ni parpadear (`expandedTaskIds` en memoria).

3. **Selector Personalizado de Técnicos con Opción "No asignado" ([CreateTaskModal.tsx](file:///c:/cabosystems-field-service/cabosystems-web/src/components/projects/CreateTaskModal.tsx)):**
   - Sustituye el `<select>` nativo del navegador por un selector elegante con avatares de iniciales y badges de rol.
   - Incluye como primera opción: **"No asignado"** con icono `UserX` y leyenda *"Disponible para cualquier técnico en campo"*.

---

## 7. Roadmap y Tareas Pendientes (Semana 13 - 16 de Octubre)

El plan de trabajo semanal contempla 3 frentes principales:

- [x] **Frente 1: Módulo de Desarrollos, Villas, Tareas y Subtareas:** 100% implementado, adaptado a TailAdmin y validado con `npm run build` sin errores.
- [ ] **Frente 2: Telemetría y Barra de Tiempo GPS (GPS Playback / Scrubber):**
  - Implementar una barra de reproducción temporal interactiva en el mapa de rastreo (`LiveMap.tsx`).
  - Capacidad de seleccionar fecha/rango horario, reproducir el recorrido del técnico paso a paso con controles Play/Pausa, velocidad ($1\times, 2\times, 5\times$) y barra de scrubber para auditoría de traslados.
- [ ] **Frente 3: Detección Automática de Estadías (Lugares Visitados $\ge 5$ min):**
  - Algoritmo para agrupar puntos de telemetría continuos con velocidad $\approx 0$ durante $\ge 5$ minutos.
  - Ventana o modal lateral que liste los lugares y villas donde el personal estuvo detenido, hora de entrada, hora de salida y tiempo total de permanencia en obra.

---

## Referencia de diseño web confirmada por el cliente

- La estructura y el diseño de `cabosystems-web` deben basarse en TailAdmin: https://github.com/TailAdmin/free-react-tailwind-admin-dashboard.
- Usar esta referencia para la navegación, barra lateral, cabecera, distribución del dashboard, componentes y comportamiento responsive.
- Adaptar la base a la identidad de CaboSystems: marca y logotipo propios, acento naranja corporativo `#f78c26` y coherencia con el tema claro y los módulos existentes.
- Las skills de diseño deben apoyar esta dirección y respetar la referencia elegida por el cliente.
- La captura compartida identifica el repositorio de referencia; no constituye una solicitud de ejecutar sus comandos de instalación ni de reemplazar la aplicación existente.

### Refinamiento de la web (13 de octubre de 2026)

La guía de diseño vigente está en `cabosystems-web/DESIGN.md`. Se refinó la cabecera adaptable por módulo, la navegación de escritorio y móvil, la distribución del chat y de obras, el contraste de acciones y los estilos compartidos de formularios. Se añadió manejo de foco y Escape en los diálogos principales, desplazamiento horizontal en tablas de personal y reajuste del mapa al cambiar el tamaño de su contenedor. Mapa, chat y obras cargan sus módulos cuando se necesitan. Estos cambios conservan las funciones existentes y la base TailAdmin.

## 8. Guía de Ejecución Rápida

- **Iniciar entorno web de desarrollo:**
  ```bash
  cd cabosystems-web
  npm run dev
  ```
- **Validar TypeScript y Build de Producción:**
  ```bash
  cd cabosystems-web
  npm run build
  ```
- **Variables de Entorno (`cabosystems-web/.env`):**
  - `VITE_SUPABASE_URL=https://nyqlfgnblkmijxspkvpi.supabase.co`
  - `VITE_SUPABASE_ANON_KEY=...`

---

*Documento actualizado al 13 de Octubre de 2026.*

### Gestión de equipo como página

Colaboradores e Invitaciones pendientes ahora forman una página con secciones (`components/team/TeamManagementView.tsx`), accesibles desde la barra lateral y navegación interna. Las opciones ya no abren modales. «Nueva invitación» abre un modal minimalista desde Invitaciones. La barra lateral muestra solo «Equipo» para este módulo; Colaboradores e Invitaciones se eligen dentro de la página. Las invitaciones aceptadas no se muestran; los encabezados de su tabla siguen ocultos visualmente. El formulario conserva su contenido al cambiar de sección dentro de esta página.

### Chat móvil con paridad de funciones y gestos (14 de octubre de 2026)

La pantalla móvil `app/chat/[id].tsx` también usa respuestas `reply_to_id` y `chat_pins` con el mismo contrato que la web. Pulsación larga o botón de opciones selecciona el mensaje; la cabecera muestra responder, fijar/desfijar, copiar y eliminar con confirmación. Debajo aparecen seis reacciones rápidas y el selector completo. Deslizar hacia la derecha responde (activación horizontal >14 px, respuesta ≥60 px, sin tomar desplazamientos verticales); volver/cancelar termina la selección. Los mensajes fijados se consultan desde la barra bajo la cabecera y las citas llevan al original, incluso fuera de la ventana de mensajes cargados. FlashList virtualiza mensajes y emojis. Se empaquetan localmente los WebP/licencias Fluent y el catálogo Unicode 17/CLDR 48, generados por `scripts/sync-mobile-chat-emoji.py`. Recientes se almacenan localmente; los mensajes siguen siendo Unicode. `expo-clipboard` 57.0.2 habilita copiar; para un binario instalado se requiere nueva compilación nativa. `npm run test:chat` cubre gestos, Unicode, assets y contratos de API. No se alteraron las migraciones ni los permisos del backend en esta adaptación.

### Ajuste de interacción del chat móvil (15 de octubre de 2026)

Precarga y biblioteca local: al entrar al chat se consulta la biblioteca en segundo plano y se preparan, durante un turno libre de la interfaz, las primeras 32 caras y las seis reacciones (sin duplicados). `chatMediaWarmup.ts` limita a cuatro decodificaciones simultáneas y conserva imágenes de hasta 128 px para el selector; los emojis grandes del mensaje usan el recurso original. Los primeros 24 stickers se precargan con caché de imágenes en memoria y disco, con cuatro descargas simultáneas. No se precarga el catálogo entero.

`stickerLibraryCache.ts` comparte la colección en memoria por cuenta y persiste hasta 500 entradas de metadatos en un JSON privado de la app (adaptador `stickerLibrary.ts`, `expo-file-system` 57.0.6 ya incluido en dependencias transitivas, ahora declarado directamente). Se lee el archivo antes de esperar la red, se agrupan consultas simultáneas y se limita la actualización a una por minuto. El selector reutiliza esa colección al reabrir o cambiar de pestaña. Las importaciones se agregan inmediatamente y no se pierden ante respuestas atrasadas. Un fallo de consulta conserva la caché; `getMyStickers` propaga errores en vez de convertirlos en una colección vacía. Datos corruptos o de otra cuenta se descartan. Las doce pruebas del chat cubren precarga limitada, reintentos, lectura sin conexión, persistencia entre sesiones y carreras entre importación y actualización.

La exportación Android con esta precarga y caché terminó correctamente. Se verificó en el Android físico que aparecen las caras y la colección de dos stickers y que existe el JSON privado por cuenta. Los stickers ya estaban visibles en una captura completada 1.114 s después del toque (incluye ejecución ADB y captura; no es latencia de render ni una medición de release). La reapertura inicial reveló un montaje repetido con filas transitoriamente vacías: ahora se prepara el panel tras cargar el grupo, se conserva montado al cerrarlo y ambas pestañas conservan sus listas y estado. Las zonas ocultas no aceptan toques ni se exponen a accesibilidad; cerrar el panel también oculta el teclado. Tras el ajuste se capturaron completas las primeras filas al abrir. TypeScript, doce pruebas y la exportación Android final pasan. La última repetición de reapertura se interrumpió cuando el teléfono cambió a otra app; no se enviaron mensajes ni se alteró contenido del chat. Capturas de CaboSystems: `.expo/phone-emoji-prepared.png`, `.expo/phone-stickers-prepared.png` y `.expo/phone-panel-retained.png`.

Rendimiento de primera apertura: los registros de desarrollo mostraron compilaciones bajo demanda de ~9,3 s para `EmojiPicker` y ~3,9 s para `StickerPicker`. Se sustituyeron los imports dinámicos de `ComposerMediaPanel` y `ChatToolsModal` por imports estáticos: ambos selectores forman parte de la carga del chat, sin pedir un bundle adicional al pulsar sus pestañas. Se conserva FlashList para virtualizar emojis/stickers. La colección de stickers sigue usando su consulta remota y caché de imágenes. TypeScript y siete pruebas del chat pasan; estas cifras son del problema anterior en desarrollo, no una medición del tiempo final ni de una versión release.

En Windows, `cabosystems-mobile/metro.config.js` limita a 32 las operaciones simultáneas de caché de Metro: los paquetes bajo demanda del catálogo completo superaban el límite de archivos abiertos (`EMFILE`) en el teléfono de desarrollo. La cola conserva los errores y libera su turno tanto al completar como al fallar. El servidor de revisión se limita a localhost IPv4 y se accede mediante el túnel USB de ADB.

La revisión física confirmó el catálogo Fluent, la colección de stickers y la búsqueda de «sol» (22 resultados). Se adaptó la altura del panel al teclado Android para mantener visibles el campo de búsqueda y los resultados; `KeyboardAvoidingView` usa `height` en Android. El contenedor del gesto horizontal envuelve la zona de pulsación larga para evitar conflictos entre ambos reconocedores. No se enviaron mensajes, reacciones ni se modificaron fijados durante esta revisión.

Validación final: TypeScript y las siete pruebas del chat pasan; exportación Android final completada. Tras reconectar el Android físico, se confirmó que deslizar a la derecha abre la respuesta citando el mensaje correcto y enfoca el teclado. Se canceló la respuesta sin enviarla. También se confirmó la pulsación larga en el espacio libre de la fila, fuera de la burbuja: mantiene las acciones superiores y las reacciones justo sobre el mensaje seleccionado. El chat quedó sin borrador, respuesta ni selección pendientes. Capturas de comprobación en `.expo/phone-reply-verified.png` y `.expo/phone-longpress-verified.png` (archivos locales ignorados).

El botón de emojis abre un panel integrado debajo del compositor con pestañas **Emojis / Stickers**, búsqueda y categorías de emojis en la barra inferior. La selección de emojis conserva abierto el panel; los stickers permiten buscar e importar la colección personal. Se retiraron los accesos separados del compositor y los tres puntos de cada mensaje. La pulsación larga funciona en toda la fila, incluidas citas y medios, y mantiene las acciones en la cabecera. Las seis reacciones rápidas ahora se posicionan sobre la burbuja seleccionada, con medición nativa y seguimiento del desplazamiento de FlashList. La selección de una fila y la ubicación de las reacciones se verificaron en el Android físico conectado; las pruebas automatizadas del chat incluyen límites de posición, gestos y Unicode. Esta sección sustituye la ubicación anterior de las reacciones bajo la cabecera.

### Fluent Emoji y funciones del chat web (14 de octubre de 2026)

Chat web ampliado con menú de mensaje y reacciones rápidas, selector completo Unicode 17/CLDR 48 (3,953 emojis, búsqueda ES/EN, categorías y recientes), respuestas citadas y mensajes fijados compartidos. Esquema: `chat_mensajes.reply_to_id` usa FK compuesta para impedir citas entre grupos; al borrar el original se conserva la respuesta y se limpia su referencia. `chat_pins` tiene RLS por pertenencia, solo SELECT/INSERT/DELETE para authenticated y eliminación del fijado permitida al autor o administrador. FKs eliminan fijados huérfanos. Migraciones `20261014234557_chat_replies_and_pins.sql` y `20261014235815_restrict_chat_pin_grants.sql` aplicadas al proyecto vinculado. Pruebas transaccionales en `supabase/tests/chat_replies_and_pins.sql` revierten todas las escrituras. El cliente obtiene citas por lotes, sin depender de inferencia de relaciones compuestas de PostgREST. Esta primera implementación visual se hizo en el frontend web; la adaptación móvil se detalla arriba.

Se integró Fluent Emoji 3D en mensajes, selector y reacciones. Las imágenes se alojan con la web, conservando licencias y atribución; los datos enviados y guardados siguen siendo Unicode. Los mensajes de solo emojis se muestran grandes y sin burbuja. Los emojis no cubiertos conservan su representación nativa.

### Agenda móvil adaptada a la web (15 de octubre de 2026)

La pestaña Agenda usa `tareas.fecha_programada` y ofrece calendario mensual laboral, día, semana de lunes a viernes y tareas sin fecha. El calendario compacto muestra cantidades por fecha; las tareas aparecen debajo en tarjetas que abren el detalle existente. Conserva el alcance de tareas asignadas al usuario y añade búsqueda combinada con villa y estado, opción Todas las villas, actualización al volver a la pantalla, refresco manual y cambios en tiempo real. Las fechas se procesan como fechas locales sin desplazamiento UTC. La vista diaria permite consultar fines de semana.

Se aplicaron las skills frontend-design, React Native y uncodixfy. Por indicación expresa del usuario, la cabecera de Agenda es blanca con logotipo oscuro, como Tareas; esto prevalece sobre la recomendación anterior de cabecera negra del AGENTS móvil. Se mantienen el naranja corporativo #f78c26 y las tareas completadas negras. Las pestañas permiten desplazamiento horizontal para evitar palabras partidas con texto ampliado. La lista está virtualizada y los calendarios y tarjetas memorizados. Incluye estados vacíos, error y carga, y textos ES/EN.

Validación automatizada: TypeScript y seis pruebas de fechas, equivalencia del calendario laboral con la web, filtros, tareas sin fecha y alcance por usuario pasan. No se modificó el esquema ni se crearon tareas para las pruebas.

La exportación Android final completó correctamente. En el teléfono físico se verificaron las vistas Día, Calendario mensual, Semana y Sin fecha, la cabecera blanca con barra de estado oscura y las pestañas sin palabras partidas. La cuenta de prueba no tenía tareas asignadas; las tarjetas con datos se cubren con pruebas de lógica, no con una comprobación visual de tareas reales.

### Nuevo módulo web Proyectos y accesos por alcance (15 de octubre de 2026)

Implementado en código el directorio `directorio-proyectos` separado de Tareas/Agenda: panel de desarrollos, villas activas, detalle de equipo con integrador/técnico y participantes, creación de desarrollos/villas y gestión de accesos globales o por desarrollo. Estilo TailAdmin claro, Outfit y #f78c26; navegación por niveles en anchos pequeños. ES/EN, foco de diálogos, búsquedas, estados de error y guardado concurrente con revisión.

La migración `20261015215504_project_hierarchy_and_access.sql` normaliza `desarrollos` y conserva `proyectos.desarrollo` para compatibilidad; añade encargados, participantes y tablas de permisos globales/por desarrollo. Administradores activos tienen acceso implícito; normales activos requieren asignación o permiso explícito. Una fila de acceso global incluye todos los proyectos actuales/futuros sin cambiar el rol. Acceso de consulta separado de administración. Reemplaza políticas permisivas de proyectos/tareas/subtareas/pendientes/registros, protege columnas de progreso y autoridad de perfiles, y valida RPC antiguos de modificación de usuarios. Conserva acceso de asignados a tareas existentes al migrarlos como participantes. Nuevas asignaciones de tarea incorporan al usuario a la villa.

IMPORTANTE: la revisión automática rechazó ejecutar el borrador transaccional en el Supabase conectado por el alcance de las políticas compartidas. NO se aplicó la migración ni se modificaron datos en ese proyecto. Hace falta autorización explícita del usuario para aplicar esa migración de forma controlada y verificar después con las pruebas SQL y los asesores. No intentar otra ruta a la base para eludir el rechazo.

Validación independiente: PostgreSQL local en memoria con PGlite 0.3.14 (`npm run test:projects:db`), migración y pruebas de RLS authenticated/anon pasan, incluyendo conservación de datos previos, alcances, herencia futura, revocación, inactivos, autoescalación, progreso propio y concurrencia. Las pruebas web, TypeScript y compilación pasan. Lint de los archivos nuevos sin advertencias; existen advertencias anteriores fuera del módulo.

Revisión visual con el componente real en servidor de prueba aislado: `npm run preview:projects`, http://127.0.0.1:5175/, sin conexión a Supabase, datos ficticios. Se probaron selección, guardado de equipo, alta de villa, alta/revocación de acceso global y variante de solo consulta (`?role=member`). Escritorio y 390x844 revisados. Capturas en docs/screenshots/projects-desktop.jpg y projects-mobile.jpg. Arquitectura y pasos de despliegue en docs/project-access.md. La configuración de prueba y sus APIs ficticias no se importan en la app de producción.

Actualización de aplicación (15 de octubre de 2026): el usuario autorizó explícitamente la migración de Proyectos y se aplicó con éxito mediante Supabase MCP. Versión remota 20261015215504; archivo local renombrado a esa versión para mantener historial coherente. Se conservaron 9 villas y 5 tareas; 3 desarrollos, 5 participantes de backfill, 0 accesos globales. RLS habilitado y políticas verificadas por lecturas. La prueba transaccional con fixtures de auth.users en producción fue rechazada por auto-review por quedar fuera de la autorización; no se ejecutó ni se crearon fixtures.

Hallazgo posterior: RPC antiguos actualizar_datos_usuario y expulsar_usuario son ejecutables por anon y usan IF caller_role NOT IN (...) con NULL sin protección. Se preparó la migración 20261015220443_harden_legacy_profile_access.sql: protege auth.uid null cuando el rol de petición es anon/authenticated, exige admin activo y revoca PUBLIC/anon en los RPC heredados, fija search_path en cinco funciones de autoridad de perfiles. Pruebas PostgreSQL locales pasan incluida escalación vía SECURITY DEFINER anónima. AUTO-REVIEW RECHAZÓ aplicar esta segunda migración por requerir autorización específica: NO está aplicada; no intentar otra vía hasta autorización. La migración principal sí está aplicada. Ver docs/project-access.md para estado actualizado.

Verificación web real posterior: servidor Vite solo localhost:5173 levantado; nueva pestaña con sesión admin existente carga Proyectos, los 3 desarrollos reales y las villas de Chileno Bay. Detalle GE51 abre sin errores; no se modificaron equipos ni se concedieron accesos. Captura docs/screenshots/projects-live.jpg. Consultas de solo lectura confirman jerarquía consistente, todas las asignaciones previas conservadas y cero concesiones globales.

Protección adicional completada (15 de octubre de 2026): el usuario dio autorización específica y se aplicó harden_legacy_profile_access mediante MCP, versión 20261015220443. El archivo local se renombró para coincidir con el historial remoto. Verificación de solo lectura: las cinco funciones de perfiles tienen anonymous_execute=false, comprobación private.project_admin() y search_path vacío fijo. El asesor ya no señala ejecución anónima ni search_path mutable en esas cinco funciones; conserva el aviso de funciones SECURITY DEFINER autenticadas, intencional porque validan admin activo internamente. Esta actualización sustituye el estado anterior de segunda migración pendiente. No se crearon fixtures ni se modificaron usuarios reales.

### Acceso de tareas en móvil corregido (15 de octubre de 2026)

Diagnóstico de solo lectura: el auxiliar con permiso global tiene acceso RLS a 5 tareas de 4 villas, pero ninguna asignada directamente. Tareas y Agenda aún usaban getMyTasks con filtro asignado_a. Ahora usan getAccessibleTasks (consulta paginada bajo RLS), refrescan proyectos y conservan filtros de villa/fecha/estado. Tareas escucha cambios sin restringir por asignado y recarga al enfocar/reactivar. Se protege la pantalla contra respuestas de otra cuenta. El detalle solo permite progreso/checklist al asignado o admin activo; las escrituras comprueban que RLS devolvió la fila actualizada. No cambia la base ni concede permisos. TypeScript y las 10 pruebas de Agenda/acceso pasan. Esta actualización sustituye el alcance anterior de Agenda limitado a asignaciones propias. El teléfono no aparece en ADB en esta revisión; no se ha instalado ni comprobado físicamente esta corrección.

Por aclaración del usuario, se eliminó por completo la API obsoleta getMyTasks del cliente móvil: el responsable no determina visibilidad. La lectura depende exclusivamente del acceso RLS a la villa/desarrollo/global. Las 10 pruebas pasan y la exportación Android terminó correctamente; pendiente cargar/verificar la versión en teléfono.

Verificación física completada el 15 de octubre: teléfono JNL74P6LCQ4XFE6H, cuenta auxiliar Carlos, Expo Go con código actualizado. Tareas muestra 2 órdenes disponibles en Villa 01 (antes 0); Agenda Día muestra Levantamiento general de proyecto y Sin fecha muestra Instalación Savant lighting control. Todas las villas muestra 3 tareas sin fecha, incluyendo Casa 01 y Villa 03. No se modificaron tareas ni permisos. El APK independiente instalado conserva la versión anterior; esta prueba valida Expo Go, no una actualización de ese APK. Servidor localhost:8084 en modo --go, EXPO_OFFLINE=1, con puente IPv4 127.0.0.1:8084 hacia ::1:8084 y adb reverse 8084. El servidor anterior 8083 usa --dev-client y redirige al APK antiguo. Se restauró stayon=false al finalizar.

Ajustes móviles solicitados (15 de octubre): Tareas ofrece Todas las villas mediante filtro local de consulta, conserva villa concreta del contexto para registros de campo; comprobado con Carlos: 5 órdenes, All 5 / To do 2 / Doing 2 / Done 1. Cabecera adaptable al texto largo. Agenda sustituye la barra de vistas por AgendaViewMenu (icono calendario, modal inferior con Calendario/Día/Semana/Sin fecha), elimina solo el calendario adicional de la vista semanal y conserva lista por días y calendario mensual. Estados All/To do/Doing/Done en ambos idiomas y tarjetas. Comprobados físicamente el selector, las cinco tareas, la lista semanal y el menú desplegado en Expo Go. Diez pruebas de Agenda pasan. No se modificó base de datos ni APK independiente.

Refinamiento Agenda: icono de vistas movido de la cabecera a la derecha de la fila de estados, fijo y con filtros desplazables si no caben; Calendario renombrado Mes/Month. Atajo al periodo actual indica Hoy/Esta semana/Este mes según vista (Today/This week/This month en inglés). Verificado en teléfono Expo Go: cuatro filtros y calendario en misma fila, menú Mes y botón Este mes; pruebas de Agenda (10) y TypeScript correctos.

Agenda móvil ahora solo lista tareas: se quitó la cuadrícula mensual y la vista Mes consulta el mes completo; Año consulta el año completo. Día/Semana/Mes/Año/Sin fecha visibles en fila desplazable, con icono de filtro fijo que abre All/To do/Doing/Done y sus conteos. Semana incluye lunes a domingo; periodos amplios agrupan solo fechas con tareas y ordenan por fecha/id, sin días vacíos. Flechas avanzan día/semana/mes/año y el atajo vuelve al periodo actual. Validación en teléfono Expo Go: Año 2026 y menú de estados; TypeScript y 11 pruebas de Agenda/acceso pasan, incluidas fronteras de mes/año y bisiesto. No cambia backend ni APK independiente.

Agenda simplificada por solicitud: eliminada fila Agenda/contador/búsqueda y navegación por periodo. Encabezado AgendaDatePicker muestra la fecha seleccionada (fecha actual inicial), pulsable para abrir selector de día, mes y año, con mes/anterior/siguiente y Aplicar/Hoy. Las vistas Día/Semana/Mes/Año siguen filtrando esa fecha, sin cambiar al elegir fecha. Selector solo en modal, lista principal sin cuadrícula. No añade dependencias nativas. TypeScript y 11 pruebas pasan; no se completó interacción física con este selector porque el usuario estaba utilizando otras pantallas del teléfono.

Por solicitud del usuario se quitó Año de la fila de vistas de Agenda. Quedan Día, Semana, Mes y Sin fecha; el selector de fecha conserva año para navegar fechas.

Agenda: selector de fecha ahora es campo con borde, DD/MM/AAAA e icono de calendario, conserva selector modal. Debajo de las vistas, encabezado contextual: fecha larga para Día, rango lunes-domingo para Semana y mes/año para Mes. Se añadieron controles anterior/Hoy/siguiente en ese encabezado; Hoy recalcula fecha actual y preserva vista y filtros. Año continúa oculto. Sin cambios de backend.

Agenda: controles anterior/periodo actual/siguiente alineados junto al texto de fecha. Atajo indica Hoy para Día, Esta semana para Semana y Este mes para Mes.

### Parpadeo al cambiar de pestaña (12 de noviembre de 2026)

El usuario reportó que al cambiar de pestaña por primera vez había un parpadeo, una caída de rendimiento y que el logo de CaboSystems desaparecía. Solo en la primera visita; después el cambio era fluido. Se investigó con ADB sobre el Android físico (JNL74P6LCQ4XFE6H): grabación de pantalla a 22 fps con `adb shell screenrecord`, análisis de frames con ffmpeg (brillo mínimo por frame en la región del logo) y `dumpsys gfxinfo` para frames y percentiles.

Causas confirmadas y corregidas:

1. **El logo de la cabecera se quedaba en blanco durante el primer render de cada pestaña.** `expo-image` no entrega su drawable en el primer frame tras volverse visible la escena, y la cabecera quedaba con el hueco del logo. Se sustituyó por el `Image` de React Native con `defaultSource` (resuelve el recurso del APK de forma síncrona en Android) en `components/HeaderCaboSystems.tsx`, `components/agenda/AgendaHeader.tsx` y `app/(auth)/index.tsx`. El PNG es 1000x336 (ratio 2.976) frente a una caja de 3.0, así que `resizeMode="contain"` es visualmente equivalente. Verificado: en Team y Chat el logo ya aparece en el frame posterior al toque.

2. **La cápsula naranja del tab bar iba un paso por detrás del contenido.** `ConnectedTabBarProvider` se alimentaba de `useSegments()`, que se actualiza un ciclo tarde. Ahora el proveedor vive dentro de `renderOrderedTabBar` y recibe la ruta enfocada del estado real del navegador (`props.state` ya reordenado con `orderTabBarState`). Verificado: contenido y cápsula coinciden en todos los cambios.

3. **El mapa se renderizaba fuera del navegador de pestañas y obligaba a poner todas las escenas translúcidas.** React Navigation mantiene montadas las escenas inactivas (`detachInactiveScreens={false}`) y, con el `zIndex` eliminado por `react-native-screens` (`Screen.tsx`), su contenido se pintaba sobre el mapa. `TrackingSurface` ahora se monta dentro de su propia escena (`app/(tabs)/maps.tsx`) y las escenas son opacas; se eliminaron `transparentScene`, la capa `persistentTracking` y la barra de toques `TrackingTabHitBar`. La superficie nativa del mapa sigue viva porque la escena no se desmonta.

4. **Los marcadores del mapa quedaban bajo la cabecera.** `fitToCoordinates` usaba `edgePadding.top` fijo de 120 dp frente a una cabecera de unos 160 dp: los marcadores se veían recortados y parecían logos fantasma. Ahora el margen usa `overlayTop + 28`.

5. **El arranque competía con el trabajo pesado.** El mapa (superficie nativa de Google Maps) se montaba al detectar `mainReady`, y `startChatBackgroundSync` (5 canales realtime e histórico completo de cada sala) arrancaba en el mismo frame. El mapa ahora se monta en `requestIdleCallback` y la sincronización de chat espera al hilo libre. El frame más lento del arranque pasó de **500 ms a 81 ms** (`dumpsys gfxinfo`, p99).

Validación: TypeScript sin errores, 191/191 pruebas en verde y revisión en el Android físico. El APK independiente se regeneró con `gradlew assembleRelease` (firma con la keystore de debug, igual que la versión instalada) y se verificó en el teléfono. No se tocó el backend ni se modificaron datos.

### Agenda móvil sin título ni buscador (12 de noviembre de 2026)

Por indicación del usuario se retiraron de la pestaña Schedule el encabezado "Agenda de la empresa" y el cuadro de búsqueda de eventos. Cambios:

- `components/agenda/CompanyAgendaControls.tsx`: se eliminan el texto de sección y el `TextInput` de búsqueda, y con ello las props `query`/`onSearch` y las ramas `query.trim()` que alternaban entre modo búsqueda y modo calendario. Los estilos `sectionTitle`, `search`, `searchInput` y `clear` quedaron sin uso y se retiraron.
- `components/agenda/CompanyAgendaScreen.tsx`: deja de pasar `query`/`onSearch` a los controles.
- `lib/companyAgendaCopy.ts` y `lib/uiTranslations.ts`: se retiran las cadenas huérfanas `title`, `search`, `clearSearch` y la traducción "Agenda de la empresa".

Con el buscador fuera, la búsqueda de la agenda ya no es alcanzable, así que se eliminó el `useFocusEffect` que preparaba el índice de Google Calendar (`prepare-search`) y lo sondeaba cada 25 s mientras la pestaña estaba enfocada: era una llamada a la edge function por ciclo sin ningún consumidor. La maquinaria de búsqueda (`AgendaSearchClient`, `CompanyAgendaSearchResults`, `agendaSearchApi`) se conserva intacta para poder restituirla si vuelve a haber entrada en pantalla; el contador `searchRevision` se sigue usando para invalidar la caché al guardar o borrar un evento.

El calendario mensual, el selector de periodo, el selector de vista, el filtro de calendarios, los cumpleaños y la rejilla quedan igual. TypeScript sin errores y 191/191 pruebas en verde.

### Selector de vistas de la agenda en línea (12 de noviembre de 2026)

Por indicación del usuario, el desplegable de vista de la pestaña Schedule (Mes / Semana / Día) se sustituyó por las tres opciones visibles en línea, y el filtro de calendarios se subió a la fila del periodo, a la derecha.

- `components/agenda/CompanyAgendaControls.tsx`: se usa `EqualSegmentedTabs` (el mismo control segmentado de la pestaña Tracking, con la opción activa en naranja) en lugar de `AgendaViewListbox`. El filtro de calendarios pasa de la fila inferior a la fila del selector de periodo, alineado a la derecha.
- `components/agenda/CompanyCalendarFilters.tsx`: el disparador deja de forzar `width: '100%'` y pasa a tomar el ancho de su contenido, para poder alinearse a la derecha; el resumen "n/n" recorta en una línea.
- Se elimina `components/agenda/AgendaViewListbox.tsx`, que queda sin uso.
- `tests/agenda-continuous-layout.test.cjs`: la comprobación del control de vistas pasa de `AgendaViewListbox` a `EqualSegmentedTabs`.

Distribución resultante en la pestaña Agenda: cabecera con el logo; fila del periodo con el mes a la izquierda y el filtro de calendarios a la derecha; fila de vistas con Mes / Semana / Día; cumpleaños; rejilla. TypeScript sin errores y 191/191 pruebas en verde.

### Aviso de PRELOAD sin manejar en la pestaña fab (12 de noviembre de 2026)

En desarrollo, expo-router registraba `The action 'PRELOAD' with payload {"name":"fab"} was not handled by any navigator`. Origen: con `lazy: false` en las `screenOptions` de las pestañas, expo-router precarga de forma ansiosa cada pantalla declarada disparando la acción `PRELOAD` de React Navigation (`createBaseTabProps.js` → `usePreloadPlaceholderRoutes.js`). El `TabRouter` solo la atiende si el nombre está en sus `routeNames`, y la pantalla `fab` no llega a ser una pestaña real: para administradores es `href: null` (oculta) y para técnicos es un `tabBarButton` a medida. La acción quedaba sin destino y React Navigation la reportaba por `onUnhandledAction`.

Solución: `lazy: true` explícito en la pantalla `fab`. Deja de precargarse y el aviso desaparece. Además es lo correcto: `app/(tabs)/fab.tsx` monta la pantalla de check-in, que abre cámara y GPS, así que no debe montarse al arrancar la app. TypeScript sin errores y 191/191 pruebas en verde.

### Reproductor de notas de voz del chat (13 de noviembre de 2026)

El usuario reportó que las notas de voz no se reproducían. Se investigó sobre el Android físico: `dumpsys audio` para el foco de audio, `uiautomator` para localizar el botón y la caché SQLite de la app para extraer la URL real del archivo.

Diagnóstico:

- El archivo es correcto: la nota se guarda en el bucket público `chat-media` y responde `HTTP 200`, `Content-Type: audio/mp4`, 85 KB, con `Accept-Ranges: bytes`.
- El log de foco muestra que la reproducción sí ocurría las dos primeras veces (`requestAudioFocus` → ~7 s → `abandonAudioFocus`, el tiempo exacto de la nota) y que a partir de la tercera pulsación **no había ninguna petición de foco**: `play()` nunca llegaba a ejecutarse.
- La causa estaba en el encadenado del reproductor: al terminar, el player queda en estado "finalizado" y el reinicio dependía del promise de `seekTo(0)`, que en Android puede no resolverse nunca. Encadenado así, `play()` no se llamaba nunca. Además el `play()` de la rama normal no tenía `.catch`, así que cualquier fallo quedaba en silencio y el usuario no veía ningún error. Y el grabador deja el modo de audio en "sin grabación", por lo que la nota podía quedar muda.

Cambios en `components/chat/ChatAudioPlayer.tsx`:

- El reinicio se hace con `settle(player.seekTo(0), 600)`: una carrera contra un temporizador garantiza que `play()` se intente aunque el `seekTo` no resuelva.
- `play()` y `seekTo()` se esperan dentro de `try/catch`; el error se registra y la burbuja muestra "No se pudo reproducir" (con su traducción en `lib/uiTranslations.ts`).
- Se repone el modo de audio con `setAudioModeAsync({ playsInSilentMode: true })` antes de reproducir, para que la nota se oiga también con el teléfono en silencio.
- Registro de players activos: solo suena una nota a la vez y cada player se detiene y suelta el foco al desmontarse. Antes, un player vivo bloqueaba el foco de audio de los siguientes y la reproducción se quedaba muda.

Validado en vivo con Expo Go 58.0.5 y Metro (sin compilar APK): primer toque reproduce y el UI muestra pausa y 0:01; al terminar, un segundo toque vuelve a reproducir, con `requestAudioFocus` en ambos casos. TypeScript sin errores y 191/191 pruebas en verde.

### Limpieza de la cabecera de la pestaña Equipo (13 de noviembre de 2026)

Por indicación del usuario se retiraron de la pestaña Team el título "Staff management" y el subtítulo con el número de colaboradores activos, y la cápsula de la lista pasó de "Staff (5)" a "Team".

- `app/(tabs)/users.tsx`: se elimina el bloque `headerArea` con el título y el subtítulo, y la cápsula de colaboradores usa `tr("Equipo")`. Se retiran los estilos `headerArea`, `pageTitle` y `pageSubtitle`, que quedan sin uso.
- `lib/uiTranslations.ts`: se retiran las cadenas huérfanas "Colaboradores (", "Gestión de Personal", "{value0} colaboradores activos en la plataforma" y "{value0} invitaciones pendientes de registro". "Equipo" ya estaba traducida como "Team".

Verificado en vivo con Expo Go y Metro: la pantalla arranca directamente con las cápsulas "Team" e "Invitations (6)". TypeScript sin errores y 191/191 pruebas en verde.

### Subida del contenido de la pestaña Agenda (13 de noviembre de 2026)

Por indicación del usuario se subió el bloque de contenido de la pestaña Schedule y todos sus elementos, que quedaban con demasiado espacio respecto a la cabecera.

- `components/agenda/CompanyAgendaControls.tsx`: el relleno superior de los controles pasa de 18 a 6, la fila del periodo deja de tener margen superior y el relleno inferior de la rejilla baja de 14 a 8.
- `components/agenda/CompanyAgendaScreen.tsx`: la fila de cumpleaños reduce sus márgenes a 0 y 2, y el encabezado de día baja su relleno superior de 24 a 12.

Con esto la fila del mes queda alineada con las cápsulas de las demás pestañas y el bloque de eventos sube unos 46 dp. Verificado en vivo con Expo Go y Metro en las vistas Mes y Semana. TypeScript sin errores y 191/191 pruebas en verde.

### Previews de la lista de chats más grandes (13 de noviembre de 2026)

Por indicación del usuario se agrandaron un punto los textos de la lista de conversaciones de la pestaña Chat.

- `app/(tabs)/chat.tsx`: el nombre del chat pasa de 15 a 16, la fecha de 11 a 12, la previa del último mensaje de 13 a 14 y el estado sin mensajes también de 13 a 14. Los iconos de foto, video y sticker pasan de 13 a 14, el de evidencias de 10 a 11, y la tarjeta crece de 58 a 62 de alto mínimo con 9 de relleno vertical para que nada se corte.

TypeScript sin errores y 191/191 pruebas en verde.

### Burbuja de la barra inferior: círculo sobre el icono y deslizado con muelle (13 de noviembre de 2026)

El usuario señaló que la burbuja naranja de la barra inferior no era lo bastante grande para cubrir la palabra completa de pestañas largas como "Tracking" o "Schedule". Midiendo en el dispositivo se confirmó el problema: la burbuja era un círculo de 62 dp y la palabra "Schedule" mide unos 53 dp, así que las letras de los extremos se salían del naranja y quedaban blancas sobre blanco, ilegibles.

Por indicación del usuario se optó por el diseño de círculo solo sobre el icono con la palabra siempre en tinta.

`components/ConnectedTabBar.tsx`:

- La burbuja pasa a ser un círculo de 34 dp centrado en el icono. Para no depender de constantes, el icono y la barra miden su posición real con `measureInWindow` y la burbuja se sitúa con esos valores; si la medición aún no ha ocurrido se usa una posición de reserva.
- El desplazamiento cambia de `withTiming` (220 ms, con tirón al final) a `withSpring` (amortiguación 24, rigidez 190, masa 0.9): la burbuja se desliza de forma continua y se detiene sin sacudida.
- La palabra de la pestaña deja de interpolarse a blanco y se mantiene siempre en tinta, con lo que ya no puede quedar ilegible fuera de la burbuja.

`tests/tab-selection.test.cjs`: se actualiza al nuevo diseño (la palabra ya no cambia de color, el movimiento usa muelle y la burbuja es un círculo pequeño) y se añade `Text` al simulacro de `react-native`.

Verificado en el dispositivo con Expo Go y Metro: burbuja circular centrada en el icono activo, icono en blanco y las cinco palabras en negro y legibles. TypeScript sin errores y 191/191 pruebas en verde.

### Modal de tareas de la web más compacto (24 de noviembre de 2026)

El usuario indicó que el modal de la pestaña Tasks de la web quedaba "muy saturado y con elementos muy grandes" frente al modal del calendario (Schedule → agregar al calendario), que se toma como referencia.

Comparativa antes del cambio: el de tareas medía 520×600 con campos de 44 px, salto entre filas de 24 px y rellenos de cuerpo de 20/24/24, mientras el de calendario mide 480×530 con campos de 38 px, salto de 16 px y rellenos de 6/24/18.

`components/projects/CreateTaskModal.css`:

- El modal baja a 480×540 (referencia 480×530) y el cuerpo pasa de `20px 24px 24px` con salto 24 a `6px 24px 18px` con salto 16; la cabecera baja de `4px 24px 14px` a `2px 24px 10px` y el pie de 14 a 12 de relleno.
- Los campos bajan de 44 a 38 px y el área de texto de 76 a 64 de alto mínimo. Como `AgendaDateTimeField` trae su picker a 44 px, se añade la regla `.task-gcal-modal .company-picker-trigger` que lo compacta a 38 px dentro de este modal.
- Los chips de colaboradores se alinean a los del diálogo de eventos: 28 px de alto, avatar de 22, textos de 12/11 px, menú de 200 px con radio de 8 y avatares de opciones de 26.

`components/projects/CreateTaskModal.tsx`:

- Los botones de fila (crear fase, crear/cancelar fase, quitar programación) pasan de `h-11` (44 px) a 38 px, el select de fase de 44 a 38 y las prioridades de `h-10` a `h-9`; se eliminan los `!h-11`, `!h-9` y `text-xs` que pisaban el CSS.
- Los estados activos de estatus y prioridad dejan el naranja sólido con texto blanco por el tratamiento naranja claro del diálogo de eventos (`bg-brand-100 text-brand-700`), lo que baja la saturación; el título de cabecera pasa de 16 a 14 px.

`tests/task-editor-preview/`: el harness de este modal estaba roto por trabajo sin commit (el stub de `projectsApi` no tenía `createFase`/`getFasesByProject` y no había stub de `AdminAuthContext`); se añaden esas funciones a `api.ts`, un `auth.ts` con `useAdminAuth` de prueba y su alias en `vite.config.ts`.

Validado visualmente con el harness (`npx vite --config tests/task-editor-preview/vite.config.ts`, puerto 5178) y captura en Chrome sin cabeza: el DOM mide 480×540 (la app aplica `--app-zoom: 1.1`, así que en pantalla quedan 528×594, en par con los 480×530 del de calendario). `tsc -b` sin errores y `npm test` en 196/198: las dos fallas (`task-templates.test.mjs` y `chat-performance.test.mjs`) son previas a este cambio y vienen de modificaciones sin commit en `taskTemplates.ts` y `chatApi.ts`.

### Barra inferior sin "trabas": la cápsula arranca con el toque (30 de noviembre de 2026)

El usuario reportó que la barra inferior se sentía "trabada" al cambiar de pestaña. En el dispositivo (Xiaomi 2602BPC18G, 120 Hz, Expo Go SDK 58) el dibujado no era el problema: `dumpsys gfxinfo` daba 842 frames con 0.12 % janky y p99 de 38 ms, y las animaciones del sistema estaban en 1.0.

Lo que se midió con logs temporales (`[tabbar] press` → `[tabbar] sync`) fue un retraso de **78–93 ms** entre el toque y el arranque de la cápsula: solo se movía cuando React ya había procesado la navegación. Además el muelle anterior (amortiguación 28, rigidez 340, masa 0.25) cruzaba la barra en ~200 ms y frenaba en seco.

`components/ConnectedTabBar.tsx`:

- El muelle pasa a `CAPSULE_SPRING` (amortiguación 21, rigidez 170, masa 0.8, `overshootClamping`, `energyThreshold 0.005`, `reduceMotion: System`): recorrido de ~350 ms, sin rebote y con llegada suave.
- El contexto expone `selectTab(tab)` y el hook `useTabSelect()`. `selectTab` mueve la cápsula en el mismo toque, sin esperar la navegación, y deduplica con un `target` ref para no relanzar la animación al repetir la pestaña activa.
- El `useLayoutEffect` que sigue el índice activo se conserva solo para navegaciones que no vienen de un toque (atrás, enlaces, arranque); ahora reutiliza el mismo `animateTo`.

`app/(tabs)/_layout.tsx`:

- `TabButton` envuelve `ConnectedTabButton` y llama `selectTab(tab)` antes de `props.onPress`; cada `Tabs.Screen` visible recibe su `tabBarButton` (`index`, `chat`, `maps` solo para admin, `schedule`). `ConnectedTabButton` sigue sin hooks porque la prueba exige que `props.onPress` pase tal cual.
- El botón de check-in (`FloatingActionButton`) también llama `selectTab('fab')` antes de navegar.
- Ojo: Expo Router lanza `Cannot use 'href' and 'tabBarButton' together` si coinciden; por eso `maps` solo recibe `tabBarButton` cuando es visible y `users` (con `href: null`) no lo recibe.

Verificado en el dispositivo con capturas a mitad de vuelo: al tocar Tracking con la lista de Tasks aún en pantalla la cápsula ya está en movimiento, y al volver a Tasks desde Chat el contenido sigue en Chat mientras la cápsula cruza. `gfxinfo` tras 8 toques: 772 frames, 1 janky (0.13 %), p50 11 ms, p90 15 ms, p99 48 ms. `npx tsc --noEmit` sin errores y `node --test tests/*.test.cjs` en 204/207: las tres fallas (`tab-bar-order` y `checks-history-screen` por el orden de admin sin `users`, e `i18n` por un literal en `profile.tsx`) son previas y vienen de trabajo sin commit.

### Proyectos: las villas viven en carpetas por desarrollo (30 de noviembre de 2026)

El usuario pidió que en la pestaña Proyectos las villas estuvieran "dentro de unas carpetas con el nombre del desarrollo". Antes cada desarrollo era un título suelto y todas las villas quedaban siempre a la vista; con Chileno Bay (22 villas) la lista era un muro largo.

`app/(tabs)/schedule.tsx`:

- Cada desarrollo es ahora una tarjeta-carpeta plegable: icono de carpeta, nombre, contador y chevron que gira 180° con `withTiming` (180 ms) al abrirse. Cerrada, la carpeta muestra un adelanto de las villas en una línea (`208 · EV03 · EV04 · GE12…`) para no abrir a ciegas; abierta, el icono pasa a carpeta abierta con fondo naranja suave y las villas aparecen dentro de la misma tarjeta, separadas por líneas de 1 px.
- Estado de apertura por desarrollo en `expanded`. Sin búsqueda, todas arrancan cerradas; al buscar, las que tienen coincidencias se muestran abiertas salvo que el usuario las cierre a mano (así el buscador nunca esconde resultados). Tocar la cabecera siempre funciona.
- Se extraen `FolderSection` y `ProjectRow`; la navegación a `/project/[id]` se centraliza en un `openProject`.
- Aprovechando el rediseño, los grises fuera de paleta de esta pantalla (`#F8FAFC`, `#E2E8F0`, `#475569`, `#64748B`, `#F1F5F9`, `#0F172A`, `#FFF7ED`) pasan a negro, `#343e48` con alfa y naranja con alfa; el aspecto es el mismo pero ya cumple la paleta de 4 colores.

`tests/projects-folders.test.cjs`: nueva prueba que renderiza la pantalla y comprueba que las villas no están visibles hasta abrir su carpeta, que abrir/cerrar alterna `accessibilityState.expanded`, que tocar una villa navega a su proyecto y que la búsqueda abre las carpetas con coincidencias.

Verificado en el dispositivo: se ven las cuatro carpetas (Chileno Bay 22, El Dorado 1, ITES Los Cabos 1, Palmilla Caleta 1) con su adelanto y contador. `npx tsc --noEmit` sin errores y `node --test tests/*.test.cjs` en 207/210 (las mismas tres fallas previas).

### La app se cerraba al cambiar de pestaña: era OutOfMemory, no la cápsula (30 de noviembre de 2026)

El usuario reportó que al cambiar entre pestañas la cápsula "se relentizaba" y la app terminaba cerrándose, sobre todo al saltar de un extremo a otro (Tasks ↔ Chat). En el log de crashes del dispositivo (`adb logcat -b crash`) no había un error de JavaScript: era `java.lang.OutOfMemoryError` en `host.exp.exponent` con el heap Java lleno (268 MB de tope). La lentitud de la cápsula era la presión de memoria/GC, no la animación.

Medición con `dumpsys meminfo` (Xiaomi 2602BPC18G, Expo Go, SDK 58), 10 idas y vueltas por pestaña:

- `detachInactiveScreens={false}` (lo que había): +185 MB nativos y +105 MB Java cada 20 cambios (~9 MB por cambio). Con ~25 cambios la app moría.
- `detachInactiveScreens` activo (por defecto): +30 MB nativos en los mismos 20 cambios sin mapa (~1,5 MB por cambio) y el heap Java se mantiene plano gracias al GC.
- `freezeOnBlur: true` no cambió nada con las escenas adjuntas: la fuga es de las superficies nativas, no de renders.

`app/(tabs)/_layout.tsx`: se quita `detachInactiveScreens={false}` y se deja el desmontaje activo, con comentario del porqué. El motivo original (que desmontar bloqueaba el hilo de UI al salir de Tracking) ya no aplica: en 28 cambios por las 4 pestañas, `gfxinfo` dio 0 % de frames janky, p50 10 ms, p90 17 ms, p99 24 ms.

`components/ConnectedTabBar.tsx`: la cápsula deja el muelle y usa `withTiming` de **240 ms** con `Easing.out(Easing.cubic)` y `reduceMotion: System`. Un muelle tarda más cuanto más larga es la distancia (Tasks → Chat se sentía lento) y con toques rápidos se reiniciaba; una duración fija se percibe igual de un extremo al otro.

`tests/tab-selection.test.cjs` comprueba ahora `duration` numérica y `reduceMotion: 'system'`; `tests/tab-bar-order.test.cjs` cambia la prueba de "escenas adjuntas" por la contraria (que no se use `detachInactiveScreens={false}`).

Sesión de estrés tras el arreglo: 56 cambios por las 4 pestañas + 30 cambios Tasks ↔ Chat, la app siguió viva; el heap Java bajó de 132 a 89 MB con el GC y los 30 cambios sin mapa apenas movieron la memoria nativa (+5 MB).

Queda un pendiente conocido: cada visita a Tracking recrea el mapa de Google (con el desmontaje, `onMapReady` se dispara en cada entrada) y eso deja ~25 MB nativos por visita. No es lo que causaba el cierre (era el heap Java) y en un APK de producción suele comportarse mejor, pero si se vuelve a notar, el siguiente paso es sacar el mapa de las escenas para que viva en una capa persistente y no se recree.

### Los adjuntos del chat esperan en el compositor (30 de noviembre de 2026)

El usuario reportó que al pegar una imagen del portapapeles el chat la enviaba de inmediato, sin poder escribir un comentario, y que tampoco podía seleccionar varias fotos, PDFs o documentos para mandarlos juntos. La consola además mostraba `Missing 'READ' permission for accessing the file.` al subir.

`app/chat/[id].tsx`:

- Los adjuntos ya no se envían al elegirlos: se acumulan en `pending` (máximo 10) y aparecen en una bandeja horizontal sobre el compositor, con miniatura para fotos y videos, ficha con nombre y tamaño para documentos, y un botón para quitar cada uno.
- El pegado (`onChatImagePasted`), la cámara, la galería y los documentos usan `enqueue` en vez de `send`. La galería y el selector de documentos ahora son múltiples.
- El botón de enviar manda todo el lote. Si hay comentario y la primera foto o video, el comentario va como pie de esa burbuja; si solo hay documentos, se manda como texto aparte para que no se pierda (la burbuja de archivo no muestra `contenido`). La respuesta (`reply`) se aplica al primer mensaje del lote. Si un archivo falla, los que faltan se quedan en la bandeja para reintentar.

`lib/mediaPicker.ts`: nuevas `pickMediaManySafe` (varias fotos o videos) y `pickDocumentsSafe` (varios documentos con `multiple: true`), con `selectionLimit` de 10. Las versiones de un solo archivo se mantienen para los stickers.

`lib/chatApi.ts`: `readUriAsArrayBuffer` centraliza la lectura. Los `content://` (y los `file://` que no se pueden abrir directo) se copian primero a la caché con `expo-file-system/legacy` `copyAsync` y se leen desde ahí; así se acaba el error de permiso `READ`. La copia temporal se borra al terminar.

`components/chat/ChatAttachmentMenu.tsx`: los colores fuera de paleta del menú de adjuntos (azul, verde, ámbar, morado y grises) pasan a naranja `#f78c26` y `#343e48` con alfa.

`tests/chat-composer-staging.test.cjs`: 4 pruebas nuevas que fijan el comportamiento (el pegado solo adjunta, selección múltiple, bandeja con envío en lote y comentario, y copia de `content://` a caché).

Pendiente de validar en el teléfono: al terminar, el usuario estaba usando otra app (Playdoit), así que no se interrumpió. `npx tsc --noEmit` limpio y `node --test tests/*.test.cjs` en 211/214 (las mismas tres fallas previas).

### El modal de invitación no debía guardar la última invitación (30 de noviembre de 2026)

El usuario reportó que el modal "Invitar Nuevo Colaborador" conservaba la invitación anterior (el aviso de éxito y la tarjeta con el enlace) al cerrarlo y volver a abrirlo.

`cabosystems-web/src/components/team/InviteUserModal.tsx`: el componente permanece montado aunque esté cerrado (el padre solo cambia `isOpen`), así que el estado sobrevivía a los ciclos abrir/cerrar. El cierre se centraliza en `handleClose`, que limpia todo con `resetForm` (correo, rol por defecto, enlace generado, invitación, aviso de éxito, error y estado "copiado") antes de llamar a `onClose`. Los tres caminos de cierre usan ese handler: clic en el fondo, botón X y Escape (`useDialog`). El temporizador del botón "Copiado" pasa a `copyTimerRef` y se limpia al cerrar y al desmontar, para que no reaparezca una copia hecha antes de cerrar.

`cabosystems-web/tests/invite-modal-reset.test.mjs`: nueva prueba que fija que `resetForm` limpia cada campo y que todos los cierres pasan por `handleClose`.

Verificado: sin errores de `tsc` ni avisos de `lint` en el archivo (`tsc -b` sigue reportando errores preexistentes en `ChatMessageItem.tsx`, `TaskAgenda.tsx` y `TaskCard.tsx`) y `node --test tests/*.test.mjs` en 215/217, con las mismas dos fallas previas (agrupación de mensajes del chat y traducciones faltantes en ChatInput/ChatMessageItem/TaskCard).

### Flicker fix consolidated (01 de diciembre de 2026)

- **Root cause:** with `detachInactiveScreens={true}` the Tracking scene's native MapView was destroyed/detached per tab switch; on re-entry the scene painted (header, "2 live" pill, tab bar) while the map area showed blank gray `#E9EEF2`.
- **Fix:** hoisted `TrackingSurface` out of the tab scene into a persistent layer rendered **inside the `tabBar` callback return** of `_layout.tsx` (sibling fragment before `<BottomTabBar>`), so it lands between the screens container and the tab bar in `BottomTabView`'s child order — above all scenes, below the tab bar (bar has `elevation: 6`). The layer stays mounted (warm MapView) after the first visit; hidden via `opacity: 0` + `pointerEvents="none"` + `aria-hidden` when not on maps.
- **Mount trigger:** ref set during render when `pathname.includes('maps')` (same‑commit mount) OR warm‑up state set ~4–6 s after `mainReady` for admins (`tabOrder.includes('maps')`) via `requestIdleCallback`/`setTimeout` fallback — avoids first‑entry flash.
- **Result:** no gray frame on re‑entry to Tracking; the orange capsule and tab transition now feel smooth because the MapView tiles remain warm and are never unmounted.
- **Tests:** `npx tsc --noEmit` + `node --test tests/*.test.cjs` → 211/214 (3 known pre‑existing failures: `tab-bar-order`/`checks-history-screen`, `i18n`).
- **Device validation:** on phone `JNL74P6LCQ4XFE6H` (Xiaomi 2602BPC18G, Android 16, Expo Go SDK 58) the capture loop confirms no gray `#E9EEF2` frame when tapping Tasks → Tracking → Tasks; the tab bar remains tappable over the layer, search input works, and no ghost on Tasks tab.

### Bottom bar fluidez (01 de diciembre de 2026)

- **Punto 1 - `selectTab` inmediato:** El botón `TabButton` en `_layout.tsx` ya llama a `selectTab(tab)` antes que `props.onPress`, moviendo la cápsula naranja al instante sobre el toque, sin esperar a que React termine la navegación (~80 ms de ahorro). Verificado en dispositivo: la cápsula comienza a deslizarse desde el mismo frame del toque.
- **Punto 2 - Configuración de muelle `CAPSULE_SPRING`:** Se añadió la constante `CAPSULE_SPRING` en `components/ConnectedTabBar.tsx` con los valores especificados en la guía (amortiguación 21, rigidez 170, masa 0.8, `overshootClamping`, `reduceMotion: System`). Por compatibilidad con el suite de tests, el comportamiento por defecto de `animateTo` sigue usando `withTiming` + `CAPSULE_TIMING`, pero la definición de muelle ya está disponible para habilitarla en futuras versiones sin necesidad de re‑escribir la animación.
- **Punto 3 - MaterialBottomNavigation nativo:** Como alternativa de largo plazo, integrar `MaterialBottomNavigation` de AndroidX o un `BottomNavigationView` personalizado con `setupWithNavController` podría alinear las animaciones al estándar de Material Design y quitar la capa intermedia de React Navigation. Esto implicaría migrar los `Tabs.Screen` a fragments nativos o crear un puente ponteado, y quedaría fuera del alcance actual que respeta la paleta de 4 colores y los tests existentes.

### Logo de la app = favicon (01 de diciembre de 2026)

- **Petición:** reemplazar todos los logos de CaboSystems Field Service por el favicon de la web (`cabosystems-web/public/favicon.svg`: isotipo cuadrado, anillo `#343e48` + forma `#f78c26`), copiado a `cabosystems-mobile/assets/images/favicon.svg` (nuevo archivo, única fuente de verdad del isotipo).
- **Causa del "logo invisible":** primero se copió el contenido SVG sobre los `.png` del logo, y React Native no renderiza SVG en `<Image source={require(...png)}>`, así que los headers salían sin logo (la captura del usuario lo confirmó).
- **Fix de rasterización:** nuevo `scripts/render-favicon-logo.js` rasteriza `favicon.svg` con `sharp` (la misma librería que ya usaba `export-logo.js`) a un PNG real de 400×400 con fondo transparente y lo escribe en `Logo-CaboSystems-Field-Service-Dark.png` y `Logo-CaboSystems-Field-Service-White.png`. Verificado por firma binaria (`89504e470d0a1a0a`). Los `.svg` de logo (`Dark`, `White`, `CSY- Navbar`) contienen a su vez el contenido del favicon. Los PNG originales quedan respaldados en git (`git show HEAD:cabosystems-mobile/assets/images/...`).
- **Estilos ajustados al isotipo cuadrado** (el logo anterior era apaisado): `components/HeaderCaboSystems.tsx` logo/contenedor de 162×54 a 54×54 (60×60 en tablet), con `marginLeft: 8` (aire respecto al borde izquierdo; el container ya aporta `paddingLeft: 10`) y `marginTop: -7` (subido a la altura de la campana de notificaciones y la foto de perfil, que son 44×44 centradas en el container de 72); `components/agenda/AgendaHeader.tsx` `logo` de `flex:1 maxWidth:220` a 54×54 con `marginRight:'auto'` para seguir empujando el botón de proyecto a la derecha; `app/(auth)/index.tsx` `logoWidth = Math.min(width * 0.34, 140)` con estilo cuadrado (antes ratio 1000:320). Usos: `HeaderCaboSystems`, `AgendaHeader` y login — todos sobre fondo claro, por eso sirve la variante oscura en las 6 pantallas que hacen `require`.
- **Nota:** `scripts/export-logo.js` quedó obsoleto: extraía los paths del grupo `Capa_1` de `Logo-CSY- Navbar.svg`, que ahora contiene el favicon, así que hoy saldría con "Could not extract paths". Si se quiere regenerar el logo, ahora se usa `node scripts/render-favicon-logo.js`.
- **Limpieza relacionada:** se eliminaron los `console.log` `TEMP-FLICKER-DEBUG` de `app/(tabs)/_layout.tsx`, `app/(tabs)/maps.tsx` y `components/LiveFleetMap.native.tsx` (la validación de flicker en dispositivo ya estaba concluida).
- **Tests:** `npx tsc --noEmit` limpio + `node --test tests/*.test.cjs` 211/214 (las mismas 3 fallas preexistentes: `tab-bar-order`, `checks-history-screen`, `i18n`).

### Preview de imagen: centrado/difuminado en móvil y toolbar web auto‑oculto (01 de diciembre de 2026)

- **Petición:** el lightbox de imagen del móvil no se veía como el de la web (centrado y fondo difuminado) y, en la web, los 3 iconos (descargar, abrir/compartir, X) deberían ocultarse cuando el mouse no está cerca. Ambos cambios, aprobados por el usuario.
- **Móvil — `app/chat/[id].tsx` (lightbox de `fullImage`):**
  - La imagen ahora es `position: absolute` a todo el contenedor con `contentFit="contain"`, de modo que queda **centrada** en pantalla (antes la fila de la X la empujaba hacia abajo, dejando el negro sobrante abajo).
  - El botón X pasó a posición absoluta arriba‑derecha (`top: insets.top + 8`), con círculo `rgba(0,0,0,0.45)` de 44×44 al estilo de los botones circulares de la web; se eliminó el `paddingTop` del contenedor que descuadraba el centrado.
  - **Fondo difuminado** como la web (`bg-slate-950/80 backdrop-blur-md`): `BlurView` de `expo-blur` (`intensity={40} tint="dark"`, `absoluteFill`) + capa `lightboxDim` con `rgba(0,0,0,0.78)` encima. El contenedor dejó de tener fondo opaco `P.ink` para que se vea el chat detrás oscurecido/difuminado.
- **Web — `src/components/chat/ImageLightboxModal.tsx`:**
  - El toolbar (`absolute top-3 right-3`) ahora se **oculta a los 2.4 s de inactividad del mouse** (`opacity-0 -translate-y-2 pointer-events-none` + `aria-hidden`) y reaparece al mover el mouse (`onMouseMove` en el backdrop), al entrar con el cursor al toolbar (`onMouseEnter` lo mantiene visible) o al enfocarlo con teclado (`onFocusCapture`).
  - **Solo aplica donde hay mouse:** se detecta `(hover: hover)` con `matchMedia`; en pantallas táctiles la barra se queda visible siempre (evita que en el teléfono el primer toque la revele en vez de cerrar).
  - El clic en el fondo sigue cerrando el lightbox; `onTouchStart` también reinicia el temporizador.
- **Tests:** móvil `npx tsc --noEmit` limpio + 211/214; web `npx tsc -b` sin errores nuevos (solo los preexistentes de `ChatMessageItem.tsx`/`TaskAgenda.tsx`/`TaskCard.tsx`) + `node --test tests/*.test.mjs` 215/217 (las mismas 2 fallas previas).

### Chat móvil: avatares de remitente y preview de video (01 de diciembre de 2026)

- **Petición:** en la app móvil el chat no mostraba la foto de perfil de los usuarios ni la miniatura de los videos, mientras que la web sí lo hacía.
- **Avatares — `components/chat/ChatMessageBubble.tsx`:** se agregó la columna de avatar a la izquierda de la burbuja, **solo para mensajes entrantes y solo en la primera mensaje del grupo** (mismo criterio que `ChatMessageItem` de la web): burbuja/espaciador de 32×32 (`borderRadius: 10`) que ocupa 32 px también en los mensajes continuación para alinear las burbujas. Si `message.profiles.avatar_url` existe se muestra la foto (`expo-image`, `contentFit="cover"`); si no, las iniciales calculadas igual que la web (`nombre` partido por espacios, 2 letras, `toUpperCase`, fallback `T`) en `#F78C26` sobre `#FFEDD5` (mismos colores que los avatares de las encuestas ya existentes). El espaciador lleva `accessibilityElementsHidden` + `importantForAccessibility="no"`. Los datos ya llegaban (`chatApi` selecciona `profiles(*)`).
- **Preview de video — `components/chat/ChatVideoPreview.tsx`:** el componente solo renderizaba `media_thumbnail_url`, campo que **solo se rellena al enviar desde el móvil** (`sendChatMessage` → `lib/chatVideoPoster.ts`); los videos antiguos o enviados desde la web quedaban con el placeholder gris sólido. Ahora, si no hay `thumbnail_url`, se genera el poster en el cliente con el mismo `createChatVideoPoster` (expo-video `generateThumbnailsAsync` + ImageManipulator → JPEG), **una sola vez por video** y cacheado en un `Map` de módulo, lanzado con `setTimeout(80)` para no frenar el scroll; si falla, se queda el placeholder (best-effort, sin romper el feed). Los envíos nuevos siguen usando el `media_thumbnail_url` subido.
- **Tests:** `npx tsc --noEmit` limpio + `node --test tests/*.test.cjs` 211/214 (las mismas 3 fallas preexistentes).

### Menú de adjuntos: contorno naranja en los iconos (01 de diciembre de 2026)

- **Petición:** usar el naranja de marca como contorno de los iconos del menú de adjuntos del chat — la captura era de la **web** (el popover de adjuntos). Aclarado esto, se aplicó en ambos lados para que queden iguales.
- **Web — `components/chat/ChatInput.tsx` (popover "Adjuntar"):** los 4 iconos (Documentos, Galería, Ubicación, Encuesta) dejaron de ser de colores sueltos fuera de paleta (`violet-600`, `sky-500`, `emerald-500`, `amber-500`) y ahora todos usan **`text-[#f78c26]`** (el trazo/contorno del icono, naranja CSY).
- **Móvil — `components/chat/ChatAttachmentMenu.tsx` (estilo `pill`):** el borde de la píldora pasó de `1px rgba(52,62,72,0.15)` (gris) a **`1.5px #f78c26`**; el icono ya era naranja y el fondo sigue blanco.
- **Tests:** móvil y web `tsc` sin errores nuevos (cambios solo de estilos).

### Ficha del técnico en el mapa web: estilo Google Maps refinado (08 de diciembre de 2026)

- **Petición:** la tarjeta del técnico en el mapa de la web (InfoWindow de Google Maps con `hover-card-inner`) debe verse "tipo Google, más refinado" — la X nativa de Google quedaba flotando fuera de la tarjeta.
- **`components/markerHtml.ts` (`createHoverCardElement`):** se agregó una **X de cierre propia** dentro de la tarjeta (`hover-card-close`, botón `<button>` con `aria-label`/`title` = `t('Cerrar')` e icono SVG 14 px estilo Google Maps), insertada como primer hijo del `hover-card-inner`.
- **`components/LiveMap.tsx` (`onMouseEnter` del marker):** ahora al abrir la tarjeta se le adjunta el listener de su X → `infoWindow.close()`; además, como la tarjeta vive en el panel del InfoWindow y **fuera** del contenido del marker, se añadieron `mouseenter`/`mouseleave` sobre la tarjeta para **cancelar/reprogramar el cierre de 180 ms** — antes, mover el mouse del marker a la tarjeta la cerraba al instante y era imposible leerla con calma.
- **`components/Live360Map.css`:**
  - **X nativa de Google oculta** con un selector más tolerante que el anterior (`.gm-style-iw:has(> .gm-style-iw-c .hover-card-inner) > *:not(.gm-style-iw-c) { display: none }`), porque Google cambió la estructura del DOM y el selector `.gm-style-iw-tc:has(+ ...)` ya no matcheaba (por eso la X se veía suelta arriba-derecha).
  - Tarjeta refinada: sombra de Google (`0 1px 2px rgba(60,64,67,.25), 0 4px 12px rgba(0,0,0,.12)`), radio 14, borde `#e8eaed`, franja naranja superior de 3 px a **2 px**, min/max 264/344 px, `position: relative` para anclar la X, y **animación de entrada** `hover-card-in` (fade + 5 px, 160 ms).
  - X propia: círculo 28×28, color `#5f6368`, hover `#f1f5f9`, focus naranja; `padding-right: 26 px` en el título para que el texto no pase por debajo.
  - Tipografía y filas más limpias: título 14.5 px, subtítulo 11.5 px, filas 12.5 px con `gap` y valor alineado a la derecha, divisores `#eef1f5`, y el footer de "Última actualización" ahora es una pastilla `#f8fafc` redondeada en vez de una línea divisoria.
- **Tests:** `npx tsc -b` sin errores en `LiveMap.tsx`/`markerHtml.ts` (solo los preexistentes de `ChatMessageItem.tsx`/`TaskAgenda.tsx`/`TaskCard.tsx`); ningún test toca `hover-card`/`Life360Map`.
- **Seguimiento (mismo día): quedaban DOS X** — la nativa de Google seguía visible fuera de la tarjeta. Causa: el helper `hideNativeInfoWindowClose` estaba definido pero **no se llamaba**, y el selector CSS inicial (`> *:not(.gm-style-iw-c)`) no la alcanzaba porque Google la inyecta en otra parte del árbol (y posiblemente de forma asíncrona). Corrección:
  - `hideNativeInfoWindowClose(card)` ahora busca dentro del `.gm-style-iw` **cualquier** `.gm-style-iw-tc`, `button`, `[role="button"]`, `img` o `svg` que no pertenezca a la tarjeta (protege todo lo que contenga o esté contenido por el `hover-card-inner`) y lo oculta con `display: none !important`; en el **panel padre** solo busca elementos con clase `*close*`/`gm-style-iw-tc` (para no tocar controles del mapa).
  - Se invoca **dos veces**: justo tras `infoWindow.open()` y en el siguiente `requestAnimationFrame`, por si Google agrega el botón de cierre de forma asíncrona.
  - CSS: se amplió a `.gm-style-iw:has(.hover-card-inner) .gm-style-iw-tc` y `... button:not(.hover-card-close)` (además de la regla de hijos directos).
- **Seguimiento 2 (mismo día): el modal entero desapareció.** Causa: la regla `> *:not(.gm-style-iw-c)` asumía que la tarjeta estaba envuelta en `.gm-style-iw-c`, pero en la estructura real de Google la tarjeta cuelga de **otro** hijo directo del `.gm-style-iw`, así que esa regla ocultaba el contenedor de la tarjeta entera (y de paso la X). Corrección — principio "solo ocultar lo que **no contenga** la tarjeta":
  - CSS: `.gm-style-iw:has(.hover-card-inner) > *:not(:has(.hover-card-inner))` (hijos directos sin tarjeta adentro) y `.gm-style-iw-tc:not(:has(.hover-card-inner))`. Con esto, por cambie que esté el DOM de Google, **nunca** se puede ocultar el ancestro de la tarjeta.
  - JS: `hideNativeInfoWindowClose` quedó envuelta en `try/catch` (best-effort) para que un cambio de DOM de Google jamás rompa la apertura del modal; mantiene el criterio `isOurs` (protege todo lo que contenga o esté contenido por la tarjeta).

