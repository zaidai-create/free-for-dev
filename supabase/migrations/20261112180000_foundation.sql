-- Stage 1 foundation: firm users, clients (tenants), assignments, reporting periods, chart of
-- accounts, documents, agent tasks, approvals and an append-only audit log.
--
-- Rules this schema enforces:
--   * Every table has row level security. A user sees a client's rows only if they are a firm
--     admin or are assigned to that client.
--   * Money is integer paisa (bigint). No floats.
--   * Agents never write through these policies. They use the service role, and everything
--     they propose lands in `approvals` for a human decision.
--   * The audit log cannot be updated or deleted by anyone, including the service role.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------------------------
create type public.firm_role as enum ('admin', 'staff', 'external');
create type public.client_member_role as enum ('accountant', 'reviewer', 'client_viewer');
create type public.client_status as enum ('onboarding', 'active', 'paused', 'archived');
create type public.service_plan as enum ('bookkeeping', 'bookkeeping_tax', 'full_finance');
create type public.period_status as enum ('open', 'in_review', 'closed');
create type public.account_type as enum ('asset', 'liability', 'equity', 'income', 'expense');
create type public.document_type as enum (
  'invoice', 'bill', 'receipt', 'bank_statement', 'other', 'unknown'
);
create type public.document_status as enum (
  'uploaded', 'processing', 'extracted', 'needs_review', 'approved', 'rejected', 'failed'
);
create type public.agent_kind as enum (
  'document_intelligence', 'bookkeeping', 'bank_reconciliation', 'payables_receivables',
  'financial_reporting', 'cfo_intelligence', 'tax_preparation', 'audit_evidence', 'orchestrator'
);
create type public.task_status as enum (
  'queued', 'running', 'awaiting_review', 'succeeded', 'failed', 'cancelled'
);
create type public.approval_status as enum ('pending', 'approved', 'rejected');
create type public.risk_level as enum ('low', 'medium', 'high');
create type public.actor_kind as enum ('user', 'agent', 'system');

-- ---------------------------------------------------------------------------------------------
-- Shared trigger: updated_at
-- ---------------------------------------------------------------------------------------------
create function private.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Profiles: one row per auth user. New users start as 'external' (least privilege); a firm
-- admin promotes them.
-- ---------------------------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  firm_role public.firm_role not null default 'external',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

create function private.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------------------------
-- Clients (tenants)
-- ---------------------------------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  legal_name text,
  business_type text,
  ntn text,
  strn text,
  service_plan public.service_plan not null default 'bookkeeping',
  status public.client_status not null default 'onboarding',
  base_currency text not null default 'PKR' check (base_currency ~ '^[A-Z]{3}$'),
  fiscal_year_start_month smallint not null default 7
    check (fiscal_year_start_month between 1 and 12),
  -- Entries at or above this amount always need a reviewer. 0 means every entry does.
  materiality_threshold_paisa bigint not null default 0 check (materiality_threshold_paisa >= 0),
  ledger_backend text not null default 'none' check (ledger_backend in ('none', 'erpnext')),
  ledger_site_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create unique index clients_name_key on public.clients (lower(name));
create index clients_status_idx on public.clients (status);
create index clients_created_by_idx on public.clients (created_by);
create trigger clients_set_updated_at before update on public.clients
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Client assignments: employees, the reviewer, and the client's own people
-- ---------------------------------------------------------------------------------------------
create table public.client_members (
  client_id uuid not null references public.clients (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.client_member_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  primary key (client_id, user_id)
);
create index client_members_user_idx on public.client_members (user_id);
create index client_members_created_by_idx on public.client_members (created_by);
create trigger client_members_set_updated_at before update on public.client_members
  for each row execute function private.set_updated_at();

-- Only firm people can do the firm's work on a client. A client's own user can only view.
create function private.check_member_role() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.firm_role;
begin
  select p.firm_role into v_role from public.profiles p where p.id = new.user_id;
  if new.role in ('accountant', 'reviewer') and v_role not in ('admin', 'staff') then
    raise exception 'only firm staff can be assigned as accountant or reviewer'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger client_members_check_role before insert or update on public.client_members
  for each row execute function private.check_member_role();

-- ---------------------------------------------------------------------------------------------
-- Access helpers used by policies. Security definer so they can read the tables they guard.
-- ---------------------------------------------------------------------------------------------
create function private.current_firm_role() returns public.firm_role
language sql stable security definer set search_path = ''
as $$
  select p.firm_role from public.profiles p
  where p.id = (select auth.uid()) and p.is_active
$$;

create function private.is_firm_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.current_firm_role() = 'admin', false)
$$;

create function private.is_firm_user() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.current_firm_role() in ('admin', 'staff'), false)
$$;

create function private.client_role(p_client_id uuid) returns public.client_member_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.client_members m
  join public.profiles p on p.id = m.user_id
  where m.client_id = p_client_id and m.user_id = (select auth.uid()) and p.is_active
$$;

create function private.has_client_access(p_client_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_firm_admin() or private.client_role(p_client_id) is not null
$$;

create function private.is_client_staff(p_client_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_firm_admin()
    or coalesce(private.client_role(p_client_id) in ('accountant', 'reviewer'), false)
$$;

create function private.can_review(p_client_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_firm_admin()
    or coalesce(private.client_role(p_client_id) = 'reviewer', false)
$$;

-- ---------------------------------------------------------------------------------------------
-- Reporting periods (monthly by default)
-- ---------------------------------------------------------------------------------------------
create table public.reporting_periods (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  status public.period_status not null default 'open',
  closed_by uuid references auth.users (id),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  check (period_end >= period_start),
  check ((status = 'closed') = (closed_at is not null)),
  unique (client_id, period_start)
);
create index reporting_periods_closed_by_idx on public.reporting_periods (closed_by);
create index reporting_periods_created_by_idx on public.reporting_periods (created_by);
create trigger reporting_periods_set_updated_at before update on public.reporting_periods
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Chart of accounts, one per client. Agents map transactions to these codes; the ledger of
-- record (ERPNext) is linked through external_ref.
-- ---------------------------------------------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  code text not null check (btrim(code) <> ''),
  name text not null check (btrim(name) <> ''),
  type public.account_type not null,
  parent_id uuid references public.accounts (id),
  is_group boolean not null default false,
  is_active boolean not null default true,
  external_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  unique (client_id, code)
);
create index accounts_parent_idx on public.accounts (parent_id);
create index accounts_created_by_idx on public.accounts (created_by);
create trigger accounts_set_updated_at before update on public.accounts
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Documents. The file lives in storage (added in Stage 2); this row is its record. The hash
-- makes an identical file for the same client impossible to store twice.
-- ---------------------------------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  storage_path text not null,
  original_filename text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  doc_type public.document_type not null default 'unknown',
  status public.document_status not null default 'uploaded',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  uploaded_by uuid references auth.users (id) default auth.uid(),
  unique (client_id, sha256)
);
create index documents_client_status_idx on public.documents (client_id, status);
create index documents_uploaded_by_idx on public.documents (uploaded_by);
create trigger documents_set_updated_at before update on public.documents
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Agent tasks: one row per unit of agent work, with its input, output and outcome.
-- ---------------------------------------------------------------------------------------------
create table public.agent_tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  agent public.agent_kind not null,
  status public.task_status not null default 'queued',
  parent_task_id uuid references public.agent_tasks (id),
  document_id uuid references public.documents (id),
  input jsonb not null default '{}',
  output jsonb,
  confidence numeric(4, 3) check (confidence between 0 and 1),
  error text,
  attempts integer not null default 0 check (attempts >= 0),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create index agent_tasks_client_status_idx on public.agent_tasks (client_id, status);
create index agent_tasks_parent_idx on public.agent_tasks (parent_task_id);
create index agent_tasks_document_idx on public.agent_tasks (document_id);
create index agent_tasks_created_by_idx on public.agent_tasks (created_by);
create trigger agent_tasks_set_updated_at before update on public.agent_tasks
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Approvals: every agent proposal that needs a person waits here.
-- ---------------------------------------------------------------------------------------------
create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  task_id uuid references public.agent_tasks (id),
  subject_type text not null,
  subject_id uuid,
  summary text not null,
  risk public.risk_level not null default 'medium',
  status public.approval_status not null default 'pending',
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  check ((status = 'pending') = (decided_at is null)),
  check ((status = 'pending') = (decided_by is null))
);
create index approvals_client_status_idx on public.approvals (client_id, status);
create index approvals_task_idx on public.approvals (task_id);
create index approvals_decided_by_idx on public.approvals (decided_by);
create index approvals_created_by_idx on public.approvals (created_by);
create trigger approvals_set_updated_at before update on public.approvals
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Audit log: append-only record of who did what.
-- ---------------------------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid references auth.users (id),
  actor_kind public.actor_kind not null,
  client_id uuid references public.clients (id),
  action text not null,
  entity_type text not null,
  entity_id text,
  detail jsonb not null default '{}'
);
create index audit_log_client_time_idx on public.audit_log (client_id, occurred_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id);

create function private.forbid_audit_change() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;
create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function private.forbid_audit_change();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.forbid_audit_change();

create function private.write_audit(
  p_actor_kind public.actor_kind,
  p_client_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_detail jsonb default '{}'
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (actor_id, actor_kind, client_id, action, entity_type, entity_id, detail)
  values ((select auth.uid()), p_actor_kind, p_client_id, p_action, p_entity_type, p_entity_id,
          coalesce(p_detail, '{}'::jsonb));
$$;

-- Row trigger for tables whose changes must always be traceable. Updates record only the
-- columns that changed.
create function private.audit_row() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_detail jsonb;
  v_client uuid;
  v_entity text;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', v_old -> n.key, 'to', n.value)), '{}')
      into v_detail
    from jsonb_each(v_new) n
    where n.key <> 'updated_at' and n.value is distinct from v_old -> n.key;
    if v_detail = '{}'::jsonb then
      return new;
    end if;
  else
    v_detail := v_row;
  end if;

  v_client := case
    when tg_table_name = 'clients' then (v_row ->> 'id')::uuid
    else (v_row ->> 'client_id')::uuid
  end;
  v_entity := case
    when tg_table_name = 'client_members' then (v_row ->> 'client_id') || ':' || (v_row ->> 'user_id')
    else v_row ->> 'id'
  end;

  insert into public.audit_log (actor_id, actor_kind, client_id, action, entity_type, entity_id, detail)
  values (
    (select auth.uid()),
    case when (select auth.uid()) is null then 'system' else 'user' end::public.actor_kind,
    v_client,
    lower(tg_op),
    tg_table_name,
    v_entity,
    v_detail
  );
  return coalesce(new, old);
end;
$$;

create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function private.audit_row();
create trigger clients_audit after insert or update on public.clients
  for each row execute function private.audit_row();
create trigger client_members_audit after insert or update or delete on public.client_members
  for each row execute function private.audit_row();
create trigger reporting_periods_audit after insert or update on public.reporting_periods
  for each row execute function private.audit_row();
create trigger approvals_audit after insert or update on public.approvals
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------------------------
-- Deciding an approval. The only way a user can change one.
-- ---------------------------------------------------------------------------------------------
create function public.decide_approval(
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
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected' using errcode = '22023';
  end if;

  select * into v from public.approvals a where a.id = p_approval_id for update;
  -- Same error whether the row is missing or out of reach, so ids cannot be probed.
  if not found or not private.can_review(v.client_id) then
    raise exception 'approval not found' using errcode = '42501';
  end if;
  if v.status <> 'pending' then
    raise exception 'approval is already decided' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and coalesce(btrim(p_note), '') = '' then
    raise exception 'a note is required to reject' using errcode = '22023';
  end if;

  update public.approvals a
  set status = p_decision,
      decided_by = (select auth.uid()),
      decided_at = now(),
      decision_note = nullif(btrim(p_note), '')
  where a.id = p_approval_id
  returning * into v;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Dashboard counts. Security invoker: the numbers cover only what the caller may see.
-- ---------------------------------------------------------------------------------------------
create function public.dashboard_overview() returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total_clients', (select count(*) from public.clients where status <> 'archived'),
    'active_clients', (select count(*) from public.clients where status = 'active'),
    'pending_approvals', (select count(*) from public.approvals where status = 'pending'),
    'unprocessed_documents',
      (select count(*) from public.documents where status in ('uploaded', 'processing', 'needs_review')),
    'failed_tasks', (select count(*) from public.agent_tasks where status = 'failed'),
    'tasks_by_status', (
      select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
      from (select status, count(*) as n from public.agent_tasks group by status) s
    ),
    'tasks_by_agent', (
      select coalesce(jsonb_object_agg(a.agent, a.n), '{}'::jsonb)
      from (select agent, count(*) as n from public.agent_tasks group by agent) a
    ),
    'open_periods', (select count(*) from public.reporting_periods where status = 'open')
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- Privileges. Start from nothing, then grant exactly what the policies below allow.
-- ---------------------------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function private.write_audit(public.actor_kind, uuid, text, text, text, jsonb)
  from authenticated;

grant select on public.profiles, public.clients, public.client_members, public.reporting_periods,
  public.accounts, public.documents, public.agent_tasks, public.approvals, public.audit_log
  to authenticated;
grant update (full_name, firm_role, is_active) on public.profiles to authenticated;
grant insert, update on public.clients, public.client_members, public.reporting_periods,
  public.accounts to authenticated;
grant delete on public.client_members to authenticated;
grant insert on public.documents, public.agent_tasks to authenticated;
grant execute on function public.decide_approval(uuid, public.approval_status, text) to authenticated;
grant execute on function public.dashboard_overview() to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.client_members enable row level security;
alter table public.reporting_periods enable row level security;
alter table public.accounts enable row level security;
alter table public.documents enable row level security;
alter table public.agent_tasks enable row level security;
alter table public.approvals enable row level security;
alter table public.audit_log enable row level security;

-- profiles: you see yourself; firm people see everyone (to assign work). Only admins edit.
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_firm_user()));
create policy profiles_update_admin on public.profiles for update to authenticated
  using ((select private.is_firm_admin()))
  with check ((select private.is_firm_admin()));

-- clients: visible to admins and to people assigned. Only admins create or change them.
create policy clients_select on public.clients for select to authenticated
  using ((select private.has_client_access(id)));
create policy clients_insert_admin on public.clients for insert to authenticated
  with check ((select private.is_firm_admin()));
create policy clients_update_admin on public.clients for update to authenticated
  using ((select private.is_firm_admin()))
  with check ((select private.is_firm_admin()));

-- client_members: visible to people on the client. Only admins assign.
create policy client_members_select on public.client_members for select to authenticated
  using ((select private.has_client_access(client_id)));
create policy client_members_insert_admin on public.client_members for insert to authenticated
  with check ((select private.is_firm_admin()));
create policy client_members_update_admin on public.client_members for update to authenticated
  using ((select private.is_firm_admin()))
  with check ((select private.is_firm_admin()));
create policy client_members_delete_admin on public.client_members for delete to authenticated
  using ((select private.is_firm_admin()));

-- reporting_periods: visible to people on the client; firm staff on the client open them,
-- reviewers and admins change their status.
create policy reporting_periods_select on public.reporting_periods for select to authenticated
  using ((select private.has_client_access(client_id)));
create policy reporting_periods_insert_staff on public.reporting_periods for insert to authenticated
  with check ((select private.is_client_staff(client_id)) and status = 'open');
create policy reporting_periods_update_reviewer on public.reporting_periods for update to authenticated
  using ((select private.can_review(client_id)))
  with check ((select private.can_review(client_id)));

-- accounts: visible to people on the client; firm staff on the client maintain them.
create policy accounts_select on public.accounts for select to authenticated
  using ((select private.has_client_access(client_id)));
create policy accounts_insert_staff on public.accounts for insert to authenticated
  with check ((select private.is_client_staff(client_id)));
create policy accounts_update_staff on public.accounts for update to authenticated
  using ((select private.is_client_staff(client_id)))
  with check ((select private.is_client_staff(client_id)));

-- documents: anyone on the client can add one in their own name; nobody edits them directly.
create policy documents_select on public.documents for select to authenticated
  using ((select private.has_client_access(client_id)));
create policy documents_insert_member on public.documents for insert to authenticated
  with check (
    (select private.has_client_access(client_id))
    and uploaded_by = (select auth.uid())
    and status = 'uploaded'
  );

-- agent_tasks: firm staff on the client see them and can queue one. Results are written by
-- the agent service only.
create policy agent_tasks_select on public.agent_tasks for select to authenticated
  using ((select private.is_client_staff(client_id)));
create policy agent_tasks_insert_staff on public.agent_tasks for insert to authenticated
  with check (
    (select private.is_client_staff(client_id))
    and created_by = (select auth.uid())
    and status = 'queued'
    and output is null
    and attempts = 0
  );

-- approvals: firm staff on the client see them. Decisions go through decide_approval().
create policy approvals_select on public.approvals for select to authenticated
  using ((select private.is_client_staff(client_id)));

-- audit_log: admins see everything; firm staff see their clients' entries. No user writes.
create policy audit_log_select on public.audit_log for select to authenticated
  using (
    (select private.is_firm_admin())
    or (client_id is not null and (select private.is_client_staff(client_id)))
  );
