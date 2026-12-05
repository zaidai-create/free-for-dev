-- Reversals: dated in Pakistan time, and traceable to the original's source document.
--
-- The first version dated a reversal with current_date, which is the UTC date: between midnight
-- and 05:00 in Karachi it fell on the previous day, possibly in a month that is already closed.
-- It also left out the source document, so the reversal could not be traced to the paper it undoes,
-- and a line with no note became "Reversal: " with nothing after it.
-- Same signature and grants; only the body changes.

create or replace function public.reverse_journal_entry(p_entry_id uuid, p_reason text)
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
    total_paisa, posted_at, posted_by, source_document_id, created_by)
  values (v.client_id, (now() at time zone 'Asia/Karachi')::date, 'Reversal: ' || v.memo, 'draft',
    v.id, btrim(p_reason), v.total_paisa, null, null, v.source_document_id, (select auth.uid()))
  returning * into v_new;

  insert into public.journal_lines (entry_id, client_id, account_id, debit_paisa, credit_paisa,
    description, line_no, created_by)
  select v_new.id, l.client_id, l.account_id, l.credit_paisa, l.debit_paisa,
    coalesce('Reversal: ' || nullif(btrim(l.description), ''), 'Reversal'), l.line_no, (select auth.uid())
  from public.journal_lines l where l.entry_id = v.id;

  perform private.post_journal_entry(v_new.id, (select auth.uid()));
  update public.journal_entries set status = 'reversed' where id = v.id;
  select * into v_new from public.journal_entries where id = v_new.id;
  return v_new;
end;
$$;
