import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../src/app.js';
import { pool } from '../src/db/pool.js';

const suffix = Date.now();
const emailA = `owner-a-${suffix}@demo.local`;
const emailB = `owner-b-${suffix}@demo.local`;
const password = 'TestPassword123!';

let tokenA;
let tokenB;
let adminToken;
let userAId;
let userBId;
let resourceId;
let bookingId;

const auth = token => ({ Authorization: `Bearer ${token}` });

before(async () => {
  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'admin@demo.local',
      password: 'DemoPass123!'
    });

  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.accessToken;

  const registerA = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Owner A', email: emailA, password });

  assert.equal(registerA.status, 200);
  tokenA = registerA.body.accessToken;

  const registerB = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Owner B', email: emailB, password });

  assert.equal(registerB.status, 200);
  tokenB = registerB.body.accessToken;

  const [users] = await pool.query(
    'SELECT id, email FROM users WHERE email IN (?, ?)',
    [emailA, emailB]
  );

  userAId = users.find(user => user.email === emailA).id;
  userBId = users.find(user => user.email === emailB).id;

  const resource = await request(app)
    .post('/api/admin/resources')
    .set(auth(adminToken))
    .send({
      name: `Ownership Test ${suffix}`,
      type: 'desk',
      capacity: 1
    });

  assert.equal(resource.status, 201);
  resourceId = resource.body.id;

  const start = new Date(Date.now() + 10 * 86400000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60000);

  const format = date => date.toISOString().slice(0, 19).replace('T', ' ');

  const booking = await request(app)
    .post('/api/bookings')
    .set(auth(tokenA))
    .send({
      resourceId,
      startAt: format(start),
      endAt: format(end)
    });

  assert.equal(booking.status, 201);
  bookingId = booking.body.id;
});

after(async () => {
  if (bookingId) {
    await pool.query(
      'DELETE FROM booking_status_logs WHERE booking_id = ?',
      [bookingId]
    );
    await pool.query(
      'DELETE FROM penalties WHERE booking_id = ?',
      [bookingId]
    );
    await pool.query('DELETE FROM bookings WHERE id = ?', [bookingId]);
  }

  if (resourceId) {
    await pool.query('DELETE FROM resources WHERE id = ?', [resourceId]);
  }

  for (const userId of [userAId, userBId]) {
    if (userId) {
      await pool.query('DELETE FROM refresh_tokens WHERE user_id = ?', [userId]);
      await pool.query('DELETE FROM users WHERE id = ?', [userId]);
    }
  }

  await pool.end();
});

test('Клиент видит собственное бронирование', async () => {
  const response = await request(app)
    .get('/api/bookings/my')
    .set(auth(tokenA));

  assert.equal(response.status, 200);
  assert.ok(response.body.some(booking => booking.id === bookingId));
});

test('Другой клиент не видит чужое бронирование', async () => {
  const response = await request(app)
    .get('/api/bookings/my')
    .set(auth(tokenB));

  assert.equal(response.status, 200);
  assert.ok(!response.body.some(booking => booking.id === bookingId));
});

test('Другой клиент не может отменить чужое бронирование', async () => {
  const response = await request(app)
    .patch(`/api/bookings/${bookingId}/cancel`)
    .set(auth(tokenB));

  assert.equal(response.status, 404);
});

test('Владелец может отменить собственное бронирование', async () => {
  const response = await request(app)
    .patch(`/api/bookings/${bookingId}/cancel`)
    .set(auth(tokenA));

  assert.equal(response.status, 200);
});
