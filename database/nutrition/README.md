# Catálogo nutricional — borrador F1

Actualización 2026-12-01: 180 alimentos (se sumaron aceite de girasol, dulce de leche y pan rallado desde `catalog-additions.json`), medidas caseras en español con el original en `label_en`. Regenerar con `npm run catalog:build`. Ver docs/nutricion-ia/correcciones-auditoria.md.

177 alimentos con datos por 100 g importados de CalorTracker Food Nutrition Dataset (USDA FDC, versión 2026-11-18, CC0), commit/blob original foods.csv 53da612a4da20ee0b156f79d412e78fd4f648923, portions.csv c417dde7e8268570374dc379e3b7a488867548e7. Cada fila conserva identificador FDC, fuente, descripción original, release y fecha de extracción. Medidas originales en inglés hasta localización revisada. Datos faltantes son null. 

Fuentes: https://github.com/DavidArthur2/food-nutrition-dataset ; https://fdc.nal.usda.gov/ ; https://www.argenfood.unlu.edu.ar/ . ARGENFOODS prioritaria según plan; la tabla no se pudo extraer (frames/502), por eso todo el conjunto es provisional y no debe publicarse hasta revisar equivalencias argentinas y porciones. Los nombres son traducciones revisables; consultar la descripción USDA. 

Control automatizado inicial: {"rows":177,"unique":177,"withMeasures":174,"flags":{"provisional":148,"missing_nutrient":2,"atwater_review":27}}. Los casos >15% y datos faltantes quedan señalados; el cálculo 4/4/9 es diagnóstico, no reemplaza energía de fuente; fibra y factores específicos pueden explicar diferencias. Alimentos compuestos argentinos (milanesa, empanada, tarta), aceite de girasol y salsa de champiñones requieren fuentes y recetas pesadas; no inventar datos. 

No se cargó Supabase ni producción. No se considera F1 cerrada.
