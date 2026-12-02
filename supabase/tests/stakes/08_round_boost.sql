-- Stakes: a round's payout factor (0111). Rolled back; safe on the live project.
-- Run: python supabase/tests/stakes/run_one.py supabase/tests/stakes/08_round_boost.sql --pre supabase/migrations/0111_stakes_round_boost.sql
create temp table t_log(n serial, name text, ok boolean, detail text);
grant all on t_log to authenticated; grant usage on sequence t_log_n_seq to authenticated;
do $$
declare u uuid; wk int; fx text; fx2 text; lp bigint; lr bigint; lr2 bigint; pid text; st text; ln numeric; m_r numeric; m_p numeric; m_r2 numeric;
        b0 int; b1 int; pay_r int; pay_p int; pay_r2 int;
begin
  update public.stakes_settings set visible = true, betting_open = true, lines_days = 28, daily_topup = 0, lock_minutes = 0, min_stake = 10, max_stake = 0;
  select id into u from public.profiles where role = 'manager' limit 1;
  delete from public.stakes_wallets where user_id = u;
  select x.week into wk from public.fixtures x where not x.postponed and x.starts_at is not null and x.week not in (select week from public.rounds where kind = 'preseason')
    and not exists (select 1 from public.results r join public.fixtures y on y.id = r.fixture where y.week = x.week)
    group by x.week having min(x.starts_at) > now() order by min(x.starts_at) limit 1;
  delete from public.stakes_lines where fixture in (select id from public.fixtures where week = wk);

  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.stakes_wallet();
  select s.line_id, s.fixture into lp, fx from public.stakes_slate() s where s.week = wk and s.kind = 'player' order by s.line_id limit 1;
  select s.line_id into lr from public.stakes_slate() s where s.fixture = fx and s.kind = 'result' limit 1;
  select s.line_id, s.fixture into lr2, fx2 from public.stakes_slate() s where s.week = wk and s.kind = 'result' and s.fixture <> fx order by s.line_id limit 1;
  perform public.stakes_place(lp, 'over', 100);
  perform public.stakes_place_result(lr, 'home', 50);
  perform public.stakes_place_result(lr2, 'away', 40);
  perform set_config('role', 'postgres', true);

  select player_id, stat, line into pid, st, ln from public.stakes_lines where id = lp;
  select mult into m_p from public.stakes_picks where user_id = u and line_id = lp;
  select mult into m_r from public.stakes_picks where user_id = u and line_id = lr;
  select mult into m_r2 from public.stakes_picks where user_id = u and line_id = lr2;

  -- the round pays double; a round without a row pays as before
  insert into public.stakes_round_boost (week, factor) values (wk, 2) on conflict (week) do update set factor = 2;
  select coins into b0 from public.stakes_wallets where user_id = u;
  update public.fixtures set starts_at = now() - interval '1 day' where id in (fx, fx2);
  insert into public.results (fixture, summary) values   -- the results trigger settles it straight away
    (fx, jsonb_build_object('home', 2, 'away', 0, 'players', jsonb_build_object(pid, jsonb_build_object('min', 90, st, ceil(ln) + 1))))
  on conflict (fixture) do update set summary = excluded.summary;
  perform public.stakes_settle(fx);
  delete from public.stakes_round_boost where week = wk;
  insert into public.results (fixture, summary) values (fx2, jsonb_build_object('home', 0, 'away', 1, 'players', '{}'::jsonb))
  on conflict (fixture) do update set summary = excluded.summary;
  perform public.stakes_settle(fx2);

  select payout into pay_p from public.stakes_picks where user_id = u and line_id = lp;
  select payout into pay_r from public.stakes_picks where user_id = u and line_id = lr;
  select payout into pay_r2 from public.stakes_picks where user_id = u and line_id = lr2;
  select coins into b1 from public.stakes_wallets where user_id = u;
  insert into t_log(name, ok, detail) values ('result pick pays double', pay_r = floor(50 * m_r * 2), pay_r || ' against ' || floor(50 * m_r * 2));
  insert into t_log(name, ok, detail) values ('player pick pays double', pay_p = floor(100 * m_p * 2), pay_p || ' against ' || floor(100 * m_p * 2));
  insert into t_log(name, ok, detail) values ('no boost row: usual payout', pay_r2 = floor(40 * m_r2), pay_r2 || ' against ' || floor(40 * m_r2));
  insert into t_log(name, ok, detail) values ('wallet gets the payouts', b1 = b0 + pay_r + pay_p + pay_r2, b1 || ' against ' || (b0 + pay_r + pay_p + pay_r2));
  insert into t_log(name, ok, detail) values ('Round 10 is set to double', (select factor from public.stakes_round_boost where week = 10) = 2, coalesce((select factor::text from public.stakes_round_boost where week = 10), 'none'));
end $$;
select name, ok, detail from t_log order by n;
