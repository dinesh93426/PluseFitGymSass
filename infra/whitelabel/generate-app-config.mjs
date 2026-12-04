import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [, , tenantSlug, appName, bundleId, primaryColor = '#10B981'] = process.argv;

if (!tenantSlug || !appName || !bundleId) {
  console.error(
    'Usage: node infra/whitelabel/generate-app-config.mjs <slug> "<App Name>" <bundleId> [primaryColorHex]',
  );
  process.exit(1);
}

const baseConfigPath = resolve(import.meta.dirname, '../../apps/mobile/app.json');
const base = JSON.parse(readFileSync(baseConfigPath, 'utf8'));

base.expo.name = appName;
base.expo.slug = tenantSlug;
base.expo.scheme = tenantSlug.replace(/[^a-z0-9]/gi, '').toLowerCase();
base.expo.ios.bundleIdentifier = bundleId;
base.expo.android.package = bundleId;
base.expo.extra = {
  whiteLabelAccountSlug: tenantSlug,
  brandPrimaryColor: primaryColor,
};

const outPath = resolve(import.meta.dirname, `app.${tenantSlug}.json`);
writeFileSync(outPath, JSON.stringify(base, null, 2) + '\n', 'utf8');
console.warn(`Generated white-label Expo config at ${outPath}`);

