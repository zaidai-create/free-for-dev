-- Uploads start the pipeline; only staff can retry failed agent work.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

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

-- A task waiting for review is done once its approvals are decided.
insert into public.agent_tasks (id, client_id, agent, status) values
  ('00000000-0000-0000-0000-00000000e0e0', '00000000-0000-0000-0000-0000000000c1', 'bookkeeping', 'awaiting_review');
insert into public.approvals (id, client_id, task_id, subject_type, summary) values
  ('00000000-0000-0000-0000-00000000f0f1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000e0e0', 'note', 'One'),
  ('00000000-0000-0000-0000-00000000f0f2', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000e0e0', 'note', 'Two');
update public.approvals set status = 'approved', decided_at = now(), decided_by = '00000000-0000-0000-0000-0000000000a2'
where id = '00000000-0000-0000-0000-00000000f0f1';
select is((select status::text from public.agent_tasks where id = '00000000-0000-0000-0000-00000000e0e0'),
  'awaiting_review', 'a task with an approval still pending keeps waiting');
update public.approvals set status = 'rejected', decided_at = now(), decided_by = '00000000-0000-0000-0000-0000000000a2', decision_note = 'no'
where id = '00000000-0000-0000-0000-00000000f0f2';
select is((select status::text from public.agent_tasks where id = '00000000-0000-0000-0000-00000000e0e0'),
  'succeeded', 'the task is done once every approval is decided');

select * from finish();
rollback;
