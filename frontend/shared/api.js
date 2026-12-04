const SESSION_KEY = 'pan_jwt_session';

function saveSession(data) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(data));
}

function getSession() {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  const s = JSON.parse(raw);
  if (Date.now() > s.expiresAt) {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
  return s;
}

function logout() {
  localStorage.removeItem(SESSION_KEY);
  window.location.href = '/auth/login.html';
}

async function apiFetch(url, options = {}) {
  const s = getSession();
  const headers = options.headers || {};
  if (s) headers['Authorization'] = 'Bearer ' + s.token;
  if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) { logout(); return; }
  return res;
}