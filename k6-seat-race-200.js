import http from 'k6/http';
import { sleep } from 'k6';
import { vu } from 'k6/execution';
import { Counter, Trend } from 'k6/metrics';

const baseUrl = __ENV.YIMAX_URL;
const password = __ENV.K6_TEST_PASSWORD;
const userCount = 200;
const attempted = new Counter('booking_attempted');
const bookingDuration = new Trend('booking_duration', true);
const success = new Counter('booking_success');
const conflict = new Counter('seat_conflict');
const serverError = new Counter('booking_5xx');
const unexpected = new Counter('booking_unexpected');

export const options = {
  scenarios: {
    seat_race: {
      executor: 'per-vu-iterations',
      vus: userCount,
      iterations: 1,
      maxDuration: '90s',
    },
  },
  setupTimeout: '20m',
  thresholds: {
    booking_attempted: ['count==200'],
    booking_success: ['count==1'],
    seat_conflict: ['count==199'],
    booking_5xx: ['count==0'],
    booking_unexpected: ['count==0'],
  },
};

function csrfToken(response) {
  const match = /name="token"\s+value="([^"]+)"/.exec(response.body || '');
  if (response.status !== 200 || !match) {
    throw new Error(`CSRF token unavailable, HTTP ${response.status}`);
  }
  return match[1];
}

export function setup() {
  if (!baseUrl || !password) throw new Error('Set YIMAX_URL and K6_TEST_PASSWORD');

  const sessions = [];
  for (let number = 1; number <= userCount; number++) {
    const username = `k6_r20_${String(number).padStart(2, '0')}`;
    const jar = new http.CookieJar();
    const loginPage = http.get(`${baseUrl}/login`, { jar });
    const login = http.post(`${baseUrl}/login`, {
      username, password, token: csrfToken(loginPage),
    }, { jar, redirects: 0 });

    if (login.status !== 302 && login.status !== 303) {
      throw new Error(`${username} login failed, HTTP ${login.status}`);
    }

    const seatPage = http.get(`${baseUrl}/shows/1/seats`, { jar, redirects: 0 });
    const token = csrfToken(seatPage);
    const session = jar.cookiesForURL(`${baseUrl}/shows/1/reservations`).session?.[0];
    if (!session) throw new Error(`${username} session missing`);
    sessions.push({ token, session });
  }

  return { sessions, startAt: Date.now() + 10000 };
}

export default function ({ sessions, startAt }) {
  const { token, session } = sessions[vu.idInTest - 1];
  const waitSeconds = (startAt - Date.now()) / 1000;
  if (waitSeconds > 0) sleep(waitSeconds);

  attempted.add(1);
  const response = http.post(`${baseUrl}/shows/1/reservations`, {
    token,
    seat: '573',
  }, {
    cookies: { session },
    redirects: 0,
    timeout: '30s',
    responseType: 'none',
    tags: { name: 'confirm_K23' },
  });

  if (response.status > 0) bookingDuration.add(response.timings.duration);
  const booked = response.status === 303 &&
    (response.headers.Location || '').startsWith('/tickets/');
  const collided = response.status === 409;
  const failed = response.status >= 500 && response.status <= 599;
  success.add(booked ? 1 : 0);
  conflict.add(collided ? 1 : 0);
  serverError.add(failed ? 1 : 0);
  unexpected.add(!booked && !collided && !failed ? 1 : 0);
}
