-- Budgets: only the client's staff set them, only on its own income and expense accounts;
-- amounts are not negative; 0 removes; every change is audited; nobody else reads them.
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

-- d2 accountant on client one, d4 accountant on client two, d5 client one's viewer
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'acc@bud.test'),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'acc2@bud.test'),
  ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@bud-one.test');
update public.profiles set firm_role = 'staff'
where id in ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d4');
insert into public.clients (id, name, status) values
  ('00000000-0000-0000-0000-0000000000c1', 'Bud One', 'active'),
  ('00000000-0000-0000-0000-0000000000c2', 'Bud Two', 'active');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d4', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d5', 'client_viewer');
insert into public.accounts (id, client_id, code, name, type, is_group) values
  ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-0000000000c1', '4100', 'Sales', 'income', false),
  ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-0000000000c1', '5300', 'Rent', 'expense', false),
  ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-0000000000c1', '1110', 'Bank', 'asset', false),
  ('00000000-0000-0000-0000-00000000a004', '00000000-0000-0000-0000-0000000000c1', '5000', 'Expenses', 'expense', true),
  ('00000000-0000-0000-0000-00000000a005', '00000000-0000-0000-0000-0000000000c2', '5300', 'Rent', 'expense', false);

select is(tests.run_as('00000000-0000-0000-0000-0000000000d2', $$select public.set_budget('00000000-0000-0000-0000-0000000000c1',
  '2026-07-01', 12, '[{"account_id": "00000000-0000-0000-0000-00000000a001", "amount_paisa": 500000000},
                      {"account_id": "00000000-0000-0000-0000-00000000a002", "amount_paisa": 18500000}]')::text$$),
  '24', 'the accountant sets sales and rent for the twelve months of the tax year');
select is((select sum(amount_paisa) from public.budgets where account_id = '00000000-0000-0000-0000-00000000a002'),
  222000000::numeric, 'rent is budgeted at Rs 185,000 in each of the twelve months');
select is(tests.run_as('00000000-0000-0000-0000-0000000000d2', $$select public.set_budget('00000000-0000-0000-0000-0000000000c1',
  '2026-12-01', 1, '[{"account_id": "00000000-0000-0000-0000-00000000a002", "amount_paisa": 20000000}]')::text$$),
  '1', 'one month can be changed on its own');
select is(tests.run_as('00000000-0000-0000-0000-0000000000d2', $$select public.set_budget('00000000-0000-0000-0000-0000000000c1',
  '2027-06-01', 1, '[{"account_id": "00000000-0000-0000-0000-00000000a002", "amount_paisa": 0}]')::text$$),
  '1', '0 removes the budget for that month');
select is((select count(*)::int from public.budgets where account_id = '00000000-0000-0000-0000-00000000a002'), 11, 'leaving eleven months of rent');

select is(tests.run_as('00000000-0000-0000-0000-0000000000d2', $$select public.set_budget('00000000-0000-0000-0000-0000000000c1',
  '2026-07-01', 1, '[{"account_id": "00000000-0000-0000-0000-00000000a003", "amount_paisa": 100}]')::text$$),
  'ERROR:22023', 'a bank account takes no budget');
select is(tests.run_as('00000000-0000-0000-0000-0000000000d2', $$select public.set_budget('00000000-0000-0000-0000-0000000000c1',
  '2026-07-01', 1, '[{"account_id": "00000000-0000-0000-0000-00000000a004", "amount_paisa": 100}]')::text$$),
  'ERROR:22023', 'nor does a group account');
select is(tests.run_as('00000000-0000-0000-0000-0000000000d2', $$select public.set_budget('00000000-0000-0000-0000-0000000000c1',
  '2026-07-01', 1, '[{"account_id": "00000000-0000-0000-0000-00000000a005", "amount_paisa": 100}]')::text$$),
  'ERROR:22023', 'nor another client''s account');
select is(tests.run_as('00000000-0000-0000-0000-0000000000d2', $$select public.set_budget('00000000-0000-0000-0000-0000000000c1',
  '2026-07-15', 1, '[{"account_id": "00000000-0000-0000-0000-00000000a002", "amount_paisa": -5}]')::text$$),
  'ERROR:22023', 'months start on the 1st and amounts are not negative');
select is(tests.run_as('00000000-0000-0000-0000-0000000000d4', $$select public.set_budget('00000000-0000-0000-0000-0000000000c1',
  '2026-07-01', 1, '[{"account_id": "00000000-0000-0000-0000-00000000a002", "amount_paisa": 1}]')::text$$),
  'ERROR:42501', 'another client''s accountant cannot set this budget');

select is(tests.run_as('00000000-0000-0000-0000-0000000000d5', $$select count(*)::text from public.budgets$$),
  '0', 'the client user does not see budgets');
select is(tests.run_as('00000000-0000-0000-0000-0000000000d2', $$insert into public.budgets (client_id, account_id, month, amount_paisa)
  values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000a002', '2028-01-01', 1) returning 'inserted'$$),
  'ERROR:42501', 'nobody writes to the table directly');
select ok((select count(*) >= 26 from public.audit_log where entity_type = 'budgets'
  and client_id = '00000000-0000-0000-0000-0000000000c1'), 'every budget change is in the audit log');

select * from finish();
rollback;
