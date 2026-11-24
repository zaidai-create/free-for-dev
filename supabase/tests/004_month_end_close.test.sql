-- Month-end close: only the allowed moves, by the right people, and nothing closes with work open.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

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

-- a1 partner, a2 accountant, a3 reviewer, a5 client user
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'partner@close.test'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@close.test'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@close.test'),
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@close.test');
update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set firm_role = 'staff' where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');
insert into public.clients (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Close Co');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a3', 'reviewer'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a5', 'client_viewer');
insert into public.reporting_periods (id, client_id, period_start, period_end) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1', '2026-10-01', '2026-10-31');
-- One unmatched bank line in October blocks the close.
insert into public.bank_transactions (id, client_id, txn_date, description, amount_paisa, dedupe_key) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', '2026-10-15', 'TRANSFER', -100000, 'close-test-1');

select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$update public.reporting_periods set status = 'closed', closed_at = now() where id = '00000000-0000-0000-0000-0000000000f1' returning 1$$),
  'ERROR:42501', 'a direct update of the status is not allowed any more');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'in_review')).status::text$$),
  'ERROR:42501', 'a client user cannot move the month');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'closed')).status::text$$),
  'ERROR:22023', 'an open month cannot jump straight to closed');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'in_review')).status::text$$),
  'in_review', 'the accountant sends the month for review');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'closed')).status::text$$),
  'ERROR:42501', 'the accountant cannot close it');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select string_agg(code, ',') from public.period_close_blockers('00000000-0000-0000-0000-0000000000f1')$$),
  'unmatched_bank', 'the unmatched bank line is listed as a blocker');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$select count(*)::text from public.period_close_blockers('00000000-0000-0000-0000-0000000000f1')$$),
  '1', 'the client user can see what is blocking the close');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'closed')).status::text$$),
  'ERROR:P0001', 'the reviewer cannot close while a bank line is unmatched');

update public.bank_transactions set status = 'ignored' where id = '00000000-0000-0000-0000-0000000000b1';
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'closed')).status::text$$),
  'closed', 'with nothing open the reviewer closes the month');
select isnt((select closed_at from public.reporting_periods where id = '00000000-0000-0000-0000-0000000000f1'), null,
  'the close time is recorded');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'open', 'typo')).status::text$$),
  'ERROR:42501', 'a reviewer cannot reopen a closed month');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a1',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'open', '  ')).status::text$$),
  'ERROR:22023', 'a partner must give a reason to reopen');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a1',
  $$select (public.set_period_status('00000000-0000-0000-0000-0000000000f1', 'open', 'Late bill from supplier')).status::text$$),
  'open', 'a partner reopens with a reason');
select is((select count(*)::int from public.audit_log where entity_id = '00000000-0000-0000-0000-0000000000f1' and action like 'period_%'),
  3, 'review, close and reopen are each in the audit log');

select * from finish();
rollback;
