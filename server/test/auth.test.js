import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../src/app.js';
import { pool } from '../src/db/pool.js';

const email = `api-test-${Date.now()}@demo.local`;
const password = 'TestPassword123!';

let userId;
let refreshToken;

before(async () => {
  const response = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'API Test User',
      email,
      password
    });

  assert.equal(response.status, 200);
  assert.ok(response.body.accessToken);
  assert.ok(response.body.refreshToken);
  assert.equal(response.body.user.email, email);

  refreshToken = response.body.refreshToken;

  const [users] = await pool.query(
    'SELECT id FROM users WHERE email = ?',
    [email]
  );

  userId = users[0].id;
});

after(async () => {
  if (userId) {
    await pool.query(
      'DELETE FROM refresh_tokens WHERE user_id = ?',
      [userId]
    );

    await pool.query(
      'DELETE FROM users WHERE id = ?',
      [userId]
    );
  }

  await pool.end();
});

test('Повторная регистрация с тем же email запрещена', async () => {
  const response = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Another User',
      email,
      password
    });

  assert.equal(response.status, 409);
});

test('Refresh обновляет токены и отзывает старый', async () => {
  const oldToken = refreshToken;

  const response = await request(app)
    .post('/api/auth/refresh')
    .send({ refreshToken: oldToken });

  assert.equal(response.status, 200);
  assert.ok(response.body.accessToken);
  assert.ok(response.body.refreshToken);

  refreshToken = response.body.refreshToken;

  assert.notEqual(refreshToken, oldToken);

  const oldTokenResponse = await request(app)
    .post('/api/auth/refresh')
    .send({ refreshToken: oldToken });

  assert.equal(oldTokenResponse.status, 401);
});

test('Logout отзывает refresh-токен', async () => {
  const response = await request(app)
    .post('/api/auth/logout')
    .send({ refreshToken });

  assert.equal(response.status, 200);

  const refreshResponse = await request(app)
    .post('/api/auth/refresh')
    .send({ refreshToken });

  assert.equal(refreshResponse.status, 401);
});
