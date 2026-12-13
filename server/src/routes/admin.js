import { Router } from 'express';
import { pool } from '../db/pool.js';

const router = Router();

const validTypes = ['desk', 'meeting_room'];

const isValidCapacity = value =>
  Number.isInteger(value) && value > 0;

router.get('/users', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, name, email, role, is_blocked, penalty_count,
       booking_blocked_until, created_at
       FROM users ORDER BY id DESC`
    );

    res.json(rows);
  } catch (error) {
    next(error);
  }
});



// Изменение роли или блокировки пользователя.
router.patch('/users/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { role, isBlocked } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Некорректный ID пользователя' });
    }
    if (id === Number(req.user.id)) {
      return res.status(400).json({ error: 'Нельзя изменять собственную роль или блокировку' });
    }
    if (role === undefined && isBlocked === undefined) {
      return res.status(400).json({ error: 'Укажите роль или состояние блокировки' });
    }
    if (role !== undefined && !['client', 'employee', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Недопустимая роль пользователя' });
    }
    if (isBlocked !== undefined && typeof isBlocked !== 'boolean') {
      return res.status(400).json({ error: 'Поле isBlocked должно быть true или false' });
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }

    const updates = [];
    const values = [];
    if (role !== undefined) { updates.push('role = ?'); values.push(role); }
    if (isBlocked !== undefined) { updates.push('is_blocked = ?'); values.push(isBlocked ? 1 : 0); }
    values.push(id);
    await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, values);

    res.json({ message: 'Данные пользователя обновлены' });
  } catch (error) {
    next(error);
  }
});

// Создание ресурса
router.post('/resources', async (req, res, next) => {
  try {
    const {
      name,
      type,
      description = '',
      capacity = 1,
      imageUrl = ''
    } = req.body;

    if (
      typeof name !== 'string' ||
      !name.trim() ||
      !validTypes.includes(type) ||
      !isValidCapacity(capacity) ||
      typeof description !== 'string' ||
      typeof imageUrl !== 'string'
    ) {
      return res.status(400).json({
        error: 'Неверные данные ресурса'
      });
    }

    const [result] = await pool.query(
      `INSERT INTO resources
       (name, type, description, capacity, image_url)
       VALUES (?, ?, ?, ?, ?)`,
      [name.trim(), type, description, capacity, imageUrl]
    );

    res.status(201).json({ id: result.insertId });
  } catch (error) {
    next(error);
  }
});

// Изменение ресурса
router.patch('/resources/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: 'Некорректный ID ресурса'
      });
    }

    const {
      name,
      type,
      description,
      capacity,
      imageUrl,
      isActive
    } = req.body;

    if (
      (name !== undefined &&
        (typeof name !== 'string' || !name.trim())) ||
      (type !== undefined && !validTypes.includes(type)) ||
      (description !== undefined && typeof description !== 'string') ||
      (capacity !== undefined && !isValidCapacity(capacity)) ||
      (imageUrl !== undefined && typeof imageUrl !== 'string') ||
      (isActive !== undefined && typeof isActive !== 'boolean')
    ) {
      return res.status(400).json({
        error: 'Неверные данные ресурса'
      });
    }

    const fields = [
      name,
      type,
      description,
      capacity,
      imageUrl,
      isActive
    ];

    if (fields.every(value => value === undefined)) {
      return res.status(400).json({
        error: 'Нет данных для изменения'
      });
    }

    const [existing] = await pool.query(
      'SELECT id FROM resources WHERE id = ?',
      [id]
    );

    if (existing.length === 0) {
      return res.status(404).json({
        error: 'Ресурс не найден'
      });
    }

    await pool.query(
      `UPDATE resources SET
       name = COALESCE(?, name),
       type = COALESCE(?, type),
       description = COALESCE(?, description),
       capacity = COALESCE(?, capacity),
       image_url = COALESCE(?, image_url),
       is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [
        name === undefined ? null : name.trim(),
        type ?? null,
        description ?? null,
        capacity ?? null,
        imageUrl ?? null,
        isActive === undefined ? null : isActive,
        id
      ]
    );

    res.json({ message: 'Ресурс обновлён' });
  } catch (error) {
    next(error);
  }
});

// Скрытие ресурса
router.delete('/resources/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        error: 'Некорректный ID ресурса'
      });
    }

    const [result] = await pool.query(
      'UPDATE resources SET is_active = 0 WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        error: 'Ресурс не найден'
      });
    }

    res.json({ message: 'Ресурс скрыт' });
  } catch (error) {
    next(error);
  }
});

// CSV-отчёт за выбранный период (обе даты включительно).
router.get('/reports.csv', async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const isRealDate = value => {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };

    if (!isRealDate(from) || !isRealDate(to)) {
      return res.status(400).json({
        error: 'Укажите даты from и to в формате ГГГГ-ММ-ДД'
      });
    }
    if (from > to) {
      return res.status(400).json({
        error: 'Дата начала периода не может быть позже даты окончания'
      });
    }

    const [rows] = await pool.query(
      `SELECT
         r.id,
         r.name,
         COUNT(b.id) AS total_bookings,
         COALESCE(SUM(b.status = 'cancelled'), 0) AS cancelled_bookings
       FROM resources r
       LEFT JOIN bookings b
         ON b.resource_id = r.id
         AND b.start_at >= ?
         AND b.start_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY r.id, r.name
       ORDER BY r.id`,
      [from, to]
    );

    const csv = [
      'id,name,total_bookings,cancelled_bookings',
      ...rows.map(row => [
        row.id,
        `"${String(row.name).replaceAll('"', '""')}"`,
        row.total_bookings,
        row.cancelled_bookings
      ].join(','))
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="coworking-report-${from}-${to}.csv"`
    );
    res.send('\uFEFF' + csv);
  } catch (error) {
    next(error);
  }
});

export default router;
