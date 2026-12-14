# WhatsApp Business Cloud API onboarding

FitBoat connects one Meta WhatsApp Business messaging account to each organization. Credentials are encrypted at rest and are only decrypted by the backend when making Meta requests. FitBoat subscription billing is separate from Meta's WhatsApp charges; campaign cost estimates remain unavailable when account-specific pricing cannot be verified.

## Environment

Configure these on the backend:

| Variable | Purpose |
| --- | --- |
| `WHATSAPP_PROVIDER=meta_cloud` | Select the official Meta Cloud API adapter. |
| `META_APP_ID` | Meta app ID used for code exchange. |
| `META_APP_SECRET` | Server-only secret used for code exchange and webhook signatures. |
| `META_EMBEDDED_SIGNUP_CONFIG_ID` | Facebook Login for Business configuration ID. |
| `META_WEBHOOK_VERIFY_TOKEN` | Secret used by Meta's webhook verification challenge. |
| `META_GRAPH_API_VERSION` | Graph API version; the current default is `v27.0`. |
| `META_GRAPH_BASE_URL` | Graph API base URL; normally `https://graph.facebook.com`. |
| `ENCRYPTION_KEY` | Required in production; at least 32 characters, preferably 64 hex characters for AES-256-GCM. |
| `REDIS_URL` | Redis connection for BullMQ campaign/message jobs; required in production. |

Configure these in the frontend build environment:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_META_APP_ID` | Meta app ID passed to the official Facebook JavaScript SDK. |
| `NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID` | Same Embedded Signup configuration ID as the backend. |
| `NEXT_PUBLIC_META_GRAPH_API_VERSION` | Keep aligned with the backend Graph API version. |

Do not expose the app secret, access tokens, webhook verify token, or encryption key to the browser. The development manual-credential form is explicitly not production onboarding and production rejects it.

## Meta app configuration

1. Configure the app as a WhatsApp Tech Provider/Tech Partner as required by Meta, and obtain the necessary app review/advanced access for WhatsApp business-management and messaging permissions.
2. Create a Facebook Login for Business configuration for WhatsApp Embedded Signup. Use the same config ID in backend and frontend. FitBoat requests Embedded Signup v5 and explicitly opts out of WhatsApp Business app coexistence; configure Cloud API onboarding in Meta.
3. Add the production frontend domain and redirect/origin settings required by Facebook Login for Business. Embedded Signup and the webhook endpoint must use HTTPS in production.
4. Configure the app webhook callback as `https://<backend-host>/api/v1/webhooks/whatsapp`, using `META_WEBHOOK_VERIFY_TOKEN` for verification and the app secret for request-signature checks.
5. Subscribe the app to the WhatsApp webhook fields required by the product, including `messages`, template status updates, and `account_update`. The backend subscribes each customer's messaging account through `POST /<WABA_ID>/subscribed_apps` during onboarding.
6. Each gym owner supplies a six-digit Cloud API two-step verification PIN during onboarding. The backend passes it to Meta's phone-number registration endpoint but does not store it.

After Meta returns the authorization code and account/phone identifiers, the backend exchanges the code, verifies the phone belongs to the selected messaging account, subscribes the app to that account, registers the phone number, and only then saves the tenant connection. A failed Meta step is returned as an error; FitBoat does not claim a simulated connection.

## Tenant data and API

Existing tenant-scoped models are reused: `WhatsAppConnection`, `WhatsAppTemplate`, `WhatsAppConsent`, `WhatsAppMessage`, `WhatsAppWebhookEvent`, and the generic `Automation`. `WhatsAppCampaign` adds campaign ownership and message linkage. Tenant records carry `organizationId`; WABA and phone-number IDs are unique to prevent the same Meta assets being assigned to multiple organizations. Access tokens are encrypted, never returned by API responses, and never written to logs.

Authenticated organization-scoped routes are under `/api/v1/whatsapp`:

- `POST /embedded-signup` completes Meta onboarding.
- `GET /connection`, `POST /test-connection`, `POST /disconnect`, and `GET /phone-numbers` manage the tenant connection.
- `GET /templates`, `POST /templates`, and `POST /templates/sync` manage/synchronize Meta-approved templates.
- `POST /consent` records member consent or opt-out.
- `POST /campaigns` and `GET /campaigns` create and inspect tenant campaigns.
- `POST /messages/send`, `GET /messages`, `GET /messages/:id`, and `GET /messages/stats` send and inspect tenant messages.

Meta calls and webhook ingestion use `/api/v1/webhooks/whatsapp`. Incoming account updates are associated using the messaging account ID; message and delivery updates are associated using the account and phone-number IDs. Webhook payloads are signature-verified and stored with sensitive customer content removed.

Run the backend and the WhatsApp worker in separate processes. The worker consumes the existing BullMQ queue and uses the owning organization's decrypted token and phone-number ID for each delivery. Campaign sending enforces recorded opt-in, approved templates, tenant ownership, idempotency, and the organization-scoped send limiter. Customers can opt out with STOP.

## Verification

The multi-organization WhatsApp test covers separate accounts/numbers for two gyms, sending each campaign through its own account, tenant isolation, and webhook ownership. It requires the backend test database and migrations. Automated tests do not substitute for a live Meta test: before release, deploy migrations to a dedicated test database, run the focused WhatsApp test, then onboard two Meta test organizations and verify real sends, delivery webhooks, template synchronization, and opt-outs.

Migration `0019_whatsapp_tenant_campaigns` must be deployed before using campaigns. Check existing data for duplicate WABA or phone-number IDs before production deployment because the migration adds unique constraints.
