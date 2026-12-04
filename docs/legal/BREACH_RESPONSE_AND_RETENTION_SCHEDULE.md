# DRAFT — FOR LEGAL REVIEW: Breach Response Runbook & Data Retention Schedule

## Breach Response Runbook (India CERT-In & DPDP Board / GCC Authorities)
1. **0–2 Hours (Contain)**: Revoke compromised API keys/sessions (`sessions.revoked_at`), rotate secrets (`JWT_*`, `FIELD_ENCRYPTION_KEY`), isolate affected tenant/endpoint, preserve immutable `audit_logs`.
2. **2–6 Hours (Assess)**: Determine affected `account_id`s, data categories (PII vs financial vs health), and root cause.
3. **6 Hours (CERT-In) / 72 Hours (DPDP / GCC)**: Notify regulatory authorities (CERT-In within 6 hours for applicable cyber incidents in India) and affected Data Fiduciaries / Data Principals with remediation steps.

## Data Retention Schedule
| Data Category | Active Retention | Post-Cancellation / Deletion |
|---|---|---|
| Invoices, Payments, Credit Notes, Ledger Entries | 8 years (India GST / GCC VAT statutory requirement) | Never hard-deleted; member PII anonymized on DPDP erasure |
| Audit Logs (`audit_logs`) | 7 years (immutable DB trigger) | Read-only archive |
| Member PII & Health/PAR-Q Notes | Duration of active membership + 1 year | Anonymized on DPDP deletion request or 2 years inactivity |
| OTP Challenges & Expired Sessions | 30 days | Purged by `dpdp-retention` job |

