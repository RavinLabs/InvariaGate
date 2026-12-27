# User & Operator Guide

**InvariaGate is B2B developer / enterprise software, NOT a B2C app or customer-facing chatbot.** It is a **runtime verification firewall and operations console** built for **AI Engineers, Support Ops Leads, SREs, and Security/Risk Teams** inside companies (SaaS, e-commerce, fintech, telecoms) that deploy autonomous AI agents against real accounts and billing.

## Business Process Flow (BPMN-Style)

```mermaid
flowchart LR
    subgraph Customer["Customer Channel"]
        T["Support Ticket / API Request"]
        Reply["Verified Resolution / Status"]
    end
    subgraph AI["AI Layer (Untrusted)"]
        LLM["LLM Proposes Typed Action"]
    end
    subgraph IG["InvariaGate Runtime"]
        GW["Kill Switch & Scanners"]
        Pol["Policy & Identity Gate"]
        RB["Execute + DB Read-Back"]
        HITL["HITL Approval Queue"]
        Case["Case History & Closing Report"]
    end
    T --> LLM --> GW --> Pol
    Pol -- Blocked --> HITL
    Pol -- Allowed --> RB
    RB -- Mismatch --> HITL
    RB -- Verified --> Case --> Reply
    HITL -- Approve / Reject --> Case
```

> **Mental model:** Think **Cloudflare** or **Datadog** for AI agents. End customers keep using normal support chat/email (Zendesk, Intercom, Shopify, Stripe) and never see InvariaGate.

---

## 1. Where InvariaGate Is Used

1. **Before Launch (Staging & Chaos Testing):** Engineers test candidate models (`OpenCode CLI`, `Codex CLI`, `NVIDIA NIM`) against reproducible failures (`502_HTML`, `SILENT_DROP`, `PARTIAL_MUTATION`, `STALE_VERSION`, `DUPLICATE_WRITE`, prompt injections) and custom CSV/JSON ticket datasets.
2. **During Real Operations (Production Guard):** The deterministic Rust Reference Monitor sits between the AI agent and real backend APIs (`Live REST` or SQLite/Postgres adapters), blocking rule violations before execution and verifying real post-state afterward.

---

## 2. Who Uses InvariaGate?

| Role | How They Use InvariaGate |
|---|---|
| **AI / Agent Engineers** | Test candidate models (`OpenCode CLI`, `Codex CLI`, `NVIDIA NIM`) against chaos faults before production rollout |
| **Support Ops / Trust & Safety** | Review escalated HITL diffs (`LLM Claimed` vs `Actual SQLite Read-Back`) and approve/reject/retry safely |
| **SRE / Security Teams** | Audit tamper-evident SHA-256 receipts, inspect OpenTelemetry spans, and edit Policy-as-Code rules live |

---

## 2. Real Enterprise Use Cases

1. **Damaged-order refunds & partial credits:** Auto-approve safe credits under the policy cap (\$50) only after SQLite confirms persistence; escalate larger or failed writes.
2. **Account unlocks & MFA safety:** Block unlocks when MFA is disabled or 24h unlock limits are exceeded.
3. **Role changes & privilege escalation defense:** Deterministically block unauthorized `admin` or `owner` role grants triggered by prompt injection.
4. **Subscription cancellations under silent API failures:** Catch `HTTP 200` silent drops and `502_HTML` responses before the ticket closes falsely.

---

## 3. Quick Operator Walkthrough

1. **Configure a Provider (`Settings -> Providers`):**
   - Click `+` to open **Select Family**.
   - Choose **OpenCode CLI** / **Codex CLI (ChatGPT)** (auto-detected, no API key needed) or any hosted API (e.g., **NVIDIA NIM**: enter key to auto-discover live models).
   - Pick a model and click **Update Connectivity** to save it into **Inventory**.
2. **Select a Scenario (Left Sidebar):**
   - Filter by category (`Chaos`, `S0`, `Idem`, `Inject`, `Ops`) or search by keyword.
3. **Run & Inspect:**
   - Choose a model from the **Composer Quick Model Picker** (`Provider / Model v`) and a **Chaos** mode (`502_HTML`, `SILENT_DROP`, etc.).
   - Click **Execute** and inspect the verdict, `StateDiff`, and `OpenUI Live` output.
4. **Verify Proof (Right Workbench Drawer):**
   - Open tabs for **HITL Queue**, **Database State**, **Traces & Spans**, **20-Case Benchmark**, or **Audit Ledger** (`Verify Chain`).

---

## 4. FAQ

- **Why not just let customers click a button to cancel?** Simple self-serve actions stay self-serve. InvariaGate protects the complex, non-button support tickets handled by autonomous agents (disputes, partial credits, MFA unlocks, API glitches).
- **Is the included SQLite database real?** Yes, every write and read-back hits a real bundled SQLite database. It acts as a safe local ops sandbox so you can test `502_HTML` and prompt-injection attacks without touching live Stripe/Zendesk production accounts.
