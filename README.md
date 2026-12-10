# Itinera

Crea **viajes** con un par de fotos (o importa miles) y dibuja un **mapa de calor** de los
sitios donde habéis estado, con cada foto como un punto que se toca para verla. Al alejar el
mapa, las fotos cercanas se agrupan. Fechas y lugares salen de las fotos y se pueden cambiar a mano.

Una sola base de código (Expo Router) para **web** y **iPhone** (Expo Go por ahora).

> **Privacidad**: al importar una carpeta o la fototeca solo se guardan metadatos (fecha,
> coordenadas, país). Las pocas fotos que se añaden a mano a un viaje se guardan en tamaño
> reducido (~150 KB) en un almacenamiento privado al que solo accede su dueña.

## Arrancar

```bash
npm install
```

```bash
npm run web
```

Sin configurar nada, la app arranca en **modo ejemplo**: datos inventados (25 años de viajes
desde Madrid), sin cuenta. Puedes importar una carpeta y verlo funcionar; se pierde al recargar.

Para el iPhone: `npm start`, abre la app **Expo Go** y escanea el QR.

### Con datos reales (Supabase)

1. Crea un proyecto gratuito en [supabase.com](https://supabase.com) (región UE, p. ej. Frankfurt).
2. **SQL Editor** → pega y ejecuta, en orden, las migraciones de [`supabase/migrations/`](supabase/migrations/):
   `20261210000000_init.sql`, `20261211000000_trip_photos.sql` (crea también el bucket privado `photos`)
   `20261212000000_manual_dates.sql`, `20261213000000_wishes_places_thumbs.sql` (sitios pendientes,
   sitios sin foto, miniaturas y calor por fechas), `20261214000000_ping.sql` (visita diaria) y
   `20261215000000_shared_trips.sql` y `20261216000000_trip_invites.sql` (viajes compartidos con invitación).
3. **Authentication → Sign In / Providers**:
   - Email: activado. **Desactiva «Allow new users to sign up»** (la app es solo por invitación).
   - Ajusta la longitud del OTP a 6 dígitos y la caducidad a 10 minutos.
4. **Authentication → Emails**: configura un SMTP propio (ver [plan, §Correo](docs/PLAN.md#correo-de-acceso)).
   Con el SMTP de serie de Supabase solo llegan correos a miembros del equipo del proyecto.
5. Plantilla «Magic Link»: cambia el cuerpo para que muestre el código `{{ .Token }}`
   (la app pide el código de 6 dígitos, no un enlace).
6. **Authentication → Users → Invite user**: invita a tu madre (y a ti).
7. Copia `.env.example` a `.env` con la URL y la clave **publishable** del proyecto
   (Project Settings → API Keys). Nunca pongas la clave secreta en la app.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run web` | Servidor de desarrollo web |
| `npm start` | Servidor para Expo Go (QR) |
| `npm test` | Tests (agrupación en viajes, países, sugerencias, fechas) |
| `npm run typecheck` | TypeScript |
| `npm run build:web` | Build estático en `dist/` (lo que se publica) |
| `supabase/tests/run.sh` | Prueba las migraciones y el aislamiento entre usuarios (tablas y fotos) en un Postgres temporal |

## Estructura

```
src/app/            Pantallas (Expo Router)
  (tabs)/           Mapa · Viajes · Descubrir · Fotos
  viaje/nuevo.tsx   Crear un viaje con unas fotos (o añadir fotos a uno)
  viaje/[id].tsx    Ficha de un viaje: fotos en el mapa, fechas, ubicar, renombrar
  entrar.tsx        Acceso con código por correo
src/components/     travel-map.tsx: mapa MapLibre como componente DOM (mismo código web e iOS)
                    place-search.tsx: buscar un sitio por su nombre
                    photo-viewer.tsx: visor de fotos · date-field: selector de día
src/lib/
  trips/            Detección de casa y agrupación en viajes (pura, con tests)
  geo/              País sin conexión (Natural Earth), sugerencias de países y Nominatim
  media/            Elegir fotos, leer su EXIF y reducirlas antes de subirlas
  import/           Lectura de metadatos: carpeta en web, fototeca en móvil
  data/             Repositorio Supabase y repositorio en memoria (modo ejemplo)
src/ui/             Tema y componentes base
supabase/           Migraciones SQL (RLS) y su test
docs/PLAN.md        Arquitectura, seguridad, proveedores y hoja de ruta
```

Más detalle en [docs/PLAN.md](docs/PLAN.md).

## Fotos HEIC en la web

Chrome y Firefox no saben abrir las fotos HEIC del iPhone. En ese caso la app carga
[`heic-to`](https://github.com/hoppergee/heic-to) (versión `csp`, sin `eval` ni WebAssembly, compatible
con la CSP de `vercel.json`) para convertirlas en el navegador. Pesa unos 3 MB y va en un archivo
aparte que solo se descarga la primera vez que aparece una foto HEIC. Es LGPL-3.0 (usa libheif) y
se distribuye sin modificar.

## Instalar la web como app (solución temporal)

Mientras no esté en la App Store, la web se puede instalar como si fuera una app:

- **iPhone (Safari):** abre la web, pulsa el botón de compartir (cuadrado con flecha) → «Añadir a
  pantalla de inicio» → «Añadir». Sale el icono de Itinera y se abre a pantalla completa. La primera
  vez hay que entrar con el código del correo, porque la app instalada no comparte sesión con Safari.
- **Android / Chrome de ordenador:** menú ⋮ → «Instalar aplicación».

No hay service worker: la app necesita conexión y siempre carga la última versión publicada.
El manifiesto está en `public/manifest.webmanifest`, los iconos en `public/icons/` y las etiquetas en
`public/index.html` (Expo lo usa como plantilla de la web).

## Que Supabase no se pause

Los proyectos gratuitos de Supabase se pausan tras 7 días sin uso. El workflow
`.github/workflows/keep-supabase-awake.yml` llama cada día a `public.ping()` (no lee datos de nadie).
Para activarlo:

1. Ejecuta la migración `20261214000000_ping.sql` en el SQL Editor.
2. En GitHub → **Settings → Secrets and variables → Actions → New repository secret**, crea
   `SUPABASE_URL` (la URL del proyecto) y `SUPABASE_KEY` (la clave **publishable**, la misma de la app;
   nunca la secreta).
3. GitHub solo ejecuta las tareas programadas de la rama por defecto del repositorio. Para probarlo al
   momento: pestaña **Actions → Mantener Supabase despierto → Run workflow**.

GitHub desactiva las tareas programadas si el repositorio pasa 60 días sin cambios; si pasa, te avisa
por correo y basta con reactivarla en la pestaña Actions.

## Viajes compartidos

Quien crea un viaje a mano puede compartirlo desde su ficha («Compartir este viaje») escribiendo el
correo de otra persona. Eso crea una **invitación**: la otra persona la ve en su pestaña Viajes (y un aviso
en el mapa) y la acepta o la rechaza. **Hasta que acepta no ve nada.** Quien creó el viaje puede quitar a
cualquiera en cualquier momento, haya aceptado o no (por ejemplo, si se equivocó de correo).

La invitación se guarda por correo aunque esa dirección aún no tenga cuenta: cuando se le dé de alta
(Authentication → Users → Invite user) y entre, la verá. Itinera no manda correos de invitación: hay que
avisar a la otra persona.

Quien acepta lo ve en su lista y en su mapa, puede cambiar nombre, fechas y lugares y añadir o quitar
fotos. Solo quien lo creó puede borrarlo; el invitado puede «dejar de ver este viaje».

Por dentro, todo el viaje sigue a nombre de quien lo creó (filas y carpeta de Storage); `trip_invites`
guarda las invitaciones pendientes y `trip_members` a quien ya aceptó; `photos.added_by` guarda quién subió
cada foto. Las reglas están en las migraciones y probadas en `supabase/tests/60_shared_trips.sql` y
`70_trip_invites.sql`.
