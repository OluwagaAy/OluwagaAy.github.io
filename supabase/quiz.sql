-- Coach AY Quiz (coachay.ng/quiz) — schema, security rules and game functions.
-- Run once in the Supabase SQL editor. Safe to re-run (functions are replaced).

-- Who may create quizzes (teachers). Add more emails later for other trainers.
create table if not exists public.qz_teachers (email text primary key);
insert into public.qz_teachers(email) values ('oluwagaayomide1@gmail.com'), ('info@mapelead.org') on conflict do nothing;

create table if not exists public.qz_quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null,
  title text not null,
  description text,
  source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.qz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.qz_quizzes(id) on delete cascade,
  position int not null default 0,
  type text not null default 'mcq' check (type in ('mcq','msq','blank','open','poll')),
  text text not null default '',
  image text,
  options jsonb not null default '[]'::jsonb,     -- ["option text", ...]
  answer jsonb,                                    -- mcq/msq: [0-based indexes]; blank: ["accepted", ...]; open/poll: null
  explain text,
  time_sec int not null default 30,
  points numeric not null default 1
);
create index if not exists qz_questions_quiz on public.qz_questions(quiz_id, position);

create table if not exists public.qz_sessions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.qz_quizzes(id) on delete cascade,
  owner_email text not null,
  code text not null,
  title text not null,
  mode text not null check (mode in ('live','homework','exam')),
  status text not null default 'lobby' check (status in ('lobby','question','reveal','open','ended')),
  current_index int not null default -1,
  question_started_at timestamptz,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists qz_sessions_active_code on public.qz_sessions(code) where status <> 'ended';

create table if not exists public.qz_players (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.qz_sessions(id) on delete cascade,
  name text not null,
  user_id uuid,
  email text,
  token uuid not null default gen_random_uuid(),
  score int not null default 0,
  marks numeric not null default 0,
  started_at timestamptz,
  finished_at timestamptz,
  tab_switches int not null default 0,
  joined_at timestamptz not null default now()
);
create unique index if not exists qz_players_name on public.qz_players(session_id, lower(name));
create unique index if not exists qz_players_user on public.qz_players(session_id, user_id) where user_id is not null;

create table if not exists public.qz_answers (
  id bigserial primary key,
  session_id uuid not null references public.qz_sessions(id) on delete cascade,
  player_id uuid not null references public.qz_players(id) on delete cascade,
  question_id uuid not null references public.qz_questions(id) on delete cascade,
  response jsonb,
  correct boolean,
  marks numeric not null default 0,
  score int not null default 0,
  time_ms int,
  created_at timestamptz not null default now(),
  unique (player_id, question_id)
);
create index if not exists qz_answers_session on public.qz_answers(session_id, question_id);

-- ---------- security rules ----------
create or replace function public.qz_me() returns text language sql stable as $$ select lower(coalesce(auth.jwt()->>'email','')) $$;
create or replace function public.qz_is_teacher() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.qz_teachers where email = public.qz_me()) $$;

alter table public.qz_teachers enable row level security;
alter table public.qz_quizzes  enable row level security;
alter table public.qz_questions enable row level security;
alter table public.qz_sessions enable row level security;
alter table public.qz_players  enable row level security;
alter table public.qz_answers  enable row level security;

revoke all on public.qz_teachers, public.qz_quizzes, public.qz_questions, public.qz_sessions, public.qz_players, public.qz_answers from anon;
grant select, insert, update, delete on public.qz_quizzes, public.qz_questions, public.qz_sessions to authenticated;
grant select, delete on public.qz_players, public.qz_answers to authenticated;
revoke all on public.qz_teachers from authenticated;

drop policy if exists qz_quiz_own on public.qz_quizzes;
create policy qz_quiz_own on public.qz_quizzes for all to authenticated
  using (owner_email = public.qz_me()) with check (owner_email = public.qz_me() and public.qz_is_teacher());

drop policy if exists qz_q_own on public.qz_questions;
create policy qz_q_own on public.qz_questions for all to authenticated
  using (exists(select 1 from public.qz_quizzes z where z.id = quiz_id and z.owner_email = public.qz_me()))
  with check (exists(select 1 from public.qz_quizzes z where z.id = quiz_id and z.owner_email = public.qz_me()));

drop policy if exists qz_s_own on public.qz_sessions;
create policy qz_s_own on public.qz_sessions for all to authenticated
  using (owner_email = public.qz_me()) with check (owner_email = public.qz_me());

drop policy if exists qz_p_own on public.qz_players;
create policy qz_p_own on public.qz_players for all to authenticated
  using (exists(select 1 from public.qz_sessions s where s.id = session_id and s.owner_email = public.qz_me()));

drop policy if exists qz_a_own on public.qz_answers;
create policy qz_a_own on public.qz_answers for all to authenticated
  using (exists(select 1 from public.qz_sessions s where s.id = session_id and s.owner_email = public.qz_me()));

-- ---------- helpers ----------
create or replace function public.qz_public_q(q public.qz_questions) returns jsonb language sql immutable as $$
  select jsonb_build_object('id',q.id,'type',q.type,'text',q.text,'image',q.image,'options',q.options,'time',q.time_sec,'points',q.points,
    'multi', q.type='msq', 'pick', case when q.type='msq' then jsonb_array_length(coalesce(q.answer,'[]'::jsonb)) else null end) $$;

create or replace function public.qz_player(p_player uuid, p_token uuid) returns public.qz_players
language plpgsql stable security definer set search_path=public as $$
declare p public.qz_players;
begin
  select * into p from public.qz_players where id = p_player and token = p_token;
  if p.id is null then raise exception 'You are not in this quiz any more. Join again with the code.'; end if;
  return p;
end $$;

create or replace function public.qz_grade(q public.qz_questions, r jsonb) returns boolean language plpgsql immutable as $$
declare a jsonb := q.answer; s text;
begin
  if q.type in ('open','poll') or a is null then return null; end if;
  if q.type = 'mcq' then
    return r is not null and jsonb_typeof(r)='array' and jsonb_array_length(r)=1 and a @> r;
  elsif q.type = 'msq' then
    return r is not null and jsonb_typeof(r)='array' and a @> r and r @> a;
  elsif q.type = 'blank' then
    s := lower(regexp_replace(trim(coalesce(r->>0, r#>>'{}', '')), '\s+', ' ', 'g'));
    return exists(select 1 from jsonb_array_elements_text(a) x where lower(regexp_replace(trim(x), '\s+', ' ', 'g')) = s);
  end if;
  return null;
end $$;

create or replace function public.qz_leaders(p_session uuid, n int) returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name',name,'score',score) order by score desc, joined_at), '[]'::jsonb)
  from (select name, score, joined_at from public.qz_players where session_id = p_session order by score desc, joined_at limit n) t $$;

-- ---------- teacher (host) functions ----------
create or replace function public.qz_create_session(p_quiz uuid, p_mode text, p_settings jsonb)
returns public.qz_sessions language plpgsql security definer set search_path=public as $$
declare z public.qz_quizzes; s public.qz_sessions; c text; tries int := 0;
begin
  select * into z from public.qz_quizzes where id = p_quiz and owner_email = public.qz_me();
  if z.id is null then raise exception 'Quiz not found'; end if;
  loop
    c := lpad((floor(random()*900000)+100000)::int::text, 6, '0');
    exit when not exists(select 1 from public.qz_sessions where code = c and status <> 'ended');
    tries := tries + 1; if tries > 50 then raise exception 'Could not make a code'; end if;
  end loop;
  insert into public.qz_sessions(quiz_id, owner_email, code, title, mode, status, settings)
  values (z.id, z.owner_email, c, z.title, p_mode, case when p_mode='live' or (p_mode='exam' and coalesce((p_settings->>'start_together')::boolean,false)) then 'lobby' else 'open' end, coalesce(p_settings,'{}'::jsonb))
  returning * into s;
  return s;
end $$;

create or replace function public.qz_host(p_session uuid, p_action text, p_index int default null)
returns public.qz_sessions language plpgsql security definer set search_path=public as $$
declare s public.qz_sessions; n int;
begin
  select * into s from public.qz_sessions where id = p_session and owner_email = public.qz_me() for update;
  if s.id is null then raise exception 'Session not found'; end if;
  select count(*) into n from public.qz_questions where quiz_id = s.quiz_id;
  if p_action = 'next' then
    if s.current_index + 1 >= n then
      update public.qz_sessions set status='ended', ended_at=now() where id=s.id returning * into s;
    else
      update public.qz_sessions set status='question', current_index=s.current_index+1, question_started_at=now() where id=s.id returning * into s;
    end if;
  elsif p_action = 'goto' then
    update public.qz_sessions set status='question', current_index=greatest(0,least(p_index,n-1)), question_started_at=now() where id=s.id returning * into s;
  elsif p_action = 'reveal' then
    update public.qz_sessions set status='reveal' where id=s.id returning * into s;
  elsif p_action = 'end' then
    update public.qz_sessions set status='ended', ended_at=now() where id=s.id returning * into s;
  elsif p_action = 'start_exam' then
    update public.qz_sessions set status='open', question_started_at=now() where id=s.id and s.mode <> 'live' returning * into s;
  elsif p_action = 'reopen' then
    update public.qz_sessions set status=case when s.mode='live' then 'lobby' else 'open' end, ended_at=null where id=s.id returning * into s;
  else raise exception 'Unknown action'; end if;
  return s;
end $$;

-- ---------- player functions (no account needed, except exams) ----------
create or replace function public.qz_join(p_code text, p_name text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s public.qz_sessions; p public.qz_players; nm text := left(trim(coalesce(p_name,'')), 40); uid uuid := auth.uid(); em text := nullif(public.qz_me(),'');
begin
  select * into s from public.qz_sessions where code = trim(p_code) and status <> 'ended' order by created_at desc limit 1;
  if s.id is null then raise exception 'No open quiz with that code. Check the code with your teacher.'; end if;
  if s.mode = 'homework' and (s.settings->>'deadline') is not null and now() > (s.settings->>'deadline')::timestamptz then
    raise exception 'This quiz closed at its deadline.'; end if;
  if (s.mode = 'exam' or coalesce((s.settings->>'require_signin')::boolean,false)) then
    if uid is null then return jsonb_build_object('need_signin', true, 'title', s.title, 'mode', s.mode); end if;
    select * into p from public.qz_players where session_id = s.id and user_id = uid;
    if p.id is not null then
      if p.finished_at is not null then raise exception 'You have already submitted this exam.'; end if;
      return jsonb_build_object('player', p.id, 'token', p.token, 'name', p.name, 'session', s.id, 'mode', s.mode, 'title', s.title, 'code', s.code);
    end if;
    if nm = '' then nm := split_part(coalesce(em,'Student'),'@',1); end if;
  end if;
  if nm = '' then raise exception 'Please type your name.'; end if;
  if exists(select 1 from public.qz_players where session_id = s.id and lower(name) = lower(nm)) then
    raise exception 'Someone already joined with that name. Add your surname or initial.'; end if;
  insert into public.qz_players(session_id, name, user_id, email) values (s.id, nm, uid, em) returning * into p;
  return jsonb_build_object('player', p.id, 'token', p.token, 'name', p.name, 'session', s.id, 'mode', s.mode, 'title', s.title, 'code', s.code);
end $$;

-- Live game state for a player (polled, and refreshed on every host broadcast).
create or replace function public.qz_state(p_player uuid, p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.qz_players; s public.qz_sessions; q public.qz_questions; n int; my public.qz_answers; res jsonb; rk int;
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  select count(*) into n from public.qz_questions where quiz_id = s.quiz_id;
  select count(*)+1 into rk from public.qz_players where session_id = s.id and score > p.score;
  res := jsonb_build_object('status', s.status, 'mode', s.mode, 'title', s.title, 'index', s.current_index, 'total', n,
     'now', now(), 'started', s.question_started_at, 'me', jsonb_build_object('name',p.name,'score',p.score,'rank',rk),
     'players', (select count(*) from public.qz_players where session_id = s.id),
     'show_lb', coalesce((s.settings->>'leaderboard')::boolean, true));
  if s.status in ('question','reveal') then
    select * into q from public.qz_questions where quiz_id = s.quiz_id order by position, id offset s.current_index limit 1;
    select * into my from public.qz_answers where player_id = p.id and question_id = q.id;
    res := res || jsonb_build_object('q', public.qz_public_q(q), 'answered', my.id is not null,
             'mine', case when my.id is not null then jsonb_build_object('response',my.response) else null end);
    if s.status = 'reveal' then
      res := res || jsonb_build_object('answer', q.answer, 'explain', q.explain,
               'result', case when my.id is null then null else jsonb_build_object('correct',my.correct,'score',my.score) end,
               'leaders', public.qz_leaders(s.id, 5));
    end if;
  elsif s.status = 'ended' then
    res := res || jsonb_build_object('leaders', public.qz_leaders(s.id, 10));
  end if;
  return res;
end $$;

-- Homework / exam: the question paper without answers.
create or replace function public.qz_paper(p_player uuid, p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.qz_players; s public.qz_sessions;
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  if s.mode = 'live' then raise exception 'This is a live game.'; end if;
  if s.status = 'ended' and p.finished_at is null then raise exception 'This quiz has been closed by the teacher.'; end if;
  if s.status = 'lobby' then
    return jsonb_build_object('waiting', true, 'title', s.title, 'mode', s.mode, 'settings', s.settings - 'notes', 'name', p.name,
      'players', (select count(*) from public.qz_players where session_id = s.id));
  end if;
  if p.started_at is null then
    update public.qz_players set started_at = case when coalesce((s.settings->>'start_together')::boolean,false) and s.question_started_at is not null
      then s.question_started_at else now() end where id = p.id returning * into p;
  end if;
  return jsonb_build_object('title', s.title, 'mode', s.mode, 'settings', s.settings - 'notes', 'now', now(),
    'started', p.started_at, 'finished', p.finished_at is not null, 'name', p.name,
    'questions', (select coalesce(jsonb_agg(public.qz_public_q(q) order by q.position, q.id), '[]'::jsonb) from public.qz_questions q where q.quiz_id = s.quiz_id),
    'answered', (select coalesce(jsonb_object_agg(a.question_id, a.response), '{}'::jsonb) from public.qz_answers a where a.player_id = p.id));
end $$;

create or replace function public.qz_answer(p_player uuid, p_token uuid, p_question uuid, p_response jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.qz_players; s public.qz_sessions; q public.qz_questions; cur uuid; el numeric; ok boolean; mk numeric := 0; sc int := 0; dur numeric; aid bigint;
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  select * into q from public.qz_questions where id = p_question and quiz_id = s.quiz_id;
  if q.id is null then raise exception 'Question not found'; end if;
  if s.mode = 'live' then
    select id into cur from public.qz_questions where quiz_id = s.quiz_id order by position, id offset s.current_index limit 1;
    if s.status <> 'question' or cur <> q.id then raise exception 'Too late, this question is closed.'; end if;
    el := extract(epoch from (now() - s.question_started_at));
    if el > q.time_sec + 3 then raise exception 'Time is up for this question.'; end if;
  else
    if s.status = 'ended' then raise exception 'This quiz has been closed by the teacher.'; end if;
    if s.status = 'lobby' then raise exception 'The exam has not started yet. Wait for your teacher.'; end if;
    if p.finished_at is not null then raise exception 'You already submitted.'; end if;
    if s.mode = 'homework' and (s.settings->>'deadline') is not null and now() > (s.settings->>'deadline')::timestamptz + interval '2 minutes' then
      raise exception 'The deadline has passed.'; end if;
    dur := nullif(s.settings->>'duration_min','')::numeric;
    if dur is not null and p.started_at is not null and now() > p.started_at + make_interval(secs => dur*60 + 120) then
      raise exception 'Your exam time is up.'; end if;
    el := null;
  end if;
  ok := public.qz_grade(q, p_response);
  if ok then
    mk := q.points;
    sc := case when s.mode = 'live' then round(q.points * 1000 * (1 - 0.5 * least(greatest(el,0) / greatest(q.time_sec,1), 1)))::int
               else round(q.points * 1000)::int end;
  end if;
  insert into public.qz_answers(session_id, player_id, question_id, response, correct, marks, score, time_ms)
  values (s.id, p.id, q.id, p_response, ok, mk, sc, case when el is null then null else (el*1000)::int end)
  on conflict (player_id, question_id) do update
    set response = excluded.response, correct = excluded.correct, marks = excluded.marks, score = excluded.score, created_at = now()
    where s.mode = 'exam'          -- exams: students may change an answer until they submit
  returning id into aid;
  if aid is null then raise exception 'You already answered this question.'; end if;
  update public.qz_players set score = (select coalesce(sum(score),0) from public.qz_answers where player_id = p.id),
                               marks = (select coalesce(sum(marks),0) from public.qz_answers where player_id = p.id) where id = p.id;
  if s.mode = 'homework' and coalesce((s.settings->>'instant_feedback')::boolean, true) then
    return jsonb_build_object('saved', true, 'correct', ok, 'score', sc, 'answer', q.answer, 'explain', q.explain);
  end if;
  return jsonb_build_object('saved', true);
end $$;

create or replace function public.qz_finish(p_player uuid, p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.qz_players; s public.qz_sessions; total numeric; pct numeric; pass numeric; res jsonb; rk int; cnt int;
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  if p.finished_at is null then update public.qz_players set finished_at = now() where id = p.id returning * into p; end if;
  select coalesce(sum(points),0) into total from public.qz_questions where quiz_id = s.quiz_id and type in ('mcq','msq','blank') and answer is not null;
  pct := case when total > 0 then round(100 * p.marks / total) else null end;
  pass := nullif(s.settings->>'pass_pct','')::numeric;
  select count(*)+1 into rk from public.qz_players where session_id = s.id and score > p.score;
  select count(*) into cnt from public.qz_players where session_id = s.id;
  res := jsonb_build_object('name', p.name, 'marks', p.marks, 'total', total, 'pct', pct, 'score', p.score, 'rank', rk, 'players', cnt,
          'pass_pct', pass, 'passed', case when pass is null or pct is null then null else pct >= pass end, 'mode', s.mode, 'title', s.title,
          'show_lb', coalesce((s.settings->>'leaderboard')::boolean, true));
  if coalesce((s.settings->>'show_review')::boolean, s.mode <> 'exam') then
    res := res || jsonb_build_object('review', (
      select coalesce(jsonb_agg(jsonb_build_object('text',q.text,'type',q.type,'options',q.options,'answer',q.answer,'explain',q.explain,
               'response',a.response,'correct',a.correct) order by q.position, q.id), '[]'::jsonb)
      from public.qz_questions q left join public.qz_answers a on a.question_id = q.id and a.player_id = p.id
      where q.quiz_id = s.quiz_id));
  end if;
  return res;
end $$;

create or replace function public.qz_flag(p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path=public as $$
declare p public.qz_players;
begin
  p := public.qz_player(p_player, p_token);
  update public.qz_players set tab_switches = tab_switches + 1 where id = p.id;
end $$;

-- Teacher tools for one student: extra time, let them back in after submitting, or clear their attempt.
create or replace function public.qz_admin_player(p_player uuid, p_action text, p_minutes int default 0)
returns void language plpgsql security definer set search_path=public as $$
declare p public.qz_players;
begin
  select pl.* into p from public.qz_players pl join public.qz_sessions s on s.id = pl.session_id
   where pl.id = p_player and s.owner_email = public.qz_me();
  if p.id is null then raise exception 'Student not found'; end if;
  if p_action = 'extend' then
    update public.qz_players set started_at = coalesce(started_at, now()) + make_interval(mins => p_minutes), finished_at = null where id = p.id;
  elsif p_action = 'unsubmit' then
    update public.qz_players set finished_at = null where id = p.id;
  elsif p_action = 'reset' then
    delete from public.qz_players where id = p.id;
  else raise exception 'Unknown action'; end if;
end $$;
revoke all on function public.qz_admin_player(uuid,text,int) from public, anon;
grant execute on function public.qz_admin_player(uuid,text,int) to authenticated;

revoke all on function public.qz_create_session(uuid,text,jsonb), public.qz_host(uuid,text,int) from public, anon;
grant execute on function public.qz_create_session(uuid,text,jsonb), public.qz_host(uuid,text,int) to authenticated;
revoke all on function public.qz_player(uuid,uuid), public.qz_leaders(uuid,int) from public, anon, authenticated;
grant execute on function public.qz_join(text,text), public.qz_state(uuid,uuid), public.qz_paper(uuid,uuid),
  public.qz_answer(uuid,uuid,uuid,jsonb), public.qz_finish(uuid,uuid), public.qz_flag(uuid,uuid), public.qz_is_teacher() to anon, authenticated;

-- =====================================================================
-- Self-paced live game ("race"): everyone starts together, then each
-- student moves at their own speed. Per-question timer, speed + accuracy
-- points, live leaderboard on the host screen.
-- =====================================================================
alter table public.qz_sessions drop constraint if exists qz_sessions_mode_check;
alter table public.qz_sessions add constraint qz_sessions_mode_check check (mode in ('live','race','homework','exam'));
alter table public.qz_players add column if not exists cur_index int not null default 0;
alter table public.qz_players add column if not exists cur_started timestamptz;
alter table public.qz_players add column if not exists correct_count int not null default 0;

-- the player's question list (shuffled per player if the teacher chose that)
create or replace function public.qz_race_qs(p public.qz_players, s public.qz_sessions)
returns setof public.qz_questions language sql stable security definer set search_path=public as $$
  select q.* from public.qz_questions q where q.quiz_id = s.quiz_id
  order by case when coalesce((s.settings->>'shuffle_q')::boolean,false) then md5(p.id::text || q.id::text) else lpad(q.position::text,6,'0') end, q.id $$;

create or replace function public.qz_race_next(p_player uuid, p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.qz_players; s public.qz_sessions; q public.qz_questions; n int; rk int; tot numeric; over boolean := false; ex int;
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  if s.mode <> 'race' then raise exception 'Not a self-paced game.'; end if;
  ex := coalesce(nullif(s.settings->>'extra_sec','')::int, 0);   -- extra seconds per question the teacher added
  tot := nullif(s.settings->>'total_min','')::numeric;   -- set = one overall time limit, no per-question timer
  over := tot is not null and s.question_started_at is not null and now() > s.question_started_at + make_interval(secs => tot*60 + 5);
  select count(*) into n from public.qz_questions where quiz_id = s.quiz_id;
  if s.status = 'lobby' then
    return jsonb_build_object('status','lobby','title',s.title,'total',n,'players',(select count(*) from public.qz_players where session_id=s.id),'me',jsonb_build_object('name',p.name));
  end if;
  -- skip questions whose time ran out (e.g. the phone lost network)
  loop
    exit when p.cur_index >= n or s.status = 'ended' or over;
    select * into q from public.qz_race_qs(p, s) offset p.cur_index limit 1;
    exit when tot is not null or p.cur_started is null or now() <= p.cur_started + make_interval(secs => q.time_sec + ex + 3);
    update public.qz_players set cur_index = cur_index + 1, cur_started = null where id = p.id returning * into p;
  end loop;
  if p.cur_index >= n or s.status = 'ended' or over then
    if p.finished_at is null then update public.qz_players set finished_at = now() where id = p.id returning * into p; end if;
    select count(*)+1 into rk from public.qz_players where session_id = s.id and score > p.score;
    return jsonb_build_object('status', case when s.status='ended' then 'ended' else 'done' end, 'timeup', over, 'title', s.title, 'total', n,
      'me', jsonb_build_object('name',p.name,'score',p.score,'rank',rk,'correct',p.correct_count),
      'players', (select count(*) from public.qz_players where session_id = s.id),
      'finished', (select count(*) from public.qz_players where session_id = s.id and finished_at is not null),
      'show_lb', coalesce((s.settings->>'leaderboard')::boolean, true), 'leaders', public.qz_leaders(s.id, 10));
  end if;
  if p.cur_started is null then
    update public.qz_players set cur_started = now(), started_at = coalesce(started_at, now()) where id = p.id returning * into p;
  end if;
  select count(*)+1 into rk from public.qz_players where session_id = s.id and score > p.score;
  return jsonb_build_object('status','play','title',s.title,'index',p.cur_index,'total',n,'q',public.qz_public_q(q),
    'started',p.cur_started,'now',now(),'game_started',s.question_started_at,'total_min',tot,'me',jsonb_build_object('name',p.name,'score',p.score,'rank',rk),
    'players',(select count(*) from public.qz_players where session_id=s.id), 'show_lb', coalesce((s.settings->>'leaderboard')::boolean, true),
    'shuffle_opts', coalesce((s.settings->>'shuffle_opts')::boolean, false),
    'feedback', coalesce(s.settings->>'feedback', 'explain'), 'extra', ex);
end $$;

create or replace function public.qz_race_answer(p_player uuid, p_token uuid, p_question uuid, p_response jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.qz_players; s public.qz_sessions; q public.qz_questions; el numeric; ok boolean; mk numeric := 0; sc int := 0; rk int; tot numeric; ex int;
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  if s.mode <> 'race' or s.status <> 'open' then raise exception 'The game is not running.'; end if;
  ex := coalesce(nullif(s.settings->>'extra_sec','')::int, 0);
  tot := nullif(s.settings->>'total_min','')::numeric;
  if tot is not null and now() > s.question_started_at + make_interval(secs => tot*60 + 60) then raise exception 'Time is up for this quiz.'; end if;
  select * into q from public.qz_race_qs(p, s) offset p.cur_index limit 1;
  if q.id is null or q.id <> p_question or p.cur_started is null then raise exception 'That question has moved on.'; end if;
  el := extract(epoch from (now() - p.cur_started));
  if tot is null and el > q.time_sec + ex + 3 then
    update public.qz_players set cur_index = cur_index + 1, cur_started = null where id = p.id;
    raise exception 'Time ran out for that question.';
  end if;
  ok := public.qz_grade(q, p_response);
  if ok then mk := q.points; sc := round(q.points * 1000 * (1 - 0.5 * least(greatest(el,0) / greatest(q.time_sec,1), 1)))::int; end if;
  insert into public.qz_answers(session_id, player_id, question_id, response, correct, marks, score, time_ms)
  values (s.id, p.id, q.id, p_response, ok, mk, sc, (el*1000)::int) on conflict (player_id, question_id) do nothing;
  update public.qz_players set cur_index = cur_index + 1, cur_started = null,
    score = (select coalesce(sum(score),0) from public.qz_answers where player_id = p.id),
    marks = (select coalesce(sum(marks),0) from public.qz_answers where player_id = p.id),
    correct_count = (select count(*) from public.qz_answers where player_id = p.id and correct)
  where id = p.id returning * into p;
  select count(*)+1 into rk from public.qz_players where session_id = s.id and score > p.score;
  return jsonb_build_object('correct', ok, 'score', sc, 'answer', q.answer, 'explain', q.explain, 'total_score', p.score, 'rank', rk,
    'players', (select count(*) from public.qz_players where session_id = s.id));
end $$;

-- create_session: race games start in the lobby too; host 'start_exam' also starts a race
create or replace function public.qz_create_session(p_quiz uuid, p_mode text, p_settings jsonb)
returns public.qz_sessions language plpgsql security definer set search_path=public as $$
declare z public.qz_quizzes; s public.qz_sessions; c text; tries int := 0;
begin
  select * into z from public.qz_quizzes where id = p_quiz and owner_email = public.qz_me();
  if z.id is null then raise exception 'Quiz not found'; end if;
  loop
    c := lpad((floor(random()*900000)+100000)::int::text, 6, '0');
    exit when not exists(select 1 from public.qz_sessions where code = c and status <> 'ended');
    tries := tries + 1; if tries > 50 then raise exception 'Could not make a code'; end if;
  end loop;
  insert into public.qz_sessions(quiz_id, owner_email, code, title, mode, status, settings)
  values (z.id, z.owner_email, c, z.title, p_mode,
    case when p_mode in ('live','race') or (p_mode='exam' and coalesce((p_settings->>'start_together')::boolean,false)) then 'lobby' else 'open' end,
    coalesce(p_settings,'{}'::jsonb))
  returning * into s;
  return s;
end $$;

revoke all on function public.qz_race_qs(public.qz_players, public.qz_sessions) from public, anon, authenticated;
grant execute on function public.qz_race_next(uuid,uuid), public.qz_race_answer(uuid,uuid,uuid,jsonb) to anon, authenticated;

-- A student's own result (read-only): used by "See my answers", "Download my result" and the emailed result link
create or replace function public.qz_result(p_player uuid, p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p public.qz_players; s public.qz_sessions; total numeric; pct numeric; pass numeric; res jsonb; rk int; cnt int;
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  if p.finished_at is null and s.status <> 'ended' then raise exception 'Your result will be ready when you finish the quiz.'; end if;
  select coalesce(sum(points),0) into total from public.qz_questions where quiz_id = s.quiz_id and type in ('mcq','msq','blank') and answer is not null;
  pct := case when total > 0 then round(100 * p.marks / total) else null end;
  pass := nullif(s.settings->>'pass_pct','')::numeric;
  select count(*)+1 into rk from public.qz_players where session_id = s.id and score > p.score;
  select count(*) into cnt from public.qz_players where session_id = s.id;
  res := jsonb_build_object('name', p.name, 'marks', p.marks, 'total', total, 'pct', pct, 'score', p.score, 'rank', rk, 'players', cnt,
          'pass_pct', pass, 'passed', case when pass is null or pct is null then null else pct >= pass end, 'mode', s.mode, 'title', s.title,
          'date', coalesce(p.finished_at, s.ended_at, now()), 'correct', (select count(*) from public.qz_answers where player_id = p.id and correct),
          'questions', (select count(*) from public.qz_questions where quiz_id = s.quiz_id),
          'show_lb', coalesce((s.settings->>'leaderboard')::boolean, true));
  if coalesce((s.settings->>'show_review')::boolean, s.mode <> 'exam') then
    res := res || jsonb_build_object('review', (
      select coalesce(jsonb_agg(jsonb_build_object('text',q.text,'type',q.type,'options',q.options,'answer',q.answer,'explain',q.explain,
               'response',a.response,'correct',a.correct) order by q.position, q.id), '[]'::jsonb)
      from public.qz_questions q left join public.qz_answers a on a.question_id = q.id and a.player_id = p.id
      where q.quiz_id = s.quiz_id));
  end if;
  return res;
end $$;
grant execute on function public.qz_result(uuid,uuid) to anon, authenticated;
