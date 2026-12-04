-- Client papers kept with a tax return: who can add, see, use and remove them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create schema tests;
create function tests.run_as(p_uid uuid, p_sql text) returns text
language plpgsql
as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    execute p_sql into v;
  exception when others then
    v := 'ERROR:' || sqlstate;
  end;
  reset role;
  return v;
end;
$$;

-- b2 accountant, b5 the taxpayer (client user), b6 another client's user
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@docs.test'),
  ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'taxpayer@docs.test'),
  ('00000000-0000-0000-0000-0000000000b6', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@docs.test');
update public.profiles set firm_role = 'staff' where id = '00000000-0000-0000-0000-0000000000b2';
insert into public.clients (id, name) values
  ('00000000-0000-0000-0000-0000000000d1', 'Kamran Ali'),
  ('00000000-0000-0000-0000-0000000000d2', 'Other Person');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b5', 'client_viewer'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b6', 'client_viewer');
insert into public.tax_returns (id, client_id, tax_year, taxpayer_name, cnic_masked, status) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', 2026, 'Kamran Ali', '35202-•••••••-1', 'draft');
insert into public.tax_returns (id, client_id, tax_year, taxpayer_name, cnic_masked, status, submitted_by) values
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000d1', 2025, 'Kamran Ali', '35202-•••••••-1', 'in_review',
   '00000000-0000-0000-0000-0000000000b2');

create function tests.add_doc(p_return uuid, p_client uuid, p_hash text, p_status text default 'read') returns text
language sql as $$
  select format($q$insert into public.tax_return_documents
      (return_id, client_id, kind, file_name, storage_path, mime_type, size_bytes, sha256, status, found)
      values (%L, %L, 'salary_certificate', 'salary.pdf', %L, 'application/pdf', 1000, %L, %L,
              '{"amounts":[{"field":"salary","paisa":250000000,"label":"Taxable salary"}]}')
      returning id::text$q$, p_return, p_client, p_client::text || '/x/' || p_hash || '.pdf', p_hash, p_status)
$$;

select matches(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  tests.add_doc('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', repeat('a', 64))),
  '^[0-9a-f-]{36}$', 'the accountant adds the salary certificate to a draft');
select matches(tests.run_as('00000000-0000-0000-0000-0000000000b5',
  tests.add_doc('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', repeat('b', 64))),
  '^[0-9a-f-]{36}$', 'the taxpayer adds their own papers from their login');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b6',
  tests.add_doc('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', repeat('c', 64))),
  'ERROR:42501', 'another client''s user cannot add papers');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b6',
  tests.add_doc('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d2', repeat('c', 64))),
  'ERROR:42501', 'a file cannot be filed under a different client than the return');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  tests.add_doc('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000d1', repeat('d', 64))),
  'ERROR:42501', 'nothing is added once the return has gone for review');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  tests.add_doc('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', repeat('e', 64), 'used')),
  'ERROR:42501', 'a file cannot be added already marked as used');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  tests.add_doc('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', repeat('a', 64))),
  'ERROR:23505', 'the same file is not added twice to one return');

select is(tests.run_as('00000000-0000-0000-0000-0000000000b6',
  $$select count(*)::text from public.tax_return_documents$$), '0', 'another client''s user sees none of the papers');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b5',
  $$update public.tax_return_documents set found = '{}' returning 'ok'$$),
  'ERROR:42501', 'nobody edits what was read directly');

select is(tests.run_as('00000000-0000-0000-0000-0000000000b5',
  $$select public.mark_return_documents_used('00000000-0000-0000-0000-0000000000f1',
    array(select id from public.tax_return_documents))::text$$),
  'ERROR:42501', 'the taxpayer cannot put figures on the return');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$select public.mark_return_documents_used('00000000-0000-0000-0000-0000000000f1',
    array(select id from public.tax_return_documents))::text$$),
  '2', 'the accountant marks both files as used');
select is((select count(*)::int from public.audit_log where action = 'tax_return_filled_from_documents'
    and entity_id = '00000000-0000-0000-0000-0000000000f1'), 1,
  'filling from documents is in the activity log');

select is(tests.run_as('00000000-0000-0000-0000-0000000000b5',
  $$select public.remove_return_document((select id from public.tax_return_documents limit 1))::text$$),
  'ERROR:42501', 'the taxpayer cannot remove a file');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2',
  $$with x as (select public.remove_return_document((select id from public.tax_return_documents order by created_at limit 1))) select 'ok' from x$$),
  'ok', 'the accountant removes a file, which is kept in the record');

select * from finish();
rollback;
