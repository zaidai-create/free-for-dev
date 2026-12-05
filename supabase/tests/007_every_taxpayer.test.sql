-- Returns for firms and companies: the right registration number, the income heads' shape,
-- and that a return with only business income can go for review.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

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
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'partner@kinds.test'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@kinds.test'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@kinds.test'),
  ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'taxpayer@kinds.test'),
  ('00000000-0000-0000-0000-0000000000b6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@kinds.test');
update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set firm_role = 'staff' where id in ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b3');
insert into public.clients (id, name) values
  ('00000000-0000-0000-0000-0000000000d1', 'Ayesha Khan'),
  ('00000000-0000-0000-0000-0000000000d2', 'Other Person');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b3', 'reviewer'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b5', 'client_viewer'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b6', 'client_viewer');


select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$insert into public.tax_returns (id, client_id, tax_year, taxpayer_name, taxpayer_kind, ntn, income_heads)
    values ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000d1', 2026, 'Indus Traders (Pvt) Ltd', 'company', '1234567-8',
            '{"businessProfit": 5000000000, "turnover": 200000000000, "companyKind": "small"}')
    returning 'ok'$$),
  'ok', 'the accountant starts a company return with its NTN');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$insert into public.tax_returns (client_id, tax_year, taxpayer_name, taxpayer_kind)
    values ('00000000-0000-0000-0000-0000000000d1', 2026, 'No NTN Ltd', 'company') returning 'ok'$$),
  'ERROR:23514', 'a company return needs an NTN');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$insert into public.tax_returns (client_id, tax_year, taxpayer_name, taxpayer_kind, ntn, cnic_masked)
    values ('00000000-0000-0000-0000-0000000000d1', 2026, 'Both', 'aop', '1234567-8', '35202-•••••••-1') returning 'ok'$$),
  'ERROR:23514', 'a firm return carries an NTN, not a CNIC');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$insert into public.tax_returns (client_id, tax_year, taxpayer_name) values
    ('00000000-0000-0000-0000-0000000000d1', 2026, 'No CNIC') returning 'ok'$$),
  'ERROR:23514', 'an individual return still needs the masked CNIC');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$insert into public.tax_returns (client_id, tax_year, taxpayer_name, taxpayer_kind, ntn) values
    ('00000000-0000-0000-0000-0000000000d1', 2026, 'Bad NTN', 'aop', '12345') returning 'ok'$$),
  'ERROR:23514', 'an NTN must look like 1234567-8');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$update public.tax_returns set income_heads = '[1, 2]' where id = '00000000-0000-0000-0000-0000000000f7' returning 'ok'$$),
  'ERROR:23514', 'the income heads must be an object');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b5',
  $$update public.tax_returns set income_heads = '{}' where id = '00000000-0000-0000-0000-0000000000f7' returning 'ok'$$),
  null, 'the taxpayer cannot change the figures');

select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000f7', 'in_review')).status::text$$),
  'in_review', 'a return with only business income can go for review');

select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$insert into public.tax_returns (id, client_id, tax_year, taxpayer_name, taxpayer_kind, ntn, income_heads)
    values ('00000000-0000-0000-0000-0000000000f8', '00000000-0000-0000-0000-0000000000d1', 2026, 'Empty & Co', 'aop', '7654321-0',
            '{"minimumTaxPercent": 1.25, "zakat": 500000, "turnover": 900000000}')
    returning 'ok'$$),
  'ok', 'a firm return starts');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$select (public.set_return_status('00000000-0000-0000-0000-0000000000f8', 'in_review')).status::text$$),
  'ERROR:22023', 'settings, turnover and allowances alone are not income');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$update public.tax_returns set income_heads = income_heads || '{"capitalGains": [{"asset": "flat", "acquiredOn": "2023-06-01", "disposedOn": "2025-01-01", "gain": 100}]}'
    where id = '00000000-0000-0000-0000-0000000000f8' returning (public.set_return_status(id, 'in_review')).status::text$$),
  'in_review', 'a capital gain counts as income');

select * from finish();
rollback;
