-- AI usage: only the worker writes it, only partners read it, and the summary adds it up by
-- day in Pakistan time.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create schema tests;
create function tests.run_as(p_uid uuid, p_sql text) returns text
language plpgsql
as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    execute p_sql into v;
  exception when others then
    v := 'ERROR:' || sqlstate;
  end;
  reset role;
  return v;
end;
$$;

-- e1 partner, e2 staff accountant on the client, e3 the client's own user
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'partner@use.test'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'acc@use.test'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@use-one.test');
update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000e1';
update public.profiles set firm_role = 'staff' where id = '00000000-0000-0000-0000-0000000000e2';
insert into public.clients (id, name, status) values ('00000000-0000-0000-0000-0000000000c1', 'Use One', 'active');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000e2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000e3', 'client_viewer');

-- The worker (service role) records three calls; 31/10/2026 23:30 in Karachi is still October there.
set local role service_role;
insert into public.ai_usage (client_id, agent, purpose, provider, model, input_tokens, output_tokens, ok, created_at) values
  ('00000000-0000-0000-0000-0000000000c1', 'document_intelligence', 'extract_document', 'gemini', 'gemini-2.5-flash', 1800, 420, true, '2026-10-31 18:30:00+00'),
  ('00000000-0000-0000-0000-0000000000c1', 'document_intelligence', 'extract_document', 'gemini', 'gemini-2.5-flash', 1700, 0, false, '2026-10-20 09:00:00+00'),
  ('00000000-0000-0000-0000-0000000000c1', 'cfo_assistant', 'classify_question', 'gemini', 'gemini-2.5-flash-lite', 300, 40, true, '2026-11-01 05:00:00+00');
reset role;
select is((select count(*)::int from public.ai_usage), 3, 'the worker records every call');

select is(tests.run_as('00000000-0000-0000-0000-0000000000e1', $$select count(*)::text from public.ai_usage$$), '3', 'a partner sees the usage');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e2', $$select count(*)::text from public.ai_usage$$), '0', 'other staff do not');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e3', $$select count(*)::text from public.ai_usage$$), '0', 'nor does the client user');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$insert into public.ai_usage (agent, purpose, provider, model) values ('x', 'y', 'gemini', 'm') returning 'inserted'$$),
  'ERROR:42501', 'not even a partner writes usage by hand');

select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select format('%s/%s/%s/%s', calls, failed, input_tokens, output_tokens) from public.ai_usage_summary('2026-10-01', '2026-10-31')
    where model = 'gemini-2.5-flash'$$),
  '2/1/3500/420', 'October adds up by Pakistan date, failed calls counted apart');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select count(*)::text from public.ai_usage_summary('2026-10-01', '2026-10-31')$$),
  '1', 'the November call is not in October');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e2',
  $$select count(*)::text from public.ai_usage_summary('2026-01-01', '2026-12-31')$$),
  '0', 'the summary shows staff nothing');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select count(*)::text from public.ai_usage where input_tokens < 0$$), '0', 'counts are never negative');

select * from finish();
rollback;
