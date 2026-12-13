# SIGA Campo — app móvil

App móvil del **Sistema Integral de Gestión Agrícola (SIGA)** para operarios, ingenieros agrónomos,
administradores y contratistas. Registra en el campo, **con o sin señal**, eventos biológicos y
climáticos, tareas y su ejecución, con evidencia fotográfica georreferenciada. Todo se sincroniza con la
API SIGA (ASP.NET Core).

Stack: Expo SDK 58 · React Native 0.88 · Expo Router · NativeWind · TanStack Query · Zustand ·
React Hook Form + Zod · expo-sqlite (SQLCipher) · expo-maps · expo-camera · expo-notifications · Claude (IA).

---

## Funcionalidad por rol

| Rol | Puede |
|---|---|
| **Operario** | Registrar eventos con foto y GPS, ejecutar tareas asignadas, registrar labores espontáneas, usar el asistente de IA, escanear QR de potreros |
| **Contratista** | Ver y completar solo sus tareas (insumos, maquinaria, tarifa del servicio) |
| **Ingeniero** | Todo lo anterior, más crear/asignar tareas vinculadas a eventos, evaluar la eficacia de los tratamientos, informes y costos, y resúmenes de campaña con IA |
| **Admin. de empresa** | Gestión, asignación, evaluación, informes y costos (no ejecuta) |
| **SuperAdmin** | Consulta de estructura, informes y costos |

La interfaz oculta lo que el rol no puede hacer (`src/lib/auth/permisos.ts`), pero **la autorización
real la hace siempre la API**.

## Pantallas

- **Inicio**: tareas de hoy, eventos de la semana, estado de la cola y accesos rápidos por rol.
- **Mapa**: potreros georreferenciados (satelital), eventos coloreados por severidad, detección del potrero en el que estás.
- **Eventos / Tareas**: listas con filtros e insignia de sincronización (pendiente / sincronizado / error).
- **Nuevo evento**: GPS automático, potrero detectado por GPS o por QR, fotos, diagnóstico con IA, sugerencias sin conexión.
- **Tarea**: detalle, asignación, **registrar ejecución** (insumos con dosis/ha, maquinaria, costos estimados), **evaluar resultado**.
- **Labor espontánea**: el operario registra un trabajo no planificado (tarea + ejecución en un paso).
- **Potrero / Campaña**: historial de campañas, línea de tiempo, costos y resumen con IA.
- **Informes**: frecuencia de eventos, eficacia de tratamientos, zonas críticas (mapa de calor) y costos, exportables a **CSV**.
- **Asistente IA**: "¿qué es esto?": foto, diagnóstico y paso a evento prellenado.
- **Escáner**: QR y códigos de barras de carteles de potreros y envases de insumos.
- **Sincronización**: cola local, errores con su motivo, reintento manual.

## Arquitectura

```
src/
├─ app/                     Rutas (Expo Router). Cada archivo es una pantalla.
│  ├─ _layout.tsx           Providers, guardas Stack.Protected (login / desbloqueo / app)
│  ├─ (app)/(tabs)/         Inicio, Mapa, Eventos, Tareas, Más
│  ├─ (app)/…               Formularios y detalles
│  └─ api/ia/*+api.ts       Rutas de SERVIDOR (proxy a Claude): la clave de IA nunca llega al teléfono
├─ components/ui            Sistema de componentes de campo (alto contraste, botones ≥56 px)
├─ components/dominio       Cámara de evidencia, fotos, mapa, tarjetas, sección de ejecución
├─ hooks/                   datos.ts (React Query: lectura local-first + mutaciones a la outbox), plataforma.ts
├─ stores/                  Zustand: auth, sync, preferencias (persistidas), puente entre pantallas
├─ lib/
│  ├─ api/                  Cliente HTTP (timeout, refresh token single-flight, ProblemDetails), DTOs, endpoints
│  ├─ auth/                 Sesión en SecureStore, permisos por rol
│  ├─ db/                   SQLite cifrada (SQLCipher), migraciones, repositorio (caché + outbox + fotos)
│  ├─ sync/                 Motor de sincronización (puro y testeado), servicio, tarea en segundo plano
│  ├─ geo/                  Ubicación, anti-GPS-simulado, control de reloj, geometría de polígonos
│  ├─ media/                Procesamiento y hash SHA-256 de evidencia, política EXIF de galería
│  ├─ ia/                   Cliente del asistente + clasificador local sin conexión
│  ├─ notificaciones/       Push (Expo), canales Android, recordatorios locales
│  └─ dominio/              Registros offline, costos, formularios
└─ servidor/ia.ts           Lógica de IA del lado servidor (Claude, salidas estructuradas con Zod)
```

### Estrategia offline (SRS §10.2)

1. Al iniciar sesión y en cada sincronización se descarga el **paquete offline**
   (`GET /api/sync/paquete-offline`): catálogos, potreros, campañas abiertas, tareas pendientes y eventos recientes.
2. Todo registro nuevo recibe un **UUID v7 generado en el teléfono** y se guarda en una transacción
   local: **outbox** + caché + fotos. La UI lo muestra al instante como "pendiente".
3. La sincronización corre al abrir la app, al recuperar señal, cada 5 minutos en primer plano y
   periódicamente en segundo plano (`expo-background-task`):
   - **Fase A**: sube cada foto (`PUT /api/sync/fotografias/{id}/archivo`, cabecera `X-Hash-Sha256`).
   - **Fase B**: envía lotes de hasta 100 registros (`POST /api/sync/lote`) en orden
     eventos → tareas → ejecuciones → fotografías.
   - Reintentar es seguro (idempotencia por UUID: el servidor responde "Duplicado").
   - Un lote rechazado (4xx) se **divide en mitades** hasta aislar el registro inválido, que queda en
     ERROR con su motivo sin bloquear al resto. Cortes de red, 401 o 5xx pausan sin marcar nada.
4. La preferencia "Sincronizar con datos móviles" permite limitar el envío a Wi-Fi.

### Seguridad

- **Tokens** (JWT + refresh rotativo) en Keychain/Keystore (`expo-secure-store`, solo este dispositivo).
- **Base local cifrada** con SQLCipher. La clave es aleatoria y se guarda en SecureStore. En producción
  la app se niega a abrir una base sin cifrar.
- **Bloqueo biométrico** opcional al volver a la app.
- **Evidencia confiable** (RNF-06):
  - La cámara de SIGA solo dispara con un fix GPS real: rechaza ubicaciones simuladas (`mocked`).
  - Detecta un reloj manipulado (fix GPS + desfase contra la cabecera `Date` del servidor).
  - Las fotos de galería solo se aceptan con fecha EXIF de menos de 24 h.
  - Cada foto lleva un hash SHA-256 que el servidor verifica.
- **Aislamiento por usuario**: la caché se borra si inicia sesión otra persona en el mismo teléfono; la
  outbox se filtra por usuario. Al cerrar sesión se avisa si quedan registros sin enviar.
- **Sin secretos en el bundle**: solo las variables `EXPO_PUBLIC_*` llegan a la app. `ANTHROPIC_API_KEY`
  vive únicamente en el servidor de rutas de API.
- Exportación CSV protegida contra inyección de fórmulas.

> **Nota:** los binarios de las fotos se guardan en el directorio privado de la app (sandbox del SO),
> no dentro de la base cifrada. Sus metadatos y hash sí están en la base cifrada. Si se requiere cifrado
> a nivel de archivo, puede agregarse cifrando los JPEG con una clave de SecureStore.

### Inteligencia artificial

- **Diagnóstico por foto** (`/api/ia/diagnostico`): Claude (`claude-opus-5-5`) analiza la imagen y
  devuelve una salida estructurada y validada con Zod:
  - tipo de evento del catálogo de la empresa, agente, severidad y confianza;
  - una descripción sugerida y recomendaciones orientativas.

  Se aplica al formulario con un toque.
- **Resumen de campaña** (`/api/ia/resumen`): síntesis para ingenieros con problemas principales,
  intervenciones eficaces, alertas y próximos pasos.
- **Sin conexión**: un clasificador local por palabras clave sugiere el tipo de evento y la severidad a
  partir de la descripción.
- El servidor reenvía el token del usuario a `GET /api/auth/yo` para validar la sesión y el rol, y aplica
  un límite de solicitudes por usuario.
- Las llamadas usan el *fallback* del servidor de Anthropic (`fallbacks: 'default'`): si el modelo
  principal no está disponible, la API responde con un modelo alternativo en lugar de fallar.

---

## Puesta en marcha

Requisitos: Node 20+, cuenta de Expo (EAS) y la API SIGA en ejecución.

```bash
npm install
cp .env.example .env          # completar EXPO_PUBLIC_API_URL
```

Credenciales de IA para el servidor de rutas: en tu máquina, `ant auth login` (inicio de sesión en la
consola de Claude, sin crear claves), o bien `ANTHROPIC_API_KEY` en `.env` (nunca con prefijo `EXPO_PUBLIC_`).

La app usa módulos nativos que **no están en Expo Go** (SQLCipher, expo-maps, tarea en segundo plano), así
que se necesita un *development build*:

```bash
npx expo run:android            # o: npx expo run:ios (requiere macOS)
# o en la nube:
npx eas-cli@latest build --profile development --platform android
npx expo start                  # servidor de desarrollo (también sirve /api/ia/*)
```

En desarrollo, el teléfono llega a la API por la IP de la PC en la red local (ver `eas.json`, perfil
`development`), no por `localhost`.

### Variables de entorno

| Variable | Dónde | Uso |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | App | URL de la API SIGA (HTTPS en producción) |
| `EXPO_PUBLIC_IA_URL` | App | URL donde se publican las rutas `/api/ia/*` (en desarrollo se usa el servidor de Metro) |
| `ANTHROPIC_API_KEY` | **Solo servidor** | Clave de Claude para las rutas de IA |
| `SIGA_API_URL` | Servidor (opcional) | URL de la API para validar tokens desde las rutas de IA |

Para builds de EAS, definirlas con `eas env:create` en cada entorno (development / preview / production).

## Calidad

```bash
npm run typecheck     # TypeScript estricto
npm run lint          # ESLint (expo lint)
npm test              # Jest (motor de sync, geometría, costos, permisos, evidencia, CSV, QR…)
npm run verificar     # las tres cosas
```

## Despliegue y publicación

1. **Vincular el proyecto**: `npx eas-cli@latest init` (agrega `extra.eas.projectId` en `app.json`; lo
   necesitan también las notificaciones push).
2. **Rutas de IA** (EAS Hosting): `npm run deploy:ia`, que equivale a `expo export --platform web --no-ssg` y
   `eas deploy --environment production --prod`. `--no-ssg` exporta solo las rutas de API: la versión web
   completa no compila, porque `expo-sqlite` en web necesita un `.wasm` que Metro no resuelve. Si el export
   falla, `dist/` queda vacía y se publica un sitio sin rutas (todo responde 404).
   `ANTHROPIC_API_KEY` va en el entorno `production` de EAS con visibilidad **sensitive** (EAS Hosting no admite
   `secret`), y `EXPO_PUBLIC_IA_URL` apunta a la URL publicada en los entornos `preview` y `production`.
3. **Builds**:
   - `npm run build:preview` genera un APK interno para pruebas de campo.
   - `npm run build:produccion` genera el AAB/IPA firmado por EAS.
4. **Tiendas**: `npm run publicar` (`eas submit`; Android al track *internal* según `eas.json`).
5. **Actualizaciones OTA** de JS/estilos sin pasar por la tienda: `npm run actualizar -- --channel production`.

### Notificaciones push

- La app registra el token de Expo en `POST /api/dispositivos`. **Ese endpoint todavía no existe en la
  API**: mientras tanto, la app ignora el 404.
- Las tareas nuevas asignadas se avisan igual con **notificaciones locales**, detectadas al sincronizar.
  También hay un recordatorio diario de tareas pendientes y un aviso cuando hay registros con error.
- Para push reales: agregar el endpoint en la API y enviar con el servicio de push de Expo, con
  `data.url` para abrir la pantalla correspondiente (p. ej. `/tarea/<id>`).
- Android requiere credenciales FCM en EAS: `eas credentials`.
