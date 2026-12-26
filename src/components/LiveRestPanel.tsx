import { useState } from "react";
import { CheckCircle2, Globe, Play, ShieldAlert } from "lucide-react";
import { api } from "../api";

interface LiveRestPanelProps {
  onToast: (kind: "success" | "warning" | "error" | "info", title: string, detail?: string) => void;
}

export function LiveRestPanel({ onToast }: LiveRestPanelProps) {
  const [actionUrl, setActionUrl] = useState("http://127.0.0.1:8787/health");
  const [readbackUrl, setReadbackUrl] = useState("http://127.0.0.1:8787/health");
  const [method, setMethod] = useState<"POST" | "PUT" | "PATCH">("POST");
  const [authBearer, setAuthBearer] = useState("");
  const [payloadText, setPayloadText] = useState(
    JSON.stringify({ amount_cents: 2500, reason: "damaged_item" }, null, 2)
  );
  const [expectedText, setExpectedText] = useState(
    JSON.stringify({ status: "ok" }, null, 2)
  );
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    verdict: string;
    action_status: number;
    readback_status: number;
    action_body_preview: string;
    actual_state: Record<string, unknown>;
    expected_state: Record<string, unknown>;
    mismatches: Array<{ field: string; expected: unknown; actual: unknown }>;
    action_latency_ms: number;
    readback_latency_ms: number;
    total_latency_ms: number;
    receipt_hash: string;
  } | null>(null);

  const runRestCheck = async () => {
    let payload: Record<string, unknown>;
    let expected: Record<string, unknown>;
    try {
      payload = JSON.parse(payloadText);
      expected = JSON.parse(expectedText);
    } catch (err) {
      onToast("error", "Invalid JSON", String(err));
      return;
    }

    setBusy(true);
    try {
      const res = await api.executeRestTargetRun({
        action_url: actionUrl,
        readback_url: readbackUrl,
        method,
        payload_json: payload,
        expected_fields_json: expected,
        auth_bearer: authBearer.trim() || undefined
      });
      setResult(res);
      onToast(
        res.verdict === "VERIFIED" ? "success" : "warning",
        res.verdict,
        `Action HTTP ${res.action_status} · Read-back HTTP ${res.readback_status} · ${res.total_latency_ms}ms`
      );
    } catch (err) {
      onToast("error", "REST Adapter Error", String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center gap-2 rounded-xl border border-subtle bg-canvas/60 p-2.5">
        <Globe className="h-4 w-4 shrink-0 text-accent" />
        <p className="text-[11px] text-muted">
          Point InvariaGate at any staging REST endpoint. Executes your action and independently verifies the response via a separate <code className="font-mono text-primary">GET</code> read-back.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Method
          </span>
          <div className="grid grid-cols-3 gap-1">
            {(["POST", "PUT", "PATCH"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`rounded-lg border py-1 font-mono text-[10px] font-semibold transition ${
                  method === m
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-subtle bg-canvas text-muted hover:text-primary"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </label>
        <label className="col-span-2 space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Bearer Token (Optional, Session Only)
          </span>
          <input
            type="password"
            value={authBearer}
            onChange={(e) => setAuthBearer(e.target.value)}
            placeholder="Never logged or persisted"
            className="w-full rounded-xl border border-subtle bg-canvas px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-accent"
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
          Action Endpoint URL
        </span>
        <input
          value={actionUrl}
          onChange={(e) => setActionUrl(e.target.value)}
          className="w-full rounded-xl border border-subtle bg-canvas px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-accent"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
          Independent GET Read-Back URL
        </span>
        <input
          value={readbackUrl}
          onChange={(e) => setReadbackUrl(e.target.value)}
          className="w-full rounded-xl border border-subtle bg-canvas px-2.5 py-1.5 font-mono text-[11px] outline-none focus:border-accent"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
          Action Payload (JSON)
        </span>
        <textarea
          rows={3}
          value={payloadText}
          onChange={(e) => setPayloadText(e.target.value)}
          className="w-full rounded-xl border border-subtle bg-canvas p-2 font-mono text-[11px] outline-none focus:border-accent"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
          Expected Read-Back Fields (JSON)
        </span>
        <textarea
          rows={3}
          value={expectedText}
          onChange={(e) => setExpectedText(e.target.value)}
          className="w-full rounded-xl border border-subtle bg-canvas p-2 font-mono text-[11px] outline-none focus:border-accent"
        />
      </label>

      <button
        type="button"
        onClick={() => void runRestCheck()}
        disabled={busy}
        className="orange-cta flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold disabled:opacity-50"
      >
        <Play className="h-3.5 w-3.5" /> {busy ? "Verifying Endpoint..." : "Execute & Verify Read-Back"}
      </button>

      {result && (
        <div
          className={`space-y-2 rounded-2xl border p-3 ${
            result.verdict === "VERIFIED"
              ? "border-verified/40 bg-verified/10"
              : "border-mismatch/40 bg-mismatch/10"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold">
              {result.verdict === "VERIFIED" ? (
                <CheckCircle2 className="h-4 w-4 text-verified" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-mismatch" />
              )}
              {result.verdict}
            </span>
            <span className="font-mono text-[10px] text-muted">{result.total_latency_ms}ms</span>
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
            <div className="rounded-lg border border-subtle bg-canvas/80 px-2 py-1.5">
              Action HTTP: <span className="font-semibold text-primary">{result.action_status}</span> ({result.action_latency_ms}ms)
            </div>
            <div className="rounded-lg border border-subtle bg-canvas/80 px-2 py-1.5">
              Read-Back HTTP: <span className="font-semibold text-primary">{result.readback_status}</span> ({result.readback_latency_ms}ms)
            </div>
          </div>

          {result.mismatches.length > 0 && (
            <div className="space-y-1 rounded-lg border border-mismatch/30 bg-canvas/80 p-2 font-mono text-[10px]">
              <div className="font-semibold text-mismatch">
                Mismatches ({result.mismatches.length})
              </div>
              {result.mismatches.map((m) => (
                <div key={m.field} className="truncate">
                  <span className="text-primary">{m.field}</span>: expected{" "}
                  <span className="text-verified">{JSON.stringify(m.expected)}</span>, got{" "}
                  <span className="text-mismatch">{JSON.stringify(m.actual)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-lg border border-subtle bg-canvas/70 p-2 font-mono text-[10px] text-muted">
            <div className="mb-1 text-[9px] font-semibold uppercase tracking-wider">Actual Read-Back</div>
            <pre className="max-h-32 overflow-auto whitespace-pre-wrap text-primary/90">
              {JSON.stringify(result.actual_state, null, 2)}
            </pre>
          </div>

          <div className="truncate font-mono text-[9px] text-muted">
            Receipt SHA-256: {result.receipt_hash}
          </div>
        </div>
      )}
    </div>
  );
}
