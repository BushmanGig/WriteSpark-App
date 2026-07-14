-- Rollback for 20260712000001_initial_schema.sql
-- WARNING: destructive. Take a backup (`supabase db dump`) before running.
-- Order matters: children first, then parents, then functions.

drop table if exists
  public.decision_journal_entries,
  public.paper_trade_events,
  public.paper_trades,
  public.failed_jobs,
  public.ingestion_jobs,
  public.audit_logs,
  public.correction_events,
  public.investigation_evidence,
  public.investigation_entities,
  public.investigations,
  public.alert_deliveries,
  public.alert_events,
  public.alert_rules,
  public.reminders,
  public.tasks,
  public.crm_notes,
  public.saved_searches,
  public.watchlist_items,
  public.watchlists,
  public.convergence_events,
  public.narrative_memberships,
  public.narrative_clusters,
  public.score_snapshots,
  public.score_methodologies,
  public.risk_snapshots,
  public.holder_snapshots,
  public.price_snapshots,
  public.call_classifications,
  public.measurable_calls,
  public.market_snapshots,
  public.post_versions,
  public.social_posts,
  public.token_pairs,
  public.tokens,
  public.caller_status_history,
  public.caller_list_members,
  public.caller_lists,
  public.caller_tags,
  public.caller_profiles,
  public.caller_aliases,
  public.callers,
  public.provider_health_events,
  public.provider_connections,
  public.workspace_invitations,
  public.workspace_members,
  public.profiles,
  public.workspaces
cascade;

drop function if exists public.has_workspace_role(uuid, text[]);
drop function if exists public.is_workspace_member(uuid);
drop function if exists public.tg_forbid_mutation();
drop function if exists public.tg_set_updated_at();
