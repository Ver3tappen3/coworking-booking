import React, { useEffect, useState } from 'react';

const API = 'http://localhost:4000/api';
const PAGE_SIZE = 6;

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getTomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return localDateString(date);
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('accessToken') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user') || 'null'));
  const [email, setEmail] = useState('client@demo.local');
  const [password, setPassword] = useState('DemoPass123!');
  const [resources, setResources] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [bookingDate, setBookingDate] = useState(getTomorrow());
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [availability, setAvailability] = useState({});
  const [adminUsers, setAdminUsers] = useState([]);
  const [editingResource, setEditingResource] = useState(null);
  const today = localDateString(new Date());
  const [reportFrom, setReportFrom] = useState(`${today.slice(0, 8)}01`);
  const [reportTo, setReportTo] = useState(today);
  const [employeeBookingsLoaded, setEmployeeBookingsLoaded] = useState(false);

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };

  async function request(path, options = {}) {
    const response = await fetch(API + path, {
      ...options,
      headers: { ...headers, ...options.headers }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Ошибка запроса');
    return data;
  }

  async function login(event) {
    event.preventDefault();
    setLoading(true);
    setMessage('');
    try {
      const data = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      setToken(data.accessToken);
      setUser(data.user);
      localStorage.setItem('accessToken', data.accessToken);
      localStorage.setItem('user', JSON.stringify(data.user));
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    try {
      await request('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: '' })
      });
    } catch {
      // Локальный выход доступен, даже если серверная сессия уже истекла.
    }
    localStorage.removeItem('accessToken');
    localStorage.removeItem('user');
    setToken('');
    setUser(null);
    setBookings([]);
    setAvailability({});
  }

  async function load() {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        search: appliedSearch
      });
      if (resourceType) params.set('type', resourceType);

      const result = await request(`/resources?${params.toString()}`);
      setResources(result.items || []);
      setTotal(Number(result.total) || 0);

      if (user?.role === 'client') {
        setBookings(await request('/bookings/my'));
      }
      if (user?.role === 'admin') {
        const users = await request('/admin/users');
        setAdminUsers(users);
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) load();
  }, [token, page, resourceType, appliedSearch]);

  // При загрузке каталога или смене даты обновляем занятые интервалы.
  useEffect(() => {
    if (!token || user?.role !== 'client' || resources.length === 0 || !bookingDate) return;

    let cancelled = false;
    async function loadAvailability() {
      const entries = await Promise.all(resources.map(async (resource) => {
        try {
          const rows = await request(
            `/resources/${resource.id}/bookings?date=${encodeURIComponent(bookingDate)}`
          );
          return [resource.id, rows];
        } catch {
          return [resource.id, []];
        }
      }));
      if (!cancelled) setAvailability(Object.fromEntries(entries));
    }

    loadAvailability();
    return () => { cancelled = true; };
  }, [token, user?.role, resources, bookingDate]);

  async function book(resourceId) {
    if (!bookingDate || !startTime || !endTime || endTime <= startTime) {
      setMessage('Время окончания должно быть позже времени начала');
      return;
    }

    try {
      await request('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          resourceId,
          startAt: `${bookingDate} ${startTime}:00`,
          endAt: `${bookingDate} ${endTime}:00`
        })
      });
      setMessage('Бронирование создано');
      await load();
    } catch (error) {
      setMessage(error.message);
      if (error.message === 'Это время уже занято') {
        try {
          const rows = await request(
            `/resources/${resourceId}/bookings?date=${encodeURIComponent(bookingDate)}`
          );
          setAvailability((current) => ({ ...current, [resourceId]: rows }));
        } catch {
          // Основное сообщение об ошибке уже показано пользователю.
        }
      }
    }
  }

  async function cancel(id) {
    try {
      await request(`/bookings/${id}/cancel`, { method: 'PATCH' });
      setMessage('Бронь отменена');
      load();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function changeStatus(id, status) {
    try {
      await request(`/employee/bookings/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setMessage('Статус обновлён');
      load();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function adminCreate(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await request('/admin/resources', {
        method: 'POST',
        body: JSON.stringify({
          name: form.get('name'),
          type: form.get('type'),
          capacity: Number(form.get('capacity'))
        })
      });
      setMessage('Ресурс добавлен');
      setPage(1);
      setAppliedSearch('');
      setSearch('');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function updateUser(userId, changes) {
    try {
      await request(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(changes)
      });
      setAdminUsers(await request('/admin/users'));
      setMessage('Пользователь обновлён');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function saveResource(event) {
    event.preventDefault();
    if (!editingResource) return;
    const form = new FormData(event.currentTarget);
    try {
      await request(`/admin/resources/${editingResource.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.get('name'),
          type: form.get('type'),
          description: form.get('description'),
          capacity: Number(form.get('capacity')),
          imageUrl: form.get('imageUrl')
        })
      });
      setEditingResource(null);
      setMessage('Ресурс обновлён');
      await load();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function downloadReport() {
    if (!reportFrom || !reportTo || reportFrom > reportTo) {
      setMessage('Укажите корректный период отчёта');
      return;
    }

    try {
      const query = new URLSearchParams({ from: reportFrom, to: reportTo });
      const response = await fetch(`${API}/admin/reports.csv?${query.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!response.ok) {
        let errorMessage = 'Не удалось скачать отчёт';
        try {
          const data = await response.json();
          errorMessage = data.error || errorMessage;
        } catch {}
        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `coworking-report-${reportFrom}-${reportTo}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setMessage('CSV-отчёт скачан');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function deleteResource(resourceId) {
    if (!window.confirm('Скрыть этот ресурс из каталога?')) return;
    try {
      await request(`/admin/resources/${resourceId}`, { method: 'DELETE' });
      setMessage('Ресурс скрыт из каталога');
      await load();
    } catch (error) {
      setMessage(error.message);
    }
  }

  function applySearch(event) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (!token) {
    return (
      <main className="auth">
        <section className="panel">
          <h1>Coworking Booking</h1>
          <p>Вход в систему бронирования</p>
          <form onSubmit={login}>
            <label>Email
              <input value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label>Пароль
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <button disabled={loading}>{loading ? 'Входим...' : 'Войти'}</button>
          </form>
          <small>
            Демо: admin@demo.local / employee@demo.local / client@demo.local<br />
            Пароль: DemoPass123!
          </small>
          {message && <p className="error">{message}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="wrap">
      <header>
        <div>
          <h1>Coworking Booking</h1>
          <span>{user?.name} · {user?.role}</span>
        </div>
        <button className="secondary" onClick={logout}>Выйти</button>
      </header>

      {message && <p className="notice">{message}</p>}

      <section className="panel">
        <h2>Каталог мест</h2>
        <form className="catalog-filters" onSubmit={applySearch}>
          <input
            placeholder="Поиск по названию..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <select
            aria-label="Фильтр по типу ресурса"
            value={resourceType}
            onChange={(event) => {
              setResourceType(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Все типы</option>
            <option value="desk">Рабочие места</option>
            <option value="meeting_room">Переговорные</option>
          </select>
          <button type="submit">Найти</button>
        </form>

        <div className="catalog-count">
          Найдено ресурсов: {total}
        </div>

        {loading ? <p>Загрузка...</p> : resources.length === 0 ? (
          <p className="empty-state">По выбранным условиям ничего не найдено.</p>
        ) : (
          <div className="grid">
            {resources.map((resource) => (
              <article className="resource" key={resource.id}>
                {resource.image_url ? (
                  <img
                    className="resource-image"
                    src={resource.image_url}
                    alt={resource.name}
                    loading="lazy"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="photo" aria-label="Изображение отсутствует">⌂</div>
                )}
                <h3>{resource.name}</h3>
                <p>{resource.type === 'desk' ? 'Рабочее место' : 'Переговорная'} · мест: {resource.capacity}</p>
                {resource.description && <p>{resource.description}</p>}

                {user?.role === 'admin' && (
                  <div className="admin-resource-actions">
                    <button type="button" className="secondary" onClick={() => setEditingResource(resource)}>Редактировать</button>
                    <button type="button" className="danger" onClick={() => deleteResource(resource.id)}>Удалить</button>
                  </div>
                )}

                {user?.role === 'client' && (
                  <div className="booking-form">
                    <h4>Забронировать место</h4>
                    <label>Дата
                      <input
                        type="date"
                        min={localDateString(new Date())}
                        value={bookingDate}
                        onChange={(event) => setBookingDate(event.target.value)}
                      />
                    </label>
                    <div className="time-fields">
                      <label>Начало
                        <input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
                      </label>
                      <label>Окончание
                        <input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
                      </label>
                    </div>
                    <div className="availability">
                      <strong>Занято на выбранную дату:</strong>
                      {!availability[resource.id] || availability[resource.id].length === 0 ? (
                        <span>Нет занятых интервалов</span>
                      ) : (
                        <ul>
                          {availability[resource.id].map((interval) => (
                            <li key={interval.id}>{interval.start_time}–{interval.end_time}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => book(resource.id)}
                      disabled={!startTime || !endTime || endTime <= startTime}
                    >
                      Забронировать
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <nav className="pagination" aria-label="Страницы каталога">
            <button
              type="button"
              className="secondary"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Назад
            </button>
            <span>Страница {page} из {totalPages}</span>
            <button
              type="button"
              className="secondary"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Далее
            </button>
          </nav>
        )}
      </section>

      {user?.role === 'client' && (
        <section className="panel">
          <h2>Мои бронирования</h2>
          {bookings.length === 0 ? <p className="empty-state">У вас пока нет бронирований. Выберите ресурс в каталоге, чтобы создать первую бронь.</p> : bookings.map((booking) => (
            <div className="line" key={booking.id}>
              <span>#{booking.id} · {booking.resource_name} · {booking.start_at} · {booking.status}</span>
              {['created', 'confirmed'].includes(booking.status) && (
                <button className="danger" onClick={() => cancel(booking.id)}>Отменить</button>
              )}
            </div>
          ))}
        </section>
      )}

      {['employee', 'admin'].includes(user?.role) && (
        <section className="panel">
          <h2>Панель сотрудника</h2>
          <button onClick={async () => {
            try {
              const rows = await request('/employee/bookings');
              setBookings(rows);
              setEmployeeBookingsLoaded(true);
            } catch (error) {
              setMessage(error.message);
            }
          }}>Загрузить брони на сегодня</button>
          {employeeBookingsLoaded && bookings.length === 0 && (
            <p className="empty-state">На выбранную дату нет заявок на обработку.</p>
          )}
          {bookings.map((booking) => (
            <div className="line" key={booking.id}>
              <span>#{booking.id} · {booking.client_name} · {booking.resource_name} · {booking.status}</span>
              <select defaultValue="" onChange={(event) => changeStatus(booking.id, event.target.value)}>
                <option value="" disabled>Изменить статус</option>
                <option value="confirmed">Подтвердить</option>
                <option value="completed">Завершить</option>
                <option value="cancelled">Отменить</option>
              </select>
            </div>
          ))}
        </section>
      )}

      {user?.role === 'admin' && (
        <section className="panel">
          <h2>Администрирование</h2>
          <h3>Добавить ресурс</h3>
          <form className="inline admin-create-form" onSubmit={adminCreate}>
            <input name="name" placeholder="Название ресурса" required />
            <select name="type">
              <option value="desk">Рабочее место</option>
              <option value="meeting_room">Переговорная</option>
            </select>
            <input name="capacity" type="number" min="1" defaultValue="1" />
            <button>Добавить</button>
          </form>

          {editingResource && (
            <form className="resource-edit-form" onSubmit={saveResource}>
              <h3>Редактирование: {editingResource.name}</h3>
              <label>Название<input name="name" defaultValue={editingResource.name} required /></label>
              <label>Тип
                <select name="type" defaultValue={editingResource.type}>
                  <option value="desk">Рабочее место</option>
                  <option value="meeting_room">Переговорная</option>
                </select>
              </label>
              <label>Вместимость<input name="capacity" type="number" min="1" defaultValue={editingResource.capacity} required /></label>
              <label>Описание<textarea name="description" defaultValue={editingResource.description || ''} rows="2" /></label>
              <label>URL изображения<input name="imageUrl" type="url" defaultValue={editingResource.image_url || ''} /></label>
              <div className="admin-resource-actions">
                <button type="submit">Сохранить изменения</button>
                <button type="button" className="secondary" onClick={() => setEditingResource(null)}>Отмена</button>
              </div>
            </form>
          )}

          <h3>Пользователи</h3>
          {adminUsers.length === 0 ? <p className="empty-state">Пользователей пока нет.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Имя</th><th>Email</th><th>Роль</th><th>Аккаунт</th><th>Действия</th></tr></thead>
                <tbody>
                  {adminUsers.map((adminUser) => (
                    <tr key={adminUser.id}>
                      <td>{adminUser.name}</td>
                      <td>{adminUser.email}</td>
                      <td>
                        <select value={adminUser.role} disabled={Number(adminUser.id) === Number(user?.id)} onChange={(event) => updateUser(adminUser.id, { role: event.target.value })}>
                          <option value="client">Клиент</option>
                          <option value="employee">Сотрудник</option>
                          <option value="admin">Администратор</option>
                        </select>
                      </td>
                      <td>{adminUser.is_blocked ? 'Заблокирован' : 'Активен'}</td>
                      <td>
                        <button type="button" className={adminUser.is_blocked ? 'secondary' : 'danger'} disabled={Number(adminUser.id) === Number(user?.id)} onClick={() => updateUser(adminUser.id, { isBlocked: !Boolean(adminUser.is_blocked) })}>
                          {adminUser.is_blocked ? 'Разблокировать' : 'Заблокировать'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="report-filters">
            <h3>Отчёт по бронированиям</h3>
            <div className="report-date-fields">
              <label>С даты
                <input
                  type="date"
                  value={reportFrom}
                  max={reportTo || undefined}
                  onChange={(event) => setReportFrom(event.target.value)}
                />
              </label>
              <label>По дату включительно
                <input
                  type="date"
                  value={reportTo}
                  min={reportFrom || undefined}
                  onChange={(event) => setReportTo(event.target.value)}
                />
              </label>
            </div>
            <button type="button" onClick={downloadReport}>
              Скачать CSV за выбранный период
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
