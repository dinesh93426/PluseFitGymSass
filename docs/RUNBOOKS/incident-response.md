# Runbook: Incident Response
1. Check `/v1/health` and Sentry/OpenTelemetry error spikes.
2. Inspect BullMQ dead-letter queues in Redis / Super-Admin DLQ viewer.
3. Isolate blast radius (single tenant vs platform-wide DB/Redis saturation).
4. Communicate status updates and postmortem within 24 hours.

