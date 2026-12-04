# FitLedger API Guide

## Conventions
- **Base Prefix**: `/v1`
- **Swagger / OpenAPI UI**: `/docs` (OpenAPI JSON exported for `@fitledger/sdk` generation)
- **Timestamps**: ISO-8601 UTC strings (e.g. `2026-12-04T07:30:00.000Z`)
- **Money**: Integer minor units (`amountMinor`) + ISO currency code (`INR`, `AED`, `SAR`, etc.)
- **Pagination**: Cursor-based `{ items: T[], nextCursor: string | null, total?: number }`
- **Error Envelope**:
  ```json
  {
    "code": "HTTP_400",
    "message": "Human-readable next step",
    "details": {},
    "requestId": "uuid"
  }
  ```
- **Idempotency**: All payment, refund, webhook, and message-send POST endpoints require/honor the `Idempotency-Key` header.
- **Request Tracing**: `x-request-id` is read from incoming headers (or generated) and echoed on responses and structured pino logs.

