(function () {
  const C = window.PortalCommon;
  const user = C ? C.requireAdminAuth() : null;
  if (!user) return;

  function qs(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderAdminHeader() {
    const topbar = document.querySelector('.topbar');
    if (!topbar) return;

    const currentPath = window.location.pathname;
    const links = [
      { href: '/admin/dashboard.html', label: 'Dashboard' },
      { href: '/admin/applications.html', label: 'Applications' },
      { href: '/admin/customers.html', label: 'Customers' },
      { href: '/admin/service-manager.html', label: 'Services' },
      { href: '/admin/payment-settings.html', label: 'Payments' },
      { href: '/admin/site-customizer.html', label: 'Site Customizer' },
      { href: '/admin/tickets.html', label: 'Tickets' },
      { href: '/admin/todo-list.html', label: 'To-Do' }
    ];

    const navHtml = links
      .map((item) => {
        const active = currentPath.endsWith(item.href) ? ' active' : '';
        return `<a href="${item.href}" class="admin-nav-link${active}">${escapeHtml(item.label)}</a>`;
      })
      .join('');

    topbar.innerHTML = `
      <div class="admin-brand" data-logo-text>Srikanth Online Seva — Admin</div>
      <nav class="admin-nav" aria-label="Admin Navigation">${navHtml}</nav>
      <div class="admin-actions">
        <span class="admin-user-chip">${escapeHtml(user.name || user.phone || 'Admin')}</span>
        <button type="button" id="adminLogoutBtn" class="btn-secondary btn-sm">Logout</button>
      </div>
    `;

    const logoutBtn = qs('adminLogoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => C.logout());
    }
  }

  async function loadDashboardStats() {
    try {
      const data = await C.apiFetch('/api/admin/stats');
      const s = data.stats || data;
      if (qs('statTodo')) qs('statTodo').textContent = s.todo_count ?? 0;
      if (qs('statTotal')) qs('statTotal').textContent = s.total_applications ?? 0;
      if (qs('statApplied')) qs('statApplied').textContent = s.applied_count ?? 0;
      if (qs('statCompleted')) qs('statCompleted').textContent = s.completed_count ?? 0;
      if (qs('statRevenue')) qs('statRevenue').textContent = `₹${Number(s.total_revenue || 0).toFixed(2)}`;
    } catch (err) {
      C.showToast(err.message || 'Failed to load stats', 'error');
    }
  }

  async function loadApplications(endpoint = '/api/admin/applications') {
    const container = qs('applicationsList') || qs('applicationsTableBody') || qs('todoList');
    if (!container) return;

    try {
      const search = qs('searchInput')?.value?.trim() || '';
      const status = qs('statusFilter')?.value || 'All';
      const service = qs('serviceFilter')?.value || 'All';

      const sep = endpoint.includes('?') ? '&' : '?';
      const url =
        endpoint === '/api/admin/todo'
          ? endpoint
          : `${endpoint}${sep}search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}&service=${encodeURIComponent(service)}`;

      const data = await C.apiFetch(url);
      const apps = Array.isArray(data.applications) ? data.applications : Array.isArray(data) ? data : [];

      if (!apps.length) {
        container.innerHTML = `<div class="empty-state">No applications found.</div>`;
        return;
      }

      const token = encodeURIComponent(C.getToken() || '');
      container.innerHTML = apps
        .map((app) => {
          const rawId = app.unique_app_id || app.uniqueAppId || app._id;
          const encodedId = encodeURIComponent(rawId);
          const isCompleted = app.status === 'Completed';
          return `
            <div class="app-card" data-app-id="${escapeHtml(rawId)}">
              <div class="app-card-top">
                <div>
                  <strong>${escapeHtml(rawId)}</strong> — ${escapeHtml(app.service_name || app.serviceName || 'Service')}
                  <div class="muted-text">
                    Customer: <strong>${escapeHtml(app.customer_name || app.customerName || '-')}</strong> (${escapeHtml(app.customer_phone || app.customerPhone || '-')}) |
                    Amount: <strong>₹${Number(app.payment_amount ?? app.amountPaid ?? 0)}</strong> |
                    Order: ${escapeHtml(app.order_id || app.orderId || '-')} | UTR: ${escapeHtml(app.gateway_payment_id || app.utrNumber || '-')}
                  </div>
                </div>
                <div>${C.statusBadgeHtml(app.status)}</div>
              </div>

              <div class="app-meta-grid">
                <div><strong>App No:</strong> ${escapeHtml(app.application_number || app.officialAppNo || '-')}</div>
                <div><strong>Tracking DOB:</strong> ${escapeHtml(app.tracking_dob || app.trackingDob || '-')}</div>
                <div><strong>Tracking Link:</strong> ${
                  app.tracking_link || app.trackingLink
                    ? `<a href="${escapeHtml(app.tracking_link || app.trackingLink)}" target="_blank" rel="noopener">Open Link</a>`
                    : '-'
                }</div>
              </div>

              <div class="complete-form-box">
                <input type="text" class="inp-app-no" placeholder="Official Application No." value="${escapeHtml(app.application_number || app.officialAppNo || '')}">
                <input type="text" class="inp-track-dob" placeholder="Tracking DOB (DD/MM/YYYY)" value="${escapeHtml(app.tracking_dob || app.trackingDob || '')}">
                <input type="url" class="inp-track-link" placeholder="Tracking Portal URL (https://...)" value="${escapeHtml(app.tracking_link || app.trackingLink || '')}">
                <button type="button" class="btn-complete-app" data-id="${escapeHtml(rawId)}">
                  ${isCompleted ? 'Update Completed' : 'Mark Completed'}
                </button>
              </div>

              <div class="app-actions-row">
                <a class="btn-secondary btn-sm" href="/api/admin/applications/${encodedId}/download-zip?token=${token}" target="_blank">
                  Download ZIP
                </a>
                <button type="button" class="btn-warning btn-sm btn-reupload" data-id="${escapeHtml(rawId)}">
                  Request Re-upload
                </button>
              </div>
            </div>
          `;
        })
        .join('');

      container.querySelectorAll('.btn-complete-app').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uniqueAppId = btn.getAttribute('data-id');
          const card = btn.closest('.app-card');
          const application_number = card.querySelector('.inp-app-no')?.value?.trim() || '';
          const tracking_dob = card.querySelector('.inp-track-dob')?.value?.trim() || '';
          const tracking_link = card.querySelector('.inp-track-link')?.value?.trim() || '';

          if (!application_number) {
            C.showToast('Please enter the official application number.', 'error');
            return;
          }

          btn.disabled = true;
          const origText = btn.textContent;
          btn.textContent = 'Saving...';

          try {
            await C.apiFetch(`/api/admin/applications/${encodeURIComponent(uniqueAppId)}/complete`, {
              method: 'PUT',
              body: JSON.stringify({ application_number, tracking_dob, tracking_link })
            });
            C.showToast(`Application ${uniqueAppId} marked as Completed!`);
            await loadApplications(endpoint);
            await loadDashboardStats();
          } catch (err) {
            C.showToast(err.message || 'Failed to mark completed', 'error');
            btn.disabled = false;
            btn.textContent = origText;
          }
        });
      });

      container.querySelectorAll('.btn-reupload').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uniqueAppId = btn.getAttribute('data-id');
          const reason = window.prompt('Enter reason for document re-upload:', 'Please upload clear, uncropped documents.');
          if (reason === null) return;

          try {
            await C.apiFetch(`/api/admin/applications/${encodeURIComponent(uniqueAppId)}/request-reupload`, {
              method: 'POST',
              body: JSON.stringify({ reason: reason.trim() || 'Please re-upload clear documents.' })
            });
            C.showToast(`Re-upload requested for ${uniqueAppId}`);
            await loadApplications(endpoint);
          } catch (err) {
            C.showToast(err.message || 'Failed to request re-upload', 'error');
          }
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message || 'Error loading applications')}</div>`;
    }
  }

  async function fetchCustomersList() {
    const endpoints = ['/api/admin/customers', '/api/customer-admin/customers', '/api/admin/users'];
    let lastError = null;

    for (const url of endpoints) {
      try {
        const data = await C.apiFetch(url, { skipAuthRedirect: true });
        if (Array.isArray(data.customers)) return data.customers;
        if (Array.isArray(data.users)) return data.users;
        if (Array.isArray(data)) return data;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error('Could not load customers list');
  }

  async function loadCustomers() {
    const target = qs('customersList') || qs('customersTableBody');
    if (!target) return;

    try {
      const search = (qs('customerSearch')?.value || '').trim().toLowerCase();
      let customers = await fetchCustomersList();

      if (search) {
        customers = customers.filter(
          (u) =>
            String(u.name || '').toLowerCase().includes(search) ||
            String(u.phone || '').toLowerCase().includes(search) ||
            String(u.email || '').toLowerCase().includes(search)
        );
      }

      if (!customers.length) {
        target.innerHTML = `<div class="empty-state">No customers found.</div>`;
        return;
      }

      target.innerHTML = customers
        .map((c) => {
          const id = c._id || c.id;
          const status = c.accountStatus || 'active';
          const isBlocked = status === 'blocked' || status === 'suspended';
          return `
            <div class="customer-row" data-user-id="${escapeHtml(id)}">
              <div>
                <strong>${escapeHtml(c.name || 'Customer')}</strong>
                <div class="muted-text">Phone: ${escapeHtml(c.phone || '-')} | Email: ${escapeHtml(c.email || '-')}</div>
              </div>
              <div>
                <span class="badge ${isBlocked ? 'badge-reupload' : 'badge-completed'}">${escapeHtml(status)}</span>
              </div>
              <div class="customer-actions">
                <button type="button" class="btn-secondary btn-sm btn-edit-phone" data-id="${escapeHtml(id)}" data-phone="${escapeHtml(c.phone || '')}">
                  Update Phone
                </button>
                <button type="button" class="${isBlocked ? 'btn-primary' : 'btn-warning'} btn-sm btn-toggle-block" data-id="${escapeHtml(id)}" data-blocked="${isBlocked ? '1' : '0'}">
                  ${isBlocked ? 'Unblock' : 'Block'}
                </button>
              </div>
            </div>
          `;
        })
        .join('');

      target.querySelectorAll('.btn-edit-phone').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const userId = btn.getAttribute('data-id');
          const oldPhone = btn.getAttribute('data-phone') || '';
          const newPhone = window.prompt('Enter updated mobile number:', oldPhone);
          if (!newPhone || !newPhone.trim() || newPhone.trim() === oldPhone) return;

          try {
            await C.apiFetch(`/api/admin/customers/${encodeURIComponent(userId)}/phone`, {
              method: 'PUT',
              body: JSON.stringify({ phone: newPhone.trim() })
            });
            C.showToast('Customer phone number updated!');
            await loadCustomers();
          } catch (err) {
            C.showToast(err.message || 'Failed to update phone', 'error');
          }
        });
      });

      target.querySelectorAll('.btn-toggle-block').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const userId = btn.getAttribute('data-id');
          const currentlyBlocked = btn.getAttribute('data-blocked') === '1';
          const nextStatus = currentlyBlocked ? 'active' : 'blocked';

          try {
            await C.apiFetch(`/api/admin/customers/${encodeURIComponent(userId)}/status`, {
              method: 'PUT',
              body: JSON.stringify({ accountStatus: nextStatus })
            });
            C.showToast(`Customer ${currentlyBlocked ? 'unblocked' : 'blocked'}!`);
            await loadCustomers();
          } catch (err) {
            C.showToast(err.message || 'Failed to update account status', 'error');
          }
        });
      });
    } catch (err) {
      target.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message || 'Failed to load customers')}</div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    renderAdminHeader();
    if (C.loadAndApplySiteSettings) {
      await C.loadAndApplySiteSettings();
    }

    if (qs('statTodo') || qs('statTotal')) {
      await loadDashboardStats();
    }
    if (qs('todoList')) {
      await loadApplications('/api/admin/todo');
    } else if (qs('applicationsList') || qs('applicationsTableBody')) {
      await loadApplications('/api/admin/applications');
    }
    if (qs('customersList') || qs('customersTableBody')) {
      await loadCustomers();
      qs('customerSearch')?.addEventListener('input', () => loadCustomers());
    }
    qs('searchInput')?.addEventListener('input', () => loadApplications('/api/admin/applications'));
    qs('statusFilter')?.addEventListener('change', () => loadApplications('/api/admin/applications'));
    qs('serviceFilter')?.addEventListener('change', () => loadApplications('/api/admin/applications'));
  });
})();