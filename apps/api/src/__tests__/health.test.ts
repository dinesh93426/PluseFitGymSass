import assert from 'node:assert/strict';
import test from 'node:test';
import { HealthController } from '../health/health.controller';

test('HealthController returns ok payload', () => {
  const controller = new HealthController();
  const result = controller.check();
  assert.equal(result.status, 'ok');
  assert.ok(result.timestamp);
});

