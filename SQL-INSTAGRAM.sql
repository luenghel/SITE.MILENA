-- ═══════════════════════════════════════════════════════════════
-- INSTAGRAM: comentario con palabra clave → mensaje privado solo
-- (sistema propio, con la API oficial de Meta)
-- ═══════════════════════════════════════════════════════════════

create table if not exists public.ig_config (
  id int primary key default 1 check (id = 1),
  modo text not null default 'apagado' check (modo in ('apagado','prueba','activo')),
  usuarios_prueba text[] not null default '{}',
  responder_dm boolean not null default false,
  ig_id text,
  usuario text,
  token_vence timestamptz,
  verify_token text not null default encode(extensions.gen_random_bytes(16), 'hex'),
  webhook_verificado_en timestamptz,
  ultimo_aviso_en timestamptz,
  firma_mala_en timestamptz,
  actualizado_en timestamptz not null default now()
);
insert into public.ig_config (id) values (1) on conflict do nothing;

create table if not exists public.ig_reglas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  palabras text[] not null default '{}',
  mensaje text not null check (char_length(mensaje) <= 1000),
  respuestas_publicas text[] not null default '{}',
  media_id text,
  activa boolean not null default true,
  orden int not null default 100,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table if not exists public.ig_eventos (
  id bigint generated always as identity primary key,
  origen text not null check (origen in ('comentario','mensaje')),
  origen_id text not null unique,
  media_id text,
  autor_id text,
  autor_usuario text,
  texto text,
  regla_id uuid references public.ig_reglas(id) on delete set null,
  regla_nombre text,
  estado text not null default 'recibido'
    check (estado in ('recibido','enviado','error','sin_regla','apagado','repetido')),
  error text,
  publica_ok boolean,
  intentos int not null default 0,
  creado_en timestamptz not null default now(),
  enviado_en timestamptz
);
create index if not exists ig_eventos_fecha on public.ig_eventos (creado_en desc);
create index if not exists ig_eventos_autor on public.ig_eventos (autor_id, regla_id, creado_en desc);
create index if not exists ig_eventos_regla on public.ig_eventos (regla_id);

alter table public.ig_config  enable row level security;
alter table public.ig_reglas  enable row level security;
alter table public.ig_eventos enable row level security;
revoke all on public.ig_config, public.ig_reglas, public.ig_eventos from anon;

drop policy if exists "equipo ve config ig" on public.ig_config;
create policy "equipo ve config ig" on public.ig_config for select to authenticated using (es_equipo());
drop policy if exists "equipo edita config ig" on public.ig_config;
create policy "equipo edita config ig" on public.ig_config for update to authenticated using (es_equipo()) with check (es_equipo());
drop policy if exists "equipo maneja reglas ig" on public.ig_reglas;
create policy "equipo maneja reglas ig" on public.ig_reglas for all to authenticated using (es_equipo()) with check (es_equipo());
drop policy if exists "equipo ve eventos ig" on public.ig_eventos;
create policy "equipo ve eventos ig" on public.ig_eventos for select to authenticated using (es_equipo());

-- Las claves van cifradas en el Vault. Solo las lee la función del servidor:
-- desde el panel se pueden guardar, pero nunca volver a ver.
create or replace function public.ig_guardar_secreto(p_nombre text, p_valor text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_nombre not in ('ig_token','ig_app_secret') then raise exception 'nombre no permitido'; end if;
  select id into v_id from vault.secrets where name = p_nombre;
  if v_id is null then perform vault.create_secret(p_valor, p_nombre);
  else perform vault.update_secret(v_id, p_valor); end if;
end $$;

create or replace function public.ig_leer_secreto(p_nombre text)
returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = p_nombre and p_nombre in ('ig_token','ig_app_secret')
$$;

revoke all on function public.ig_guardar_secreto(text,text) from public, anon, authenticated;
revoke all on function public.ig_leer_secreto(text) from public, anon, authenticated;
grant execute on function public.ig_guardar_secreto(text,text) to service_role;
grant execute on function public.ig_leer_secreto(text) to service_role;

-- Reglas de arranque: las 8 clases + clase general + vivo
insert into public.ig_reglas (nombre, palabras, mensaje, respuestas_publicas, orden)
select r.nombre, r.palabras,
  E'¡Hola! 😊 Acá está tu clase gratuita para ' || r.para || E':\n\nhttps://milenacmm.com/aula/' || r.slug ||
  E'\n\nEstá disponible hasta el 10 de enero.\n\nY agendate: el lunes 4 de enero a las 19:30 Milena hace la clase en vivo, donde va más a fondo.',
  array['¡Listo! Te mandé la clase por mensaje 💌','Ya te escribí por privado, fijate en tus mensajes 😊','¡Te la envié! Si no la ves, mirá en solicitudes de mensajes 🙌'],
  r.orden
from (values
  ('Nutricionistas', array['NUTRI','NUTRICION','NUTRICIONISTA'], 'nutricionistas','nutricionista',10),
  ('Contadoras', array['CONTA','CONTADORA','CONTABILIDAD'], 'contadoras','contadora',20),
  ('Abogadas', array['ABOGADA','ABOGADO','ABOGACIA'], 'abogadas','abogada',30),
  ('Psicólogas', array['PSICO','PSICOLOGA','PSICOLOGO','PSICOLOGIA'], 'psicólogas','psicologa',40),
  ('Arquitectas', array['ARQUI','ARQUITECTA','ARQUITECTO','ARQUITECTURA'], 'arquitectas','arquitecta',50),
  ('Estética', array['ESTETICA','ESTETICISTA'], 'profesionales de estética','estetica',60),
  ('Empresas', array['EMPRESA','EMPRESAS','EMPRESARIA'], 'dueñas de empresa con equipo','empresas',70),
  ('Prestadoras de servicio', array['SERVICIO','SERVICIOS','TRAINER','INGE','INGENIERA','ESTUDIANTE'], 'prestadoras de servicio','servicios',80)
) as r(nombre,palabras,para,slug,orden)
where not exists (select 1 from public.ig_reglas);

insert into public.ig_reglas (nombre, palabras, mensaje, respuestas_publicas, orden)
select 'Clase (sin profesión)', array['CLASE','CLASES','METODO'],
  E'¡Hola! 😊 Para recibir tu clase gratuita, elegí tu profesión acá:\n\nhttps://milenacmm.com/c/movimiento-directo\n\nEstá disponible hasta el 10 de enero.\n\nY agendate: el lunes 4 de enero a las 19:30 Milena hace la clase en vivo, donde va más a fondo.',
  array['¡Listo! Te escribí por privado 💌','Ya te mandé el link, fijate en tus mensajes 😊'], 90
where not exists (select 1 from public.ig_reglas where nombre = 'Clase (sin profesión)');

insert into public.ig_reglas (nombre, palabras, mensaje, respuestas_publicas, orden)
select 'Clase en vivo 4/01', array['VIVO','ENVIVO'],
  E'¡Hola! 😊 La clase en vivo con Milena es el lunes 4 de enero a las 19:30.\n\nReservá tu lugar acá:\n\nhttps://milenacmm.com/md/vivo\n\n¡Anotalo en tu agenda!',
  array['¡Listo! Te mandé el link del vivo por mensaje 💌','Ya te escribí por privado, fijate en tus mensajes 😊'], 5
where not exists (select 1 from public.ig_reglas where nombre = 'Clase en vivo 4/01');

select nombre, palabras, activa from public.ig_reglas order by orden;

-- Botón en el mensaje (como ManyChat)
alter table public.ig_reglas
  add column if not exists boton_texto text check (char_length(boton_texto) <= 20),
  add column if not exists boton_url text check (boton_url ~ '^https://');
