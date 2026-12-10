# Itinera: plan técnico

## Qué resuelve

Cientos de miles de fotos de décadas de viajes, sin orden. La app:

1. **Agrupa en viajes** automáticamente a partir de fecha + GPS.
2. Dibuja un **mapa de calor** de dónde se han hecho las fotos.
3. Muestra **países visitados** y propone **destinos sin explorar** que lindan con ellos.

Usuaria principal: una persona no técnica. Prioridades: letra grande, pocas pantallas,
cero configuración por su parte, nada de jerga.

## Decisión clave: las fotos no salen del dispositivo

| | Subir fotos | **Solo metadatos (elegido)** |
| --- | --- | --- |
| Almacenamiento | 300.000 fotos ≈ 1–2 TB: nada gratis lo cubre | ≈ 100 bytes/foto → ~30 MB |
| Privacidad | Fotos familiares en un servidor | Solo fecha, coordenadas y país |
| Velocidad | Horas de subida | Minutos de lectura local |

La lectura se hace en el navegador (`exifr`, lee solo la cabecera EXIF) o en el teléfono
(`expo-media-library`). También se leen los `.json` de **Google Takeout**, que a menudo
guardan la ubicación que el EXIF no tiene.

Consecuencia: para *ver* las fotos de un viaje hay que tenerlas en el dispositivo. En una
fase posterior se puede guardar una miniatura pequeña de portada por viaje (cientos, no miles).

## Arquitectura

```
┌────────────── Expo Router (una sola base de código) ──────────────┐
│ Web (Vercel)                         iPhone (Expo Go → App Store) │
│  carpeta del ordenador ─┐       ┌── fototeca del teléfono         │
│                         ▼       ▼                                 │
│        lectura EXIF local → país (Natural Earth, sin red)         │
│                         │                                         │
│                         ▼ solo metadatos, por lotes de 1.000      │
└─────────────────────────┼─────────────────────────────────────────┘
                          ▼
              Supabase (Postgres + Auth), RLS por usuario
              funciones: heat_points, photo_points, visited_countries
```

- **Mapa**: MapLibre GL como *componente DOM* de Expo (`'use dom'`): el mismo código pinta
  en web y dentro del WebView de iOS. El mapa base se dibuja con los datos de
  **Natural Earth** incluidos en la app: no hay proveedor de teselas, ni claves, ni rastreo,
  y funciona sin conexión. Estilo propio (papel, arena, terracota).
- **Viajes**: se calculan en el cliente (`src/lib/trips/cluster.ts`):
  1. *Casa* = la celda de ~25 km con fotos en más días distintos.
  2. Una foto a más de 60 km de casa abre o alarga un viaje.
  3. Lo cierra volver a casa (más de 12 h de fotos allí) o 3 días sin fotos fuera.
  4. Las fotos sin GPS dentro del intervalo se asignan al viaje (cámaras antiguas).
  Se recalculan tras cada importación; los viajes que la usuaria edite (`edited = true`)
  no se pisan.
- **Sugerencias**: países no visitados que comparten frontera con visitados, ordenados por
  cuántos vecinos conocidos tienen.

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
| Privacidad | Las fotos no se suben. El nombre de archivo no se guarda (solo un hash para deduplicar). |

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
| Mapa | Natural Earth (incluido) | Dominio público. Sin cuotas. |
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

**MVP (este commit)**
- [x] Importar carpeta (web) y fototeca (iOS) leyendo solo metadatos, con deduplicación
- [x] Detección de casa y agrupación en viajes, con tests
- [x] Mapa de calor y mapa de países; ficha de cada viaje
- [x] Sugerencias «a un paso»
- [x] Auth por invitación con código, RLS probado, modo ejemplo sin cuenta

**Siguiente, tras el primer feedback**
- Editar viajes: renombrar, unir dos, partir uno, descartar (escapadas de un día, etc.)
- Fijar la casa a mano y soportar varias casas a lo largo de los años
- Nombres de ciudades (geocodificación inversa sin conexión con GeoNames)
- Filtro por años / década en el mapa
- Vídeos (su GPS va en metadatos QuickTime, no en EXIF)
- Importación en segundo plano en iOS (fototecas de 100.000+ fotos)

**Más adelante**
- Miniatura de portada por viaje (Supabase Storage, 1 GB gratis)
- Compartir un viaje o el mapa con la familia (solo lectura)
- Sugerencias más ricas: por clima/época, por parecido con viajes favoritos
- Publicación en App Store (EAS Build + cuenta de Apple)
