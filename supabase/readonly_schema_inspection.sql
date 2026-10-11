-- READ-ONLY. Nothing here writes, alters, or deletes anything.
-- Run each block in the Supabase SQL Editor and share the results back —
-- this is the only way to answer the live-schema questions from outside
-- the project (no Dashboard/service-role access is available here).

-- 1. Every public table with a user-linking column
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and column_name in ('user_id', 'owner_id', 'author_id', 'profile_id')
order by table_name, column_name;

-- 1b. Full list of public tables (to catch anything not yet referenced by the app,
--     e.g. a report_confirmations-style table)
select table_name
from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE'
order by table_name;

-- 2 & 4. Source of confirm_report, get_active_reports, get_hype_count
select p.proname, pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('confirm_report', 'get_active_reports', 'get_hype_count');

-- 5. Every foreign key either between public tables, or from a public table to
-- auth.users. Built directly on pg_catalog/pg_constraint rather than the
-- information_schema view joins, which assume child and parent share a
-- schema (breaking on any FK into auth.*) and don't cleanly represent
-- composite keys. conkey/confkey are paired via matching ordinality so
-- multi-column foreign keys stay correctly associated column-for-column
-- rather than producing a cross product. pg_get_constraintdef() gives the
-- full authoritative definition (including MATCH type, deferrability, and
-- ON UPDATE/ON DELETE) alongside the decoded individual fields below.
select
  con.conname as constraint_name,
  child_ns.nspname as child_schema,
  child_cls.relname as child_table,
  array_agg(child_att.attname order by u.ord) as child_columns,
  parent_ns.nspname as parent_schema,
  parent_cls.relname as parent_table,
  array_agg(parent_att.attname order by u.ord) as parent_columns,
  case con.confdeltype
    when 'a' then 'NO ACTION'
    when 'r' then 'RESTRICT'
    when 'c' then 'CASCADE'
    when 'n' then 'SET NULL'
    when 'd' then 'SET DEFAULT'
    else con.confdeltype::text
  end as on_delete,
  con.condeferrable as is_deferrable,
  con.condeferred as initially_deferred,
  pg_get_constraintdef(con.oid) as full_definition
from pg_constraint con
join pg_class child_cls on child_cls.oid = con.conrelid
join pg_namespace child_ns on child_ns.oid = child_cls.relnamespace
join pg_class parent_cls on parent_cls.oid = con.confrelid
join pg_namespace parent_ns on parent_ns.oid = parent_cls.relnamespace
join lateral unnest(con.conkey) with ordinality as u(attnum, ord) on true
join pg_attribute child_att
  on child_att.attrelid = con.conrelid and child_att.attnum = u.attnum
join lateral unnest(con.confkey) with ordinality as pu(attnum, ord) on pu.ord = u.ord
join pg_attribute parent_att
  on parent_att.attrelid = con.confrelid and parent_att.attnum = pu.attnum
where con.contype = 'f'
  and child_ns.nspname = 'public'
  and (
    parent_ns.nspname = 'public'
    or (parent_ns.nspname = 'auth' and parent_cls.relname = 'users')
  )
group by
  con.oid, con.conname, child_ns.nspname, child_cls.relname,
  parent_ns.nspname, parent_cls.relname, con.confdeltype,
  con.condeferrable, con.condeferred
order by child_schema, child_table, constraint_name;

-- 6. Triggers and views that touch these tables
select trigger_name, event_object_table, action_timing, event_manipulation, action_statement
from information_schema.triggers
where trigger_schema = 'public';

select table_name, view_definition
from information_schema.views
where table_schema = 'public';
