'use strict';

/* ============================================================
   CONSTANTS
   ============================================================ */
const DATA_KEY = 'fincontrol_v2';

const CATEGORIES = {
  alimentacao: 'Alimentação',
  moradia: 'Moradia',
  transporte: 'Transporte',
  saude: 'Saúde',
  lazer: 'Lazer',
  educacao: 'Educação',
  vestuario: 'Vestuário',
  contas: 'Contas',
  compras: 'Compras',
  trabalho: 'Trabalho',
  outros: 'Outros',
};

/* ============================================================
   UTILITIES
   ============================================================ */
const genId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const fmt = (val) =>
  Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const monthDiff = (from, to) => {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
};

const fmtMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
};

const fmtMonthName = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
};

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const $ = (id) => document.getElementById(id);
const escHtml = (str) =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/* ============================================================
   DATA LAYER
   ============================================================ */
const defaultData = () => ({
  setupDone: false,
  salary: 0,
  savingsGoal: 0,
  fixedExpenses: [],   // { id, name, category, amount }
  subscriptions: [],   // { id, name, category, amount, startDate, cancelDate: null }
  purchases: [],       // { id, name, category, totalAmount, type:'cash'|'installment', installments, startMonth }
  monthlySavings: {},  // { 'YYYY-MM': number }
});

let data = defaultData();

function loadData() {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw) data = { ...defaultData(), ...JSON.parse(raw) };
    
    // Migrate old v1 data if exists and v2 is empty
    if (!raw && localStorage.getItem('fincontrol_v1')) {
      const oldRaw = localStorage.getItem('fincontrol_v1');
      const oldData = JSON.parse(oldRaw);
      data = { ...defaultData(), ...oldData };
      data.subscriptions = [];
      save();
    }
  } catch {
    data = defaultData();
  }
}

function save() {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
  } catch {
    showToast('Erro ao salvar dados', 'error');
  }
}

/* ============================================================
   BUSINESS LOGIC
   ============================================================ */
function getMonthSummary(month) {
  // Fixos
  const fixedTotal = data.fixedExpenses.reduce((s, e) => s + e.amount, 0);

  // Assinaturas ativas no mês solicitado
  const activeSubs = data.subscriptions.filter((sub) => {
    const isStarted = sub.startDate <= month;
    const isNotCancelled = !sub.cancelDate || sub.cancelDate >= month;
    return isStarted && isNotCancelled;
  });
  const subsTotal = activeSubs.reduce((s, e) => s + e.amount, 0);

  // Gasto à vista (dinheiro/débito/crédito à vista)
  const cashItems = data.purchases.filter(
    (p) => p.type === 'cash' && p.startMonth === month
  );
  const cashTotal = cashItems.reduce((s, p) => s + p.totalAmount, 0);

  // Parcelas ativas
  const installmentItems = data.purchases
    .filter((p) => p.type === 'installment')
    .map((p) => {
      const diff = monthDiff(p.startMonth, month);
      if (diff < 0 || diff >= p.installments) return null;
      const installmentAmount = parseFloat((p.totalAmount / p.installments).toFixed(2));
      const currentInstallment = diff + 1;
      const isLast = currentInstallment === p.installments;
      const pctPaid = ((currentInstallment - 1) / p.installments) * 100;
      return { ...p, installmentAmount, currentInstallment, isLast, pctPaid };
    })
    .filter(Boolean);

  const installmentsTotal = installmentItems.reduce((s, p) => s + p.installmentAmount, 0);

  // Poupança
  const savings = data.monthlySavings[month] || 0;

  const recurringTotal = fixedTotal + subsTotal;
  const totalCommitted = recurringTotal + cashTotal + installmentsTotal + savings;
  const available = data.salary - totalCommitted;
  const commitPct = data.salary > 0 ? (totalCommitted / data.salary) * 100 : 0;

  return {
    salary: data.salary,
    fixedTotal,
    activeSubs,
    subsTotal,
    recurringTotal,
    cashItems,
    cashTotal,
    installmentItems,
    installmentsTotal,
    savings,
    totalCommitted,
    available,
    commitPct,
  };
}

/* ============================================================
   APP STATE
   ============================================================ */
const state = {
  month: currentMonth(),
  page: 'dashboard',
};

/* ============================================================
   UI COMPONENTS
   ============================================================ */
function showToast(msg) {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.classList.add('going');
    setTimeout(() => el.remove(), 300);
  }, 2500);
}

let _confirmCallback = null;
function openConfirm(msg, onOk) {
  _confirmCallback = onOk;
  $('confirm-modal-text').textContent = msg;
  $('confirm-modal').style.display = 'flex';
}

function openOverlay(id) {
  $(id).style.display = 'flex';
}

function closeOverlay(id) {
  $(id).style.display = 'none';
}

function navigate(page) {
  state.page = page;
  renderPage();
  updateBottomNav();
}

function showPage(key) {
  document.querySelectorAll('.page').forEach((p) => {
    p.style.display = p.dataset.page === key ? 'flex' : 'none';
  });
  $('bottom-nav').style.display = key === 'setup' ? 'none' : 'flex';
}

function updateBottomNav() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === state.page);
  });
}

function emptyState(text) {
  return `<div class="empty-state">${escHtml(text)}</div>`;
}

/* ============================================================
   RENDER ROUTER
   ============================================================ */
function renderPage() {
  if (!data.setupDone) {
    showPage('setup');
    return;
  }
  showPage(state.page);
  switch (state.page) {
    case 'dashboard': renderDashboard(); break;
    case 'expenses':  renderExpensesPage(); break;
    case 'savings':   renderSavingsPage(); break;
    case 'history':   renderHistoryPage(); break;
  }
}

/* ============================================================
   RENDER — DASHBOARD
   ============================================================ */
function renderDashboard() {
  const s = getMonthSummary(state.month);
  const isNow = state.month === currentMonth();

  $('header-month-name').textContent = capitalize(fmtMonth(state.month));
  $('header-month-badge').textContent = isNow
    ? 'Mês atual'
    : state.month > currentMonth() ? 'Planejamento' : 'Histórico';

  $('dash-salary').textContent = fmt(s.salary);
  $('dash-committed').textContent = fmt(s.totalCommitted - s.savings);
  $('dash-savings').textContent = fmt(s.savings);
  $('dash-available').textContent = fmt(s.available);
  $('card-available').classList.toggle('negative', s.available < 0);

  const pct = Math.min(Math.max(s.commitPct, 0), 100);
  const fill = $('progress-fill');
  fill.style.width = `${pct}%`;
  fill.className = 'progress-bar-fill';
  if (s.commitPct > 100) fill.classList.add('danger');
  else if (s.commitPct > 80) fill.classList.add('warn');

  $('progress-pct-text').textContent = `${s.commitPct.toFixed(0)}% comprometido`;
  $('progress-avail-text').textContent = `Livre: ${fmt(Math.max(s.available, 0))}`;
  $('progress-avail-text').style.color = s.available >= 0 ? 'var(--text-main)' : 'var(--danger)';

  $('breakdown-chips').innerHTML = [
    { label: 'Recorrente', val: s.recurringTotal, color: '#6366f1' },
    { label: 'Parcelas', val: s.installmentsTotal, color: '#f59e0b' },
    { label: 'Mês', val: s.cashTotal, color: '#9ca3af' },
  ].map((c) => `
      <div class="chip">
        <span class="chip-dot" style="background-color:${c.color}"></span>
        <span>${c.label}</span>
      </div>`
    ).join('');

  renderInstallmentsList(s.installmentItems);
  renderMonthlyPreview(s);
  renderCashList(s.cashItems);
}

function renderInstallmentsList(items) {
  const el = $('installments-list');
  if (items.length === 0) {
    el.innerHTML = emptyState('Nenhuma parcela ativa neste mês.');
    return;
  }
  el.innerHTML = items.map((item) => `
    <div class="list-item">
      <div class="item-info">
        <div class="item-name">${escHtml(item.name)}</div>
        <div class="item-sub">Parcela ${item.currentInstallment} de ${item.installments} ${item.isLast ? ' (Última)' : ''}</div>
      </div>
      <div class="item-amount-block">
        <div class="item-val">${fmt(item.installmentAmount)}</div>
      </div>
      <button class="item-action-btn del-btn" data-del-purchase="${item.id}">Excluir</button>
    </div>`
  ).join('');
}

function renderMonthlyPreview(s) {
  const el = $('monthly-preview-list');
  const count = data.fixedExpenses.length + s.activeSubs.length;
  
  if (count === 0) {
    el.innerHTML = emptyState('Nenhuma despesa mensal cadastrada.');
    return;
  }
  
  const showItems = [
    ...data.fixedExpenses.map(i => ({...i, type: 'Fixo'})),
    ...s.activeSubs.map(i => ({...i, type: 'Assinatura'}))
  ].slice(0, 3);

  el.innerHTML = showItems.map((item) => `
    <div class="list-item">
      <div class="item-info">
        <div class="item-name">${escHtml(item.name)}</div>
        <div class="item-sub">${item.type}</div>
      </div>
      <div class="item-amount-block">
        <div class="item-val">${fmt(item.amount)}</div>
      </div>
    </div>`
  ).join('') + (count > 3 ? `<div class="list-item" style="justify-content:center;color:var(--text-muted);font-size:0.8rem">Mais ${count - 3} item(ns)...</div>` : '');
}

function renderCashList(items) {
  const el = $('cash-list');
  if (items.length === 0) {
    el.innerHTML = emptyState('Nenhum gasto lançado neste mês.');
    return;
  }
  el.innerHTML = items.map((item) => `
    <div class="list-item">
      <div class="item-info">
        <div class="item-name">${escHtml(item.name)}</div>
        <div class="item-sub">${CATEGORIES[item.category] || 'Outros'}</div>
      </div>
      <div class="item-amount-block">
        <div class="item-val">${fmt(item.totalAmount)}</div>
      </div>
      <button class="item-action-btn del-btn" data-del-purchase="${item.id}">Excluir</button>
    </div>`
  ).join('');
}

/* ============================================================
   RENDER — EXPENSES (Fixos + Assinaturas)
   ============================================================ */
function renderExpensesPage() {
  const s = getMonthSummary(state.month);
  $('expenses-total-value').textContent = fmt(s.recurringTotal);

  // Fixos
  const fixEl = $('fixed-expenses-list');
  if (data.fixedExpenses.length === 0) {
    fixEl.innerHTML = emptyState('Nenhum gasto fixo.');
  } else {
    fixEl.innerHTML = data.fixedExpenses.map((item) => `
      <div class="list-item">
        <div class="item-info">
          <div class="item-name">${escHtml(item.name)}</div>
          <div class="item-sub">${CATEGORIES[item.category] || 'Outros'}</div>
        </div>
        <div class="item-amount-block">
          <div class="item-val">${fmt(item.amount)}</div>
        </div>
        <button class="item-action-btn del-btn" data-del-fixed="${item.id}">Excluir</button>
      </div>`
    ).join('');
  }

  // Assinaturas
  const subEl = $('subscriptions-list');
  
  // Show all subscriptions, but indicate if cancelled
  if (data.subscriptions.length === 0) {
    subEl.innerHTML = emptyState('Nenhuma assinatura.');
  } else {
    subEl.innerHTML = data.subscriptions.map((item) => {
      const isCancelled = item.cancelDate && item.cancelDate < currentMonth();
      const cancelStatus = item.cancelDate 
        ? `<span class="badge-cancelled">Cancelada (${fmtMonth(item.cancelDate)})</span>`
        : '';
        
      return `
      <div class="list-item ${isCancelled ? 'item-cancelled' : ''}">
        <div class="item-info">
          <div class="item-name">${escHtml(item.name)} ${cancelStatus}</div>
          <div class="item-sub">${CATEGORIES[item.category] || 'Outros'}</div>
        </div>
        <div class="item-amount-block">
          <div class="item-val">${fmt(item.amount)}</div>
        </div>
        ${!item.cancelDate ? `<button class="item-action-btn cancel-btn" data-cancel-sub="${item.id}">Cancelar</button>` : ''}
        <button class="item-action-btn del-btn" data-del-sub="${item.id}">Excluir</button>
      </div>`;
    }).join('');
  }
}

/* ============================================================
   RENDER — SAVINGS PAGE
   ============================================================ */
function renderSavingsPage() {
  const total = Object.values(data.monthlySavings).reduce((s, v) => s + v, 0);
  $('savings-total').textContent = fmt(total);
  $('savings-month-label').textContent = capitalize(fmtMonthName(state.month));
  $('savings-month-input').value = data.monthlySavings[state.month] || '';

  const s = getMonthSummary(state.month);
  const currentSaving = data.monthlySavings[state.month] || 0;
  const canSave = s.available + currentSaving;
  $('savings-hint-text').textContent =
    canSave > 0
      ? `Você pode guardar até ${fmt(canSave)} este mês.`
      : 'Nenhum saldo disponível.';

  const entries = Object.entries(data.monthlySavings)
    .filter(([, v]) => v > 0)
    .sort(([a], [b]) => b.localeCompare(a));

  const histEl = $('savings-history-list');
  if (entries.length === 0) {
    histEl.innerHTML = emptyState('Nenhuma poupança registrada.');
  } else {
    histEl.innerHTML = entries.map(([month, amount]) => `
      <div class="list-item">
        <div class="item-info">
          <div class="item-name">${capitalize(fmtMonth(month))}</div>
        </div>
        <div class="item-amount-block">
          <div class="item-val success">${fmt(amount)}</div>
        </div>
      </div>`
    ).join('');
  }
}

/* ============================================================
   RENDER — HISTORY PAGE
   ============================================================ */
function renderHistoryPage() {
  const el = $('history-list');
  const months = Array.from({ length: 12 }, (_, i) => addMonths(currentMonth(), -(i + 1)));

  const relevant = months.filter((m) => {
    const s = getMonthSummary(m);
    return s.totalCommitted > 0 || s.savings > 0 || s.salary > 0;
  });

  if (relevant.length === 0) {
    el.innerHTML = emptyState('Nenhum histórico disponível.');
    return;
  }

  el.innerHTML = relevant.map((month) => {
    const s = getMonthSummary(month);
    return `
    <div class="list-card">
      <div class="list-card-header">
        <span class="list-card-title">${capitalize(fmtMonth(month))}</span>
      </div>
      <div class="list-item" style="border:none; padding-bottom: 8px;">
        <div class="item-info"><div class="item-sub">Comprometido</div></div>
        <div class="item-amount-block"><div class="item-val danger">${fmt(s.totalCommitted)}</div></div>
      </div>
      <div class="list-item" style="border:none; padding-top: 0; padding-bottom: 8px;">
        <div class="item-info"><div class="item-sub">Poupança</div></div>
        <div class="item-amount-block"><div class="item-val success">${fmt(s.savings)}</div></div>
      </div>
      <div class="list-item" style="padding-top: 0;">
        <div class="item-info"><div class="item-sub">Disponível</div></div>
        <div class="item-amount-block"><div class="item-val">${fmt(s.available)}</div></div>
      </div>
    </div>`;
  }).join('');
}

/* ============================================================
   FORM HANDLERS
   ============================================================ */
function handleSetup() {
  const salary = parseFloat($('setup-salary').value) || 0;
  const savingsGoal = parseFloat($('setup-savings-goal').value) || 0;

  if (salary <= 0) {
    showToast('Informe o salário.');
    return;
  }

  data.salary = salary;
  data.savingsGoal = savingsGoal;
  data.setupDone = true;
  save();
  state.month = currentMonth();
  navigate('dashboard');
}

function handleSaveExpense() {
  const name = $('exp-name').value.trim();
  const category = $('exp-category').value;
  const amount = parseFloat($('exp-amount').value) || 0;
  const typeBtn = document.querySelector('.type-btn.active');
  const type = typeBtn ? typeBtn.dataset.type : 'cash';
  const installments = parseInt($('exp-installments').value) || 0;

  if (!name || amount <= 0) {
    showToast('Preencha nome e valor corretamente.');
    return;
  }
  if (type === 'installment' && installments < 2) {
    showToast('Mínimo de 2 parcelas.');
    return;
  }

  data.purchases.push({
    id: genId(),
    name,
    category,
    totalAmount: amount,
    type,
    installments: type === 'installment' ? installments : 1,
    startMonth: state.month,
  });

  save();
  closeOverlay('add-expense-overlay');
  renderPage();
  showToast('Gasto salvo!');
}

function handleSaveFixed() {
  const name = $('fixed-name').value.trim();
  const category = $('fixed-category').value;
  const amount = parseFloat($('fixed-amount').value) || 0;

  if (!name || amount <= 0) {
    showToast('Preencha os dados.');
    return;
  }

  data.fixedExpenses.push({ id: genId(), name, category, amount });
  save();
  closeOverlay('add-fixed-overlay');
  renderPage();
  showToast('Despesa salva.');
}

function handleSaveSubscription() {
  const name = $('sub-name').value.trim();
  const category = $('sub-category').value;
  const amount = parseFloat($('sub-amount').value) || 0;

  if (!name || amount <= 0) {
    showToast('Preencha os dados.');
    return;
  }

  data.subscriptions.push({ 
    id: genId(), 
    name, 
    category, 
    amount, 
    startDate: currentMonth(), 
    cancelDate: null 
  });
  
  save();
  closeOverlay('add-subscription-overlay');
  renderPage();
  showToast('Assinatura salva.');
}

function handleSaveSavings() {
  const amount = parseFloat($('savings-month-input').value) || 0;
  if (amount < 0) return;

  const s = getMonthSummary(state.month);
  const currentSaving = data.monthlySavings[state.month] || 0;
  const canSave = s.available + currentSaving;

  if (amount > 0 && amount > canSave + 0.01) {
    showToast('Saldo insuficiente.');
    return;
  }

  if (amount === 0) {
    delete data.monthlySavings[state.month];
    showToast('Removido.');
  } else {
    data.monthlySavings[state.month] = amount;
    showToast('Salvo.');
  }

  save();
  renderSavingsPage();
  if (state.page === 'dashboard') renderDashboard();
}

function handleSaveSettings() {
  const salary = parseFloat($('settings-salary').value) || 0;
  const savingsGoal = parseFloat($('settings-savings-goal').value) || 0;

  if (salary <= 0) return;

  data.salary = salary;
  data.savingsGoal = savingsGoal;
  save();
  closeOverlay('settings-overlay');
  renderPage();
  showToast('Configurações salvas.');
}

/* ============================================================
   EVENTS & DELEGATION
   ============================================================ */
function initEvents() {
  $('btn-start').addEventListener('click', handleSetup);

  $('btn-prev-month').addEventListener('click', () => { state.month = addMonths(state.month, -1); renderDashboard(); });
  $('btn-next-month').addEventListener('click', () => { state.month = addMonths(state.month, 1); renderDashboard(); });
  $('btn-manage-expenses').addEventListener('click', () => navigate('expenses'));

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });

  $('salary-card').addEventListener('click', () => {
    $('settings-salary').value = data.salary;
    $('settings-savings-goal').value = data.savingsGoal;
    openOverlay('settings-overlay');
  });

  // Expense
  $('btn-add-expense').addEventListener('click', () => {
    $('exp-name').value = '';
    $('exp-amount').value = '';
    $('exp-installments').value = '';
    $('installments-group').style.display = 'none';
    document.querySelectorAll('.type-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
    openOverlay('add-expense-overlay');
  });
  $('btn-close-expense').addEventListener('click', () => closeOverlay('add-expense-overlay'));
  $('btn-save-expense').addEventListener('click', handleSaveExpense);

  document.querySelectorAll('.type-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const isInst = btn.dataset.type === 'installment';
      $('installments-group').style.display = isInst ? 'block' : 'none';
      $('exp-amount-label').textContent = isInst ? 'Valor total' : 'Valor';
      updateInstallmentPreview();
    });
  });

  const updateInstallmentPreview = () => {
    const amount = parseFloat($('exp-amount').value) || 0;
    const inst = parseInt($('exp-installments').value) || 0;
    const prev = $('installment-preview-text');
    if (amount > 0 && inst >= 2) prev.textContent = `Serão ${inst}x de ${fmt(amount / inst)}`;
    else prev.textContent = '';
  };
  $('exp-installments').addEventListener('input', updateInstallmentPreview);
  $('exp-amount').addEventListener('input', updateInstallmentPreview);

  // Fixed
  $('btn-add-fixed').addEventListener('click', () => {
    $('fixed-name').value = ''; $('fixed-amount').value = '';
    openOverlay('add-fixed-overlay');
  });
  $('btn-close-fixed').addEventListener('click', () => closeOverlay('add-fixed-overlay'));
  $('btn-save-fixed').addEventListener('click', handleSaveFixed);

  // Subs
  $('btn-add-subscription').addEventListener('click', () => {
    $('sub-name').value = ''; $('sub-amount').value = '';
    openOverlay('add-subscription-overlay');
  });
  $('btn-close-subscription').addEventListener('click', () => closeOverlay('add-subscription-overlay'));
  $('btn-save-subscription').addEventListener('click', handleSaveSubscription);

  // Savings
  $('btn-save-savings').addEventListener('click', handleSaveSavings);

  // Settings
  $('btn-close-settings').addEventListener('click', () => closeOverlay('settings-overlay'));
  $('btn-save-settings').addEventListener('click', handleSaveSettings);
  $('btn-reset-app').addEventListener('click', () => {
    openConfirm('Apagar todos os dados permanentemente?', () => {
      localStorage.removeItem(DATA_KEY);
      data = defaultData();
      closeOverlay('settings-overlay');
      state.page = 'dashboard';
      state.month = currentMonth();
      renderPage();
    });
  });

  // Modal
  $('btn-confirm-cancel').addEventListener('click', () => { $('confirm-modal').style.display = 'none'; _confirmCallback = null; });
  $('btn-confirm-ok').addEventListener('click', () => { if (_confirmCallback) _confirmCallback(); $('confirm-modal').style.display = 'none'; _confirmCallback = null; });

  // Delegated Actions
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;

    if (btn.dataset.delPurchase) {
      openConfirm('Excluir este gasto?', () => {
        data.purchases = data.purchases.filter(p => p.id !== btn.dataset.delPurchase);
        save(); renderPage();
      });
    } else if (btn.dataset.delFixed) {
      openConfirm('Excluir despesa fixa?', () => {
        data.fixedExpenses = data.fixedExpenses.filter(f => f.id !== btn.dataset.delFixed);
        save(); renderPage();
      });
    } else if (btn.dataset.delSub) {
      openConfirm('Excluir assinatura do histórico?', () => {
        data.subscriptions = data.subscriptions.filter(s => s.id !== btn.dataset.delSub);
        save(); renderPage();
      });
    } else if (btn.dataset.cancelSub) {
      openConfirm('Cancelar assinatura? Ela não será cobrada no próximo mês.', () => {
        const sub = data.subscriptions.find(s => s.id === btn.dataset.cancelSub);
        if (sub) {
          sub.cancelDate = currentMonth();
          save(); renderPage();
          showToast('Assinatura cancelada.');
        }
      });
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  loadData();
  renderPage();
  initEvents();
});
