-- ============================================================================
-- Bake My Day · ocultar productos de la página desde /admin
-- ----------------------------------------------------------------------------
-- Cómo usarlo: Supabase → SQL Editor → New query → pegá TODO este archivo → Run.
-- Se puede correr más de una vez sin romper nada. Antes hay que haber corrido supabase/schema.sql.
--
-- Agrega a la tabla "ajustes" la columna "productos_ocultos": la lista de productos que NO se ven
-- en la página (y que nadie puede pedir). Se cambia desde /admin → Ajustes → "Productos de la página".
-- No borra ni cambia ningún dato: al principio no hay ningún producto oculto.
-- ============================================================================

alter table public.ajustes add column if not exists productos_ocultos text[] not null default '{}'
  check (cardinality(productos_ocultos) <= 200);

-- El panel puede modificar esta columna (se suma a las que ya podía; la regla de "solo admins" sigue igual)
grant update (productos_ocultos) on public.ajustes to authenticated;
