-- ============================================================================
-- AlphaCall CRM — migration 0001: initial production schema
-- Target: Supabase Postgres 15+. Apply with `supabase db push` or
-- `psql -f`. Rollback: supabase/migrations/rollback/20260712000001_down.sql
--
-- Design rules:
--  * Market facts (posts, tokens, calls, snapshots, narratives, convergence)
--    are GLOBAL rows shared by all workspaces.
--  * CRM state (notes, tags, lists, statuses, watchlists, alerts, tasks,
--    investigations, paper trades, journals) is WORKSPACE-scoped with RLS.
--  * Tokens are identified by (chain, contract_address) — never ticker.
--  * Snapshots are immutable: no UPDATE/DELETE grants, enforced by trigger.
--  * Every table: PK, timestamps; workspace tables: soft delete via deleted_at.
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------- utilities
create or replace function public.tg_set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.tg_forbid_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'table % is append-only (immutable snapshots)', tg_table_name;
end $$;

-- ------------------------------------------------------ identity & tenancy
create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        citext not null unique,
  mode        text not null default 'live' check (mode in ('demo','live')),
  settings    jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null default '',
  avatar_url    text,
  settings      jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  role          text not null default 'analyst'
                check (role in ('owner','admin','analyst','viewer')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index on public.workspace_members (user_id);

create table public.workspace_invitations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  email         citext not null,
  role          text not null default 'analyst'
                check (role in ('admin','analyst','viewer')),
  token_hash    text not null unique,
  invited_by    uuid references auth.users(id),
  expires_at    timestamptz not null,
  accepted_at   timestamptz,
  created_at    timestamptz not null default now(),
  unique (workspace_id, email)
);

-- membership helpers used by RLS policies
create or replace function public.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from workspace_members m
                  where m.workspace_id = ws and m.user_id = auth.uid()); $$;

create or replace function public.has_workspace_role(ws uuid, roles text[])
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from workspace_members m
                  where m.workspace_id = ws and m.user_id = auth.uid()
                    and m.role = any(roles)); $$;

-- ------------------------------------------------------ provider connections
create table public.provider_connections (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  provider       text not null,           -- 'x_api','dexscreener','birdeye',...
  capabilities   text[] not null default '{}',
  enabled        boolean not null default true,
  priority       int not null default 100,
  -- encrypted secret reference: secrets live in Vault/edge config, never plaintext
  secret_ref     text,
  config         jsonb not null default '{}',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  unique (workspace_id, provider)
);

create table public.provider_health_events (
  id          bigint generated always as identity primary key,
  provider    text not null,
  event       text not null check (event in
              ('ok','error','rate_limited','timeout','circuit_open','circuit_close','paused','resumed')),
  latency_ms  int,
  detail      jsonb not null default '{}',
  at          timestamptz not null default now()
);
create index on public.provider_health_events (provider, at desc);

-- ------------------------------------------------------------------ callers
create table public.callers (
  id                  uuid primary key default gen_random_uuid(),
  platform            text not null default 'x' check (platform in ('x','telegram','discord')),
  platform_author_id  text not null,
  username            citext not null,
  display_name        text not null default '',
  bio                 text,
  avatar_url          text,
  account_created_at  timestamptz,
  verified            boolean,
  first_seen_at       timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (platform, platform_author_id)
);
create index on public.callers (username);

create table public.caller_aliases (
  id          uuid primary key default gen_random_uuid(),
  caller_id   uuid not null references public.callers(id) on delete cascade,
  platform    text not null,
  handle      citext not null,
  source      text not null default 'observed' check (source in ('observed','manual','inferred')),
  confidence  numeric not null default 1 check (confidence between 0 and 1),
  created_at  timestamptz not null default now(),
  unique (platform, handle, caller_id)
);

-- workspace CRM overlay on a global caller
create table public.caller_profiles (
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  caller_id     uuid not null references public.callers(id) on delete cascade,
  status        text not null default 'new' check (status in
                ('new','monitoring','verified','high_priority','questionable','blacklisted','archived')),
  followed      boolean not null default false,
  assigned_to   uuid references auth.users(id),
  custom_fields jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  primary key (workspace_id, caller_id)
);
create index on public.caller_profiles (workspace_id, status);

create table public.caller_tags (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  caller_id     uuid not null references public.callers(id) on delete cascade,
  tag           citext not null,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  unique (workspace_id, caller_id, tag)
);

create table public.caller_lists (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null,
  description   text,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (workspace_id, name)
);

create table public.caller_list_members (
  list_id     uuid not null references public.caller_lists(id) on delete cascade,
  caller_id   uuid not null references public.callers(id) on delete cascade,
  added_by    uuid references auth.users(id),
  created_at  timestamptz not null default now(),
  primary key (list_id, caller_id)
);

create table public.caller_status_history (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  caller_id     uuid not null references public.callers(id) on delete cascade,
  from_status   text,
  to_status     text not null,
  changed_by    uuid references auth.users(id),
  reason        text,
  at            timestamptz not null default now()
);
create index on public.caller_status_history (workspace_id, caller_id, at desc);

-- ------------------------------------------------------------------- tokens
create table public.tokens (
  id                uuid primary key default gen_random_uuid(),
  chain             text not null,            -- 'solana','ethereum','base',...
  contract_address  text not null,
  name              text not null default '',
  ticker            text not null default '', -- NEVER unique; identity = chain+contract
  decimals          int,
  launch_at         timestamptz,
  deployer_wallet   text,
  metadata          jsonb not null default '{}',
  superseded_by     uuid references public.tokens(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (chain, contract_address)
);
create index on public.tokens (ticker);
create index on public.tokens (chain, launch_at desc);

create table public.token_pairs (
  id            uuid primary key default gen_random_uuid(),
  token_id      uuid not null references public.tokens(id) on delete cascade,
  chain         text not null,
  pair_address  text not null,
  dex           text not null,
  base_symbol   text not null default '',
  pool_created_at timestamptz,
  created_at    timestamptz not null default now(),
  unique (chain, pair_address)
);
create index on public.token_pairs (token_id);

-- ------------------------------------------------------------- social posts
create table public.social_posts (
  id                 uuid primary key default gen_random_uuid(),
  platform           text not null check (platform in ('x','telegram','discord')),
  platform_post_id   text not null,
  caller_id          uuid not null references public.callers(id),
  kind               text not null default 'original' check (kind in
                     ('original','reply','quote','repost')),
  parent_platform_post_id text,
  text               text not null,
  lang               text,
  urls               text[] not null default '{}',
  media              jsonb not null default '[]',
  raw                jsonb not null,            -- immutable provider payload
  posted_at          timestamptz not null,
  author_followers_at_post int,
  ingested_at        timestamptz not null default now(),
  edited_at          timestamptz,
  deleted_at         timestamptz,               -- fact of deletion; analysis retained
  dedupe_fingerprint text not null,
  unique (platform, platform_post_id)           -- PRIMARY idempotency key
);
create index on public.social_posts (caller_id, posted_at desc);
create index on public.social_posts (dedupe_fingerprint);
create index on public.social_posts (posted_at desc);

create table public.post_versions (
  id          bigint generated always as identity primary key,
  post_id     uuid not null references public.social_posts(id) on delete cascade,
  version     int not null,
  text        text not null,
  raw         jsonb not null,
  captured_at timestamptz not null default now(),
  unique (post_id, version)
);

-- ------------------------------------------------------------ calls & class
create table public.measurable_calls (
  id                 uuid primary key default gen_random_uuid(),
  post_id            uuid not null references public.social_posts(id),
  caller_id          uuid not null references public.callers(id),
  token_id           uuid not null references public.tokens(id),
  called_at          timestamptz not null,      -- exact post timestamp
  direction          text not null default 'bullish' check (direction in ('bullish','bearish')),
  contract_supplied  boolean not null default false,
  entry_supplied     boolean not null default false,
  snapshot_id        uuid,                      -- FK added after market_snapshots
  headline_multiple  numeric,
  realistic_multiple numeric,
  outcome            text not null default 'open' check (outcome in
                     ('open','profitable','failed','rugged','halted','migrated','abandoned','unresolved')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (post_id, token_id)                    -- one call per post per token
);
create index on public.measurable_calls (caller_id, called_at desc);
create index on public.measurable_calls (token_id, called_at desc);

create table public.call_classifications (
  id             uuid primary key default gen_random_uuid(),
  post_id        uuid not null references public.social_posts(id) on delete cascade,
  model_version  text not null,
  category       text not null,
  is_measurable  boolean not null,
  conviction     numeric check (conviction between 0 and 100),
  originality    numeric check (originality between 0 and 100),
  timing         numeric check (timing between 0 and 100),
  sponsorship_probability numeric check (sponsorship_probability between 0 and 1),
  coordination_probability numeric check (coordination_probability between 0 and 1),
  bot_probability numeric check (bot_probability between 0 and 1),
  narratives     text[] not null default '{}',
  risk_flags     text[] not null default '{}',
  reasoning      text,
  confidence     numeric check (confidence between 0 and 1),
  requires_human_review boolean not null default false,
  created_at     timestamptz not null default now(),
  unique (post_id, model_version)
);

-- ------------------------------------------------ immutable market snapshots
-- Captured at call time / on schedule. Append-only, mutation-blocked.
create table public.market_snapshots (
  id               uuid primary key default gen_random_uuid(),
  token_id         uuid not null references public.tokens(id),
  pair_id          uuid references public.token_pairs(id),
  price_usd        numeric,
  market_cap_usd   numeric,
  fdv_usd          numeric,
  liquidity_usd    numeric,
  volume_24h_usd   numeric,
  buys_1h          int,
  sells_1h         int,
  holder_count     int,
  top10_holder_pct numeric,
  pool_age_seconds bigint,
  provider         text not null,
  provider_ts      timestamptz,                -- provider's own timestamp
  ingested_at      timestamptz not null default now(),
  data_confidence  numeric not null default 1 check (data_confidence between 0 and 1),
  missing_fields   text[] not null default '{}'
);
create index on public.market_snapshots (token_id, ingested_at desc);

alter table public.measurable_calls
  add constraint measurable_calls_snapshot_fk
  foreign key (snapshot_id) references public.market_snapshots(id);

create table public.price_snapshots (
  token_id    uuid not null references public.tokens(id),
  at          timestamptz not null,
  price_usd   numeric not null,
  provider    text not null,
  primary key (token_id, at, provider)
);

create table public.holder_snapshots (
  token_id     uuid not null references public.tokens(id),
  at           timestamptz not null,
  holder_count int not null,
  top10_pct    numeric,
  top50_pct    numeric,
  provider     text not null,
  primary key (token_id, at, provider)
);

create table public.risk_snapshots (
  id           uuid primary key default gen_random_uuid(),
  token_id     uuid not null references public.tokens(id),
  checks       jsonb not null,       -- [{key,status:pass|warning|critical|unknown,evidence,provider,confidence,recheck_at}]
  risk_score   numeric check (risk_score between 0 and 100),
  provider     text not null,
  ingested_at  timestamptz not null default now()
);
create index on public.risk_snapshots (token_id, ingested_at desc);

-- --------------------------------------------------------- scoring, versioned
create table public.score_methodologies (
  version      text primary key,               -- e.g. 'caller-alpha/1.1.0'
  kind         text not null check (kind in ('caller_alpha','runner','risk','convergence','realistic_return')),
  definition   jsonb not null,                 -- weights, penalties, assumptions
  notes        text,
  created_at   timestamptz not null default now()
);

create table public.score_snapshots (
  id                 uuid primary key default gen_random_uuid(),
  subject_kind       text not null check (subject_kind in ('caller','token')),
  subject_id         uuid not null,
  methodology_version text not null references public.score_methodologies(version),
  score              numeric not null,
  tier_or_band       text,
  components         jsonb not null,           -- every component: weight, raw, weighted, explanation
  penalties          jsonb not null default '[]',
  sample_size        int,
  confidence         jsonb not null default '{}',
  computed_at        timestamptz not null default now()
);
create index on public.score_snapshots (subject_kind, subject_id, computed_at desc);

-- ------------------------------------------------------ narratives & converge
create table public.narrative_clusters (
  id                uuid primary key default gen_random_uuid(),
  slug              citext not null unique,
  name              text not null,
  lifecycle         text not null default 'emerging' check (lifecycle in
                    ('dormant','emerging','accelerating','mainstream','saturated','declining','reviving')),
  related_terms     text[] not null default '{}',
  first_detected_at timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.narrative_memberships (
  narrative_id  uuid not null references public.narrative_clusters(id) on delete cascade,
  subject_kind  text not null check (subject_kind in ('token','post','caller')),
  subject_id    uuid not null,
  confidence    numeric not null default 1 check (confidence between 0 and 1),
  created_at    timestamptz not null default now(),
  primary key (narrative_id, subject_kind, subject_id)
);

create table public.convergence_events (
  id                  uuid primary key default gen_random_uuid(),
  token_id            uuid not null references public.tokens(id),
  detected_at         timestamptz not null default now(),
  first_call_at       timestamptz not null,
  caller_ids          uuid[] not null,
  avg_alpha_score     numeric,
  independence_score  numeric check (independence_score between 0 and 1),
  wording_similarity  numeric check (wording_similarity between 0 and 1),
  classification      text not null check (classification in
                      ('organic','possible_coordinated_campaign','confirmed_sponsored_campaign',
                       'copy_trading_cascade','uncertain')),
  evidence            jsonb not null default '{}',
  dedupe_key          text not null unique,    -- token + caller-set + time bucket
  created_at          timestamptz not null default now()
);
create index on public.convergence_events (token_id, detected_at desc);

-- ------------------------------------------------------- watchlists & search
create table public.watchlists (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null,
  description   text,
  created_by    uuid references auth.users(id),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (workspace_id, name)
);

create table public.watchlist_items (
  id                uuid primary key default gen_random_uuid(),
  watchlist_id      uuid not null references public.watchlists(id) on delete cascade,
  token_id          uuid not null references public.tokens(id),
  note              text,
  target_conditions jsonb not null default '{}',
  assigned_to       uuid references auth.users(id),
  entry_snapshot_id uuid references public.market_snapshots(id),
  added_by          uuid references auth.users(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (watchlist_id, token_id)
);

create table public.saved_searches (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null,
  scope         text not null,                 -- 'feed','signals','tokens','callers'
  filters       jsonb not null,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (workspace_id, scope, name)
);

-- ------------------------------------------------------------- CRM utilities
create table public.crm_notes (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  subject_kind  text not null check (subject_kind in
                ('caller','token','investigation','signal','paper_trade','watchlist_item')),
  subject_id    uuid not null,
  body          text not null,
  is_private    boolean not null default false,
  author_id     uuid not null references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index on public.crm_notes (workspace_id, subject_kind, subject_id);

create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  title         text not null,
  description   text,
  subject_kind  text,
  subject_id    uuid,
  status        text not null default 'open' check (status in ('open','in_progress','done','cancelled')),
  assigned_to   uuid references auth.users(id),
  due_at        timestamptz,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index on public.tasks (workspace_id, status, due_at);

create table public.reminders (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  user_id       uuid not null references auth.users(id),
  subject_kind  text not null,
  subject_id    uuid not null,
  message       text not null,
  remind_at     timestamptz not null,
  sent_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index on public.reminders (remind_at) where sent_at is null;

-- -------------------------------------------------------------------- alerts
create table public.alert_rules (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null,
  trigger_type  text not null,
  conditions    jsonb not null,
  destinations  jsonb not null default '[]',   -- [{type:'telegram'|'discord'|'email'|'in_app'|'push'|'webhook', target_ref}]
  severity      text not null default 'info' check (severity in ('info','watch','critical')),
  cooldown_seconds int not null default 300,
  quiet_hours   jsonb,                          -- {start:'22:00',end:'07:00',tz:'...'}
  enabled       boolean not null default true,
  muted_until   timestamptz,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index on public.alert_rules (workspace_id, enabled);

create table public.alert_events (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  alert_rule_id  uuid not null references public.alert_rules(id) on delete cascade,
  event_fingerprint text not null,             -- idempotency: rule + trigger identity + bucket
  what           text not null,
  why            text not null,
  supporting     jsonb not null default '{}',
  risks          text not null default '',
  confidence     numeric check (confidence between 0 and 1),
  subject_refs   jsonb not null default '{}',  -- token/caller/post ids
  status         text not null default 'created' check (status in
                 ('created','queued','delivered','failed','retried','acknowledged')),
  acknowledged_by uuid references auth.users(id),
  acknowledged_at timestamptz,
  created_at     timestamptz not null default now(),
  unique (workspace_id, alert_rule_id, event_fingerprint)  -- duplicate-alert prevention
);
create index on public.alert_events (workspace_id, created_at desc);

create table public.alert_deliveries (
  id             uuid primary key default gen_random_uuid(),
  alert_event_id uuid not null references public.alert_events(id) on delete cascade,
  destination    text not null,                -- 'in_app','telegram','discord','email','push','webhook'
  target_ref     text,
  attempt        int not null default 1,
  status         text not null check (status in ('queued','sent','failed')),
  failure_reason text,
  latency_ms     int,
  at             timestamptz not null default now()
);
create index on public.alert_deliveries (alert_event_id, at);

-- ------------------------------------------------------------ investigations
create table public.investigations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  title         text not null,
  description   text,
  status        text not null default 'draft' check (status in
                ('draft','open','reviewing','monitoring','resolved','archived')),
  severity      text not null default 'medium' check (severity in ('low','medium','high','critical')),
  assigned_to   uuid references auth.users(id),
  findings      text,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

create table public.investigation_entities (
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  entity_kind      text not null check (entity_kind in ('token','caller','post','wallet','channel','signal')),
  entity_id        text not null,
  label            text,
  added_by         uuid references auth.users(id),
  created_at       timestamptz not null default now(),
  primary key (investigation_id, entity_kind, entity_id)
);

create table public.investigation_evidence (
  id               uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  kind             text not null,              -- 'post_snapshot','market_snapshot','manual','link'
  content          jsonb not null,
  added_by         uuid references auth.users(id),
  created_at       timestamptz not null default now()
);

-- ------------------------------------------------------- corrections & audit
create table public.correction_events (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid references public.workspaces(id) on delete set null, -- null = global admin correction
  subject_kind  text not null,
  subject_id    text not null,
  field         text not null,
  before        jsonb,
  after         jsonb,
  reason        text,
  corrected_by  uuid references auth.users(id),
  created_at    timestamptz not null default now()
);
create index on public.correction_events (subject_kind, subject_id);

create table public.audit_logs (
  id            bigint generated always as identity primary key,
  workspace_id  uuid references public.workspaces(id) on delete set null,
  user_id       uuid references auth.users(id),
  action        text not null,
  subject_kind  text not null,
  subject_id    text not null,
  detail        jsonb not null default '{}',
  at            timestamptz not null default now()
);
create index on public.audit_logs (workspace_id, at desc);

-- ---------------------------------------------------------------- job system
create table public.ingestion_jobs (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null,                 -- 'poll_caller','backfill_caller','refresh_token',...
  idempotency_key text not null unique,
  payload       jsonb not null default '{}',
  status        text not null default 'queued' check (status in
                ('queued','running','done','failed','dead_letter')),
  attempts      int not null default 0,
  max_attempts  int not null default 5,
  last_error    text,
  scheduled_at  timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on public.ingestion_jobs (status, scheduled_at);

create table public.failed_jobs (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid references public.ingestion_jobs(id) on delete set null,
  kind          text not null,
  payload       jsonb not null,
  error         text not null,
  attempts      int not null,
  dead_lettered boolean not null default false,
  replayed_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index on public.failed_jobs (dead_lettered, created_at desc);

-- -------------------------------------------------------------- paper trading
create table public.paper_trades (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  user_id        uuid not null references auth.users(id),
  token_id       uuid not null references public.tokens(id),
  source_kind    text,                          -- 'signal','call','convergence','manual'
  source_id      uuid,
  status         text not null default 'planned' check (status in
                 ('planned','open','partially_closed','closed','rugged','untradeable','cancelled')),
  position_size_usd numeric not null,
  entry_price    numeric,
  entry_snapshot_id uuid references public.market_snapshots(id),
  est_slippage_pct numeric,
  stop_loss      numeric,
  profit_targets jsonb not null default '[]',
  exit_rules     text,
  realistic_result_pct numeric,
  headline_result_pct  numeric,
  simulated_result_pct numeric,
  notes          text,
  opened_at      timestamptz,
  closed_at      timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create index on public.paper_trades (workspace_id, status);

create table public.paper_trade_events (
  id             uuid primary key default gen_random_uuid(),
  paper_trade_id uuid not null references public.paper_trades(id) on delete cascade,
  kind           text not null,                -- 'open','partial_exit','close','stop','note'
  quantity_pct   numeric,
  price          numeric,
  snapshot_id    uuid references public.market_snapshots(id),
  detail         jsonb not null default '{}',
  at             timestamptz not null default now()
);

create table public.decision_journal_entries (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  user_id        uuid not null references auth.users(id),
  subject_kind   text not null check (subject_kind in ('signal','paper_trade','call','token')),
  subject_id     uuid not null,
  why_considered text,
  evidence       text,
  risks          text,
  entry_thesis   text,
  exit_thesis    text,
  confidence     int check (confidence between 1 and 10),
  emotional_state text,
  result         text,
  lessons        text,
  followed_plan  boolean,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create index on public.decision_journal_entries (workspace_id, subject_kind, subject_id);

-- ------------------------------------------------------- triggers: updated_at
do $$
declare t text;
begin
  foreach t in array array[
    'workspaces','profiles','workspace_members','provider_connections','callers',
    'caller_profiles','caller_lists','tokens','measurable_calls','narrative_clusters',
    'watchlists','watchlist_items','saved_searches','crm_notes','tasks','alert_rules',
    'investigations','ingestion_jobs','paper_trades','decision_journal_entries'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
       for each row execute function public.tg_set_updated_at()', t);
  end loop;
end $$;

-- --------------------------------------------- triggers: immutable snapshots
do $$
declare t text;
begin
  foreach t in array array[
    'market_snapshots','price_snapshots','holder_snapshots','risk_snapshots','score_snapshots','post_versions'
  ] loop
    execute format(
      'create trigger forbid_mutation before update or delete on public.%I
       for each row execute function public.tg_forbid_mutation()', t);
  end loop;
end $$;

-- --------------------------------------------------------------- RLS policies
-- Workspace-scoped tables: members read; write per role. Global market tables:
-- authenticated read-only; writes only via service role (worker).

do $$
declare t text;
begin
  -- workspace-scoped, member read + analyst-or-above write
  foreach t in array array[
    'provider_connections','caller_profiles','caller_tags','caller_lists',
    'caller_status_history','watchlists','saved_searches','crm_notes','tasks',
    'reminders','alert_rules','alert_events','investigations','paper_trades',
    'decision_journal_entries','correction_events','audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I_select on public.%I for select
       using (public.is_workspace_member(workspace_id))', t, t);
    execute format(
      'create policy %I_write on public.%I for all
       using (public.has_workspace_role(workspace_id, array[''owner'',''admin'',''analyst'']))
       with check (public.has_workspace_role(workspace_id, array[''owner'',''admin'',''analyst'']))', t, t);
  end loop;
end $$;

-- child tables scoped through their parent
alter table public.caller_list_members enable row level security;
create policy caller_list_members_all on public.caller_list_members for all
  using (exists (select 1 from public.caller_lists l
                 where l.id = list_id and public.is_workspace_member(l.workspace_id)));

alter table public.watchlist_items enable row level security;
create policy watchlist_items_all on public.watchlist_items for all
  using (exists (select 1 from public.watchlists w
                 where w.id = watchlist_id and public.is_workspace_member(w.workspace_id)));

alter table public.alert_deliveries enable row level security;
create policy alert_deliveries_select on public.alert_deliveries for select
  using (exists (select 1 from public.alert_events e
                 where e.id = alert_event_id and public.is_workspace_member(e.workspace_id)));

alter table public.investigation_entities enable row level security;
create policy investigation_entities_all on public.investigation_entities for all
  using (exists (select 1 from public.investigations i
                 where i.id = investigation_id and public.is_workspace_member(i.workspace_id)));

alter table public.investigation_evidence enable row level security;
create policy investigation_evidence_all on public.investigation_evidence for all
  using (exists (select 1 from public.investigations i
                 where i.id = investigation_id and public.is_workspace_member(i.workspace_id)));

alter table public.paper_trade_events enable row level security;
create policy paper_trade_events_all on public.paper_trade_events for all
  using (exists (select 1 from public.paper_trades p
                 where p.id = paper_trade_id and public.is_workspace_member(p.workspace_id)));

-- workspaces & membership
alter table public.workspaces enable row level security;
create policy workspaces_select on public.workspaces for select
  using (public.is_workspace_member(id));
create policy workspaces_insert on public.workspaces for insert
  with check (auth.uid() is not null);
create policy workspaces_update on public.workspaces for update
  using (public.has_workspace_role(id, array['owner','admin']));
create policy workspaces_delete on public.workspaces for delete
  using (public.has_workspace_role(id, array['owner']));

alter table public.workspace_members enable row level security;
create policy members_select on public.workspace_members for select
  using (public.is_workspace_member(workspace_id));
create policy members_manage on public.workspace_members for all
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

alter table public.workspace_invitations enable row level security;
create policy invitations_manage on public.workspace_invitations for all
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

alter table public.profiles enable row level security;
create policy profiles_own on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());

-- global market-fact tables: authenticated read, service-role-only write
do $$
declare t text;
begin
  foreach t in array array[
    'callers','caller_aliases','tokens','token_pairs','social_posts','post_versions',
    'measurable_calls','call_classifications','market_snapshots','price_snapshots',
    'holder_snapshots','risk_snapshots','score_snapshots','score_methodologies',
    'narrative_clusters','narrative_memberships','convergence_events',
    'provider_health_events','ingestion_jobs','failed_jobs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I_read on public.%I for select using (auth.uid() is not null)', t, t);
    -- no insert/update/delete policy: only the service role (bypasses RLS) writes
  end loop;
end $$;
