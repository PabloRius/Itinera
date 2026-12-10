# Itinera: plan técnico

## Qué resuelve

Cientos de miles de fotos de décadas de viajes, sin orden. La app:

1. Crea un **viaje con un par de fotos** (lo habitual) o **agrupa en viajes** miles de fotos
   importadas, a partir de fecha + GPS.
2. Dibuja un **mapa de calor** de dónde se han hecho las fotos, con detalle de calle al acercarse,
   y cada foto como un **punto** que se toca para verla. Al alejar, los puntos cercanos se
   **agrupan** (círculo con el número); al tocar un grupo salen las fotos de ese sitio. Así se ve
   a simple vista qué zonas de un sitio conocido («el Delta del Ebro») quedan sin fotos.
3. Muestra los **países visitados** y los vecinos aún sin pisar.

Fechas y lugares salen de los metadatos de cada foto, pero **todo se puede poner a mano**: las
fechas del viaje, la fecha de una foto y su lugar (tocando el mapa o buscando el sitio).

Usuaria principal: una persona no técnica. Prioridades: letra grande, pocas pantallas,
cero configuración por su parte, nada de jerga.

## Decisión clave: qué se guarda de las fotos

Hay dos formas de meter fotos, con reglas distintas:

| | Importación masiva (carpeta / fototeca) | **Viaje a mano (lo habitual)** |
| --- | --- | --- |
| Cuántas | Miles o cientos de miles | Un par por viaje |
| Qué se guarda | Solo fecha, coordenadas y país (~100 bytes/foto) | Lo mismo + una **copia reducida** (lado 1600 px, ~150 KB) |
| Dónde | Tabla `photos` | Tabla `photos` + bucket **privado** `photos` de Supabase Storage |
| Sin GPS | Se asigna al viaje por fecha | Se ubica **tocando el mapa** o **buscando el sitio**; o se deja sin lugar |

La copia reducida se hace en el dispositivo antes de subirla (canvas en web,
`expo-image-manipulator` en iOS). Con el 1 GB gratuito de Storage caben ~6.000 fotos, de sobra
para «un par por viaje». Las imágenes se sirven con **URL firmadas de 1 hora**; las políticas
de Storage solo dejan leer y escribir dentro de la carpeta `<user_id>/` propia, y la tabla
tiene un `CHECK` que impide apuntar a la carpeta de otro.

La lectura de metadatos se hace en el navegador (`exifr`) o en el teléfono
(`expo-media-library` / `expo-image-picker`). También se leen los `.json` de **Google Takeout**.

## Arquitectura

```
┌────────────── Expo Router (una sola base de código) ──────────────┐
│ Web (Vercel)                         iPhone (Expo Go → App Store) │
│  carpeta del ordenador ─┐       ┌── fototeca del teléfono         │
│                         ▼       ▼                                 │
│        lectura EXIF local → país (Natural Earth, sin red)         │
│                         │                                         │
│                         ▼ metadatos (+ foto reducida en viajes a mano)
└─────────────────────────┼─────────────────────────────────────────┘
                          ▼
              Supabase (Postgres + Auth + Storage), RLS por usuario
              funciones: heat_points, heat_in_box, photo_points, visited_countries

  Mapa base: teselas vectoriales OpenFreeMap (OpenStreetMap) + Natural Earth incluido
  Buscar sitios / nombre del viaje / nombre de un grupo de fotos: Nominatim
```

- **Mapa**: MapLibre GL como *componente DOM* de Expo (`'use dom'`): el mismo código pinta
  en web y dentro del WebView de iOS. A escala mundial usa **Natural Earth** incluido en la
  app; al acercarse, teselas vectoriales de **OpenFreeMap** (datos de OpenStreetMap, sin clave
  ni rastreo) con caminos, playas, parques y pueblos. Estilo propio (papel, arena, terracota).
  Al acercarse, el calor se pinta con cada foto en su sitio (`heat_in_box`).
- **Viajes**: se calculan en el cliente (`src/lib/trips/cluster.ts`):
  1. *Casa* = la celda de ~25 km con fotos en más días distintos.
  2. Una foto a más de 60 km de casa abre o alarga un viaje.
  3. Lo cierra volver a casa (más de 12 h de fotos allí) o 3 días sin fotos fuera.
  4. Las fotos sin GPS dentro del intervalo se asignan al viaje (cámaras antiguas).
  Se recalculan tras cada importación; los viajes que la usuaria edite (`edited = true`)
  no se pisan.
  Los viajes creados a mano (`manual = true`) mandan: un viaje automático que se solape con
  uno manual se descarta.
- **Sugerencias por país**: países no visitados que comparten frontera con visitados,
  ordenados por cuántos vecinos conocidos tienen.
- **Puntos de fotos**: las fotos guardadas con lugar son una fuente GeoJSON con `cluster` de
  MapLibre (radio 46 px, se separan del todo a zoom 16). Tocar un punto abre la foto; tocar un
  grupo pide sus fotos (`photosByIds`, hasta 300) y las enseña en un panel con el nombre del
  sitio (Nominatim, una petición por toque) y un botón para acercar el mapa hasta separarlas.
  El calor se aclara al acercarse para que manden los puntos.
- **Fechas a mano** (`src/lib/trips/dates.ts`): un viaje con `manual_dates = true` conserva sus
  fechas aunque se añadan o cambien fotos; «Usar las fechas de las fotos» lo deshace. Cambiar
  el día de una foto conserva su hora. Las fotos sin fecha toman la del viaje.

## Seguridad

| Capa | Medida |
| --- | --- |
| Acceso | **Solo por invitación**: registro público desactivado y `shouldCreateUser: false`. |
| Autenticación | **Sin contraseñas**: código de 6 dígitos por correo (OTP). Nada que olvidar ni filtrar. |
| Sesión en iPhone | Token en el **Keychain** (`expo-secure-store`), troceado; refresco solo en primer plano. |
| Sesión en web | `localStorage` de supabase-js, protegido por una **CSP estricta** (`script-src 'self'`, sin scripts en línea). |
| Datos | **RLS** en todas las tablas: `user_id = auth.uid()`. El rol anónimo no tiene permisos ni sobre tablas ni sobre funciones. Las funciones son `security invoker` y con `search_path` vacío. |
| Verificado | `supabase/tests/run.sh`: otro usuario ve 0 filas, no puede modificar ni insertar a nombre ajeno; el anónimo recibe *permission denied*. |
| Claves | En la app solo la clave **publishable**. La secreta (service role) no se usa en el cliente. |
| Cabeceras web | CSP, HSTS, `frame-ancestors 'none'`, `nosniff`, `Permissions-Policy` (en `vercel.json`). |
| Fotos | Bucket **privado**; políticas de Storage por carpeta `<user_id>/`; `CHECK` en la tabla; URL firmadas de 1 h; 3 MB máx., solo WebP/JPEG. Probado en `supabase/tests/20_trip_photos.sql`. |
| Privacidad | Importación masiva: solo metadatos. El nombre de archivo no se guarda (solo un hash para deduplicar). Nominatim recibe solo el texto buscado o unas coordenadas, nunca datos de la cuenta. |

### Pendiente antes de abrirlo a más gente

- **Borrar cuenta** desde la app (función Edge con la clave secreta, o RPC `security definer` acotada).
- **Exportar** los propios datos (JSON).
- Activar **CAPTCHA** (Turnstile, gratis) en Auth si alguna vez se abre el registro.
- Revisar límites de tasa de Auth en el panel de Supabase.
- Inicio con **Google** como alternativa al correo (gratis en Supabase).
- Texto corto de privacidad.

## Proveedores (todos con plan gratuito)

| Necesidad | Elegido | Por qué / límites del plan gratuito* |
| --- | --- | --- |
| Base de datos + Auth | **Supabase** | Postgres de verdad (RLS, SQL), 500 MB, 50.000 usuarios activos/mes. **Ojo**: los proyectos gratuitos se pausan tras ~1 semana sin actividad; se reactivan desde el panel. |
| Hosting web | **Vercel** (Hobby) | Gratis para uso **no comercial**; despliega desde GitHub en cada push. Alternativa si un día es comercial: Cloudflare Pages. |
| Correo de acceso | **Resend** o **Brevo** | Ver abajo. |
| Mapa | Natural Earth (incluido) + **OpenFreeMap** | Dominio público / gratis sin clave ni límite publicado. Atribución a OpenStreetMap obligatoria (se muestra). |
| Buscar sitios | **Nominatim** (OSM) | Gratis; máx. 1 petición/s y sin autocompletar (la app solo busca al pulsar). |
| Fotos reducidas | Supabase Storage | 1 GB gratis (~6.000 fotos a 150 KB). |
| Móvil | Expo Go → EAS | Gratis mientras se prueba; para la App Store, cuenta de Apple Developer (99 $/año). |

\*Límites a fecha de escribir esto; conviene confirmarlos en cada web.

### Correo de acceso

El SMTP de serie de Supabase **solo envía a miembros del equipo del proyecto** y tiene un
límite muy bajo por hora, así que para que el código le llegue a tu madre hace falta un
SMTP propio:

- **Resend** (3.000 correos/mes gratis): requiere verificar un **dominio propio**. Es lo
  más fiable para que no acabe en spam. Coste: el dominio (~1–12 €/año).
- **Brevo** (300 correos/día gratis): permite verificar una dirección suelta sin dominio,
  pero desde un Gmail es más probable que acabe en spam.

Alternativa sin correo: **Iniciar sesión con Google**. Es gratis y cómodo si tu madre usa
Gmail; en web es directo, en Expo Go requiere algo más de configuración de redirecciones.

## Hoja de ruta

**MVP**
- [x] Importar carpeta (web) y fototeca (iOS) leyendo solo metadatos, con deduplicación
- [x] Detección de casa y agrupación en viajes, con tests
- [x] Mapa de calor y mapa de países; ficha de cada viaje
- [x] Sugerencias «a un paso»
- [x] Auth por invitación con código, RLS probado, modo ejemplo sin cuenta

**Segunda iteración (tras el primer feedback)**
- [x] Crear un viaje con un par de fotos; ubicar las que no tienen GPS (mapa o buscador)
- [x] Fotos reducidas en almacenamiento privado; portada y fotos en la ficha del viaje
- [x] Mapa detallado (OpenFreeMap) con el calor foto a foto al acercarse
- ~~«¿Qué nos falta aquí?» con sugerencias de OpenStreetMap (Overpass)~~: retirado tras el
  feedback; de momento basta con ver el mapa de calor y los puntos.

**Tercera iteración**
- [x] Puntos de fotos que se agrupan al alejar; tocar un punto o un grupo enseña sus fotos
- [x] Visor de fotos con flechas, compartido entre el mapa y la ficha del viaje
- [x] Fechas a mano para viajes y fotos (por defecto, las de los metadatos)

**Cuarta iteración**
- [x] Sitios pendientes: chinchetas de «queremos ir» con nota, sobre el mapa de calor
- [x] Filtro por años / décadas en el mapa
- [x] Viajes sin fotos digitales: sitios marcados a mano y fotos de fotos en papel
- [x] Miniaturas ligeras para que listas y paneles carguen rápido

**Próximos pasos (después de la cuarta iteración)**
- [x] Recorrido del viaje: línea que une las fotos por orden de fecha en la ficha
- [x] Colores por viaje: resaltar en el mapa los puntos del viaje elegido
- [x] Vista «Lugares»: zonas con cuántas veces habéis ido y todas sus fotos
- [x] Ubicar más rápido: «mismo sitio que la anterior» y arrastrar un punto para corregirlo
- [x] Viajes compartidos: cada uno tiene los suyos y puede compartir un viaje para editarlo entre varios
- [x] Fotos HEIC del iPhone en la web (convertirlas en el navegador antes de subirlas)
- [x] Web instalable como app (PWA), **como solución temporal** hasta publicar en la App Store
- [x] Evitar la pausa de Supabase por inactividad (una visita automática gratuita al día)

**Ideas sin fecha**
- Editar viajes: renombrar, unir dos, partir uno, descartar (escapadas de un día, etc.)
- Fijar la casa a mano y soportar varias casas a lo largo de los años
- Vídeos (su GPS va en metadatos QuickTime, no en EXIF)
- Importación en segundo plano en iOS (fototecas de 100.000+ fotos)

**Más adelante**
- Compartir un viaje o el mapa con la familia (solo lectura)
- Sugerencias más ricas: por clima/época, por parecido con viajes favoritos
- Publicación en App Store (EAS Build + cuenta de Apple)
