window.PortalCommon = (function () {
  const SESSION_KEY = 'pan_jwt_session';
  const SESSION_MS = 30 * 60 * 1000; // 30-minute auto-login

  function saveAuth(token, user) {
    const expiresAt = Date.now() + SESSION_MS;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ token, user, expiresAt }));
  }

  function getSession() {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.token || !parsed.user || !parsed.expiresAt || Date.now() > Number(parsed.expiresAt)) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return parsed;
    } catch {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
  }

  function getToken() {
    const s = getSession();
    return s ? s.token : null;
  }

  function getUser() {
    const s = getSession();
    return s ? s.user : null;
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('pan_admin_token');
    localStorage.removeItem('pan_admin_user');
    window.location.replace('/auth/login.html');
  }

  function requireAdminAuth() {
    const user = getUser();
    if (!user || user.role !== 'admin') {
      logout();
      return null;
    }
    return user;
  }

  async function apiFetch(url, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));

    if (res.status === 401 && !options.skipAuthRedirect) {
      logout();
      throw new Error(data.error || 'Session expired. Please login again.');
    }
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }

  function applySettingsToDom(settings = {}) {
    if (settings.primary_color) {
      document.documentElement.style.setProperty('--primary', settings.primary_color);
    }
    if (settings.site_name) {
      document.querySelectorAll('[data-logo-text]').forEach((el) => {
        el.textContent = settings.site_name;
      });
    }
  }

  async function loadAndApplySiteSettings() {
    try {
      const user = getUser();
      if (!user || user.role !== 'admin') return;
      const res = await apiFetch('/api/admin/settings', { skipAuthRedirect: true });
      if (res && res.settings) applySettingsToDom(res.settings);
    } catch {
      // Ignore if not logged in as admin
    }
  }

  function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.textContent = message;
    toast.style.cssText = `
      position:fixed; bottom:20px; right:20px; z-index:9999;
      padding:12px 18px; border-radius:8px; color:#fff; font-weight:600; font-size:14px;
      background:${type === 'error' ? '#dc2626' : '#16a34a'}; box-shadow:0 4px 12px rgba(0,0,0,0.18);
    `;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  function statusBadgeHtml(status) {
    const map = {
      Pending: 'badge-pending',
      Applied: 'badge-applied',
      Completed: 'badge-completed',
      'Re-upload Required': 'badge-reupload'
    };
    return `<span class="badge ${map[status] || ''}">${status || 'Pending'}</span>`;
  }

  return {
    saveAuth,
    getSession,
    getToken,
    getUser,
    logout,
    requireAdminAuth,
    apiFetch,
    applySettingsToDom,
    loadAndApplySiteSettings,
    showToast,
    statusBadgeHtml
  };
})();