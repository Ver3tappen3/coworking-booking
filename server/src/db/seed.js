import bcrypt from 'bcryptjs';
import { pool } from './pool.js';
try {
  const hash = await bcrypt.hash('DemoPass123!', 10);
  for (const [name,email,role] of [
    ['Demo Admin','admin@demo.local','admin'],
    ['Demo Employee','employee@demo.local','employee'],
    ['Demo Client','client@demo.local','client']
  ]) {
    await pool.query(
      'INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name), password_hash=VALUES(password_hash), role=VALUES(role)',
      [name,email,hash,role]
    );
  }
  const [existing] = await pool.query('SELECT COUNT(*) AS n FROM resources');
  if (Number(existing[0].n) === 0) {
    for (let i=1;i<=16;i++) await pool.query(
      'INSERT INTO resources(name,type,description,capacity) VALUES(?,?,?,?)',
      [`Рабочее место ${i}`,'desk','Тихое рабочее место с доступом к Wi-Fi',1]
    );
    for (let i=1;i<=4;i++) await pool.query(
      'INSERT INTO resources(name,type,description,capacity) VALUES(?,?,?,?)',
      [`Переговорная ${i}`,'meeting_room','Комната для встреч',6+i]
    );
  }
  const [[client]] = await pool.query("SELECT id FROM users WHERE email='client@demo.local'");
  const [[resource]] = await pool.query('SELECT id FROM resources ORDER BY id LIMIT 1');
  const [[count]] = await pool.query('SELECT COUNT(*) AS n FROM bookings');
  if (Number(count.n) === 0) {
    for (let i=0;i<30;i++) {
      const start = new Date(Date.now() + (i+2)*86400000);
      start.setHours(9 + (i%6),0,0,0);
      const end = new Date(start.getTime()+3600000);
      const fmt = d => d.toISOString().slice(0,19).replace('T',' ');
      await pool.query(
        'INSERT INTO bookings(user_id,resource_id,start_at,end_at,status) VALUES(?,?,?,?,?)',
        [client.id,resource.id,fmt(start),fmt(end),i%5===0?'cancelled':'confirmed']
      );
    }
  }
  console.log('Seed completed. Demo password: DemoPass123!');
} catch (e) { console.error(e); process.exitCode=1; }
finally { await pool.end(); }
