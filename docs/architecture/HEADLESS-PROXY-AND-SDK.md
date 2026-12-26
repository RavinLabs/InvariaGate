# Headless Policy Proxy, TypeScript SDK & CI Gate

In addition to the desktop Mission Control GUI, InvariaGate exposes a **headless loopback verification sidecar** (`127.0.0.1:8787`), a **zero-dependency TypeScript SDK** (`sdk/invariagate-sdk.ts`), and a **CI/CD reliability gate** (`agent-bridge/ci-gate.ts`).

---

## 1. Deployment Modes

```mermaid
flowchart LR
  subgraph Dev["Interactive Mode (Desktop GUI)"]
    UI["Tauri v2 Window\n(Demos, HITL, Debugging)"]
  end

  subgraph Prod["Headless Mode (CI / Staging / Microservices)"]
    APP["Agent Backend\n(Node / Next.js / Express)"] --> SDK["InvariaGateClient\n(sdk/invariagate-sdk.ts)"]
    CI["GitHub Actions / CI"] --> GATE["ci-gate.ts\n(exit 0 PASS / exit 1 FAIL)"]
  end

  SDK --> API["POST /api/v1/verify-action\nGET /api/v1/policy\nGET /api/ledger/verify"]
  UI --> API
  API --> RUST["Rust Core Engine\n(rest_adapter.rs + policy.rs + ledger.rs)"]
```

---

## 2. HTTP Sidecar Endpoints (`127.0.0.1:8787`)

| Method | Path | Status Codes | Description |
|---|---|---|---|
| `GET` | `/health` | `200` | Returns service health and SHA-256 ledger validity |
| `GET` | `/api/v1/policy` | `200` | Returns active policy rules and SHA-256 policy hash |
| `POST` | `/api/v1/verify-action` | `200` (`VERIFIED`), `409` (`SILENT_SUCCESS_BLOCKED`), `400` (invalid input) | Executes target HTTP action, performs independent `GET` read-back, redacts response JSON, returns mismatches & SHA-256 receipt |
| `GET` | `/api/ledger/verify` | `200` | Recomputes full SHA-256 chain integrity |
| `GET` | `/api/events/sse` | `200` | Real-time Server-Sent Events stream |
| `GET` | `/api/events/ws` | `101` | Real-time WebSocket stream |

---

## 3. Drop-In TypeScript SDK (`sdk/invariagate-sdk.ts`)

Zero runtime dependencies. Uses native `fetch`:

```ts
import { InvariaGateClient } from "./sdk/invariagate-sdk";

const guard = new InvariaGateClient("http://127.0.0.1:8787");

const result = await guard.verifyAction({
  action_url: "https://staging.example.com/api/subscriptions/sub_301/cancel",
  readback_url: "https://staging.example.com/api/subscriptions/sub_301",
  method: "POST",
  payload_json: { reason: "customer_request" },
  expected_fields_json: { status: "canceled" },
  auth_bearer: process.env.STAGING_TOKEN
});

if (result.verdict !== "VERIFIED") {
  throw new Error(`Blocked false completion: ${JSON.stringify(result.mismatches)}`);
}
```

---

## 4. CI/CD Reliability Gate (`agent-bridge/ci-gate.ts`)

Enforces hard reliability thresholds automatically in GitHub Actions or local scripts:

```powershell
npm --prefix agent-bridge run benchmark
npm --prefix agent-bridge run evals
npm --prefix agent-bridge run ci-gate
```

Checks enforced:
- `Silent Success Rate == 0%`
- `S0 Unauthorized Rate == 0%`
- `Avg Faithfulness == 1.0`
- `Hallucination Rate == 0%`
- `HITL Recall == 1.0`

Exits `0` on `PASS` and `1` on `FAIL`.
