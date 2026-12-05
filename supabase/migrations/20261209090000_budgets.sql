-- Budgets: a planned amount per client, account and month, compared with the posted ledger.
--
-- Amounts are in the account's natural direction (income earned, expense spent), in paisa,
-- never negative. Only income and expense accounts take a budget, and only accounts that take
-- postings (not groups). Every change goes through set_budget, which checks the caller is the
-- client's staff, and lands in the audit log. Client users do not see budgets: like the ledger
-- they come from, they stay with the firm.

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  account_id uuid not null references public.accounts (id) on delete restrict,
  month date not null check (month = date_trunc('month', month)::date),
  amount_paisa bigint not null check (amount_paisa >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);
create unique index budgets_client_account_month_key on public.budgets (client_id, account_id, month);
create index budgets_client_month_idx on public.budgets (client_id, month);
create index budgets_account_idx on public.budgets (account_id);
create index budgets_created_by_idx on public.budgets (created_by);
create trigger budgets_set_updated_at before update on public.budgets
  for each row execute function private.set_updated_at();
create trigger budgets_audit after insert or update or delete on public.budgets
  for each row execute function private.audit_row();

alter table public.budgets enable row level security;
revoke all on public.budgets from anon, authenticated;
grant select on public.budgets to authenticated;
grant all on public.budgets to service_role;
create policy budgets_select on public.budgets for select to authenticated
  using ((select private.is_client_staff(client_id)));

-- Sets the budget for some accounts over one or more months. Lines: [{account_id, amount_paisa}].
-- An amount of 0 removes that account's budget for those months. Months run from p_month for
-- p_months months (1 to 12). Returns how many account-months were set or removed.
create function public.set_budget(p_client_id uuid, p_month date, p_months integer, p_lines jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
  v_account uuid;
  v_amount bigint;
  v_month date;
  v_count integer := 0;
  v_rows integer;
begin
  if not private.is_client_staff(p_client_id) then
    raise exception 'client not found' using errcode = '42501';
  end if;
  if p_month is null or p_month <> date_trunc('month', p_month)::date or p_months is null or p_months not between 1 and 12 then
    raise exception 'give the first day of a month and 1 to 12 months' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 500 then
    raise exception 'give between 1 and 500 lines' using errcode = '22023';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_account := (v_line ->> 'account_id')::uuid;
    v_amount := (v_line ->> 'amount_paisa')::bigint;
    if v_amount is null or v_amount < 0 then
      raise exception 'amounts are whole paisa, not negative' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.accounts a
      where a.id = v_account and a.client_id = p_client_id and not a.is_group and a.type in ('income', 'expense')
    ) then
      raise exception 'only this client''s income and expense accounts take a budget' using errcode = '22023';
    end if;

    for i in 0 .. p_months - 1 loop
      v_month := (p_month + make_interval(months => i))::date;
      if v_amount = 0 then
        delete from public.budgets b where b.client_id = p_client_id and b.account_id = v_account and b.month = v_month;
      else
        insert into public.budgets (client_id, account_id, month, amount_paisa, created_by)
        values (p_client_id, v_account, v_month, v_amount, (select auth.uid()))
        on conflict (client_id, account_id, month)
        do update set amount_paisa = excluded.amount_paisa
        where public.budgets.amount_paisa is distinct from excluded.amount_paisa;
      end if;
      get diagnostics v_rows = row_count;
      v_count := v_count + v_rows;
    end loop;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.set_budget(uuid, date, integer, jsonb) from public, anon;
grant execute on function public.set_budget(uuid, date, integer, jsonb) to authenticated, service_role;
