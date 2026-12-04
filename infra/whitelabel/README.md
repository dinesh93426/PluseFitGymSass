# White-Label Mobile Build Pipeline

Premium tenants with `whiteLabelEnabled: true` receive a branded iOS/Android Member App built from the unified `apps/mobile` codebase.

## Generating a Tenant Build Config
```bash
node infra/whitelabel/generate-app-config.mjs qamar-club "Qamar Athletic" ae.qamarclub.app "#059669"
```

## EAS Build Command
1. Copy the generated `app.<slug>.json` to `apps/mobile/app.json` (in CI matrix).
2. Swap tenant `icon.png` / `splash.png` assets.
3. Run `eas build --platform all --profile production --non-interactive`.

