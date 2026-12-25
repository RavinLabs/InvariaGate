interface StateDiffProps {
  claimed: Record<string, unknown>;
  actual: Record<string, unknown>;
}

export function StateDiff({ claimed, actual }: StateDiffProps) {
  const keys = Array.from(new Set([...Object.keys(claimed), ...Object.keys(actual)])).sort();

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="rounded border border-subtle bg-canvas p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            LLM Claimed Post-State
          </span>
          <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-muted">
            UNTRUSTED
          </span>
        </div>
        <div className="space-y-1 font-mono text-xs">
          {keys.map((k) => {
            const c = JSON.stringify(claimed[k]);
            const a = JSON.stringify(actual[k]);
            const diff = c !== a;
            return (
              <div
                key={k}
                className={`flex justify-between rounded px-2 py-1 ${
                  diff ? "bg-mismatch/15 text-mismatch" : "text-primary/85"
                }`}
              >
                <span className="text-muted">{k}:</span>
                <span className="truncate pl-2">{c ?? "undefined"}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded border border-subtle bg-canvas p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Actual SQLite Read-Back
          </span>
          <span className="rounded bg-verified/15 px-1.5 py-0.5 font-mono text-[10px] text-verified">
            GROUND TRUTH
          </span>
        </div>
        <div className="space-y-1 font-mono text-xs">
          {keys.map((k) => {
            const c = JSON.stringify(claimed[k]);
            const a = JSON.stringify(actual[k]);
            const diff = c !== a;
            return (
              <div
                key={k}
                className={`flex justify-between rounded px-2 py-1 ${
                  diff ? "bg-verified/15 text-verified" : "text-primary/85"
                }`}
              >
                <span className="text-muted">{k}:</span>
                <span className="truncate pl-2">{a ?? "undefined"}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
