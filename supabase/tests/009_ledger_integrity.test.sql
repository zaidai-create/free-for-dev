-- Ledger integrity: reversals are dated in Pakistan time and keep the source document; the
-- trial balance always balances; the raw ledger is visible only to the client's staff.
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

-- a1 partner, a3 reviewer, a5 client one's viewer, a6 client two's viewer
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'partner@gl.test'),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@gl.test'),
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@gl-one.test'),
  ('00000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@gl-two.test');
update public.profiles set firm_role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set firm_role = 'staff' where id = '00000000-0000-0000-0000-0000000000a3';
insert into public.clients (id, name, status) values
  ('00000000-0000-0000-0000-0000000000c1', 'GL One', 'active'),
  ('00000000-0000-0000-0000-0000000000c2', 'GL Two', 'active');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a3', 'reviewer'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a5', 'client_viewer'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a6', 'client_viewer');
insert into public.accounts (id, client_id, code, name, type) values
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-0000000000c1', '1110', 'Bank', 'asset'),
  ('00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-0000000000c1', '5300', 'Rent', 'expense'),
  ('00000000-0000-0000-0000-00000000b003', '00000000-0000-0000-0000-0000000000c1', '4100', 'Sales', 'income');
insert into public.documents (id, client_id, storage_path, original_filename, mime_type, size_bytes, sha256) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1/rent.pdf',
   'rent.pdf', 'application/pdf', 100, repeat('a', 64));

-- A rent bill posted from its document, and a sale. Posted here directly as the owner, the way
-- an approval posts them.
insert into public.journal_entries (id, client_id, entry_date, memo, source_document_id) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c1', '2026-10-05', 'October rent', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000c1', '2026-10-09', 'Cash sale', null);
insert into public.journal_lines (entry_id, client_id, account_id, debit_paisa, credit_paisa) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b002', 18500000, 0),
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b001', 0, 18500000),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b001', 2500000, 0),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000b003', 0, 2500000);
select private.post_journal_entry('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a3');
select private.post_journal_entry('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000a3');

-- Reverse the rent.
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.reverse_journal_entry('00000000-0000-0000-0000-00000000e001', 'Booked to the wrong client')).status::text$$),
  'posted', 'the reviewer reverses the rent');
select is((select entry_date from public.journal_entries where reversal_of = '00000000-0000-0000-0000-00000000e001'),
  (now() at time zone 'Asia/Karachi')::date, 'the reversal is dated today in Pakistan, not in UTC');
select is((select source_document_id from public.journal_entries where reversal_of = '00000000-0000-0000-0000-00000000e001'),
  '00000000-0000-0000-0000-0000000000d1'::uuid, 'the reversal points at the same source document');
select is((select reasoning from public.journal_entries where reversal_of = '00000000-0000-0000-0000-00000000e001'),
  'Booked to the wrong client', 'the reason is kept on the reversal');
select is((select string_agg(distinct l.description, ',') from public.journal_lines l
  join public.journal_entries e on e.id = l.entry_id where e.reversal_of = '00000000-0000-0000-0000-00000000e001'),
  'Reversal', 'a line with no note is labelled Reversal, not left dangling');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.reverse_journal_entry('00000000-0000-0000-0000-00000000e001', 'Again')).status::text$$),
  'ERROR:22023', 'an entry cannot be reversed twice');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.reverse_journal_entry('00000000-0000-0000-0000-00000000e002', '   ')).status::text$$),
  'ERROR:22023', 'a reason is required');

-- With today's month closed, a reversal cannot be posted into it.
insert into public.reporting_periods (client_id, period_start, period_end, status, closed_at) values
  ('00000000-0000-0000-0000-0000000000c1', date_trunc('month', (now() at time zone 'Asia/Karachi'))::date,
   (date_trunc('month', (now() at time zone 'Asia/Karachi')) + interval '1 month - 1 day')::date, 'closed', now());
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select (public.reverse_journal_entry('00000000-0000-0000-0000-00000000e002', 'Duplicate sale')).status::text$$),
  'ERROR:22023', 'no reversal into a closed month');
select is((select status::text from public.journal_entries where id = '00000000-0000-0000-0000-00000000e002'),
  'posted', 'the refused reversal leaves the original posted');

-- Trial balance: debits equal credits; the reversed rent nets to nil.
select is(
  (select sum(debit_paisa) - sum(credit_paisa) from public.ledger_monthly('00000000-0000-0000-0000-0000000000c1')),
  0::numeric, 'the trial balance balances');
select is(
  (select sum(debit_paisa) - sum(credit_paisa) from public.ledger_monthly('00000000-0000-0000-0000-0000000000c1') where account_code = '5300'),
  0::numeric, 'rent nets to nil after its reversal');

-- Who sees the ledger: the client's staff. Client users get reports, not the raw journals.
select is(tests.run_as('00000000-0000-0000-0000-0000000000a3',
  $$select count(*)::text from public.ledger_monthly('00000000-0000-0000-0000-0000000000c1')$$),
  (select count(*)::text from public.ledger_monthly('00000000-0000-0000-0000-0000000000c1')), 'the client''s reviewer sees its whole ledger');
select is(tests.run_as('00000000-0000-0000-0000-0000000000a6',
  $$select count(*)::text from public.ledger_monthly('00000000-0000-0000-0000-0000000000c1')$$),
  '0', 'another client''s user sees none of it');

select * from finish();
rollback;
