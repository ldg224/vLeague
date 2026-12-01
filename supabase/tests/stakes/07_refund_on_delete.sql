-- Stakes refunds open picks that get deleted (0110). Rolled back; safe on the live project.
-- Run: python supabase/tests/stakes/run_one.py supabase/tests/stakes/07_refund_on_delete.sql (applies 0110 first, all rolled back)
create temp table t_log(n serial, name text, ok boolean, detail text);
grant all on t_log to authenticated; grant usage on sequence t_log_n_seq to authenticated;
do $$
declare u uuid; wk int; fx text; l1 bigint; l2 bigint; lr bigint; b0 int; b1 int; b2 int; b3 int; n int; pk bigint;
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
  select coins into b0 from public.stakes_wallets where user_id = u;
  select s.line_id, s.fixture into l1, fx from public.stakes_slate() s where s.week = wk and s.kind = 'player' order by s.line_id limit 1;
  select s.line_id into l2 from public.stakes_slate() s where s.week = wk and s.kind = 'player' and s.fixture <> fx order by s.line_id limit 1;
  select s.line_id into lr from public.stakes_slate() s where s.fixture = fx and s.kind = 'result' limit 1;
  perform public.stakes_place(l1, 'over', 100);
  perform public.stakes_place_result(lr, 'home', 50);
  perform public.stakes_place(l2, 'under', 30);

  -- cancelling gives the stake back once, not twice
  select public.stakes_cancel(l2) into b1;
  insert into t_log(name, ok, detail) values ('cancel refunds once', b1 = b0 - 150, b1 || ' against ' || (b0 - 150));
  select count(*) into n from public.stakes_ledger where user_id = u and reason = 'void';
  insert into t_log(name, ok, detail) values ('cancel writes no void row', n = 0, n::text);
  perform set_config('role', 'postgres', true);

  -- rebuilding the game's lines (or remaking the fixture) refunds both open picks on it
  delete from public.stakes_lines where fixture = fx;
  select coins into b2 from public.stakes_wallets where user_id = u;
  insert into t_log(name, ok, detail) values ('deleting the lines refunds the open picks', b2 = b0, b2 || ' against ' || b0);
  select count(*) into n from public.stakes_ledger where user_id = u and reason = 'void';
  insert into t_log(name, ok, detail) values ('one void ledger row per pick', n = 2, n::text);

  -- a settled pick refunds nothing when deleted
  perform set_config('role', 'authenticated', true);
  select s.line_id into l2 from public.stakes_slate() s where s.week = wk and s.kind = 'player' order by s.line_id limit 1;
  perform public.stakes_place(l2, 'over', 40);
  perform set_config('role', 'postgres', true);
  update public.stakes_picks set status = 'lost', payout = 0 where user_id = u and line_id = l2 returning id into pk;
  select coins into b2 from public.stakes_wallets where user_id = u;
  delete from public.stakes_picks where id = pk;
  select coins into b3 from public.stakes_wallets where user_id = u;
  insert into t_log(name, ok, detail) values ('a settled pick refunds nothing', b3 = b2, b2 || ' then ' || b3);

  -- the trigger switch does not leak past cancel within one transaction
  insert into t_log(name, ok, detail) values ('no_refund switch is off again', coalesce(current_setting('stakes.no_refund', true), '') <> 'on', coalesce(current_setting('stakes.no_refund', true), 'unset'));
end $$;
select name, ok, detail from t_log order by n;
