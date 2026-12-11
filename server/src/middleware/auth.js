import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';

export async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';

  try {
    if (!token) throw new Error('Missing token');
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    const [rows] = await pool.query(
      'SELECT id, role, is_blocked FROM users WHERE id = ?',
      [payload.id]
    );
    const currentUser = rows[0];
    if (!currentUser || currentUser.is_blocked) {
      return res.status(403).json({ error: 'Аккаунт заблокирован или не существует' });
    }
    // Берём актуальную роль из БД, чтобы изменение роли применялось сразу.
    req.user = { ...payload, id: currentUser.id, role: currentUser.role };
    next();
  } catch {
    res.status(401).json({ error: 'Требуется авторизация' });
  }
}

export const allow = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role)
    ? next()
    : res.status(403).json({ error: 'Недостаточно прав' });
