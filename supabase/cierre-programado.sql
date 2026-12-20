-- ============================================================================
-- Bake My Day · cierre automático de pedidos en una fecha y hora
-- ----------------------------------------------------------------------------
-- Cómo usarlo: Supabase → SQL Editor → New query → pegá TODO este archivo → Run.
-- Se puede correr más de una vez sin romper nada. Antes hay que haber corrido supabase/schema.sql.
--
-- Agrega a la tabla "ajustes" la columna "cierre_programado": cuando llega esa fecha y hora, la página
-- deja de tomar pedidos sola (muestra el mensaje de "pedidos cerrados"). Se cambia desde
-- /admin → Ajustes → "Cierre automático".
--
-- Este archivo deja programado el cierre del 21/12/2026 a las 12:00 (hora de Argentina), solo si todavía
-- no hay ningún cierre programado, y pone un mensaje de cierre acorde si todavía tenías el de fábrica.
-- ============================================================================

alter table public.ajustes add column if not exists cierre_programado timestamptz;

update public.ajustes
   set cierre_programado = timestamptz '2026-12-21 12:00:00-03'
 where id = 1 and cierre_programado is null;

update public.ajustes
   set mensaje_cerrado = 'Cerramos por vacaciones. ¡Volvemos el 5/01/2027! 🎄'
 where id = 1 and mensaje_cerrado = 'Por ahora no estamos tomando pedidos. ¡Volvemos pronto!';

-- El panel puede modificar esta columna (junto con las que ya podía)
grant update (pedidos_abiertos, mensaje_cerrado, aviso_activo, aviso_texto, cierre_programado) on public.ajustes to authenticated;
