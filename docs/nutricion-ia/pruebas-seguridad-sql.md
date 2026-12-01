# Validación de la propuesta SQL F2/F3 — pendiente de ejecución

No es una migración activa: está fuera de database/migrations y no se aplicó a Supabase. El entorno no dispone de Postgres local ni Docker y el proyecto hospedado no se usa para pruebas destructivas. Antes de adoptar la migración, ejecutar en Postgres/Supabase aislado con el esquema de identidad existente (0001–0011), dos usuarios de Auth reales de prueba, sus app_users y un catálogo de fixtures.

| Caso | Resultado esperado |
| --- | --- |
| Anónimo SELECT y escritura en 5 tablas | Denegados |
| Usuario A SELECT alimentos | Solo publicados |
| A SELECT meals/items/profiles/logs B | 0 filas |
| A intenta INSERT/UPDATE/DELETE directo de cualquier comida/perfil/log | Denegado |
| A intenta publicar un alimento o invocar RPC server-only | Denegado |
| API con JWT A resuelve owner_id del servidor | A no puede proporcionar owner_id B |
| Guardar 2 alimentos publicados, confirmar transacción | 1 comida, 2 items con snapshots |
| Segundo envío idéntico con request_id igual | Mismo id, sin duplicar |
| Mismo request_id con payload distinto | Error sin mutaciones |
| Alimento inexistente, sin publicar, gramos inválidos o ID repetido | Error, rollback integral |
| Cambiar catálogo posteriormente | Historial no cambia |
| 4 solicitudes nuevas por usuario mismo UTC day | Cuarta denegada |
| Reintento solo tras invalid_response, una vez | Sin duplicados; cuenta consumo |
| Dos reservas simultáneas cercanas al tope global | Solo admitidas si suma no supera techo |
| Timeout sin usage | Reserva conservada, sin liberar por error |
| Cambio de día UTC, incluyendo frontera de medianoche | Nueva cuota; revisar carrera cerca de cambio de día |
| Restauración y rollback de versión de app | Histórico recuperable; no borrar tablas ni datos |

Referencias: https://supabase.com/docs/guides/database/postgres/row-level-security ; https://supabase.com/docs/guides/database/functions .
La autorización de escritura queda en el servidor, no en el cliente; RPC SECURITY INVOKER únicamente service_role. No introducir esa clave en frontend. Verificar rol del servidor y política app_users actual. No se implementaron endpoints, seed aprobado, importación legacy, actualización/eliminación de comidas por API ni objetivos editables persistentes. El perfil JSON requiere validación adicional antes de producción. El límite global interno no cubre otros Workers; revisar uso de cuenta y reserva máxima por modelo. Cualquier intento posterior requiere prueba de seguridad, cuota y restauración. Nada queda activado.
