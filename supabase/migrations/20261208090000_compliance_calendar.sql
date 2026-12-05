-- Compliance calendar: standard Pakistan due dates per client, the firm's own deadlines, and
-- "done" with who and when.
--
-- Deadlines were only ever written by the seed and read on Today and Tax. Staff can now add them
-- and mark them done, through two functions that check the caller is the client's staff. There
-- are still no insert or update policies: every change goes through those functions and lands in
-- the audit log. Client users keep read access to their own deadlines.

alter table public.compliance_deadlines
  -- Which standard rule made the row (lib/pk-deadlines.ts), so adding the same months twice adds
  -- nothing. Null for a deadline someone typed in.
  add column rule_code text check (rule_code is null or rule_code ~ '^[a-z0-9_]{1,40}$'),
  -- Where the date comes from, shown next to it: a law section or an FBR page.
  add column source text check (source is null or length(source) <= 300),
  add column done_by uuid references auth.users (id),
  -- Not valid: rows written before this change are left as they are; new writes are checked.
  add constraint compliance_deadlines_title_check check (btrim(title) <> '' and length(title) <= 200) not valid,
  add constraint compliance_deadlines_note_check check (note is null or length(note) <= 1000) not valid;

create index compliance_deadlines_done_by_idx on public.compliance_deadlines (done_by);
create index compliance_deadlines_due_idx on public.compliance_deadlines (due_date) where done_at is null;
create unique index compliance_deadlines_rule_key on public.compliance_deadlines (client_id, rule_code, due_date)
  where rule_code is not null;

create trigger compliance_deadlines_audit after insert or update on public.compliance_deadlines
  for each row execute function private.audit_row();

-- Adds deadlines for one client. Items: [{title, due_date, rule_code?, source?, note?}], at most
-- 100. A standard deadline already on the calendar is skipped. Returns how many were added.
create function public.add_compliance_deadlines(p_client_id uuid, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_added integer := 0;
  v_rows integer;
begin
  if not private.is_client_staff(p_client_id) then
    raise exception 'client not found' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'give between 1 and 100 deadlines' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce(btrim(v_item ->> 'title'), '') = '' or (v_item ->> 'due_date') is null then
      raise exception 'each deadline needs a title and a date' using errcode = '22023';
    end if;
    insert into public.compliance_deadlines (client_id, title, due_date, rule_code, source, note, created_by)
    values (p_client_id, btrim(v_item ->> 'title'), (v_item ->> 'due_date')::date,
      nullif(v_item ->> 'rule_code', ''), nullif(btrim(v_item ->> 'source'), ''),
      nullif(btrim(v_item ->> 'note'), ''), (select auth.uid()))
    on conflict (client_id, rule_code, due_date) where rule_code is not null do nothing;
    get diagnostics v_rows = row_count;
    v_added := v_added + v_rows;
  end loop;
  return v_added;
end;
$$;

-- Marks a deadline done (or not done again), with an optional note such as the PSID or
-- "not needed this month".
create function public.set_compliance_deadline_done(p_id uuid, p_done boolean, p_note text default null)
returns public.compliance_deadlines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.compliance_deadlines;
begin
  select * into v from public.compliance_deadlines d where d.id = p_id for update;
  if not found or not private.is_client_staff(v.client_id) then
    raise exception 'deadline not found' using errcode = '42501';
  end if;
  update public.compliance_deadlines
  set done_at = case when p_done then coalesce(v.done_at, now()) end,
      done_by = case when p_done then coalesce(v.done_by, (select auth.uid())) end,
      note = coalesce(nullif(btrim(p_note), ''), v.note)
  where id = p_id
  returning * into v;
  return v;
end;
$$;

revoke all on function public.add_compliance_deadlines(uuid, jsonb) from public, anon;
revoke all on function public.set_compliance_deadline_done(uuid, boolean, text) from public, anon;
grant execute on function public.add_compliance_deadlines(uuid, jsonb) to authenticated, service_role;
grant execute on function public.set_compliance_deadline_done(uuid, boolean, text) to authenticated, service_role;
