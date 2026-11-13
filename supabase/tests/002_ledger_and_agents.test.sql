-- Ledger posting rules, approval side effects and isolation of the agent tables.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

create schema tests;
create function tests.run_as(p_uid uuid, p_sql text) returns text
language plpgsql
as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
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
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'partner@firm.test'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@firm.test'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@firm.test'),
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@client-one.test');
update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set firm_role = 'staff'
where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');

insert into public.clients (id, name, status) values
  ('00000000-0000-0000-0000-0000000000c1', 'Client One', 'active'),
  ('00000000-0000-0000-0000-0000000000c2', 'Client Two', 'active');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a3', 'reviewer'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a5', 'client_viewer');

insert into public.accounts (id, client_id, code, name, type) values
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-0000000000c1', '1110', 'Bank', 'asset'),
  ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-0000000000c1', '5300', 'Rent', 'expense'),
  ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-0000000000c1', '4100', 'Sales', 'income'),
  ('00000000-0000-0000-0000-00000000b009', '00000000-0000-0000-0000-0000000000c2', '1110', 'Bank', 'asset');
insert into public.reporting_periods (client_id, period_start, period_end, status, closed_at) values
  ('00000000-0000-0000-0000-0000000000c1', '2026-09-01', '2026-09-30', 'closed', now()),
  ('00000000-0000-0000-0000-0000000000c1', '2026-10-01', '2026-10-31', 'open', null);

-- Balanced rent draft, an unbalanced draft, and a draft dated in a closed month.
insert into public.journal_entries (id, client_id, entry_date, memo) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c1', '2026-10-05', 'October rent'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000c1', '2026-10-06', 'Broken entry'),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000c1', '2026-09-15', 'Late September bill');
insert into public.journal_lines (entry_id, client_id, account_id, debit_paisa, credit_paisa) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b002', 18500000, 0),
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b001', 0, 18500000),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b002', 100000, 0),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b001', 0, 90000),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b002', 5000, 0),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b001', 0, 5000);

select throws_ok(
  $$insert into public.journal_lines (entry_id, client_id, account_id, debit_paisa)
    values ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b009', 1)$$,
  '23514', null, 'a line cannot use another client''s account');
select throws_ok(
  $$insert into public.journal_lines (entry_id, client_id, account_id, debit_paisa, credit_paisa)
    values ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b002', 5, 5)$$,
  '23514', null, 'a line is either a debit or a credit, not both');

insert into public.approvals (id, client_id, subject_type, subject_id, summary) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000c1', 'journal_draft', '00000000-0000-0000-0000-00000000e001', 'Rent'),
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000c1', 'journal_draft', '00000000-0000-0000-0000-00000000e002', 'Broken'),
  ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000c1', 'journal_draft', '00000000-0000-0000-0000-00000000e003', 'Closed month');

-- Users cannot write the ledger directly.
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$insert into public.journal_entries (client_id, entry_date, memo) values ('00000000-0000-0000-0000-0000000000c1', '2026-10-01', 'x') returning 1$$),
  'ERROR:42501', 'an accountant cannot write a journal entry directly');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$update public.journal_entries set status = 'posted' returning 1$$),
  'ERROR:42501', 'a reviewer cannot post by updating the table');

-- Approving posts; the books must balance and the month must be open.
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-00000000f001', 'approved')).status$$),
  'approved', 'the reviewer approves the rent entry');
select is((select status::text from public.journal_entries where id = '00000000-0000-0000-0000-00000000e001'),
  'posted', 'approving a journal draft posts it');
select is((select posted_by::text from public.journal_entries where id = '00000000-0000-0000-0000-00000000e001'),
  '00000000-0000-0000-0000-0000000000a3', 'the posted entry records who approved it');
select is((select total_paisa from public.journal_entries where id = '00000000-0000-0000-0000-00000000e001'),
  18500000::bigint, 'the posted total is the debit total');

select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-00000000f002', 'approved')).status$$),
  'ERROR:22023', 'an unbalanced entry cannot be approved');
select is((select status::text from public.approvals where id = '00000000-0000-0000-0000-00000000f002'),
  'pending', 'the failed approval stays pending');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-00000000f003', 'approved')).status$$),
  'ERROR:22023', 'an entry in a closed month cannot be posted');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-00000000f002', 'rejected', 'Credit is short by Rs 100')).status$$),
  'rejected', 'the reviewer can reject the broken entry');
select is((select status::text from public.journal_entries where id = '00000000-0000-0000-0000-00000000e002'),
  'rejected', 'rejecting marks the draft rejected');

-- Posted books are permanent.
select throws_ok($$update public.journal_entries set total_paisa = 1 where id = '00000000-0000-0000-0000-00000000e001'$$,
  '42501', null, 'a posted entry cannot be edited, even by the owner');
select throws_ok($$delete from public.journal_entries where id = '00000000-0000-0000-0000-00000000e001'$$,
  '42501', null, 'a journal entry cannot be deleted');
select throws_ok($$delete from public.journal_lines where entry_id = '00000000-0000-0000-0000-00000000e001'$$,
  '42501', null, 'journal lines cannot be deleted');

-- Reversal.
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.reverse_journal_entry('00000000-0000-0000-0000-00000000e001', 'Wrong month')).status$$),
  'ERROR:42501', 'an accountant cannot reverse a posted entry');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.reverse_journal_entry('00000000-0000-0000-0000-00000000e001', 'Booked to the wrong account')).status$$),
  'posted', 'the reviewer reverses with a mirrored posted entry');
select is((select status::text from public.journal_entries where id = '00000000-0000-0000-0000-00000000e001'),
  'reversed', 'the original is marked reversed');
select is(
  (select sum(debit_paisa) - sum(credit_paisa) from public.ledger_monthly('00000000-0000-0000-0000-0000000000c1') where account_code = '5300'),
  0::numeric, 'after the reversal, rent nets to zero in the ledger');

-- Bank match approval updates the bank line and the invoice.
insert into public.invoices (id, client_id, kind, counterparty, number, issue_date, due_date, total_paisa) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000c1', 'receivable', 'Al-Karam Stores', 'INV-101', '2026-10-01', '2026-10-31', 50000000);
insert into public.bank_transactions (id, client_id, txn_date, description, amount_paisa, dedupe_key) values
  ('00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-0000000000c1', '2026-10-20', 'IBFT AL KARAM', 50000000, 'k1');
insert into public.bank_matches (id, client_id, bank_transaction_id, invoice_id, confidence) values
  ('00000000-0000-0000-0000-00000000cc01', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-00000000aa01', 0.97);
insert into public.approvals (id, client_id, subject_type, subject_id, summary) values
  ('00000000-0000-0000-0000-00000000f004', '00000000-0000-0000-0000-0000000000c1', 'bank_match', '00000000-0000-0000-0000-00000000cc01', 'Match');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.decide_approval('00000000-0000-0000-0000-00000000f004', 'approved')).status$$),
  'approved', 'the reviewer confirms the bank match');
select is((select status::text || '/' || paid_paisa from public.invoices where id = '00000000-0000-0000-0000-00000000aa01'),
  'paid/50000000', 'the matched receipt marks the invoice paid');

-- Tax rules need a person, a rate and a source.
insert into public.tax_rules (id, client_id, code, name, tax_kind, effective_from) values
  ('00000000-0000-0000-0000-00000000dd01', '00000000-0000-0000-0000-0000000000c1', 'ST', 'Sales tax on supplies', 'sales_tax', '2026-07-01');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2',
  $$select (public.approve_tax_rule('00000000-0000-0000-0000-00000000dd01', 1800, 'Notification X')).status$$),
  'ERROR:42501', 'an accountant cannot approve a tax rate');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.approve_tax_rule('00000000-0000-0000-0000-00000000dd01', 1800, '')).status$$),
  'ERROR:22023', 'a rate needs a stated source');

-- Isolation and the queue.
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5', 'select count(*) from public.journal_entries'),
  '0', 'a client user does not see the working ledger');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a5', 'select count(*) from public.invoices'),
  '1', 'a client user sees their own invoices');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a2', 'select count(*) from public.claim_agent_task()'),
  'ERROR:42501', 'only the agent service can claim queued work');

select * from finish();
rollback;
