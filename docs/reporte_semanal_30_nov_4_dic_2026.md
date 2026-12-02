# Reporte semanal: 30 de noviembre al 4 de diciembre de 2026

**Proyecto:** CaboSystems Field Service  
**Estado:** Cambios verificados en web (`npm run build`) y móvil (`npx tsc --noEmit`), release móvil `v1.5.2`  
**Periodo:** Del lunes 30 de noviembre al viernes 4 de diciembre de 2026

## Avances de la semana

- Se perfeccionó el **Sistema Híbrido de Trayectorias y Reproducción de Rutas** en web y móvil con ritmo real (`1 min = 1 seg` en `1x`), soporte tanto para rutas con puntos GPS densos como reconstrucción por calles vía **Google Directions** (con respaldo OSRM) en días con pocos puntos, anclaje exacto de paradas y eliminación de teletransportes.
- Se rediseñó por completo la pestaña **Historial de rutas** en web al estilo **Google Maps Timeline**: mapa de pantalla completa, panel lateral flotante con tarjetas limpias, barra segmentada por colores con puntos de interés clicables en el reproductor principal, pausa automática en cada parada y aislamiento de capas (`z-index`) para mantener el menú lateral siempre visible.
- Se mejoró el **Mapa en vivo (`LiveMap`)** en web con envío móvil cada **3 s / 10 m** al conducir, proyección pegada a curvas de la calle, botón de seguimiento continuo, tiempo real de estancia y pulso verde de frescura de señal.
- Se añadió un **buscador integrado (`searchable`)** en `AppSelect` y en el selector de villa/proyecto al crear tareas en web.
- Se fortaleció el **Modo Offline completo en móvil (`v1.5.2`)**: descarga automática y limpieza inteligente de tareas asignadas activas, descarga local de imágenes en chat con opción por grupo **"No guardar multimedia"**, cola de mensajes salientes estilo WhatsApp con **ícono de reloj** y reenvío automático al recuperar red, splash blanco limpio, inicio directo a **Tasks** y compilación Android optimizada a `arm64-v8a` con permiso de instalación in-app.

## Cambios en la aplicación web

- **Trayectorias, Reproducción y Seguimiento en Vivo (`trajectoryRouting.ts`, `locationHistoryAnalytics.ts`, `LocationHistoryMap.tsx`, `LiveMap.tsx`):**
  - Priorización de **Google `DirectionsService`** para reconstruir traslados con o sin puntos intermedios, conservando horas exactas de salida y llegada en `alignTimestampsToSnappedPath`.
  - Corrección de `isStationary` (distancia `>= 25 m` siempre manda sobre `'detenido'`) y sub-stepping por frame en `computeAdaptivePlaybackProgress` para mantener `1 minuto = 1 segundo` en `1x` y paso rápido por horas estacionado.
  - En `LiveMap.tsx`: proyección sobre polilínea (`advanceAlongPolyline`), modo **Seguir en vivo** (`LocateFixed`), cálculo real de estancia y badge pulsante de frescura (`En vivo · XXs`).
- **Rediseño Google Maps Timeline (`LocationHistory.css`, `LocationTimeline.tsx`, `LocationHistoryMap.tsx`, `AppHeader.tsx`):**
  - Mapa a pantalla completa con tarjeta flotante **Recorrido del día**, encuadre con margen izquierdo (`historyFitPadding`) y `isolation: isolate` para no cubrir el menú lateral.
  - Barra principal de reproducción con segmentos de color (traslado naranja, parada gris, parada prolongada ámbar), puntos de interés clicables, badge en vivo (`Conduciendo · XX km/h` / `Caminando` / `Detenido`) y pausa automática al llegar a cada parada.
  - Corrección de salto de línea en el selector de fecha de la cabecera (`AppHeader.tsx`).
- **Buscador en Selectores (`AppSelect.tsx`, `AppSelect.css`, `CreateTaskModal.tsx`):**
  - Soporte `searchable` con filtro instantáneo, limpieza rápida y selección con `Enter` aplicado al selector de villa `#task-daily-villa`.

## Cambios en la aplicación móvil (`v1.5.2`)

- **Rastreo GPS y Reproducción (`liveTrackingService.ts`, `locationHistorySampling.ts`, `trajectoryRouting.ts`, `MobileRouteHistory.tsx`):**
  - Envío en vivo cada **3 s / 10 m** al conducir y guardado en historial cada **15 s / 70 m** (y giros `>= 25°` cada **30 m**).
  - Cola offline en `SecureStore` para puntos de `historial_ubicaciones` sin señal con subida en lote al reconectar.
  - Paridad en `MobileRouteHistory.tsx` con ajuste por tramos (`snapTimelineBySegments`), barra segmentada, puntos de parada clicables, pausa automática en paradas y badge de velocidad/estado.
- **Tareas Asignadas 100% Offline (`assignedTaskOfflineStore.ts`, `app/(tabs)/index.tsx`, `app/task/[id].tsx`, `TaskProgressHistory.tsx`):**
  - Descarga automática de detalle, subtareas, historial y fotos de evidencia para tareas asignadas activas (`asignado_a === userId` y `estatus !== 'completada'`).
  - Eliminación automática del almacenamiento local cuando la tarea se completa o se reasigna a otro usuario.
- **Chat Offline y Multimedia (`chatOfflineQueue.ts`, `app/chat/[id].tsx`, `app/chat/group-info/[id].tsx`, `ChatMessageBubble.tsx`, `app/(tabs)/chat.tsx`):**
  - Descarga local de imágenes del chat (`chat-media/`) para visualización sin internet, más interruptor por grupo **"No guardar multimedia"** que limpia caché y exige red cuando se activa.
  - Cola local de mensajes salientes sin conexión (`chat-offline-outbox.json`) mostrándolos en el chat con **ícono de reloj** (`Clock`) y envío automático en orden al recuperar red (`NetInfo`).
  - Canal único por montaje en `chat.tsx` y `[id].tsx` para evitar el error de Realtime al re-suscribir.
- **Arranque, Splash y Compilación (`app.json`, `app/_layout.tsx`, `AppUpdateModal.tsx`, `build-android-apk.yml`):**
  - Splash en **solo fondo blanco** (`splash-blank.png` + `expo-splash-screen`) e inicio directo a **Tasks** con sesión activa.
  - Permiso `REQUEST_INSTALL_PACKAGES` en `app.json` y flags/fallback en `AppUpdateModal.tsx` para habilitar **Install update** en Android.
  - Compilación Android en GitHub Actions limitada a `arm64-v8a` (`-PreactNativeArchitectures=arm64-v8a`) y publicación del tag **`v1.5.2`** (`versionCode: 16`).
