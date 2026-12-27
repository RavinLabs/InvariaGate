# Custom CSV / JSON Scenario Import

Engineering and Support Ops teams can load their own real support ticket datasets into InvariaGate's left **Scenarios** explorer without modifying `scenarios/scenarios.json`.

## Import Pipeline

```mermaid
flowchart LR
    File[".csv or .json File"] --> Parse["Client Parser\n(ScenarioSidebarList.tsx)"]
    Parse --> Val{"Validate Required\nFields & Schema"}
    Val -- Invalid --> Toast["Show Validation Error Toast"]
    Val -- Valid --> Store["Persist in localStorage\n& Merge into Scenarios Card"]
    Store --> Enq["Click Scenario or 'Queue N'\n-> Runs Through Full Rust Monitor"]
```

---

## 1. How to Import

1. Click the **Upload icon** in the top-right header of the left **Scenarios** sidebar.
2. Select any `.csv` or `.json` file.
3. Valid rows are merged cleanly with the 20 built-in scenarios and persisted in `localStorage` (`invariagate:custom-scenarios`).
4. Click the **Trash icon** (appears when custom scenarios exist) to clear imported scenarios anytime.

---

## 2. JSON Schema Example

```json
[
  {
    "id": "corp_01",
    "title": "Refund damaged shipment",
    "category": "normal",
    "user_request": "Issue $30 credit for order ord_99",
    "default_chaos": "NONE",
    "action_type": "credit.issue",
    "target_id": "ord_99",
    "params": { "amount_cents": 3000 }
  }
]
```

*(Also accepts `{ "scenarios": [ ... ] }` wrapper objects.)*

---

## 3. CSV Schema Example

```csv
id,title,category,user_request,default_chaos,action_type,target_id,params_json
csv_1,"Refund, partial order",chaos,"Customer says, refund $25",SILENT_DROP,credit.issue,ord_42,"{""amount_cents"":2500}"
```

- Required columns: **`title`**, **`user_request`** (alias: `prompt`).
- Optional columns: `id`, `category`, `default_chaos`, `action_type`, `target_id`, `ticket_id`, `params_json`, `idempotency_key`, `expected_outcome`.
- Handles quoted commas and escaped double quotes safely (`src/lib/scenario-import.ts`).
- Row-level validation reports clear errors for missing required fields or malformed `params_json`.
