-- Personal tax returns: who can see, change, approve, confirm and file, and that nothing skips a step.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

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
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'partner@itr.test'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@itr.test'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@itr.test'),
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'taxpayer@itr.test'),
  ('00000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@itr.test');
update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set firm_role = 'staff' where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');
insert into public.clients (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ayesha Khan'),
  ('00000000-0000-0000-0000-0000000000c2', 'Other Person');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a3', 'reviewer'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a5', 'client_viewer'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a6', 'client_viewer');

-- Creating
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.tax_returns (id, client_id, tax_year, taxpayer_name, cnic_masked, salary_paisa)
    values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 2026, 'Ayesha Khan', '35202-•••••••-1', 250000000)
    returning 'ok'$$),
  'ok', 'the accountant creates a draft');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.tax_returns (client_id, tax_year, taxpayer_name, cnic_masked) values
    ('00000000-0000-0000-0000-0000000000c1', 2026, 'Full CNIC', '35202-1234567-1') returning 'ok'$$),
  'ERROR:23514', 'a full CNIC is refused; only the masked form is stored');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$insert into public.tax_returns (client_id, tax_year, taxpayer_name, cnic_masked) values
    ('00000000-0000-0000-0000-0000000000c1', 2026, 'Self', '35202-•••••••-1') returning 'ok'$$),
  'ERROR:42501', 'the taxpayer cannot create returns');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.tax_returns (client_id, tax_year, taxpayer_name, cnic_masked, status) values
    ('00000000-0000-0000-0000-0000000000c1', 2026, 'Sneaky', '35202-•••••••-1', 'approved') returning 'ok'$$),
  'ERROR:42501', 'a return cannot be created already approved');

-- Seeing
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$select count(*)::text from public.tax_returns$$), '1', 'the taxpayer sees their own return');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a6',
  $$select count(*)::text from public.tax_returns$$), '0', 'another client''s user sees nothing');

-- Editing
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$update public.tax_returns set bank_profit_paisa = 10000000 where id = '00000000-0000-0000-0000-0000000000e1' returning 'ok'$$),
  'ok', 'staff edit a draft');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$update public.tax_returns set status = 'approved' where id = '00000000-0000-0000-0000-0000000000e1' returning 'ok'$$),
  'ERROR:42501', 'the status cannot be set directly');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$update public.tax_returns set salary_paisa = 1 where id = '00000000-0000-0000-0000-0000000000e1' returning 'ok'$$),
  null, 'the taxpayer cannot change figures');

-- Review and approval
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000e1', 'approved')).status::text$$),
  'ERROR:22023', 'a draft cannot jump to approved');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000e1', 'in_review')).status::text$$),
  'in_review', 'the reviewer sends it for review');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000e1', 'approved')).status::text$$),
  'ERROR:42501', 'the reviewer cannot approve a return they sent for review');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$update public.tax_returns set salary_paisa = 1 where id = '00000000-0000-0000-0000-0000000000e1' returning 'ok'$$),
  null, 'figures are locked once in review');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000e1', 'draft')).status::text$$),
  'draft', 'it can be sent back');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000e1', 'in_review')).status::text$$),
  'in_review', 'the accountant sends it again');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000e1', 'approved')).status::text$$),
  'ERROR:42501', 'the accountant cannot approve');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000e1', 'approved')).status::text$$),
  'approved', 'the reviewer approves a return someone else sent');

-- Confirmation and filing
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.mark_return_filed('00000000-0000-0000-0000-0000000000e1', 'ABC-123', (now() at time zone 'Asia/Karachi')::date)).status::text$$),
  'ERROR:22023', 'it cannot be marked filed before the taxpayer confirms');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.confirm_tax_return('00000000-0000-0000-0000-0000000000e1')).client_confirmed_at is not null$$),
  'ERROR:22023', 'staff confirming for the taxpayer must say how');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a6',
  $$select (public.confirm_tax_return('00000000-0000-0000-0000-0000000000e1')).client_confirmed_at is not null$$),
  'ERROR:42501', 'another client''s user cannot confirm it');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5',
  $$select ((public.confirm_tax_return('00000000-0000-0000-0000-0000000000e1')).client_confirmed_at is not null)::text$$),
  'true', 'the taxpayer confirms from their own login');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.mark_return_filed('00000000-0000-0000-0000-0000000000e1', 'abc-123', (now() at time zone 'Asia/Karachi')::date)).iris_reference$$),
  'ABC-123', 'staff mark it filed with the IRIS reference');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a1',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000e1', 'draft')).status::text$$),
  'ERROR:22023', 'a filed return cannot be reopened, not even by a partner');

select ok(
  (select count(*) from public.audit_log where entity_id = '00000000-0000-0000-0000-0000000000e1'
     and action in ('tax_return_in_review', 'tax_return_approved', 'tax_return_confirmed', 'tax_return_filed')) >= 4,
  'every step is in the audit log');

select * from finish();
rollback;
