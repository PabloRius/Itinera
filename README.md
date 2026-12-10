# Itinera

Organiza decenas de miles de fotos en **viajes**, dibuja un **mapa de calor** de los sitios
donde se han hecho y sugiere **destinos sin explorar** cerca de los ya conocidos.

Una sola base de código (Expo Router) para **web** y **iPhone** (Expo Go por ahora).

> Las fotos **nunca se suben**. Se lee la fecha y el GPS de cada foto en el propio
> dispositivo y solo se guardan esos metadatos (fecha, coordenadas, país).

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
2. **SQL Editor** → pega y ejecuta [`supabase/migrations/20261210000000_init.sql`](supabase/migrations/20261210000000_init.sql).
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
| `npm test` | Tests (agrupación en viajes, países, sugerencias) |
| `npm run typecheck` | TypeScript |
| `npm run build:web` | Build estático en `dist/` (lo que se publica) |
| `supabase/tests/run.sh` | Prueba la migración y el aislamiento entre usuarios en un Postgres temporal |

## Estructura

```
src/app/            Pantallas (Expo Router)
  (tabs)/           Mapa · Viajes · Descubrir · Fotos
  viaje/[id].tsx    Detalle de un viaje
  entrar.tsx        Acceso con código por correo
src/components/     travel-map.tsx: mapa MapLibre como componente DOM (mismo código web e iOS)
src/lib/
  trips/            Detección de casa y agrupación en viajes (pura, con tests)
  geo/              País de cada coordenada sin conexión (Natural Earth) y sugerencias
  import/           Lectura de metadatos: carpeta en web, fototeca en móvil
  data/             Repositorio Supabase y repositorio en memoria (modo ejemplo)
src/ui/             Tema y componentes base
supabase/           Migraciones SQL (RLS) y su test
docs/PLAN.md        Arquitectura, seguridad, proveedores y hoja de ruta
```

Más detalle en [docs/PLAN.md](docs/PLAN.md).
