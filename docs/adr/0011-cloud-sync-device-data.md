# ADR 0011 · Guardado en la nube de los datos del teléfono

Fecha: 2026-12-08 · Estado: aceptada

## Contexto

El API de sincronización (ADR 0002 y 0008) no está desplegado. En producción, todo lo que carga una
persona vive solo en `localStorage`: historial (con el esfuerzo de cada serie), rutinas, gimnasio,
descansos, plantillas ocultas, perfil y nutrición. Las tablas `workout_sessions` y `workout_sets`
de Supabase tenían 0 filas. Los datos se perdían al borrar el navegador, cambiar de teléfono, usar
otra dirección (vista previa vs. producción) o, en iPhone, cuando Safari borra el almacenamiento de
una web que no se abrió en 7 días.

## Decisión

Con cuenta, la PWA sincroniza esos datos directo con Supabase, protegidos por RLS (`auth.uid()`),
sin esperar al API.

- `user_training_sessions`: una fila por sesión terminada (`session_id` del teléfono) con el JSON
  completo y una huella (`content_hash`, cyrb53 sobre JSON canónico). Se sube lo que falta o cambió
  y se baja lo que no está en el teléfono, dentro del tope de 2000 sesiones. Nunca se borra.
- `user_sync_docs`: un documento por clave con `revision`. `put_sync_doc` escribe con control
  optimista (compare-and-swap). El teléfono recuerda la huella y la revisión de la última
  sincronización (`forma.cloud-meta.v1`) para distinguir cambios locales, remotos o de ambos lados.
- Conflictos: rutinas, comidas y plantillas ocultas se unen por id; el resto gana el último cambio
  del teléfono, salvo la primera vez que un teléfono se une a la cuenta (manda la cuenta).
- El teléfono queda vinculado a una cuenta. Si entra otra, no se mezcla nada hasta que la persona
  lo confirma desde Perfil.
- Disparadores: al entrar, al volver la conexión, al abrir o salir de la app, cada 5 minutos y unos
  segundos después de cada cambio. Un solo proceso a la vez (Web Locks entre pestañas).
- La nutrición pasa a una sola clave por teléfono (`forma.nutrition.v1.demo`) para que no cambie de
  lugar cuando se despliegue el API.

## Consecuencias

- Sin cuenta, todo sigue igual (solo en el teléfono) y la copia de seguridad manual sigue siendo la
  protección; la app recomienda crear cuenta.
- Un borrado en un teléfono y un cambio en otro al mismo tiempo pueden hacer reaparecer una rutina o
  una comida (se prefiere no perder datos).
- Cuando se despliegue el API, las sesiones de cuenta (IndexedDB + outbox) tienen su propia
  sincronización; esta capa cubre el historial del teléfono.
