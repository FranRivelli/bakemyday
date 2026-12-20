-- ============================================================================
-- Bake My Day · aviso general arriba de la página
-- ----------------------------------------------------------------------------
-- Cómo usarlo: Supabase → SQL Editor → New query → pegá TODO este archivo → Run.
-- Se puede correr más de una vez sin romper nada. Antes hay que haber corrido supabase/schema.sql.
--
-- Agrega a la tabla "ajustes" dos columnas: el texto del aviso y si se muestra o no.
-- Desde /admin → Ajustes → "Aviso arriba de la página" se cambia cuando quieras.
-- Este archivo deja ya cargado y ENCENDIDO el aviso del cierre de fin de año
-- (solo la primera vez: si ya existe un texto, no lo pisa).
-- ============================================================================

alter table public.ajustes add column if not exists aviso_activo boolean not null default false;
alter table public.ajustes add column if not exists aviso_texto  text    not null default ''
  check (char_length(aviso_texto) <= 300);

-- Aviso inicial (solo si todavía no hay ninguno)
update public.ajustes
   set aviso_texto  = 'Tomamos pedidos hasta el 21/12. ¡Volvemos el 5/01/2027! 🎄',
       aviso_activo = true
 where id = 1 and aviso_texto = '';

-- El panel puede modificar estas dos columnas (lo mismo que ya podía con las otras dos)
grant update (pedidos_abiertos, mensaje_cerrado, aviso_activo, aviso_texto) on public.ajustes to authenticated;
