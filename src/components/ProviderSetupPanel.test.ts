import { afterEach, describe, expect, it, vi } from "vitest";
import { INVENTORY_STORAGE_KEY, loadInventory } from "./ProviderSetupPanel";

describe("ProviderSetupPanel inventory persistence", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns empty array when localStorage is unavailable or empty", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => null
      }
    });
    expect(loadInventory()).toEqual([]);
  });

  it("returns empty array on malformed JSON", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => "{not-valid-json"
      }
    });
    expect(loadInventory()).toEqual([]);
  });

  it("returns empty array when stored value is not an array", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => JSON.stringify({ id: "nvidia-nim" })
      }
    });
    expect(loadInventory()).toEqual([]);
  });

  it("returns saved provider entries from INVENTORY_STORAGE_KEY", () => {
    const sample = [
      {
        id: "opencode-cli",
        name: "OpenCode CLI",
        badge: "LOCAL CLI",
        runtimeUrl: "cli://opencode",
        authProtocol: "Local CLI (No API Key)",
        selectedModel: "opencode/deepseek-v4.1-flash-free",
        secretMask: "",
        isLocal: true,
        isCli: true,
        cliCommand: "opencode",
        models: ["opencode/deepseek-v4.1-flash-free"],
        status: "connected",
        statusLabel: "Detected (opencode v2.6.7)",
        statusDetail: "1 CLI model found"
      }
    ];
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => (k === INVENTORY_STORAGE_KEY ? JSON.stringify(sample) : null)
      }
    });
    const loaded = loadInventory();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe("opencode-cli");
    expect(loaded[0].isCli).toBe(true);
    expect(loaded[0].models).toEqual(["opencode/deepseek-v4.1-flash-free"]);
  });
});
