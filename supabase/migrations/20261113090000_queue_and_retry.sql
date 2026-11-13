-- Uploading a document starts the pipeline, and staff can retry a failed agent task.

-- Any upload queues Document Intelligence, including uploads by a client's own users, who
-- cannot queue agent work themselves. Rows written as 'pending' (a two-step upload by the
-- service, such as the demo seed) queue their own task once the file is in place.
create function private.queue_document() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.storage_path <> 'pending' and new.status = 'uploaded' then
    insert into public.agent_tasks (client_id, agent, document_id, created_by)
    values (new.client_id, 'document_intelligence', new.id, new.uploaded_by);
  end if;
  return new;
end;
$$;
create trigger documents_queue_agent after insert on public.documents
  for each row execute function private.queue_document();

create function public.retry_agent_task(p_task_id uuid) returns public.agent_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.agent_tasks;
begin
  select * into v from public.agent_tasks t where t.id = p_task_id for update;
  if not found or not private.is_client_staff(v.client_id) then
    raise exception 'task not found' using errcode = '42501';
  end if;
  if v.status <> 'failed' then
    raise exception 'only a failed task can be retried' using errcode = '22023';
  end if;
  update public.agent_tasks
  set status = 'queued', error = null, next_attempt_at = null, attempts = 0, finished_at = null
  where id = p_task_id
  returning * into v;
  if v.document_id is not null and v.agent = 'document_intelligence' then
    update public.documents set status = 'uploaded' where id = v.document_id;
  end if;
  perform private.write_audit('user', v.client_id, 'retry', 'agent_tasks', v.id::text, '{}'::jsonb);
  return v;
end;
$$;

revoke all on function private.queue_document() from public, anon, authenticated;
revoke all on function public.retry_agent_task(uuid) from public, anon;
grant execute on function public.retry_agent_task(uuid) to authenticated, service_role;

-- An agent task that waited for people is done once every approval it raised is decided.
create function private.close_reviewed_task() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_id is not null and old.status = 'pending' and new.status <> 'pending'
     and not exists (
       select 1 from public.approvals a where a.task_id = new.task_id and a.status = 'pending'
     ) then
    update public.agent_tasks set status = 'succeeded'
    where id = new.task_id and status = 'awaiting_review';
  end if;
  return new;
end;
$$;
create trigger approvals_close_task after update of status on public.approvals
  for each row execute function private.close_reviewed_task();
revoke all on function private.close_reviewed_task() from public, anon, authenticated;
