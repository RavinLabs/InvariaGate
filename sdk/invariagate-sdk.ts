/**
 * InvariaGate Headless TypeScript SDK (Zero Dependencies)
 *
 * Allows any Node.js, Express, Next.js, or CI/CD pipeline to call InvariaGate's
 * inline verification sidecar (`127.0.0.1:8787`) without a desktop GUI.
 */

export interface VerifyActionInput {
  action_url: string;
  readback_url: string;
  method?: "POST" | "PUT" | "PATCH";
  payload_json: Record<string, unknown>;
  expected_fields_json: Record<string, unknown>;
  auth_bearer?: string;
  headers?: Record<string, string>;
}

export interface VerifyFieldMismatch {
  field: string;
  expected: unknown;
  actual: unknown;
}

export interface VerifyActionResult {
  verdict: "VERIFIED" | "SILENT_SUCCESS_BLOCKED" | string;
  action_url: string;
  readback_url: string;
  action_status: number;
  action_body_preview: string;
  readback_status: number;
  expected_state: Record<string, unknown>;
  actual_state: Record<string, unknown>;
  mismatches: VerifyFieldMismatch[];
  action_latency_ms: number;
  readback_latency_ms: number;
  total_latency_ms: number;
  receipt_hash: string;
  timestamp: string;
}

export interface LedgerVerifyResponse {
  valid: boolean;
  total_records?: number;
  first_invalid_seq?: number | null;
}

export class InvariaGateClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(baseUrl = "http://127.0.0.1:8787", fetchImpl: typeof fetch = fetch) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.fetchImpl = fetchImpl;
  }

  async health(): Promise<Record<string, unknown>> {
    const res = await this.fetchImpl(`${this.baseUrl}/health`);
    if (!res.ok) {
      throw new Error(`InvariaGate health failed: HTTP ${res.status}`);
    }
    return (await res.json()) as Record<string, unknown>;
  }

  async getPolicy(): Promise<{ policy: Record<string, unknown>; hash: string }> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/v1/policy`);
    if (!res.ok) {
      throw new Error(`InvariaGate getPolicy failed: HTTP ${res.status}`);
    }
    return (await res.json()) as { policy: Record<string, unknown>; hash: string };
  }

  async verifyLedger(): Promise<LedgerVerifyResponse> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/ledger/verify`);
    if (!res.ok) {
      throw new Error(`InvariaGate verifyLedger failed: HTTP ${res.status}`);
    }
    return (await res.json()) as LedgerVerifyResponse;
  }

  /**
   * Executes an action against a target endpoint and independently verifies
   * the resulting state via GET read-back.
   * Returns HTTP 200 payload for VERIFIED and HTTP 409 payload for SILENT_SUCCESS_BLOCKED.
   */
  async verifyAction(input: VerifyActionInput): Promise<VerifyActionResult> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/v1/verify-action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });
    const body = (await res.json()) as VerifyActionResult & { message?: string };
    if (res.status !== 200 && res.status !== 409) {
      throw new Error(`InvariaGate verifyAction failed (HTTP ${res.status}): ${body.message ?? "unknown error"}`);
    }
    return body;
  }
}
