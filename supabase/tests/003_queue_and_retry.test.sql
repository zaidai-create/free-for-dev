-- Uploads start the pipeline; only staff can retry failed agent work.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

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

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@firm.test'),
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@client-one.test');
update public.profiles set firm_role = 'staff' where id = '00000000-0000-0000-0000-0000000000a2';
insert into public.clients (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Client One');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a5', 'client_viewer');

select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$insert into public.documents (client_id, storage_path, original_filename, mime_type, size_bytes, sha256, uploaded_by)
    values ('00000000-0000-0000-0000-0000000000c1', 'c1/x/bill.pdf', 'bill.pdf', 'application/pdf', 10, repeat('e', 64),
            '00000000-0000-0000-0000-0000000000a5') returning 1$$),
  '1', 'a client user can upload a document');
select is((select count(*)::int from public.agent_tasks where agent = 'document_intelligence' and client_id = '00000000-0000-0000-0000-0000000000c1'),
  1, 'the upload queued Document Intelligence even though the client user cannot queue tasks');

insert into public.documents (client_id, storage_path, original_filename, mime_type, size_bytes, sha256)
values ('00000000-0000-0000-0000-0000000000c1', 'pending', 'seed.pdf', 'application/pdf', 10, repeat('f', 64));
select is((select count(*)::int from public.agent_tasks where client_id = '00000000-0000-0000-0000-0000000000c1'), 1, 'a two-step upload does not queue twice');

update public.agent_tasks set status = 'failed', error = 'boom', attempts = 3 where client_id = '00000000-0000-0000-0000-0000000000c1';
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$select (public.retry_agent_task((select id from public.agent_tasks where client_id = '00000000-0000-0000-0000-0000000000c1' limit 1))).status$$),
  'ERROR:42501', 'a client user cannot retry agent work');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.retry_agent_task((select id from public.agent_tasks where client_id = '00000000-0000-0000-0000-0000000000c1' limit 1))).status$$),
  'queued', 'the accountant can retry a failed task');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.retry_agent_task((select id from public.agent_tasks where client_id = '00000000-0000-0000-0000-0000000000c1' limit 1))).status$$),
  'ERROR:22023', 'a task that is not failed cannot be retried');

select * from finish();
rollback;
