# ADR 0010: Sobrecarga progresiva con doble progresión y semáforo de esfuerzo

## Estado

Aceptada (diciembre 2026).

## Contexto

FORMA registraba kilos y repeticiones, pero no recordaba la sesión anterior de cada ejercicio, las rutinas no tenían rango de repeticiones y nunca sugería cuándo subir peso. El progreso solo mostraba XP, volumen total y una "mejor marca" sin ejercicio.

## Decisión

- **Doble progresión.** Cada ejercicio de un plan tiene series y un rango de repeticiones (por defecto según el objetivo del perfil: fuerza 4×4–6, músculo 3×8–12, definición 3×10–15, salud 3×10–12). Con el mismo peso se suman repeticiones; al llegar al tope en todas las series se sube y se vuelve al piso del rango.
- **Semáforo de esfuerzo por serie** (Sobraban / Justo / Al límite), una versión simple del RIR. Tocar el color guarda la serie. Si alguna serie del tope fue "Al límite", la app pide consolidar antes de subir.
- **Pesos reales del gimnasio.** El siguiente peso sale del equipo cargado en Perfil: próxima mancuerna de la lista, un disco chico de cada lado para barra y prensa, una placa para máquinas y poleas, lastre para peso corporal.
- **Bajar y descargar.** Si la mayoría de las series quedó por debajo del rango, baja un escalón. Tres sesiones con el mismo peso sin sumar repeticiones proponen una descarga de ~10%.
- **Progreso por ejercicio** con la curva del 1RM estimado (Epley, series de 1 a 12 repeticiones). Cada vez que un ejercicio supera su mejor 1RM anterior cuenta como récord y suma 40 XP. Todo se deriva de las series guardadas.

## Consecuencias

- La lógica vive en `packages/domain/src/overload.ts`, sin dependencias de UI, con pruebas en `packages/domain/test/overload.test.ts`.
- El esfuerzo se guarda en el teléfono. El contrato de sincronización `workout-session-v1` no lo incluye todavía: si se despliega el API, sumarlo requiere una versión nueva del contrato.
- Los rangos por ejercicio se guardan en los planes del teléfono (`forma.demo-plans.v1`, campo `targets`). Las rutinas de cuenta usan el rango por defecto del perfil hasta que el API guarde rangos.
