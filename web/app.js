'use strict';

const state = { user: null, requests: [], selected: null, detail: null, pending: null };

const labels = { new: 'Новая', in_progress: 'В работе', done: 'Готово' };
const nextStatus = { new: 'in_progress', in_progress: 'done' };

// Какое поле сервера какому элементу формы соответствует.
const fieldIds = {
  'login-form': { login: 'login', password: 'password' },
  'register-form': { login: 'reg-login', email: 'reg-email', password: 'reg-password', password_repeat: 'reg-password-repeat' },
  'code-form': { code: 'code' },
  'create-form': { title: 'title', body: 'body' },
  'message-form': { text: 'text' }
};

const $ = (id) => document.getElementById(id);
const dateText = (value) => new Date(value * 1000).toLocaleString('ru-RU');

function notice(text, isError) {
  const box = $('notice');
  box.textContent = text;
  box.dataset.error = String(Boolean(isError));
}

function clearErrors() {
  document.querySelectorAll('.error').forEach((node) => { node.textContent = ''; });
}

function showError(formId, error) {
  const map = fieldIds[formId] || {};
  const targetId = error.field && map[error.field] ? map[error.field] + '-error' : formId + '-error';
  const box = $(targetId);
  if (!box) {
    notice(error.message, true);
    return;
  }
  box.textContent = error.message;
  if (error.field && map[error.field]) $(map[error.field]).focus();
}

async function api(path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  const options = {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    signal: controller.signal,
    headers: {}
  };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  try {
    const response = await fetch('/api' + path, options);
    let data = null;
    try { data = await response.json(); } catch (error) { data = null; }
    if (!response.ok) {
      if (response.status === 401 && path !== '/login' && path !== '/login/code/verify') closeCabinet();
      const failure = new Error((data && data.error) || 'Запрос не выполнен. Попробуйте ещё раз.');
      failure.field = data && data.field;
      failure.status = response.status;
      throw failure;
    }
    return data || {};
  } catch (error) {
    if (error.name === 'AbortError' || error instanceof TypeError) {
      throw new Error('Нет ответа сервера. Проверьте, что окно с сервером открыто, и повторите действие.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function formAction(form, action) {
  clearErrors();
  const button = form.querySelector('button');
  if (button) button.disabled = true;
  try {
    await action();
  } catch (error) {
    if (error.status === 401) notice('Сеанс завершён. Войдите снова.');
    else showError(form.id, error);
  } finally {
    if (button) button.disabled = false;
  }
}

/* ---------- экраны входа ---------- */

function showTab(name) {
  const isLogin = name === 'login';
  $('panel-login').hidden = !isLogin;
  $('panel-register').hidden = isLogin;
  $('panel-code').hidden = true;
  $('tab-login').setAttribute('aria-selected', String(isLogin));
  $('tab-register').setAttribute('aria-selected', String(!isLogin));
  $('tab-login').classList.toggle('is-active', isLogin);
  $('tab-register').classList.toggle('is-active', !isLogin);
}

function showCodeStep(pending) {
  state.pending = pending;
  $('panel-login').hidden = true;
  $('panel-register').hidden = true;
  $('panel-code').hidden = false;
  $('tab-login').setAttribute('aria-selected', 'false');
  $('tab-register').setAttribute('aria-selected', 'false');
  $('code-target').textContent = 'Письмо отправлено на ' + pending.email + '.';
  const hint = $('code-delivery');
  if (pending.delivery === 'spool') {
    hint.hidden = false;
    hint.textContent = 'Почта не настроена, поэтому письмо сохранено в локальный ящик: папка runtime/mail рядом с server.py. Откройте самый новый файл .eml — в нём код.';
  } else if (pending.delivery === 'smtp') {
    hint.hidden = false;
    hint.textContent = 'Письмо ушло через настроенный почтовый сервер. Проверьте почту.';
  } else if (pending.delivery === 'spool-failed') {
    hint.hidden = false;
    hint.textContent = 'Почтовый сервер не принял письмо. Оно сохранено в runtime/mail — откройте самый новый .eml. Проверьте пароль приложения, доступ по SMTP в настройках почты и совпадение адреса отправителя.';
  } else {
    hint.hidden = true;
    hint.textContent = '';
  }
  $('code').value = '';
  $('code').focus();
}

function closeCabinet() {
  state.user = null;
  state.requests = [];
  state.selected = null;
  state.detail = null;
  state.pending = null;
  $('auth-view').hidden = false;
  $('dashboard').hidden = true;
  $('logout').hidden = true;
  $('identity').textContent = '';
  $('request-list').replaceChildren();
  $('messages').replaceChildren();
  $('history').replaceChildren();
  $('users-body').replaceChildren();
  $('detail').hidden = true;
  $('create-panel').hidden = true;
  $('users-panel').hidden = true;
  $('detail-title').textContent = '';
  $('detail-body').textContent = '';
  $('owner').textContent = '';
  $('list-state').textContent = '';
  $('users-state').textContent = '';
  $('filter').value = '';
  $('create-form').reset();
  $('message-form').reset();
  $('register-form').reset();
  $('login').value = '';
  $('password').value = '';
  $('code').value = '';
  showTab('login');
}

function enter(user) {
  state.user = user;
  $('auth-view').hidden = true;
  $('dashboard').hidden = false;
  $('logout').hidden = false;
  $('identity').textContent = user.label + (user.role === 'operator' ? ' · оператор' : '');
  $('dash-title').textContent = user.role === 'operator' ? 'Заявки клиентов' : 'Мои заявки';
  $('new-request').hidden = user.role !== 'client';
  $('users-panel').hidden = user.role !== 'operator';
  $('create-panel').hidden = true;
  $('detail').hidden = true;
  $('password').value = '';
  $('code').value = '';
}

/* ---------- кабинет ---------- */

function badge(status) {
  const span = document.createElement('span');
  span.className = 'badge';
  span.dataset.status = status;
  span.textContent = labels[status] || status;
  return span;
}

function renderList() {
  const list = $('request-list');
  list.replaceChildren();
  const filter = $('filter').value;
  const visible = state.requests.filter((item) => !filter || item.status === filter);
  if (!visible.length) {
    $('list-state').textContent = state.requests.length
      ? 'С этими условиями ничего не найдено. Выберите другой статус.'
      : 'Здесь пока нет заявок. Создайте первую кнопкой «Новая заявка».';
    return;
  }
  $('list-state').textContent = 'Найдено: ' + visible.length;
  for (const item of visible) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'request-item';
    button.setAttribute('aria-current', String(item.id === state.selected));
    const title = document.createElement('strong');
    title.textContent = '#' + item.id + ' · ' + item.title;
    const meta = document.createElement('small');
    meta.textContent = (state.user.role === 'operator' ? item.owner_label + ' · ' : '') + dateText(item.updated_at);
    button.append(title, badge(item.status), meta);
    button.addEventListener('click', () => {
      openRequest(item.id).catch((error) => notice(error.message, true));
    });
    list.append(button);
  }
}

async function loadUsers() {
  $('users-state').textContent = 'Загружаем список…';
  try {
    const data = await api('/users');
    renderUsers(data.users || []);
    $('users-state').textContent = 'Всего входов: ' + (data.users || []).length;
  } catch (error) {
    $('users-state').textContent = 'Не удалось получить список: ' + error.message;
  }
}

function renderUsers(users) {
  const body = $('users-body');
  body.replaceChildren();
  for (const item of users) {
    const row = document.createElement('tr');

    const login = document.createElement('td');
    login.textContent = item.login;

    const label = document.createElement('td');
    label.textContent = item.label;

    const roleCell = document.createElement('td');
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Роль для ' + item.login);
    for (const [value, text] of [['client', 'Клиент'], ['operator', 'Оператор']]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      option.selected = item.role === value;
      select.append(option);
    }
    roleCell.append(select);

    const mail = document.createElement('td');
    mail.textContent = item.email || '—';

    const total = document.createElement('td');
    total.textContent = String(item.requests || 0);

    const actions = document.createElement('td');
    actions.className = 'row-actions';

    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = 'Сохранить роль';
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        await api('/users/' + item.id + '/role', { role: select.value });
        notice('Роль пользователя ' + item.login + ' обновлена.');
        await loadUsers();
      } catch (error) {
        notice(error.message, true);
      } finally {
        save.disabled = false;
      }
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Удалить';
    remove.addEventListener('click', async () => {
      if (!window.confirm('Удалить вход ' + item.login + '? Действие необратимо.')) return;
      remove.disabled = true;
      try {
        await api('/users/' + item.id + '/delete', {});
        notice('Пользователь ' + item.login + ' удалён.');
        await loadUsers();
      } catch (error) {
        notice(error.message, true);
      } finally {
        remove.disabled = false;
      }
    });

    actions.append(save, remove);
    row.append(login, label, roleCell, mail, total, actions);
    body.append(row);
  }
}

async function openRequest(id) {
  const data = await api('/requests/' + id);
  state.selected = id;
  state.detail = data;
  renderList();

  const request = data.request;
  $('create-panel').hidden = true;
  $('detail').hidden = false;
  $('detail-title').textContent = '#' + id + ' · ' + request.title;
  $('detail-status').textContent = labels[request.status] || request.status;
  $('detail-status').dataset.status = request.status;
  $('detail-body').textContent = request.body;
  $('owner').textContent = 'Заявитель: ' + request.owner_label;

  const history = $('history');
  history.replaceChildren();
  for (const entry of data.history) {
    const item = document.createElement('li');
    item.textContent = (labels[entry.status] || entry.status) + ' · ' + entry.actor_label + ' · ' + dateText(entry.created_at);
    history.append(item);
  }

  const messages = $('messages');
  messages.replaceChildren();
  if (!data.messages.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = 'Сообщений пока нет. Можно задать вопрос по этой заявке.';
    messages.append(empty);
  }
  for (const message of data.messages) {
    const article = document.createElement('article');
    article.className = 'message';
    const author = document.createElement('strong');
    author.textContent = message.author_label;
    const text = document.createElement('p');
    text.textContent = message.text;
    const time = document.createElement('small');
    time.textContent = dateText(message.created_at);
    article.append(author, text, time);
    messages.append(article);
  }

  const canAdvance = state.user.role === 'operator' && Boolean(nextStatus[request.status]);
  $('status-panel').hidden = !canAdvance;
  $('advance').textContent = canAdvance ? 'Перевести: ' + labels[nextStatus[request.status]] : '';
  $('message-form').hidden = request.status === 'done';
  $('closed').hidden = request.status !== 'done';
}

async function refresh() {
  const data = await api('/requests');
  state.requests = data.requests || [];
  renderList();
  if (state.selected && state.requests.some((item) => item.id === state.selected)) {
    await openRequest(state.selected);
  }
  if (state.user && state.user.role === 'operator') await loadUsers();
}

/* ---------- действия ---------- */

$('tab-login').addEventListener('click', () => showTab('login'));
$('tab-register').addEventListener('click', () => showTab('register'));
$('code-back').addEventListener('click', () => { state.pending = null; showTab('login'); notice(''); });

$('login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  formAction(event.currentTarget, async () => {
    const data = await api('/login', {
      login: $('login').value.trim(),
      password: $('password').value
    });
    enter(data.user);
    notice('Вход выполнен.');
    await refresh();
  });
});

$('to-code-login').addEventListener('click', () => {
  clearErrors();
  const value = $('login').value.trim();
  if (!value) {
    $('login-error').textContent = 'Введите логин или почту, чтобы получить код.';
    $('login').focus();
    return;
  }
  const button = $('to-code-login');
  button.disabled = true;
  api('/login/code', { login: value })
    .then((data) => showCodeStep({ purpose: 'login', login: value, email: data.email, delivery: data.delivery }))
    .catch((error) => notice(error.message, true))
    .finally(() => { button.disabled = false; });
});

$('register-form').addEventListener('submit', (event) => {
  event.preventDefault();
  formAction(event.currentTarget, async () => {
    const data = await api('/register', {
      login: $('reg-login').value.trim(),
      email: $('reg-email').value.trim(),
      password: $('reg-password').value,
      password_repeat: $('reg-password-repeat').value
    });
    showCodeStep({ purpose: 'register', login: $('reg-login').value.trim().toLowerCase(), email: data.email, delivery: data.delivery });
  });
});

$('code-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const pending = state.pending;
  if (!pending) {
    showTab('login');
    return;
  }
  formAction(event.currentTarget, async () => {
    const path = pending.purpose === 'register' ? '/register/verify' : '/login/code/verify';
    const data = await api(path, { login: pending.login, code: $('code').value.trim() });
    state.pending = null;
    showTab('login');
    enter(data.user);
    notice('Код подтверждён. Вы вошли в портал.');
    await refresh();
  });
});

$('logout').addEventListener('click', async () => {
  try {
    await api('/logout', {});
  } catch (error) {
    notice(error.message, true);
  }
  closeCabinet();
  notice('Вы вышли из портала.');
  $('login').focus();
});

$('new-request').addEventListener('click', () => {
  state.selected = null;
  state.detail = null;
  $('detail').hidden = true;
  $('create-panel').hidden = false;
  renderList();
  $('title').focus();
});

$('create-form').addEventListener('submit', (event) => {
  event.preventDefault();
  formAction(event.currentTarget, async () => {
    const data = await api('/requests', {
      title: $('title').value.trim(),
      body: $('body').value.trim()
    });
    $('create-form').reset();
    notice('Заявка #' + data.id + ' сохранена.');
    await refresh();
    await openRequest(data.id);
  });
});

$('message-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const target = state.selected;
  if (!target) return;
  formAction(event.currentTarget, async () => {
    await api('/requests/' + target + '/messages', { text: $('text').value.trim() });
    $('message-form').reset();
    notice('Сообщение сохранено.');
    await refresh();
  });
});

$('filter').addEventListener('change', renderList);

$('refresh').addEventListener('click', () => {
  refresh()
    .then(() => notice('Список обновлён.'))
    .catch((error) => notice(error.message, true));
});

$('advance').addEventListener('click', async () => {
  const target = state.selected;
  const detail = state.detail;
  if (!target || !detail) return;
  const wanted = nextStatus[detail.request.status];
  if (!wanted) return;
  const button = $('advance');
  button.disabled = true;
  try {
    await api('/requests/' + target + '/status', { status: wanted });
    notice('Статус сохранён.');
    await refresh();
  } catch (error) {
    notice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

/* ---------- старт ---------- */

api('/me')
  .then(async (data) => {
    enter(data.user);
    await refresh();
  })
  .catch((error) => {
    closeCabinet();
    if (error.status !== 401) notice(error.message, true);
  });
