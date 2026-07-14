-- pgTAP workspace-isolation tests.
-- Run with: supabase test db   (requires pgtap extension in the test shadow db)
-- Proves workspace A members cannot read workspace B's CRM data.

begin;
create extension if not exists pgtap;
select plan(12);

-- fixtures: two users, two workspaces
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');

insert into public.workspaces (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'WS A', 'ws-a'),
  ('10000000-0000-0000-0000-000000000002', 'WS B', 'ws-b');

insert into public.workspace_members (workspace_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'owner');

-- seed one row per protected table in workspace B (as service role, bypassing RLS)
insert into public.crm_notes (workspace_id, subject_kind, subject_id, body, author_id)
  values ('10000000-0000-0000-0000-000000000002', 'caller',
          '20000000-0000-0000-0000-000000000001', 'secret note', '00000000-0000-0000-0000-00000000000b');
insert into public.caller_lists (workspace_id, name)
  values ('10000000-0000-0000-0000-000000000002', 'B list');
insert into public.watchlists (workspace_id, name)
  values ('10000000-0000-0000-0000-000000000002', 'B watchlist');
insert into public.alert_rules (workspace_id, name, trigger_type, conditions)
  values ('10000000-0000-0000-0000-000000000002', 'B rule', 'runner_score', '{}');
insert into public.tasks (workspace_id, title)
  values ('10000000-0000-0000-0000-000000000002', 'B task');
insert into public.investigations (workspace_id, title)
  values ('10000000-0000-0000-0000-000000000002', 'B investigation');
with t as (
  insert into public.tokens (chain, contract_address) values ('solana','TESTTOKEN1') returning id
)
insert into public.paper_trades (workspace_id, user_id, token_id, position_size_usd)
  select '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', id, 100 from t;
insert into public.provider_connections (workspace_id, provider)
  values ('10000000-0000-0000-0000-000000000002', 'dexscreener');
insert into public.saved_searches (workspace_id, name, scope, filters)
  values ('10000000-0000-0000-0000-000000000002', 'B search', 'feed', '{}');

-- impersonate user A
set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select is((select count(*) from public.crm_notes)::int,            0, 'A cannot read B notes');
select is((select count(*) from public.caller_lists)::int,         0, 'A cannot read B caller lists');
select is((select count(*) from public.watchlists)::int,           0, 'A cannot read B watchlists');
select is((select count(*) from public.alert_rules)::int,          0, 'A cannot read B alert rules');
select is((select count(*) from public.tasks)::int,                0, 'A cannot read B tasks');
select is((select count(*) from public.investigations)::int,       0, 'A cannot read B investigations');
select is((select count(*) from public.paper_trades)::int,         0, 'A cannot read B paper trades');
select is((select count(*) from public.provider_connections)::int, 0, 'A cannot read B provider connections');
select is((select count(*) from public.saved_searches)::int,       0, 'A cannot read B saved searches/reports');

-- A cannot write into B either
select throws_ok(
  $$insert into public.crm_notes (workspace_id, subject_kind, subject_id, body, author_id)
    values ('10000000-0000-0000-0000-000000000002','caller',
            '20000000-0000-0000-0000-000000000001','intrusion','00000000-0000-0000-0000-00000000000a')$$,
  '42501', null, 'A cannot insert notes into B');

-- impersonate user B: sees own rows
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((select count(*) from public.crm_notes)::int,   1, 'B reads own notes');
select is((select count(*) from public.watchlists)::int,  1, 'B reads own watchlists');

select * from finish();
rollback;
