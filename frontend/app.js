/**
 * iAddress Pro v4.0 — Complete Frontend Logic
 * Features: Auth, CRUD, AI, Charts, PDF, Import/Export,
 *           Birthday Reminders, Tags, Dual Phone/Email,
 *           Activity Log, Dashboard, Profile Management
 */
'use strict';

const API = 'https://iaddress-book-v4.onrender.com/api';
// ── STATE ─────────────────────────────────────────────────
let token        = localStorage.getItem('iap_token');
let currentUser  = JSON.parse(localStorage.getItem('iap_user') || 'null');
let contacts     = [];
let currentView  = 'all';
let currentLayout= 'list';
let currentSort  = 'name';
let deleteTarget = null;
let panelContact = null;
let statsCache   = null;
let chartGroup   = null;
let chartComp    = null;
let toastTimer   = null;

// ── INIT ──────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    const ls = el('loading-screen');
    ls.classList.add('out');
    setTimeout(() => {
      ls.classList.add('hidden');
      token && currentUser ? initApp() : showAuth();
    }, 500);
  }, 1800);
});

function initApp() {
  el('auth-screen').classList.add('hidden');
  el('app').classList.remove('hidden');
  updateUserUI();
  loadAll();
  startKbdHint();
  // Check birthdays 2 seconds after app loads
  setTimeout(checkBirthdays, 2000);
  // Check every hour
  setInterval(checkBirthdays, 3600000);
}

function showAuth() {
  el('auth-screen').classList.remove('hidden');
  el('app').classList.add('hidden');
}

function updateUserUI() {
  if (!currentUser) return;
  const init = currentUser.name.charAt(0).toUpperCase();
  el('sb-avatar').textContent = init;
  el('sb-uname').textContent  = currentUser.name;
  el('sb-uemail').textContent = currentUser.email;
}

// ── AUTH ──────────────────────────────────────────────────
function switchTab(tab) {
  const isLogin = tab === 'login';
  el('tab-login').classList.toggle('active', isLogin);
  el('tab-register').classList.toggle('active', !isLogin);
  el('tab-bar').classList.toggle('right', !isLogin);
  el('form-login').classList.toggle('active', isLogin);
  el('form-register').classList.toggle('active', !isLogin);
  el('l-err').textContent = '';
  el('r-err').textContent = '';
}

async function login() {
  const email = val('l-email'), password = val('l-pass');
  const errEl = el('l-err');
  errEl.textContent = '';
  if (!email || !password) return (errEl.textContent = 'Please enter email and password.');
  setBtnLoad('btn-login', true, 'Signing in…');
  try {
    const res  = await fetch(`${API}/auth/login`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email, password }) });
    const data = await res.json();
    if (!res.ok) return (errEl.textContent = data.error);
    saveAuth(data);
    initApp();
    toast(`Welcome back, ${data.user.name}! 👋`, 'success');
  } catch { errEl.textContent = 'Cannot connect to server. Is it running?'; }
  finally  { setBtnLoad('btn-login', false, 'Sign In'); }
}

async function register() {
  const name = val('r-name'), email = val('r-email'), password = val('r-pass');
  const errEl = el('r-err');
  errEl.textContent = '';
  if (!name || !email || !password) return (errEl.textContent = 'All fields are required.');
  setBtnLoad('btn-register', true, 'Creating account…');
  try {
    const res  = await fetch(`${API}/auth/register`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, email, password }) });
    const data = await res.json();
    if (!res.ok) return (errEl.textContent = data.error);
    saveAuth(data);
    initApp();
    toast(`Welcome to iAddress Pro, ${data.user.name}! 🎉`, 'success');
  } catch { errEl.textContent = 'Cannot connect to server. Is it running?'; }
  finally  { setBtnLoad('btn-register', false, 'Create Account'); }
}

function saveAuth(data) {
  token = data.token;
  currentUser = data.user;
  localStorage.setItem('iap_token', token);
  localStorage.setItem('iap_user', JSON.stringify(currentUser));
}

function logout() {
  token = currentUser = null;
  contacts = [];
  localStorage.removeItem('iap_token');
  localStorage.removeItem('iap_user');
  el('l-email').value = '';
  el('l-pass').value  = '';
  el('user-menu').classList.add('hidden');
  showAuth();
  toast('Signed out successfully.', 'info');
}

function togglePass(id, btn) {
  const inp = el(id);
  const isText = inp.type === 'text';
  inp.type = isText ? 'password' : 'text';
  btn.textContent = isText ? '👁' : '🙈';
}

// ── DATA LOADING ──────────────────────────────────────────
async function loadAll() {
  await Promise.all([fetchContacts(), fetchStats()]);
}

async function fetchContacts() {
  const search = val('search-input');
  let url = `${API}/contacts?sort=${currentSort}`;
  if (search) url += `&search=${encodeURIComponent(search)}`;
  if (currentView === 'favourites') url += '&favourite=true';
  if (currentView === 'birthday')   url += '&birthday_this_month=true';
  if (currentView === 'recent')     url += '&sort=recent';
  if (currentView.startsWith('group:')) url += `&group=${encodeURIComponent(currentView.slice(6))}`;

  try {
    const res = await apiFetch('GET', url);
    if (res.status === 401) { logout(); return; }
    contacts = await res.json();
    renderContacts();
  } catch (e) {
    console.error('[fetchContacts]', e.message);
  }
}

async function fetchStats() {
  try {
    const res = await apiFetch('GET', `${API}/stats`);
    statsCache = await res.json();
    updateStatUI();
  } catch(e) {}
}

function updateStatUI() {
  if (!statsCache) return;
  const { total, favourites, groups, birthdaysThisMonth } = statsCache;
  setText('badge-all',  total);
  setText('badge-favs', favourites);
  setText('badge-bday', birthdaysThisMonth?.length || 0);
  setText('ss-total',   total);
  setText('ss-favs',    favourites);
  setText('ss-groups',  Object.keys(groups || {}).length);
  renderGroupsNav(groups || {});
}

function renderGroupsNav(groups) {
  const nav = el('groups-nav');
  nav.innerHTML = '';
  Object.entries(groups).sort().forEach(([name, count]) => {
    const btn = document.createElement('button');
    btn.className = `sb-item${currentView === 'group:' + name ? ' active' : ''}`;
    btn.id = 'gnav-' + name;
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2z" opacity=".25"/></svg><span>${esc(name)}</span><span class="sb-badge">${count}</span>`;
    btn.onclick = () => setView('group:' + name);
    nav.appendChild(btn);
  });
}

// ── RENDER CONTACTS ───────────────────────────────────────
function renderContacts() {
  const container = el('contacts-container');
  const emptyEl   = el('empty-state');
  container.innerHTML = '';

  if (currentView === 'dashboard') return;

  container.className = currentLayout === 'grid' ? 'contacts-grid' : 'contacts-list';

  if (!contacts.length) {
    container.classList.add('hidden');
    emptyEl.classList.remove('hidden');
    const titles = {
      favourites: ['No favourites yet','Star contacts to see them here.'],
      birthday:   ['No birthdays this month','No contacts have birthdays this month.'],
      recent:     ['No contacts yet','Add your first contact below.'],
    };
    const [t, d] = titles[currentView] || (currentView.startsWith('group:')
      ? [`No contacts in ${currentView.slice(6)}`, 'Add contacts to this group.']
      : (val('search-input') ? ['No results','Try a different search term.'] : ['No contacts yet','Add your first contact below.']));
    setText('empty-title', t);
    setText('empty-desc',  d);
    return;
  }

  container.classList.remove('hidden');
  emptyEl.classList.add('hidden');

  contacts.forEach((c, i) => {
    const node = currentLayout === 'grid' ? makeCard(c, i) : makeRow(c, i);
    container.appendChild(node);
  });
}

function makeRow(c, i) {
  const id    = c._id;
  const init  = initials(c.name);
  const color = c.avatarColor || '#6366f1';
  const isFav = !!c.favourite;
  const tags  = (c.tags || []).slice(0, 2);

  const div = document.createElement('div');
  div.className = 'c-row';
  div.style.cssText = `--rc:${color};animation-delay:${i * 0.025}s`;
  div.setAttribute('data-id', id);

  div.innerHTML = `
    <div class="row-av" style="background:${color}">${init}</div>
    <div class="row-main">
      <div class="row-name">${esc(c.name)}${isFav ? ' <span style="color:var(--gold);font-size:.8em">★</span>' : ''}</div>
      <div class="row-meta">
        ${c.phone   ? `<span class="row-det">${phoneIco()}${esc(c.phone)}</span>` : ''}
        ${c.email   ? `<span class="row-det">${emailIco()}${esc(c.email)}</span>` : ''}
        ${c.company ? `<span class="row-det" style="color:var(--t3)">${esc(c.company)}</span>` : ''}
        <span class="row-tag">${esc(c.group || 'General')}</span>
        ${tags.map(t => `<span class="row-tag" style="color:var(--a2);border-color:rgba(91,106,240,.2)">#${esc(t)}</span>`).join('')}
      </div>
    </div>
    <div class="row-acts">
      <button class="rbtn${isFav ? ' fav-on' : ''}" onclick="event.stopPropagation();toggleFav('${id}',this)" title="${isFav?'Unstar':'Star'}">
        ${starSvg(isFav)}
      </button>
      <button class="rbtn" onclick="event.stopPropagation();openEditModal('${id}')" title="Edit">${editSvg()}</button>
      <button class="rbtn del" onclick="event.stopPropagation();openDel('${id}','${esc(c.name).replace(/'/g,"\\'")}') " title="Delete">${delSvg()}</button>
    </div>`;

  div.addEventListener('click', () => openPanel(c));
  return div;
}

function makeCard(c, i) {
  const id    = c._id;
  const init  = initials(c.name);
  const color = c.avatarColor || '#6366f1';
  const isFav = !!c.favourite;

  const div = document.createElement('div');
  div.className = 'c-card';
  div.style.cssText = `--cc:${color};animation-delay:${i * 0.035}s`;
  div.setAttribute('data-id', id);

  div.innerHTML = `
    <div class="card-top">
      <div class="card-av" style="background:${color}">${init}</div>
      <button class="card-fav${isFav?' on':''}" onclick="event.stopPropagation();toggleFav('${id}',this)">
        ${starSvg(isFav)}
      </button>
    </div>
    <div class="card-name">${esc(c.name)}</div>
    <div class="card-co">${esc(c.company || c.group || '—')}</div>
    <div class="card-info">
      ${c.phone ? `<div class="card-inf-row">${phoneIco()}<span>${esc(c.phone)}</span></div>` : ''}
      ${c.email ? `<div class="card-inf-row">${emailIco()}<span>${esc(c.email)}</span></div>` : ''}
    </div>
    <div class="card-foot">
      <span class="card-grp">${esc(c.group || 'General')}</span>
      <div class="card-acts">
        <button class="ca" onclick="event.stopPropagation();openEditModal('${id}')">${editSvg()}</button>
        <button class="ca del" onclick="event.stopPropagation();openDel('${id}','${esc(c.name).replace(/'/g,"\\'")}') ">${delSvg()}</button>
      </div>
    </div>`;

  div.addEventListener('click', () => openPanel(c));
  return div;
}

// ── DETAIL PANEL ──────────────────────────────────────────
function openPanel(c) {
  panelContact = c;
  const color  = c.avatarColor || '#6366f1';
  const isFav  = !!c.favourite;

  el('dp-avatar').textContent = initials(c.name);
  el('dp-avatar').style.background = color;
  el('dp-name').textContent    = c.name;
  el('dp-company').textContent = c.company || '';

  // Tags
  const tagsEl = el('dp-tags');
  tagsEl.innerHTML = (c.tags || []).map(t => `<span class="dp-tag">#${esc(t)}</span>`).join('');

  // Fav button
  const favBtn = el('dp-fav');
  favBtn.classList.toggle('on', isFav);
  favBtn.querySelector('svg').setAttribute('fill', isFav ? 'currentColor' : 'none');

  // Body
  const rows = [
    { lbl:'Phone',     val: c.phone,    icon: phoneIco(),    href: c.phone ? `tel:${c.phone}` : null },
    { lbl:'Phone 2',   val: c.phone2,   icon: phoneIco(),    href: c.phone2 ? `tel:${c.phone2}` : null },
    { lbl:'Email',     val: c.email,    icon: emailIco(),    href: c.email ? `mailto:${c.email}` : null },
    { lbl:'Email 2',   val: c.email2,   icon: emailIco(),    href: c.email2 ? `mailto:${c.email2}` : null },
    { lbl:'Company',   val: c.company,  icon: buildIco() },
    { lbl:'Address',   val: c.address,  icon: pinIco() },
    { lbl:'Website',   val: c.website,  icon: webIco(),      href: c.website || null },
    { lbl:'Birthday',  val: c.birthday ? fmtDate(c.birthday) : '', icon: calIco() },
    { lbl:'Group',     val: c.group,    icon: groupIco() },
    { lbl:'Notes',     val: c.notes,    icon: noteIco() },
  ].filter(r => r.val);

  el('dp-body').innerHTML = rows.length
    ? `<div class="dp-sec">
        <div class="dp-sec-title">Contact Information</div>
        ${rows.map(r => `
          <div class="dp-row">
            <div class="dp-row-ic">${r.icon}</div>
            <div class="dp-row-inf">
              <div class="dp-row-lbl">${r.lbl}</div>
              <div class="dp-row-val">${r.href ? `<a href="${r.href}" target="_blank">${esc(r.val)}</a>` : esc(r.val)}</div>
            </div>
          </div>`).join('')}
      </div>
      <div class="dp-sec" style="padding-top:.8rem;border-top:1px solid var(--border)">
        <div class="dp-sec-title">Added</div>
        <div style="font-size:.8rem;color:var(--t2)">${c.createdAt ? fmtDateFull(c.createdAt) : 'Unknown'}</div>
      </div>`
    : '<p style="color:var(--t3);font-size:.83rem">No details saved.</p>';

  el('detail-panel').classList.remove('hidden');
  el('panel-overlay').classList.remove('hidden');
  setTimeout(() => el('detail-panel').classList.add('open'), 10);
}

function closePanel() {
  el('detail-panel').classList.remove('open');
  setTimeout(() => {
    el('detail-panel').classList.add('hidden');
    el('panel-overlay').classList.add('hidden');
  }, 300);
  panelContact = null;
}

async function toggleFavPanel() {
  if (panelContact) await toggleFav(panelContact._id, el('dp-fav'), true);
}

function editPanel() {
  if (!panelContact) return;
  closePanel();
  setTimeout(() => openEditModal(panelContact._id), 320);
}

function deletePanel() {
  if (!panelContact) return;
  closePanel();
  setTimeout(() => openDel(panelContact._id, panelContact.name), 320);
}

async function aiStartersPanel() {
  if (!panelContact) return;
  openAIModal(panelContact);
}

// ── VIEWS ─────────────────────────────────────────────────
function setView(view) {
  currentView = view;

  // Update sidebar active
  document.querySelectorAll('.sb-item').forEach(b => b.classList.remove('active'));
  const navMap = { all:'nav-all', favourites:'nav-favs', recent:'nav-recent', birthday:'nav-birthday', dashboard:'nav-dashboard' };
  if (navMap[view]) el(navMap[view])?.classList.add('active');
  if (view.startsWith('group:')) el('gnav-' + view.slice(6))?.classList.add('active');

  const titles = {
    all:        ['All Contacts', 'Your complete address book'],
    favourites: ['⭐ Favourites', 'Your starred contacts'],
    recent:     ['Recently Added', 'Newest contacts first'],
    birthday:   ['🎂 Birthdays', 'Contacts with birthdays this month'],
    dashboard:  ['📊 Dashboard', 'Analytics and insights'],
  };
  const [title, sub] = titles[view] || [`${view.slice(6)}`, `Contacts in ${view.slice(6)} group`];
  setText('page-title', title);
  setText('page-sub',   sub);

  // Show/hide sections
  const isDash = view === 'dashboard';
  el('dashboard-view').classList.toggle('hidden', !isDash);
  el('contacts-view').classList.toggle('hidden', isDash);

  if (isDash) {
    renderDashboard();
  } else {
    clearSearch(false);
    fetchContacts();
  }

  // Close mobile sidebar
  el('sidebar').classList.remove('mobile-open');
}

function setLayout(layout) {
  currentLayout = layout;
  el('vbtn-grid').classList.toggle('active', layout === 'grid');
  el('vbtn-list').classList.toggle('active', layout === 'list');
  renderContacts();
}

function handleSearch() {
  const q = val('search-input');
  el('search-clear').classList.toggle('hidden', !q);
  fetchContacts();
}

function clearSearch(reload = true) {
  el('search-input').value = '';
  el('search-clear').classList.add('hidden');
  if (reload) fetchContacts();
}

function handleSort() {
  currentSort = el('sort-sel').value;
  fetchContacts();
}

function toggleSidebar() {
  const sb = el('sidebar');
  if (window.innerWidth <= 800) {
    sb.classList.toggle('mobile-open');
  } else {
    sb.classList.toggle('collapsed');
  }
}

function toggleUserMenu() {
  el('user-menu').classList.toggle('hidden');
}

// ── DASHBOARD ─────────────────────────────────────────────
async function renderDashboard() {
  if (!statsCache) await fetchStats();
  const s = statsCache;
  if (!s) return;

  setText('dc-total',  s.total);
  setText('dc-favs',   s.favourites);
  setText('dc-groups', s.groupCount || Object.keys(s.groups || {}).length);
  setText('dc-bday',   s.birthdaysThisMonth?.length || 0);

  // Group chart
  const groupLabels = Object.keys(s.groups || {});
  const groupData   = Object.values(s.groups || {});
  const colors      = ['#6366f1','#ec4899','#f59e0b','#10b981','#3b82f6','#8b5cf6','#ef4444'];

  if (chartGroup) chartGroup.destroy();
  const ctx1 = el('chart-groups')?.getContext('2d');
  if (ctx1 && groupLabels.length) {
    chartGroup = new Chart(ctx1, {
      type: 'doughnut',
      data: { labels: groupLabels, datasets: [{ data: groupData, backgroundColor: colors, borderColor: '#161820', borderWidth: 2 }] },
      options: { responsive:true, plugins: { legend: { position:'bottom', labels: { color:'#9a9ab5', font: { size: 11 } } } } }
    });
  }

  // Completeness chart
  const total = s.total || 1;
  if (chartComp) chartComp.destroy();
  const ctx2 = el('chart-complete')?.getContext('2d');
  if (ctx2) {
    chartComp = new Chart(ctx2, {
      type: 'bar',
      data: {
        labels: ['Has Phone','Has Email','Has Company'],
        datasets: [{ data: [s.withPhone||0, s.withEmail||0, s.withCompany||0],
          backgroundColor: ['#6366f1','#10b981','#f59e0b'], borderRadius: 6, borderSkipped: false }]
      },
      options: { responsive:true, plugins:{ legend:{ display:false } },
        scales: { y: { beginAtZero:true, max: total, ticks:{ color:'#555570' }, grid:{ color:'#1e2029' } },
                  x: { ticks:{ color:'#9a9ab5' }, grid:{ display:false } } } }
    });
  }

  // Birthdays list
  const bdayEl = el('dash-birthdays');
  bdayEl.innerHTML = s.birthdaysThisMonth?.length
    ? s.birthdaysThisMonth.map(c => `
        <div class="dash-item">
          <div class="dash-item-av" style="background:${c.avatarColor||'#6366f1'}">${initials(c.name)}</div>
          <div class="dash-item-info"><div class="dash-item-name">${esc(c.name)}</div><div class="dash-item-sub">🎂 ${fmtDate(c.birthday)}</div></div>
        </div>`).join('')
    : '<div class="no-data">No birthdays this month</div>';

  // Activity
  const actEl = el('dash-activity');
  actEl.innerHTML = s.recentActivity?.length
    ? s.recentActivity.map(a => `
        <div class="dash-act-item">
          <div class="dash-act-dot"></div>
          <span><strong>${esc(a.contactName)}</strong> ${esc(a.action)}</span>
        </div>`).join('')
    : '<div class="no-data">No activity yet</div>';

  // Recent
  const recEl = el('dash-recent');
  recEl.innerHTML = s.recentlyAdded?.length
    ? s.recentlyAdded.map(c => `
        <div class="dash-item">
          <div class="dash-item-av" style="background:${c.avatarColor||'#6366f1'}">${initials(c.name)}</div>
          <div class="dash-item-info"><div class="dash-item-name">${esc(c.name)}</div><div class="dash-item-sub">${esc(c.company||c.group||'')}</div></div>
        </div>`).join('')
    : '<div class="no-data">No contacts yet</div>';
}

// ── ADD / EDIT MODAL ──────────────────────────────────────
function openAddModal() {
  resetForm();
  setText('m-title',  'Add New Contact');
  setText('m-sub',    'Fill in the contact details below');
  setText('save-txt', 'Save Contact');
  el('contact-modal').classList.remove('hidden');
  setTimeout(() => el('c-name').focus(), 120);
}

function openEditModal(id) {
  const c = contacts.find(x => x._id === id);
  if (!c) return;

  el('edit-id').value    = id;
  el('c-name').value     = c.name    || '';
  el('c-company').value  = c.company || '';
  el('c-phone').value    = c.phone   || '';
  el('c-phone2').value   = c.phone2  || '';
  el('c-email').value    = c.email   || '';
  el('c-email2').value   = c.email2  || '';
  el('c-address').value  = c.address || '';
  el('c-website').value  = c.website || '';
  el('c-birthday').value = c.birthday|| '';
  el('c-notes').value    = c.notes   || '';
  el('c-group').value    = c.group   || 'General';
  el('c-tags').value     = (c.tags || []).join(', ');
  el('modal-err').textContent = '';

  const init = initials(c.name);
  el('modal-av').textContent = init;
  el('modal-av').style.background = c.avatarColor || '#6366f1';

  setText('m-title',  'Edit Contact');
  setText('m-sub',    `Editing ${c.name}`);
  setText('save-txt', 'Save Changes');
  el('contact-modal').classList.remove('hidden');
}

function resetForm() {
  ['edit-id','c-name','c-company','c-phone','c-phone2','c-email','c-email2','c-address','c-website','c-birthday','c-notes','c-tags'].forEach(id => { if (el(id)) el(id).value = ''; });
  el('c-group').value = 'General';
  el('modal-err').textContent = '';
  el('modal-av').textContent   = '?';
  el('modal-av').style.background = 'var(--a)';
}

function updateAv() {
  const name = val('c-name').trim();
  el('modal-av').textContent = name ? initials(name) : '?';
}

function closeModal() { el('contact-modal').classList.add('hidden'); }
function closeModalOut(e) { if (e.target === el('contact-modal')) closeModal(); }

async function saveContact() {
  const id   = val('edit-id');
  const name = val('c-name').trim();
  const errEl = el('modal-err');
  errEl.textContent = '';
  if (!name) return (errEl.textContent = '⚠ Contact name is required.');

  const tagsRaw = val('c-tags');
  const tags    = tagsRaw ? tagsRaw.split(',').map(t => t.trim().toLowerCase()).filter(Boolean) : [];

  const body = {
    name,
    company:  val('c-company').trim(),
    phone:    val('c-phone').trim(),
    phone2:   val('c-phone2').trim(),
    email:    val('c-email').trim(),
    email2:   val('c-email2').trim(),
    address:  val('c-address').trim(),
    website:  val('c-website').trim(),
    birthday: el('c-birthday').value,
    notes:    val('c-notes').trim(),
    group:    el('c-group').value,
    tags,
  };

  setBtnLoad('btn-save', true, id ? 'Saving…' : 'Adding…');
  try {
    const res  = id
      ? await apiFetch('PUT',  `${API}/contacts/${id}`, body)
      : await apiFetch('POST', `${API}/contacts`, body);
    const data = await res.json();
    if (!res.ok) return (errEl.textContent = data.error || 'Save failed.');
    closeModal();
    await loadAll();
    toast(id ? `✏️ ${name} updated!` : `✅ ${name} added!`, 'success');
  } catch { errEl.textContent = 'Server error. Please try again.'; }
  finally  { setBtnLoad('btn-save', false, id ? 'Save Changes' : 'Save Contact'); }
}

// ── FAVOURITE ─────────────────────────────────────────────
async function toggleFav(id, btn, fromPanel = false) {
  try {
    const res  = await apiFetch('PATCH', `${API}/contacts/${id}/favourite`);
    if (!res.ok) return;
    const data = await res.json();
    const isFav = !!data.favourite;

    // Update local
    const c = contacts.find(x => x._id === id);
    if (c) c.favourite = isFav;

    // Update button
    if (btn) {
      btn.classList.toggle('fav-on', isFav);
      btn.classList.toggle('on',     isFav);
      const svg = btn.querySelector('svg');
      if (svg) svg.setAttribute('fill', isFav ? 'currentColor' : 'none');
    }

    // Update panel
    if (panelContact?._id === id) {
      panelContact.favourite = isFav;
      el('dp-fav').classList.toggle('on', isFav);
      el('dp-fav').querySelector('svg').setAttribute('fill', isFav ? 'currentColor' : 'none');
    }

    if (currentView === 'favourites' && !isFav) await fetchContacts();
    await fetchStats();
    toast(isFav ? '⭐ Added to favourites!' : 'Removed from favourites', isFav ? 'gold' : 'info');
  } catch {}
}

// ── DELETE ────────────────────────────────────────────────
function openDel(id, name) {
  deleteTarget = id;
  el('del-name').textContent = name;
  el('delete-modal').classList.remove('hidden');
}

function closeDel() { deleteTarget = null; el('delete-modal').classList.add('hidden'); }
function closeDelOut(e) { if (e.target === el('delete-modal')) closeDel(); }

async function confirmDel() {
  if (!deleteTarget) return;
  try {
    const res = await apiFetch('DELETE', `${API}/contacts/${deleteTarget}`);
    if (!res.ok) return toast('Delete failed.', 'error');
    closeDel();
    closePanel();
    await loadAll();
    toast('🗑️ Contact deleted.', 'success');
  } catch { toast('Server error.', 'error'); }
}

// ── AI FEATURES ───────────────────────────────────────────
async function aiFillContact() {
  const name = val('c-name').trim();
  if (!name) { toast('Enter a name first!', 'error'); el('c-name').focus(); return; }

  const btn  = el('ai-fill-btn');
  const orig = btn.innerHTML;
  btn.innerHTML = `<div class="spinner"></div> Filling...`;
  btn.disabled  = true;

  try {
    const res  = await apiFetch('POST', `${API}/ai/suggest-contact`, { name });
    const data = await res.json();

    if (!res.ok) {
      toast('AI Error: ' + (data.error || 'Server error'), 'error');
      return;
    }

    const s = data.suggestion;
    if (!s) {
      toast('AI returned no data. Try again.', 'error');
      return;
    }

    console.log('[AI] Suggestion received:', s);

    // Fill ALL fields — always overwrite with AI data
    if (s.company)  { el('c-company').value  = s.company;  }
    if (s.email)    { el('c-email').value    = s.email;    }
    if (s.phone)    { el('c-phone').value    = s.phone;    }
    if (s.address)  { el('c-address').value  = s.address;  }
    if (s.website)  { el('c-website').value  = s.website;  }
    if (s.group)    { el('c-group').value    = s.group;    }

    // Notes — combine job title and notes
    const notesText = [s.jobTitle, s.notes].filter(Boolean).join('. ');
    if (notesText)  { el('c-notes').value    = notesText;  }

    // Tags — handle both array and string
    if (s.tags) {
      const tagsArr = Array.isArray(s.tags) ? s.tags : [s.tags];
      el('c-tags').value = tagsArr.join(', ');
    }

    // Visual feedback — flash fields green briefly
    ['c-company','c-email','c-phone','c-address','c-notes'].forEach(id => {
      const field = el(id);
      if (field && field.value) {
        field.style.borderColor = 'var(--green)';
        setTimeout(() => { field.style.borderColor = ''; }, 1500);
      }
    });

    toast(`✨ AI filled ${Object.keys(s).length} details for ${name}!`, 'success');

  } catch(err) {
    console.error('[AI Fill]', err);
    toast('AI fill failed. Please try again.', 'error');
  } finally {
    btn.innerHTML = orig;
    btn.disabled  = false;
  }
}

async function aiImproveNotes() {
  const notes = val('c-notes');
  if (!notes) { toast('Write some notes first!', 'error'); return; }

  const btn = document.querySelector('.ai-notes-btn');
  const orig = btn.innerHTML;
  btn.innerHTML = `<div class="spinner"></div>`;
  btn.disabled = true;

  try {
    const res  = await apiFetch('POST', `${API}/ai/smart-notes`, { name: val('c-name'), notes, company: val('c-company') });
    const data = await res.json();
    if (!res.ok) { toast('AI failed.', 'error'); return; }
    el('c-notes').value = data.improvedNotes;
    toast('✨ Notes improved by AI!', 'success');
  } catch { toast('AI failed.', 'error'); }
  finally  { btn.innerHTML = orig; btn.disabled = false; }
}

async function aiSuggestTags() {
  const btn = document.querySelector('.ai-tags-btn');
  const orig = btn.innerHTML;
  btn.innerHTML = `<div class="spinner"></div>`;
  btn.disabled = true;
  try {
    const res  = await apiFetch('POST', `${API}/ai/suggest-tags`, {
      name: val('c-name'), company: val('c-company'),
      notes: val('c-notes'), group: el('c-group').value
    });
    const data = await res.json();
    if (data.tags?.length) {
      el('c-tags').value = data.tags.join(', ');
      toast('🏷️ AI suggested tags!', 'success');
    }
  } catch {}
  finally { btn.innerHTML = orig; btn.disabled = false; }
}

function openAIModal(c) {
  el('ai-modal-sub').textContent = `For ${c.name}`;
  el('ai-modal-body').innerHTML  = '<div class="ai-loading"><div class="spinner"></div><p>AI generating conversation starters…</p></div>';
  el('ai-modal').classList.remove('hidden');
  fetchAIStarters(c);
}

async function fetchAIStarters(c) {
  try {
    const res  = await apiFetch('POST', `${API}/ai/conversation-starter`, {
      name: c.name, company: c.company, notes: c.notes, group: c.group
    });
    const data = await res.json();
    const starters = data.starters || [];

    el('ai-modal-body').innerHTML = starters.map((s, i) => `
      <div class="starter-item">
        <div class="starter-num">${i + 1}</div>
        <div class="starter-txt">${esc(s)}</div>
        <button class="starter-copy" onclick="copyText('${esc(s).replace(/'/g,"\\'")}',this)" title="Copy">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        </button>
      </div>`).join('') + `<p style="font-size:.72rem;color:var(--t3);text-align:center;margin-top:.8rem">Generated by Google Gemini AI</p>`;
  } catch {
    el('ai-modal-body').innerHTML = '<p style="color:var(--red);text-align:center;font-size:.83rem">AI failed. Please try again.</p>';
  }
}

function closeAIModal()  { el('ai-modal').classList.add('hidden'); }
function closeAIOut(e)   { if (e.target === el('ai-modal')) closeAIModal(); }

function copyText(text, btn) {
  navigator.clipboard.writeText(text).then(() => {
    btn.innerHTML = '<span style="color:var(--green);font-size:.8rem">✓</span>';
    setTimeout(() => btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>', 2000);
    toast('Copied!', 'info');
  });
}

// ── EXPORT / IMPORT ───────────────────────────────────────
async function exportContacts(format) {
  try {
    const res = await apiFetch('GET', `${API}/export/${format}`);
    const blob = await res.blob();
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `iaddress-contacts.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`✅ Exported as ${format.toUpperCase()}!`, 'success');
  } catch { toast('Export failed.', 'error'); }
}

async function importContacts(event) {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const contacts = Array.isArray(data) ? data : data.contacts;
    if (!contacts?.length) return toast('No contacts found in file.', 'error');

    const res  = await apiFetch('POST', `${API}/import/json`, { contacts });
    const resp = await res.json();
    if (!res.ok) return toast(resp.error, 'error');
    await loadAll();
    toast(`✅ ${resp.imported} contacts imported!`, 'success');
  } catch (e) {
    toast('Import failed. Check file format.', 'error');
  }
  event.target.value = '';
}

// ── PDF EXPORT ────────────────────────────────────────────
function openPDFModal() { el('pdf-modal').classList.remove('hidden'); }
function closePDFModal() { el('pdf-modal').classList.add('hidden'); }
function closePDFOut(e) { if (e.target === el('pdf-modal')) closePDFModal(); }

async function generatePDF() {
  try {
    const favsOnly  = el('pdf-favs')?.checked;
    const inclNotes = el('pdf-notes')?.checked;
    let list = favsOnly ? contacts.filter(c => c.favourite) : contacts;

    if (!list.length) {
      toast('No contacts to export!', 'error');
      return;
    }

    // Build full HTML
    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8"/>
<title>iAddress Pro - Contacts</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, sans-serif; font-size: 13px; color: #111; padding: 30px; background: #fff; }
  .header { padding-bottom: 16px; margin-bottom: 20px; border-bottom: 3px solid #5b6af0; }
  .header h1 { font-size: 24px; color: #5b6af0; margin-bottom: 4px; }
  .header p  { color: #777; font-size: 12px; }
  .contact { border: 1px solid #ddd; border-radius: 8px; padding: 14px 16px; margin-bottom: 12px; page-break-inside: avoid; }
  .name  { font-size: 16px; font-weight: 700; margin-bottom: 8px; }
  .badge { display: inline-block; font-size: 11px; background: #eff0ff; border: 1px solid #c5c8ff; color: #5b6af0; border-radius: 4px; padding: 1px 8px; margin-left: 6px; }
  .row   { margin-bottom: 5px; font-size: 12px; color: #444; }
  .label { font-weight: 600; color: #888; min-width: 80px; display: inline-block; }
  .tag   { display: inline-block; font-size: 11px; background: #f5f5f5; border: 1px solid #ddd; border-radius: 3px; padding: 1px 6px; margin: 2px; }
  .notes { font-size: 12px; color: #666; margin-top: 8px; padding-top: 8px; border-top: 1px solid #eee; font-style: italic; }
  .footer { text-align: center; margin-top: 30px; font-size: 11px; color: #aaa; }
  @media print { .contact { break-inside: avoid; } }
</style>
</head>
<body>
<div class="header">
  <h1>&#128241; iAddress Pro &mdash; Contact Book</h1>
  <p>Exported on ${new Date().toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})} &bull; ${list.length} contacts${favsOnly ? ' (Favourites only)' : ''}</p>
</div>
${list.map(c => `
<div class="contact">
  <div class="name">${esc(c.name)} ${c.favourite ? '&#11088;' : ''}<span class="badge">${esc(c.group||'General')}</span></div>
  ${c.phone   ? `<div class="row"><span class="label">&#128222; Phone:</span> ${esc(c.phone)}${c.phone2 ? ' | ' + esc(c.phone2) : ''}</div>` : ''}
  ${c.email   ? `<div class="row"><span class="label">&#128140; Email:</span> ${esc(c.email)}${c.email2 ? ' | ' + esc(c.email2) : ''}</div>` : ''}
  ${c.company ? `<div class="row"><span class="label">&#127968; Company:</span> ${esc(c.company)}</div>` : ''}
  ${c.address ? `<div class="row"><span class="label">&#128205; Address:</span> ${esc(c.address)}</div>` : ''}
  ${c.birthday? `<div class="row"><span class="label">&#127874; Birthday:</span> ${fmtDate(c.birthday)}</div>` : ''}
  ${c.website ? `<div class="row"><span class="label">&#127760; Website:</span> ${esc(c.website)}</div>` : ''}
  ${(c.tags||[]).length ? `<div style="margin-top:6px">${c.tags.map(t=>`<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
  ${inclNotes && c.notes ? `<div class="notes">&#128203; ${esc(c.notes)}</div>` : ''}
</div>`).join('')}
<div class="footer">Generated by iAddress Pro v4.0 &bull; ${new Date().toLocaleString()}</div>
</body>
</html>`;

    // METHOD 1: Direct download as HTML file (works 100%)
    const blob     = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url      = URL.createObjectURL(blob);
    const a        = document.createElement('a');
    a.href         = url;
    a.download     = `iaddress-contacts-${new Date().toISOString().slice(0,10)}.html`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);

    closePDFModal();
    toast(`📥 Downloaded! Open the file in browser → Ctrl+P → Save as PDF`, 'success');

  } catch(e) {
    console.error('[PDF]', e);
    toast('Download failed: ' + e.message, 'error');
  }
}
// ── PROFILE ───────────────────────────────────────────────
function openProfileModal() {
  el('p-name').value  = currentUser?.name  || '';
  el('p-phone').value = currentUser?.phone || '';
  el('p-err').textContent = '';
  el('user-menu').classList.add('hidden');
  el('profile-modal').classList.remove('hidden');
}
function closeProfileModal() { el('profile-modal').classList.add('hidden'); }
function closeProfileOut(e) { if (e.target === el('profile-modal')) closeProfileModal(); }

async function saveProfile() {
  const name = val('p-name'), phone = val('p-phone');
  const errEl = el('p-err');
  errEl.textContent = '';
  if (!name) return (errEl.textContent = 'Name is required.');
  try {
    const res  = await apiFetch('PUT', `${API}/auth/profile`, { name, phone });
    const data = await res.json();
    if (!res.ok) return (errEl.textContent = data.error);
    currentUser.name = name;
    localStorage.setItem('iap_user', JSON.stringify(currentUser));
    updateUserUI();
    closeProfileModal();
    toast('Profile updated!', 'success');
  } catch { errEl.textContent = 'Update failed.'; }
}

function openPasswordModal() {
  ['pw-curr','pw-new','pw-conf'].forEach(id => { el(id).value = ''; });
  el('pw-err').textContent = '';
  el('user-menu').classList.add('hidden');
  el('password-modal').classList.remove('hidden');
}
function closePwdModal() { el('password-modal').classList.add('hidden'); }
function closePwdOut(e) { if (e.target === el('password-modal')) closePwdModal(); }

async function changePassword() {
  const curr = val('pw-curr'), nw = val('pw-new'), conf = val('pw-conf');
  const errEl = el('pw-err');
  errEl.textContent = '';
  if (!curr || !nw || !conf) return (errEl.textContent = 'All fields required.');
  if (nw !== conf) return (errEl.textContent = 'New passwords do not match.');
  if (nw.length < 6) return (errEl.textContent = 'New password must be at least 6 characters.');
  try {
    const res  = await apiFetch('PUT', `${API}/auth/password`, { currentPassword: curr, newPassword: nw });
    const data = await res.json();
    if (!res.ok) return (errEl.textContent = data.error);
    closePwdModal();
    toast('🔑 Password changed!', 'success');
  } catch { errEl.textContent = 'Failed. Please try again.'; }
}

// ── TOAST ─────────────────────────────────────────────────
function toast(msg, type = 'success') {
  const t = el('toast');
  t.textContent = msg;
  t.className   = `toast ${type}`;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3400);
}

// ── KEYBOARD SHORTCUTS ────────────────────────────────────
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeModal(); closeDel(); closePanel(); closeAIModal(); closeProfileModal(); closePwdModal();
    el('user-menu').classList.add('hidden');
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    el('search-input')?.focus();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
    e.preventDefault();
    if (!el('app').classList.contains('hidden')) openAddModal();
  }
});

// Click outside user menu
document.addEventListener('click', e => {
  if (!e.target.closest('.sb-user') && !e.target.closest('.user-menu')) {
    el('user-menu')?.classList.add('hidden');
  }
});

// KBD hint
function startKbdHint() {
  const hint = el('kbd-hint');
  setTimeout(() => hint.classList.add('visible'), 2000);
  setTimeout(() => hint.classList.remove('visible'), 6000);
}

// ── BIRTHDAY AUTO NOTIFICATIONS ──────────────────────────

let bdayData = [];

// Called on login + every hour automatically
async function checkBirthdays() {
  try {
    // Step 1: Get upcoming birthdays for bell icon
    const res1  = await apiFetch('GET', `${API}/birthdays/upcoming`);
    const data1 = await res1.json();
    bdayData    = data1.upcoming || [];

    // Update bell badge
    const bell  = el('bday-bell');
    const badge = el('bell-badge');
    if (bdayData.length > 0) {
      badge.textContent = bdayData.length;
      badge.classList.remove('hidden');
      const todayCount = bdayData.filter(c => c.daysLeft === 0).length;
      if (todayCount > 0) {
        if (bell) bell.style.animation = 'bellRing .5s ease infinite';
      }
    } else {
      badge.classList.add('hidden');
      if (bell) bell.style.animation = '';
    }

    // Step 2: Check for auto-notifications (today's birthdays not yet sent)
    const res2  = await apiFetch('POST', `${API}/birthdays/check-and-notify`, {});
    const data2 = await res2.json();

    // Step 3: Auto-open WhatsApp for each unnotified birthday
    if (data2.notifications && data2.notifications.length > 0) {
      console.log(`[Birthday] ${data2.notifications.length} birthday(s) to notify!`);
      // Show notification popup automatically
      showAutoNotifyPopup(data2.notifications);
    }

    // Refresh popup if open
    if (!el('bday-popup').classList.contains('hidden')) {
      renderBdayPopup();
    }

  } catch(e) {
    console.error('[Birthday check]', e.message);
  }
}

// Auto-show popup when birthday is detected
function showAutoNotifyPopup(notifications) {
  notifications.forEach((n, i) => {
    setTimeout(() => {
      // Show golden toast
      toast(`🎂 Today is ${n.name}'s Birthday! Sending wish now...`, 'gold');

      // Auto-open WhatsApp after 2 seconds
      setTimeout(() => {
        // Open WhatsApp automatically
        const win = window.open(n.waLink, '_blank');
        if (!win || win.closed) {
          // If popup blocked, show manual button
          showManualNotifyToast(n);
        } else {
          toast(`✅ WhatsApp opened for ${n.name}!`, 'success');
        }
      }, 2000);

    }, i * 5000); // Each notification 5 seconds apart
  });

  // Also open the birthday popup panel
  setTimeout(() => openBdayPopup(), 500);
}

function showManualNotifyToast(n) {
  toast(`🎂 ${n.name}'s Birthday! Click 🔔 to send wish`, 'gold');
}

function openBdayPopup() {
  el('bday-popup').classList.remove('hidden');
  el('bday-overlay').classList.remove('hidden');
  renderBdayPopup();
}

function closeBdayPopup() {
  el('bday-popup').classList.add('hidden');
  el('bday-overlay').classList.add('hidden');
}

function renderBdayPopup() {
  const body = el('bday-popup-body');

  if (!bdayData.length) {
    body.innerHTML = `
      <div class="bday-empty">
        <div style="font-size:3rem;margin-bottom:.8rem">🎉</div>
        <p style="font-weight:600;margin-bottom:.4rem">No birthdays in the next 7 days!</p>
        <p style="font-size:.75rem;color:var(--t3)">Upcoming birthdays will appear here automatically</p>
      </div>`;
    return;
  }

  body.innerHTML = bdayData.map(c => {
    const phone   = (c.phone||'').replace(/[^0-9+]/g,'');
    const waPhone = phone.startsWith('+') ? phone.slice(1) : '91' + phone.slice(-10);
    const msg     = `🎂 Happy Birthday ${c.name}! Wishing you a wonderful day filled with joy and happiness! 🎉🥳`;
    const waLink  = `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
    const callLink= `tel:${c.phone}`;
    const isToday = c.daysLeft === 0;
    const isTomorrow = c.daysLeft === 1;

    return `
    <div class="bday-card ${isToday?'today':isTomorrow?'tomorrow':''}">
      <div class="bday-card-l">
        <div class="bday-av" style="background:${c.avatarColor||'#6366f1'}">${initials(c.name)}</div>
        <div class="bday-info">
          <div class="bday-name">${esc(c.name)}</div>
          <div class="bday-date">🎂 ${fmtDate(c.birthday)} &nbsp;•&nbsp; <span class="bday-label${isToday?' today':''}">${c.label}</span></div>
          ${c.phone?`<div class="bday-phone">📞 ${esc(c.phone)}</div>`:'<div class="bday-phone" style="color:var(--red)">⚠ No phone number</div>'}
          ${isToday?'<div style="font-size:.7rem;color:var(--green);font-weight:600;margin-top:.2rem">✅ Auto WhatsApp will open</div>':''}
        </div>
      </div>
      <div class="bday-actions">
        ${c.phone ? `
          <a href="${waLink}" target="_blank" class="bday-btn whatsapp" onclick="markBdaySent('${c._id}')" title="Send WhatsApp Birthday Wish">
            <svg viewBox="0 0 24 24" fill="currentColor" style="width:13px"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
            WhatsApp
          </a>
          <a href="${callLink}" class="bday-btn call" title="Call">
            📞 Call
          </a>
          <button class="bday-btn copy" onclick="copyBdayMsg('${esc(c.name).replace(/'/g,"\'")}',this)">
            📋 Copy
          </button>
        ` : `<span style="font-size:.75rem;color:var(--t3)">Add phone to send wish</span>`}
      </div>
    </div>`;
  }).join('');
}

async function markBdaySent(contactId) {
  try {
    await apiFetch('POST', `${API}/birthdays/mark-sent`, { contactId });
  } catch(e) {}
}

function copyBdayMsg(name, btn) {
  const msg = `🎂 Happy Birthday ${name}! Wishing you a wonderful day filled with joy and happiness! 🎉🥳`;
  navigator.clipboard.writeText(msg).then(() => {
    const orig = btn.innerHTML;
    btn.innerHTML = '✅ Copied!';
    btn.style.color = 'var(--green)';
    setTimeout(() => { btn.innerHTML = orig; btn.style.color = ''; }, 2000);
    toast('Birthday message copied! Paste it anywhere 📋', 'success');
  });
}

// ── HELPERS ───────────────────────────────────────────────
const el   = id => document.getElementById(id);
const val  = id => (el(id)?.value || '').trim();
const setText = (id, text) => { const e = el(id); if (e) e.textContent = text; };

function esc(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function initials(name) {
  return (name||'').split(' ').map(w=>w[0]).filter(Boolean).slice(0,2).join('').toUpperCase() || '?';
}

function fmtDate(d) {
  if (!d) return '';
  try { return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day:'numeric', month:'long' }); } catch { return d; }
}

function fmtDateFull(d) {
  try { return new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' }); } catch { return ''; }
}

async function apiFetch(method, url, body) {
  const opts = { method, headers: { 'Content-Type':'application/json', 'Authorization':`Bearer ${token}` } };
  if (body) opts.body = JSON.stringify(body);
  return fetch(url, opts);
}

function setBtnLoad(id, loading, text) {
  const b = el(id);
  if (!b) return;
  b.disabled = loading;
  const span = b.querySelector('span');
  if (span) span.textContent = text; else b.textContent = text;
}

// SVG ICONS
const svgW   = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${d}</svg>`;
const starSvg  = f => svgW(`<polygon fill="${f?'currentColor':'none'}" points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>`);
const editSvg  = ()=> svgW(`<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>`);
const delSvg   = ()=> svgW(`<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>`);
const phoneIco = ()=> svgW(`<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.18 2 2 0 0 1 3.6 1h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9a16 16 0 0 0 6 6l.86-.86a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>`);
const emailIco = ()=> svgW(`<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>`);
const buildIco = ()=> svgW(`<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>`);
const pinIco   = ()=> svgW(`<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>`);
const webIco   = ()=> svgW(`<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>`);
const calIco   = ()=> svgW(`<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>`);
const groupIco = ()=> svgW(`<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>`);
const noteIco  = ()=> svgW(`<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>`);