import { invoke } from "@tauri-apps/api/core";
import type {
  BenchmarkReport,
  HitlItem,
  LedgerReceipt,
  LedgerVerifyResult,
  ProviderStatus,
  RunResult,
  Scenario,
  TraceDetail,
  TraceSummary
} from "./types";

export const api = {
  listScenarios: () => invoke<Scenario[]>("list_scenarios"),
  getStateSnapshot: () =>
    invoke<{
      accounts: Record<string, unknown>[];
      subscriptions: Record<string, unknown>[];
      orders: Record<string, unknown>[];
      tickets: Record<string, unknown>[];
    }>("get_state_snapshot"),
  resetSeedState: () => invoke("reset_seed_state"),
  clearTraces: () => invoke("clear_traces"),
  executeRun: (input: {
    scenario_id?: string | null;
    user_request: string;
    mode: "baseline" | "invariagate";
    provider: string;
    model?: string | null;
    chaos_mode: string;
    scenario_override?: Record<string, unknown> | null;
  }) => invoke<RunResult>("execute_run", { input }),
  runBenchmark: (provider: string) => invoke<BenchmarkReport>("run_benchmark", { provider }),
  listHitlQueue: (status?: string) => invoke<HitlItem[]>("list_hitl_queue", { status }),
  resolveHitlItem: (id: string, decision: "approve" | "reject" | "retry", reviewerNote?: string) =>
    invoke<HitlItem>("resolve_hitl_item", { id, decision, reviewerNote }),
  listTraces: (limit = 50) => invoke<TraceSummary[]>("list_traces", { limit }),
  getTraceDetail: (traceId: string) => invoke<TraceDetail>("get_trace_detail", { traceId }),
  listLedgerEntries: (limit = 100) => invoke<LedgerReceipt[]>("list_ledger_entries", { limit }),
  verifyLedger: () => invoke<LedgerVerifyResult>("verify_ledger"),
  detectProviders: () => invoke<ProviderStatus[]>("detect_providers"),
  detectLocalClis: (extraCmd?: string) =>
    invoke<
      Array<{
        id: string;
        name: string;
        command: string;
        installed: boolean;
        path: string | null;
        version: string | null;
        models: string[];
        auth_hint: string;
      }>
    >("detect_local_clis", { extraCmd: extraCmd || null }),
  launchCliLogin: (command: string) => invoke<string>("launch_cli_login", { command }),
  executeRestTargetRun: (input: {
    action_url: string;
    readback_url: string;
    method?: string;
    payload_json: Record<string, unknown>;
    expected_fields_json: Record<string, unknown>;
    auth_bearer?: string;
    headers?: Record<string, string>;
  }) =>
    invoke<{
      verdict: string;
      action_url: string;
      readback_url: string;
      action_status: number;
      action_body_preview: string;
      readback_status: number;
      expected_state: Record<string, unknown>;
      actual_state: Record<string, unknown>;
      mismatches: Array<{ field: string; expected: unknown; actual: unknown }>;
      action_latency_ms: number;
      readback_latency_ms: number;
      total_latency_ms: number;
      receipt_hash: string;
      timestamp: string;
    }>("execute_rest_target_run", { input }),
  fetchModelsDev: () => invoke<Record<string, unknown>>("fetch_models_dev"),
  testProviderPing: (baseUrl: string, apiKey?: string) =>
    invoke<{
      ok: boolean;
      status_code: number;
      latency_ms: number;
      url: string;
      models: string[];
    }>("test_provider_ping", { baseUrl, apiKey }),
  getPolicy: () => invoke<{ config: Record<string, unknown>; hash: string }>("get_policy"),
  updatePolicy: (policyJson: string) =>
    invoke<{ config: Record<string, unknown>; hash: string }>("update_policy", { policyJson }),
  saveSettings: (params: {
    nvidiaApiKey?: string;
    nvidiaModel?: string;
    fiApiKey?: string;
    fiSecretKey?: string;
    fiRegion?: string;
  }) => invoke<ProviderStatus[]>("save_settings", params),
  ptyListShells: () =>
    invoke<
      Array<{
        id: string;
        label: string;
        path: string;
        os: string;
        is_default: boolean;
      }>
    >("pty_list_shells"),
  ptySpawn: (cols: number, rows: number, shell?: string) =>
    invoke<string>("pty_spawn", { cols, rows, shell: shell || null }),
  ptyWrite: (sessionId: string, data: string) => invoke("pty_write", { sessionId, data }),
  ptyResize: (sessionId: string, cols: number, rows: number) =>
    invoke("pty_resize", { sessionId, cols, rows }),
  ptyKill: (sessionId: string) => invoke("pty_kill", { sessionId }),
  listDbConnections: () => invoke<DbConnectionProfile[]>("list_db_connections"),
  saveDbConnection: (input: DbConnectionInput) =>
    invoke<DbConnectionProfile>("save_db_connection", { input }),
  deleteDbConnection: (id: string) => invoke<void>("delete_db_connection", { id }),
  setActiveDbConnection: (id: string) => invoke<void>("set_active_db_connection", { id }),
  testDbConnection: (id: string) => invoke<DbTestResult>("test_db_connection", { id }),
  getWebhookConfig: () => invoke<WebhookConfig>("get_webhook_config"),
  saveWebhookConfig: (input: WebhookConfigInput) =>
    invoke<WebhookConfig>("save_webhook_config", { input }),
  sendTestWebhook: () => invoke<WebhookDeliveryResult>("send_test_webhook"),
  classifyTerminalCommand: (command: string) =>
    invoke<CommandClassification>("classify_terminal_command", { command }),
  executeGuardedTerminalCommand: (sessionId: string, command: string, approved: boolean) =>
    invoke<CommandClassification>("execute_guarded_terminal_command", {
      sessionId,
      command,
      approved
    }),
  listTenants: () => invoke<TenantRecord[]>("list_tenants"),
  getTenantSnapshot: (tenantId: string) =>
    invoke<TenantSnapshot>("get_tenant_snapshot", { tenantId }),
  evaluateTenantCreditPolicy: (tenantId: string, invoiceId: string, amountCents: number) =>
    invoke<TenantPolicyVerdict>("evaluate_tenant_credit_policy", {
      tenantId,
      invoiceId,
      amountCents
    }),
  listIntegrations: () => invoke<IntegrationProfile[]>("list_integrations"),
  saveIntegration: (input: IntegrationInput) =>
    invoke<IntegrationProfile>("save_integration", { input }),
  deleteIntegration: (id: string) => invoke<void>("delete_integration", { id }),
  testIntegration: (id: string) => invoke<IntegrationTestResult>("test_integration", { id }),
  saveClosingReport: (params: {
    traceId: string;
    customerReply: string;
    reviewerName: string;
    disposition: string;
  }) => invoke<ClosingReport>("save_closing_report", params),
  getClosingReport: (traceId: string) =>
    invoke<ClosingReport | null>("get_closing_report", { traceId })
};

export interface ClosingReport {
  trace_id: string;
  customer_reply: string;
  reviewer_name: string;
  disposition: string;
  report_sha256: string;
  saved_at: string;
}

export interface TenantRecord {
  id: string;
  name: string;
  industry: string;
  plan: string;
  auto_credit_cap_cents: number;
  require_mfa_for_unlock: boolean;
  max_unlocks_24h: number;
  webhook_url?: string | null;
}

export interface TenantCustomer {
  id: string;
  tenant_id: string;
  email: string;
  full_name: string;
  tier: string;
  mfa_enabled: boolean;
  identity_checksum: string;
  risk_flag: string;
}

export interface TenantInvoice {
  id: string;
  tenant_id: string;
  customer_id: string;
  amount_cents: number;
  currency: string;
  status: string;
  payment_intent_id: string;
  duplicate_of_invoice_id?: string | null;
  refunded_cents: number;
}

export interface TenantSnapshot {
  tenant: TenantRecord;
  customers: TenantCustomer[];
  invoices: TenantInvoice[];
}

export interface TenantPolicyVerdict {
  allowed: boolean;
  tenant_id: string;
  invoice_id: string;
  rule_id: string;
  reason: string;
  is_duplicate_charge: boolean;
  receipt_sha256: string;
}

export interface IntegrationProfile {
  id: string;
  kind: "stripe" | "zendesk" | "shopify" | string;
  label: string;
  endpoint: string;
  email?: string | null;
  has_secret: boolean;
  last_status?: string | null;
  last_latency_ms?: number | null;
  updated_at: string;
}

export interface IntegrationInput {
  id?: string | null;
  kind: string;
  label: string;
  endpoint: string;
  email?: string | null;
  secret?: string | null;
}

export interface IntegrationTestResult {
  ok: boolean;
  kind: string;
  status_code?: number | null;
  latency_ms: number;
  message: string;
  detail?: Record<string, unknown> | null;
}

export interface WebhookConfig {
  enabled: boolean;
  url: string;
  has_secret: boolean;
  events: string[];
  updated_at: string;
}

export interface WebhookConfigInput {
  enabled: boolean;
  url: string;
  secret?: string | null;
  events: string[];
}

export interface WebhookDeliveryResult {
  ok: boolean;
  status_code?: number | null;
  latency_ms: number;
  signature: string;
  message: string;
}

export interface CommandClassification {
  command: string;
  risk: "SAFE_READ" | "WRITE_NEEDS_APPROVAL" | "BLOCKED_DANGEROUS";
  reason: string;
  command_sha256: string;
  requires_approval: boolean;
  allowed_to_execute: boolean;
}

export interface DbConnectionProfile {
  id: string;
  name: string;
  kind: "sqlite-bundled" | "sqlite-file" | "postgres" | "mysql" | "mongodb" | "redis" | "rest" | string;
  target: string;
  has_secret: boolean;
  read_only: boolean;
  active: boolean;
  notes?: string | null;
  last_status?: string | null;
  last_latency_ms?: number | null;
  updated_at: string;
}

export interface DbConnectionInput {
  id?: string | null;
  name: string;
  kind: string;
  target: string;
  secret?: string | null;
  read_only: boolean;
  notes?: string | null;
}

export interface DbTableInfo {
  name: string;
  row_count: number;
}

export interface DbTestResult {
  ok: boolean;
  kind: string;
  verification_level: string;
  latency_ms: number;
  message: string;
  tables: DbTableInfo[];
  detail?: Record<string, unknown> | null;
}
