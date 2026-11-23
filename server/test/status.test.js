import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../src/app.js';
import { pool } from '../src/db/pool.js';

let clientToken;
let employeeToken;
let adminToken;
let resourceId;
let bookingId;
let invalidBookingId;

const auth = token => ({ Authorization: `Bearer ${token}` });

function format(date) {
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function createBooking(daysAhead) {
  const start = new Date(Date.now() + daysAhead * 86400000);
  start.setMinutes(0, 0, 0);

  const response = await request(app)
    .post('/api/bookings')
    .set(auth(clientToken))
    .send({
      resourceId,
      startAt: format(start),
      endAt: format(new Date(start.getTime() + 60 * 60000))
    });

  assert.equal(response.status, 201);
  return response.body.id;
}

before(async () => {
  const login = async (email, password) => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email, password });

    assert.equal(response.status, 200);
    return response.body.accessToken;
  };

  clientToken = await login('client@demo.local', 'DemoPass123!');
  employeeToken = await login('employee@demo.local', 'DemoPass123!');
  adminToken = await login('admin@demo.local', 'DemoPass123!');

  const resource = await request(app)
    .post('/api/admin/resources')
    .set(auth(adminToken))
    .send({
      name: `Status Test ${Date.now()}`,
      type: 'desk',
      capacity: 1
    });

  assert.equal(resource.status, 201);
  resourceId = resource.body.id;

  bookingId = await createBooking(20);
  invalidBookingId = await createBooking(21);
});

after(async () => {
  if (resourceId) {
    const [bookings] = await pool.query(
      'SELECT id FROM bookings WHERE resource_id = ?',
      [resourceId]
    );

    for (const booking of bookings) {
      await pool.query(
        'DELETE FROM booking_status_logs WHERE booking_id = ?',
        [booking.id]
      );
      await pool.query(
        'DELETE FROM penalties WHERE booking_id = ?',
        [booking.id]
      );
    }

    await pool.query(
      'DELETE FROM bookings WHERE resource_id = ?',
      [resourceId]
    );

    await pool.query(
      'DELETE FROM resources WHERE id = ?',
      [resourceId]
    );
  }

  await pool.end();
});

test('Сотрудник может подтвердить бронирование', async () => {
  const response = await request(app)
    .patch(`/api/employee/bookings/${bookingId}/status`)
    .set(auth(employeeToken))
    .send({ status: 'confirmed' });

  assert.equal(response.status, 200);
});

test('Сотрудник может завершить подтверждённое бронирование', async () => {
  const response = await request(app)
    .patch(`/api/employee/bookings/${bookingId}/status`)
    .set(auth(employeeToken))
    .send({ status: 'completed' });

  assert.equal(response.status, 200);

  const [[booking]] = await pool.query(
    'SELECT status FROM bookings WHERE id = ?',
    [bookingId]
  );

  assert.equal(booking.status, 'completed');
});

test('Нельзя завершить бронирование без подтверждения', async () => {
  const response = await request(app)
    .patch(`/api/employee/bookings/${invalidBookingId}/status`)
    .set(auth(employeeToken))
    .send({ status: 'completed' });

  assert.equal(response.status, 409);
});

test('Клиент не может менять статусы бронирований', async () => {
  const response = await request(app)
    .patch(`/api/employee/bookings/${invalidBookingId}/status`)
    .set(auth(clientToken))
    .send({ status: 'confirmed' });

  assert.equal(response.status, 403);
});

test('Изменения статусов сохраняются в журнале', async () => {
  const [logs] = await pool.query(
    'SELECT old_status, new_status FROM booking_status_logs WHERE booking_id = ? ORDER BY id',
    [bookingId]
  );

  assert.equal(logs.length, 2);
  assert.equal(logs[0].old_status, 'created');
  assert.equal(logs[0].new_status, 'confirmed');
  assert.equal(logs[1].old_status, 'confirmed');
  assert.equal(logs[1].new_status, 'completed');
});
