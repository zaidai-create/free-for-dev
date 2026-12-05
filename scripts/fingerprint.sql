-- One line per table: name, row count and an md5 of its rows. The same lines before a backup and
-- after a restore mean the same data arrived. Used by scripts/backup.sh and scripts/restore.sh.
--
-- Our own tables (public, private) are hashed row by row. For the Supabase-managed tables only the
-- ids are hashed: a newer project can add columns to them, which would change every row's text.
select format(
  'select %L, count(*), coalesce(md5(string_agg(%s, E''\n'' order by %s)), ''-'') from %I.%I t',
  n.nspname || '.' || c.relname,
  k.expr,
  k.expr,
  n.nspname,
  c.relname
)
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral (
  select case when n.nspname in ('public', 'private') then 't::text' else 't.id::text' end as expr
) k
where c.relkind = 'r'
  and (
    n.nspname in ('public', 'private')
    or (n.nspname, c.relname) in (('auth', 'users'), ('auth', 'identities'), ('storage', 'buckets'), ('storage', 'objects'))
  )
order by n.nspname, c.relname
\gexec
