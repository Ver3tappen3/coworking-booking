import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

const DEMO_PASSWORD = 'DemoPass123!';

const demoUsers = [
  { name: 'Demo Admin', email: 'admin@demo.local', role: 'admin' },
  { name: 'Demo Employee', email: 'employee@demo.local', role: 'employee' },
  { name: 'Demo Client', email: 'client@demo.local', role: 'client' }
];

// Фото офиса и переговорных. image_url хранится в таблице resources.
const resources = [
  { name: 'Рабочее место у окна 1', type: 'desk', description: 'Светлое рабочее место рядом с окном.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&q=80' },
  { name: 'Рабочее место у окна 2', type: 'desk', description: 'Рабочее место с естественным освещением.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&q=80' },
  { name: 'Рабочее место Open Space 1', type: 'desk', description: 'Место в общем рабочем пространстве.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&q=80' },
  { name: 'Рабочее место Open Space 2', type: 'desk', description: 'Удобное место для индивидуальной работы.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&q=80' },
  { name: 'Рабочее место тихая зона 1', type: 'desk', description: 'Рабочее место в спокойной зоне.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&q=80' },
  { name: 'Рабочее место тихая зона 2', type: 'desk', description: 'Место для сосредоточенной работы.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&q=80' },
  { name: 'Рабочее место возле библиотеки', type: 'desk', description: 'Индивидуальное рабочее место.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&q=80' },
  { name: 'Рабочее место у стены', type: 'desk', description: 'Компактное место для ноутбука.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&q=80' },
  { name: 'Рабочее место Studio 1', type: 'desk', description: 'Современное рабочее место.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&q=80' },
  { name: 'Рабочее место Studio 2', type: 'desk', description: 'Место для ежедневной работы.', capacity: 1, image_url: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&q=80' },
  { name: 'Переговорная малая 1', type: 'meeting_room', description: 'Комната для небольшой встречи.', capacity: 4, image_url: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&q=80' },
  { name: 'Переговорная малая 2', type: 'meeting_room', description: 'Переговорная для команды до четырёх человек.', capacity: 4, image_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&q=80' },
  { name: 'Переговорная средняя 1', type: 'meeting_room', description: 'Комната для командных обсуждений.', capacity: 6, image_url: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&q=80' },
  { name: 'Переговорная средняя 2', type: 'meeting_room', description: 'Просторная переговорная с большим столом.', capacity: 6, image_url: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&q=80' },
  { name: 'Конференц-комната 1', type: 'meeting_room', description: 'Комната для презентаций и встреч.', capacity: 8, image_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&q=80' },
  { name: 'Конференц-комната 2', type: 'meeting_room', description: 'Пространство для групповой работы.', capacity: 8, image_url: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&q=80' },
  { name: 'Переговорная Boardroom', type: 'meeting_room', description: 'Комната для важных встреч.', capacity: 10, image_url: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&q=80' },
  { name: 'Переговорная Creative', type: 'meeting_room', description: 'Комната для мозговых штурмов.', capacity: 6, image_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&q=80' },
  { name: 'Переговорная Focus', type: 'meeting_room', description: 'Тихая комната для обсуждений.', capacity: 4, image_url: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&q=80' },
  { name: 'Большая конференц-комната', type: 'meeting_room', description: 'Большое пространство для командных встреч.', capacity: 12, image_url: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&q=80' }
];

async function seedUsers() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const user of demoUsers) {
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash), role = VALUES(role)`,
      [user.name, user.email, passwordHash, user.role]
    );
  }
}

async function seedResources() {
  for (const resource of resources) {
    const [existing] = await pool.query(
      'SELECT id FROM resources WHERE name = ? LIMIT 1',
      [resource.name]
    );

    if (existing.length > 0) {
      await pool.query(
        `UPDATE resources
         SET type = ?, description = ?, capacity = ?, image_url = ?, is_active = TRUE
         WHERE id = ?`,
        [resource.type, resource.description, resource.capacity, resource.image_url, existing[0].id]
      );
    } else {
      await pool.query(
        `INSERT INTO resources (name, type, description, capacity, image_url, is_active)
         VALUES (?, ?, ?, ?, ?, TRUE)`,
        [resource.name, resource.type, resource.description, resource.capacity, resource.image_url]
      );
    }
  }
}

try {
  await seedUsers();
  await seedResources();
  console.log(`Seed completed: ${demoUsers.length} demo users and ${resources.length} resources.`);
  console.log(`Demo password: ${DEMO_PASSWORD}`);
} catch (error) {
  console.error('Seed failed:', error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
