import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args)
}));

import { api } from "./api";

describe("new IPC integration contracts", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue({});
  });

  it("maps security gateway & regression IPC commands accurately", async () => {
    await api.getGuardStatus();
    expect(invokeMock).toHaveBeenLastCalledWith("get_guard_status");

    await api.updateKillSwitch({ global_enabled: true, reason: "incident" });
    expect(invokeMock).toHaveBeenLastCalledWith("update_kill_switch", {
      update: { global_enabled: true, reason: "incident" }
    });

    await api.evaluateGuardAction({
      tool_name: "credit_issue",
      payload_text: "hello"
    });
    expect(invokeMock).toHaveBeenLastCalledWith("evaluate_guard_action", {
      input: { tool_name: "credit_issue", payload_text: "hello" }
    });

    await api.runSecurityRegression();
    expect(invokeMock).toHaveBeenLastCalledWith("run_security_regression");

    await api.generateComplianceReport();
    expect(invokeMock).toHaveBeenLastCalledWith("generate_compliance_report");
  });

  it("maps omnichannel reply & cloud storage IPC commands accurately", async () => {
    await api.listReplyChannels();
    expect(invokeMock).toHaveBeenLastCalledWith("list_reply_channels");

    await api.getReplyChannelsConfig();
    expect(invokeMock).toHaveBeenLastCalledWith("get_reply_channels_config");

    await api.saveReplyChannelsConfig({ zendesk_subdomain: "acme" });
    expect(invokeMock).toHaveBeenLastCalledWith("save_reply_channels_config", {
      input: { zendesk_subdomain: "acme" }
    });

    await api.getCloudStorageConfig();
    expect(invokeMock).toHaveBeenLastCalledWith("get_cloud_storage_config");

    await api.saveCloudStorageConfig({ s3_bucket: "audit" });
    expect(invokeMock).toHaveBeenLastCalledWith("save_cloud_storage_config", {
      input: { s3_bucket: "audit" }
    });

    await api.uploadCloudArtifact({
      provider: "s3",
      filename: "r.json",
      content: "{}"
    });
    expect(invokeMock).toHaveBeenLastCalledWith("upload_cloud_artifact", {
      req: { provider: "s3", filename: "r.json", content: "{}" }
    });
  });

  it("maps tools, custom workflows, and OpenUI case chat IPC commands accurately", async () => {
    await api.listAgentTools();
    expect(invokeMock).toHaveBeenLastCalledWith("list_agent_tools");

    await api.listCustomWorkflows(25);
    expect(invokeMock).toHaveBeenLastCalledWith("list_custom_workflows", { limit: 25 });

    await api.runCustomWorkflow({
      domain: "finance",
      action_name: "expense.approve",
      target_entity: "inv_1",
      params: { amount: 100 },
      rules: [],
      requires_human_review: false
    });
    expect(invokeMock).toHaveBeenLastCalledWith("run_custom_workflow", {
      input: {
        domain: "finance",
        action_name: "expense.approve",
        target_entity: "inv_1",
        params: { amount: 100 },
        rules: [],
        requires_human_review: false
      }
    });

    await api.openuiCaseChat({
      conversationId: "conv_test_1",
      traceId: "tr_1",
      provider: "nvidia-nim",
      model: "meta/llama-3.1-8b-instruct",
      message: "Why was this held?"
    });
    expect(invokeMock).toHaveBeenLastCalledWith("openui_case_chat", {
      conversationId: "conv_test_1",
      traceId: "tr_1",
      provider: "nvidia-nim",
      model: "meta/llama-3.1-8b-instruct",
      message: "Why was this held?"
    });
  });
});
