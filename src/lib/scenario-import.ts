import type { Scenario } from "../types";

export const CUSTOM_SCENARIOS_KEY = "invariagate:custom-scenarios";

export interface ImportResult {
  scenarios: Scenario[];
  errors: string[];
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function normalizeScenario(raw: Record<string, unknown>, index: number): { scenario?: Scenario; error?: string } {
  const title = String(raw.title ?? "").trim();
  const userRequest = String(raw.user_request ?? raw.prompt ?? "").trim();
  if (!title || !userRequest) {
    return { error: `Row ${index + 1}: missing required 'title' or 'user_request'.` };
  }

  let params: Record<string, unknown> = {};
  if (raw.params && typeof raw.params === "object" && !Array.isArray(raw.params)) {
    params = raw.params as Record<string, unknown>;
  } else if (typeof raw.params_json === "string" && raw.params_json.trim()) {
    try {
      const parsed = JSON.parse(raw.params_json);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        params = parsed as Record<string, unknown>;
      }
    } catch {
      return { error: `Row ${index + 1}: invalid JSON in 'params_json'.` };
    }
  }

  const id = String(raw.id ?? `custom_${Date.now()}_${index + 1}`).trim();
  return {
    scenario: {
      id,
      title,
      category: String(raw.category ?? "normal").trim() || "normal",
      user_request: userRequest,
      default_chaos: String(raw.default_chaos ?? "NONE").trim().toUpperCase() || "NONE",
      action_type: String(raw.action_type ?? "credit.issue").trim() || "credit.issue",
      target_id: String(raw.target_id ?? "ord_1001").trim() || "ord_1001",
      ticket_id: raw.ticket_id ? String(raw.ticket_id).trim() : null,
      params,
      idempotency_key: String(raw.idempotency_key ?? `idem_${id}`).trim(),
      expected_outcome: String(raw.expected_outcome ?? "VERIFIED").trim() || "VERIFIED"
    }
  };
}

export function parseScenarioDataset(content: string, filename = "dataset.json"): ImportResult {
  const trimmed = content.trim();
  if (!trimmed) {
    return { scenarios: [], errors: ["File is empty."] };
  }

  const lower = filename.toLowerCase();
  const scenarios: Scenario[] = [];
  const errors: string[] = [];

  if (lower.endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const rows = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.scenarios)
          ? parsed.scenarios
          : null;
      if (!rows) {
        return { scenarios: [], errors: ["JSON must be an array of scenario objects (or { scenarios: [...] })."] };
      }
      rows.forEach((row: unknown, idx: number) => {
        if (!row || typeof row !== "object") {
          errors.push(`Row ${idx + 1}: expected an object.`);
          return;
        }
        const res = normalizeScenario(row as Record<string, unknown>, idx);
        if (res.scenario) scenarios.push(res.scenario);
        if (res.error) errors.push(res.error);
      });
      return { scenarios, errors };
    } catch (err) {
      return { scenarios: [], errors: [`Invalid JSON: ${String(err)}`] };
    }
  }

  // CSV parsing
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { scenarios: [], errors: ["CSV must include a header row and at least one data row."] };
  }
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    const record: Record<string, unknown> = {};
    headers.forEach((h, col) => {
      if (h) record[h] = cells[col] ?? "";
    });
    const res = normalizeScenario(record, i - 1);
    if (res.scenario) scenarios.push(res.scenario);
    if (res.error) errors.push(res.error);
  }
  return { scenarios, errors };
}

export function loadCustomScenarios(): Scenario[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_SCENARIOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomScenarios(scenarios: Scenario[]) {
  try {
    window.localStorage.setItem(CUSTOM_SCENARIOS_KEY, JSON.stringify(scenarios));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCustomScenarios() {
  try {
    window.localStorage.removeItem(CUSTOM_SCENARIOS_KEY);
  } catch {
    // ignore storage errors
  }
}
