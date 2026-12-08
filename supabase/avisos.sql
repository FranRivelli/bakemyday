-- ============================================================================
-- Bake My Day · Avisos por mail (pedido nuevo y cuenta nueva)
-- ----------------------------------------------------------------------------
-- Cómo usarlo: pegá TODO este archivo en Supabase → SQL Editor → Run.
-- Se puede correr varias veces sin problema. Va DESPUÉS de schema.sql y fidelidad.sql.
--
-- Qué hace:
--  1) Guarda en la base los pedidos de quienes NO tienen cuenta (hasta ahora solo se guardaban
--     los de clientes con cuenta), para poder avisar de todos.
--  2) Cada vez que entra un pedido, o alguien confirma una cuenta nueva, la base manda un mail
--     a las direcciones que vos configures, usando Brevo (el mismo servicio de los mails de la web).
--  3) Si el envío falla, NUNCA se cae el pedido ni el alta de cuenta: solo no sale el mail.
--
-- La clave de Brevo y los mails se cargan con el paso 2 de SUPABASE.md ("Avisos por mail"),
-- directamente en Supabase. No van en este archivo ni en el repositorio.
-- ============================================================================


-- 1) Extensión que permite a la base hacer llamadas a internet (la usa Supabase para los webhooks)
create extension if not exists pg_net;


-- 2) Configuración de los avisos (una sola fila). Nadie desde la web puede leerla ni cambiarla:
--    la clave de Brevo queda guardada solo adentro de la base.
create table if not exists public.avisos_config (
  id               integer primary key default 1 check (id = 1),
  activo           boolean not null default true,
  brevo_api_key    text,
  remitente_email  text,
  remitente_nombre text not null default 'Bake My Day',
  destinatarios    text[] not null default '{}',
  admin_url        text not null default 'https://bakemyday-cba.vercel.app/admin/'
);
insert into public.avisos_config (id) values (1) on conflict (id) do nothing;

alter table public.avisos_config enable row level security;
revoke all on table public.avisos_config from public, anon, authenticated;


-- 3) Funciones internas ----------------------------------------------------------------

-- Escapa texto para meterlo en un mail HTML (lo que escribe el cliente nunca se interpreta como HTML)
create or replace function public.aviso_html(t text)
returns text
language sql
immutable
as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
$$;

-- Manda un mail con Brevo a los destinatarios configurados. Nunca lanza error.
create or replace function public.enviar_aviso(p_asunto text, p_html text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c    public.avisos_config%rowtype;
  para jsonb;
begin
  select * into c from public.avisos_config where id = 1;
  if not found or not c.activo
     or coalesce(btrim(c.brevo_api_key), '') = ''
     or coalesce(btrim(c.remitente_email), '') = ''
     or coalesce(array_length(c.destinatarios, 1), 0) = 0 then
    return;   -- avisos todavía sin configurar o apagados
  end if;

  select jsonb_agg(jsonb_build_object('email', btrim(d))) into para
  from unnest(c.destinatarios) as d
  where btrim(d) <> '';
  if para is null then return; end if;

  perform net.http_post(
    url     := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object(
                 'api-key', btrim(c.brevo_api_key),
                 'content-type', 'application/json',
                 'accept', 'application/json'),
    body    := jsonb_build_object(
                 'sender', jsonb_build_object('name', c.remitente_nombre, 'email', btrim(c.remitente_email)),
                 'to', para,
                 'subject', left(p_asunto, 200),
                 'htmlContent', p_html)
  );
exception when others then
  raise warning 'aviso por mail: %', sqlerrm;
end;
$$;

-- Aviso: pedido nuevo
create or replace function public.aviso_pedido_nuevo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p      public.perfiles%rowtype;
  quien  text;
  v_admin text;
begin
  begin
    if new.cliente_id is not null then
      select * into p from public.perfiles where id = new.cliente_id;
    end if;
    if p.id is not null then
      quien := coalesce(p.nombre, '(sin nombre)') || ' · ' || p.email || coalesce(' · WhatsApp ' || p.whatsapp, '');
    else
      quien := 'Sin cuenta (pidió como invitado/a)';
    end if;
    select admin_url into v_admin from public.avisos_config where id = 1;

    perform public.enviar_aviso(
      'Nuevo pedido ' || new.codigo || ' · $' || new.total,
      '<div style="font-family:Arial,sans-serif;color:#2b1b0f;max-width:560px">'
      || '<h2 style="margin:0 0 6px">Nuevo pedido ' || public.aviso_html(new.codigo) || '</h2>'
      || '<p style="margin:0 0 14px;color:#6b5646">Total de productos: <b>$' || new.total || '</b></p>'
      || '<p style="margin:0 0 6px"><b>Cliente:</b> ' || public.aviso_html(quien) || '</p>'
      || '<pre style="white-space:pre-wrap;font-family:inherit;background:#faf3e6;border-radius:8px;padding:12px;margin:12px 0">'
      || public.aviso_html(new.detalle) || '</pre>'
      || '<p style="margin:0 0 14px">El cliente recibe el mensaje por WhatsApp; confirmalo desde ahí.</p>'
      || '<p style="margin:0"><a href="' || public.aviso_html(coalesce(v_admin, '')) || '">Abrir el panel</a></p>'
      || '</div>'
    );
  exception when others then
    raise warning 'aviso de pedido: %', sqlerrm;
  end;
  return new;
end;
$$;

-- Aviso: cuenta nueva (cuando el email queda confirmado, o al instante con Google)
create or replace function public.aviso_cuenta_nueva()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin text;
begin
  begin
    select admin_url into v_admin from public.avisos_config where id = 1;
    perform public.enviar_aviso(
      'Cuenta nueva: ' || coalesce(new.nombre, new.email),
      '<div style="font-family:Arial,sans-serif;color:#2b1b0f;max-width:560px">'
      || '<h2 style="margin:0 0 10px">Se creó una cuenta nueva</h2>'
      || '<p style="margin:0 0 4px"><b>Nombre:</b> ' || public.aviso_html(coalesce(new.nombre, '(sin nombre)')) || '</p>'
      || '<p style="margin:0 0 4px"><b>Email:</b> ' || public.aviso_html(new.email) || '</p>'
      || '<p style="margin:0 0 14px"><b>WhatsApp:</b> ' || public.aviso_html(coalesce(new.whatsapp, '(no cargado)')) || '</p>'
      || '<p style="margin:0"><a href="' || public.aviso_html(coalesce(v_admin, '')) || '">Abrir el panel</a></p>'
      || '</div>'
    );
  exception when others then
    raise warning 'aviso de cuenta nueva: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.aviso_html(text)         from public, anon, authenticated;
revoke all on function public.enviar_aviso(text, text) from public, anon, authenticated;
revoke all on function public.aviso_pedido_nuevo()      from public, anon, authenticated;
revoke all on function public.aviso_cuenta_nueva()      from public, anon, authenticated;

drop trigger if exists aviso_pedido_nuevo on public.pedidos;
create trigger aviso_pedido_nuevo
  after insert on public.pedidos
  for each row execute function public.aviso_pedido_nuevo();

-- El sello de bienvenida se marca una sola vez, justo cuando la cuenta queda confirmada.
drop trigger if exists aviso_cuenta_nueva on public.perfiles;
create trigger aviso_cuenta_nueva
  after update of bienvenida_otorgada on public.perfiles
  for each row
  when (old.bienvenida_otorgada = false and new.bienvenida_otorgada = true)
  execute function public.aviso_cuenta_nueva();


-- 4) Pedidos de quienes NO tienen cuenta ------------------------------------------------
-- La web llama a esta función (sin sesión) cuando alguien pide como invitado. Guarda el pedido sin cliente
-- y devuelve su código. Se limita a 30 pedidos por hora en total para que nadie pueda llenar la base ni los mails.
create or replace function public.registrar_pedido_invitado(p_detalle text, p_total integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_detalle text := btrim(coalesce(p_detalle, ''));
  v_codigo  text;
begin
  if char_length(v_detalle) < 1 or char_length(v_detalle) > 4000 then
    raise exception 'pedido inválido';
  end if;
  if p_total is null or p_total < 0 or p_total > 10000000 then
    raise exception 'pedido inválido';
  end if;
  if (select count(*) from public.pedidos
       where cliente_id is null and creado_en > now() - interval '1 hour') >= 30 then
    raise exception 'demasiados pedidos seguidos';
  end if;

  insert into public.pedidos (cliente_id, detalle, total)
  values (null, v_detalle, p_total)
  returning codigo into v_codigo;
  return v_codigo;
end;
$$;

revoke all on function public.registrar_pedido_invitado(text, integer) from public;
grant execute on function public.registrar_pedido_invitado(text, integer) to anon, authenticated;


-- 5) Prueba: manda un mail de ejemplo a los destinatarios (se corre a mano desde el SQL Editor)
create or replace function public.probar_aviso()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.avisos_config%rowtype;
begin
  select * into c from public.avisos_config where id = 1;
  if not found or coalesce(btrim(c.brevo_api_key), '') = '' then
    return 'Falta cargar la clave de Brevo (paso 2 de "Avisos por mail" en SUPABASE.md).';
  end if;
  if coalesce(btrim(c.remitente_email), '') = '' then
    return 'Falta cargar el mail remitente.';
  end if;
  if coalesce(array_length(c.destinatarios, 1), 0) = 0 then
    return 'Faltan los mails que reciben los avisos.';
  end if;
  if not c.activo then
    return 'Los avisos están apagados (activo = false).';
  end if;
  perform public.enviar_aviso('Prueba de avisos · Bake My Day',
    '<p style="font-family:Arial,sans-serif">Si estás leyendo esto, los avisos por mail funcionan. 🎄</p>');
  return 'Listo: se pidió el envío a ' || array_to_string(c.destinatarios, ', ') || '. Revisá la bandeja (y el correo no deseado) en 1 o 2 minutos.';
end;
$$;
revoke all on function public.probar_aviso() from public, anon, authenticated;
