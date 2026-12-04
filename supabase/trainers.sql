-- Coach AY Quiz: trainer accounts, free trial, subscriptions (Paystack) and admin.
-- Safe to run more than once.

create table if not exists public.qz_trainers (
  email text primary key,
  name text,
  provider text,
  status text not null default 'trial' check (status in ('trial','active','free','blocked')),
  paid_until timestamptz,
  trial_used int not null default 0,
  device_id text,
  dup_of text,
  created_at timestamptz not null default now(),
  last_login timestamptz not null default now(),
  logins int not null default 1
);
create index if not exists qz_trainers_device on public.qz_trainers(device_id);

create table if not exists public.qz_payments (
  id bigserial primary key,
  email text not null,
  reference text not null unique,
  amount numeric not null,          -- in naira (or dollars when currency = 'USD')
  currency text not null default 'NGN',
  status text not null,
  channel text,
  paid_at timestamptz not null default now(),
  period_start timestamptz,
  period_end timestamptz,
  raw jsonb
);
create index if not exists qz_payments_email on public.qz_payments(email);

alter table public.qz_trainers enable row level security;
alter table public.qz_payments enable row level security;
revoke all on public.qz_trainers, public.qz_payments from anon;
revoke insert, update, delete on public.qz_trainers, public.qz_payments from authenticated;
grant select on public.qz_trainers, public.qz_payments to authenticated;

create or replace function public.qz_is_admin() returns boolean language sql stable as $$
  select public.qz_me() in ('oluwagaayomide1@gmail.com') $$;

drop policy if exists qz_tr_read on public.qz_trainers;
create policy qz_tr_read on public.qz_trainers for select to authenticated using (email = public.qz_me() or public.qz_is_admin());
drop policy if exists qz_pay_read on public.qz_payments;
create policy qz_pay_read on public.qz_payments for select to authenticated using (email = public.qz_me() or public.qz_is_admin());

-- Price list. The December Bonus Deal runs until 31 Dec 2026 (Lagos time); every payment buys 30 days at the price of the day.
create or replace function public.qz_price() returns jsonb language sql stable as $$
  select jsonb_build_object(
    'amount', case when now() < '2027-01-01 00:00:00+01' then 5000 else 15000 end,
    'regular', 15000,
    'deal', now() < '2027-01-01 00:00:00+01',
    'deal_name', 'December Bonus Deal',
    'deal_ends', '2026-12-31T23:59:59+01:00',
    'usd', case when now() < '2027-01-01 00:00:00+01' then 5 else 10 end,
    'usd_regular', 10,
    'yearly', case when now() < '2027-01-01 00:00:00+01' then 50000 else 150000 end,
    'yearly_regular', 150000,
    'usd_yearly', case when now() < '2027-01-01 00:00:00+01' then 50 else 100 end,
    'usd_yearly_regular', 100,
    'yearly_days', 365,
    'days', 30, 'trial_sessions', 2, 'trial_players', 30) $$;

-- Who is allowed to build quizzes: MAPELEAD staff list, free accounts, trials, and paid subscribers.
create or replace function public.qz_is_teacher() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.qz_teachers where email = public.qz_me())
      or exists(select 1 from public.qz_trainers t where t.email = public.qz_me() and t.status in ('trial','active','free')) $$;

create or replace function public.qz_trainer_state(e text) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare t public.qz_trainers; staff boolean; paid boolean; pr jsonb := public.qz_price(); can boolean; why text;
begin
  staff := exists(select 1 from public.qz_teachers where email = e);
  select * into t from public.qz_trainers where email = e;
  paid := t.paid_until is not null and t.paid_until > now();
  can := staff or t.status = 'free' or (t.status <> 'blocked' and (paid or (t.email is not null and t.trial_used < (pr->>'trial_sessions')::int)));
  why := case when staff or t.status = 'free' then 'free'
              when t.email is null then 'new'
              when t.status = 'blocked' then 'blocked'
              when paid then 'paid'
              when t.trial_used < (pr->>'trial_sessions')::int then 'trial'
              when t.paid_until is not null then 'expired'
              else 'trial_over' end;
  return jsonb_build_object('email', e, 'staff', staff, 'admin', e in ('oluwagaayomide1@gmail.com'), 'state', why, 'can_host', can,
    'status', t.status, 'paid_until', t.paid_until, 'trial_used', coalesce(t.trial_used,0),
    'trial_left', greatest(0, (pr->>'trial_sessions')::int - coalesce(t.trial_used,0)), 'price', pr,
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('reference',reference,'amount',amount,'currency',currency,'paid_at',paid_at,'period_end',period_end) order by paid_at desc),'[]'::jsonb)
                 from (select * from public.qz_payments where email = e order by paid_at desc limit 12) x));
end $$;

-- Called by the host page on every visit: records the login and returns what this person can do.
create or replace function public.qz_trainer_me(p_device text default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare e text := public.qz_me(); prov text := auth.jwt()->'app_metadata'->>'provider';
begin
  if e = '' then raise exception 'Please sign in.'; end if;
  update public.qz_trainers set last_login = now(), logins = logins + 1, device_id = coalesce(device_id, nullif(p_device,'')),
         provider = coalesce(prov, provider) where email = e;
  if not found and exists(select 1 from public.qz_teachers where email = e) then
    insert into public.qz_trainers(email, provider, status, device_id) values (e, prov, 'free', nullif(p_device,'')) on conflict do nothing;
  end if;
  return public.qz_trainer_state(e);
end $$;

-- Start the free trial. Google or Microsoft sign-in only; one trial per device.
create or replace function public.qz_trainer_signup(p_device text default null, p_name text default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare e text := public.qz_me(); prov text := auth.jwt()->'app_metadata'->>'provider'; dup text;
begin
  if e = '' then raise exception 'Please sign in.'; end if;
  if exists(select 1 from public.qz_trainers where email = e) then return public.qz_trainer_state(e); end if;
  if coalesce(prov,'') not in ('google','azure') and not exists(select 1 from public.qz_teachers where email = e) then
    raise exception 'Please sign in with Google or Microsoft to start your free trial.'; end if;
  if nullif(p_device,'') is not null then
    select email into dup from public.qz_trainers where device_id = p_device and email <> e order by created_at limit 1;
  end if;
  insert into public.qz_trainers(email, name, provider, status, device_id, dup_of, trial_used)
  values (e, nullif(trim(coalesce(p_name,'')),''), prov, 'trial', nullif(p_device,''), dup,
          case when dup is null then 0 else (public.qz_price()->>'trial_sessions')::int end);   -- this device already had a trial
  return public.qz_trainer_state(e);
end $$;

-- Payments are applied only by the Paystack edge function (service role), never from the browser.
drop function if exists public.qz_apply_payment(text,text,numeric,text,text,jsonb);
create or replace function public.qz_apply_payment(p_email text, p_ref text, p_amount numeric, p_currency text, p_channel text, p_raw jsonb, p_days int default 30)
returns jsonb language plpgsql security definer set search_path=public as $$
declare e text := lower(trim(p_email)); t public.qz_trainers; st timestamptz; en timestamptz;
begin
  if exists(select 1 from public.qz_payments where reference = p_ref) then
    return jsonb_build_object('ok', true, 'already', true, 'state', public.qz_trainer_state(e)); end if;
  insert into public.qz_trainers(email, status) values (e, 'active') on conflict (email) do nothing;
  select * into t from public.qz_trainers where email = e for update;
  st := greatest(now(), coalesce(t.paid_until, now()));
  en := st + make_interval(days => case when p_days in (30, 365) then p_days else 30 end);
  insert into public.qz_payments(email, reference, amount, currency, status, channel, period_start, period_end, raw)
  values (e, p_ref, p_amount, coalesce(p_currency,'NGN'), 'success', p_channel, st, en, p_raw);
  update public.qz_trainers set paid_until = en, status = case when status in ('free','blocked') then status else 'active' end where email = e;
  return jsonb_build_object('ok', true, 'paid_until', en, 'state', public.qz_trainer_state(e));
end $$;
revoke all on function public.qz_apply_payment(text,text,numeric,text,text,jsonb,int) from public, anon, authenticated;

-- Admin: overview of every trainer
create or replace function public.qz_admin_overview() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not public.qz_is_admin() then raise exception 'Admins only.'; end if;
  return jsonb_build_object(
    'price', public.qz_price(),
    'trainers', (select coalesce(jsonb_agg(x order by x.last_login desc), '[]'::jsonb) from (
       select t.email, t.name, t.org, t.provider, t.status, t.paid_until, t.trial_used, t.dup_of, t.created_at, t.last_login, t.logins,
         exists(select 1 from public.qz_teachers s where s.email = t.email) as staff,
         (select count(*) from public.qz_quizzes z where z.owner_email = t.email) as quizzes,
         (select count(*) from public.qz_sessions s where s.owner_email = t.email) as sessions,
         (select max(created_at) from public.qz_sessions s where s.owner_email = t.email) as last_session,
         (select count(*) from public.qz_players p join public.qz_sessions s on s.id = p.session_id where s.owner_email = t.email) as students,
         (select coalesce(sum(amount),0) from public.qz_payments p where p.email = t.email and p.currency = 'NGN') as paid_ngn,
         (select count(*) from public.qz_trainers d where d.device_id = t.device_id and d.email <> t.email and t.device_id is not null) as same_device
       from public.qz_trainers t) x),
    'payments', (select coalesce(jsonb_agg(p order by p.paid_at desc), '[]'::jsonb) from (select id, email, reference, amount, currency, channel, paid_at, period_end from public.qz_payments order by paid_at desc limit 200) p),
    'totals', jsonb_build_object(
       'trainers', (select count(*) from public.qz_trainers),
       'paying', (select count(*) from public.qz_trainers where paid_until > now()),
       'trials', (select count(*) from public.qz_trainers where status = 'trial' and (paid_until is null or paid_until < now())),
       'revenue_month', (select coalesce(sum(amount),0) from public.qz_payments where currency = 'NGN' and paid_at >= date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'),
       'revenue_all', (select coalesce(sum(amount),0) from public.qz_payments where currency = 'NGN'),
       'sessions_week', (select count(*) from public.qz_sessions where created_at > now() - interval '7 days')));
end $$;

-- Admin actions on one trainer
create or replace function public.qz_admin_trainer(p_email text, p_action text, p_days int default 30) returns jsonb language plpgsql security definer set search_path=public as $$
declare e text := lower(trim(p_email));
begin
  if not public.qz_is_admin() then raise exception 'Admins only.'; end if;
  if p_action = 'add' then insert into public.qz_trainers(email, status) values (e, 'trial') on conflict do nothing;
  elsif p_action = 'extend' then
    insert into public.qz_trainers(email, status) values (e, 'active') on conflict do nothing;
    update public.qz_trainers set paid_until = greatest(now(), coalesce(paid_until, now())) + make_interval(days => p_days),
           status = case when status = 'blocked' then 'active' when status = 'free' then 'free' else 'active' end where email = e;
  elsif p_action = 'free' then
    insert into public.qz_trainers(email, status) values (e, 'free') on conflict (email) do update set status = 'free';
  elsif p_action = 'unfree' then update public.qz_trainers set status = case when paid_until > now() then 'active' else 'trial' end where email = e;
  elsif p_action = 'block' then update public.qz_trainers set status = 'blocked' where email = e;
  elsif p_action = 'unblock' then update public.qz_trainers set status = case when paid_until > now() then 'active' else 'trial' end where email = e;
  elsif p_action = 'reset_trial' then update public.qz_trainers set trial_used = 0, dup_of = null where email = e;
  elsif p_action = 'end_access' then update public.qz_trainers set paid_until = now() where email = e;
  else raise exception 'Unknown action'; end if;
  return public.qz_trainer_state(e);
end $$;

grant execute on function public.qz_price(), public.qz_trainer_me(text), public.qz_trainer_signup(text,text),
  public.qz_admin_overview(), public.qz_admin_trainer(text,text,int), public.qz_is_admin() to authenticated;
grant execute on function public.qz_price() to anon;
revoke all on function public.qz_trainer_state(text) from public, anon, authenticated;

-- Hosting: staff and paid trainers host freely; trials get 2 sessions, each capped at 30 players.
create or replace function public.qz_create_session(p_quiz uuid, p_mode text, p_settings jsonb)
returns public.qz_sessions language plpgsql security definer set search_path=public as $$
declare z public.qz_quizzes; s public.qz_sessions; c text; tries int := 0; t public.qz_trainers; trial boolean := false; st jsonb;
begin
  select * into z from public.qz_quizzes where id = p_quiz and owner_email = public.qz_me();
  if z.id is null then raise exception 'Quiz not found'; end if;
  if not exists(select 1 from public.qz_teachers where email = public.qz_me()) then
    select * into t from public.qz_trainers where email = public.qz_me() for update;
    if t.email is null then raise exception 'Start your free trial or subscribe to host quizzes.'; end if;
    if t.status = 'blocked' then raise exception 'Your trainer account is paused. Please contact QuizPadi support.'; end if;
    if t.status = 'free' or (t.paid_until is not null and t.paid_until > now()) then null;
    elsif t.trial_used < (public.qz_price()->>'trial_sessions')::int then
      update public.qz_trainers set trial_used = trial_used + 1 where email = t.email; trial := true;
    elsif t.paid_until is not null then raise exception 'Your subscription has ended. Renew to keep hosting quizzes.';
    else raise exception 'Your free trial is over. Subscribe to keep hosting quizzes.'; end if;
  end if;
  st := coalesce(p_settings,'{}'::jsonb) || case when trial then '{"trial":true}'::jsonb else '{}'::jsonb end;
  loop
    c := lpad((floor(random()*900000)+100000)::int::text, 6, '0');
    exit when not exists(select 1 from public.qz_sessions where code = c and status <> 'ended');
    tries := tries + 1; if tries > 50 then raise exception 'Could not make a code'; end if;
  end loop;
  insert into public.qz_sessions(quiz_id, owner_email, code, title, mode, status, settings)
  values (z.id, z.owner_email, c, z.title, p_mode,
    case when p_mode in ('live','race') or (p_mode='exam' and coalesce((st->>'start_together')::boolean,false)) then 'lobby' else 'open' end, st)
  returning * into s;
  return s;
end $$;

create or replace function public.qz_join(p_code text, p_name text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s public.qz_sessions; p public.qz_players; nm text := left(trim(coalesce(p_name,'')), 40); uid uuid := auth.uid(); em text := nullif(public.qz_me(),'');
  tr boolean;
begin
  select * into s from public.qz_sessions where code = trim(p_code) and status <> 'ended' order by created_at desc limit 1;
  if s.id is null then raise exception 'No open quiz with that code. Check the code with your teacher.'; end if;
  tr := coalesce((s.settings->>'trial')::boolean, false);
  if s.mode = 'homework' and (s.settings->>'deadline') is not null and now() > (s.settings->>'deadline')::timestamptz then
    raise exception 'This quiz closed at its deadline.'; end if;
  if (s.mode = 'exam' or coalesce((s.settings->>'require_signin')::boolean,false)) then
    if uid is null then return jsonb_build_object('need_signin', true, 'title', s.title, 'mode', s.mode); end if;
    select * into p from public.qz_players where session_id = s.id and user_id = uid;
    if p.id is not null then
      if p.finished_at is not null then raise exception 'You have already submitted this exam.'; end if;
      return jsonb_build_object('player', p.id, 'token', p.token, 'name', p.name, 'session', s.id, 'mode', s.mode, 'title', s.title, 'code', s.code, 'trial', tr);
    end if;
    if nm = '' then nm := split_part(coalesce(em,'Student'),'@',1); end if;
  end if;
  if nm = '' then raise exception 'Please type your name.'; end if;
  if tr and (select count(*) from public.qz_players where session_id = s.id) >= (public.qz_price()->>'trial_players')::int then
    raise exception 'This game is full (free-trial games take up to 30 players).'; end if;
  if exists(select 1 from public.qz_players where session_id = s.id and lower(name) = lower(nm)) then
    raise exception 'Someone already joined with that name. Add your surname or initial.'; end if;
  insert into public.qz_players(session_id, name, user_id, email) values (s.id, nm, uid, em) returning * into p;
  return jsonb_build_object('player', p.id, 'token', p.token, 'name', p.name, 'session', s.id, 'mode', s.mode, 'title', s.title, 'code', s.code, 'trial', tr);
end $$;

-- AI question writing (Gemini): one row per request, used for the daily limit. Server-only.
create table if not exists public.qz_ai_usage (
  id bigint generated always as identity primary key,
  email text not null,
  model text,
  asked int,
  made int,
  created_at timestamptz not null default now());
create index if not exists qz_ai_usage_email_at on public.qz_ai_usage(email, created_at desc);
alter table public.qz_ai_usage enable row level security;
revoke all on public.qz_ai_usage from anon, authenticated;
