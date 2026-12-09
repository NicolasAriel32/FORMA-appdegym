# FORMA: piloto de comida por foto sin cargos

## Producción no se activa automáticamente
- Confirmar **Workers Free** en la cuenta de Cloudflare de FORMA. Workers AI ofrece 10.000 neuronas gratis por día **por cuenta**; con Workers Free, llegar al límite corta el servicio. El plan Paid por encima del cupo puede cobrar. No activar en una cuenta facturada sin una alternativa de bloqueo garantizado. Alertas y límites de AI Gateway no reemplazan el tope del plan Free.
- Usar únicamente el modelo Llama 3.2 11B Vision fijado en el código. Sin reintentos ni proveedor alternativo. Los cupos existentes de la base (10 por usuario y 100 globales por día) no garantizan 100 fotos: la cuota de AI depende del uso y se comparte en la cuenta. El registro manual sigue habilitado.
- El Worker inicia apagado y la aplicación no muestra la foto si falta `VITE_NUTRITION_AI_URL`.

## Preparar un piloto aislado
1. Ejecutar `npm run worker:nutrition:build`, `npm run test:nutrition:worker`, `npm test` y `npm run build:web`.
2. En el Worker de prueba configurar `AI`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y un `ALLOWED_ORIGINS` explícito con el origen de revisión de Pages. No usar service role, secretos en Vite, orígenes comodín ni registrar cuerpo o tokens. La RPC `reserve_food_photo` ya está aplicada en FORMA: no volver a ejecutar la migración.
3. Confirmar las condiciones de licencia del modelo en la cuenta. Encender `NUTRITION_AI_ENABLED` solo después de confirmar Free. Configurar `VITE_NUTRITION_AI_URL` (origen HTTPS sin path) únicamente en el entorno de prueba y reconstruir.
4. Probar con cuenta ficticia y una foto de un plato conocido sin personas ni fondo privado. Verificar nombres, reemplazar/agregar aceite, elegir medida o gramos **sin prellenar** y guardar. Ninguna sugerencia sin confirmar debe sumar al total. Probar sin internet, sin cuenta, formatos iPhone y límite agotado con simulación, no agotando el cupo real. No confundir `GET /` saludable con inferencia real.
5. En iPhone real probar cámara, galería HEIC/JPEG, teclado, cierre y VoiceOver. Comparar varios platos típicos de ingredientes pesados: separar aciertos de reconocimiento de error de porción. Pasar a producción solo cuando el flujo real y la cuenta Free estén verificados.

La foto se reencoda en el dispositivo (1024 px máximos, sin EXIF); se envía temporalmente a Workers AI. FORMA no la guarda. Guardamos los alimentos y porciones que confirma la persona, sus macros y un evento de cupo, no la imagen. El modelo solo sugiere nombres. Las medidas y las calorías salen del catálogo. Se descartan duplicados y se requiere confirmar también las coincidencias claras.

Fuentes: [precios](https://developers.cloudflare.com/workers-ai/platform/pricing/), [errores](https://developers.cloudflare.com/workers-ai/platform/errors/), [modelo y ejemplo](https://developers.cloudflare.com/workers-ai/guides/tutorials/llama-vision-tutorial/), [uso de datos](https://developers.cloudflare.com/workers-ai/platform/data-usage/).
