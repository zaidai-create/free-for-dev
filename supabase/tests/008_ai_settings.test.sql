-- The firm's AI key: only a partner sets it, it lives in Vault, nobody reads it back through
-- the API, and only the service role (the agent worker) gets it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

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

-- a1 partner, a2 accountant, a3 reviewer, a5 the taxpayer (client user), a6 another client's user
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'partner@ai.test'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@ai.test'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@ai.test'),
  ('00000000-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'taxpayer@ai.test'),
  ('00000000-0000-0000-0000-0000000000e6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@ai.test');
update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000e1';
update public.profiles set firm_role = 'staff' where id in ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e3');
insert into public.clients (id, name) values
  ('00000000-0000-0000-0000-0000000000f1', 'Ayesha Khan'),
  ('00000000-0000-0000-0000-0000000000f2', 'Other Person');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e3', 'reviewer'),
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e5', 'client_viewer'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000e6', 'client_viewer');


select is(tests.run_as('00000000-0000-0000-0000-0000000000e2',
  $$select public.set_ai_settings('gemini', 'gemini-2.5-flash', 'AIzaTESTKEY000000000000000000000000abcd')::text$$),
  'ERROR:42501', 'an accountant cannot set the AI key');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select public.set_ai_settings('gemini', 'gemini-2.5-flash', 'short')::text$$),
  'ERROR:22023', 'something that is not a key is refused');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select public.set_ai_settings('gemini', 'gemini 2.5; drop', 'AIzaTESTKEY000000000000000000000000abcd')::text$$),
  'ERROR:22023', 'a model name with odd characters is refused');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select 'ok' from public.set_ai_settings('gemini', 'gemini-2.5-flash', 'AIzaTESTKEY000000000000000000000000abcd')$$),
  'ok', 'a partner sets the key');
select is((select count(*)::int from vault.decrypted_secrets where decrypted_secret = 'AIzaTESTKEY000000000000000000000000abcd'), 1,
  'the key is in Vault');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select provider || ' ' || model || ' ' || key_hint from public.ai_settings_status()$$),
  'gemini gemini-2.5-flash abcd', 'a partner sees which key is set, by its last four characters');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e2',
  $$select provider || ' ' || coalesce(key_hint, 'hidden') from public.ai_settings_status()$$),
  'gemini hidden', 'the team sees the provider but not the key hint');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e5',
  $$select count(*)::text from public.ai_settings_status()$$),
  '0', 'a client user sees nothing');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select api_key from public.ai_settings_for_worker()$$),
  'ERROR:42501', 'not even a partner can read the key back');
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select count(*)::text from private.ai_settings$$),
  'ERROR:42501', 'the settings table is not reachable through the API');

set local role service_role;
select is((select api_key from public.ai_settings_for_worker()), 'AIzaTESTKEY000000000000000000000000abcd', 'the worker gets the key');
reset role;

do $do$ begin
  perform tests.run_as('00000000-0000-0000-0000-0000000000e1',
    $$select 'ok' from public.set_ai_settings('groq', 'llama-3.3-70b-versatile', 'gsk_SECONDKEY0000000000000000000000wxyz')$$);
end $do$;
select is(tests.run_as('00000000-0000-0000-0000-0000000000e1',
  $$select string_agg(provider || ':' || key_hint, ',') from public.ai_settings_status()$$),
  'groq:wxyz', 'changing the key keeps one setting and replaces the secret');
select is((select count(*)::int from public.audit_log where action = 'ai_settings_changed' and detail::text like '%KEY0000%'), 0,
  'the audit trail never holds the key');

select * from finish();
rollback;
