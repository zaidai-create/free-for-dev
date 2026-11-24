-- Month-end close as a guarded state machine.
--
-- Before this, a reviewer could set a period to any status with a plain update. Now the only way
-- to change a period's status is set_period_status, which allows these moves:
--   open      -> in_review   staff on the client ("ready for review")
--   in_review -> open        staff on the client (send back for more work)
--   in_review -> closed      the client's reviewer or a partner, only when nothing is left open
--   closed    -> open        a partner only, with a written reason (reopening)
-- Every move is written to the audit log.

drop policy reporting_periods_update_reviewer on public.reporting_periods;
revoke update on public.reporting_periods from authenticated;

-- What still stops a period from closing. Readable by anyone on the client, so the screen can
-- show the same list the database will check.
create function public.period_close_blockers(p_period_id uuid)
returns table (code text, label text, item_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.reporting_periods;
begin
  select * into v from public.reporting_periods p where p.id = p_period_id;
  if not found or not private.has_client_access(v.client_id) then
    raise exception 'period not found' using errcode = '42501';
  end if;

  return query
  select b.code, b.label, b.n
  from (
    select 'draft_entries' as code, 'Journal entries still waiting for approval' as label,
      (select count(*) from public.journal_entries e
       where e.client_id = v.client_id and e.status = 'draft' and e.deleted_at is null
         and e.entry_date between v.period_start and v.period_end) as n
    union all
    select 'unmatched_bank', 'Bank lines not yet matched or explained',
      (select count(*) from public.bank_transactions t
       where t.client_id = v.client_id and t.status = 'unmatched'
         and t.txn_date between v.period_start and v.period_end)
    union all
    select 'bank_exceptions', 'Bank lines marked as exceptions',
      (select count(*) from public.bank_transactions t
       where t.client_id = v.client_id and t.status = 'exception'
         and t.txn_date between v.period_start and v.period_end)
    union all
    select 'proposed_matches', 'Bank matches waiting for approval',
      (select count(*) from public.bank_matches m
       join public.bank_transactions t on t.id = m.bank_transaction_id
       where m.client_id = v.client_id and m.status = 'proposed'
         and t.txn_date between v.period_start and v.period_end)
  ) b
  where b.n > 0;
end;
$$;

create function public.set_period_status(
  p_period_id uuid,
  p_status public.period_status,
  p_note text default null
) returns public.reporting_periods
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.reporting_periods;
  v_blockers text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v from public.reporting_periods p where p.id = p_period_id for update;
  if not found or not private.is_client_staff(v.client_id) then
    raise exception 'period not found' using errcode = '42501';
  end if;
  if v.status = p_status then
    raise exception 'the period is already %', p_status using errcode = '22023';
  end if;

  if v.status = 'open' and p_status = 'in_review' then
    null;  -- any staff member on the client
  elsif v.status = 'in_review' and p_status = 'open' then
    null;
  elsif v.status = 'in_review' and p_status = 'closed' then
    if not private.can_review(v.client_id) then
      raise exception 'only the reviewer or a partner can close a month' using errcode = '42501';
    end if;
    select string_agg(b.label || ' (' || b.item_count || ')', '; ') into v_blockers
    from public.period_close_blockers(p_period_id) b;
    if v_blockers is not null then
      raise exception 'cannot close yet: %', v_blockers using errcode = 'P0001';
    end if;
  elsif v.status = 'closed' and p_status = 'open' then
    if not private.is_firm_admin() then
      raise exception 'only a partner can reopen a closed month' using errcode = '42501';
    end if;
    if v_note is null then
      raise exception 'say why the month is being reopened' using errcode = '22023';
    end if;
  else
    raise exception 'a % month cannot move to %', v.status, p_status using errcode = '22023';
  end if;

  update public.reporting_periods
  set status = p_status,
      closed_at = case when p_status = 'closed' then now() else null end,
      closed_by = case when p_status = 'closed' then (select auth.uid()) else null end
  where id = p_period_id
  returning * into v;

  perform private.write_audit('user', v.client_id, 'period_' || p_status::text, 'reporting_periods', v.id::text,
    jsonb_build_object('period_start', v.period_start, 'note', v_note));
  return v;
end;
$$;

revoke all on function public.period_close_blockers(uuid) from public, anon;
revoke all on function public.set_period_status(uuid, public.period_status, text) from public, anon;
grant execute on function public.period_close_blockers(uuid) to authenticated, service_role;
grant execute on function public.set_period_status(uuid, public.period_status, text) to authenticated, service_role;
