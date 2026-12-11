import { pool } from './pool.js';
const statements = [
`CREATE TABLE IF NOT EXISTS users (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(100) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
 role ENUM('client','employee','admin') NOT NULL DEFAULT 'client',
 penalty_count INT NOT NULL DEFAULT 0, booking_blocked_until DATETIME NULL, is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS resources (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(120) NOT NULL,
 type ENUM('desk','meeting_room') NOT NULL, description TEXT,
 capacity INT NOT NULL DEFAULT 1, image_url VARCHAR(500), is_active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS bookings (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id BIGINT NOT NULL,
 resource_id BIGINT NOT NULL, start_at DATETIME NOT NULL, end_at DATETIME NOT NULL,
 status ENUM('created','confirmed','completed','cancelled') NOT NULL DEFAULT 'created',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_booking_user FOREIGN KEY(user_id) REFERENCES users(id),
 CONSTRAINT fk_booking_resource FOREIGN KEY(resource_id) REFERENCES resources(id),
 INDEX idx_resource_time(resource_id,start_at,end_at), INDEX idx_user(user_id)
) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS refresh_tokens (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id BIGINT NOT NULL,
 token_hash CHAR(64) NOT NULL UNIQUE, expires_at DATETIME NOT NULL,
 revoked_at DATETIME NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id), INDEX idx_refresh_user(user_id)
) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS booking_status_logs (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, booking_id BIGINT NOT NULL,
 changed_by BIGINT NOT NULL, old_status VARCHAR(20) NOT NULL,
 new_status VARCHAR(20) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(booking_id) REFERENCES bookings(id),
 FOREIGN KEY(changed_by) REFERENCES users(id)
) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS penalties (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id BIGINT NOT NULL,
 booking_id BIGINT NOT NULL, reason VARCHAR(255) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(booking_id) REFERENCES bookings(id),
 UNIQUE KEY uq_penalty_booking(booking_id)
) ENGINE=InnoDB`
];
try {
  for (const sql of statements) await pool.query(sql);

  // Добавляем колонку и в уже существующую базу данных.
  const [columns] = await pool.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'is_blocked'`
  );
  if (columns.length === 0) {
    await pool.query('ALTER TABLE users ADD COLUMN is_blocked BOOLEAN NOT NULL DEFAULT FALSE');
  }

  console.log('Migration completed.');
} catch (error) { console.error(error); process.exitCode = 1; }
finally { await pool.end(); }
