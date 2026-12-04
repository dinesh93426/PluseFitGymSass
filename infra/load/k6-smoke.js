import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    peak_checkin_and_search: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '30s', target: 200 },
        { duration: '1m', target: 500 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:member_search}': ['p(95)<200'],
    'http_req_duration{endpoint:member_list}': ['p(95)<300'],
    'http_req_duration{endpoint:health}': ['p(95)<100'],
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/v1';
const TOKEN = __ENV.BEARER_TOKEN || '';

export default function () {
  const healthRes = http.get(`${BASE_URL}/health`, { tags: { endpoint: 'health' } });
  check(healthRes, { 'health 200': (r) => r.status === 200 });

  if (TOKEN) {
    const headers = { Authorization: `Bearer ${TOKEN}` };
    const listRes = http.get(`${BASE_URL}/members?limit=25`, {
      headers,
      tags: { endpoint: 'member_list' },
    });
    check(listRes, { 'members list 200': (r) => r.status === 200 });

    const searchRes = http.get(`${BASE_URL}/members?q=Sample&limit=25`, {
      headers,
      tags: { endpoint: 'member_search' },
    });
    check(searchRes, { 'members search 200': (r) => r.status === 200 });
  }

  sleep(0.5);
}

