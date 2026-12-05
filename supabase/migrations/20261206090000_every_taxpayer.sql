-- Returns for every kind of taxpayer: individuals, firms (AOPs) and companies, with every
-- income head (business, rent, pension, foreign income, dividends, capital gains, exports) and
-- the allowances and credits (Zakat, donations, pension fund).
--
-- The heads are one JSON object, read and checked by the app (lib/pk-tax.ts headsSchema), the
-- same way credits are. The database checks its shape and size, and that the return carries
-- the right registration number: a masked CNIC for an individual, an NTN for a firm or company.

create type public.taxpayer_kind as enum ('individual', 'aop', 'company');

alter table public.tax_returns
  add column taxpayer_kind public.taxpayer_kind not null default 'individual',
  -- A firm's or company's NTN is public (it is on the Active Taxpayers' List); it is kept whole.
  add column ntn text check (ntn ~ '^[0-9]{7}-[0-9]$'),
  add column income_heads jsonb not null default '{}'::jsonb
    check (jsonb_typeof(income_heads) = 'object' and pg_column_size(income_heads) <= 16384);

alter table public.tax_returns alter column cnic_masked drop not null;
alter table public.tax_returns
  add constraint tax_returns_registration_check check (
    case taxpayer_kind
      when 'individual' then cnic_masked is not null
      else ntn is not null and cnic_masked is null
    end
  );

create index tax_returns_kind_idx on public.tax_returns (taxpayer_kind) where deleted_at is null;

grant insert (taxpayer_kind, ntn, income_heads) on public.tax_returns to authenticated;
grant update (taxpayer_kind, ntn, income_heads) on public.tax_returns to authenticated;

-- True when any income head holds an amount. The minimum-tax rate is a setting, not income.
create function private.return_heads_have_income(p_heads jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1 from jsonb_each(p_heads) e
    where (e.key not in ('minimumTaxPercent', 'turnover', 'rentExpenses', 'foreignTaxPaid', 'zakat', 'donations', 'pensionFund')
           and jsonb_typeof(e.value) = 'number' and (e.value)::numeric > 0)
       or (e.key = 'capitalGains' and jsonb_typeof(e.value) = 'array' and jsonb_array_length(e.value) > 0)
  );
$$;

create or replace function public.set_return_status(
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
    if v.salary_paisa = 0 and v.bank_profit_paisa = 0 and v.other_income_paisa = 0
       and not private.return_heads_have_income(v.income_heads) then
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
revoke all on function private.return_heads_have_income(jsonb) from public, anon, authenticated;
