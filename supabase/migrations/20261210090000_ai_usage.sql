-- AI usage: one row for every call the agents make to an AI provider, with the tokens the
-- provider reported. It lets a partner see what the agents use, by provider, model, agent and
-- step, and spot a free limit running out before uploads start to wait.
--
-- Only the agent worker writes rows (service role). Partners read them; the rest of the firm and
-- client users do not. A call that failed is recorded too (ok = false), because a provider counts
-- it against the limit all the same. The rows hold no prompt, answer or key: only counts.

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete set null,
  task_id uuid references public.agent_tasks (id) on delete set null,
  agent text not null check (char_length(agent) between 1 and 60),
  purpose text not null check (char_length(purpose) between 1 and 60),
  provider text not null check (char_length(provider) between 1 and 30),
  model text not null check (char_length(model) between 1 and 120),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  ok boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index ai_usage_created_idx on public.ai_usage (created_at);
create index ai_usage_client_idx on public.ai_usage (client_id);
create index ai_usage_task_idx on public.ai_usage (task_id);
create index ai_usage_created_by_idx on public.ai_usage (created_by);
create trigger ai_usage_set_updated_at before update on public.ai_usage
  for each row execute function private.set_updated_at();

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;
grant all on public.ai_usage to service_role;
create policy ai_usage_select on public.ai_usage for select to authenticated
  using ((select private.is_firm_admin()));

-- Totals for the Settings screen, by provider, model, agent and step, for days in Pakistan time
-- from p_from to p_to. Runs as the caller, so only partners get rows.
create function public.ai_usage_summary(p_from date, p_to date)
returns table (
  provider text,
  model text,
  agent text,
  purpose text,
  calls bigint,
  failed bigint,
  input_tokens bigint,
  output_tokens bigint,
  last_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select u.provider, u.model, u.agent, u.purpose,
         count(*), count(*) filter (where not u.ok),
         coalesce(sum(u.input_tokens), 0)::bigint, coalesce(sum(u.output_tokens), 0)::bigint,
         max(u.created_at)
  from public.ai_usage u
  where (u.created_at at time zone 'Asia/Karachi')::date between p_from and p_to
  group by u.provider, u.model, u.agent, u.purpose
  order by count(*) desc, u.provider, u.model, u.agent, u.purpose;
$$;
revoke all on function public.ai_usage_summary(date, date) from public, anon;
grant execute on function public.ai_usage_summary(date, date) to authenticated, service_role;
