This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Itinera: notas del proyecto

- Interfaz en **español**, pensada para una usuaria no técnica: letra grande, frases cortas, sin jerga.
- Fotos: la **importación masiva** (carpeta/fototeca) solo guarda metadatos (fecha, lat/lon, país), nunca la imagen. Las pocas fotos que la usuaria añade a un **viaje manual** se guardan reducidas (lado máx. 1600 px, WebP/JPEG) en el bucket privado `photos` de Supabase Storage, bajo `<user_id>/...`. No ampliar esto a la importación masiva sin decidirlo explícitamente.
- Servicios externos sin clave: teselas OpenFreeMap, Nominatim (buscar sitios / nombre del viaje, máx. 1 petición/s, solo al pulsar) y Overpass («¿Qué nos falta aquí?», solo al pulsar; con servidores de reserva en `OVERPASS_ENDPOINTS`). Cualquier host nuevo hay que añadirlo a la CSP de `vercel.json`.
- Lógica pura en `src/lib/trips` y `src/lib/geo`, con tests en `src/lib/__tests__` (`npm test`).
- Cambios de base de datos: nueva migración en `supabase/migrations/` con RLS, y ampliar los tests de `supabase/tests/` (`run.sh` ejecuta todas las migraciones y tests).
- El mapa (`src/components/travel-map.tsx`) es un componente DOM (`'use dom'`): sus props deben ser serializables.
- `src/vendor/maplibre-worker.generated.js` lo genera `postinstall`; no se versiona.
- Antes de dar algo por terminado: `npm run typecheck`, `npm test`, `npx expo lint`.
