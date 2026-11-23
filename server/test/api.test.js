import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../src/app.js';
import { pool } from '../src/db/pool.js';

let clientToken;
let employeeToken;
let adminToken;
let resourceId;

const client = () => ({
  Authorization: `Bearer ${clientToken}`
});

const employee = () => ({
  Authorization: `Bearer ${employeeToken}`
});

const admin = () => ({
  Authorization: `Bearer ${adminToken}`
});

before(async () => {
  const accounts = [
    { email: 'client@demo.local', role: 'client' },
    { email: 'employee@demo.local', role: 'employee' },
    { email: 'admin@demo.local', role: 'admin' }
  ];

  const tokens = {};

  for (const account of accounts) {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: account.email,
        password: 'DemoPass123!'
      });

    assert.equal(response.status, 200, `Не удалось войти: ${account.email}`);
    tokens[account.role] = response.body.accessToken;
  }

  clientToken = tokens.client;
  employeeToken = tokens.employee;
  adminToken = tokens.admin;

  const resource = await request(app)
    .post('/api/admin/resources')
    .set(admin())
    .send({
      name: 'API Test Resource',
      type: 'desk',
      description: 'Temporary resource for automated tests',
      capacity: 1
    });

  assert.equal(resource.status, 201);
  resourceId = resource.body.id;
});

after(async () => {
  if (resourceId) {
    await pool.query('DELETE FROM bookings WHERE resource_id = ?', [resourceId]);
    await pool.query('DELETE FROM resources WHERE id = ?', [resourceId]);
  }

  await pool.end();
});

test('Каталог доступен клиенту', async () => {
  const response = await request(app)
    .get('/api/resources')
    .set(client());

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(response.body.items));
});

test('Клиент не может открыть панель сотрудника', async () => {
  const response = await request(app)
    .get('/api/employee/bookings')
    .set(client());

  assert.equal(response.status, 403);
});

test('Клиент не может открыть панель администратора', async () => {
  const response = await request(app)
    .get('/api/admin/users')
    .set(client());

  assert.equal(response.status, 403);
});

test('Сотрудник может просматривать бронирования', async () => {
  const response = await request(app)
    .get('/api/employee/bookings')
    .set(employee());

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(response.body));
});

test('Сотрудник не может управлять пользователями', async () => {
  const response = await request(app)
    .get('/api/admin/users')
    .set(employee());

  assert.equal(response.status, 403);
});

test('Администратор может просматривать пользователей', async () => {
  const response = await request(app)
    .get('/api/admin/users')
    .set(admin());

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(response.body));
});

test('Без токена доступ к бронированиям запрещён', async () => {
  const response = await request(app)
    .get('/api/bookings/my');

  assert.equal(response.status, 401);
});

test('Десять одновременных запросов создают только одно бронирование', async () => {
  const start = new Date(Date.now() + 7 * 86400000);
  start.setMinutes(0, 0, 0);

  const end = new Date(start.getTime() + 60 * 60000);

  const format = date => date.toISOString().slice(0, 19).replace('T', ' ');

  const payload = {
    resourceId,
    startAt: format(start),
    endAt: format(end)
  };

  const responses = await Promise.all(
    Array.from({ length: 10 }, () =>
      request(app)
        .post('/api/bookings')
        .set(client())
        .send(payload)
    )
  );

  const created = responses.filter(response => response.status === 201);
  const conflicts = responses.filter(response => response.status === 409);

  assert.equal(created.length, 1, 'Должно создаться ровно одно бронирование');
  assert.equal(conflicts.length, 9, 'Остальные девять запросов должны получить 409');

  const [rows] = await pool.query(
    'SELECT id FROM bookings WHERE resource_id = ? AND start_at = ? AND end_at = ?',
    [resourceId, payload.startAt, payload.endAt]
  );

  assert.equal(rows.length, 1, 'В базе должна быть только одна бронь');
});
