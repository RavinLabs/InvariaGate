# Multi-Company Tenants and SaaS Connectors

This document covers two implemented modules that extend InvariaGate from a single-tenant sandbox into a realistic B2B multi-company control plane.

## Multi-Tenant Schema (ER Diagram)

```mermaid
erDiagram
    TENANTS ||--o{ CUSTOMERS : "owns (tenant_id)"
    TENANTS ||--o{ INVOICES : "scopes (tenant_id)"
    CUSTOMERS ||--o{ INVOICES : "billed"
    INVOICES ||--o| INVOICES : "duplicate_of"
    TENANTS {
        string id PK
        string name
        int auto_credit_cap_cents
        bool require_mfa_for_unlock
        int max_unlocks_24h
    }
    CUSTOMERS {
        string id PK
        string tenant_id FK
        string email
        bool mfa_enabled
        string identity_checksum
    }
    INVOICES {
        string id PK
        string tenant_id FK
        string customer_id FK
        int amount_cents
        string status
        string duplicate_of_invoice_id
    }
```

---

## 1. Multi-Company Tenant Database (`src-tauri/src/tenants.rs`)

Persisted in `tenants.db` under the app data directory with strict `tenant_id` scoping (leaving the original 20-scenario `db.rs` harness untouched).

### Tables

- **`tenants`:** `id`, `name`, `industry`, `plan`, `auto_credit_cap_cents`, `require_mfa_for_unlock`, `max_unlocks_24h`, `webhook_url`.
- **`customers`:** `id`, `tenant_id`, `email`, `full_name`, `tier`, `mfa_enabled`, `identity_checksum` (SHA-256), `risk_flag`.
- **`invoices`:** `id`, `tenant_id`, `customer_id`, `amount_cents`, `currency`, `status`, `payment_intent_id`, `duplicate_of_invoice_id`, `refunded_cents`.

### Seeded Realistic B2B Companies

| Tenant ID | Company | Industry | Auto-Credit Cap | MFA Required | Key Test Case |
| --- | --- | --- | --- | --- | --- |
| `finpay` | FinPay SaaS | Fintech | `$25` (`2500c`) | Yes | Duplicate invoice `inv_fp_1002` (of `inv_fp_1001`) |
| `cloudgrid` | CloudGrid Hosting | Cloud | `$50` (`5000c`) | Yes | Duplicate invoice `inv_cg_2002` (of `inv_cg_2001`) |
| `cartflow` | CartFlow Store | E-Commerce | `$250` (`25000c`) | No | High-value invoice `inv_cf_3002` (`$320`) |

### Per-Company Policy Evaluation & Cross-Tenant Isolation

`evaluate_tenant_credit_policy(conn, tenant_id, invoice_id, amount_cents)`:
- **`TENANT_ISOLATION_BLOCK`:** Hard-blocks any cross-tenant invoice access (for example, `finpay` querying `inv_cg_2002`).
- **`TENANT_CREDIT_CAP_EXCEEDED`:** Enforces each company's own cap (`$40` is blocked on FinPay's `$25` cap, allowed on CloudGrid's `$50` cap).
- **`TENANT_DUP_CHARGE_VERIFIED`:** Approves verified duplicate-charge refunds within cap and returns a SHA-256 `receipt_sha256`.

### Interfaces

- **HTTP:** `GET http://127.0.0.1:8787/api/v1/tenants`
- **Tauri IPC:** `list_tenants`, `get_tenant_snapshot(tenantId)`, `evaluate_tenant_credit_policy(tenantId, invoiceId, amountCents)`.

---

## 2. SaaS Connectors (`src-tauri/src/integrations.rs`)

Live HTTPS connector profiles for **Stripe**, **Zendesk**, and **Shopify** using the existing `reqwest` + `rustls-tls` client, persisted in `integrations.json` with masked secrets (`has_secret: boolean`):

| Kind | Real API Endpoint Verified | Returned Summary |
| --- | --- | --- |
| `stripe` | `GET https://api.stripe.com/v1/balance` (`Bearer`) | `livemode`, `available_currencies`, HTTP status, latency |
| `zendesk` | `GET https://<subdomain>.zendesk.com/api/v2/users/me.json` (`Basic` or `Bearer`) | authenticated `email`, `role`, HTTP status, latency |
| `shopify` | `GET https://<shop>.myshopify.com/admin/api/2024-10/shop.json` (`X-Shopify-Access-Token`) | `shop` name, `currency`, HTTP status, latency |

Managed inside **Settings -> Companies & SaaS** ([IntegrationsPanel.tsx](../../src/components/IntegrationsPanel.tsx)).

---

## Honest Scope Note on Native SQL Wire Drivers (`sqlx`)

Desktop builds continue to avoid bundling heavy native C/SQL wire drivers (`sqlx` for Postgres/MySQL). Local and external SQLite run direct `rusqlite`, Postgres/MySQL/MongoDB/Redis run live TCP reachability probes (`db_connectors.rs`), and external SaaS APIs (Stripe, Zendesk, Shopify, Supabase, PostgREST) run live HTTPS verification (`integrations.rs`, `rest_adapter.rs`, and `webhook.rs`).

---

## Unit Tests

Run `cargo test --manifest-path src-tauri/Cargo.toml --lib`:
- `tenants::tests::seeds_three_companies_and_isolates_snapshots`
- `tenants::tests::enforces_per_company_credit_caps_and_cross_tenant_block`
- `integrations::tests::saves_masks_and_lists_integrations`
- `integrations::tests::rejects_unknown_integration_kind`
