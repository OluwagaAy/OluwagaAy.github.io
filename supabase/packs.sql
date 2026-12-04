-- QuizPadi practice packs: paid question banks students practise on (run after quiz.sql and trainers.sql).
-- A pack points at one of the admin's quizzes. Students get free sample questions, then pay per pack
-- for time-limited access (e.g. 90 days). Payments are applied only by the Paystack edge function.

create table if not exists public.qz_packs (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.qz_quizzes(id) on delete restrict,
  slug text unique not null,
  title text not null,
  description text,
  emoji text default '📘',
  price_ngn int not null default 3000 check (price_ngn >= 100),
  price_usd numeric,
  access_days int not null default 90 check (access_days between 1 and 3650),
  free_count int not null default 10 check (free_count >= 0),
  mock_size int not null default 30 check (mock_size between 5 and 300),
  mock_minutes int not null default 45 check (mock_minutes between 1 and 600),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());

create table if not exists public.qz_pack_access (
  email text not null,
  pack_id uuid not null references public.qz_packs(id) on delete cascade,
  until timestamptz not null,
  source text not null default 'paid',
  updated_at timestamptz not null default now(),
  primary key (email, pack_id));

create table if not exists public.qz_pack_payments (
  id bigint generated always as identity primary key,
  reference text unique not null,
  email text not null,
  pack_id uuid references public.qz_packs(id) on delete set null,
  amount numeric not null,
  currency text not null default 'NGN',
  channel text,
  period_end timestamptz,
  paid_at timestamptz not null default now(),
  raw jsonb);

create table if not exists public.qz_pack_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  pack_id uuid not null references public.qz_packs(id) on delete cascade,
  mode text not null check (mode in ('practice','mock')),
  results jsonb not null default '[]'::jsonb,   -- [{q: question id, ok: true/false}]
  score int not null default 0,
  total int not null default 0,
  duration_sec int,
  created_at timestamptz not null default now());
create index if not exists qz_pack_attempts_me on public.qz_pack_attempts(email, pack_id, created_at desc);

alter table public.qz_packs enable row level security;
alter table public.qz_pack_access enable row level security;
alter table public.qz_pack_payments enable row level security;
alter table public.qz_pack_attempts enable row level security;
revoke all on public.qz_packs, public.qz_pack_access, public.qz_pack_payments, public.qz_pack_attempts from anon, authenticated;

-- Does the signed-in person have access to this pack right now?
create or replace function public.qz_pack_has(p uuid) returns boolean language sql stable security definer set search_path=public as $$
  select public.qz_is_admin() or exists(select 1 from public.qz_pack_access a where a.pack_id = p and a.email = public.qz_me() and a.until > now()) $$;

-- Shop window: published packs (anyone), plus my access and best scores when signed in.
create or replace function public.qz_packs_list() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(x order by x.title), '[]'::jsonb) from (
    select p.id, p.slug, p.title, p.description, p.emoji, p.price_ngn, p.price_usd, p.access_days, p.free_count, p.mock_size, p.mock_minutes, p.published,
      (select count(*) from public.qz_questions q where q.quiz_id = p.quiz_id and q.type in ('mcq','msq','blank')) as questions,
      (select a.until from public.qz_pack_access a where a.pack_id = p.id and a.email = public.qz_me() and a.until > now()) as my_until,
      public.qz_is_admin() as admin_view,
      (select max(round(100.0 * t.score / nullif(t.total,0))) from public.qz_pack_attempts t where t.pack_id = p.id and t.email = public.qz_me() and t.mode = 'mock') as best_mock
    from public.qz_packs p where p.published or public.qz_is_admin()) x $$;

-- Questions for practice. Free sample (first free_count by position) for anyone; the full bank with access.
create or replace function public.qz_pack_questions(p_pack uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare k public.qz_packs; has_full boolean;
begin
  select * into k from public.qz_packs where id = p_pack and (published or public.qz_is_admin());
  if k.id is null then raise exception 'Practice pack not found.'; end if;
  has_full := public.qz_me() <> '' and public.qz_pack_has(p_pack);
  return jsonb_build_object('full', has_full, 'pack', jsonb_build_object('id',k.id,'title',k.title,'emoji',k.emoji,'description',k.description,'mock_size',k.mock_size,'mock_minutes',k.mock_minutes,
      'free_count',k.free_count,'price_ngn',k.price_ngn,'access_days',k.access_days,
      'total',(select count(*) from public.qz_questions q where q.quiz_id = k.quiz_id and q.type in ('mcq','msq','blank')),
      'until',(select until from public.qz_pack_access where pack_id = k.id and email = public.qz_me())),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'type',q.type,'text',q.text,'image',q.image,'options',q.options,'answer',q.answer,'explain',q.explain) order by q.position, q.id), '[]'::jsonb)
      from (select * from public.qz_questions where quiz_id = k.quiz_id and type in ('mcq','msq','blank') order by position, id limit case when has_full then null else k.free_count end) q));
end $$;

-- Save a finished practice round or mock (signed-in only). Ignores bogus question ids.
create or replace function public.qz_pack_save(p_pack uuid, p_mode text, p_results jsonb, p_duration int default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare e text := public.qz_me(); k public.qz_packs; r jsonb; s int; t int;
begin
  if e = '' then raise exception 'Sign in to save your progress.'; end if;
  select * into k from public.qz_packs where id = p_pack; if k.id is null then raise exception 'Practice pack not found.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('q', x->>'q', 'ok', (x->>'ok')::boolean)), '[]'::jsonb) into r
    from jsonb_array_elements(coalesce(p_results,'[]'::jsonb)) x
    where exists(select 1 from public.qz_questions q where q.quiz_id = k.quiz_id and q.id::text = x->>'q');
  select count(*) filter (where (x->>'ok')::boolean), count(*) into s, t from jsonb_array_elements(r) x;
  if t = 0 then return jsonb_build_object('ok', false); end if;
  insert into public.qz_pack_attempts(email, pack_id, mode, results, score, total, duration_sec)
  values (e, p_pack, case when p_mode = 'mock' then 'mock' else 'practice' end, r, s, t, p_duration);
  return jsonb_build_object('ok', true, 'score', s, 'total', t);
end $$;

-- My progress on a pack: recent attempts and, per question, whether my latest answer was right.
create or replace function public.qz_pack_progress(p_pack uuid) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'attempts', (select coalesce(jsonb_agg(jsonb_build_object('mode',mode,'score',score,'total',total,'duration_sec',duration_sec,'at',created_at) order by created_at desc), '[]'::jsonb)
                 from (select * from public.qz_pack_attempts where pack_id = p_pack and email = public.qz_me() order by created_at desc limit 20) a),
    'latest', (select coalesce(jsonb_object_agg(q, ok), '{}'::jsonb) from (
                 select distinct on (r->>'q') r->>'q' as q, (r->>'ok')::boolean as ok
                 from public.qz_pack_attempts a, jsonb_array_elements(a.results) r
                 where a.pack_id = p_pack and a.email = public.qz_me() order by r->>'q', a.created_at desc) z)) $$;

-- Payments: called only by the Paystack edge function (service role). Adds access_days on top of time left.
create or replace function public.qz_apply_pack_payment(p_email text, p_ref text, p_pack uuid, p_amount numeric, p_currency text, p_channel text, p_raw jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare e text := lower(trim(p_email)); k public.qz_packs; cur timestamptz; en timestamptz;
begin
  if exists(select 1 from public.qz_pack_payments where reference = p_ref) then return jsonb_build_object('ok', true, 'already', true); end if;
  select * into k from public.qz_packs where id = p_pack; if k.id is null then return jsonb_build_object('ok', false, 'error', 'Pack not found.'); end if;
  select until into cur from public.qz_pack_access where email = e and pack_id = p_pack for update;
  en := greatest(now(), coalesce(cur, now())) + make_interval(days => k.access_days);
  insert into public.qz_pack_payments(reference, email, pack_id, amount, currency, channel, period_end, raw) values (p_ref, e, p_pack, p_amount, coalesce(p_currency,'NGN'), p_channel, en, p_raw);
  insert into public.qz_pack_access(email, pack_id, until, source, updated_at) values (e, p_pack, en, 'paid', now())
    on conflict (email, pack_id) do update set until = excluded.until, source = 'paid', updated_at = now();
  return jsonb_build_object('ok', true, 'until', en, 'pack', k.title);
end $$;
revoke all on function public.qz_apply_pack_payment(text,text,uuid,numeric,text,text,jsonb) from public, anon, authenticated;

-- Admin: packs, sales and buyers.
create or replace function public.qz_admin_packs() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not public.qz_is_admin() then raise exception 'Admins only.'; end if;
  return jsonb_build_object(
    'packs', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select p.*, z.title as quiz_title,
        (select count(*) from public.qz_questions q where q.quiz_id = p.quiz_id and q.type in ('mcq','msq','blank')) as questions,
        (select count(*) from public.qz_pack_access a where a.pack_id = p.id and a.until > now()) as active_buyers,
        (select coalesce(sum(amount),0) from public.qz_pack_payments m where m.pack_id = p.id and m.currency = 'NGN') as revenue,
        (select count(*) from public.qz_pack_attempts t where t.pack_id = p.id and t.created_at > now() - interval '7 days') as attempts_week
      from public.qz_packs p join public.qz_quizzes z on z.id = p.quiz_id) x),
    'sales', (select coalesce(jsonb_agg(s order by s.paid_at desc), '[]'::jsonb) from (
      select m.paid_at, m.email, m.amount, m.currency, m.reference, m.period_end, p.title from public.qz_pack_payments m left join public.qz_packs p on p.id = m.pack_id
      order by m.paid_at desc limit 200) s),
    'quizzes', (select coalesce(jsonb_agg(jsonb_build_object('id',z.id,'title',z.title,'n',(select count(*) from public.qz_questions q where q.quiz_id = z.id)) order by z.updated_at desc), '[]'::jsonb)
      from public.qz_quizzes z where z.owner_email = public.qz_me()));
end $$;

create or replace function public.qz_admin_pack_save(p jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare i uuid := nullif(p->>'id','')::uuid; sl text;
begin
  if not public.qz_is_admin() then raise exception 'Admins only.'; end if;
  sl := trim(both '-' from regexp_replace(lower(coalesce(nullif(p->>'slug',''), p->>'title')), '[^a-z0-9]+', '-', 'g'));
  if i is null then
    insert into public.qz_packs(quiz_id, slug, title, description, emoji, price_ngn, price_usd, access_days, free_count, mock_size, mock_minutes, published)
    values ((p->>'quiz_id')::uuid, sl || case when exists(select 1 from public.qz_packs where slug = sl) then '-' || substr(md5(random()::text),1,4) else '' end,
      p->>'title', p->>'description', coalesce(nullif(p->>'emoji',''),'📘'), (p->>'price_ngn')::int, nullif(p->>'price_usd','')::numeric,
      coalesce((p->>'access_days')::int,90), coalesce((p->>'free_count')::int,10), coalesce((p->>'mock_size')::int,30), coalesce((p->>'mock_minutes')::int,45),
      coalesce((p->>'published')::boolean,false)) returning id into i;
  else
    update public.qz_packs set quiz_id = coalesce((p->>'quiz_id')::uuid, quiz_id), title = p->>'title', description = p->>'description',
      emoji = coalesce(nullif(p->>'emoji',''),'📘'), price_ngn = (p->>'price_ngn')::int, price_usd = nullif(p->>'price_usd','')::numeric,
      access_days = (p->>'access_days')::int, free_count = (p->>'free_count')::int, mock_size = (p->>'mock_size')::int, mock_minutes = (p->>'mock_minutes')::int,
      published = (p->>'published')::boolean, updated_at = now() where id = i;
  end if;
  return i;
end $$;

-- Admin: give or remove access by hand (e.g. someone paid by transfer).
create or replace function public.qz_admin_pack_grant(p_email text, p_pack uuid, p_days int) returns jsonb language plpgsql security definer set search_path=public as $$
declare e text := lower(trim(p_email)); en timestamptz;
begin
  if not public.qz_is_admin() then raise exception 'Admins only.'; end if;
  if p_days <= 0 then delete from public.qz_pack_access where email = e and pack_id = p_pack; return jsonb_build_object('ok', true, 'removed', true); end if;
  insert into public.qz_pack_access(email, pack_id, until, source) values (e, p_pack, now() + make_interval(days => p_days), 'admin')
    on conflict (email, pack_id) do update set until = greatest(now(), public.qz_pack_access.until) + make_interval(days => p_days), source = 'admin', updated_at = now()
    returning until into en;
  return jsonb_build_object('ok', true, 'until', en);
end $$;

revoke execute on function public.qz_pack_save(uuid,text,jsonb,int), public.qz_pack_progress(uuid), public.qz_admin_packs(),
  public.qz_admin_pack_save(jsonb), public.qz_admin_pack_grant(text,uuid,int), public.qz_pack_has(uuid) from public;
grant execute on function public.qz_packs_list(), public.qz_pack_questions(uuid) to anon, authenticated;
grant execute on function public.qz_pack_save(uuid,text,jsonb,int), public.qz_pack_progress(uuid), public.qz_admin_packs(),
  public.qz_admin_pack_save(jsonb), public.qz_admin_pack_grant(text,uuid,int), public.qz_pack_has(uuid) to authenticated;
