// ============================================================
// app.js — talks to your Google Apps Script API
// ============================================================

// 1) PASTE YOUR DEPLOYED APPS SCRIPT WEB APP URL HERE:
const API_URL = https://script.google.com/macros/s/AKfycbxFKVV6aLogIYK-EJBvu1V8FKoe_JKVHQaagowrQwwIBVDhIpljw_0p9-LbjNkeTUOFFw/exec;

// ---- session ----
let currentUser = JSON.parse(localStorage.getItem('crm_user') || 'null');

function apiGet(action, params) {
  const qs = new URLSearchParams({ action, ...(params || {}) }).toString();
  return fetch(API_URL + '?' + qs).then(r => r.json()).then(res => {
    if (!res.ok) throw new Error(res.error);
    return res.data;
  });
}

function apiPost(action, payload) {
  return fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight
    body: JSON.stringify({ action, payload })
  }).then(r => r.json()).then(res => {
    if (!res.ok) throw new Error(res.error);
    return res.data;
  });
}

// ---- login ----
function doLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  if (!email) return;
  document.getElementById('loginMsg').innerHTML = '<div class="spinner">Checking...</div>';
  apiGet('login', { email }).then(res => {
    if (!res.ok) {
      document.getElementById('loginMsg').innerHTML = '<div class="msg err">' + res.error + '</div>';
      return;
    }
    currentUser = res.user;
    localStorage.setItem('crm_user', JSON.stringify(currentUser));
    showApp();
  }).catch(err => {
    document.getElementById('loginMsg').innerHTML = '<div class="msg err">' + err.message + '</div>';
  });
}

function logout() {
  localStorage.removeItem('crm_user');
  currentUser = null;
  document.getElementById('app').style.display = 'none';
  document.getElementById('loginScreen').style.display = 'flex';
}

function showApp() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('app').style.display = 'block';
  document.getElementById('whoLabel').textContent = currentUser.name + ' (' + currentUser.role + ')';
  if (String(currentUser.role).toLowerCase() === 'admin') {
    document.getElementById('adminTabBtn').style.display = 'block';
  }
  initDropdowns();
  loadPending();
}

if (currentUser) { showApp(); }

// ---- tabs ----
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
    if (btn.dataset.tab === 'pending') loadPending();
  });
});

// ---- dropdowns ----
function initDropdowns() {
  apiGet('getStatusList').then(list => {
    ['status', 'filterStatus'].forEach(id => {
      const sel = document.getElementById(id);
      list.forEach(s => sel.insertAdjacentHTML('beforeend', '<option value="' + s + '">' + s + '</option>'));
    });
  });
  apiGet('getEngineerList').then(list => {
    const sel = document.getElementById('assignedTo');
    list.forEach(u => sel.insertAdjacentHTML('beforeend', '<option value="' + u.name + '">' + u.name + '</option>'));
  });
}

// ---- customer autocomplete ----
let searchTimer;
document.getElementById('custSearch').addEventListener('input', function() {
  clearTimeout(searchTimer);
  const q = this.value;
  if (q.length < 2) { document.getElementById('custResults').style.display = 'none'; return; }
  searchTimer = setTimeout(() => {
    apiGet('searchCustomers', { q }).then(showCustResults);
  }, 250);
});

let custCache = [];
function showCustResults(results) {
  custCache = results;
  const box = document.getElementById('custResults');
  if (!results.length) { box.style.display = 'none'; return; }
  box.innerHTML = results.map((r, i) =>
    '<div class="autocomplete-item" onclick="pickCustomer(' + i + ')">' +
    r.name + ' — ' + r.phone + (r.email ? ' — ' + r.email : '') + '</div>').join('');
  box.style.display = 'block';
}

function pickCustomer(i) {
  const c = custCache[i];
  document.getElementById('customerId').value = c.id;
  document.getElementById('customerName').value = c.name;
  document.getElementById('phone').value = c.phone;
  document.getElementById('altPhone').value = c.altPhone;
  document.getElementById('email').value = c.email;
  document.getElementById('address').value = c.address;
  document.getElementById('requirement').value = '';
  document.getElementById('custResults').style.display = 'none';
  document.getElementById('custSearch').value = c.name;

  apiGet('getCustomerHistory', { key: c.id }).then(history => {
    const card = document.getElementById('historyCard');
    if (!history.length) { card.style.display = 'none'; return; }
    document.getElementById('historyBody').innerHTML = history.map(h =>
      '<tr><td>' + h.callId + '</td><td>' + h.date + '</td><td>' + h.status + '</td><td>' +
      (h.requirement || '') + '</td><td>' + (h.assignedTo || '') + '</td></tr>').join('');
    card.style.display = 'block';
  });
}

// ---- new call ----
function submitCall() {
  const data = {
    customerId: document.getElementById('customerId').value || null,
    customerName: document.getElementById('customerName').value,
    phone: document.getElementById('phone').value,
    altPhone: document.getElementById('altPhone').value,
    email: document.getElementById('email').value,
    address: document.getElementById('address').value,
    product: document.getElementById('product').value,
    requirement: document.getElementById('requirement').value,
    assignedTo: document.getElementById('assignedTo').value,
    status: document.getElementById('status').value
  };
  if (!data.customerName || !data.phone || !data.requirement) {
    showMsg('newCallMsg', 'Customer Name, Phone and Requirement are required.', false);
    return;
  }
  apiPost('submitNewCall', data).then(res => {
    showMsg('newCallMsg', 'Saved! Call ID: ' + res.callId + ' (Customer: ' + res.customerId + ')', true);
    clearForm();
  }).catch(err => showMsg('newCallMsg', 'Error: ' + err.message, false));
}

function clearForm() {
  ['customerId','customerName','phone','altPhone','email','address','product','requirement','custSearch']
    .forEach(id => document.getElementById(id).value = '');
  document.getElementById('historyCard').style.display = 'none';
}

function showMsg(id, text, ok) {
  document.getElementById(id).innerHTML = '<div class="msg ' + (ok ? 'ok' : 'err') + '">' + text + '</div>';
}

// ---- pending ----
function loadPending() {
  apiGet('getPendingCalls').then(rows => {
    document.getElementById('pendingBody').innerHTML = rows.map(r =>
      '<tr><td>' + r.callId + '</td><td>' + r.customerName + '</td><td>' + r.phone + '</td><td>' + r.product +
      '</td><td>' + badge(r.status) + '</td><td>' +
      '<button class="secondary" onclick="markComplete(\'' + r.callId + '\')">Complete</button></td></tr>'
    ).join('');
  });
}

function badge(status) {
  const cls = { 'New': 'b-new', 'Assigned': 'b-assigned', 'Work Completed': 'b-completed',
    'Rejected': 'b-rejected', 'Closed': 'b-closed' }[status] || 'b-new';
  return '<span class="badge ' + cls + '">' + status + '</span>';
}

function markComplete(callId) {
  const notes = prompt('Closing notes? (optional)') || '';
  apiPost('completeCall', { callId, notes }).then(msg => { alert(msg); loadPending(); })
    .catch(err => alert('Error: ' + err.message));
}

// ---- search/edit ----
function runSearch() {
  const filters = { text: document.getElementById('filterText').value, status: document.getElementById('filterStatus').value };
  apiGet('searchCalls', { filters: JSON.stringify(filters) }).then(rows => {
    document.getElementById('searchBody').innerHTML = rows.map(r =>
      '<tr><td>' + r.callId + '</td><td>' + r.customerName + '</td><td>' + r.phone + '</td><td>' + badge(r.status) +
      '</td><td><button class="secondary" onclick="editCall(\'' + r.callId + '\')">Edit</button></td></tr>').join('');
  });
}

function editCall(callId) {
  const newStatus = prompt('New status? (blank to skip)');
  const newNotes = prompt('Add a note? (blank to skip)');
  const updates = {};
  if (newStatus) updates.status = newStatus;
  if (newNotes) updates.notes = newNotes;
  if (!Object.keys(updates).length) return;
  apiPost('updateCallRow', { callId, updates }).then(msg => { alert(msg); runSearch(); })
    .catch(err => alert('Error: ' + err.message));
}

// ---- reports ----
function loadStats() {
  apiGet('getMonthlyStats').then(stats => {
    document.getElementById('statsBody').innerHTML = Object.keys(stats).map(m =>
      '<tr><td>' + m + '</td><td>' + stats[m].total + '</td><td>' + stats[m].pending + '</td><td>' +
      stats[m].closed + '</td><td>' + stats[m].rejected + '</td></tr>').join('');
  });
}

// ---- admin ----
function runDedupe() {
  if (!confirm('This permanently removes duplicate rows. Continue?')) return;
  apiPost('removeDuplicates', {}).then(msg => showMsg('adminMsg', msg, true))
    .catch(err => showMsg('adminMsg', 'Error: ' + err.message, false));
}

// ---- PWA: register service worker ----
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
