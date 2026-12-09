# FORMA Nutrition AI

Worker `forma-nutricion-ia`: recibe la foto de una comida, valida la sesión de Supabase, descuenta el cupo diario y devuelve los alimentos del catálogo con gramos. Modelo: `@cf/meta/llama-3.2-11b-vision-instruct` (licencia de Meta confirmada por el titular el 2026-12-01).

- Código fuente: `src/worker.mjs`. El catálogo para el modelo (`src/catalog.mjs`) se genera.
- `worker.js` es el archivo único para pegar en Cloudflare. Se regenera con `npm run worker:nutrition:build`.
- Tests: `npm run test:nutrition:worker`.
- Activación paso a paso: `docs/nutricion-ia/integracion-gratuita.md`.
