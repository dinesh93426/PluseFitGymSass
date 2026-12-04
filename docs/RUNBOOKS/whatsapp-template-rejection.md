# Runbook: WhatsApp Template Rejection
1. Inspect Meta Cloud API rejection reason in `message_templates.approval_status` / webhook payload.
2. Adjust category (`UTILITY` vs `MARKETING`), remove promotional CTAs from utility templates, and ensure sample variables match positional placeholders.
3. Resubmit via WhatsApp Manager / API; temporarily route journey steps to SMS fallback if critical.

