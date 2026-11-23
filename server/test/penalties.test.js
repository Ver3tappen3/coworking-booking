import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../src/app.js';
import { pool } from '../src/db/pool.js';

const email = `penalty-test-${Date.now()}@demo.local`;
const password = 'TestPassword123!';

let token;
let userId;
let resourceId;

const auth = () => ({ Authorization: `Bearer ${token}` });

function formatLocal(date) {
  const pad = value => String(value).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

before(async () => {
  const registration = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Penalty Test User',
      email,
      password
    });

  assert.equal(registration.status, 200);
  token = registration.body.accessToken;

  const [users] = await pool.query(
    'SELECT id FROM users WHERE email = ?',
    [email]
  );
  userId = users[0].id;

  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'admin@demo.local',
      password: 'DemoPass123!'
    });

  assert.equal(adminLogin.status, 200);

  const resource = await request(app)
    .post('/api/admin/resources')
    .set({ Authorization: `Bearer ${adminLogin.body.accessToken}` })
    .send({
      name: `Penalty Test ${Date.now()}`,
      type: 'desk',
      capacity: 1
    });

  assert.equal(resource.status, 201);
  resourceId = resource.body.id;
});

after(async () => {
  if (userId) {
    await pool.query('DELETE FROM penalties WHERE user_id = ?', [userId]);
    await pool.query('DELETE FROM refresh_tokens WHERE user_id = ?', [userId]);
  }

  if (resourceId) {
    await pool.query('DELETE FROM bookings WHERE resource_id = ?', [resourceId]);
    await pool.query('DELETE FROM resources WHERE id = ?', [resourceId]);
  }

  if (userId) {
    await pool.query('DELETE FROM users WHERE id = ?', [userId]);
  }

  await pool.end();
});

test('Три поздние отмены создают штрафы и блокируют бронирование на 7 дней', async () => {
  for (let i = 0; i < 3; i++) {
    const start = new Date(Date.now() + (30 + i * 30) * 60000);
    start.setSeconds(0, 0);

    const end = new Date(start.getTime() + 20 * 60000);

    const booking = await request(app)
      .post('/api/bookings')
      .set(auth())
      .send({
        resourceId,
        startAt: formatLocal(start),
        endAt: formatLocal(end)
      });

    assert.equal(booking.status, 201, `Не удалось создать бронь №${i + 1}`);

    const cancellation = await request(app)
      .patch(`/api/bookings/${booking.body.id}/cancel`)
      .set(auth());

    assert.equal(cancellation.status, 200, `Не удалось отменить бронь №${i + 1}`);
  }

  const [[user]] = await pool.query(
    'SELECT penalty_count, booking_blocked_until FROM users WHERE id = ?',
    [userId]
  );

  assert.equal(Number(user.penalty_count), 3);
  assert.ok(user.booking_blocked_until);

  const blockedUntil = new Date(user.booking_blocked_until);
  assert.ok(blockedUntil > new Date());
  assert.ok(blockedUntil <= new Date(Date.now() + 8 * 86400000));

  const nextStart = new Date(Date.now() + 4 * 3600000);
  const nextEnd = new Date(nextStart.getTime() + 30 * 60000);

  const blockedBooking = await request(app)
    .post('/api/bookings')
    .set(auth())
    .send({
      resourceId,
      startAt: formatLocal(nextStart),
      endAt: formatLocal(nextEnd)
    });

  assert.equal(blockedBooking.status, 403);
});
