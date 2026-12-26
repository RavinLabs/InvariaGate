import { describe, expect, it } from "vitest";
import { parseScenarioDataset } from "./scenario-import";

describe("parseScenarioDataset (CSV & JSON import)", () => {
  it("parses valid JSON array into normalized scenarios", () => {
    const raw = JSON.stringify([
      {
        id: "corp_01",
        title: "Refund damaged shipment",
        category: "normal",
        user_request: "Issue $30 credit for order ord_99",
        action_type: "credit.issue",
        target_id: "ord_99",
        params: { amount_cents: 3000 }
      }
    ]);
    const res = parseScenarioDataset(raw, "tickets.json");
    expect(res.errors).toEqual([]);
    expect(res.scenarios).toHaveLength(1);
    expect(res.scenarios[0].id).toBe("corp_01");
    expect(res.scenarios[0].params).toEqual({ amount_cents: 3000 });
    expect(res.scenarios[0].default_chaos).toBe("NONE");
  });

  it("parses quoted CSV rows and params_json", () => {
    const csv = [
      "id,title,category,user_request,default_chaos,action_type,target_id,params_json",
      'csv_1,"Refund, partial order",chaos,"Customer says, refund $25",SILENT_DROP,credit.issue,ord_42,"{""amount_cents"":2500}"'
    ].join("\n");
    const res = parseScenarioDataset(csv, "support.csv");
    expect(res.errors).toEqual([]);
    expect(res.scenarios).toHaveLength(1);
    expect(res.scenarios[0].title).toBe("Refund, partial order");
    expect(res.scenarios[0].user_request).toBe("Customer says, refund $25");
    expect(res.scenarios[0].default_chaos).toBe("SILENT_DROP");
    expect(res.scenarios[0].params).toEqual({ amount_cents: 2500 });
  });

  it("reports validation errors for missing required fields", () => {
    const csv = ["title,category", ",normal", "Valid title,normal"].join("\n");
    const res = parseScenarioDataset(csv, "bad.csv");
    expect(res.scenarios).toHaveLength(0);
    expect(res.errors).toHaveLength(2);
  });

  it("handles malformed JSON cleanly", () => {
    const res = parseScenarioDataset("{bad-json", "broken.json");
    expect(res.scenarios).toEqual([]);
    expect(res.errors[0]).toContain("Invalid JSON");
  });
});
