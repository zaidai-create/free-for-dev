-- The firm's own AI key, so the agents read documents with a real model instead of Sandbox.
--
-- A partner enters the provider, model and key in Settings. The key goes straight into
-- Supabase Vault (encrypted at rest); the table keeps only the vault secret's id and the last
-- four characters to show which key is set. Nobody reads the key back through the API: only the
-- agent worker, signed in with the service key, can call ai_settings_for_worker().

alter type public.ai_provider add value if not exists 'gemini';
alter type public.ai_provider add value if not exists 'groq';
alter type public.ai_provider add value if not exists 'openrouter';

create table private.ai_settings (
  id uuid primary key default gen_random_uuid(),
  -- One row for the firm.
  singleton boolean not null default true unique check (singleton),
  provider text not null check (provider in ('gemini', 'groq', 'openrouter', 'claude')),
  model text not null check (model ~ '^[A-Za-z0-9._:/-]{2,100}$'),
  secret_id uuid not null,
  key_hint text not null check (key_hint ~ '^[A-Za-z0-9_-]{4}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  updated_by uuid references auth.users (id)
);
create index ai_settings_created_by_idx on private.ai_settings (created_by);
create index ai_settings_updated_by_idx on private.ai_settings (updated_by);
create trigger ai_settings_set_updated_at before update on private.ai_settings
  for each row execute function private.set_updated_at();
alter table private.ai_settings enable row level security;
revoke all on private.ai_settings from public, anon, authenticated;

create function public.set_ai_settings(p_provider text, p_model text, p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := btrim(coalesce(p_key, ''));
  v_row private.ai_settings;
  v_secret uuid;
begin
  if not private.is_firm_admin() then
    raise exception 'only a partner can set the AI key' using errcode = '42501';
  end if;
  if p_provider not in ('gemini', 'groq', 'openrouter', 'claude') then
    raise exception 'unknown AI provider' using errcode = '22023';
  end if;
  if p_model !~ '^[A-Za-z0-9._:/-]{2,100}$' then
    raise exception 'the model name is not valid' using errcode = '22023';
  end if;
  if v_key !~ '^[A-Za-z0-9._-]{20,200}$' then
    raise exception 'the key does not look like an API key' using errcode = '22023';
  end if;

  select * into v_row from private.ai_settings for update;
  if found then
    perform vault.update_secret(v_row.secret_id, v_key);
    update private.ai_settings
    set provider = p_provider, model = p_model, key_hint = right(v_key, 4), updated_by = (select auth.uid())
    where id = v_row.id;
  else
    v_secret := vault.create_secret(v_key, 'financey_ai_key_' || replace(gen_random_uuid()::text, '-', ''), 'AI provider key for the Financey agents');
    insert into private.ai_settings (provider, model, secret_id, key_hint, updated_by)
    values (p_provider, p_model, v_secret, right(v_key, 4), (select auth.uid()));
  end if;

  -- The audit trail records who changed the provider and model; never the key.
  perform private.write_audit('user', null, 'ai_settings_changed', 'ai_settings', p_provider,
    jsonb_build_object('provider', p_provider, 'model', p_model, 'key_hint', right(v_key, 4)));
end;
$$;

create function public.clear_ai_settings()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row private.ai_settings;
begin
  if not private.is_firm_admin() then
    raise exception 'only a partner can remove the AI key' using errcode = '42501';
  end if;
  select * into v_row from private.ai_settings for update;
  if not found then
    return;
  end if;
  delete from vault.secrets where id = v_row.secret_id;
  delete from private.ai_settings where id = v_row.id;
  perform private.write_audit('user', null, 'ai_settings_removed', 'ai_settings', v_row.provider, '{}'::jsonb);
end;
$$;

-- What the screens show: the provider and model to the firm's people, and which key (its last
-- four characters) to partners. Never the key.
create function public.ai_settings_status()
returns table (provider text, model text, key_hint text, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.provider, s.model,
         case when private.is_firm_admin() then s.key_hint end,
         case when private.is_firm_admin() then s.updated_at end
  from private.ai_settings s
  where (select auth.uid()) is not null
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.firm_role in ('admin', 'staff'));
$$;

-- The agent worker's read of the key. Only the service role may call it.
create function public.ai_settings_for_worker()
returns table (provider text, model text, api_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.provider, s.model, d.decrypted_secret
  from private.ai_settings s
  join vault.decrypted_secrets d on d.id = s.secret_id;
$$;

revoke all on function public.set_ai_settings(text, text, text) from public, anon;
revoke all on function public.clear_ai_settings() from public, anon;
revoke all on function public.ai_settings_status() from public, anon;
revoke all on function public.ai_settings_for_worker() from public, anon, authenticated;
grant execute on function public.set_ai_settings(text, text, text) to authenticated;
grant execute on function public.clear_ai_settings() to authenticated;
grant execute on function public.ai_settings_status() to authenticated;
grant execute on function public.ai_settings_for_worker() to service_role;
