import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/index.mjs";
import { computeTotp } from "../src/crypto.mjs";

async function startTestServer(extra = {}) {
  let lastOtp = null;
  const { server, db } = createApp({
    dbPath: ":memory:",
    jwtSecret: "test-secret-key-for-unit-tests-only-32bytes",
    superAdminEmail: "admin@invariagate.test",
    superAdminPassword: "AdminStrongPassword!99",
    onOtpDispatch: async ({ code }) => {
      lastOtp = code;
    },
    ...extra,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const req = async (path, { method = "GET", body, token } = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  };
  return { server, db, req, getLastOtp: () => lastOtp };
}

test("multi-tenant isolation, immutable profile fields, and super admin RBAC", async (t) => {
  const { server, req } = await startTestServer();
  t.after(() => server.close());

  // Register Tenant A & Tenant B
  const a = await req("/v1/auth/register", {
    method: "POST",
    body: {
      email: "alice@alpha.test",
      password: "PasswordA!123",
      display_name: "Alice Alpha",
      account_type: "organization",
      organization_name: "Alpha Corp",
      dob: "1995-04-12",
      diagnostics_opt_in: true,
    },
  });
  assert.equal(a.status, 201);
  assert.equal(a.data.profile.organization.name, "Alpha Corp");

  const b = await req("/v1/auth/register", {
    method: "POST",
    body: {
      email: "bob@beta.test",
      password: "PasswordB!123",
      display_name: "Bob Beta",
      account_type: "personal",
      dob: "1992-08-20",
    },
  });
  assert.equal(b.status, 201);
  assert.notEqual(a.data.profile.tenant_id, b.data.profile.tenant_id);

  // Tenant A cannot access Super Admin routes
  const denied = await req("/v1/admin/tenants", { token: a.data.token });
  assert.equal(denied.status, 403);

  // Profile: display_name editable, dob & organization locked
  const badPatch = await req("/v1/profile", {
    method: "PATCH",
    token: a.data.token,
    body: { dob: "2000-01-01" },
  });
  assert.equal(badPatch.status, 400);

  const okPatch = await req("/v1/profile", {
    method: "PATCH",
    token: a.data.token,
    body: { display_name: "Alice Updated" },
  });
  assert.equal(okPatch.status, 200);
  assert.equal(okPatch.data.profile.display_name, "Alice Updated");
  assert.equal(okPatch.data.profile.dob, "1995-04-12");

  // Super Admin login, suspend Tenant B, confirm login blocked, then GDPR delete
  const adminLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { email: "admin@invariagate.test", password: "AdminStrongPassword!99" },
  });
  assert.equal(adminLogin.status, 200);

  const suspend = await req(`/v1/admin/tenants/${b.data.profile.tenant_id}/suspend`, {
    method: "POST",
    token: adminLogin.data.token,
  });
  assert.equal(suspend.status, 200);

  const bobLogin = await req("/v1/auth/login", {
    method: "POST",
    body: { email: "bob@beta.test", password: "PasswordB!123" },
  });
  assert.equal(bobLogin.status, 403);

  const bobProfile = await req("/v1/profile", { token: b.data.token });
  assert.equal(bobProfile.status, 401);

  const del = await req(`/v1/admin/tenants/${b.data.profile.tenant_id}`, {
    method: "DELETE",
    token: adminLogin.data.token,
  });
  assert.equal(del.status, 200);
});

test("real RFC 6238 TOTP (Google Authenticator) 2FA and OTP flow", async (t) => {
  const { server, req, getLastOtp } = await startTestServer();
  t.after(() => server.close());

  const reg = await req("/v1/auth/register", {
    method: "POST",
    body: { email: "totp@alpha.test", password: "PasswordT!123", display_name: "Totp User" },
  });
  assert.equal(reg.status, 201);

  const setup = await req("/v1/auth/totp/setup", { method: "POST", token: reg.data.token });
  assert.equal(setup.status, 200);
  assert.ok(setup.data.otpauth_uri.startsWith("otpauth://totp/"));

  const code = computeTotp(setup.data.secret, Math.floor(Date.now() / 30_000));
  const enable = await req("/v1/auth/totp/enable", {
    method: "POST",
    token: reg.data.token,
    body: { code },
  });
  assert.equal(enable.status, 200);

  // Login without TOTP fails
  const fail = await req("/v1/auth/login", {
    method: "POST",
    body: { email: "totp@alpha.test", password: "PasswordT!123" },
  });
  assert.equal(fail.status, 401);
  assert.equal(fail.data.totp_required, true);

  // Login with real TOTP passes
  const pass = await req("/v1/auth/login", {
    method: "POST",
    body: { email: "totp@alpha.test", password: "PasswordT!123", totp_code: code },
  });
  assert.equal(pass.status, 200);

  // OTP request & verify
  const otpReq = await req("/v1/auth/otp/request", {
    method: "POST",
    body: { email: "totp@alpha.test" },
  });
  assert.equal(otpReq.status, 200);
  const otpVerify = await req("/v1/auth/otp/verify", {
    method: "POST",
    body: { email: "totp@alpha.test", code: getLastOtp() },
  });
  assert.equal(otpVerify.status, 200);
  assert.equal(otpVerify.data.verified, true);
});

test("failure-reports endpoint enforces strict allow-list and rejects PII", async (t) => {
  const { server, req } = await startTestServer();
  t.after(() => server.close());

  const bad = await req("/v1/failure-reports", {
    method: "POST",
    body: {
      install_id: "inst_1",
      app_version: "0.15.0",
      email: "leak@customer.com",
    },
  });
  assert.equal(bad.status, 400);

  const ok = await req("/v1/failure-reports", {
    method: "POST",
    body: {
      install_id: "inst_12345",
      app_version: "0.15.0",
      os: "windows",
      runtime: "omega",
      failed_step_tool: "omega.approval",
      status: "waiting",
      error_code: "WAITING",
      policy_rule_id: "POL-CREDIT-CAP",
      latency_ms: 412,
      timestamp_utc: new Date().toISOString(),
    },
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.ok, true);
});
