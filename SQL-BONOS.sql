-- ═══════════════════════════════════════════════════════════════════
-- BONOS POR FECHA  +  BONO DEL SISTEMA FINANCIERO (LuenYo)
--
-- 1) Bonos por fecha (Admin → Ventas → 🎁 Bonos por fecha):
--    "Si comprás ESTE curso entre tal y tal fecha, te llevás de regalo ESTOS."
--    Cuenta el día en que la persona hizo el pedido (creado_en).
--    No se entrega en cortesías (monto 0) ni en compras de prueba.
--    El regalo queda como una compra pagada con método 'bono'.
--
-- 2) Sistema Financiero: quien tiene el curso "Ecosistema Financiero"
--    (comprado, de regalo por un bono o dado a mano) recibe un email de
--    LuenYo Financiero y entra en app.luenyo.com con el MISMO email y
--    contraseña de esta plataforma.
--
-- Seguro correrlo más de una vez.
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.bonos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  curso_id uuid not null references public.cursos(id) on delete cascade,
  cursos_regalo uuid[] not null default '{}',
  desde timestamptz not null,
  hasta timestamptz not null,
  texto text,
  mostrar boolean not null default true,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
alter table public.bonos enable row level security;
drop policy if exists "Bonos visibles" on public.bonos;
create policy "Bonos visibles" on public.bonos for select using (true);
drop policy if exists "Equipo maneja bonos" on public.bonos;
create policy "Equipo maneja bonos" on public.bonos for all to authenticated using (public.es_equipo()) with check (public.es_equipo());

-- de qué bono salió cada regalo (para contar cuántas personas lo recibieron)
alter table public.compras add column if not exists bono_id uuid references public.bonos(id) on delete set null;

create or replace view public.bonos_resumen as
select b.*,
       (select c.titulo from public.cursos c where c.id = b.curso_id) as curso,
       coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo))
                   from public.cursos c where c.id = any(b.cursos_regalo)), '[]'::jsonb) as regalos,
       case when not b.activo then 'apagado'
            when now() < b.desde then 'programado'
            when now() > b.hasta then 'terminado'
            else 'corriendo' end as estado,
       (select count(distinct x.usuario_id)::int from public.compras x where x.bono_id = b.id) as personas
  from public.bonos b;
revoke all on public.bonos_resumen from anon;
grant select on public.bonos_resumen to authenticated;

-- Entregar los regalos cuando la compra queda pagada
create or replace function public._entregar_bonos()
returns trigger language plpgsql security definer set search_path = public as $$
declare b record; r uuid;
begin
  if new.estado <> 'pagado' then return new; end if;
  if tg_op = 'UPDATE' and old.estado = 'pagado' then return new; end if;
  if coalesce(new.monto_gs, 0) <= 0 then return new; end if;                           -- cortesías no
  if coalesce(new.metodo_pago, '') in ('bono', 'gratis', 'prueba') then return new; end if;
  if new.usuario_id is null then return new; end if;
  for b in select * from public.bonos
            where activo and curso_id = new.curso_id
              and coalesce(new.creado_en, now()) between desde and hasta loop
    foreach r in array b.cursos_regalo loop
      if not exists (select 1 from public.compras x where x.usuario_id = new.usuario_id and x.curso_id = r and x.estado = 'pagado') then
        insert into public.compras (usuario_id, curso_id, monto_gs, estado, metodo_pago, creado_en, pagado_en, bono_id)
        values (new.usuario_id, r, 0, 'pagado', 'bono', now(), now(), b.id);
      end if;
    end loop;
  end loop;
  return new;
end;
$$;
drop trigger if exists trg_entregar_bonos on public.compras;
create trigger trg_entregar_bonos after insert or update of estado on public.compras
  for each row execute function public._entregar_bonos();

-- ─── Sistema Financiero ───
create extension if not exists pg_net with schema extensions;

create table if not exists public.secretos_internos (clave text primary key, valor text not null);
alter table public.secretos_internos enable row level security;   -- nadie la lee desde el sitio
-- la clave se carga aparte (no va en este archivo):
-- insert into public.secretos_internos (clave, valor) values ('financiero_cmm', '…') on conflict (clave) do update set valor = excluded.valor;

create or replace function public._aviso_financiero()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare v_email text; v_nombre text; v_sec text;
begin
  if new.estado <> 'pagado' then return new; end if;
  if tg_op = 'UPDATE' and old.estado = 'pagado' then return new; end if;
  if new.curso_id <> 'ba5dbab4-be3e-4af9-a1cf-4736ae79537a'::uuid then return new; end if;   -- Ecosistema Financiero
  select email, nombre into v_email, v_nombre from public.perfiles where id = new.usuario_id;
  select valor into v_sec from public.secretos_internos where clave = 'financiero_cmm';
  if v_email is null or v_sec is null then return new; end if;
  perform net.http_post(
    url := 'https://app.luenyo.com/api/cmm-welcome',
    body := jsonb_build_object('secreto', v_sec, 'email', v_email, 'nombre', coalesce(v_nombre, '')),
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  return new;
exception when others then
  return new;   -- nunca frenar una compra por esto
end;
$$;
drop trigger if exists trg_aviso_financiero on public.compras;
create trigger trg_aviso_financiero after insert or update of estado on public.compras
  for each row execute function public._aviso_financiero();

notify pgrst, 'reload schema';
