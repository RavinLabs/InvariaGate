import { describe, expect, it, vi } from "vitest";
import { InvariaGateClient } from "./invariagate-sdk";

describe("InvariaGateClient headless SDK", () => {
  it("strips trailing slashes and queries /health", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok", chain_valid: true })
    });
    const client = new InvariaGateClient("http://127.0.0.1:8787///", mockFetch as unknown as typeof fetch);
    const res = await client.health();
    expect(res.status).toBe("ok");
    expect(mockFetch).toHaveBeenCalledWith("http://127.0.0.1:8787/health");
  });

  it("returns SILENT_SUCCESS_BLOCKED payload cleanly on HTTP 409", async () => {
    const payload = {
      verdict: "SILENT_SUCCESS_BLOCKED",
      action_status: 200,
      readback_status: 200,
      mismatches: [{ field: "status", expected: "canceled", actual: "active" }],
      receipt_hash: "deadbeef"
    };
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => payload
    });
    const client = new InvariaGateClient("http://127.0.0.1:8787", mockFetch as unknown as typeof fetch);
    const res = await client.verifyAction({
      action_url: "https://staging.example.com/cancel",
      readback_url: "https://staging.example.com/sub/1",
      payload_json: { id: "sub_1" },
      expected_fields_json: { status: "canceled" }
    });
    expect(res.verdict).toBe("SILENT_SUCCESS_BLOCKED");
    expect(res.mismatches).toHaveLength(1);
  });

  it("throws on HTTP 400 invalid input", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ code: "INVALID_URL", message: "action_url must start with http://" })
    });
    const client = new InvariaGateClient("http://127.0.0.1:8787", mockFetch as unknown as typeof fetch);
    await expect(
      client.verifyAction({
        action_url: "file:///etc/passwd",
        readback_url: "https://staging.example.com/sub/1",
        payload_json: {},
        expected_fields_json: {}
      })
    ).rejects.toThrow("action_url must start with http://");
  });

  it("fetches active policy hash and ledger verification", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ policy: {}, hash: "abc123" })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ valid: true, total_records: 12 })
      });
    const client = new InvariaGateClient("http://127.0.0.1:8787", mockFetch as unknown as typeof fetch);
    const pol = await client.getPolicy();
    const led = await client.verifyLedger();
    expect(pol.hash).toBe("abc123");
    expect(led.valid).toBe(true);
    expect(led.total_records).toBe(12);
  });
});
