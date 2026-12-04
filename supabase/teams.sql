-- QuizPadi for schools & businesses: team requests and admin team set-up (run after trainers.sql).
alter table public.qz_trainers add column if not exists org text;

create table if not exists public.qz_team_requests (
  id bigint generated always as identity primary key,
  org_name text not null check (length(org_name) between 2 and 120),
  contact_name text check (length(contact_name) <= 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 160),
  phone text check (length(phone) <= 40),
  teachers int not null check (teachers between 1 and 5000),
  period text not null default 'year' check (period in ('year','month')),
  notes text check (length(notes) <= 1000),
  status text not null default 'new' check (status in ('new','invoiced','done','closed')),
  created_at timestamptz not null default now());
alter table public.qz_team_requests enable row level security;
revoke all on public.qz_team_requests from anon, authenticated;

-- Team pricing lives with the other prices.
create or replace function public.qz_team_price() returns jsonb language sql stable as $$
  select jsonb_build_object('per_teacher_year', 40000, 'per_teacher_month', 4000, 'min_teachers', 5, 'usd_per_teacher_year', 30) $$;

-- Anyone (signed in or not) can ask for a team quote. Light abuse guard: 5 requests per email per day.
create or replace function public.qz_team_request(p jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare e text := lower(trim(coalesce(p->>'email',''))); n int;
begin
  if (select count(*) from public.qz_team_requests where email = e and created_at > now() - interval '1 day') >= 5 then
    raise exception 'We already have your request. We will be in touch soon.'; end if;
  n := greatest(1, coalesce((p->>'teachers')::int, 5));
  insert into public.qz_team_requests(org_name, contact_name, email, phone, teachers, period, notes)
  values (trim(p->>'org_name'), nullif(trim(p->>'contact_name'),''), e, nullif(trim(p->>'phone'),''), n,
          case when p->>'period' = 'month' then 'month' else 'year' end, nullif(trim(p->>'notes'),''));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qz_admin_team_requests() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not public.qz_is_admin() then raise exception 'Admins only.'; end if;
  return (select coalesce(jsonb_agg(r order by r.created_at desc), '[]'::jsonb) from (select * from public.qz_team_requests order by created_at desc limit 200) r);
end $$;

create or replace function public.qz_admin_team_request_status(p_id bigint, p_status text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.qz_is_admin() then raise exception 'Admins only.'; end if;
  update public.qz_team_requests set status = p_status where id = p_id;
end $$;

-- Admin: give a whole team access in one go (after an invoice is paid), and record the payment.
create or replace function public.qz_admin_team(p_org text, p_emails text[], p_days int, p_amount numeric default 0, p_ref text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare e text; n int := 0; en timestamptz; last_end timestamptz;
begin
  if not public.qz_is_admin() then raise exception 'Admins only.'; end if;
  if p_days is null or p_days < 1 then raise exception 'Days must be at least 1.'; end if;
  foreach e in array p_emails loop
    e := lower(trim(e));
    continue when e !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$';
    insert into public.qz_trainers(email, status, org) values (e, 'active', nullif(trim(p_org),'')) on conflict (email) do nothing;
    update public.qz_trainers set paid_until = greatest(now(), coalesce(paid_until, now())) + make_interval(days => p_days),
      status = case when status in ('free','blocked') then status else 'active' end, org = coalesce(nullif(trim(p_org),''), org)
      where email = e returning paid_until into en;
    last_end := en; n := n + 1;
  end loop;
  if n = 0 then raise exception 'No valid emails.'; end if;
  if coalesce(p_amount,0) > 0 then
    insert into public.qz_payments(email, reference, amount, currency, status, channel, period_start, period_end, raw)
    values (lower(trim(p_emails[1])), coalesce(nullif(trim(p_ref),''), 'TEAM-' || to_char(now(),'YYYYMMDDHH24MISS')), p_amount, 'NGN', 'success', 'transfer', now(), last_end,
            jsonb_build_object('org', p_org, 'teachers', n, 'days', p_days));
  end if;
  return jsonb_build_object('ok', true, 'teachers', n, 'until', last_end);
end $$;

grant execute on function public.qz_team_price(), public.qz_team_request(jsonb) to anon, authenticated;
grant execute on function public.qz_admin_team_requests(), public.qz_admin_team_request_status(bigint,text), public.qz_admin_team(text,text[],int,numeric,text) to authenticated;
revoke execute on function public.qz_admin_team_requests(), public.qz_admin_team_request_status(bigint,text), public.qz_admin_team(text,text[],int,numeric,text) from anon;
