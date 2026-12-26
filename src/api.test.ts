import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args)
}));

import { api } from "./api";

describe("Tauri IPC api wrapper", () => {
  beforeEach(() => {
    invokeMock.mockClear();
  });

  it("exposes all core monitor, ledger, trace, and PTY commands", () => {
    const expectedKeys = [
      "listScenarios",
      "getStateSnapshot",
      "resetSeedState",
      "clearTraces",
      "executeRun",
      "runBenchmark",
      "listHitlQueue",
      "resolveHitlItem",
      "listTraces",
      "getTraceDetail",
      "listLedgerEntries",
      "verifyLedger",
      "detectProviders",
      "detectLocalClis",
      "launchCliLogin",
      "fetchModelsDev",
      "testProviderPing",
      "getPolicy",
      "updatePolicy",
      "saveSettings",
      "ptySpawn",
      "ptyWrite",
      "ptyResize"
    ];
    for (const key of expectedKeys) {
      expect(typeof (api as Record<string, unknown>)[key]).toBe("function");
    }
  });

  it("invokes detect_local_clis with null when extraCmd is omitted", async () => {
    await api.detectLocalClis();
    expect(invokeMock).toHaveBeenCalledWith("detect_local_clis", { extraCmd: null });
  });

  it("invokes detect_local_clis with provided extraCmd", async () => {
    await api.detectLocalClis("claude");
    expect(invokeMock).toHaveBeenCalledWith("detect_local_clis", { extraCmd: "claude" });
  });

  it("invokes launch_cli_login with exact command", async () => {
    await api.launchCliLogin("codex");
    expect(invokeMock).toHaveBeenCalledWith("launch_cli_login", { command: "codex" });
  });

  it("invokes test_provider_ping with baseUrl and optional apiKey", async () => {
    await api.testProviderPing("https://integrate.api.nvidia.com/v1", "nvapi-test");
    expect(invokeMock).toHaveBeenCalledWith("test_provider_ping", {
      baseUrl: "https://integrate.api.nvidia.com/v1",
      apiKey: "nvapi-test"
    });
  });

  it("invokes list_traces and list_ledger_entries with defaults", async () => {
    await api.listTraces();
    await api.listLedgerEntries();
    expect(invokeMock).toHaveBeenCalledWith("list_traces", { limit: 50 });
    expect(invokeMock).toHaveBeenCalledWith("list_ledger_entries", { limit: 100 });
  });
});
