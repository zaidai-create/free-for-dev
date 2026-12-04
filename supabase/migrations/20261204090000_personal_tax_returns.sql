-- Personal income tax returns (FBR IRIS forms 114(1) and 116(2)) prepared by the firm.
--
-- Security choices, on purpose:
--   * No IRIS password, PIN or full CNIC is ever stored. The firm files from its own IRIS
--     practitioner login; the CNIC is kept masked (12345-•••••••-1), enough to recognise the person.
--   * Figures can be edited only while the return is a draft. After that the return moves only
--     through the functions below, each of which checks who is asking and writes to the audit log:
--       draft     -> in_review  staff on the client
--       in_review -> draft      staff on the client (send back)
--       in_review -> approved   the client's reviewer or a partner; a reviewer cannot approve a
--                               return they sent for review themselves (a partner can)
--       approved  -> draft      the client's reviewer or a partner (pull back, clears confirmation)
--       approved  -> filed      staff, only after the taxpayer has confirmed, with the IRIS reference
--   * A filed return is never changed. A revised return is a new row pointing at the old one.

create type public.tax_return_status as enum ('draft', 'in_review', 'approved', 'filed');

create table public.tax_returns (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  tax_year smallint not null check (tax_year between 2020 and 2100),
  taxpayer_name text not null check (btrim(taxpayer_name) <> '' and length(taxpayer_name) <= 120),
  cnic_masked text not null check (cnic_masked ~ '^[0-9]{5}-•••••••-[0-9]$'),
  salary_paisa bigint not null default 0 check (salary_paisa >= 0),
  bank_profit_paisa bigint not null default 0 check (bank_profit_paisa >= 0),
  other_income_paisa bigint not null default 0 check (other_income_paisa >= 0),
  -- [{section, label, per_certificate_paisa, per_iris_paisa|null}], checked again by the app.
  credits jsonb not null default '[]'::jsonb
    check (jsonb_typeof(credits) = 'array' and jsonb_array_length(credits) <= 30),
  wealth_opening_paisa bigint,
  wealth_closing_paisa bigint,
  personal_expenses_paisa bigint check (personal_expenses_paisa >= 0),
  notes text check (length(notes) <= 2000),
  status public.tax_return_status not null default 'draft',
  submitted_by uuid references auth.users (id),
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  client_confirmed_by uuid references auth.users (id),
  client_confirmed_at timestamptz,
  client_confirmed_note text,
  filed_by uuid references auth.users (id),
  filed_at timestamptz,
  filed_on date,
  iris_reference text check (iris_reference ~ '^[A-Za-z0-9/-]{4,40}$'),
  revision_of uuid references public.tax_returns (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  check ((status = 'filed') = (filed_at is not null and iris_reference is not null and filed_on is not null)),
  check (status not in ('approved', 'filed') or approved_at is not null),
  check (status <> 'filed' or client_confirmed_at is not null)
);
create index tax_returns_client_idx on public.tax_returns (client_id, tax_year desc);
create index tax_returns_status_idx on public.tax_returns (status) where deleted_at is null;
create index tax_returns_submitted_by_idx on public.tax_returns (submitted_by);
create index tax_returns_approved_by_idx on public.tax_returns (approved_by);
create index tax_returns_confirmed_by_idx on public.tax_returns (client_confirmed_by);
create index tax_returns_filed_by_idx on public.tax_returns (filed_by);
create index tax_returns_revision_of_idx on public.tax_returns (revision_of);
create index tax_returns_created_by_idx on public.tax_returns (created_by);
create trigger tax_returns_set_updated_at before update on public.tax_returns
  for each row execute function private.set_updated_at();
create trigger tax_returns_audit after insert or update on public.tax_returns
  for each row execute function private.audit_row();

alter table public.tax_returns enable row level security;

create policy tax_returns_select on public.tax_returns for select to authenticated
  using (deleted_at is null and (select private.has_client_access(client_id)));
create policy tax_returns_insert on public.tax_returns for insert to authenticated
  with check (status = 'draft' and (select private.is_client_staff(client_id)));
create policy tax_returns_update_draft on public.tax_returns for update to authenticated
  using (status = 'draft' and deleted_at is null and (select private.is_client_staff(client_id)))
  with check (status = 'draft' and (select private.is_client_staff(client_id)));

-- Only the figures can be written directly; status, approvals and filing go through functions.
grant select on public.tax_returns to authenticated;
grant insert (client_id, tax_year, taxpayer_name, cnic_masked, salary_paisa, bank_profit_paisa,
  other_income_paisa, credits, wealth_opening_paisa, wealth_closing_paisa, personal_expenses_paisa,
  notes, revision_of) on public.tax_returns to authenticated;
grant update (taxpayer_name, cnic_masked, salary_paisa, bank_profit_paisa, other_income_paisa,
  credits, wealth_opening_paisa, wealth_closing_paisa, personal_expenses_paisa, notes)
  on public.tax_returns to authenticated;
grant all on public.tax_returns to service_role;

create function public.set_return_status(
  p_return_id uuid,
  p_status public.tax_return_status,
  p_note text default null
) returns public.tax_returns
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tax_returns;
  v_uid uuid := (select auth.uid());
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v from public.tax_returns r where r.id = p_return_id and r.deleted_at is null for update;
  if not found or not private.is_client_staff(v.client_id) then
    raise exception 'return not found' using errcode = '42501';
  end if;
  if v.status = p_status then
    raise exception 'the return is already %', p_status using errcode = '22023';
  end if;

  if v.status = 'draft' and p_status = 'in_review' then
    if v.salary_paisa = 0 and v.bank_profit_paisa = 0 and v.other_income_paisa = 0 then
      raise exception 'enter the income before sending for review' using errcode = '22023';
    end if;
    update public.tax_returns set status = p_status, submitted_by = v_uid where id = v.id returning * into v;
  elsif v.status = 'in_review' and p_status = 'draft' then
    update public.tax_returns set status = p_status where id = v.id returning * into v;
  elsif v.status = 'in_review' and p_status = 'approved' then
    if not private.can_review(v.client_id) then
      raise exception 'only the reviewer or a partner can approve a return' using errcode = '42501';
    end if;
    if v.submitted_by = v_uid and not private.is_firm_admin() then
      raise exception 'someone else must approve a return you sent for review' using errcode = '42501';
    end if;
    update public.tax_returns set status = p_status, approved_by = v_uid, approved_at = now()
    where id = v.id returning * into v;
  elsif v.status = 'approved' and p_status = 'draft' then
    if not private.can_review(v.client_id) then
      raise exception 'only the reviewer or a partner can pull back an approved return' using errcode = '42501';
    end if;
    update public.tax_returns
    set status = p_status, approved_by = null, approved_at = null,
        client_confirmed_by = null, client_confirmed_at = null, client_confirmed_note = null
    where id = v.id returning * into v;
  else
    raise exception 'a % return cannot move to %', v.status, p_status using errcode = '22023';
  end if;

  perform private.write_audit('user', v.client_id, 'tax_return_' || p_status::text, 'tax_returns', v.id::text,
    jsonb_build_object('tax_year', v.tax_year, 'note', v_note));
  return v;
end;
$$;

-- The taxpayer agrees to the figures. Their own login confirms directly; when a staff member
-- records it for them (by phone or in person) they must say how.
create function public.confirm_tax_return(p_return_id uuid, p_note text default null)
returns public.tax_returns
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tax_returns;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v from public.tax_returns r where r.id = p_return_id and r.deleted_at is null for update;
  if not found or not private.has_client_access(v.client_id) then
    raise exception 'return not found' using errcode = '42501';
  end if;
  if v.status <> 'approved' then
    raise exception 'only an approved return can be confirmed' using errcode = '22023';
  end if;
  if v.client_confirmed_at is not null then
    raise exception 'the return is already confirmed' using errcode = '22023';
  end if;
  if private.is_client_staff(v.client_id) and v_note is null then
    raise exception 'say how the taxpayer confirmed' using errcode = '22023';
  end if;
  if v_note is not null and length(v_note) > 500 then
    raise exception 'the note is too long' using errcode = '22023';
  end if;

  update public.tax_returns
  set client_confirmed_by = (select auth.uid()), client_confirmed_at = now(), client_confirmed_note = v_note
  where id = v.id returning * into v;

  perform private.write_audit('user', v.client_id, 'tax_return_confirmed', 'tax_returns', v.id::text,
    jsonb_build_object('tax_year', v.tax_year, 'note', v_note));
  return v;
end;
$$;

-- Records that the return was submitted in IRIS by a person, with FBR's reference.
create function public.mark_return_filed(p_return_id uuid, p_reference text, p_filed_on date)
returns public.tax_returns
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tax_returns;
  v_ref text := upper(btrim(coalesce(p_reference, '')));
  v_today date := (now() at time zone 'Asia/Karachi')::date;
begin
  select * into v from public.tax_returns r where r.id = p_return_id and r.deleted_at is null for update;
  if not found or not private.is_client_staff(v.client_id) then
    raise exception 'return not found' using errcode = '42501';
  end if;
  if v.status <> 'approved' then
    raise exception 'only an approved return can be marked as filed' using errcode = '22023';
  end if;
  if v.client_confirmed_at is null then
    raise exception 'the taxpayer has not confirmed the figures yet' using errcode = '22023';
  end if;
  if v_ref !~ '^[A-Z0-9/-]{4,40}$' then
    raise exception 'enter the reference IRIS gave after submitting' using errcode = '22023';
  end if;
  if p_filed_on is null or p_filed_on > v_today or p_filed_on < v.approved_at::date - 1 then
    raise exception 'the filing date must be between the approval date and today' using errcode = '22023';
  end if;

  update public.tax_returns
  set status = 'filed', filed_by = (select auth.uid()), filed_at = now(), filed_on = p_filed_on, iris_reference = v_ref
  where id = v.id returning * into v;

  perform private.write_audit('user', v.client_id, 'tax_return_filed', 'tax_returns', v.id::text,
    jsonb_build_object('tax_year', v.tax_year, 'iris_reference', v_ref, 'filed_on', p_filed_on));
  return v;
end;
$$;

-- A draft made by mistake is hidden, not deleted, so the audit trail still points somewhere.
create function public.discard_tax_return(p_return_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tax_returns;
begin
  select * into v from public.tax_returns r where r.id = p_return_id and r.deleted_at is null for update;
  if not found or not private.is_client_staff(v.client_id) then
    raise exception 'return not found' using errcode = '42501';
  end if;
  if v.status <> 'draft' then
    raise exception 'only a draft can be discarded' using errcode = '22023';
  end if;
  update public.tax_returns set deleted_at = now() where id = v.id;
  perform private.write_audit('user', v.client_id, 'tax_return_discarded', 'tax_returns', v.id::text,
    jsonb_build_object('tax_year', v.tax_year));
end;
$$;

revoke all on function public.set_return_status(uuid, public.tax_return_status, text) from public, anon;
revoke all on function public.confirm_tax_return(uuid, text) from public, anon;
revoke all on function public.mark_return_filed(uuid, text, date) from public, anon;
revoke all on function public.discard_tax_return(uuid) from public, anon;
grant execute on function public.set_return_status(uuid, public.tax_return_status, text) to authenticated, service_role;
grant execute on function public.confirm_tax_return(uuid, text) to authenticated, service_role;
grant execute on function public.mark_return_filed(uuid, text, date) to authenticated, service_role;
grant execute on function public.discard_tax_return(uuid) to authenticated, service_role;
