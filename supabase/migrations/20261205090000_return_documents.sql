-- The papers a taxpayer hands over for their return (salary certificate, bank profit certificate,
-- withholding certificates, last year's wealth statement, bank statements), kept with the return.
--
-- Financey reads the amounts it can find in each file. What it reads is a suggestion: the figures
-- on the return change only when someone on the firm's team presses "Use these figures", and the
-- return still goes through review, the taxpayer's confirmation and the CA's own filing in IRIS.
--
-- Who may do what:
--   * Anyone with access to the client (the firm's team and the taxpayer's own login) can add a
--     file while the return is a draft. The file sits in the client's private storage folder.
--   * Only the firm's team on the client can mark files as used or remove them, through the
--     functions below, which also write to the audit log.
--   * Nobody edits a file's record directly, and records are never hard-deleted.

create type public.return_document_kind as enum (
  'salary_certificate',
  'bank_profit_certificate',
  'withholding_certificate',
  'last_year_wealth_statement',
  'bank_statement',
  'other'
);
create type public.return_document_status as enum ('read', 'not_read', 'used');

create table public.tax_return_documents (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.tax_returns (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  kind public.return_document_kind not null,
  file_name text not null check (btrim(file_name) <> '' and length(file_name) <= 200),
  storage_path text not null unique check (split_part(storage_path, '/', 1) = client_id::text),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 20971520),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  status public.return_document_status not null default 'not_read',
  -- What Financey read: {"amounts": [{"field", "section"?, "paisa", "label"}], "summary"}.
  found jsonb not null default '{}'::jsonb check (jsonb_typeof(found) = 'object' and length(found::text) <= 20000),
  uploaded_by uuid not null references auth.users (id) default auth.uid(),
  used_at timestamptz,
  used_by uuid references auth.users (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  unique (return_id, sha256),
  check ((status = 'used') = (used_at is not null))
);
create index tax_return_documents_return_idx on public.tax_return_documents (return_id) where deleted_at is null;
create index tax_return_documents_client_idx on public.tax_return_documents (client_id);
create index tax_return_documents_uploaded_by_idx on public.tax_return_documents (uploaded_by);
create index tax_return_documents_used_by_idx on public.tax_return_documents (used_by);
create index tax_return_documents_created_by_idx on public.tax_return_documents (created_by);
create trigger tax_return_documents_set_updated_at before update on public.tax_return_documents
  for each row execute function private.set_updated_at();
create trigger tax_return_documents_audit after insert or update on public.tax_return_documents
  for each row execute function private.audit_row();

alter table public.tax_return_documents enable row level security;

create policy tax_return_documents_select on public.tax_return_documents for select to authenticated
  using (deleted_at is null and (select private.has_client_access(client_id)));
-- A file can only be added to a draft return, filed under that return's own client, by the person
-- signed in, and not already marked as used.
create policy tax_return_documents_insert on public.tax_return_documents for insert to authenticated
  with check (
    status <> 'used'
    and uploaded_by = (select auth.uid())
    and (select private.has_client_access(client_id))
    and exists (
      select 1 from public.tax_returns r
      where r.id = return_id and r.client_id = tax_return_documents.client_id
        and r.status = 'draft' and r.deleted_at is null
    )
  );

-- Supabase grants everything on new tables by default; start from nothing and add back what is needed.
revoke all on public.tax_return_documents from anon, authenticated;
grant select on public.tax_return_documents to authenticated;
grant insert (return_id, client_id, kind, file_name, storage_path, mime_type, size_bytes, sha256, status, found)
  on public.tax_return_documents to authenticated;
grant all on public.tax_return_documents to service_role;

-- Marks the files whose amounts were just put on the return. Staff only, draft only.
create function public.mark_return_documents_used(p_return_id uuid, p_document_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tax_returns;
  v_count integer;
begin
  select * into v from public.tax_returns r where r.id = p_return_id and r.deleted_at is null for update;
  if not found or not private.is_client_staff(v.client_id) then
    raise exception 'return not found' using errcode = '42501';
  end if;
  if v.status <> 'draft' then
    raise exception 'figures can only be filled while the return is a draft' using errcode = '22023';
  end if;
  update public.tax_return_documents d
     set status = 'used', used_at = now(), used_by = auth.uid()
   where d.return_id = v.id and d.id = any (p_document_ids) and d.deleted_at is null and d.status = 'read';
  get diagnostics v_count = row_count;
  perform private.write_audit('user', v.client_id, 'tax_return_filled_from_documents', 'tax_returns', v.id::text,
    jsonb_build_object('documents', v_count));
  return v_count;
end;
$$;

-- Removes a file from the return (soft delete, so the record and the audit trail stay).
create function public.remove_return_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.tax_return_documents;
  v_status public.tax_return_status;
begin
  select * into d from public.tax_return_documents x where x.id = p_document_id and x.deleted_at is null for update;
  if not found or not private.is_client_staff(d.client_id) then
    raise exception 'document not found' using errcode = '42501';
  end if;
  select r.status into v_status from public.tax_returns r where r.id = d.return_id;
  if v_status <> 'draft' then
    raise exception 'files can only be removed while the return is a draft' using errcode = '22023';
  end if;
  update public.tax_return_documents set deleted_at = now() where id = d.id;
end;
$$;

revoke all on function public.mark_return_documents_used(uuid, uuid[]) from public, anon;
revoke all on function public.remove_return_document(uuid) from public, anon;
grant execute on function public.mark_return_documents_used(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.remove_return_document(uuid) to authenticated, service_role;
