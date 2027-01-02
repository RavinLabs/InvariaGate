import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  hashPassword,
  sha256,
  signJwt,
  verifyJwt,
  verifyPassword,
  verifyTotp,
} from "./crypto.mjs";
import { openDatabase } from "./db.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_HTML_PATH = path.resolve(__dirname, "../public/admin.html");
const DEFAULT_FROM_EMAIL = "InvariaGate <noreply@invertia.faimatrix.com>";

/** Load repo-root .env variables without overwriting explicit process.env values (never logs values). */
function loadDotEnvIfPresent() {
  const envPath = path.resolve(__dirname, "../../.env");
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

/** Real Resend API Email OTP dispatcher with branded FaiMatrix / InvariaGate HTML template. Never logs secrets or OTP codes. */
export async function sendResendOtpEmail({ email, code, apiKey, from }) {
  const digits = String(code).split("");
  const digitCells = digits
    .map(
      (d) =>
        `<td style="width:42px;height:52px;text-align:center;vertical-align:middle;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:26px;font-weight:700;color:#ffffff;background:#0f172a;border:1px solid #334155;border-radius:10px;">${d}</td>`
    )
    .join('<td style="width:8px;"></td>');

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>InvariaGate Verification Code</title></head>
<body style="margin:0;padding:0;background:#070b14;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#070b14;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#0c1322;border:1px solid #1e293b;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#22d3ee 0%,#6366f1 55%,#f97316 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 32px 18px 32px;border-bottom:1px solid #1e293b;">
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="width:40px;height:40px;border-radius:12px;background:#111c32;border:1px solid #22d3ee44;text-align:center;vertical-align:middle;">
                    <span style="font-size:18px;font-weight:800;color:#22d3ee;">IG</span>
                  </td>
                  <td style="padding-left:12px;">
                    <div style="font-size:17px;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">InvariaGate <span style="font-weight:500;color:#64748b;font-size:12px;">by FaiMatrix</span></div>
                    <div style="font-size:11px;color:#38bdf8;letter-spacing:0.12em;text-transform:uppercase;font-weight:600;margin-top:2px;">Zero-Trust Agent Control Plane</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 32px 28px 32px;">
              <h1 style="margin:0 0 10px;font-size:21px;font-weight:700;color:#f8fafc;">Your verification code</h1>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#94a3b8;">
                Use the one-time 6-digit code below to verify your sign-in on <strong style="color:#e2e8f0;">invertia.faimatrix.com</strong>.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 24px auto;">
                <tr>${digitCells}</tr>
              </table>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#111827;border:1px solid #1f2937;border-radius:12px;">
                <tr>
                  <td style="padding:12px 16px;font-size:12px;line-height:1.5;color:#94a3b8;">
                    <strong style="color:#f59e0b;">Security notice:</strong> This code expires in <strong style="color:#f8fafc;">10 minutes</strong>. Never share it with anyone. If you did not request this email, you can safely ignore it.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;background:#080d18;border-top:1px solid #1e293b;font-size:11px;color:#64748b;text-align:center;">
              Sent securely by <strong style="color:#94a3b8;">InvariaGate · FaiMatrix</strong> · <span style="color:#38bdf8;">invertia.faimatrix.com</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: from || DEFAULT_FROM_EMAIL,
      to: [email],
      subject: `Your InvariaGate verification code: ${code}`,
      text: `InvariaGate by FaiMatrix\n\nYour 6-digit verification code is: ${code}\n\nUse this code to verify your sign-in on invertia.faimatrix.com. It expires in 10 minutes.\n\nIf you did not request this, ignore this email.`,
      html,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Resend API HTTP ${res.status}: ${body.slice(0, 180)}`);
  }
  return true;
}

const ALLOWED_FAILURE_KEYS = new Set([
  "install_id",
  "app_version",
  "os",
  "runtime",
  "failed_step_tool",
  "status",
  "error_code",
  "policy_rule_id",
  "latency_ms",
  "timestamp_utc",
]);

function sanitizeCode(raw) {
  const cleaned = String(raw || "")
    .replace(/[^a-zA-Z0-9_.\-]/g, "")
    .slice(0, 64);
  return cleaned || "UNKNOWN";
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  });
  res.end(body);
}

function readJson(req, maxBytes = 65_536) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

function publicProfile(user, tenant) {
  return {
    id: user.id,
    tenant_id: user.tenant_id,
    email: user.email,
    display_name: user.display_name,
    dob: user.dob,
    avatar_url: user.avatar_url,
    role: user.role,
    totp_enabled: Boolean(user.totp_enabled),
    diagnostics_opt_in: Boolean(user.diagnostics_opt_in),
    created_at: user.created_at,
    last_login_at: user.last_login_at,
    organization: {
      name: tenant.name,
      account_type: tenant.account_type,
      use_case: tenant.use_case,
      status: tenant.status,
    },
  };
}

/**
 * Create the multi-tenant InvariaGate server instance.
 * Exported so integration tests can spin it up on an ephemeral port with :memory: SQLite.
 */
export function createApp({
  dbPath = process.env.IG_DB_PATH || path.resolve(__dirname, "../data/invariagate-server.db"),
  jwtSecret = process.env.IG_JWT_SECRET || crypto.randomBytes(32).toString("hex"),
  superAdminEmail = process.env.IG_SUPER_ADMIN_EMAIL || "",
  superAdminPassword = process.env.IG_SUPER_ADMIN_PASSWORD || "",
  onOtpDispatch = null,
} = {}) {
  const db = openDatabase(dbPath);

  // Optionally bootstrap Super Admin ONLY from explicit environment variables (never hardcoded!)
  if (superAdminEmail && superAdminPassword) {
    const emailNorm = superAdminEmail.trim().toLowerCase();
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(emailNorm);
    if (!existing) {
      const now = new Date().toISOString();
      const tenantId = `org_admin_${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        "INSERT INTO tenants (id, name, account_type, use_case, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)"
      ).run(tenantId, "InvariaGate Platform", "organization", "super_admin", now);
      db.prepare(
        `INSERT INTO users (id, tenant_id, email, display_name, role, password_hash, diagnostics_opt_in, created_at)
         VALUES (?, ?, ?, 'Super Admin', 'super_admin', ?, 0, ?)`
      ).run(`usr_${crypto.randomUUID().slice(0, 12)}`, tenantId, emailNorm, hashPassword(superAdminPassword), now);
    }
  }

  function authClaims(req) {
    const hdr = req.headers.authorization || "";
    const match = hdr.match(/^Bearer\s+(.+)$/i);
    if (!match) return null;
    const claims = verifyJwt(match[1], jwtSecret);
    if (!claims) return null;
    // Always re-check live tenant/user existence & active status so suspend/delete take effect instantly!
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(claims.sub);
    if (!user) return null;
    const tenant = db.prepare("SELECT * FROM tenants WHERE id = ?").get(user.tenant_id);
    if (!tenant || tenant.status !== "active") return null;
    return { claims, user, tenant };
  }

  function auditAdmin(adminUserId, action, targetTenantId, detail = "") {
    db.prepare(
      "INSERT INTO admin_audit_log (id, admin_user_id, action, target_tenant_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(`aud_${crypto.randomUUID().slice(0, 12)}`, adminUserId, action, targetTenantId, detail, new Date().toISOString());
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const p = url.pathname;
    const method = req.method || "GET";

    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      });
      return res.end();
    }

    try {
      if (method === "GET" && p === "/health") {
        return sendJson(res, 200, { status: "ok", service: "invariagate-server" });
      }

      if (method === "GET" && p === "/admin") {
        if (!fs.existsSync(ADMIN_HTML_PATH)) {
          return sendJson(res, 404, { error: "Admin portal HTML not found." });
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(fs.readFileSync(ADMIN_HTML_PATH, "utf8"));
      }

      // ---- AUTH: REGISTER (creates isolated tenant + owner user) ----
      if (method === "POST" && p === "/v1/auth/register") {
        const body = await readJson(req);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const displayName = String(body.display_name || "").trim();
        const accountType = body.account_type === "organization" ? "organization" : "personal";
        const orgName = String(body.organization_name || displayName || "Personal Workspace").trim();
        const useCase = String(body.use_case || "").trim().slice(0, 200);
        const dob = body.dob ? String(body.dob).trim().slice(0, 32) : null;
        const optIn = Boolean(body.diagnostics_opt_in);

        if (!email || !email.includes("@")) {
          return sendJson(res, 400, { error: "Valid email is required." });
        }
        if (password.length < 8) {
          return sendJson(res, 400, { error: "Password must be at least 8 characters." });
        }
        if (!displayName) {
          return sendJson(res, 400, { error: "display_name is required." });
        }
        const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
        if (exists) {
          return sendJson(res, 409, { error: "Email is already registered." });
        }

        const now = new Date().toISOString();
        const tenantId = `org_${crypto.randomUUID().slice(0, 12)}`;
        const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;

        db.prepare(
          "INSERT INTO tenants (id, name, account_type, use_case, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)"
        ).run(tenantId, orgName, accountType, useCase, now);

        db.prepare(
          `INSERT INTO users (id, tenant_id, email, display_name, dob, role, password_hash, diagnostics_opt_in, created_at, last_login_at)
           VALUES (?, ?, ?, ?, ?, 'owner', ?, ?, ?, ?)`
        ).run(userId, tenantId, email, displayName, dob, hashPassword(password), optIn ? 1 : 0, now, now);

        const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
        const tenant = db.prepare("SELECT * FROM tenants WHERE id = ?").get(tenantId);
        const token = signJwt({ sub: userId, tenant_id: tenantId, role: "owner" }, jwtSecret, 3600);
        return sendJson(res, 201, { token, profile: publicProfile(user, tenant) });
      }

      // ---- AUTH: LOGIN (password + optional TOTP 2FA + suspended check) ----
      if (method === "POST" && p === "/v1/auth/login") {
        const body = await readJson(req);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const totpCode = body.totp_code ? String(body.totp_code).trim() : "";

        const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
        if (!user || !verifyPassword(password, user.password_hash)) {
          return sendJson(res, 401, { error: "Invalid email or password." });
        }
        const tenant = db.prepare("SELECT * FROM tenants WHERE id = ?").get(user.tenant_id);
        if (!tenant || tenant.status !== "active") {
          return sendJson(res, 403, { error: "Account is suspended." });
        }
        if (user.totp_enabled) {
          if (!totpCode) {
            return sendJson(res, 401, { error: "TOTP code required.", totp_required: true });
          }
          if (!verifyTotp(user.totp_secret, totpCode)) {
            return sendJson(res, 401, { error: "Invalid 6-digit authenticator code." });
          }
        }

        const now = new Date().toISOString();
        db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now, user.id);
        user.last_login_at = now;
        const token = signJwt({ sub: user.id, tenant_id: user.tenant_id, role: user.role }, jwtSecret, 3600);
        return sendJson(res, 200, { token, profile: publicProfile(user, tenant) });
      }

      // ---- AUTH: EMAIL OTP (hashed, 10-min expiry; honest delivery status) ----
      if (method === "POST" && p === "/v1/auth/otp/request") {
        const body = await readJson(req);
        const email = String(body.email || "").trim().toLowerCase();
        if (!email || !email.includes("@")) {
          return sendJson(res, 400, { error: "Valid email is required." });
        }
        const code = String(crypto.randomInt(100_000, 1_000_000));
        const expiresAt = Date.now() + 10 * 60 * 1000;
        db.prepare("INSERT INTO otp_codes (id, email, code_hash, expires_at, used) VALUES (?, ?, ?, ?, 0)").run(
          `otp_${crypto.randomUUID().slice(0, 12)}`,
          email,
          sha256(code),
          expiresAt
        );
        if (typeof onOtpDispatch === "function") {
          await onOtpDispatch({ email, code });
          return sendJson(res, 200, { ok: true, delivery: "dispatched" });
        }
        return sendJson(res, 200, {
          ok: true,
          delivery: "not_configured",
          note: "Configure SMTP / Resend on the VPS to email OTP codes to users.",
        });
      }

      if (method === "POST" && p === "/v1/auth/otp/verify") {
        const body = await readJson(req);
        const email = String(body.email || "").trim().toLowerCase();
        const code = String(body.code || "").trim();
        const row = db
          .prepare("SELECT * FROM otp_codes WHERE email = ? AND used = 0 ORDER BY expires_at DESC LIMIT 1")
          .get(email);
        if (!row || row.expires_at < Date.now() || row.code_hash !== sha256(code)) {
          return sendJson(res, 401, { error: "Invalid or expired OTP code." });
        }
        db.prepare("UPDATE otp_codes SET used = 1 WHERE id = ?").run(row.id);
        const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
        if (!user) {
          return sendJson(res, 200, { ok: true, verified: true, registered: false });
        }
        const tenant = db.prepare("SELECT * FROM tenants WHERE id = ?").get(user.tenant_id);
        if (!tenant || tenant.status !== "active") {
          return sendJson(res, 403, { error: "Account is suspended." });
        }
        const token = signJwt({ sub: user.id, tenant_id: user.tenant_id, role: user.role }, jwtSecret, 3600);
        return sendJson(res, 200, { ok: true, verified: true, registered: true, token, profile: publicProfile(user, tenant) });
      }

      // ---- PROFILE (scoped strictly to authenticated user; dob & organization IMMUTABLE) ----
      if (method === "GET" && p === "/v1/profile") {
        const auth = authClaims(req);
        if (!auth) return sendJson(res, 401, { error: "Unauthorized." });
        return sendJson(res, 200, { profile: publicProfile(auth.user, auth.tenant) });
      }

      if (method === "PATCH" && p === "/v1/profile") {
        const auth = authClaims(req);
        if (!auth) return sendJson(res, 401, { error: "Unauthorized." });
        const body = await readJson(req);
        if ("dob" in body || "organization" in body || "organization_name" in body || "tenant_id" in body || "role" in body) {
          return sendJson(res, 400, {
            error: "dob, organization, tenant_id, and role are locked and cannot be modified.",
          });
        }
        const nextName =
          body.display_name !== undefined
            ? String(body.display_name).trim().slice(0, 100)
            : auth.user.display_name;
        const nextAvatar =
          body.avatar_url !== undefined
            ? String(body.avatar_url || "").trim().slice(0, 500) || null
            : auth.user.avatar_url;
        const nextOptIn =
          body.diagnostics_opt_in !== undefined
            ? body.diagnostics_opt_in
              ? 1
              : 0
            : auth.user.diagnostics_opt_in;
        if (!nextName) return sendJson(res, 400, { error: "display_name cannot be empty." });

        db.prepare(
          "UPDATE users SET display_name = ?, avatar_url = ?, diagnostics_opt_in = ? WHERE id = ?"
        ).run(nextName, nextAvatar, nextOptIn, auth.user.id);
        const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(auth.user.id);
        return sendJson(res, 200, { profile: publicProfile(updated, auth.tenant) });
      }

      // ---- REAL RFC 6238 GOOGLE AUTHENTICATOR (TOTP) 2FA ----
      if (method === "POST" && p === "/v1/auth/totp/setup") {
        const auth = authClaims(req);
        if (!auth) return sendJson(res, 401, { error: "Unauthorized." });
        const secret = generateTotpSecret();
        db.prepare("UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?").run(secret, auth.user.id);
        return sendJson(res, 200, {
          secret,
          otpauth_uri: buildOtpAuthUri({ secret, account: auth.user.email }),
        });
      }

      if (method === "POST" && p === "/v1/auth/totp/enable") {
        const auth = authClaims(req);
        if (!auth) return sendJson(res, 401, { error: "Unauthorized." });
        const body = await readJson(req);
        if (!auth.user.totp_secret) {
          return sendJson(res, 400, { error: "Run /v1/auth/totp/setup first." });
        }
        if (!verifyTotp(auth.user.totp_secret, body.code)) {
          return sendJson(res, 400, { error: "Invalid 6-digit authenticator code." });
        }
        db.prepare("UPDATE users SET totp_enabled = 1 WHERE id = ?").run(auth.user.id);
        return sendJson(res, 200, { ok: true, totp_enabled: true });
      }

      if (method === "POST" && p === "/v1/auth/totp/disable") {
        const auth = authClaims(req);
        if (!auth) return sendJson(res, 401, { error: "Unauthorized." });
        db.prepare("UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?").run(auth.user.id);
        return sendJson(res, 200, { ok: true, totp_enabled: false });
      }

      // ---- STRICT ALLOW-LIST OPT-IN FAILURE REPORT ENDPOINT ----
      if (method === "POST" && p === "/v1/failure-reports") {
        const body = await readJson(req);
        for (const key of Object.keys(body)) {
          if (!ALLOWED_FAILURE_KEYS.has(key)) {
            return sendJson(res, 400, {
              error: `Forbidden or unknown field rejected: ${key}. Only redacted failure metadata is accepted.`,
            });
          }
        }
        const auth = authClaims(req);
        const id = `rep_${crypto.randomUUID().slice(0, 12)}`;
        db.prepare(
          `INSERT INTO failure_reports
           (id, tenant_id, install_id, app_version, os, runtime, failed_step_tool, status, error_code, policy_rule_id, latency_ms, timestamp_utc)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          auth ? auth.tenant.id : null,
          sanitizeCode(body.install_id),
          sanitizeCode(body.app_version),
          sanitizeCode(body.os),
          sanitizeCode(body.runtime),
          sanitizeCode(body.failed_step_tool),
          sanitizeCode(body.status),
          sanitizeCode(body.error_code),
          body.policy_rule_id ? sanitizeCode(body.policy_rule_id) : null,
          Number.isFinite(Number(body.latency_ms)) ? Math.max(0, Math.floor(Number(body.latency_ms))) : 0,
          new Date().toISOString()
        );
        return sendJson(res, 201, { ok: true, id });
      }

      // ---- SUPER ADMIN ROUTES (metadata & opt-in failure reports ONLY — zero tenant business data!) ----
      if (p.startsWith("/v1/admin/")) {
        const auth = authClaims(req);
        if (!auth) return sendJson(res, 401, { error: "Unauthorized." });
        if (auth.user.role !== "super_admin") {
          return sendJson(res, 403, { error: "Super Admin access required." });
        }

        if (method === "GET" && p === "/v1/admin/tenants") {
          const rows = db
            .prepare(
              `SELECT t.id, t.name, t.account_type, t.use_case, t.status, t.created_at,
                      u.email AS owner_email, u.last_login_at, u.diagnostics_opt_in, u.totp_enabled
               FROM tenants t
               LEFT JOIN users u ON u.tenant_id = t.id AND u.role = 'owner'
               WHERE t.use_case != 'super_admin'
               ORDER BY t.created_at DESC`
            )
            .all();
          return sendJson(res, 200, { tenants: rows });
        }

        const suspendMatch = p.match(/^\/v1\/admin\/tenants\/([^/]+)\/(suspend|restore)$/);
        if (method === "POST" && suspendMatch) {
          const [, tenantId, action] = suspendMatch;
          const nextStatus = action === "suspend" ? "suspended" : "active";
          const info = db.prepare("UPDATE tenants SET status = ? WHERE id = ? AND use_case != 'super_admin'").run(nextStatus, tenantId);
          if (info.changes === 0) return sendJson(res, 404, { error: "Tenant not found." });
          auditAdmin(auth.user.id, action, tenantId, `status=${nextStatus}`);
          return sendJson(res, 200, { ok: true, tenant_id: tenantId, status: nextStatus });
        }

        const delMatch = p.match(/^\/v1\/admin\/tenants\/([^/]+)$/);
        if (method === "DELETE" && delMatch) {
          const tenantId = delMatch[1];
          const info = db.prepare("DELETE FROM tenants WHERE id = ? AND use_case != 'super_admin'").run(tenantId);
          if (info.changes === 0) return sendJson(res, 404, { error: "Tenant not found." });
          auditAdmin(auth.user.id, "gdpr_delete", tenantId, "cascading tenant erasure");
          return sendJson(res, 200, { ok: true, deleted: tenantId });
        }

        if (method === "GET" && p === "/v1/admin/failure-reports") {
          const rows = db
            .prepare("SELECT * FROM failure_reports ORDER BY timestamp_utc DESC LIMIT 200")
            .all();
          return sendJson(res, 200, { reports: rows });
        }

        if (method === "GET" && p === "/v1/admin/audit") {
          const rows = db
            .prepare("SELECT * FROM admin_audit_log ORDER BY created_at DESC LIMIT 100")
            .all();
          return sendJson(res, 200, { audit: rows });
        }
      }

      return sendJson(res, 404, { error: "Not found." });
    } catch (err) {
      if (err?.message === "BODY_TOO_LARGE") return sendJson(res, 413, { error: "Payload too large." });
      if (err?.message === "INVALID_JSON") return sendJson(res, 400, { error: "Invalid JSON body." });
      return sendJson(res, 500, { error: "Internal server error." });
    }
  });

  return { server, db };
}

// Start directly when invoked via `node src/index.mjs`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  loadDotEnvIfPresent();
  const port = Number(process.env.PORT || 4200);
  const host = process.env.HOST || "127.0.0.1";
  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  const resendFrom = (process.env.RESEND_FROM || DEFAULT_FROM_EMAIL).trim();
  const { server } = createApp({
    onOtpDispatch: resendKey
      ? async ({ email, code }) => sendResendOtpEmail({ email, code, apiKey: resendKey, from: resendFrom })
      : null,
  });
  server.listen(port, host, () => {
    console.log(
      `InvariaGate Server listening on http://${host}:${port} (admin: /admin, health: /health, resend_otp: ${resendKey ? "configured" : "not_configured"})`
    );
  });
}
