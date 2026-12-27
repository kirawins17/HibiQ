-- Pest Control: a report is deleted 90 days after it came in, and so is its picture.
-- Rows go here, once a day. Picture files can only go through the storage API: that is the function pest-clean.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create function public.pest_expire() returns void language sql set search_path = '' as $$
  delete from public.pest_reports where created_at < now() - interval '90 days';
  delete from public.pest_people p where p.created_at < now() - interval '90 days'
    and not exists (select 1 from public.pest_reports r where r.report_id = p.report_id);
  delete from public.pest_sends where at < now() - interval '1 day';
$$;
revoke all on function public.pest_expire() from public, anon, authenticated;

select cron.schedule('pest-expire', '20 3 * * *', 'select public.pest_expire()');
-- The pictures, with the address of your own project:
--   select cron.schedule('pest-clean', '25 3 * * *', $$select net.http_post('https://<project>.supabase.co/functions/v1/pest-clean')$$);
