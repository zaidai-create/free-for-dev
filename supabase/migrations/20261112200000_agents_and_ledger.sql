-- Stage 2-8 data model: what the eight agents read and write.
--
--   * The ledger (journal_entries + journal_lines) is the firm's working books until a client's
--     ERPNext site is connected. An entry is born as a draft and becomes 'posted' only inside
--     decide_approval(), when a reviewer approves it. Posted entries are never edited or
--     deleted; a mistake is reversed with a mirrored entry.
--   * Agents write through the service role (the API worker). Users never insert or update
--     these tables directly: they read them under row level security and change them only
--     through the functions at the end of this file.
--   * Every money column is integer paisa.

-- ---------------------------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------------------------
create type public.journal_status as enum ('draft', 'posted', 'rejected', 'reversed');
create type public.bank_txn_status as enum ('unmatched', 'matched', 'exception', 'ignored');
create type public.match_status as enum ('proposed', 'confirmed', 'rejected');
create type public.invoice_kind as enum ('receivable', 'payable');
create type public.invoice_status as enum ('open', 'partially_paid', 'paid', 'void');
create type public.rule_status as enum ('draft', 'approved', 'retired');
create type public.draft_status as enum ('draft', 'approved', 'discarded');
create type public.event_level as enum ('info', 'warning', 'error');
create type public.ai_provider as enum ('claude', 'sandbox');

alter table public.agent_tasks
  add column next_attempt_at timestamptz,
  add column provider public.ai_provider;
create index agent_tasks_queue_idx on public.agent_tasks (status, next_attempt_at, created_at)
  where status = 'queued';

-- ---------------------------------------------------------------------------------------------
-- Agent 1: what was read from each document
-- ---------------------------------------------------------------------------------------------
create table public.document_extractions (
  document_id uuid primary key references public.documents (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  task_id uuid references public.agent_tasks (id),
  doc_type public.document_type not null,
  vendor_name text,
  vendor_ntn text,
  customer_name text,
  invoice_number text,
  invoice_date date,
  due_date date,
  currency text not null default 'PKR',
  subtotal_paisa bigint check (subtotal_paisa >= 0),
  tax_paisa bigint check (tax_paisa >= 0),
  total_paisa bigint check (total_paisa >= 0),
  line_items jsonb not null default '[]',
  field_confidence jsonb not null default '{}',
  overall_confidence numeric(4, 3) check (overall_confidence between 0 and 1),
  warnings jsonb not null default '[]',
  missing_fields text[] not null default '{}',
  duplicate_of uuid references public.documents (id),
  provider public.ai_provider not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create index document_extractions_client_idx on public.document_extractions (client_id);
create index document_extractions_task_idx on public.document_extractions (task_id);
create index document_extractions_duplicate_idx on public.document_extractions (duplicate_of);
create index document_extractions_created_by_idx on public.document_extractions (created_by);
-- Same supplier, same invoice number: the duplicate check every agent relies on.
create index document_extractions_invoice_key_idx
  on public.document_extractions (client_id, lower(vendor_name), lower(invoice_number));
create trigger document_extractions_set_updated_at before update on public.document_extractions
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Agent 2: the ledger
-- ---------------------------------------------------------------------------------------------
create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  entry_date date not null,
  memo text not null check (btrim(memo) <> ''),
  status public.journal_status not null default 'draft',
  source_document_id uuid references public.documents (id),
  task_id uuid references public.agent_tasks (id),
  reasoning text,
  confidence numeric(4, 3) check (confidence between 0 and 1),
  flags jsonb not null default '[]',
  total_paisa bigint not null default 0 check (total_paisa >= 0),
  posted_at timestamptz,
  posted_by uuid references auth.users (id),
  reversal_of uuid references public.journal_entries (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  check ((status in ('posted', 'reversed')) = (posted_at is not null))
);
create index journal_entries_client_date_idx on public.journal_entries (client_id, entry_date);
create index journal_entries_status_idx on public.journal_entries (client_id, status);
create index journal_entries_document_idx on public.journal_entries (source_document_id);
create index journal_entries_task_idx on public.journal_entries (task_id);
create index journal_entries_posted_by_idx on public.journal_entries (posted_by);
create index journal_entries_reversal_idx on public.journal_entries (reversal_of);
create index journal_entries_created_by_idx on public.journal_entries (created_by);
create trigger journal_entries_set_updated_at before update on public.journal_entries
  for each row execute function private.set_updated_at();

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.journal_entries (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  account_id uuid not null references public.accounts (id) on delete restrict,
  debit_paisa bigint not null default 0 check (debit_paisa >= 0),
  credit_paisa bigint not null default 0 check (credit_paisa >= 0),
  description text,
  line_no smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  check ((debit_paisa = 0) <> (credit_paisa = 0))
);
create index journal_lines_entry_idx on public.journal_lines (entry_id);
create index journal_lines_client_account_idx on public.journal_lines (client_id, account_id);
create index journal_lines_account_idx on public.journal_lines (account_id);
create index journal_lines_created_by_idx on public.journal_lines (created_by);
create trigger journal_lines_set_updated_at before update on public.journal_lines
  for each row execute function private.set_updated_at();

-- A line must belong to its entry's client, and to an account of that client.
create function private.check_journal_line() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.journal_entries;
begin
  select * into v_entry from public.journal_entries e where e.id = new.entry_id;
  if v_entry.client_id <> new.client_id then
    raise exception 'line client does not match its entry' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounts a
    where a.id = new.account_id and a.client_id = new.client_id and not a.is_group
  ) then
    raise exception 'account is not a posting account of this client' using errcode = '23514';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'lines of a % entry cannot change', v_entry.status using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger journal_lines_check before insert or update on public.journal_lines
  for each row execute function private.check_journal_line();

-- Posted books are permanent: no edits to a posted entry's money, no deletes at all.
create function private.protect_posted_entry() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'journal entries are never deleted; reverse them' using errcode = '42501';
  end if;
  if old.status in ('posted', 'reversed') and (
    new.entry_date <> old.entry_date or new.client_id <> old.client_id
    or new.total_paisa <> old.total_paisa or new.posted_at is distinct from old.posted_at
    or (old.status = 'reversed' and new.status <> 'reversed')
    or (old.status = 'posted' and new.status not in ('posted', 'reversed'))
  ) then
    raise exception 'posted entries cannot be changed; reverse them' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger journal_entries_protect before update or delete on public.journal_entries
  for each row execute function private.protect_posted_entry();
create trigger journal_lines_no_delete before delete on public.journal_lines
  for each row execute function private.forbid_audit_change();

-- ---------------------------------------------------------------------------------------------
-- Agent 4: invoices (receivable = customers owe the client; payable = the client owes)
-- ---------------------------------------------------------------------------------------------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  kind public.invoice_kind not null,
  counterparty text not null check (btrim(counterparty) <> ''),
  number text not null check (btrim(number) <> ''),
  issue_date date not null,
  due_date date not null,
  total_paisa bigint not null check (total_paisa > 0),
  paid_paisa bigint not null default 0 check (paid_paisa >= 0),
  status public.invoice_status not null default 'open',
  document_id uuid references public.documents (id),
  journal_entry_id uuid references public.journal_entries (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  check (due_date >= issue_date),
  check (paid_paisa <= total_paisa),
  unique (client_id, kind, counterparty, number)
);
create index invoices_client_kind_idx on public.invoices (client_id, kind, status);
create index invoices_due_idx on public.invoices (client_id, due_date);
create index invoices_document_idx on public.invoices (document_id);
create index invoices_journal_idx on public.invoices (journal_entry_id);
create index invoices_created_by_idx on public.invoices (created_by);
create trigger invoices_set_updated_at before update on public.invoices
  for each row execute function private.set_updated_at();

create table public.reminder_drafts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  invoice_id uuid not null references public.invoices (id) on delete restrict,
  task_id uuid references public.agent_tasks (id),
  channel text not null default 'email' check (channel in ('email', 'whatsapp', 'letter')),
  subject text,
  body text not null,
  status public.draft_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create index reminder_drafts_client_idx on public.reminder_drafts (client_id, status);
create index reminder_drafts_invoice_idx on public.reminder_drafts (invoice_id);
create index reminder_drafts_task_idx on public.reminder_drafts (task_id);
create index reminder_drafts_created_by_idx on public.reminder_drafts (created_by);
create trigger reminder_drafts_set_updated_at before update on public.reminder_drafts
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Agent 3: bank statement lines and their matches
-- ---------------------------------------------------------------------------------------------
create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  document_id uuid references public.documents (id),
  bank_account text not null default 'Main account',
  txn_date date not null,
  description text not null,
  reference text,
  amount_paisa bigint not null check (amount_paisa <> 0), -- money in > 0, money out < 0
  balance_paisa bigint,
  status public.bank_txn_status not null default 'unmatched',
  dedupe_key text not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  unique (client_id, dedupe_key)
);
create index bank_transactions_client_date_idx on public.bank_transactions (client_id, txn_date);
create index bank_transactions_status_idx on public.bank_transactions (client_id, status);
create index bank_transactions_document_idx on public.bank_transactions (document_id);
create index bank_transactions_created_by_idx on public.bank_transactions (created_by);
create trigger bank_transactions_set_updated_at before update on public.bank_transactions
  for each row execute function private.set_updated_at();

create table public.bank_matches (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  bank_transaction_id uuid not null references public.bank_transactions (id) on delete restrict,
  invoice_id uuid references public.invoices (id),
  journal_entry_id uuid references public.journal_entries (id),
  task_id uuid references public.agent_tasks (id),
  confidence numeric(4, 3) not null check (confidence between 0 and 1),
  amount_difference_paisa bigint not null default 0,
  date_difference_days integer not null default 0,
  reasoning text,
  -- The draft entry that records the money moving (Dr Bank / Cr Receivables, and so on).
  -- It is posted when a person confirms the match, and rejected with it.
  settlement_entry_id uuid references public.journal_entries (id),
  status public.match_status not null default 'proposed',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  check (num_nonnulls(invoice_id, journal_entry_id) = 1)
);
create index bank_matches_txn_idx on public.bank_matches (bank_transaction_id);
create index bank_matches_client_idx on public.bank_matches (client_id, status);
create index bank_matches_invoice_idx on public.bank_matches (invoice_id);
create index bank_matches_journal_idx on public.bank_matches (journal_entry_id);
create index bank_matches_task_idx on public.bank_matches (task_id);
create index bank_matches_settlement_idx on public.bank_matches (settlement_entry_id);
create index bank_matches_created_by_idx on public.bank_matches (created_by);
create trigger bank_matches_set_updated_at before update on public.bank_matches
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Agent 7: tax rules (entered and approved by the CA) and workpapers
-- ---------------------------------------------------------------------------------------------
create table public.tax_rules (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete restrict, -- null = applies firm-wide
  code text not null check (btrim(code) <> ''),
  name text not null,
  tax_kind text not null check (tax_kind in ('sales_tax', 'withholding', 'income_tax', 'other')),
  rate_basis_points integer check (rate_basis_points between 0 and 10000),
  applies_to_account_codes text[] not null default '{}',
  effective_from date not null,
  effective_to date,
  status public.rule_status not null default 'draft',
  source_note text not null default '',
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  check (effective_to is null or effective_to >= effective_from),
  -- A rule cannot be used for a calculation until a person has approved it with a rate.
  check (status <> 'approved' or (rate_basis_points is not null and approved_by is not null))
);
create index tax_rules_client_idx on public.tax_rules (client_id, status);
create index tax_rules_approved_by_idx on public.tax_rules (approved_by);
create index tax_rules_created_by_idx on public.tax_rules (created_by);
create trigger tax_rules_set_updated_at before update on public.tax_rules
  for each row execute function private.set_updated_at();

create table public.tax_workpapers (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  period_id uuid references public.reporting_periods (id),
  task_id uuid references public.agent_tasks (id),
  title text not null,
  figures jsonb not null default '[]',
  missing_documents jsonb not null default '[]',
  review_flags jsonb not null default '[]',
  status public.draft_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create index tax_workpapers_client_idx on public.tax_workpapers (client_id, created_at desc);
create index tax_workpapers_period_idx on public.tax_workpapers (period_id);
create index tax_workpapers_task_idx on public.tax_workpapers (task_id);
create index tax_workpapers_created_by_idx on public.tax_workpapers (created_by);
create trigger tax_workpapers_set_updated_at before update on public.tax_workpapers
  for each row execute function private.set_updated_at();

create table public.compliance_deadlines (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  title text not null,
  due_date date not null,
  done_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create index compliance_deadlines_client_idx on public.compliance_deadlines (client_id, due_date);
create index compliance_deadlines_created_by_idx on public.compliance_deadlines (created_by);
create trigger compliance_deadlines_set_updated_at before update on public.compliance_deadlines
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Agents 5, 6, 8: report snapshots, CFO answers, audit packages
-- ---------------------------------------------------------------------------------------------
create table public.agent_outputs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  task_id uuid references public.agent_tasks (id),
  agent public.agent_kind not null,
  kind text not null, -- 'management_accounts', 'cfo_answer', 'audit_package', ...
  title text not null,
  period_start date,
  period_end date,
  body jsonb not null,
  provider public.ai_provider not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create index agent_outputs_client_idx on public.agent_outputs (client_id, agent, created_at desc);
create index agent_outputs_task_idx on public.agent_outputs (task_id);
create index agent_outputs_created_by_idx on public.agent_outputs (created_by);
create trigger agent_outputs_set_updated_at before update on public.agent_outputs
  for each row execute function private.set_updated_at();

-- Step-by-step log of each agent run, for the Agent Workforce screen and for debugging.
create table public.agent_events (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.agent_tasks (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  level public.event_level not null default 'info',
  message text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index agent_events_task_idx on public.agent_events (task_id, id);
create index agent_events_client_idx on public.agent_events (client_id, created_at desc);
create trigger agent_events_no_update before update or delete on public.agent_events
  for each row execute function private.forbid_audit_change();

-- ---------------------------------------------------------------------------------------------
-- Storage: one private bucket; the first folder of every path is the client id.
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'client-documents', 'client-documents', false, 20971520,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/csv', 'text/plain']
)
on conflict (id) do nothing;

create function private.storage_client_id(p_name text) returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

create policy client_documents_read on storage.objects for select to authenticated
  using (
    bucket_id = 'client-documents'
    and (select private.has_client_access(private.storage_client_id(name)))
  );
create policy client_documents_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'client-documents'
    and (select private.has_client_access(private.storage_client_id(name)))
  );

-- ---------------------------------------------------------------------------------------------
-- Audit triggers for the tables whose changes must be traceable
-- ---------------------------------------------------------------------------------------------
create trigger journal_entries_audit after insert or update on public.journal_entries
  for each row execute function private.audit_row();
create trigger invoices_audit after insert or update on public.invoices
  for each row execute function private.audit_row();
create trigger bank_matches_audit after insert or update on public.bank_matches
  for each row execute function private.audit_row();
create trigger tax_rules_audit after insert or update on public.tax_rules
  for each row execute function private.audit_row();
create trigger reminder_drafts_audit after insert or update on public.reminder_drafts
  for each row execute function private.audit_row();
create trigger tax_workpapers_audit after insert or update on public.tax_workpapers
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------------------------
-- Posting and reversing
-- ---------------------------------------------------------------------------------------------
create function private.post_journal_entry(p_entry_id uuid, p_actor uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.journal_entries;
  v_debit bigint;
  v_credit bigint;
  v_lines integer;
begin
  select * into v from public.journal_entries e where e.id = p_entry_id for update;
  if not found then
    raise exception 'journal entry not found' using errcode = '22023';
  end if;
  if v.status <> 'draft' then
    raise exception 'only a draft can be posted (this one is %)', v.status using errcode = '22023';
  end if;
  select coalesce(sum(debit_paisa), 0), coalesce(sum(credit_paisa), 0), count(*)
    into v_debit, v_credit, v_lines
  from public.journal_lines l where l.entry_id = p_entry_id;
  if v_lines < 2 or v_debit <> v_credit or v_debit = 0 then
    raise exception 'entry does not balance (debits %, credits %)', v_debit, v_credit
      using errcode = '22023';
  end if;
  if exists (
    select 1 from public.reporting_periods p
    where p.client_id = v.client_id and p.status = 'closed'
      and v.entry_date between p.period_start and p.period_end
  ) then
    raise exception 'the period for % is closed', v.entry_date using errcode = '22023';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = p_actor, total_paisa = v_debit
  where id = p_entry_id;
end;
$$;

create function public.reverse_journal_entry(p_entry_id uuid, p_reason text)
returns public.journal_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.journal_entries;
  v_new public.journal_entries;
begin
  select * into v from public.journal_entries e where e.id = p_entry_id for update;
  if not found or not private.can_review(v.client_id) then
    raise exception 'entry not found' using errcode = '42501';
  end if;
  if v.status <> 'posted' then
    raise exception 'only a posted entry can be reversed' using errcode = '22023';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'a reason is required to reverse' using errcode = '22023';
  end if;

  insert into public.journal_entries (client_id, entry_date, memo, status, reversal_of, reasoning,
    total_paisa, posted_at, posted_by, created_by)
  values (v.client_id, current_date, 'Reversal: ' || v.memo, 'draft', v.id, btrim(p_reason),
    v.total_paisa, null, null, (select auth.uid()))
  returning * into v_new;

  insert into public.journal_lines (entry_id, client_id, account_id, debit_paisa, credit_paisa,
    description, line_no, created_by)
  select v_new.id, l.client_id, l.account_id, l.credit_paisa, l.debit_paisa,
    'Reversal: ' || coalesce(l.description, ''), l.line_no, (select auth.uid())
  from public.journal_lines l where l.entry_id = v.id;

  perform private.post_journal_entry(v_new.id, (select auth.uid()));
  update public.journal_entries set status = 'reversed' where id = v.id;
  select * into v_new from public.journal_entries where id = v_new.id;
  return v_new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- decide_approval now also applies the decision to what was approved, in the same transaction:
-- an approved journal draft is posted (or the whole decision fails), a confirmed bank match
-- marks the bank line matched, and so on. Nothing is sent or paid: reminders become
-- 'approved' for a person to send.
-- ---------------------------------------------------------------------------------------------
create or replace function public.decide_approval(
  p_approval_id uuid,
  p_decision public.approval_status,
  p_note text default null
) returns public.approvals
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.approvals;
  v_actor uuid := (select auth.uid());
  v_approved boolean := p_decision = 'approved';
  v_match public.bank_matches;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected' using errcode = '22023';
  end if;

  select * into v from public.approvals a where a.id = p_approval_id for update;
  if not found or not private.can_review(v.client_id) then
    raise exception 'approval not found' using errcode = '42501';
  end if;
  if v.status <> 'pending' then
    raise exception 'approval is already decided' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and coalesce(btrim(p_note), '') = '' then
    raise exception 'a note is required to reject' using errcode = '22023';
  end if;

  if v.subject_id is not null then
    case v.subject_type
      when 'journal_draft' then
        if v_approved then
          perform private.post_journal_entry(v.subject_id, v_actor);
        else
          update public.journal_entries set status = 'rejected'
          where id = v.subject_id and status = 'draft';
        end if;
        -- The source document is done once its entry is decided either way.
        update public.documents d
        set status = case when v_approved then 'approved' else 'rejected' end::public.document_status
        from public.journal_entries e
        where e.id = v.subject_id and d.id = e.source_document_id;
      when 'bank_match' then
        update public.bank_matches
        set status = case when v_approved then 'confirmed' else 'rejected' end::public.match_status
        where id = v.subject_id and status = 'proposed'
        returning * into v_match;
        if v_approved and v_match.id is not null then
          if v_match.settlement_entry_id is not null then
            perform private.post_journal_entry(v_match.settlement_entry_id, v_actor);
          end if;
          update public.bank_transactions set status = 'matched' where id = v_match.bank_transaction_id;
          if v_match.invoice_id is not null then
            -- A difference within the agent's tolerance was booked to bank charges or other
            -- income by the settlement entry, so the invoice is settled by what was outstanding.
            update public.invoices i
            set paid_paisa = least(i.total_paisa,
                  i.paid_paisa + abs(t.amount_paisa) - v_match.amount_difference_paisa),
                status = case
                  when i.paid_paisa + abs(t.amount_paisa) - v_match.amount_difference_paisa >= i.total_paisa
                    then 'paid'
                  else 'partially_paid' end::public.invoice_status
            from public.bank_transactions t
            where i.id = v_match.invoice_id and t.id = v_match.bank_transaction_id;
          end if;
        elsif v_match.id is not null then
          update public.journal_entries set status = 'rejected'
          where id = v_match.settlement_entry_id and status = 'draft';
          update public.bank_transactions set status = 'exception'
          where id = v_match.bank_transaction_id and status = 'unmatched';
        end if;
      when 'reminder' then
        update public.reminder_drafts
        set status = case when v_approved then 'approved' else 'discarded' end::public.draft_status
        where id = v.subject_id and status = 'draft';
      when 'tax_workpaper' then
        update public.tax_workpapers
        set status = case when v_approved then 'approved' else 'discarded' end::public.draft_status
        where id = v.subject_id and status = 'draft';
      when 'document_review' then
        update public.documents
        set status = case when v_approved then 'approved' else 'rejected' end::public.document_status
        where id = v.subject_id;
      else
        null;
    end case;
  end if;

  update public.approvals a
  set status = p_decision,
      decided_by = v_actor,
      decided_at = now(),
      decision_note = nullif(btrim(p_note), '')
  where a.id = p_approval_id
  returning * into v;
  return v;
end;
$$;

-- CA approves a tax rule by giving it a rate. Only reviewers or partners.
create function public.approve_tax_rule(p_rule_id uuid, p_rate_basis_points integer, p_source_note text)
returns public.tax_rules
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tax_rules;
begin
  select * into v from public.tax_rules r where r.id = p_rule_id for update;
  if not found or not (
    private.is_firm_admin() or (v.client_id is not null and private.can_review(v.client_id))
  ) then
    raise exception 'rule not found' using errcode = '42501';
  end if;
  if p_rate_basis_points is null or p_rate_basis_points not between 0 and 10000 then
    raise exception 'enter the rate as a percentage between 0 and 100' using errcode = '22023';
  end if;
  if coalesce(btrim(p_source_note), '') = '' then
    raise exception 'say where the rate comes from (notification, SRO, section)' using errcode = '22023';
  end if;
  update public.tax_rules
  set rate_basis_points = p_rate_basis_points, source_note = btrim(p_source_note),
      status = 'approved', approved_by = (select auth.uid()), approved_at = now()
  where id = p_rule_id
  returning * into v;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Queue: the worker claims one task at a time. Service role only.
-- ---------------------------------------------------------------------------------------------
create function public.claim_agent_task() returns setof public.agent_tasks
language sql
security definer
set search_path = ''
as $$
  update public.agent_tasks t
  set status = 'running', attempts = t.attempts + 1, started_at = now(), error = null
  where t.id = (
    select q.id from public.agent_tasks q
    where q.status = 'queued' and coalesce(q.next_attempt_at, '-infinity') <= now()
    order by q.created_at
    for update skip locked
    limit 1
  )
  returning t.*
$$;

-- ---------------------------------------------------------------------------------------------
-- Ledger figures. Security invoker, so callers only ever total what they may see.
-- ---------------------------------------------------------------------------------------------
create function public.ledger_monthly(p_client_id uuid default null, p_from date default null,
  p_to date default null)
returns table (
  client_id uuid, month date, account_id uuid, account_code text, account_name text,
  account_type public.account_type, debit_paisa bigint, credit_paisa bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.client_id, date_trunc('month', e.entry_date)::date, a.id, a.code, a.name, a.type,
    sum(l.debit_paisa)::bigint, sum(l.credit_paisa)::bigint
  from public.journal_lines l
  join public.journal_entries e on e.id = l.entry_id
  join public.accounts a on a.id = l.account_id
  where e.status in ('posted', 'reversed') and e.deleted_at is null
    and (p_client_id is null or l.client_id = p_client_id)
    and (p_from is null or e.entry_date >= p_from)
    and (p_to is null or e.entry_date <= p_to)
  group by 1, 2, 3, 4, 5, 6
  order by 2, 4
$$;

-- ---------------------------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------------------------
revoke all on public.document_extractions, public.journal_entries, public.journal_lines,
  public.invoices, public.reminder_drafts, public.bank_transactions, public.bank_matches,
  public.tax_rules, public.tax_workpapers, public.compliance_deadlines, public.agent_outputs,
  public.agent_events from anon, authenticated;
grant select on public.document_extractions, public.journal_entries, public.journal_lines,
  public.invoices, public.reminder_drafts, public.bank_transactions, public.bank_matches,
  public.tax_rules, public.tax_workpapers, public.compliance_deadlines, public.agent_outputs,
  public.agent_events to authenticated;
grant all on public.document_extractions, public.journal_entries, public.journal_lines,
  public.invoices, public.reminder_drafts, public.bank_transactions, public.bank_matches,
  public.tax_rules, public.tax_workpapers, public.compliance_deadlines, public.agent_outputs,
  public.agent_events to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke all on function public.claim_agent_task() from public, anon, authenticated;
grant execute on function public.claim_agent_task() to service_role;
revoke all on function public.reverse_journal_entry(uuid, text) from public, anon;
grant execute on function public.reverse_journal_entry(uuid, text) to authenticated, service_role;
revoke all on function public.approve_tax_rule(uuid, integer, text) from public, anon;
grant execute on function public.approve_tax_rule(uuid, integer, text) to authenticated, service_role;
revoke all on function public.ledger_monthly(uuid, date, date) from public, anon;
grant execute on function public.ledger_monthly(uuid, date, date) to authenticated, service_role;
revoke all on function private.post_journal_entry(uuid, uuid) from public, anon, authenticated;
revoke all on function private.storage_client_id(text) from public, anon;
grant execute on function private.storage_client_id(text) to authenticated, service_role;

alter table public.document_extractions enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
alter table public.invoices enable row level security;
alter table public.reminder_drafts enable row level security;
alter table public.bank_transactions enable row level security;
alter table public.bank_matches enable row level security;
alter table public.tax_rules enable row level security;
alter table public.tax_workpapers enable row level security;
alter table public.compliance_deadlines enable row level security;
alter table public.agent_outputs enable row level security;
alter table public.agent_events enable row level security;

-- Working papers are the firm's: staff on the client and partners read them.
create policy document_extractions_select on public.document_extractions for select to authenticated
  using ((select private.is_client_staff(client_id)));
create policy journal_entries_select on public.journal_entries for select to authenticated
  using ((select private.is_client_staff(client_id)));
create policy journal_lines_select on public.journal_lines for select to authenticated
  using ((select private.is_client_staff(client_id)));
create policy reminder_drafts_select on public.reminder_drafts for select to authenticated
  using ((select private.is_client_staff(client_id)));
create policy bank_transactions_select on public.bank_transactions for select to authenticated
  using ((select private.is_client_staff(client_id)));
create policy bank_matches_select on public.bank_matches for select to authenticated
  using ((select private.is_client_staff(client_id)));
create policy tax_workpapers_select on public.tax_workpapers for select to authenticated
  using ((select private.is_client_staff(client_id)));
create policy agent_events_select on public.agent_events for select to authenticated
  using ((select private.is_client_staff(client_id)));
-- The client may see its own invoices, deadlines and finished reports.
create policy invoices_select on public.invoices for select to authenticated
  using ((select private.has_client_access(client_id)));
create policy compliance_deadlines_select on public.compliance_deadlines for select to authenticated
  using ((select private.has_client_access(client_id)));
create policy agent_outputs_select on public.agent_outputs for select to authenticated
  using ((select private.is_client_staff(client_id)));
-- Firm-wide tax rules are visible to all firm staff; client rules to that client's staff.
create policy tax_rules_select on public.tax_rules for select to authenticated
  using (
    (client_id is null and (select private.is_firm_user()))
    or (client_id is not null and (select private.is_client_staff(client_id)))
  );
