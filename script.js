'use strict';

const STORAGE_KEY = 'organizer-demo-gastos-v1';
const CENTS_PER_REAL = 100;
const INCOME_CATEGORIES = [
  'Salário', 'Renda extra', 'Reembolso', 'Transferência recebida', 'Outras entradas',
];
const EXPENSE_CATEGORIES = [
  'Aluguel', 'Água', 'Luz', 'Internet e telefone', 'Contas em geral',
  'Mercado', 'Transporte', 'Saúde', 'Lazer', 'Outros',
];

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const monthFormatter = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
});

const expenseForm = document.getElementById('entry');
const descriptionInput = document.getElementById('desc');
const amountInput = document.getElementById('amount');
const dateInput = document.getElementById('date');
const statusMessage = document.getElementById('status');
const monthLabel = document.getElementById('month');
const monthlyTotal = document.getElementById('total');
const expenseList = document.getElementById('items');
const emptyMessage = document.getElementById('empty');
const incomeButton = document.getElementById('add-income');
const expenseButton = document.getElementById('add-expense');
const movementPanel = document.getElementById('movement-panel');
const movementTitle = document.getElementById('add-title');
const descriptionLabel = document.getElementById('description-label');
const categoryExamples = document.getElementById('category-examples');
const movementFilter = document.getElementById('movement-filter');
const cancelButton = document.getElementById('cancel-movement');
const categoryInput = document.getElementById('category');
const submitButton = document.getElementById('submit-movement');
const incomeTotal = document.getElementById('income-total');
const balanceTotal = document.getElementById('balance-total');


const accountMenu = document.getElementById('account-menu');
const dashboardView = document.getElementById('dashboard-view');
const profilePanel = document.getElementById('profile-panel');
const settingsPanel = document.getElementById('settings-panel');
const categoryForm = document.getElementById('category-form');
const newCategoryType = document.getElementById('new-category-type');
const newCategoryName = document.getElementById('new-category-name');
const categoryStatus = document.getElementById('category-status');
const customExpenseList = document.getElementById('custom-expenses');
const customIncomeList = document.getElementById('custom-incomes');

const CATEGORY_STORAGE_KEY = STORAGE_KEY + '-categorias';
let categoryLoadFailed = false;
let customCategories = loadCustomCategories();

function loadCustomCategories() {
  try {
    const raw = JSON.parse(localStorage.getItem(CATEGORY_STORAGE_KEY) ?? '{}');
    const safeList = (value) => Array.isArray(value)
      ? value.filter((name) => typeof name === 'string' && name.trim() && name.length <= 40)
      : [];
    return { income: safeList(raw?.income), expense: safeList(raw?.expense) };
  } catch {
    categoryLoadFailed = true;
    return { income: [], expense: [] };
  }
}

function categoriesFor(type) {
  const defaults = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return [...defaults, ...customCategories[type]];
}

function renderCustomCategories() {
  for (const [type, list] of [['expense', customExpenseList], ['income', customIncomeList]]) {
    list.replaceChildren();
    if (!customCategories[type].length) {
      const empty = document.createElement('li');
      empty.className = 'empty-pill';
      empty.textContent = 'Nenhuma categoria criada.';
      list.append(empty);
      continue;
    }
    for (const name of customCategories[type]) {
      const item = document.createElement('li');
      item.textContent = name;
      list.append(item);
    }
  }
}

function saveCustomCategory(event) {
  event.preventDefault();
  const type = newCategoryType.value === 'income' ? 'income' : 'expense';
  const name = newCategoryName.value.trim().replace(/\s+/g, ' ');
  if (!name) {
    categoryStatus.textContent = 'Digite o nome da categoria.';
    newCategoryName.focus();
    return;
  }
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' });
  if (categoriesFor(type).some((category) => collator.compare(category, name) === 0)) {
    categoryStatus.textContent = 'Essa categoria já existe para esse tipo de lançamento.';
    return;
  }
  const next = { ...customCategories, [type]: [...customCategories[type], name] };
  try {
    if (categoryLoadFailed) throw new Error('Categorias não carregadas');
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    categoryStatus.textContent = 'Não foi possível salvar a categoria neste navegador.';
    return;
  }
  customCategories = next;
  newCategoryName.value = '';
  renderCustomCategories();
  if (!movementPanel.hidden && movementType === type) {
    const selected = categoryInput.value;
    renderCategoryOptions(categoriesFor(type));
    categoryInput.value = selected;
  }
  categoryStatus.textContent = 'Categoria cadastrada: ' + name + '.';
}

function renderPage({ focus = false } = {}) {
  const currentPage = window.location.hash.slice(1);
  const showingProfile = currentPage === 'perfil';
  const showingSettings = currentPage === 'configuracoes';

  accountMenu.open = false;
  dashboardView.hidden = showingProfile || showingSettings;
  profilePanel.hidden = !showingProfile;
  settingsPanel.hidden = !showingSettings;

  if (showingProfile) {
    if (focus) document.getElementById('profile-title').focus();
    return;
  }

  if (showingSettings) {
    renderCustomCategories();
    if (focus) document.getElementById('settings-title').focus();
    return;
  }

  if (currentPage === 'nova-entrada' || currentPage === 'nova-despesa') {
    openMovementForm(currentPage === 'nova-entrada' ? 'income' : 'expense');
    // O endereço volta ao início, mas mantém o formulário aberto.
    window.history.replaceState(null, '', '#inicio');
  } else if (focus) {
    accountMenu.querySelector('summary').focus();
  }
}

function goToPage(page) {
  const hash = '#' + page;
  if (window.location.hash === hash) {
    renderPage({ focus: true });
  } else {
    window.location.hash = hash;
  }
}

function setupMenu() {
  document.getElementById('open-profile').addEventListener('click', () => goToPage('perfil'));
  document.getElementById('open-settings').addEventListener('click', () => goToPage('configuracoes'));
  document.getElementById('settings-add-income').addEventListener('click', () => goToPage('nova-entrada'));
  document.getElementById('settings-add-expense').addEventListener('click', () => goToPage('nova-despesa'));
  categoryForm.addEventListener('submit', saveCustomCategory);
  window.addEventListener('hashchange', () => renderPage({ focus: true }));

  document.addEventListener('click', (event) => {
    if (accountMenu.open && !accountMenu.contains(event.target)) accountMenu.open = false;
  });
  accountMenu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && accountMenu.open) {
      accountMenu.open = false;
      accountMenu.querySelector('summary').focus();
    }
  });
}

let expenses = [];
let storageLoadFailed = false;
let movementType = 'expense';

function isIncome(expense) {
  return expense.type === 'income';
}

function renderCategoryOptions(categories) {
  categoryInput.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Selecione uma categoria';
  categoryInput.append(placeholder);

  for (const category of categories) {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    categoryInput.append(option);
  }

  categoryInput.value = '';
}

function closeMovementForm() {
  const returnButton = movementType === 'income' ? incomeButton : expenseButton;

  expenseForm.reset();
  dateInput.value = formatLocalDate();
  movementPanel.hidden = true;
  incomeButton.setAttribute('aria-expanded', 'false');
  expenseButton.setAttribute('aria-expanded', 'false');
  returnButton.focus();
}

function openMovementForm(type) {
  if (!movementPanel.hidden && movementType === type) {
    descriptionInput.focus();
    return;
  }

  movementType = type;
  const showingIncome = type === 'income';

  expenseForm.reset();
  dateInput.value = formatLocalDate();
  movementPanel.hidden = false;
  incomeButton.setAttribute('aria-expanded', String(showingIncome));
  expenseButton.setAttribute('aria-expanded', String(!showingIncome));
  movementTitle.textContent = showingIncome ? 'Nova entrada' : 'Nova despesa';
  descriptionLabel.textContent = showingIncome ? 'Nome da entrada' : 'Nome da despesa';
  descriptionInput.placeholder = showingIncome ? 'Se deixar em branco, usamos a categoria' : 'Ex.: Conta de luz';
  submitButton.textContent = showingIncome ? 'Salvar entrada' : 'Salvar despesa';
  categoryExamples.textContent = showingIncome
    ? 'Informe o nome ou escolha uma categoria, como Salário ou Reembolso.'
    : 'Informe o nome ou escolha uma categoria, como Mercado ou Luz.';
  renderCategoryOptions(categoriesFor(type));
  statusMessage.textContent = '';
  (showingIncome ? categoryInput : descriptionInput).focus();
}

function formatLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return [year, month, day].join('-');
}

function formatCurrency(cents) {
  return currencyFormatter.format(cents / CENTS_PER_REAL);
}

function parseAmountInCents(value) {
  const amount = value.trim();

  if (!/^\d{1,8}(?:[,.]\d{1,2})?$/.test(amount)) {
    return null;
  }

  // Calcular em centavos evita erros de arredondamento ao somar valores.
  const [reais, decimalPart = ''] = amount.split(/[,.]/);
  const cents = Number(reais) * CENTS_PER_REAL + Number(decimalPart.padEnd(2, '0'));

  return cents > 0 ? cents : null;
}

function isValidSavedExpense(expense) {
  return Boolean(
    expense &&
      typeof expense.desc === 'string' &&
      Number.isSafeInteger(expense.cents) &&
      expense.cents > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(expense.date) &&
      typeof expense.id === 'string'
  );
}

function loadExpenses() {
  try {
    const savedExpenses = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');

    if (!Array.isArray(savedExpenses)) {
      throw new Error('Formato inválido');
    }

    return savedExpenses.filter(isValidSavedExpense);
  } catch {
    storageLoadFailed = true;
    statusMessage.textContent = 'Não consegui carregar o armazenamento deste navegador.';
    return [];
  }
}

function saveExpenses(nextExpenses) {
  // Não sobrescreva dados que o navegador não conseguiu carregar.
  if (storageLoadFailed) {
    statusMessage.textContent = 'Não foi possível salvar neste navegador.';
    return false;
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextExpenses));
    expenses = nextExpenses;
    return true;
  } catch {
    statusMessage.textContent =
      'Não foi possível salvar neste navegador. Seus gastos não foram alterados.';
    return false;
  }
}

function renderMonthlyTotal() {
  const today = new Date();
  const currentMonth = formatLocalDate(today).slice(0, 7);
  const monthlyMovements = expenses.filter((expense) => expense.date.slice(0, 7) === currentMonth);
  const totals = monthlyMovements.reduce(
    (summary, expense) => {
      summary[isIncome(expense) ? 'income' : 'expense'] += expense.cents;
      return summary;
    },
    { income: 0, expense: 0 }
  );

  monthLabel.textContent = monthFormatter.format(today);
  incomeTotal.textContent = formatCurrency(totals.income);
  monthlyTotal.textContent = formatCurrency(totals.expense);
  balanceTotal.textContent = formatCurrency(totals.income - totals.expense);
}

function deleteExpense(expense) {
  if (!confirm('Excluir o lançamento “' + expense.desc + '”?')) {
    return;
  }

  const remainingExpenses = expenses.filter((item) => item.id !== expense.id);

  if (saveExpenses(remainingExpenses)) {
    render();
    statusMessage.textContent = 'Lançamento excluído.';
    (movementPanel.hidden ? expenseButton : descriptionInput).focus();
  }
}

function createExpenseRow(expense) {
  const row = document.createElement('li');
  const icon = document.createElement('span');
  const details = document.createElement('div');
  const description = document.createElement('span');
  const date = document.createElement('small');
  const amount = document.createElement('span');
  const deleteButton = document.createElement('button');

  row.className = 'movement-row';
  icon.className = isIncome(expense) ? 'movement-icon is-income' : 'movement-icon';
  icon.textContent = isIncome(expense) ? '↗' : '↘';
  icon.setAttribute('aria-hidden', 'true');
  description.className = 'movement-description';
  date.className = 'movement-meta';
  description.textContent = expense.desc;
  const dateLabel = expense.date.split('-').reverse().join('/');
  const category = expense.category || (isIncome(expense) ? 'Entrada' : 'Despesa');
  date.textContent = dateLabel + ' · ' + category;
  details.append(description, date);

  amount.className = 'value';
  if (isIncome(expense)) {
    amount.className += ' value-income';
  }
  amount.textContent = (isIncome(expense) ? '+ ' : '− ') + formatCurrency(expense.cents);

  deleteButton.type = 'button';
  deleteButton.className = 'delete-movement';
  deleteButton.title = 'Excluir';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7');
  svg.append(path);
  deleteButton.append(svg);
  deleteButton.setAttribute('aria-label', 'Excluir lançamento: ' + expense.desc);
  deleteButton.addEventListener('click', () => deleteExpense(expense));

  row.append(icon, details, amount, deleteButton);
  return row;
}

function renderExpenseList() {
  const filter = movementFilter.value || 'all';
  const visibleExpenses = expenses
    .filter((expense) => filter === 'all' || filter === (isIncome(expense) ? 'income' : 'expense'))
    .sort((first, second) => second.date.localeCompare(first.date));

  emptyMessage.hidden = visibleExpenses.length > 0;
  emptyMessage.textContent = {
    all: 'Nenhum lançamento registrado.',
    income: 'Nenhuma entrada registrada.',
    expense: 'Nenhuma despesa registrada.',
  }[filter];
  expenseList.replaceChildren();

  for (const expense of visibleExpenses) {
    expenseList.append(createExpenseRow(expense));
  }
}

function render() {
  renderMonthlyTotal();
  renderExpenseList();
}

function handleExpenseSubmit(event) {
  event.preventDefault();
  statusMessage.textContent = '';

  const category = categoryInput.value;
  const showingIncome = movementType === 'income';
  const description = descriptionInput.value.trim() || category;
  const amountInCents = parseAmountInCents(amountInput.value);

  if (!description) {
    statusMessage.textContent = 'Informe um nome ou escolha uma categoria.';
    descriptionInput.focus();
    return;
  }

  if (amountInCents === null) {
    statusMessage.textContent = 'Digite um valor positivo, como 12,50.';
    amountInput.focus();
    return;
  }

  const id =
    globalThis.crypto?.randomUUID?.() ??
    (Date.now().toString(36) + Math.random().toString(36).slice(2));

  const newExpense = {
    id,
    desc: description,
    cents: amountInCents,
    date: dateInput.value,
    type: movementType,
    category: category || null,
  };

  if (!saveExpenses([newExpense, ...expenses])) {
    return;
  }

  closeMovementForm();
  render();
  statusMessage.textContent = showingIncome ? 'Entrada registrada.' : 'Despesa registrada.';
}

expenses = loadExpenses();
dateInput.value = formatLocalDate();
incomeButton.addEventListener('click', () => openMovementForm('income'));
expenseButton.addEventListener('click', () => openMovementForm('expense'));
expenseForm.addEventListener('submit', handleExpenseSubmit);
cancelButton.addEventListener('click', () => {
  closeMovementForm();
  statusMessage.textContent = '';
});
movementFilter.addEventListener('change', renderExpenseList);
setupMenu();
render();
renderPage();
