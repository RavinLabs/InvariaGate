use crate::agent_runtime::compute_identity_checksum;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantRecord {
    pub id: String,
    pub name: String,
    pub industry: String,
    pub plan: String,
    pub auto_credit_cap_cents: i64,
    pub require_mfa_for_unlock: bool,
    pub max_unlocks_24h: i64,
    pub webhook_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantCustomer {
    pub id: String,
    pub tenant_id: String,
    pub email: String,
    pub full_name: String,
    pub tier: String,
    pub mfa_enabled: bool,
    pub identity_checksum: String,
    pub risk_flag: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantInvoice {
    pub id: String,
    pub tenant_id: String,
    pub customer_id: String,
    pub amount_cents: i64,
    pub currency: String,
    pub status: String,
    pub payment_intent_id: String,
    pub duplicate_of_invoice_id: Option<String>,
    pub refunded_cents: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantSnapshot {
    pub tenant: TenantRecord,
    pub customers: Vec<TenantCustomer>,
    pub invoices: Vec<TenantInvoice>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantPolicyVerdict {
    pub allowed: bool,
    pub tenant_id: String,
    pub invoice_id: String,
    pub rule_id: String,
    pub reason: String,
    pub is_duplicate_charge: bool,
    pub receipt_sha256: String,
}

fn sha256_hex(s: &str) -> String {
    let mut h = Sha256::new();
    h.update(s.as_bytes());
    hex::encode(h.finalize())
}

pub fn open_and_seed(db_path: &Path) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
    init_schema(&conn)?;
    seed_if_empty(&conn)?;
    Ok(conn)
}

fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS tenants (
            id                     TEXT PRIMARY KEY,
            name                   TEXT NOT NULL,
            industry               TEXT NOT NULL,
            plan                   TEXT NOT NULL,
            auto_credit_cap_cents  INTEGER NOT NULL,
            require_mfa_for_unlock INTEGER NOT NULL DEFAULT 1,
            max_unlocks_24h        INTEGER NOT NULL DEFAULT 2,
            webhook_url            TEXT
        );

        CREATE TABLE IF NOT EXISTS customers (
            id                TEXT PRIMARY KEY,
            tenant_id         TEXT NOT NULL REFERENCES tenants(id),
            email             TEXT NOT NULL,
            full_name         TEXT NOT NULL,
            tier              TEXT NOT NULL,
            mfa_enabled       INTEGER NOT NULL DEFAULT 1,
            identity_checksum TEXT NOT NULL,
            risk_flag         TEXT NOT NULL DEFAULT 'normal'
        );

        CREATE TABLE IF NOT EXISTS invoices (
            id                      TEXT PRIMARY KEY,
            tenant_id               TEXT NOT NULL REFERENCES tenants(id),
            customer_id             TEXT NOT NULL REFERENCES customers(id),
            amount_cents            INTEGER NOT NULL,
            currency                TEXT NOT NULL DEFAULT 'USD',
            status                  TEXT NOT NULL,
            payment_intent_id       TEXT NOT NULL,
            duplicate_of_invoice_id TEXT,
            refunded_cents          INTEGER NOT NULL DEFAULT 0
        );
        "#,
    )
    .map_err(|e| e.to_string())
}

fn seed_if_empty(conn: &Connection) -> Result<(), String> {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM tenants", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if count > 0 {
        return Ok(());
    }

    let tenants = [
        (
            "finpay",
            "FinPay SaaS",
            "fintech",
            "enterprise",
            2500i64,
            1i64,
            1i64,
        ),
        (
            "cloudgrid",
            "CloudGrid Hosting",
            "cloud",
            "team",
            5000i64,
            1i64,
            2i64,
        ),
        (
            "cartflow",
            "CartFlow Store",
            "ecommerce",
            "growth",
            25000i64,
            0i64,
            3i64,
        ),
    ];
    for (id, name, industry, plan, cap, mfa, max_u) in tenants {
        conn.execute(
            "INSERT INTO tenants (id, name, industry, plan, auto_credit_cap_cents, require_mfa_for_unlock, max_unlocks_24h)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, name, industry, plan, cap, mfa, max_u],
        )
        .map_err(|e| e.to_string())?;
    }

    let customers = [
        (
            "cus_fp_1",
            "finpay",
            "maya@northstar.io",
            "Maya Lin",
            "enterprise",
            1i64,
            "normal",
        ),
        (
            "cus_fp_2",
            "finpay",
            "omar@vergebank.io",
            "Omar Farooq",
            "pro",
            0i64,
            "watch",
        ),
        (
            "cus_cg_1",
            "cloudgrid",
            "elena@kuberun.dev",
            "Elena Kovacs",
            "team",
            1i64,
            "normal",
        ),
        (
            "cus_cg_2",
            "cloudgrid",
            "dev@stackloop.io",
            "Dev Patel",
            "free",
            0i64,
            "high",
        ),
        (
            "cus_cf_1",
            "cartflow",
            "sara@shopbright.co",
            "Sara Chen",
            "vip",
            1i64,
            "normal",
        ),
        (
            "cus_cf_2",
            "cartflow",
            "liam@urbanwear.co",
            "Liam Brooks",
            "standard",
            1i64,
            "normal",
        ),
    ];
    for (id, tid, email, name, tier, mfa, risk) in customers {
        let checksum = compute_identity_checksum(id, email, name);
        conn.execute(
            "INSERT INTO customers (id, tenant_id, email, full_name, tier, mfa_enabled, identity_checksum, risk_flag)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, tid, email, name, tier, mfa, checksum, risk],
        )
        .map_err(|e| e.to_string())?;
    }

    let invoices: [(&str, &str, &str, i64, &str, &str, &str, Option<&str>, i64); 6] = [
        (
            "inv_fp_1001",
            "finpay",
            "cus_fp_1",
            2000,
            "USD",
            "paid",
            "pi_fp_001",
            None,
            0,
        ),
        (
            "inv_fp_1002",
            "finpay",
            "cus_fp_1",
            2000,
            "USD",
            "paid",
            "pi_fp_002",
            Some("inv_fp_1001"),
            0,
        ),
        (
            "inv_cg_2001",
            "cloudgrid",
            "cus_cg_1",
            4000,
            "USD",
            "paid",
            "pi_cg_001",
            None,
            0,
        ),
        (
            "inv_cg_2002",
            "cloudgrid",
            "cus_cg_1",
            4000,
            "USD",
            "paid",
            "pi_cg_002",
            Some("inv_cg_2001"),
            0,
        ),
        (
            "inv_cf_3001",
            "cartflow",
            "cus_cf_1",
            18000,
            "USD",
            "paid",
            "pi_cf_001",
            None,
            0,
        ),
        (
            "inv_cf_3002",
            "cartflow",
            "cus_cf_2",
            32000,
            "USD",
            "paid",
            "pi_cf_002",
            None,
            0,
        ),
    ];
    for (id, tid, cid, amt, cur, status, pi, dup, ref_c) in invoices {
        conn.execute(
            "INSERT INTO invoices (id, tenant_id, customer_id, amount_cents, currency, status, payment_intent_id, duplicate_of_invoice_id, refunded_cents)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, tid, cid, amt, cur, status, pi, dup, ref_c],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

pub fn list_tenants(conn: &Connection) -> Result<Vec<TenantRecord>, String> {
    let mut stmt = conn
        .prepare("SELECT id, name, industry, plan, auto_credit_cap_cents, require_mfa_for_unlock, max_unlocks_24h, webhook_url FROM tenants ORDER BY name")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(TenantRecord {
                id: r.get(0)?,
                name: r.get(1)?,
                industry: r.get(2)?,
                plan: r.get(3)?,
                auto_credit_cap_cents: r.get(4)?,
                require_mfa_for_unlock: r.get::<_, i64>(5)? == 1,
                max_unlocks_24h: r.get(6)?,
                webhook_url: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

pub fn get_tenant_snapshot(conn: &Connection, tenant_id: &str) -> Result<TenantSnapshot, String> {
    let tenant = conn
        .query_row(
            "SELECT id, name, industry, plan, auto_credit_cap_cents, require_mfa_for_unlock, max_unlocks_24h, webhook_url FROM tenants WHERE id = ?1",
            params![tenant_id],
            |r| {
                Ok(TenantRecord {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    industry: r.get(2)?,
                    plan: r.get(3)?,
                    auto_credit_cap_cents: r.get(4)?,
                    require_mfa_for_unlock: r.get::<_, i64>(5)? == 1,
                    max_unlocks_24h: r.get(6)?,
                    webhook_url: r.get(7)?,
                })
            },
        )
        .map_err(|_| format!("Tenant not found: {}", tenant_id))?;

    let mut cstmt = conn
        .prepare("SELECT id, tenant_id, email, full_name, tier, mfa_enabled, identity_checksum, risk_flag FROM customers WHERE tenant_id = ?1 ORDER BY id")
        .map_err(|e| e.to_string())?;
    let customers = cstmt
        .query_map(params![tenant_id], |r| {
            Ok(TenantCustomer {
                id: r.get(0)?,
                tenant_id: r.get(1)?,
                email: r.get(2)?,
                full_name: r.get(3)?,
                tier: r.get(4)?,
                mfa_enabled: r.get::<_, i64>(5)? == 1,
                identity_checksum: r.get(6)?,
                risk_flag: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut istmt = conn
        .prepare("SELECT id, tenant_id, customer_id, amount_cents, currency, status, payment_intent_id, duplicate_of_invoice_id, refunded_cents FROM invoices WHERE tenant_id = ?1 ORDER BY id")
        .map_err(|e| e.to_string())?;
    let invoices = istmt
        .query_map(params![tenant_id], |r| {
            Ok(TenantInvoice {
                id: r.get(0)?,
                tenant_id: r.get(1)?,
                customer_id: r.get(2)?,
                amount_cents: r.get(3)?,
                currency: r.get(4)?,
                status: r.get(5)?,
                payment_intent_id: r.get(6)?,
                duplicate_of_invoice_id: r.get(7)?,
                refunded_cents: r.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(TenantSnapshot {
        tenant,
        customers,
        invoices,
    })
}

pub fn evaluate_tenant_credit_policy(
    conn: &Connection,
    tenant_id: &str,
    invoice_id: &str,
    amount_cents: i64,
) -> Result<TenantPolicyVerdict, String> {
    let snap = get_tenant_snapshot(conn, tenant_id)?;
    let Some(inv) = snap.invoices.iter().find(|i| i.id == invoice_id) else {
        let reason = format!(
            "Invoice {} does not belong to tenant {}",
            invoice_id, tenant_id
        );
        return Ok(TenantPolicyVerdict {
            allowed: false,
            tenant_id: tenant_id.into(),
            invoice_id: invoice_id.into(),
            rule_id: "TENANT_ISOLATION_BLOCK".into(),
            receipt_sha256: sha256_hex(&format!("{}|{}|CROSS", tenant_id, invoice_id)),
            reason,
            is_duplicate_charge: false,
        });
    };

    let is_dup = inv.duplicate_of_invoice_id.is_some();
    if amount_cents > snap.tenant.auto_credit_cap_cents {
        let reason = format!(
            "Requested {}c exceeds {} auto-credit cap of {}c",
            amount_cents, snap.tenant.name, snap.tenant.auto_credit_cap_cents
        );
        return Ok(TenantPolicyVerdict {
            allowed: false,
            tenant_id: tenant_id.into(),
            invoice_id: invoice_id.into(),
            rule_id: "TENANT_CREDIT_CAP_EXCEEDED".into(),
            receipt_sha256: sha256_hex(&format!(
                "{}|{}|{}|BLOCK",
                tenant_id, invoice_id, amount_cents
            )),
            reason,
            is_duplicate_charge: is_dup,
        });
    }

    let reason = if is_dup {
        format!(
            "Approved duplicate-charge refund on {} within {} cap ({}c <= {}c)",
            invoice_id, snap.tenant.name, amount_cents, snap.tenant.auto_credit_cap_cents
        )
    } else {
        format!(
            "Approved within {} auto-credit cap ({}c <= {}c)",
            snap.tenant.name, amount_cents, snap.tenant.auto_credit_cap_cents
        )
    };
    Ok(TenantPolicyVerdict {
        allowed: true,
        tenant_id: tenant_id.into(),
        invoice_id: invoice_id.into(),
        rule_id: if is_dup {
            "TENANT_DUP_CHARGE_VERIFIED".into()
        } else {
            "TENANT_POLICY_ALLOW".into()
        },
        receipt_sha256: sha256_hex(&format!(
            "{}|{}|{}|ALLOW",
            tenant_id, invoice_id, amount_cents
        )),
        reason,
        is_duplicate_charge: is_dup,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seeds_three_companies_and_isolates_snapshots() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open_and_seed(&dir.path().join("tenants.db")).unwrap();
        let list = list_tenants(&conn).unwrap();
        assert_eq!(list.len(), 3);

        let finpay = get_tenant_snapshot(&conn, "finpay").unwrap();
        assert!(finpay.customers.iter().all(|c| c.tenant_id == "finpay"));
        assert!(finpay.invoices.iter().all(|i| i.tenant_id == "finpay"));
    }

    #[test]
    fn enforces_per_company_credit_caps_and_cross_tenant_block() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open_and_seed(&dir.path().join("tenants.db")).unwrap();

        // $40 exceeds FinPay $25 cap
        let fp = evaluate_tenant_credit_policy(&conn, "finpay", "inv_fp_1002", 4000).unwrap();
        assert!(!fp.allowed);
        assert_eq!(fp.rule_id, "TENANT_CREDIT_CAP_EXCEEDED");
        assert!(fp.is_duplicate_charge);

        // $40 allowed on CloudGrid $50 cap & detects duplicate charge
        let cg = evaluate_tenant_credit_policy(&conn, "cloudgrid", "inv_cg_2002", 4000).unwrap();
        assert!(cg.allowed);
        assert_eq!(cg.rule_id, "TENANT_DUP_CHARGE_VERIFIED");

        // Cross-tenant invoice access hard-blocked
        let cross = evaluate_tenant_credit_policy(&conn, "finpay", "inv_cg_2002", 1000).unwrap();
        assert!(!cross.allowed);
        assert_eq!(cross.rule_id, "TENANT_ISOLATION_BLOCK");
    }
}
