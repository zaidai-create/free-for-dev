-- Tenant isolation and accounting controls for the Stage 1 schema.
-- Each check runs a statement as a specific signed-in user and compares what comes back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

create schema tests;

-- Runs one scalar statement as the given user (null = not signed in) and returns its result
-- as text, or 'ERROR:<sqlstate>' if the database refused it.
create function tests.run_as(p_uid uuid, p_sql text) returns text
language plpgsql
as $$
declare
  v text;
begin
  if p_uid is null then
    perform set_config('request.jwt.claims', '', true);
    set local role anon;
  else
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', p_uid, 'role', 'authenticated')::text,
      true
    );
    set local role authenticated;
  end if;
  begin
    execute p_sql into v;
  exception when others then
    v := 'ERROR:' || sqlstate;
  end;
  reset role;
  return v;
end;
$$;

-- People --------------------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'partner@firm.test'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@firm.test'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@firm.test'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other-staff@firm.test'),
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@client-one.test'),
  ('00000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@nowhere.test');

select is(
  (select count(*)::int from public.profiles where firm_role = 'external' and email like '%.test' and id::text like '00000000-0000-0000-0000-0000000000a%'),
  6,
  'every new user gets a profile and starts as external'
);

update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set firm_role = 'staff'
where id in (
  '00000000-0000-0000-0000-0000000000a2',
  '00000000-0000-0000-0000-0000000000a3',
  '00000000-0000-0000-0000-0000000000a4'
);

-- Two clients ---------------------------------------------------------------------------------
insert into public.clients (id, name, status) values
  ('00000000-0000-0000-0000-0000000000c1', 'Client One', 'active'),
  ('00000000-0000-0000-0000-0000000000c2', 'Client Two', 'active');

insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a3', 'reviewer'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a5', 'client_viewer'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a4', 'accountant');

select throws_ok(
  $$insert into public.client_members (client_id, user_id, role)
    values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a6', 'accountant')$$,
  '23514',
  null,
  'an external user cannot be made an accountant'
);

insert into public.documents (id, client_id, storage_path, original_filename, mime_type, size_bytes, sha256) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'c1/a.pdf', 'a.pdf', 'application/pdf', 1000, repeat('a', 64)),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'c2/b.pdf', 'b.pdf', 'application/pdf', 1000, repeat('b', 64));

insert into public.agent_tasks (id, client_id, agent, status) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'bookkeeping', 'awaiting_review'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c2', 'bookkeeping', 'failed');

insert into public.approvals (id, client_id, task_id, subject_type, summary) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000e1', 'journal_draft', 'Rent for October'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000e1', 'journal_draft', 'Electricity bill'),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000e2', 'journal_draft', 'Other client entry');

-- Not signed in -------------------------------------------------------------------------------
select is(tests.run_as(null, 'select count(*) from public.clients'), 'ERROR:42501',
  'a visitor who is not signed in cannot read clients');
select is(tests.run_as(null, 'select public.dashboard_overview()'), 'ERROR:42501',
  'a visitor who is not signed in cannot call the dashboard function');

-- Accountant on Client One --------------------------------------------------------------------
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2', 'select string_agg(name, '','') from public.clients'),
  'Client One', 'accountant sees only the client they are assigned to');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2', 'select count(*) from public.documents'),
  '1', 'accountant sees only their client''s documents');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select count(*) from public.documents where client_id = '00000000-0000-0000-0000-0000000000c2'$$),
  '0', 'accountant cannot read the other client''s documents even by id');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2', $$select count(*) from public.agent_tasks where agent = 'bookkeeping'$$),
  '1', 'accountant sees only their client''s agent tasks');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2', 'select count(*) from public.approvals'),
  '2', 'accountant sees only their client''s approvals');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.clients (name) values ('Sneaky Client') returning 1$$),
  'ERROR:42501', 'accountant cannot create a client');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$with u as (update public.clients set materiality_threshold_paisa = 99999999 returning 1) select count(*) from u$$),
  '0', 'accountant cannot change a client''s materiality threshold');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$with u as (update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000a2' returning 1) select count(*) from u$$),
  '0', 'accountant cannot promote themselves to admin');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.client_members (client_id, user_id, role)
    values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2', 'accountant') returning 1$$),
  'ERROR:42501', 'accountant cannot assign themselves to another client');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.agent_tasks (client_id, agent, created_by)
    values ('00000000-0000-0000-0000-0000000000c1', 'document_intelligence', '00000000-0000-0000-0000-0000000000a2') returning 1$$),
  '1', 'accountant can queue an agent task for their client');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.agent_tasks (client_id, agent, created_by)
    values ('00000000-0000-0000-0000-0000000000c2', 'document_intelligence', '00000000-0000-0000-0000-0000000000a2') returning 1$$),
  'ERROR:42501', 'accountant cannot queue a task for another client');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.agent_tasks (client_id, agent, created_by, status)
    values ('00000000-0000-0000-0000-0000000000c1', 'bookkeeping', '00000000-0000-0000-0000-0000000000a2', 'succeeded') returning 1$$),
  'ERROR:42501', 'a user cannot insert a task that claims to be finished');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$update public.agent_tasks set status = 'succeeded' returning 1$$),
  'ERROR:42501', 'a user cannot rewrite task results');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$update public.approvals set status = 'approved' returning 1$$),
  'ERROR:42501', 'approvals cannot be changed by a direct update');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.decide_approval('00000000-0000-0000-0000-0000000000f1', 'approved')).status$$),
  'ERROR:42501', 'an accountant who is not the reviewer cannot approve');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select public.dashboard_overview() ->> 'total_clients'$$),
  '1', 'dashboard counts cover only the caller''s clients');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select public.dashboard_overview() ->> 'failed_tasks'$$),
  '0', 'another client''s failed task does not leak into the dashboard');

-- Reviewer on Client One ----------------------------------------------------------------------
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-0000000000f1', 'approved')).status$$),
  'approved', 'the assigned reviewer can approve');
select is(
  (select decided_by::text from public.approvals where id = '00000000-0000-0000-0000-0000000000f1'),
  '00000000-0000-0000-0000-0000000000a3',
  'the approval records who decided it'
);
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-0000000000f1', 'rejected', 'changed my mind')).status$$),
  'ERROR:22023', 'a decided approval cannot be decided again');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-0000000000f2', 'rejected')).status$$),
  'ERROR:22023', 'rejecting needs a note');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-0000000000f2', 'rejected', 'Wrong expense account')).status$$),
  'rejected', 'the reviewer can reject with a note');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-0000000000f3', 'approved')).status$$),
  'ERROR:42501', 'a reviewer cannot decide another client''s approval');
select is(
  (select status::text from public.approvals where id = '00000000-0000-0000-0000-0000000000f3'),
  'pending',
  'the other client''s approval is untouched'
);

-- The client's own user -----------------------------------------------------------------------
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5', 'select string_agg(name, '','') from public.clients'),
  'Client One', 'a client user sees only their own company');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5', 'select count(*) from public.agent_tasks'),
  '0', 'a client user does not see agent tasks');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5', 'select count(*) from public.approvals'),
  '0', 'a client user does not see approvals');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5', 'select count(*) from public.audit_log'),
  '0', 'a client user does not see the audit log');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5', 'select count(*) from public.profiles'),
  '1', 'a client user sees only their own profile');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$insert into public.documents (client_id, storage_path, original_filename, mime_type, size_bytes, sha256, uploaded_by)
    values ('00000000-0000-0000-0000-0000000000c1', 'c1/new.pdf', 'new.pdf', 'application/pdf', 2048, repeat('c', 64), '00000000-0000-0000-0000-0000000000a5') returning 1$$),
  '1', 'a client user can add a document for their own company');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$insert into public.documents (client_id, storage_path, original_filename, mime_type, size_bytes, sha256, uploaded_by)
    values ('00000000-0000-0000-0000-0000000000c2', 'c2/new.pdf', 'new.pdf', 'application/pdf', 2048, repeat('d', 64), '00000000-0000-0000-0000-0000000000a5') returning 1$$),
  'ERROR:42501', 'a client user cannot add a document to another company');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$insert into public.documents (client_id, storage_path, original_filename, mime_type, size_bytes, sha256, uploaded_by)
    values ('00000000-0000-0000-0000-0000000000c1', 'c1/again.pdf', 'again.pdf', 'application/pdf', 2048, repeat('c', 64), '00000000-0000-0000-0000-0000000000a5') returning 1$$),
  'ERROR:23505', 'the same file cannot be stored twice for one client');

-- A signed-in user with no assignment ---------------------------------------------------------
select is(tests.run_as('00000000-0000-0000-0000-0000000000a6', 'select count(*) from public.clients'),
  '0', 'a signed-in user with no assignment sees no clients');

-- Firm admin ----------------------------------------------------------------------------------
select is(tests.run_as('00000000-0000-0000-0000-0000000000a1', 'select count(*) from public.clients'),
  (select count(*)::text from public.clients), 'an admin sees every client');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a1',
  $$insert into public.clients (name) values ('Client Three') returning 1$$),
  '1', 'an admin can create a client');
select is(
  (select actor_id::text from public.audit_log
   where entity_type = 'clients' and action = 'insert' and detail ->> 'name' = 'Client Three'),
  '00000000-0000-0000-0000-0000000000a1',
  'creating a client is written to the audit log with the admin as actor'
);

-- Deactivated staff lose access at once -------------------------------------------------------
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-0000000000a4';
select is(tests.run_as('00000000-0000-0000-0000-0000000000a4', 'select count(*) from public.clients'),
  '0', 'a deactivated employee sees nothing');

-- The audit log is append-only, even for the database owner ------------------------------------
select throws_ok('update public.audit_log set action = ''tampered''', '42501', null,
  'audit log rows cannot be edited');
select throws_ok('delete from public.audit_log', '42501', null,
  'audit log rows cannot be deleted');

select * from finish();
rollback;
