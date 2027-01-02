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
    jobId?: string;
    slot?: number;
  }) => {
    const { jobId, slot, ...payload } = input;
    return invoke<RunResult>("execute_run", { input: payload, jobId, slot });
  },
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
    invoke<ClosingReport | null>("get_closing_report", { traceId }),
  getGuardStatus: () => invoke<GuardStatusSnapshot>("get_guard_status"),
  updateKillSwitch: (update: KillSwitchUpdateInput) =>
    invoke<KillSwitchState>("update_kill_switch", { update }),
  evaluateGuardAction: (input: GuardEvaluateInput) =>
    invoke<GuardEvaluateResult>("evaluate_guard_action", { input }),
  runSecurityRegression: () =>
    invoke<SecurityRegressionReport>("run_security_regression"),
  generateComplianceReport: () =>
    invoke<ComplianceReport>("generate_compliance_report"),
  listReplyChannels: () =>
    invoke<ReplyChannelStatus[]>("list_reply_channels"),
  getReplyChannelsConfig: () =>
    invoke<ReplyChannelsConfigMasked>("get_reply_channels_config"),
  saveReplyChannelsConfig: (input: ReplyChannelsConfigInput) =>
    invoke<ReplyChannelsConfigMasked>("save_reply_channels_config", { input }),
  composeAndSendReply: (req: ReplyDispatchRequest) =>
    invoke<ReplyDispatchResult>("compose_and_send_reply", { req }),
  getCloudStorageConfig: () =>
    invoke<CloudStorageConfigMasked>("get_cloud_storage_config"),
  saveCloudStorageConfig: (input: CloudStorageConfigInput) =>
    invoke<CloudStorageConfigMasked>("save_cloud_storage_config", { input }),
  uploadCloudArtifact: (req: CloudUploadRequest) =>
    invoke<CloudUploadResult>("upload_cloud_artifact", { req }),
  listAgentTools: () => invoke<AgentToolSpec[]>("list_agent_tools"),
  runCustomWorkflow: (input: CustomWorkflowInput) =>
    invoke<CustomWorkflowRecord>("run_custom_workflow", { input }),
  listCustomWorkflows: (limit = 50) =>
    invoke<CustomWorkflowRecord[]>("list_custom_workflows", { limit }),
  runAutonomousWorker: (params: {
    job_id: string;
    slot: number;
    user_request: string;
    chaos_mode?: string;
    model?: string | null;
  }) =>
    invoke<AgentRunResult>("run_autonomous_worker", {
      jobId: params.job_id,
      slot: params.slot,
      userRequest: params.user_request,
      chaosMode: params.chaos_mode ?? null,
      model: params.model ?? null
    }),
  listInboundEvents: (limit = 50) => invoke<InboundEvent[]>("list_inbound_events", { limit }),
  clearInboundEvents: () => invoke<void>("clear_inbound_events"),
  submitInboundEvent: (channel: string | null, payload: Record<string, unknown>) =>
    invoke<InboundAcceptResponse>("submit_inbound_event", { channel, payload }),
  listInboundSources: () => invoke<InboundSource[]>("list_inbound_sources"),
  saveInboundSource: (input: { tenant_id: string; channel: string; label: string }) =>
    invoke<InboundSource>("save_inbound_source", { input }),
  toggleInboundSource: (id: string, enabled: boolean) =>
    invoke<void>("toggle_inbound_source", { id, enabled }),
  rotateInboundSourceSecret: (id: string) =>
    invoke<string>("rotate_inbound_source_secret", { id }),
  deleteInboundSource: (id: string) => invoke<void>("delete_inbound_source", { id }),
  mcpGetConfig: () => invoke<McpConfigMasked>("mcp_get_config"),
  runtimeGetConfig: () => invoke<RuntimeConfigMasked>("runtime_get_config"),
  runtimeSaveConfig: (input: RuntimeConfigInput) =>
    invoke<RuntimeConfigMasked>("runtime_save_config", { input }),
  runtimeGetStatus: () => invoke<RuntimeProbeResult>("runtime_get_status"),
  runtimeTestOmega: () => invoke<RuntimeProbeResult>("runtime_test_omega"),
  runtimeBuiltinOmegaStatus: () =>
    invoke<BuiltinOmegaStatus>("runtime_builtin_omega_status"),
  runtimeStartBuiltinOmega: () =>
    invoke<RuntimeProbeResult>("runtime_start_builtin_omega"),
  runtimeResumeOmegaRun: (runId: string, approved: boolean, reason?: string) =>
    invoke<OmegaResumeResult>("runtime_resume_omega_run", { runId, approved, reason }),
  runtimeOmegaRunAction: (
    runId: string,
    action: "cancel" | "pause" | "continue" | "fork" | "steer",
    steerMessage?: string
  ) =>
    invoke<Record<string, unknown>>("runtime_omega_run_action", {
      runId,
      action,
      steerMessage
    }),
  runtimeOmegaListCheckpoints: (runId: string) =>
    invoke<Record<string, unknown>>("runtime_omega_list_checkpoints", { runId }),
  runtimeOmegaGetTrace: (runId: string) =>
    invoke<Record<string, unknown>>("runtime_omega_get_trace", { runId }),
  runtimeOmegaListEvaluations: (runId: string) =>
    invoke<Record<string, unknown>>("runtime_omega_list_evaluations", { runId }),
  runtimeOmegaSubmitFeedback: (
    runId: string,
    key: string,
    score?: number,
    comment?: string
  ) =>
    invoke<Record<string, unknown>>("runtime_omega_submit_feedback", {
      runId,
      key,
      score,
      comment
    }),
  runtimeOmegaListThreads: () =>
    invoke<Record<string, unknown>>("runtime_omega_list_threads"),
  runtimeOmegaDeleteThread: (threadId: string) =>
    invoke<Record<string, unknown>>("runtime_omega_delete_thread", { threadId }),
  trajectList: (limit?: number) =>
    invoke<TrajectSummary[]>("traject_list", { limit }),
  trajectGet: (trajectoryId: string) =>
    invoke<Record<string, unknown> | null>("traject_get", { trajectoryId }),
  trajectVerify: (trajectoryId: string) =>
    invoke<TrajectIntegrityResult>("traject_verify", { trajectoryId }),
  trajectForkAtStep: (trajectoryId: string, stepIndex: number, intervention: string) =>
    invoke<Record<string, unknown>>("traject_fork_at_step", {
      trajectoryId,
      stepIndex,
      intervention
    }),
  trajectFindDivergence: (goodTrajectoryId: string, badTrajectoryId: string) =>
    invoke<Record<string, unknown>>("traject_find_divergence", {
      goodTrajectoryId,
      badTrajectoryId
    }),
  trajectScoreWithLearningKit: (
    trajectoryId: string,
    expectedTools: string[],
    mode: "strict" | "unordered" | "subset" | "superset" = "strict"
  ) =>
    invoke<Record<string, unknown>>("traject_score_with_learning_kit", {
      trajectoryId,
      expectedTools,
      mode
    }),
  trajectRunAlkMetric: (metric: string, output: string, expectedOutput?: string) =>
    invoke<Record<string, unknown>>("traject_run_alk_metric", {
      metric,
      output,
      expectedOutput: expectedOutput ?? ""
    }),
  loadLocalEvalReports: () =>
    invoke<{
      benchmark: Record<string, unknown> | null;
      eval: Record<string, unknown> | null;
      project_name: string;
    }>("load_local_eval_reports"),
  diagnosticsGetConfig: () =>
    invoke<{ opt_in: boolean; endpoint_url: string; install_id: string }>(
      "diagnostics_get_config"
    ),
  diagnosticsSaveConfig: (optIn: boolean, endpointUrl: string) =>
    invoke<{ opt_in: boolean; endpoint_url: string; install_id: string }>(
      "diagnostics_save_config",
      { optIn, endpointUrl }
    ),
  diagnosticsPreviewReport: () =>
    invoke<Record<string, unknown>>("diagnostics_preview_report"),
  diagnosticsSendReport: () =>
    invoke<{ sent: boolean; http_status: number | null; message: string }>(
      "diagnostics_send_report"
    ),
  runtimeOmegaMemoryRecords: () =>
    invoke<Record<string, unknown>>("runtime_omega_memory_records"),
  runtimeOmegaRunMemory: (runId: string) =>
    invoke<Record<string, unknown>>("runtime_omega_run_memory", { runId }),
  runtimeOmegaMemoryBlocks: () =>
    invoke<Record<string, unknown>>("runtime_omega_memory_blocks"),
  runtimeOmegaMemoryErase: (params: {
    ownerId?: string;
    workspaceId?: string;
    sessionIds?: string[];
  }) => invoke<Record<string, unknown>>("runtime_omega_memory_erase", params),
  runtimeStopBuiltinOmega: () =>
    invoke<BuiltinOmegaStatus>("runtime_stop_builtin_omega"),
  mcpSaveConfig: (params: {
    composio_api_key?: string;
    composio_user_id?: string;
    composio_base_url?: string;
  }) =>
    invoke<McpConfigMasked>("mcp_save_config", {
      composioApiKey: params.composio_api_key ?? null,
      composioUserId: params.composio_user_id ?? null,
      composioBaseUrl: params.composio_base_url ?? null,
    }),
  mcpListServers: () => invoke<McpServerEntry[]>("mcp_list_servers"),
  mcpAddServer: (input: McpServerInput) => invoke<McpServerEntry>("mcp_add_server", { input }),
  mcpToggleServer: (id: string, enabled: boolean) =>
    invoke<McpServerEntry>("mcp_toggle_server", { id, enabled }),
  mcpDeleteServer: (id: string) => invoke<number>("mcp_delete_server", { id }),
  mcpTestServer: (id: string) => invoke<McpTestResult>("mcp_test_server", { id }),
  mcpFetchComposioCatalog: () => invoke<ComposioCatalogResponse>("mcp_fetch_composio_catalog"),
  schedulerGetSnapshot: () => invoke<SchedulerSnapshot>("scheduler_get_snapshot"),
  schedulerSaveJob: (input: ScheduledJobInput) =>
    invoke<ScheduledJob>("scheduler_save_job", { input }),
  schedulerToggleJob: (id: string, enabled: boolean) =>
    invoke<ScheduledJob>("scheduler_toggle_job", { id, enabled }),
  schedulerDeleteJob: (id: string) => invoke<number>("scheduler_delete_job", { id }),
  schedulerRunJobNow: (id: string) => invoke<SchedulerRunRecord>("scheduler_run_job_now", { id }),
  schedulerHeartbeatNow: () => invoke<HeartbeatSnapshot>("scheduler_heartbeat_now"),
  openuiCaseChat: (params: {
    conversationId: string;
    traceId?: string | null;
    provider: string;
    model?: string | null;
    message: string;
  }) => invoke<OpenUiChatResponse>("openui_case_chat", params),
  interruptWorkerJob: (jobId: string, reason?: string) =>
    invoke<WorkerCheckpoint>("interrupt_worker_job", { jobId, reason }),
  saveWorkerCheckpoint: (input: WorkerCheckpointInput) =>
    invoke<WorkerCheckpoint>("save_worker_checkpoint", { input }),
  listWorkerCheckpoints: (limit = 20) =>
    invoke<WorkerCheckpoint[]>("list_worker_checkpoints", { limit })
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

export interface KillSwitchState {
  global_enabled: boolean;
  reason: string;
  updated_by: string;
  updated_at_utc: string;
  frozen_tenants: string[];
  frozen_tools: string[];
}

export interface KillSwitchUpdateInput {
  global_enabled: boolean;
  reason?: string | null;
  updated_by?: string | null;
  frozen_tenants?: string[] | null;
  frozen_tools?: string[] | null;
}

export interface GuardEvidence {
  identity_checksum?: string | null;
  pre_state_hash?: string | null;
  policy_version?: string | null;
}

export interface GuardEvaluateInput {
  tool_name: string;
  tenant_id?: string;
  payload_text: string;
  target_url?: string | null;
  mutates_state?: boolean;
  require_evidence?: boolean;
  evidence?: GuardEvidence | null;
  max_calls_per_minute?: number | null;
  bypass_rate_limit?: boolean;
}

export interface GuardFinding {
  code: string;
  category: string;
  severity: string;
  detail: string;
}

export interface ActionPermit {
  permit_id: string;
  tool_name: string;
  tenant_id: string;
  payload_sha256: string;
  expires_at_utc: string;
  signature_hmac_sha256: string;
  ed25519_public_key_hex: string;
  ed25519_signature_hex: string;
}

export interface GuardEvaluateResult {
  decision: "ALLOW" | "ESCALATE" | "DENY";
  findings: GuardFinding[];
  redacted_payload: string;
  rate_limit_remaining: number;
  evaluated_at_utc: string;
  latency_us: number;
  permit?: ActionPermit | null;
}

export interface GuardTelemetryCounters {
  total_evaluations: number;
  allowed_count: number;
  escalated_count: number;
  denied_count: number;
  injection_blocks: number;
  ssrf_blocks: number;
  secret_blocks: number;
  kill_switch_blocks: number;
  rate_limit_blocks: number;
  evidence_blocks: number;
}

export interface GuardStatusSnapshot {
  kill_switch: KillSwitchState;
  counters: GuardTelemetryCounters;
  default_rate_limit_per_min: number;
  permit_ttl_secs: number;
}

export interface RegressionProbeResult {
  id: string;
  category: string;
  name: string;
  expected: string;
  actual: string;
  passed: boolean;
  latency_us: number;
}

export interface SecurityRegressionReport {
  executed_at_utc: string;
  total_probes: number;
  passed: number;
  failed: number;
  pass_rate_pct: number;
  avg_latency_us: number;
  p95_latency_us: number;
  all_passed: boolean;
  by_category: Record<string, { passed: number; total: number }>;
  results: RegressionProbeResult[];
}

export interface ComplianceReport {
  generated_at_utc: string;
  report_id: string;
  policy_version: string;
  chain_valid: boolean;
  total_ledger_receipts: number;
  first_invalid_seq?: number | null;
  kill_switch: KillSwitchState;
  guard_counters: GuardTelemetryCounters;
  controls_summary: Record<string, unknown>;
  markdown: string;
}

export interface ReplyChannelStatus {
  channel: string;
  configured: boolean;
  mode: string;
  note: string;
}

export interface ReplyChannelsConfigMasked {
  zendesk_subdomain: string;
  zendesk_email: string;
  zendesk_has_token: boolean;
  zendesk_token_hint: string;
  intercom_has_token: boolean;
  intercom_token_hint: string;
  slack_has_webhook: boolean;
  slack_webhook_hint: string;
  email_api_url: string;
  email_from: string;
  email_has_key: boolean;
  email_key_hint: string;
  updated_at: string;
}

export interface ReplyChannelsConfigInput {
  zendesk_subdomain?: string | null;
  zendesk_email?: string | null;
  zendesk_api_token?: string | null;
  intercom_access_token?: string | null;
  slack_webhook_url?: string | null;
  email_api_url?: string | null;
  email_api_key?: string | null;
  email_from?: string | null;
}

export interface GroundedReplyFacts {
  trace_id: string;
  domain?: string | null;
  action_type?: string | null;
  target_id?: string | null;
  verdict: string;
  summary: string;
  receipt_hash: string;
  reviewer_note?: string | null;
  source_channel?: string | null;
  recipient?: string | null;
  thread_id?: string | null;
}

export interface ReplyDispatchRequest {
  facts: GroundedReplyFacts;
  preferred_channel?: string | null;
  custom_message?: string | null;
  use_llm_draft: boolean;
  event_type?: string | null;
}

export interface ReplyDispatchResult {
  channel_used: string;
  draft_source: string;
  message: string;
  message_sha256: string;
  delivery_ok: boolean;
  status_code?: number | null;
  detail: string;
  dispatched_at_utc: string;
}

export interface CloudStorageConfigMasked {
  s3_endpoint: string;
  s3_region: string;
  s3_bucket: string;
  s3_has_access_key: boolean;
  s3_access_key_hint: string;
  s3_has_secret_key: boolean;
  gdrive_client_id: string;
  gdrive_folder_id: string;
  gdrive_has_token: boolean;
  gdrive_token_hint: string;
  updated_at: string;
}

export interface CloudStorageConfigInput {
  s3_endpoint?: string | null;
  s3_region?: string | null;
  s3_bucket?: string | null;
  s3_access_key_id?: string | null;
  s3_secret_access_key?: string | null;
  gdrive_client_id?: string | null;
  gdrive_folder_id?: string | null;
  gdrive_access_token?: string | null;
}

export interface CloudUploadRequest {
  provider: "s3" | "gdrive";
  filename: string;
  content: string;
  content_type?: string;
}

export interface CloudUploadResult {
  ok: boolean;
  provider: string;
  target: string;
  status_code?: number | null;
  sha256: string;
  message: string;
}

export interface AgentToolSpec {
  name: string;
  category: string;
  mutates_state: boolean;
  requires_identity: boolean;
  requires_policy_guard: boolean;
  description: string;
  parameters: Record<string, unknown>;
}

export interface CustomRule {
  field: string;
  op: "lte" | "gte" | "eq" | "neq" | "not_in" | string;
  value: unknown;
  rule_id?: string | null;
}

export interface CustomWorkflowInput {
  domain: string;
  action_name: string;
  target_entity: string;
  params: Record<string, unknown>;
  rules: CustomRule[];
  requires_human_review: boolean;
}

export interface CustomWorkflowRecord {
  id: string;
  domain: string;
  action_name: string;
  target_entity: string;
  params_json: string;
  verdict: string;
  triggered_rule?: string | null;
  reason: string;
  receipt_sha256: string;
  created_at: string;
}

export interface CopilotStep {
  kind: "thought" | "tool" | "narration" | "error" | string;
  call_id?: string | null;
  title: string;
  verb_active?: string | null;
  verb_done?: string | null;
  status: "running" | "ok" | "error" | string;
  started_at?: string;
  ended_at?: string | null;
  latency_ms: number;
  args_preview?: string | null;
  detail: string;
}

export interface CopilotStreamEvent {
  event:
    | "turn_started"
    | "thinking_delta"
    | "thinking_done"
    | "narration"
    | "tool_start"
    | "tool_done"
    | "openui_delta"
    | "turn_error"
    | "turn_done"
    | string;
  conversation_id: string;
  turn_id: string;
  timestamp: string;
  provider?: string;
  model?: string;
  delta?: string;
  text?: string;
  call_id?: string;
  tool_name?: string;
  verb_active?: string;
  verb_done?: string;
  args_preview?: string;
  status?: string;
  detail?: string;
  elapsed_ms?: number;
  latency_ms?: number;
  openui_lang?: string;
  error?: string;
}

export interface OpenUiChatResponse {
  turn_id?: string;
  conversation_id: string;
  trace_id?: string | null;
  provider: string;
  model?: string | null;
  thinking?: string | null;
  thinking_ms?: number;
  narrations?: string[];
  steps?: CopilotStep[];
  answer_text?: string | null;
  openui_lang?: string | null;
  duration_ms?: number;
  error?: string | null;
  omega_run_id?: string | null;
  waiting_for_approval?: boolean;
}

export interface WorkerCheckpoint {
  job_id: string;
  trace_id?: string | null;
  stage: string;
  status: string;
  state_json: string;
  note: string;
  updated_at: string;
}

export interface WorkerCheckpointInput {
  job_id: string;
  trace_id?: string | null;
  stage: string;
  status: string;
  state_json?: string;
  note?: string;
}

export interface AgentStreamEvent {
  event: string;
  job_id: string;
  slot: number;
  agent_id: string;
  agent_mode: "primary" | "subagent";
  parent_call_id?: string | null;
  timestamp: string;
  delta?: string | null;
  call_id?: string | null;
  tool_name?: string | null;
  verb_active?: string | null;
  verb_done?: string | null;
  args_preview?: string | null;
  status?: string | null;
  detail?: string | null;
  latency_ms?: number | null;
  trace_id?: string | null;
  verdict?: string | null;
  error?: string | null;
}

export interface AgentRunResult {
  job_id: string;
  slot: number;
  provider: string;
  model?: string | null;
  omega_run_id?: string | null;
  final_answer: string;
  thinking_ms: number;
  total_latency_ms: number;
  rounds_used: number;
  tools_called: number;
  subagents_spawned: number;
  verdict?: string | null;
  trace_id?: string | null;
  paused_for_hitl: boolean;
  error?: string | null;
  events: AgentStreamEvent[];
}

export interface OmegaResumeResult {
  status: string;
  text: string;
  trace_id?: string | null;
}

export interface InboundEvent {
  job_id: string;
  tenant_id: string;
  channel: string;
  thread_id?: string | null;
  sender_id?: string | null;
  sender_email?: string | null;
  sender_name?: string | null;
  verified_user: boolean;
  message: string;
  priority: "P0" | "P1" | "P2" | string;
  signature_valid?: boolean | null;
  status: string;
  raw_payload: string;
  created_at: string;
}

export interface InboundAcceptResponse {
  accepted: boolean;
  job_id: string;
  tenant_id: string;
  channel: string;
  thread_id?: string | null;
  priority: string;
  verified_user: boolean;
  signature_valid?: boolean | null;
  status: string;
  received_at: string;
  challenge?: string | null;
}

export interface InboundSource {
  id: string;
  tenant_id: string;
  channel: string;
  label: string;
  enabled: boolean;
  secret_hint: string;
  endpoint_url: string;
  created_at: string;
}

export interface McpConfigMasked {
  composio_configured: boolean;
  composio_api_key_masked: string;
  composio_user_id: string;
  composio_base_url: string;
  updated_at: string;
}

export interface McpServerEntry {
  id: string;
  name: string;
  slug: string;
  transport: "stdio" | "http" | "sse" | string;
  source: "composio" | "mcp_stdio" | "custom" | string;
  category: string;
  description: string;
  command: string;
  args: string[];
  url: string;
  env: Record<string, string>;
  enabled: boolean;
  status: "untested" | "online" | "error" | "needs_key" | string;
  last_latency_ms?: number | null;
  last_message?: string | null;
  last_checked_at?: string | null;
  server_info?: string | null;
  created_at: string;
}

export interface McpServerInput {
  name: string;
  slug?: string;
  transport: "stdio" | "http" | "sse" | string;
  source?: string;
  category?: string;
  description?: string;
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
}

export interface McpTestResult {
  id: string;
  ok: boolean;
  status: string;
  latency_ms: number;
  server_info?: string | null;
  message: string;
  checked_at: string;
}

export interface ComposioToolkitItem {
  slug: string;
  name: string;
  description: string;
  category: string;
  transport: string;
  source: string;
  command: string;
  args: string[];
  url: string;
  logo?: string | null;
  tools_count?: number | null;
  live_from_api: boolean;
}

export interface ComposioCatalogResponse {
  live_connected: boolean;
  source_note: string;
  total: number;
  items: ComposioToolkitItem[];
}

export interface ScheduledJob {
  id: string;
  name: string;
  job_kind:
    | "composio_poll"
    | "hitl_sla_watch"
    | "ledger_integrity_watch"
    | "mcp_health_watch"
    | "custom_prompt"
    | string;
  enabled: boolean;
  interval_secs: number;
  target_ref: string;
  priority: "P0" | "P1" | "P2" | string;
  config_json: string;
  last_run_at?: string | null;
  next_run_at: string;
  last_status: string;
  last_message?: string | null;
  run_count: number;
  items_ingested: number;
  alert_on_failure: boolean;
  created_at: string;
}

export interface ScheduledJobInput {
  id?: string;
  name: string;
  job_kind: string;
  enabled?: boolean;
  interval_secs: number;
  target_ref?: string;
  priority?: string;
  config_json?: string;
  alert_on_failure?: boolean;
}

export interface SchedulerRunRecord {
  id: string;
  job_id: string;
  job_name: string;
  job_kind: string;
  status: string;
  latency_ms: number;
  items_ingested: number;
  alert_sent: boolean;
  message: string;
  ran_at: string;
}

export interface HeartbeatAlert {
  severity: "info" | "warning" | "critical" | string;
  code: string;
  message: string;
}

export interface HeartbeatSnapshot {
  checked_at: string;
  overall_status: "healthy" | "degraded" | "critical" | string;
  ledger_valid: boolean;
  ledger_receipts: number;
  kill_switch_enabled: boolean;
  pending_hitl_count: number;
  overdue_hitl_count: number;
  enabled_mcp_count: number;
  error_mcp_count: number;
  active_jobs_count: number;
  alerts: HeartbeatAlert[];
}

export interface SchedulerSnapshot {
  heartbeat: HeartbeatSnapshot;
  jobs: ScheduledJob[];
  recent_runs: SchedulerRunRecord[];
}

export interface RuntimeConfigMasked {
  active_runtime: "invariagate_native" | "omega" | string;
  omega_base_url: string;
  omega_api_key_configured: boolean;
  omega_api_key_masked: string;
  omega_agent_id: string;
  omega_chat_path: string;
  omega_health_path: string;
  omega_timeout_secs: number;
  fallback_to_native: boolean;
  updated_at: string;
}

export interface RuntimeConfigInput {
  active_runtime?: string;
  omega_base_url?: string;
  omega_api_key?: string;
  clear_omega_api_key?: boolean;
  omega_agent_id?: string;
  omega_chat_path?: string;
  omega_health_path?: string;
  omega_timeout_secs?: number;
  fallback_to_native?: boolean;
}

export interface RuntimeProbeResult {
  active_runtime: string;
  status: "native" | "online" | "offline" | "not_configured" | "configured" | string;
  endpoint: string;
  http_status?: number | null;
  latency_ms?: number | null;
  message: string;
  checked_at: string;
}

export interface BuiltinOmegaStatus {
  binary_found: boolean;
  binary_path?: string | null;
  source: "bundled_npm" | "global_path" | "missing" | string;
  running: boolean;
  pid?: number | null;
  port: number;
  base_url: string;
  project_dir: string;
  agent_id?: string | null;
  agent_model?: string | null;
  workflow_id?: string | null;
  message: string;
}

export interface TrajectSummary {
  trajectory_id: string;
  job_id: string;
  runtime: string;
  model?: string | null;
  status: string;
  step_count: number;
  failed_step_index?: number | null;
  forked_from?: string | null;
  started_at: string;
  finished_at?: string | null;
}

export interface TrajectIntegrityResult {
  trajectory_id: string;
  valid: boolean;
  steps_checked: number;
  reason?: string | null;
}
