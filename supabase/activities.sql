-- QuizPadi live activities (Mentimeter-style): poll, word cloud, open-answers wall, rating scale, Q&A.
-- No right answers and no points. Results are aggregated server-side so phones and the big screen
-- see the same live picture, and nobody can read other players' raw rows.

alter table public.qz_questions drop constraint if exists qz_questions_type_check;
alter table public.qz_questions add constraint qz_questions_type_check
  check (type = any (array['mcq','msq','blank','open','poll','cloud','wall','rating','qa']));

create or replace function public.qz_is_activity(t text) returns boolean language sql immutable as
$$ select t in ('poll','cloud','wall','rating','qa') $$;

create or replace function public.qz_grade(q qz_questions, r jsonb)
 returns boolean language plpgsql immutable as $function$
declare a jsonb := q.answer; s text;
begin
  if q.type in ('open','poll','cloud','wall','rating','qa') or a is null then return null; end if;
  if q.type = 'mcq' then
    return r is not null and jsonb_typeof(r)='array' and jsonb_array_length(r)=1 and a @> r;
  elsif q.type = 'msq' then
    return r is not null and jsonb_typeof(r)='array' and a @> r and r @> a;
  elsif q.type = 'blank' then
    s := lower(regexp_replace(trim(coalesce(r->>0, r#>>'{}', '')), '\s+', ' ', 'g'));
    return exists(select 1 from jsonb_array_elements_text(a) x where lower(regexp_replace(trim(x), '\s+', ' ', 'g')) = s);
  end if;
  return null;
end $function$;

-- Q&A posts (many per player) with upvotes.
create table if not exists public.qz_qa (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.qz_sessions(id) on delete cascade,
  question_id uuid not null references public.qz_questions(id) on delete cascade,
  player_id uuid not null references public.qz_players(id) on delete cascade,
  text text not null check (length(text) between 1 and 200),
  voters uuid[] not null default '{}',
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists qz_qa_q on public.qz_qa(session_id, question_id);
alter table public.qz_qa enable row level security;
revoke all on public.qz_qa from anon, authenticated;

-- Live results for one activity question.
create or replace function public.qz_activity_agg(p_session uuid, q qz_questions)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare r jsonb; mx int;
begin
  if q.type = 'poll' then
    select jsonb_build_object('n', count(*), 'counts', (
      select jsonb_agg((select count(*) from public.qz_answers a2 where a2.session_id = p_session and a2.question_id = q.id
                        and jsonb_typeof(a2.response)='array' and a2.response @> to_jsonb(array[i-1])) order by i)
      from generate_series(1, greatest(jsonb_array_length(coalesce(q.options,'[]'::jsonb)),1)) i))
    into r from public.qz_answers a where a.session_id = p_session and a.question_id = q.id;
  elsif q.type = 'cloud' then
    select jsonb_build_object('n', (select count(*) from public.qz_answers where session_id = p_session and question_id = q.id),
      'words', coalesce(jsonb_agg(jsonb_build_array(w, c) order by c desc, w), '[]'::jsonb))
    into r from (
      select lower(trim(x)) w, count(*) c from public.qz_answers a, jsonb_array_elements_text(case when jsonb_typeof(a.response)='array' then a.response else '[]'::jsonb end) x
      where a.session_id = p_session and a.question_id = q.id and length(trim(x)) > 0
      group by 1 order by 2 desc, 1 limit 60) t;
  elsif q.type = 'wall' then
    select jsonb_build_object('n', (select count(*) from public.qz_answers where session_id = p_session and question_id = q.id),
      'notes', coalesce(jsonb_agg(jsonb_build_array(id, txt) order by id desc), '[]'::jsonb))
    into r from (
      select a.id, left(coalesce(a.response#>>'{}', a.response->>0, ''), 280) txt from public.qz_answers a
      where a.session_id = p_session and a.question_id = q.id order by a.id desc limit 60) t;
  elsif q.type = 'rating' then
    mx := greatest(2, least(10, coalesce((q.answer->>0)::int, 5)));
    select jsonb_build_object('n', count(*), 'max', mx,
      'avg', round(avg((a.response->>0)::numeric), 1),
      'counts', (select jsonb_agg((select count(*) from public.qz_answers a2 where a2.session_id = p_session and a2.question_id = q.id
                                   and (a2.response->>0) = i::text) order by i) from generate_series(1, mx) i))
    into r from public.qz_answers a where a.session_id = p_session and a.question_id = q.id;
  elsif q.type = 'qa' then
    select jsonb_build_object('n', count(*), 'items', coalesce(jsonb_agg(jsonb_build_object('id', id, 't', text, 'v', cardinality(voters)) order by cardinality(voters) desc, id), '[]'::jsonb))
    into r from (select * from public.qz_qa where session_id = p_session and question_id = q.id and not hidden order by cardinality(voters) desc, id limit 60) t;
  end if;
  return r;
end $function$;
revoke all on function public.qz_activity_agg(uuid, qz_questions) from public, anon, authenticated;

-- Host: results for the current question of a session they own.
create or replace function public.qz_host_agg(p_session uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare s public.qz_sessions; q public.qz_questions;
begin
  select * into s from public.qz_sessions where id = p_session and owner_email = public.qz_me();
  if s.id is null or s.current_index < 0 then return null; end if;
  select * into q from public.qz_questions where quiz_id = s.quiz_id order by position, id offset s.current_index limit 1;
  if q.id is null or not public.qz_is_activity(q.type) then return null; end if;
  return public.qz_activity_agg(s.id, q);
end $function$;
grant execute on function public.qz_host_agg(uuid) to authenticated;

create or replace function public.qz_host_qa_hide(p_session uuid, p_id bigint)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not exists(select 1 from public.qz_sessions where id = p_session and owner_email = public.qz_me()) then raise exception 'Session not found'; end if;
  update public.qz_qa set hidden = true where id = p_id and session_id = p_session;
end $function$;
grant execute on function public.qz_host_qa_hide(uuid, bigint) to authenticated;

-- Players: post a Q&A question / toggle an upvote (live games only).
create or replace function public.qz_qa_post(p_player uuid, p_token uuid, p_text text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare p public.qz_players; s public.qz_sessions; q public.qz_questions; t text := left(trim(coalesce(p_text,'')), 200);
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  if s.mode <> 'live' or s.status not in ('question','reveal') then raise exception 'Questions are closed right now.'; end if;
  select * into q from public.qz_questions where quiz_id = s.quiz_id order by position, id offset s.current_index limit 1;
  if q.type <> 'qa' then raise exception 'Questions are closed right now.'; end if;
  if length(t) < 2 then raise exception 'Type your question first.'; end if;
  if (select count(*) from public.qz_qa where player_id = p.id and question_id = q.id) >= 5 then raise exception 'You can send up to 5 questions.'; end if;
  insert into public.qz_qa(session_id, question_id, player_id, text) values (s.id, q.id, p.id, t);
  return public.qz_activity_agg(s.id, q);
end $function$;

create or replace function public.qz_qa_vote(p_player uuid, p_token uuid, p_id bigint)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare p public.qz_players; s public.qz_sessions; q public.qz_questions;
begin
  p := public.qz_player(p_player, p_token);
  select * into s from public.qz_sessions where id = p.session_id;
  select * into q from public.qz_questions where quiz_id = s.quiz_id order by position, id offset s.current_index limit 1;
  update public.qz_qa set voters = case when p.id = any(voters) then array_remove(voters, p.id) else voters || p.id end
   where id = p_id and session_id = s.id and question_id = q.id and player_id <> p.id;
  return public.qz_activity_agg(s.id, q);
end $function$;
grant execute on function public.qz_qa_post(uuid, uuid, text) to anon, authenticated;
grant execute on function public.qz_qa_vote(uuid, uuid, bigint) to anon, authenticated;

-- Player state: add live activity results once they've answered (or the host closed voting).
create or replace function public.qz_state(p_player uuid, p_token uuid)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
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
    res := res || jsonb_build_object('q', public.qz_public_q(q) || case when q.type = 'rating' then jsonb_build_object('max', coalesce((q.answer->>0)::int,5)) else '{}'::jsonb end,
             'answered', my.id is not null,
             'mine', case when my.id is not null then jsonb_build_object('response',my.response) else null end);
    if public.qz_is_activity(q.type) and (my.id is not null or s.status = 'reveal' or q.type = 'qa')
       and coalesce((s.settings->>'activity_results')::boolean, true) then
      res := res || jsonb_build_object('agg', public.qz_activity_agg(s.id, q));
    end if;
    if s.status = 'reveal' then
      res := res || jsonb_build_object('answer', case when public.qz_is_activity(q.type) then null else q.answer end, 'explain', q.explain,
               'result', case when my.id is null then null else jsonb_build_object('correct',my.correct,'score',my.score) end,
               'leaders', public.qz_leaders(s.id, 5));
    end if;
  elsif s.status = 'ended' then
    res := res || jsonb_build_object('leaders', public.qz_leaders(s.id, 10));
  end if;
  return res;
end $function$;

-- Rating scale size travels with the question.
create or replace function public.qz_public_q(q qz_questions)
 returns jsonb language sql immutable as $function$
  select jsonb_build_object('id',q.id,'type',q.type,'text',q.text,'image',q.image,'options',q.options,'time',q.time_sec,'points',q.points,
    'multi', q.type='msq', 'pick', case when q.type='msq' then jsonb_array_length(coalesce(q.answer,'[]'::jsonb)) else null end,
    'max', case when q.type='rating' then greatest(2, least(10, coalesce((q.answer->>0)::int, 5))) else null end) $function$;

-- Masters list (everyone at or above settings.master_pct, default 80; 0 turns it off)
CREATE OR REPLACE FUNCTION public.qz_masters_calc(p_session uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare s public.qz_sessions; g int; th int;
begin
  select * into s from public.qz_sessions where id = p_session;
  if s.id is null then return null; end if;
  th := coalesce(nullif(s.settings->>'master_pct','')::int, 80);
  if th <= 0 then return jsonb_build_object('graded', 0, 'threshold', 0, 'list', '[]'::jsonb); end if;
  select count(*) into g from public.qz_questions where quiz_id = s.quiz_id and type in ('mcq','msq','blank') and answer is not null;
  if g = 0 then return jsonb_build_object('graded', 0, 'threshold', th, 'list', '[]'::jsonb); end if;
  return jsonb_build_object('graded', g, 'threshold', th, 'list', coalesce((
    select jsonb_agg(jsonb_build_object('name', p.name, 'pct', x.pct) order by x.pct desc, p.name)
    from (select a.player_id, round(100.0 * count(*) filter (where a.correct) / g)::int pct
          from public.qz_answers a where a.session_id = p_session group by a.player_id) x
    join public.qz_players p on p.id = x.player_id where x.pct >= th), '[]'::jsonb));
end $function$;
revoke all on function public.qz_masters_calc(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.qz_host_masters(p_session uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not exists(select 1 from public.qz_sessions where id = p_session and owner_email = public.qz_me()) then return null; end if;
  return public.qz_masters_calc(p_session);
end $function$;
grant execute on function public.qz_host_masters(uuid) to authenticated;
-- qz_state's ended branch adds: 'masters', public.qz_masters_calc(s.id)

-- Power-ups (50/50, Double points) + lobby-battle champion bonus: see migration quizpadi_powerups
-- qz_players.powers jsonb; RPCs qz_power_get / qz_power_pick / qz_power_use (players), qz_power_grant (teacher);
-- qz_answer and qz_race_answer double the score when powers.double_q matches the question.

-- Fun extras (migration quizpadi_fun_extras): qz_players.streak/best_streak/team/bonus;
-- qz_fun_streaks_on, qz_fun_kinds, qz_fun_pick, qz_fun_apply (second chance, double, streak bonus, shield, earned power-ups);
-- qz_answer + qz_race_answer rewritten to call qz_fun_apply; score = sum(answers) + bonus (steal);
-- qz_power_use: fifty, hint, double, retry, freeze, mystery, steal; qz_join assigns teams; qz_state/qz_race_next send team + streak.
-- Settings keys: powerups, steal, streaks, boss, track, teams.
