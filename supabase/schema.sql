-- ============================================================================
-- Bake My Day · base de datos para abrir/cerrar los pedidos
-- ----------------------------------------------------------------------------
-- Cómo usarlo: Supabase → SQL Editor → New query → pegá TODO este archivo → Run.
-- Se puede correr más de una vez sin romper nada.
--
-- ANTES de correrlo: en la sección "Admins" (casi al final) cambiá los dos emails
-- de ejemplo por los reales de Fran y Abril (los mismos con los que van a crear
-- sus usuarios en Authentication → Users).
-- ============================================================================


-- 1) Tabla de ajustes: UNA sola fila (id = 1) ---------------------------------
create table if not exists public.ajustes (
  id               smallint primary key default 1 check (id = 1),
  pedidos_abiertos boolean  not null default true,
  mensaje_cerrado  text     not null default 'Por ahora no estamos tomando pedidos. ¡Volvemos pronto!'
                            check (char_length(mensaje_cerrado) between 1 and 200),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  text
);

-- La fila única (si ya existe, no se toca)
insert into public.ajustes (id) values (1) on conflict (id) do nothing;


-- 2) Tabla de admins: los emails que pueden modificar ------------------------
create table if not exists public.admins (
  email text primary key check (email = lower(email))   -- siempre en minúsculas
);


-- 3) Función "¿el usuario logueado es admin?" --------------------------------
-- Compara el email del usuario logueado con la tabla admins, y exige que ese email esté
-- CONFIRMADO (así nadie puede hacerse pasar por un admin registrándose con su email).
-- "security definer" permite consultar admins y auth.users aunque el usuario no pueda leerlas.
-- (La misma definición está en fidelidad.sql: si cambiás una, cambiá la otra.)
create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from auth.users u
    join public.admins a on a.email = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
  );
$$;

revoke all on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated;


-- 4) Al modificar ajustes, guardar cuándo y quién (lo hace la base, no el navegador) ----
create or replace function public.ajustes_sellar()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.id             := 1;
  new.actualizado_en  := now();
  new.actualizado_por := lower(coalesce(auth.jwt() ->> 'email', ''));
  return new;
end;
$$;

drop trigger if exists ajustes_sellar on public.ajustes;
create trigger ajustes_sellar
  before update on public.ajustes
  for each row execute function public.ajustes_sellar();


-- 5) Seguridad (Row Level Security) -------------------------------------------
alter table public.ajustes enable row level security;
alter table public.admins  enable row level security;

-- Se borran las reglas anteriores para poder correr el archivo de nuevo sin errores
drop policy if exists "ajustes: todos pueden leer"      on public.ajustes;
drop policy if exists "ajustes: solo admins modifican"  on public.ajustes;
drop policy if exists "admins: cada uno ve su fila"     on public.admins;

-- ajustes: CUALQUIERA puede leer (la página pública lo necesita)...
create policy "ajustes: todos pueden leer"
  on public.ajustes for select
  to anon, authenticated
  using (true);

-- ...pero SOLO los admins pueden modificar. No hay reglas de insert ni delete:
-- nadie puede agregar filas ni borrarlas desde la web.
create policy "ajustes: solo admins modifican"
  on public.ajustes for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

-- admins: un usuario logueado solo puede ver SU propia fila. Nadie puede modificarla
-- desde la web: la lista de admins se cambia únicamente desde el SQL Editor.
create policy "admins: cada uno ve su fila"
  on public.admins for select
  to authenticated
  using (email = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Permisos mínimos a nivel de tabla (además de las reglas de arriba)
revoke all on public.ajustes from anon, authenticated;
grant select on public.ajustes to anon, authenticated;
grant update (pedidos_abiertos, mensaje_cerrado) on public.ajustes to authenticated;

revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;


-- 6) Admins -------------------------------------------------------------------
-- ⚠️ CAMBIÁ ESTOS DOS EMAILS por los reales (en minúsculas).
-- Para agregar o sacar a alguien más adelante, se corre solo esta parte:
--   insert into public.admins (email) values ('otra@persona.com');
--   delete from public.admins where email = 'otra@persona.com';
insert into public.admins (email) values
  ('email-de-fran@ejemplo.com'),
  ('email-de-abril@ejemplo.com')
on conflict (email) do nothing;
