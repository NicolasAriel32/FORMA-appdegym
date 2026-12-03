# Moderación del ranking

## Activarla (una sola vez)

1. Entrá a Supabase → proyecto FORMA → **SQL Editor** → **New query**.
2. Pegá todo el contenido de `database/migrations/0012_leaderboard_moderation.sql` y tocá **Run**.
3. Listo: el ranking empieza a mostrar "¿Ves un nombre ofensivo o una marca imposible? Reportalo".

Hasta que se aplique, la app funciona igual pero sin el botón de reportar.

## Cómo funciona

- Cualquier persona con cuenta puede reportar a otra (no a sí misma), una vez por persona.
- Con **3 reportes de personas distintas**, esa persona se oculta del ranking automáticamente.
- La persona oculta se sigue viendo a sí misma en la tabla: no se entera y cambiar el nombre no la vuelve a mostrar.

## Ocultar o volver a mostrar a mano

En **Table Editor → leaderboard_participants**, cambiá la columna `hidden` a `true` (ocultar) o `false` (mostrar).

Para ver los reportes, en SQL Editor:

```sql
select p.display_name, r.reason, count(*) as reportes, p.hidden
from public.leaderboard_reports r
join public.leaderboard_participants p on p.public_ref = r.target_ref
group by p.display_name, r.reason, p.hidden
order by reportes desc;
```

Si volvés a mostrar a alguien, borrá también sus reportes para que no se oculte de nuevo con el próximo:

```sql
delete from public.leaderboard_reports
where target_ref = (select public_ref from public.leaderboard_participants where display_name = 'NOMBRE');
```
