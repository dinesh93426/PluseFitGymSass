# DRAFT — FOR LEGAL REVIEW: Privacy Policy (India DPDP Act & GCC PDPL)

**Platform**: FitLedger (`fitledger.io`)

1. **Data Collected**: Account/branch business details, staff phone/email, member identity & contact data, encrypted optional ID proofs & medical/PAR-Q notes, attendance timestamps, and payment ledger metadata.
2. **Purpose Limitation**: Data is processed strictly to deliver gym access, fee invoicing, member retention reminders, and trainer coaching requested by the gym and consented to by the member.
3. **Consent & Withdrawal**: Explicit granular consent (`MARKETING`, `WHATSAPP`, `HEALTH_DATA`, `TERMS`) is logged with timestamp, version, and source (`member_consents`). Members may withdraw consent at any time.
4. **Data Principal Rights (DPDP / GCC)**: Export (`GET /v1/platform/dpdp/export/:memberId`) and erasure/anonymisation (`POST /v1/platform/dpdp/anonymize/:memberId`) while retaining statutory tax invoices/financial ledger records as required by tax law.
5. **Security & Cookies**: AES-256-GCM encryption for sensitive fields, TLS in transit, minimal PII in logs, and strictly necessary session/locale cookies (with explicit cookie consent banner on public portals).

