# FORMA · Prompts de imágenes · Caminata de granjero (3 poses)

Seguí las reglas de `prompts-ejercicios-tanda-2.md`: un chat nuevo, primer mensaje con `referencia-forma.png` + el bloque **ESTILO FORMA** + la Pose 1, y cada pose siguiente editando la imagen anterior.

**Equipo y músculos:** un par de mancuernas hexagonales negras, pesadas, una en cada mano. Brillan **antebrazos y trapecio**. Cámara **lateral, de perfil**, fija. El personaje camina en el lugar: no avanza en el cuadro, así el video queda en loop.

- **Pose 1:** Ejercicio: caminata de granjero con mancuernas, con el equipo, los músculos y la cámara descritos. De perfil, caminando: la pierna izquierda da un paso corto hacia adelante con el talón apoyado y la derecha queda atrás con la punta del pie apoyada. Torso erguido, pecho alto, hombros atrás y abajo, brazos estirados a los costados con una mancuerna en cada mano, mirada al frente.
- **Pose 2:** Editá esta misma imagen sin cambiar el personaje, el equipo, la cámara, la luz ni la posición de la cabeza. Solo cambiá la pose: momento de paso, con el pie izquierdo apoyado completo debajo de la cadera y la rodilla derecha un poco flexionada, pasando hacia adelante con el pie apenas despegado del piso. Las mancuernas siguen colgando quietas a los costados.
- **Pose 3:** Editá esta misma imagen sin cambiar el personaje, el equipo, la cámara, la luz ni la posición de la cabeza. Solo cambiá la pose: ahora la pierna derecha da el paso corto hacia adelante con el talón apoyado y la izquierda queda atrás con la punta del pie apoyada. Torso erguido y mancuernas quietas a los costados.

**Para revisar:** los pasos son cortos (no zancadas), las mancuernas no se balancean ni cambian de tamaño entre poses, y el cuerpo queda en el mismo lugar del cuadro en las tres.

**Video:** `python3 tools/make_exercise_loop.py --no-reverse granjero-1.png granjero-2.png granjero-3.png granjero-2.png granjero-1.png apps/web/public/media/exercises/farmer-walk` (1 → 2 → 3 → 2 → 1 se lee como caminar en el lugar). Después: sumar `farmer` a `Demonstration` y a `media` en `ExerciseRepetition.tsx`, su regla en `demonstrationRules`, su grupo y su tipo, y sacar `demo-farmer` de `pendingAnimation` en `exercise-catalog.test.ts`.
