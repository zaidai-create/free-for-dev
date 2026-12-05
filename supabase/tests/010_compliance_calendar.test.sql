-- Compliance calendar: only the client's staff add deadlines and mark them done; standard ones
-- are not added twice; every change is in the audit log; client users read their own only.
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

-- b2 accountant on client one, b4 accountant on client two only, b5 client one's viewer
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'acc@cal.test'),
  ('00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'acc2@cal.test'),
  ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@cal-one.test');
update public.profiles set firm_role = 'staff'
where id in ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b4');
insert into public.clients (id, name, status) values
  ('00000000-0000-0000-0000-0000000000c1', 'Cal One', 'active'),
  ('00000000-0000-0000-0000-0000000000c2', 'Cal Two', 'active');
insert into public.client_members (client_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b2', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b4', 'accountant'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b5', 'client_viewer');

select is(tests.run_as('00000000-0000-0000-0000-0000000000b2', $$select public.add_compliance_deadlines('00000000-0000-0000-0000-0000000000c1',
  '[{"title": "Sales tax return for November 2026", "due_date": "2026-12-18", "rule_code": "st_return", "source": "FBR: sales tax due dates"},
    {"title": "Reply to FBR notice", "due_date": "2026-12-22", "note": "s.114(4)"}]')::text$$),
  '2', 'the accountant adds a standard and a custom deadline');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2', $$select public.add_compliance_deadlines('00000000-0000-0000-0000-0000000000c1',
  '[{"title": "Sales tax return for November 2026", "due_date": "2026-12-18", "rule_code": "st_return"}]')::text$$),
  '0', 'the same standard deadline is not added twice');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b5', $$select public.add_compliance_deadlines('00000000-0000-0000-0000-0000000000c1',
  '[{"title": "x", "due_date": "2026-12-20"}]')::text$$),
  'ERROR:42501', 'a client user cannot add deadlines');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b4', $$select public.add_compliance_deadlines('00000000-0000-0000-0000-0000000000c1',
  '[{"title": "x", "due_date": "2026-12-20"}]')::text$$),
  'ERROR:42501', 'another client''s accountant cannot add deadlines here');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2', $$select public.add_compliance_deadlines('00000000-0000-0000-0000-0000000000c1',
  '[{"title": "  ", "due_date": "2026-12-20"}]')::text$$),
  'ERROR:22023', 'a deadline needs a title');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2', $$select public.add_compliance_deadlines('00000000-0000-0000-0000-0000000000c1',
  (select jsonb_agg(jsonb_build_object('title', 'd' || g, 'due_date', '2027-01-01')) from generate_series(1, 101) g))::text$$),
  'ERROR:22023', 'at most 100 at a time');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2', $$insert into public.compliance_deadlines (client_id, title, due_date)
  values ('00000000-0000-0000-0000-0000000000c1', 'direct', '2026-12-30') returning 'inserted'$$),
  'ERROR:42501', 'nobody writes to the table directly');

-- Done, and undone.
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2', $$select (public.set_compliance_deadline_done(
  (select id from public.compliance_deadlines where title = 'Reply to FBR notice'), true, 'Replied on IRIS')).done_by::text$$),
  '00000000-0000-0000-0000-0000000000b2', 'the accountant marks it done, and is recorded as the one who did');
select is((select note from public.compliance_deadlines where title = 'Reply to FBR notice'),
  'Replied on IRIS', 'the note is kept');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b2', $$select coalesce((public.set_compliance_deadline_done(
  (select id from public.compliance_deadlines where title = 'Reply to FBR notice'), false)).done_at::text, 'open')$$),
  'open', 'and can open it again');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b5', $$select (public.set_compliance_deadline_done(
  (select id from public.compliance_deadlines where title = 'Reply to FBR notice'), true)).id::text$$),
  'ERROR:42501', 'a client user cannot mark deadlines done');

-- Who reads what, and the audit trail.
select is(tests.run_as('00000000-0000-0000-0000-0000000000b5', $$select count(*)::text from public.compliance_deadlines$$),
  '2', 'the client user sees its own deadlines');
select is(tests.run_as('00000000-0000-0000-0000-0000000000b4', $$select count(*)::text from public.compliance_deadlines
  where client_id = '00000000-0000-0000-0000-0000000000c1'$$),
  '0', 'another client''s accountant sees none of them');
select ok((select count(*) >= 4 from public.audit_log where entity_type = 'compliance_deadlines'
  and client_id = '00000000-0000-0000-0000-0000000000c1'), 'each add and each change is in the audit log');

select * from finish();
rollback;
