// Copia el worker de MapLibre a un módulo JS que Metro puede empaquetar.
// MapLibre v6 carga su worker como un archivo .mjs aparte, que Metro no sirve; así lo
// creamos desde un Blob, igual en web que dentro del WebView del móvil.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('maplibre-gl/package.json'));
const src = readFileSync(join(pkgDir, 'dist/maplibre-gl-worker.mjs'), 'utf8').replace(/\n\/\/# sourceMappingURL=.*$/, '');
const out = join(import.meta.dirname, '../src/vendor/maplibre-worker.generated.js');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `// Generado por scripts/vendor-maplibre-worker.mjs. No editar.\nexport default ${JSON.stringify(src)};\n`);
console.log('maplibre worker →', out);
