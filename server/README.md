# InvariaGate Multi-Tenant Server & Super Admin Portal

Zero-dependency **Node.js 22+/24+** VPS backend (built-in `node:sqlite`, `node:crypto`, `node:http`, `node:test`) ready for **PM2** — no Docker required.

## Features
- **Multi-Tenant Auth & Isolation:** `scrypt` password hashing, signed HS256 JWTs, instant suspend/delete enforcement, strict tenant isolation.
- **Real RFC 6238 TOTP (Google Authenticator):** `/v1/auth/totp/setup`, `/enable`, `/disable` (works with Google Authenticator, Authy, 1Password).
- **Email OTP:** `/v1/auth/otp/request` and `/v1/auth/otp/verify` (hashed, 10-min TTL). Reports `delivery: "not_configured"` honestly when no SMTP/Resend dispatcher is wired.
- **Immutable Profile Fields:** Users can edit `display_name`, `avatar_url`, and `diagnostics_opt_in`; `dob`, `organization`, `tenant_id`, and `role` are locked (`HTTP 400`).
- **Strict Allow-List Failure Reports:** `POST /v1/failure-reports` rejects any unknown or sensitive field (`email`, `prompt`, `api_key`, etc.) with `HTTP 400`.
- **Super Admin Portal (`/admin`):** Metadata only (`Suspend`, `Restore`, `GDPR Delete`), opt-in redacted failure reports, and admin audit log.

## Run Locally & Test
```bash
cd server
npm test
```

## Deploy with PM2 on `invertia.faimatrix.com` (No Docker)
```bash
export IG_JWT_SECRET="$(openssl rand -hex 32)"
export IG_SUPER_ADMIN_EMAIL="admin@invertia.faimatrix.com"
export IG_SUPER_ADMIN_PASSWORD="your-strong-password"
export RESEND_API_KEY="re_..."
export RESEND_FROM="InvariaGate <noreply@invertia.faimatrix.com>"
pm2 start ecosystem.config.cjs
```
Put Nginx / Caddy in front with HTTPS (TLS 1.3) for `https://invertia.faimatrix.com` pointing to `http://127.0.0.1:4200`. Make sure `invertia.faimatrix.com` (or `faimatrix.com`) is verified inside Resend so OTP emails deliver cleanly.
