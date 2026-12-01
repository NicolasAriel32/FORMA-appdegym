# Activar el análisis de comida por foto (prueba)

Estado al 2026-12-01: el código está listo en la rama `nutricion-foto`. Falta configurar Supabase y Cloudflare.

**Licencia de Meta:** el titular de la cuenta (Nicolás) confirmó el 2026-12-01 que está de acuerdo con la licencia y la política de uso de Llama 3.2 11B Vision en Cloudflare Workers AI.

## Cómo funciona

1. En Nutrición, el botón **Foto** deja sacar o elegir una foto. La app la achica a 1024 px y le borra los metadatos.
2. La app la manda al Worker `forma-nutricion-ia` con el token de la sesión de Supabase.
3. El Worker comprueba la sesión, descuenta una foto del cupo con `reserve_food_photo()` y le pide al modelo que reconozca alimentos del catálogo (180 alimentos, valores USDA).
4. Si el modelo responde algo que no respeta el formato, el Worker reintenta una vez. Nunca acepta calorías del modelo.
5. La app muestra los alimentos con gramos editables, calcula los macros con el catálogo y guarda en el registro del día, en el teléfono.

La foto no se guarda en ningún lado. Cupo: 10 fotos por persona por día y 100 en total por día.

## 1. Supabase: tabla del cupo

Archivo: `database/nutrition/0001_food_photo_quota.sql`. Crea solo la tabla `nutrition_photo_usage` y la función `reserve_food_photo()`. No aplicar `schema-draft.sql`: es un borrador para más adelante.

Mensaje para quien lo aplique (con el SQL adjunto):

> Aplicá en el proyecto de Supabase de FORMA (`tdujzupsvzxrrbnhmtoj`) el SQL del archivo adjunto `0001_food_photo_quota.sql`, como una migración llamada `nutrition_food_photo_quota`. Copialo tal cual, sin cambiar nombres, límites ni permisos, y no toques ninguna otra tabla ni política.
>
> Después verificá y contame el resultado de cada punto:
> 1. Existe la tabla `public.nutrition_photo_usage` con RLS activado y una sola política, `nutrition_photo_usage_read_own`, de lectura.
> 2. Existe la función `public.reserve_food_photo()`, que devuelve `integer`, es `SECURITY DEFINER` y tiene `search_path` vacío.
> 3. El rol `authenticated` puede ejecutar la función y `anon` no.
> 4. `authenticated` no tiene permiso de INSERT, UPDATE ni DELETE sobre la tabla.
> 5. Corré `get_advisors` de seguridad y pasame cualquier aviso nuevo sobre estos dos objetos.
>
> Si algo falla, no lo corrijas por tu cuenta: pasame el error exacto.

## 2. Cloudflare: el Worker

En el panel de Cloudflare:

1. **Workers & Pages → Create → Worker.** Nombre: `forma-nutricion-ia`. Tocá **Deploy** con el código de ejemplo.
2. **Edit code.** Borrá todo, pegá el contenido de `apps/nutrition-ai-worker/worker.js` y tocá **Deploy**.
3. **Settings → Bindings → Add → Workers AI.** Nombre de la variable: `AI`.
4. **Settings → Variables and Secrets.** Agregá cuatro variables de tipo texto:
   - `NUTRITION_AI_ENABLED` = `true`
   - `SUPABASE_URL` = `https://tdujzupsvzxrrbnhmtoj.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` = la misma de `apps/web/.env.production`
   - `ALLOWED_ORIGINS` = la dirección de la app, sin barra al final (por ejemplo `https://forma.pages.dev`). Si son varias, separalas con coma.
5. Abrí la dirección del Worker en el navegador (`https://forma-nutricion-ia.<tu-subdominio>.workers.dev`). Tiene que mostrar `"encendido":true`.

**Licencia:** si al probar la app aparece «Falta aceptar la licencia del modelo», entrá a **AI → Workers AI**, abrí el Playground, elegí `llama-3.2-11b-vision-instruct` y mandá el mensaje `agree` desde tu cuenta. Lo tiene que hacer el titular, no un agente.

## 3. La app

La app usa la variable `VITE_NUTRITION_AI_URL` con la dirección del Worker. Se agrega en `apps/web/.env.production` (es pública, no es un secreto). Sin esa variable, el botón Foto explica que todavía no está conectado.

Para probar: entrá con tu cuenta desde el perfil, abrí **Nutrición → Foto** y sacá una foto del plato completo, desde arriba y con buena luz.

## Errores que puede mostrar la app

| Mensaje | Qué revisar |
|---|---|
| Falta crear la tabla del cupo en Supabase | Paso 1 |
| Al Worker le falta una variable o el binding | Paso 2, puntos 3 y 4 |
| El Worker no tiene permitido este dominio | `ALLOWED_ORIGINS` |
| Falta aceptar la licencia del modelo | Licencia, paso 2 |
| Ya usaste las fotos de hoy | Cupo personal: 10 por día |
