import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../src/app.js';
import { pool } from '../src/db/pool.js';

let token;
let resourceId;
const extraResourceIds = [];

const auth = () => ({ Authorization: `Bearer ${token}` });

before(async () => {
  const login = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'admin@demo.local',
      password: 'DemoPass123!'
    });

  assert.equal(login.status, 200);
  token = login.body.accessToken;

  const resource = await request(app)
    .post('/api/admin/resources')
    .set(auth())
    .send({
      name: 'Validation Test Resource',
      type: 'desk',
      capacity: 2
    });

  assert.equal(resource.status, 201);
  resourceId = resource.body.id;
});

after(async () => {
  if (resourceId) {
    await pool.query('DELETE FROM bookings WHERE resource_id = ?', [resourceId]);
    await pool.query('DELETE FROM resources WHERE id = ?', [resourceId]);
  }

  for (const id of extraResourceIds) {
    await pool.query('DELETE FROM resources WHERE id = ?', [id]);
  }

  await pool.end();
});

test('Нельзя создать ресурс с отрицательной вместимостью', async () => {
  const response = await request(app)
    .post('/api/admin/resources')
    .set(auth())
    .send({
      name: 'Invalid Resource',
      type: 'desk',
      capacity: -5
    });

  if (response.body.id) extraResourceIds.push(response.body.id);

  assert.equal(response.status, 400);
});

test('Нельзя изменить тип ресурса на недопустимый', async () => {
  const response = await request(app)
    .patch(`/api/admin/resources/${resourceId}`)
    .set(auth())
    .send({ type: 'invalid_type' });

  assert.equal(response.status, 400);
});

test('Нельзя изменить вместимость на ноль', async () => {
  const response = await request(app)
    .patch(`/api/admin/resources/${resourceId}`)
    .set(auth())
    .send({ capacity: 0 });

  assert.equal(response.status, 400);
});
