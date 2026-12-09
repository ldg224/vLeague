-- One scheduled job a minute instead of three (9 Dec 2026, the user: log ingestion was near double the free plan).
-- pg_cron writes a "starting" and a "completed" line to the Postgres log for every run, and Supabase doesn't let a project switch that
-- off (cron.log_statement is a server setting), so fewer runs means fewer lines. The three every-minute jobs (lock line-ups, settle
-- Stakes, the Office's queued moves) now run in turn from one job, still every minute. A failure in one is written to the log as a
-- warning and the others still run. The draft timer (vleague-draft-tick) is switched off separately until the next draft.

create or replace function public.cron_every_minute() returns void
language plpgsql security definer set search_path = public as $$
begin
  begin perform public.lock_due_weeks();
  exception when others then raise warning 'cron_every_minute: lock_due_weeks failed: %', sqlerrm; end;
  begin perform public.stakes_settle_due();
  exception when others then raise warning 'cron_every_minute: stakes_settle_due failed: %', sqlerrm; end;
  begin perform public.office_process_queue();
  exception when others then raise warning 'cron_every_minute: office_process_queue failed: %', sqlerrm; end;
end $$;
revoke all on function public.cron_every_minute() from public, anon, authenticated;

select cron.schedule('vleague-every-minute', '* * * * *', 'select public.cron_every_minute();');
select cron.unschedule(jobname) from cron.job where jobname in ('vleague-lock-weeks', 'vleague-stakes-settle', 'vleague-office-queue');
