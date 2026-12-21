(function () {
  /* ======================================================================
     0. RENDER BACKEND API CLIENT
     Configure API_BASE_URL in config.js
     Expected endpoints:
       POST   /auth/login            -> { token, user }
       POST   /auth/register         -> { token, user }
       GET    /reports               -> [report, ...]
       POST   /reports               -> report
       POST   /reports/:id/upvote    -> report
       PATCH  /reports/:id/verify    -> report
       DELETE /reports/:id           -> { ok: true }
       GET    /tips                  -> [tip, ...]
       PATCH  /tips/:id/bookmark     -> tip
       GET    /advisories            -> [advisory, ...]
       POST   /advisories            -> advisory
       PATCH  /profile               -> user
     ====================================================================== */
  const API_CONFIG = window.GRIDWATCH_CONFIG || { API_BASE_URL: '' };

  async function apiFetch(endpoint, options = {}) {
    const baseUrl = (API_CONFIG.API_BASE_URL || '').replace(/\/+$/, '');
    if (!baseUrl || baseUrl.includes('YOUR-RENDER-SERVICE')) {
      throw new Error('API_BASE_URL is not configured in config.js');
    }

    const token = localStorage.getItem('gridwatch_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    };

    const response = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers
    });

    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      try {
        const errBody = await response.json();
        message = errBody.message || errBody.error || message;
      } catch {
        // Use default HTTP status message
      }
      throw new Error(message);
    }

    if (response.status === 204) return null;
    return response.json();
  }

  /* ======================================================================
     1. APPLICATION STATE (LOADED FROM BACKEND API)
     ====================================================================== */
  let currentUser = {
    name: '',
    email: '',
    area: '',
    backup: 'Inverter',
    role: 'user'
  };

  let registeredUsersCount = 0;
  let selectedFormStatus = 'Power On';
  let activeTipCategory = 'ALL';
  let editingAdvisoryId = null;

  let reports = [];
  let advisories = [];
  let tips = [];

  /* ======================================================================
     2. DOM REFERENCES
     ====================================================================== */
  const authView = document.getElementById('authView');
  const dashboardView = document.getElementById('dashboardView');
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const authSubtitle = document.getElementById('authSubtitle');
  const toastBanner = document.getElementById('toastBanner');

  /* ======================================================================
     3. HELPER FUNCTIONS
     ====================================================================== */
  function showToast(msg) {
    toastBanner.textContent = msg;
    toastBanner.classList.add('show');
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => {
      toastBanner.classList.remove('show');
    }, 3200);
  }

  function formatTimeAgo(minutes) {
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hrs = Math.floor(minutes / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  }

  function getStatusClass(status) {
    if (status === 'Power On') return 'on';
    if (status === 'Low Voltage') return 'low';
    return 'outage';
  }

  function enterDashboard(userObj) {
    currentUser = { ...currentUser, ...userObj };
    localStorage.setItem('gridwatch_user', JSON.stringify(currentUser));
    window.location.href = 'feed.html';
  }

  function syncUserUI() {
    const navAreaSummary = document.getElementById('navAreaSummary');
    if (navAreaSummary) navAreaSummary.textContent = `${currentUser.area} • ${currentUser.backup}`;
    const adminNavTab = document.getElementById('adminNavTab');
    const navAdminBadge = document.getElementById('navAdminBadge');

    if (adminNavTab && navAdminBadge) {
      if (currentUser.role === 'admin') {
        adminNavTab.classList.remove('hidden');
        navAdminBadge.classList.remove('hidden');
      } else {
        adminNavTab.classList.add('hidden');
        navAdminBadge.classList.add('hidden');
      }
    }

    const reportAreaInput = document.getElementById('reportAreaInput');
    if (reportAreaInput) reportAreaInput.value = currentUser.area;
    const profileNameInput = document.getElementById('profileNameInput');
    if (profileNameInput) profileNameInput.value = currentUser.name;
    const profileEmailInput = document.getElementById('profileEmailInput');
    if (profileEmailInput) profileEmailInput.value = currentUser.email;
    const profileAreaInput = document.getElementById('profileAreaInput');
    if (profileAreaInput) profileAreaInput.value = currentUser.area;
    const profileBackupSelect = document.getElementById('profileBackupSelect');
    if (profileBackupSelect) profileBackupSelect.value = currentUser.backup;
  }

  function switchTab(tabId) {
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.add('hidden');
    });
    document.getElementById(tabId).classList.remove('hidden');

    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
  }

  /* ======================================================================
     4. RENDER FUNCTIONS (FEED, AREA SUMMARY, TIPS, ADMIN)
     ====================================================================== */
  function renderAreaSummary() {
    const areaReports = reports.filter(
      (r) => r.area.toLowerCase().includes(currentUser.area.toLowerCase()) && r.minutesAgo <= 1440
    );
    document.getElementById('summaryAreaTitle').textContent = currentUser.area;
    document.getElementById('summaryReportCount').textContent = `${areaReports.length} logs (24h)`;
    document.getElementById('summaryBackupVal').textContent = currentUser.backup;

    const consensusPill = document.getElementById('areaConsensusPill');
    const consensusText = document.getElementById('areaConsensusText');
    const adviceText = document.getElementById('summaryAdviceText');

    const latest = areaReports[0];
    const status = latest ? latest.status : 'Power On';
    consensusPill.className = `status-pill ${getStatusClass(status)}`;
    consensusText.textContent = status;

    if (status === 'Outage') {
      adviceText.textContent = `Active outage reported in ${currentUser.area}. Switch essential devices to your ${currentUser.backup} setup.`;
    } else if (status === 'Low Voltage') {
      adviceText.textContent = `Voltage fluctuations reported in ${currentUser.area}. Disconnect sensitive appliances until supply stabilizes.`;
    } else {
      adviceText.textContent = `Grid supply in ${currentUser.area} looks stable based on recent community reports.`;
    }
  }

  function renderFeed() {
    const searchQuery = document.getElementById('searchAreaInput').value.trim().toLowerCase();
    const statusFilter = document.getElementById('filterStatusSelect').value;
    const sortBy = document.getElementById('sortRecencySelect').value;

    let filtered = reports.filter((r) => {
      const matchesArea = r.area.toLowerCase().includes(searchQuery) || r.notes.toLowerCase().includes(searchQuery);
      const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;
      const matchesRecency = sortBy !== 'last24h' || r.minutesAgo <= 1440;
      return matchesArea && matchesStatus && matchesRecency;
    });

    if (sortBy === 'upvotes') {
      filtered.sort((a, b) => b.upvotes - a.upvotes);
    } else {
      filtered.sort((a, b) => a.minutesAgo - b.minutesAgo);
    }

    const container = document.getElementById('reportsListContainer');
    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="mist-card-dark card-pad" style="text-align: center; color: var(--text-mist);">
          No power status reports match your current filter. Try clearing the search or posting a new update!
        </div>
      `;
      return;
    }

    container.innerHTML = filtered
      .map(
        (r) => `
        <article class="mist-card-dark report-card">
          <div class="report-top">
            <div>
              <div class="report-area">${r.area}</div>
              <div class="report-meta">Reported by ${r.author} &bull; ${formatTimeAgo(r.minutesAgo)}</div>
            </div>
            <div class="report-badges">
              ${
                r.verified
                  ? `<span class="verified-badge">&#10003; Admin Verified</span>`
                  : ''
              }
              <span class="status-pill ${getStatusClass(r.status)}">
                <span class="status-dot"></span>
                ${r.status}
              </span>
            </div>
          </div>
          <p class="report-notes">${r.notes}</p>
          <div class="report-footer">
            <span>Community Reliability Check</span>
            <button type="button" class="upvote-btn ${r.upvotedByUser ? 'upvoted' : ''}" data-upvote-id="${r.id}">
              &#9650; Confirm (${r.upvotes})
            </button>
          </div>
        </article>
      `
      )
      .join('');
  }

  function renderTipsAndAdvisories() {
    const advContainer = document.getElementById('officialAdvisoriesContainer');
    advContainer.innerHTML = advisories
      .map(
        (adv) => `
        <div class="mist-card-dark advisory-card">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 0.35rem;">
            ${adv.date}
          </div>
          <h3 style="font-size: 1rem; font-weight: 600; margin-bottom: 0.4rem;">${adv.title}</h3>
          <p style="font-size: 0.85rem; color: var(--text-mist);">${adv.body}</p>
        </div>
      `
      )
      .join('');

    const filteredTips = tips.filter((t) => {
      if (activeTipCategory === 'ALL') return true;
      if (activeTipCategory === 'BOOKMARKED') return t.bookmarked;
      return t.category === activeTipCategory;
    });

    const tipsContainer = document.getElementById('tipsGridContainer');
    if (filteredTips.length === 0) {
      tipsContainer.innerHTML = `
        <div class="mist-card-dark card-pad" style="grid-column: 1 / -1; text-align: center; color: var(--text-mist);">
          No bookmarked guides yet. Click "Bookmark" on any energy-saving tip to save it here.
        </div>
      `;
      return;
    }

    tipsContainer.innerHTML = filteredTips
      .map(
        (tip) => `
        <div class="mist-card-dark tip-card">
          <div>
            <div class="tip-header" style="margin-bottom: 0.75rem;">
              <span class="tip-tag">${tip.category}</span>
              <button type="button" class="bookmark-btn ${tip.bookmarked ? 'saved' : ''}" data-bookmark-id="${tip.id}">
                ${tip.bookmarked ? '&#9733; Bookmarked' : '&#9734; Bookmark'}
              </button>
            </div>
            <h3 style="font-size: 1rem; font-weight: 600; margin-bottom: 0.45rem;">${tip.title}</h3>
            <p style="font-size: 0.85rem; color: var(--text-mist);">${tip.body}</p>
          </div>
        </div>
      `
      )
      .join('');

    const advList = document.getElementById('adminAdvisoriesList');
    if (advList) {
      advList.innerHTML = advisories.map((a) => `
        <div class="mod-item">
          <div style="flex: 1; min-width: 160px;">
            <div style="font-weight: 600; font-size: 0.88rem;">${a.title}</div>
            <div style="font-size: 0.76rem; color: var(--text-muted); margin-top: 0.15rem;">${a.date}</div>
          </div>
          <div class="mod-actions">
            <button type="button" class="btn-ghost" data-edit-adv-id="${a.id}">Edit</button>
          </div>
        </div>
      `).join('');
    }
  }

  function renderAdminPanel() {
    document.getElementById('metricTotalReports').textContent = reports.length;
    const activeOutageZones = new Set(
      reports.filter((r) => r.status === 'Outage' || r.status === 'Low Voltage').map((r) => r.area)
    );
    document.getElementById('metricOutageAreas').textContent = activeOutageZones.size;
    document.getElementById('metricUsersCount').textContent = registeredUsersCount;

    const modList = document.getElementById('adminModerationList');
    modList.innerHTML = reports
      .map(
        (r) => `
        <div class="mod-item">
          <div style="flex: 1; min-width: 210px;">
            <div style="font-weight: 600; font-size: 0.92rem;">
              ${r.area} &mdash; <span style="opacity: 0.85;">${r.status}</span>
              ${r.verified ? '<span class="verified-badge" style="margin-left: 0.4rem;">Verified</span>' : ''}
            </div>
            <div style="font-size: 0.8rem; color: var(--text-mist); margin-top: 0.2rem;">${r.notes}</div>
          </div>
          <div class="mod-actions">
            <button type="button" class="btn-ghost" data-verify-id="${r.id}">
              ${r.verified ? 'Unverify' : 'Verify'}
            </button>
            <button type="button" class="btn-danger-ghost" data-delete-id="${r.id}">
              Remove
            </button>
          </div>
        </div>
      `
      )
      .join('');
  }

  function renderAll() {
    if (document.getElementById('summaryAreaTitle')) renderAreaSummary();
    if (document.getElementById('reportsListContainer')) renderFeed();
    if (document.getElementById('tipsGridContainer')) renderTipsAndAdvisories();
    if (document.getElementById('adminModerationList')) renderAdminPanel();
  }

  if (dashboardView) {
    try {
      const saved = localStorage.getItem('gridwatch_user');
      if (!saved) {
        window.location.href = 'index.html';
        return;
      }
      currentUser = { ...currentUser, ...JSON.parse(saved) };
    } catch {
      localStorage.removeItem('gridwatch_user');
      window.location.href = 'index.html';
      return;
    }
    if (document.getElementById('adminModerationList') && currentUser.role !== 'admin') {
      window.location.href = 'feed.html';
      return;
    }
    syncUserUI();
    renderAll();
    loadLivePageData();
  }

  async function loadLivePageData() {
    try {
      if (document.getElementById('reportsListContainer')) {
        const data = await apiFetch('/reports');
        if (Array.isArray(data?.reports)) reports = data.reports;
        renderAll();
      }
      if (document.getElementById('tipsGridContainer')) {
        const [tipsData, advData] = await Promise.all([apiFetch('/tips'), apiFetch('/advisories')]);
        if (Array.isArray(tipsData?.tips)) tips = tipsData.tips;
        if (Array.isArray(advData?.advisories)) advisories = advData.advisories;
        renderTipsAndAdvisories();
      }
      if (document.getElementById('adminModerationList')) {
        const [reportsData, advData, metrics] = await Promise.all([
          apiFetch('/reports'),
          apiFetch('/advisories'),
          apiFetch('/admin/metrics')
        ]);
        if (Array.isArray(reportsData?.reports)) reports = reportsData.reports;
        if (Array.isArray(advData?.advisories)) advisories = advData.advisories;
        if (metrics && typeof metrics.registeredUsers === 'number') registeredUsersCount = metrics.registeredUsers;
        renderAdminPanel();
      }
    } catch (err) {
      if (String(err.message).includes('401')) {
        localStorage.removeItem('gridwatch_token');
        localStorage.removeItem('gridwatch_user');
        window.location.href = 'index.html';
        return;
      }
      showToast(err.message || 'Could not reach backend API.');
    }
  }

  /* ======================================================================
     5. EVENT LISTENERS
     ====================================================================== */
  // Auth view toggles
  document.getElementById('showRegisterBtn')?.addEventListener('click', () => {
    loginForm.classList.add('hidden');
    registerForm.classList.remove('hidden');
    authSubtitle.textContent = 'GRIDWATCH GH • CREATE COMMUNITY ACCOUNT';
  });

  document.getElementById('showLoginBtn')?.addEventListener('click', () => {
    registerForm.classList.add('hidden');
    loginForm.classList.remove('hidden');
    authSubtitle.textContent = 'GRIDWATCH GH • SIGN IN TO YOUR ACCOUNT';
  });

  document.getElementById('togglePwdBtn')?.addEventListener('click', () => {
    const pwd = document.getElementById('loginPassword');
    pwd.type = pwd.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('forgotDemoBtn')?.addEventListener('click', () => {
    document.getElementById('loginEmail').value = 'admin@gridwatch.gh';
    document.getElementById('loginPassword').value = 'admin123';
    showToast('Filled Admin demo credentials. Click SIGN IN.');
  });

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value || '';
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      localStorage.setItem('gridwatch_token', data.token);
      enterDashboard(data.user);
    } catch (err) {
      showToast(err.message || 'Login failed.');
    }
  });

  registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('regName').value.trim(),
      email: document.getElementById('regEmail').value.trim(),
      password: document.getElementById('regPassword').value || '',
      area: document.getElementById('regArea').value.trim(),
      backup: document.getElementById('regBackup').value
    };
    try {
      const data = await apiFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      localStorage.setItem('gridwatch_token', data.token);
      enterDashboard(data.user);
    } catch (err) {
      showToast(err.message || 'Registration failed.');
    }
  });

  document.getElementById('logoutBtn')?.addEventListener('click', () => {
    localStorage.removeItem('gridwatch_user');
    localStorage.removeItem('gridwatch_token');
    window.location.href = 'index.html';
  });



  // Status Selector Pills in Post Form
  document.querySelectorAll('.status-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.status-opt').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedFormStatus = btn.getAttribute('data-status');
    });
  });

  // Submit New Power Status Report
  document.getElementById('postReportForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const area = document.getElementById('reportAreaInput').value.trim();
    const notes = document.getElementById('reportNotesInput').value.trim();
    if (!area || !notes) return;
    try {
      const data = await apiFetch('/reports', {
        method: 'POST',
        body: JSON.stringify({ area, status: selectedFormStatus, notes })
      });
      reports = [data.report, ...reports];
      document.getElementById('reportNotesInput').value = '';
      renderAll();
      showToast(`Posted ${selectedFormStatus} report for ${area}.`);
    } catch (err) {
      showToast(err.message || 'Failed to post report.');
    }
  });

  // Search & Filter Listeners
  document.getElementById('searchAreaInput')?.addEventListener('input', renderFeed);
  document.getElementById('filterStatusSelect')?.addEventListener('change', renderFeed);
  document.getElementById('sortRecencySelect')?.addEventListener('change', renderFeed);

  // Upvote Delegation
  document.getElementById('reportsListContainer')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-upvote-id]');
    if (!btn) return;
    const id = Number(btn.getAttribute('data-upvote-id'));
    try {
      const data = await apiFetch('/reports/' + id + '/upvote', { method: 'POST' });
      reports = reports.map((r) =>
        r.id === id ? { ...r, upvotes: data.upvotes, upvotedByUser: data.userUpvoted } : r
      );
      renderFeed();
      showToast(data.userUpvoted ? 'Report confirmed.' : 'Confirmation removed.');
    } catch (err) {
      showToast(err.message || 'Failed to confirm report.');
    }
  });

  // Tips Category Filters & Bookmarking
  document.getElementById('tipCategoryFilters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    activeTipCategory = btn.getAttribute('data-cat');
    document.querySelectorAll('#tipCategoryFilters .btn-ghost').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    renderTipsAndAdvisories();
  });

  document.getElementById('tipsGridContainer')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-bookmark-id]');
    if (!btn) return;
    const id = Number(btn.getAttribute('data-bookmark-id'));
    try {
      const data = await apiFetch('/tips/' + id + '/bookmark', { method: 'PATCH' });
      tips = tips.map((t) => (t.id === id ? { ...t, bookmarked: data.bookmarked } : t));
      renderTipsAndAdvisories();
      showToast(data.bookmarked ? 'Guide bookmarked.' : 'Removed from bookmarks.');
    } catch (err) {
      showToast(err.message || 'Failed to bookmark guide.');
    }
  });

  // Edit Profile Form
  document.getElementById('editProfileForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('profileNameInput').value.trim() || currentUser.name;
    const area = document.getElementById('profileAreaInput').value.trim() || currentUser.area;
    const backup = document.getElementById('profileBackupSelect').value;
    try {
      const data = await apiFetch('/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, area, backup })
      });
      currentUser = { ...currentUser, ...data.user };
      localStorage.setItem('gridwatch_user', JSON.stringify(currentUser));
      if (document.getElementById('adminModerationList') && currentUser.role !== 'admin') {
      window.location.href = 'feed.html';
      return;
    }
    syncUserUI();
      showToast('Location and backup profile updated.');
    } catch (err) {
      showToast(err.message || 'Failed to update profile.');
    }
  });

  // Admin Moderation Actions
  document.getElementById('adminModerationList')?.addEventListener('click', async (e) => {
    const verifyBtn = e.target.closest('[data-verify-id]');
    const deleteBtn = e.target.closest('[data-delete-id]');

    if (verifyBtn) {
      const id = Number(verifyBtn.getAttribute('data-verify-id'));
      try {
        const data = await apiFetch('/reports/' + id + '/verify', { method: 'PATCH' });
        reports = reports.map((r) => (r.id === id ? { ...r, verified: data.verified } : r));
        renderAdminPanel();
        showToast(data.verified ? 'Report marked as Verified.' : 'Verification removed.');
      } catch (err) {
        showToast(err.message || 'Failed to verify report.');
      }
      return;
    }

    if (deleteBtn) {
      const id = Number(deleteBtn.getAttribute('data-delete-id'));
      try {
        await apiFetch('/reports/' + id, { method: 'DELETE' });
        reports = reports.filter((r) => r.id !== id);
        renderAdminPanel();
        showToast('Report removed from feed.');
      } catch (err) {
        showToast(err.message || 'Failed to remove report.');
      }
    }
  });

  const advSubmitBtn = document.getElementById('advSubmitBtn');
  const advCancelEditBtn = document.getElementById('advCancelEditBtn');

  function resetAdvisoryForm() {
    editingAdvisoryId = null;
    const titleEl = document.getElementById('advTitleInput');
    const bodyEl = document.getElementById('advBodyInput');
    if (titleEl) titleEl.value = '';
    if (bodyEl) bodyEl.value = '';
    if (advSubmitBtn) advSubmitBtn.textContent = 'PUBLISH ADVISORY';
    if (advCancelEditBtn) advCancelEditBtn.classList.add('hidden');
  }

  advCancelEditBtn?.addEventListener('click', resetAdvisoryForm);

  document.getElementById('adminAdvisoriesList')?.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-adv-id]');
    if (!editBtn) return;
    const id = Number(editBtn.getAttribute('data-edit-adv-id'));
    const adv = advisories.find((a) => a.id === id);
    if (!adv) return;
    editingAdvisoryId = id;
    document.getElementById('advTitleInput').value = adv.title;
    document.getElementById('advBodyInput').value = adv.body;
    if (advSubmitBtn) advSubmitBtn.textContent = 'SAVE CHANGES';
    if (advCancelEditBtn) advCancelEditBtn.classList.remove('hidden');
    document.getElementById('advTitleInput').focus();
  });

  // Publish or Edit Official Advisory
  document.getElementById('publishAdvisoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('advTitleInput').value.trim();
    const body = document.getElementById('advBodyInput').value.trim();
    if (!title || !body) return;

    try {
      if (editingAdvisoryId) {
        const data = await apiFetch('/advisories/' + editingAdvisoryId, {
          method: 'PATCH',
          body: JSON.stringify({ title, body })
        });
        advisories = advisories.map((a) => (a.id === editingAdvisoryId ? data.advisory : a));
        showToast('Official advisory updated.');
      } else {
        const data = await apiFetch('/advisories', {
          method: 'POST',
          body: JSON.stringify({ title, body })
        });
        advisories = [data.advisory, ...advisories];
        showToast('Official safety advisory published.');
      }
      resetAdvisoryForm();
      renderAdminPanel();
      if (document.getElementById('tipsGridContainer')) renderTipsAndAdvisories();
    } catch (err) {
      showToast(err.message || 'Failed to save advisory.');
    }
  });
})();
