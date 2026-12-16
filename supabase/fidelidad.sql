-- ============================================================================
-- Bake My Day · programa de fidelidad (tarjeta de sellos)           ETAPA 1
-- ----------------------------------------------------------------------------
-- Cómo usarlo: Supabase → SQL Editor → New query → pegá TODO este archivo → Run.
-- Hay que haber corrido ANTES supabase/schema.sql (crea ajustes, admins y es_admin()).
-- Se puede correr más de una vez sin romper nada (no borra datos).
--
-- Qué crea:
--   fidelidad_config   configuración editable desde el panel (1 sola fila)
--   perfiles           datos del cliente (nombre, WhatsApp, email)
--   pedidos            pedidos de clientes con cuenta (código BMD-0042)
--   tarjetas           una tarjeta por cliente y por vuelta (queda el historial)
--   movimientos_sellos registro de cada sello sumado o restado
--   premios            premios ganados (disponible / canjeado) con código PRM-0007
--
-- Reglas de oro:
--   * Los sellos se suman SOLO desde el panel de admin (marcar un pedido como señado o
--     pagado, entregarlo, o ajuste manual). La única excepción es el sello de bienvenida,
--     que se puede apagar. Un mismo pedido suma como máximo 1 sello.
--   * Cada cliente ve solo sus datos; los admins ven todo (Row Level Security).
--   * Nadie escribe directo en tarjetas, premios ni movimientos: todo pasa por las
--     funciones de más abajo, que verifican que quien las llama sea admin.
-- ============================================================================


-- 0) es_admin() más estricto -------------------------------------------------
-- Ahora además exige que el email del usuario esté CONFIRMADO. Hace falta porque con las
-- cuentas de clientes el registro público queda abierto: sin esto, alguien podría registrarse
-- con el email de un admin sin ser dueño de ese correo.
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


-- 1) Configuración (UNA sola fila) -------------------------------------------
create table if not exists public.fidelidad_config (
  id               smallint primary key default 1 check (id = 1),
  cantidad_sellos  integer  not null default 10 check (cantidad_sellos between 2 and 30),
  compra_minima    integer  not null default 10000 check (compra_minima >= 0),
  sello_bienvenida boolean  not null default true,
  -- Lista de premios: en qué sello y cuál. Ejemplo: [{"sello":5,"premio":"Bolsita de galletitas x6"}]
  premios          jsonb    not null default '[{"sello":5,"premio":"Bolsita de galletitas x6"},{"sello":10,"premio":"Pan dulce de 250 g a elección"}]'::jsonb,
  actualizado_en   timestamptz not null default now(),
  actualizado_por  text
);

insert into public.fidelidad_config (id) values (1) on conflict (id) do nothing;

-- Valida que los premios tengan sentido (sello entero entre 1 y la cantidad de sellos, sin repetir)
create or replace function public.fidelidad_config_validar()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  e jsonb;
  n numeric;
begin
  if jsonb_typeof(new.premios) <> 'array' then
    raise exception 'premios debe ser una lista';
  end if;
  if jsonb_array_length(new.premios) > 30 then
    raise exception 'demasiados premios (máximo 30)';
  end if;
  for e in select value from jsonb_array_elements(new.premios) loop
    if jsonb_typeof(e) <> 'object'
       or jsonb_typeof(e -> 'sello') <> 'number'
       or jsonb_typeof(e -> 'premio') <> 'string' then
      raise exception 'cada premio necesita "sello" (número) y "premio" (texto)';
    end if;
    n := (e ->> 'sello')::numeric;
    if n <> trunc(n) or n < 1 or n > new.cantidad_sellos then
      raise exception 'el sello % del premio tiene que estar entre 1 y % (cantidad de sellos)', n, new.cantidad_sellos;
    end if;
    if char_length(btrim(e ->> 'premio')) not between 1 and 80 then
      raise exception 'el nombre del premio tiene que tener entre 1 y 80 caracteres';
    end if;
  end loop;
  if (select count(distinct value ->> 'sello') from jsonb_array_elements(new.premios))
     <> jsonb_array_length(new.premios) then
    raise exception 'hay dos premios en el mismo sello';
  end if;
  new.id := 1;
  new.actualizado_en  := now();
  new.actualizado_por := lower(coalesce(auth.jwt() ->> 'email', ''));
  return new;
end;
$$;

drop trigger if exists fidelidad_config_validar on public.fidelidad_config;
create trigger fidelidad_config_validar
  before insert or update on public.fidelidad_config
  for each row execute function public.fidelidad_config_validar();


-- 2) Perfiles de clientes ------------------------------------------------------
create table if not exists public.perfiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  email                text not null default '',
  nombre               text check (nombre is null or char_length(nombre) between 2 and 80),
  whatsapp             text check (whatsapp is null or whatsapp ~ '^[0-9+() .-]{8,20}$'),
  bienvenida_otorgada  boolean not null default false,
  acepto_privacidad_en timestamptz,
  creado_en            timestamptz not null default now()
);


-- 3) Pedidos, tarjetas, movimientos y premios ------------------------------------
create sequence if not exists public.pedidos_codigo_seq;
create sequence if not exists public.premios_codigo_seq;

create table if not exists public.pedidos (
  id             uuid primary key default gen_random_uuid(),
  codigo         text not null unique,                       -- BMD-0042 (lo pone la base)
  cliente_id     uuid references public.perfiles (id) on delete set null,   -- al borrar la cuenta, el pedido queda anónimo
  detalle        text not null check (char_length(detalle) between 1 and 4000),
  total          integer not null check (total between 0 and 10000000),
  estado         text not null default 'pendiente' check (estado in ('pendiente', 'entregado', 'cancelado')),
  sello_otorgado boolean not null default false,
  creado_en      timestamptz not null default now(),
  entregado_en   timestamptz,
  atendido_por   text
);
create index if not exists pedidos_estado_idx  on public.pedidos (estado, creado_en);
create index if not exists pedidos_cliente_idx on public.pedidos (cliente_id);

-- Estado de pago: lo marca el equipo desde el panel. sin_pago → senado → pagado (no se puede volver atrás).
alter table public.pedidos add column if not exists pago_estado text not null default 'sin_pago'
  check (pago_estado in ('sin_pago', 'senado', 'pagado'));
alter table public.pedidos add column if not exists pago_marcado_en timestamptz;

create table if not exists public.tarjetas (
  id            uuid primary key default gen_random_uuid(),
  cliente_id    uuid not null references public.perfiles (id) on delete cascade,
  numero        integer not null check (numero >= 1),          -- tarjeta Nº 1, 2, 3...
  sellos        integer not null default 0 check (sellos >= 0),
  completa      boolean not null default false,
  creada_en     timestamptz not null default now(),
  completada_en timestamptz,
  unique (cliente_id, numero)
);
-- Como máximo UNA tarjeta activa (no completa) por cliente
create unique index if not exists tarjetas_una_activa on public.tarjetas (cliente_id) where not completa;

create table if not exists public.movimientos_sellos (
  id          bigint generated always as identity primary key,
  cliente_id  uuid not null references public.perfiles (id) on delete cascade,
  tarjeta_id  uuid references public.tarjetas (id) on delete set null,
  delta       integer not null check (delta in (-1, 1)),
  motivo      text not null check (motivo in ('pedido', 'bienvenida', 'ajuste_admin')),
  pedido_id   uuid references public.pedidos (id) on delete set null,
  nota        text check (nota is null or char_length(nota) <= 200),
  admin_email text,
  creado_en   timestamptz not null default now()
);
create index if not exists movimientos_cliente_idx on public.movimientos_sellos (cliente_id, creado_en desc);

create table if not exists public.premios (
  id           uuid primary key default gen_random_uuid(),
  codigo       text not null unique,                           -- PRM-0007 (lo pone la base)
  cliente_id   uuid not null references public.perfiles (id) on delete cascade,
  tarjeta_id   uuid references public.tarjetas (id) on delete set null,
  sello        integer not null,
  premio       text not null,
  estado       text not null default 'disponible' check (estado in ('disponible', 'canjeado')),
  creado_en    timestamptz not null default now(),
  canjeado_en  timestamptz,
  canjeado_por text
);
create index if not exists premios_cliente_idx on public.premios (cliente_id, estado);

-- Un premio se usa en un pedido (se canjea solo al hacer el pedido); si el pedido se cancela, vuelve a quedar disponible.
alter table public.premios add column if not exists pedido_id uuid references public.pedidos (id) on delete set null;

-- Códigos promocionales (ej. LANZAMIENTO = 10% de descuento). Los crea el equipo desde el panel.
-- Solo los admins pueden ver esta tabla: los clientes validan un código escribiéndolo (función validar_codigo).
create table if not exists public.codigos_promo (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique check (codigo ~ '^[A-Z0-9_-]{3,30}$'),
  tipo          text not null check (tipo in ('porcentaje', 'monto')),     -- % de descuento o monto fijo en pesos
  valor         integer not null check (valor > 0),
  compra_minima integer not null default 0 check (compra_minima >= 0),    -- el pedido tiene que llegar a este subtotal
  vence_en      timestamptz,                                              -- null = no vence
  max_usos      integer check (max_usos is null or max_usos > 0),         -- null = sin tope de usos
  activo        boolean not null default true,
  creado_en     timestamptz not null default now(),
  creado_por    text default lower(coalesce(auth.jwt() ->> 'email', '')),
  check (tipo <> 'porcentaje' or valor <= 100)
);

-- Descuento y código usados en cada pedido (el total del pedido ya es el final, con descuento)
alter table public.pedidos add column if not exists codigo_promo text;
alter table public.pedidos add column if not exists descuento integer not null default 0 check (descuento >= 0);
create index if not exists pedidos_codigo_promo_idx on public.pedidos (codigo_promo) where codigo_promo is not null;

-- Códigos BMD-#### y PRM-####: los asigna la base (el navegador no puede elegirlos)
create or replace function public.pedido_antes_de_insertar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.codigo := 'BMD-' || lpad(nextval('public.pedidos_codigo_seq')::text, 4, '0');
  return new;
end;
$$;

create or replace function public.premio_antes_de_insertar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.codigo := 'PRM-' || lpad(nextval('public.premios_codigo_seq')::text, 4, '0');
  return new;
end;
$$;

drop trigger if exists pedido_antes_de_insertar on public.pedidos;
create trigger pedido_antes_de_insertar
  before insert on public.pedidos
  for each row execute function public.pedido_antes_de_insertar();

drop trigger if exists premio_antes_de_insertar on public.premios;
create trigger premio_antes_de_insertar
  before insert on public.premios
  for each row execute function public.premio_antes_de_insertar();


-- 4) Motor de sellos (funciones INTERNAS: no se pueden llamar desde la web) -----------

-- Suma 1 sello a la tarjeta activa del cliente. Crea los premios que correspondan y,
-- si la tarjeta se completa, la cierra y abre una nueva (el historial queda guardado).
create or replace function public.sumar_sello_interno(
  p_cliente uuid, p_motivo text, p_pedido uuid, p_admin text, p_nota text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg      public.fidelidad_config%rowtype;
  t        public.tarjetas%rowtype;
  nuevo    integer;
  se_completo boolean := false;
  premios_nuevos text[] := '{}';
  pr       jsonb;
  cod      text;
begin
  select * into cfg from public.fidelidad_config where id = 1;

  -- Bloquea al cliente mientras se suma el sello, para que dos cambios a la vez no se pisen
  perform 1 from public.perfiles where id = p_cliente for update;
  if not found then
    raise exception 'cliente no encontrado';
  end if;

  select * into t from public.tarjetas where cliente_id = p_cliente and not completa;
  if not found then
    insert into public.tarjetas (cliente_id, numero)
    values (p_cliente, coalesce((select max(numero) from public.tarjetas where cliente_id = p_cliente), 0) + 1)
    returning * into t;
  end if;

  nuevo := t.sellos + 1;
  update public.tarjetas set sellos = nuevo where id = t.id;

  insert into public.movimientos_sellos (cliente_id, tarjeta_id, delta, motivo, pedido_id, nota, admin_email)
  values (p_cliente, t.id, 1, p_motivo, p_pedido, p_nota, p_admin);

  -- ¿Hay premio en este sello?
  for pr in select value from jsonb_array_elements(cfg.premios) where (value ->> 'sello')::int = nuevo loop
    insert into public.premios (cliente_id, tarjeta_id, sello, premio)
    values (p_cliente, t.id, nuevo, pr ->> 'premio')
    returning codigo into cod;
    premios_nuevos := premios_nuevos || cod;
  end loop;

  -- ¿Se completó la tarjeta? Se cierra y arranca una nueva en cero.
  if nuevo >= cfg.cantidad_sellos then
    update public.tarjetas set completa = true, completada_en = now() where id = t.id;
    insert into public.tarjetas (cliente_id, numero) values (p_cliente, t.numero + 1);
    se_completo := true;
  end if;

  return jsonb_build_object('tarjeta', t.numero, 'sellos', case when se_completo then 0 else nuevo end,
                            'tarjeta_completada', se_completo, 'premios_nuevos', to_jsonb(premios_nuevos));
end;
$$;

-- Resta 1 sello de la tarjeta ACTIVA (nunca baja de 0 ni toca tarjetas ya completadas).
-- Si ese sello había dado un premio que todavía está "disponible", lo deshace.
create or replace function public.restar_sello_interno(p_cliente uuid, p_admin text, p_nota text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.tarjetas%rowtype;
begin
  perform 1 from public.perfiles where id = p_cliente for update;
  if not found then
    raise exception 'cliente no encontrado';
  end if;

  select * into t from public.tarjetas where cliente_id = p_cliente and not completa;
  if not found or t.sellos = 0 then
    return false;
  end if;

  delete from public.premios where tarjeta_id = t.id and sello = t.sellos and estado = 'disponible';
  update public.tarjetas set sellos = t.sellos - 1 where id = t.id;
  insert into public.movimientos_sellos (cliente_id, tarjeta_id, delta, motivo, nota, admin_email)
  values (p_cliente, t.id, -1, 'ajuste_admin', p_nota, p_admin);
  return true;
end;
$$;

-- Sello de bienvenida: se da UNA vez, cuando el email queda confirmado (o al instante con Google).
-- Si en ese momento el sello de bienvenida está apagado en la configuración, no se da nunca.
create or replace function public.otorgar_bienvenida(p_cliente uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ok     boolean;
  quiere boolean;
begin
  update public.perfiles set bienvenida_otorgada = true
  where id = p_cliente and not bienvenida_otorgada
  returning true into ok;
  if ok is not true then
    return;
  end if;
  select sello_bienvenida into quiere from public.fidelidad_config where id = 1;
  if quiere then
    perform public.sumar_sello_interno(p_cliente, 'bienvenida', null, null, 'Sello de bienvenida');
  end if;
end;
$$;

revoke all on function public.sumar_sello_interno(uuid, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.restar_sello_interno(uuid, text, text) from public, anon, authenticated;
revoke all on function public.otorgar_bienvenida(uuid) from public, anon, authenticated;


-- 5) Alta de usuarios: crear el perfil y dar la bienvenida --------------------------
create or replace function public.usuario_nuevo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_nombre text;
  v_wa     text;
begin
  -- Email/contraseña manda "nombre" y "whatsapp"; Google manda "full_name".
  v_nombre := left(nullif(btrim(coalesce(meta ->> 'nombre', meta ->> 'full_name', meta ->> 'name', '')), ''), 80);
  if v_nombre is not null and char_length(v_nombre) < 2 then v_nombre := null; end if;
  v_wa := nullif(btrim(coalesce(meta ->> 'whatsapp', '')), '');
  if v_wa is not null and v_wa !~ '^[0-9+() .-]{8,20}$' then v_wa := null; end if;

  insert into public.perfiles (id, email, nombre, whatsapp, acepto_privacidad_en)
  values (new.id, lower(coalesce(new.email, '')), v_nombre, v_wa,
          case when meta ->> 'acepto_privacidad' = 'true' then now() end)
  on conflict (id) do nothing;

  if new.email_confirmed_at is not null then
    perform public.otorgar_bienvenida(new.id);
  end if;
  return new;
end;
$$;

create or replace function public.usuario_confirmado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email_confirmed_at is not null then
    perform public.otorgar_bienvenida(new.id);
  end if;
  return new;
end;
$$;

revoke all on function public.usuario_nuevo() from public, anon, authenticated;
revoke all on function public.usuario_confirmado() from public, anon, authenticated;

drop trigger if exists usuario_nuevo on auth.users;
create trigger usuario_nuevo
  after insert on auth.users
  for each row execute function public.usuario_nuevo();

drop trigger if exists usuario_confirmado on auth.users;
create trigger usuario_confirmado
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.usuario_confirmado();

-- Usuarios que YA existían (por ejemplo Fran y Abril): se les crea el perfil, sin sello de bienvenida.
insert into public.perfiles (id, email, bienvenida_otorgada)
select u.id, lower(coalesce(u.email, '')), true
from auth.users u
on conflict (id) do nothing;


-- 6) Funciones que usa la web -------------------------------------------------------
-- Todas verifican adentro quién llama. Las de admin devuelven error si no sos admin.

-- Cliente: completar o corregir su nombre y WhatsApp (también registra que vio el aviso de privacidad)
create or replace function public.completar_perfil(p_nombre text, p_whatsapp text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n text := btrim(coalesce(p_nombre, ''));
  w text := btrim(coalesce(p_whatsapp, ''));
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  if char_length(n) not between 2 and 80 then
    raise exception 'El nombre tiene que tener entre 2 y 80 letras.';
  end if;
  if w !~ '^[0-9+() .-]{8,20}$' or char_length(regexp_replace(w, '\D', '', 'g')) not between 8 and 15 then
    raise exception 'Revisá el WhatsApp: usá solo números, con código de área.';
  end if;
  update public.perfiles
     set nombre = n, whatsapp = w, acepto_privacidad_en = coalesce(acepto_privacidad_en, now())
   where id = auth.uid();
end;
$$;

-- Admin: entregar un pedido. Si el total llega a la compra mínima, suma 1 sello (una sola vez).
create or replace function public.entregar_pedido(p_pedido uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ped     public.pedidos%rowtype;
  cfg     public.fidelidad_config%rowtype;
  mail    text := lower(coalesce(auth.jwt() ->> 'email', ''));
  res     jsonb := null;
  motivo  text;
begin
  if not public.es_admin() then
    raise exception 'sin permiso';
  end if;
  select * into cfg from public.fidelidad_config where id = 1;
  select * into ped from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception 'pedido no encontrado';
  end if;
  if ped.estado <> 'pendiente' then
    raise exception 'El pedido ya estaba %', ped.estado;
  end if;

  update public.pedidos
     set estado = 'entregado', entregado_en = now(), atendido_por = mail
   where id = ped.id;

  if ped.cliente_id is null then
    motivo := 'sin_cuenta';
  elsif ped.sello_otorgado then
    motivo := 'sello_ya_sumado';          -- ya se sumó al marcar el pago: no se duplica
  elsif ped.total < cfg.compra_minima then
    motivo := 'compra_menor_al_minimo';
  else
    res := public.sumar_sello_interno(ped.cliente_id, 'pedido', ped.id, mail, ped.codigo);
    update public.pedidos set sello_otorgado = true where id = ped.id;
    motivo := 'sello_sumado';
  end if;

  return jsonb_build_object('codigo', ped.codigo, 'resultado', motivo, 'tarjeta', res);
end;
$$;

-- Admin: marcar un pedido como señado o pagado completo. Si el cliente tiene cuenta, el total llega a la
-- compra mínima y el pedido todavía no sumó sello, se le suma 1 (una sola vez por pedido).
create or replace function public.marcar_pago(p_pedido uuid, p_estado text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ped     public.pedidos%rowtype;
  cfg     public.fidelidad_config%rowtype;
  mail    text := lower(coalesce(auth.jwt() ->> 'email', ''));
  res     jsonb := null;
  motivo  text;
begin
  if not public.es_admin() then
    raise exception 'sin permiso';
  end if;
  if p_estado is null or p_estado not in ('senado', 'pagado') then
    raise exception 'estado de pago inválido';
  end if;
  select * into cfg from public.fidelidad_config where id = 1;
  select * into ped from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception 'pedido no encontrado';
  end if;
  if ped.estado <> 'pendiente' then
    raise exception 'El pedido ya estaba %', ped.estado;
  end if;
  if ped.pago_estado = 'pagado' then
    raise exception 'El pedido ya figura como pagado completo';
  end if;
  if ped.pago_estado = p_estado then
    raise exception 'El pedido ya figura como señado';
  end if;

  update public.pedidos set pago_estado = p_estado, pago_marcado_en = now() where id = ped.id;

  if ped.cliente_id is null then
    motivo := 'sin_cuenta';
  elsif ped.sello_otorgado then
    motivo := 'sello_ya_sumado';
  elsif ped.total < cfg.compra_minima then
    motivo := 'compra_menor_al_minimo';
  else
    res := public.sumar_sello_interno(ped.cliente_id, 'pedido', ped.id, mail, ped.codigo);
    update public.pedidos set sello_otorgado = true where id = ped.id;
    motivo := 'sello_sumado';
  end if;

  return jsonb_build_object('codigo', ped.codigo, 'pago', p_estado, 'resultado', motivo, 'tarjeta', res);
end;
$$;

-- Evalúa un código promocional para una cuenta y un subtotal. Función INTERNA (la web usa validar_codigo y crear_pedido).
create or replace function public.evaluar_codigo(p_uid uuid, p_codigo text, p_subtotal integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c      public.codigos_promo%rowtype;
  v_cod  text := upper(btrim(coalesce(p_codigo, '')));
  v_desc integer;
  v_usos integer;
begin
  if v_cod = '' then
    return jsonb_build_object('ok', false, 'mensaje', 'Escribí tu código.');
  end if;
  select * into c from public.codigos_promo where codigo = v_cod;
  if not found or not c.activo then
    return jsonb_build_object('ok', false, 'mensaje', 'Ese código no existe o ya no está activo.');
  end if;
  if c.vence_en is not null and c.vence_en <= now() then
    return jsonb_build_object('ok', false, 'mensaje', 'Ese código ya venció.');
  end if;
  if exists (select 1 from public.pedidos
              where cliente_id = p_uid and codigo_promo = c.codigo and estado <> 'cancelado') then
    return jsonb_build_object('ok', false, 'mensaje', 'Ya usaste este código en otro pedido.');
  end if;
  if c.max_usos is not null then
    select count(*) into v_usos from public.pedidos where codigo_promo = c.codigo and estado <> 'cancelado';
    if v_usos >= c.max_usos then
      return jsonb_build_object('ok', false, 'mensaje', 'Este código ya alcanzó su cantidad máxima de usos.');
    end if;
  end if;
  if coalesce(p_subtotal, 0) < c.compra_minima then
    return jsonb_build_object('ok', false, 'mensaje', 'Este código sirve para pedidos de al menos $' || c.compra_minima || '.');
  end if;

  v_desc := case c.tipo
              when 'porcentaje' then floor(p_subtotal * c.valor / 100.0)::integer
              else least(c.valor, p_subtotal)
            end;
  return jsonb_build_object('ok', true, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor,
                            'compra_minima', c.compra_minima, 'descuento', v_desc);
end;
$$;

-- Cliente: ¿este código sirve para mi pedido? (solo con sesión iniciada; no cambia nada)
create or replace function public.validar_codigo(p_codigo text, p_subtotal integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'mensaje', 'Ingresá a tu cuenta para usar un código.');
  end if;
  return public.evaluar_codigo(auth.uid(), p_codigo, p_subtotal);
end;
$$;

-- Cliente con cuenta: crea su pedido. Aplica el código promocional (si lo hay), calcula el total final y
-- usa los premios elegidos (quedan canjeados y atados al pedido). Todo en un solo paso, validado por la base.
create or replace function public.crear_pedido(
  p_detalle text, p_subtotal integer, p_codigo text default null, p_premios uuid[] default '{}'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_detalle text := btrim(coalesce(p_detalle, ''));
  v_desc    integer := 0;
  v_cod     text := null;
  v_total   integer;
  v_ev      jsonb;
  v_ids     uuid[];
  v_n       integer;
  v_ped     public.pedidos%rowtype;
begin
  if v_uid is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;
  perform 1 from public.perfiles where id = v_uid;
  if not found then
    raise exception 'No encontramos tu cuenta.';
  end if;
  if char_length(v_detalle) < 1 or char_length(v_detalle) > 4000 then
    raise exception 'El pedido no es válido.';
  end if;
  if p_subtotal is null or p_subtotal < 0 or p_subtotal > 10000000 then
    raise exception 'El pedido no es válido.';
  end if;

  if btrim(coalesce(p_codigo, '')) <> '' then
    -- Un solo pedido a la vez por código, para que el tope de usos no se pase por pedidos simultáneos
    perform pg_advisory_xact_lock(hashtext('promo:' || upper(btrim(p_codigo))));
    v_ev := public.evaluar_codigo(v_uid, p_codigo, p_subtotal);
    if not (v_ev ->> 'ok')::boolean then
      raise exception '%', v_ev ->> 'mensaje';
    end if;
    v_desc := (v_ev ->> 'descuento')::integer;
    v_cod  := v_ev ->> 'codigo';
  end if;
  v_total := p_subtotal - v_desc;

  v_ids := coalesce((select array_agg(distinct x) from unnest(coalesce(p_premios, '{}'::uuid[])) as x), '{}'::uuid[]);
  if cardinality(v_ids) > 0 then
    select count(*) into v_n from (
      select id from public.premios
       where id = any (v_ids) and cliente_id = v_uid and estado = 'disponible'
       for update
    ) s;
    if v_n <> cardinality(v_ids) then
      raise exception 'Alguno de los premios ya no está disponible.';
    end if;
  end if;

  insert into public.pedidos (cliente_id, detalle, total, codigo_promo, descuento)
  values (v_uid, v_detalle, v_total, v_cod, v_desc)
  returning * into v_ped;

  if cardinality(v_ids) > 0 then
    update public.premios
       set estado = 'canjeado', canjeado_en = now(), canjeado_por = 'pedido ' || v_ped.codigo, pedido_id = v_ped.id
     where id = any (v_ids);
  end if;

  return jsonb_build_object('codigo', v_ped.codigo, 'total', v_ped.total, 'descuento', v_desc,
                            'premios', cardinality(v_ids));
end;
$$;

-- Admin: cancelar un pedido pendiente (no suma sello)
create or replace function public.cancelar_pedido(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then
    raise exception 'sin permiso';
  end if;
  update public.pedidos
     set estado = 'cancelado', atendido_por = lower(coalesce(auth.jwt() ->> 'email', ''))
   where id = p_pedido and estado = 'pendiente';
  if not found then
    raise exception 'El pedido no existe o ya no estaba pendiente';
  end if;
  -- Si el pedido usaba premios, vuelven a quedar disponibles (y el código promocional vuelve a poder usarse)
  update public.premios
     set estado = 'disponible', canjeado_en = null, canjeado_por = null, pedido_id = null
   where pedido_id = p_pedido and estado = 'canjeado';
end;
$$;

-- Admin: sumar o restar sellos a mano (por ejemplo, pedidos que entraron directo por WhatsApp)
create or replace function public.ajustar_sellos(p_cliente uuid, p_delta integer, p_nota text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
  nota text := left(nullif(btrim(coalesce(p_nota, '')), ''), 200);
  i    integer;
  hechos integer := 0;
  res  jsonb;
  premios_nuevos jsonb := '[]'::jsonb;
  t    public.tarjetas%rowtype;
begin
  if not public.es_admin() then
    raise exception 'sin permiso';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 20 then
    raise exception 'La cantidad de sellos tiene que ser entre 1 y 20 (sumar) o -1 y -20 (restar).';
  end if;

  if p_delta > 0 then
    for i in 1..p_delta loop
      res := public.sumar_sello_interno(p_cliente, 'ajuste_admin', null, mail, nota);
      hechos := hechos + 1;
      premios_nuevos := premios_nuevos || (res -> 'premios_nuevos');
    end loop;
  else
    for i in 1..(-p_delta) loop
      exit when not public.restar_sello_interno(p_cliente, mail, nota);
      hechos := hechos + 1;
    end loop;
  end if;

  select * into t from public.tarjetas where cliente_id = p_cliente and not completa;
  return jsonb_build_object('movimientos', hechos, 'sellos_actuales', coalesce(t.sellos, 0),
                            'tarjeta', t.numero, 'premios_nuevos', premios_nuevos);
end;
$$;

-- Admin: marcar un premio como canjeado
create or replace function public.canjear_premio(p_premio uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then
    raise exception 'sin permiso';
  end if;
  update public.premios
     set estado = 'canjeado', canjeado_en = now(), canjeado_por = lower(coalesce(auth.jwt() ->> 'email', ''))
   where id = p_premio and estado = 'disponible';
  if not found then
    raise exception 'El premio no existe o ya estaba canjeado';
  end if;
end;
$$;

-- Admin: buscar clientes por nombre, email o WhatsApp.
-- Con el texto vacío devuelve todos los clientes (los más recientes primero, hasta 100).
create or replace function public.buscar_clientes(p_texto text)
returns table (
  id uuid, nombre text, email text, whatsapp text,
  sellos integer, tarjeta integer, premios_disponibles bigint, tarjetas_completas bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q       text := btrim(coalesce(p_texto, ''));
  patron  text;
  digitos text;
begin
  if not public.es_admin() then
    raise exception 'sin permiso';
  end if;
  if char_length(q) = 1 then
    return;            -- un solo carácter es muy poco para buscar
  end if;
  patron  := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  digitos := regexp_replace(q, '\D', '', 'g');

  return query
    select p.id, p.nombre, p.email, p.whatsapp,
           coalesce(ta.sellos, 0), ta.numero,
           (select count(*) from public.premios pr where pr.cliente_id = p.id and pr.estado = 'disponible'),
           (select count(*) from public.tarjetas tc where tc.cliente_id = p.id and tc.completa)
      from public.perfiles p
      left join public.tarjetas ta on ta.cliente_id = p.id and not ta.completa
     where q = ''
        or p.nombre   ilike patron
        or p.email    ilike patron
        or p.whatsapp ilike patron
        or (char_length(digitos) >= 4 and regexp_replace(coalesce(p.whatsapp, ''), '\D', '', 'g') like '%' || digitos || '%')
     order by (case when q = '' then p.creado_en end) desc nulls last, p.nombre nulls last, p.email
     limit 100;
end;
$$;

-- Admin: borrar la cuenta de un cliente (la pidió él/ella). Se borran su perfil, tarjeta, sellos
-- y premios; sus pedidos quedan guardados pero anónimos (cliente_id queda en null).
-- No deja borrar cuentas de admin ni la propia. Corre como dueño de la base: por eso hace
-- falta que SOLO la pueda ejecutar un admin (se comprueba acá adentro).
create or replace function public.borrar_cliente(p_cliente uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  mail text;
begin
  if not public.es_admin() then
    raise exception 'sin permiso';
  end if;
  if p_cliente is null then
    raise exception 'Falta indicar el cliente.';
  end if;
  if p_cliente = auth.uid() then
    raise exception 'No podés borrar tu propia cuenta desde acá.';
  end if;
  select lower(u.email) into mail from auth.users u where u.id = p_cliente;
  if not found then
    raise exception 'No encontramos esa cuenta (quizás ya se borró).';
  end if;
  if exists (select 1 from public.admins a where a.email = mail) then
    raise exception 'Esa cuenta es de un admin: no se puede borrar desde acá.';
  end if;
  delete from auth.users where id = p_cliente;
  return jsonb_build_object('borrado', true);
end;
$$;

revoke all on function public.borrar_cliente(uuid) from public, anon;
grant execute on function public.borrar_cliente(uuid) to authenticated;

revoke all on function public.completar_perfil(text, text) from public, anon;
revoke all on function public.entregar_pedido(uuid) from public, anon;
revoke all on function public.marcar_pago(uuid, text) from public, anon;
revoke all on function public.evaluar_codigo(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.validar_codigo(text, integer) from public, anon;
revoke all on function public.crear_pedido(text, integer, text, uuid[]) from public, anon;
revoke all on function public.cancelar_pedido(uuid) from public, anon;
revoke all on function public.ajustar_sellos(uuid, integer, text) from public, anon;
revoke all on function public.canjear_premio(uuid) from public, anon;
revoke all on function public.buscar_clientes(text) from public, anon;
grant execute on function public.completar_perfil(text, text) to authenticated;
grant execute on function public.entregar_pedido(uuid) to authenticated;
grant execute on function public.marcar_pago(uuid, text) to authenticated;
grant execute on function public.validar_codigo(text, integer) to authenticated;
grant execute on function public.crear_pedido(text, integer, text, uuid[]) to authenticated;
grant execute on function public.cancelar_pedido(uuid) to authenticated;
grant execute on function public.ajustar_sellos(uuid, integer, text) to authenticated;
grant execute on function public.canjear_premio(uuid) to authenticated;
grant execute on function public.buscar_clientes(text) to authenticated;


-- 7) Seguridad (Row Level Security) ------------------------------------------------
alter table public.fidelidad_config   enable row level security;
alter table public.perfiles           enable row level security;
alter table public.pedidos            enable row level security;
alter table public.tarjetas           enable row level security;
alter table public.movimientos_sellos enable row level security;
alter table public.premios            enable row level security;
alter table public.codigos_promo      enable row level security;

drop policy if exists "config: todos leen"            on public.fidelidad_config;
drop policy if exists "config: solo admins modifican" on public.fidelidad_config;
drop policy if exists "perfiles: cada uno el suyo"    on public.perfiles;
drop policy if exists "perfiles: admins ven todo"     on public.perfiles;
drop policy if exists "pedidos: cada uno los suyos"   on public.pedidos;
drop policy if exists "pedidos: admins ven todo"      on public.pedidos;
drop policy if exists "pedidos: crear el propio"      on public.pedidos;
drop policy if exists "tarjetas: cada uno las suyas"  on public.tarjetas;
drop policy if exists "tarjetas: admins ven todo"     on public.tarjetas;
drop policy if exists "movimientos: cada uno los suyos" on public.movimientos_sellos;
drop policy if exists "movimientos: admins ven todo"  on public.movimientos_sellos;
drop policy if exists "premios: cada uno los suyos"   on public.premios;
drop policy if exists "premios: admins ven todo"      on public.premios;
drop policy if exists "promos: solo admins"           on public.codigos_promo;

-- Configuración: la lee cualquiera (la tarjeta del cliente necesita saber cuántos sellos hay),
-- la modifican solo los admins.
create policy "config: todos leen" on public.fidelidad_config
  for select to anon, authenticated using (true);
create policy "config: solo admins modifican" on public.fidelidad_config
  for update to authenticated using (public.es_admin()) with check (public.es_admin());

-- Cada cliente ve SOLO lo suyo; los admins ven todo.
create policy "perfiles: cada uno el suyo" on public.perfiles
  for select to authenticated using (id = auth.uid());
create policy "perfiles: admins ven todo" on public.perfiles
  for select to authenticated using (public.es_admin());

create policy "pedidos: cada uno los suyos" on public.pedidos
  for select to authenticated using (cliente_id = auth.uid());
create policy "pedidos: admins ven todo" on public.pedidos
  for select to authenticated using (public.es_admin());
-- Un cliente solo puede crear pedidos a su nombre (el estado y el código los pone la base)
create policy "pedidos: crear el propio" on public.pedidos
  for insert to authenticated with check (cliente_id = auth.uid());

create policy "tarjetas: cada uno las suyas" on public.tarjetas
  for select to authenticated using (cliente_id = auth.uid());
create policy "tarjetas: admins ven todo" on public.tarjetas
  for select to authenticated using (public.es_admin());

create policy "movimientos: cada uno los suyos" on public.movimientos_sellos
  for select to authenticated using (cliente_id = auth.uid());
create policy "movimientos: admins ven todo" on public.movimientos_sellos
  for select to authenticated using (public.es_admin());

create policy "premios: cada uno los suyos" on public.premios
  for select to authenticated using (cliente_id = auth.uid());
create policy "premios: admins ven todo" on public.premios
  for select to authenticated using (public.es_admin());

-- Los códigos promocionales los ve y los maneja solo el equipo (el cliente los prueba con validar_codigo)
create policy "promos: solo admins" on public.codigos_promo
  for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- Permisos de tabla (además de las reglas): lo mínimo indispensable.
revoke all on public.fidelidad_config, public.perfiles, public.pedidos, public.tarjetas,
              public.movimientos_sellos, public.premios, public.codigos_promo from anon, authenticated;

grant select on public.fidelidad_config to anon, authenticated;
grant update (cantidad_sellos, compra_minima, sello_bienvenida, premios) on public.fidelidad_config to authenticated;

grant select on public.perfiles, public.tarjetas, public.movimientos_sellos, public.premios to authenticated;
grant select on public.pedidos to authenticated;
grant select, insert, update, delete on public.codigos_promo to authenticated;   -- limitado por la regla de arriba: solo admins
grant insert (cliente_id, detalle, total) on public.pedidos to authenticated;   -- solo estas 3 columnas
