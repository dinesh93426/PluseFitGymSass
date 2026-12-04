import assert from 'node:assert/strict';
import test from 'node:test';
import { CURRENCIES, formatMinorMoney } from '../constants/currencies.js';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from '../permissions/matrix.js';
import { COMMON_STRINGS, LOCALES, SUPPORTED_LOCALES } from '../i18n/locales.js';

test('currency minor unit metadata is consistent', () => {
  assert.equal(CURRENCIES.INR.minorUnitFactor, 100);
  assert.equal(CURRENCIES.KWD.minorUnitFactor, 1000);
  assert.ok(formatMinorMoney(150000, 'INR').includes('1,500.00'));
});

test('owner role receives all defined permissions', () => {
  assert.equal(DEFAULT_ROLE_PERMISSIONS.OWNER.length, PERMISSIONS.length);
});

test('arabic locale is marked RTL and all 5 locales have full translation key parity', () => {
  assert.equal(LOCALES.ar.dir, 'rtl');
  assert.equal(LOCALES.en.dir, 'ltr');
  const enKeys = Object.keys(COMMON_STRINGS.en).sort();
  for (const code of SUPPORTED_LOCALES) {
    assert.deepEqual(Object.keys(COMMON_STRINGS[code]).sort(), enKeys);
  }
});

