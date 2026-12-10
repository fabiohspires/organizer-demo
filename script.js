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
const expenseCategoryList = document.getElementById('expense-categories');
const incomeCategoryList = document.getElementById('income-categories');

const CATEGORY_STORAGE_KEY = STORAGE_KEY + '-categorias';
const categoryCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' });
let categoryLoadFailed = false;
let categoryCatalog = loadCategoryCatalog();

function isValidCategoryName(name) {
  return typeof name === 'string' && Boolean(name.trim()) && name.length <= 40;
}

function legacyCategoryId(name) {
  return 'legacy:' + name;
}

function defaultCategoryCatalog(legacy = {}) {
  const migrate = (defaults, custom) => {
    const names = Array.isArray(custom) ? custom.filter(isValidCategoryName) : [];
    return [...new Set([...defaults, ...names])].map((name) => ({
      id: legacyCategoryId(name), name, archived: false,
    }));
  };
  return {
    expense: migrate(EXPENSE_CATEGORIES, legacy.expense),
    income: migrate(INCOME_CATEGORIES, legacy.income),
  };
}

function isValidCategoryList(list) {
  return Array.isArray(list) &&
    list.every((category) => category && typeof category.id === 'string' && category.id &&
      isValidCategoryName(category.name) && typeof category.archived === 'boolean') &&
    new Set(list.map((category) => category.id)).size === list.length;
}

function loadCategoryCatalog() {
  try {
    const raw = JSON.parse(localStorage.getItem(CATEGORY_STORAGE_KEY) ?? '{}');
    if (raw?.version === 2 && isValidCategoryList(raw.income) && isValidCategoryList(raw.expense)) {
      return { income: raw.income, expense: raw.expense };
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw) && !('version' in raw) &&
        ['income', 'expense'].every((type) => !(type in raw) || Array.isArray(raw[type]))) {
      return defaultCategoryCatalog(raw);
    }
    throw new Error('Formato de categorias inválido');
  } catch {
    categoryLoadFailed = true;
    return defaultCategoryCatalog();
  }
}

function categoriesFor(type) {
  return categoryCatalog[type].filter((category) => !category.archived);
}

function categoryForMovement(movement) {
  // Categorias arquivadas ainda identificam os lançamentos do histórico.
  const id = movement.categoryId ?? (movement.category ? legacyCategoryId(movement.category) : null);
  const type = isIncome(movement) ? 'income' : 'expense';
  return categoryCatalog[type].find((category) => category.id === id)?.name || movement.category;
}

function displayDescription(movement) {
  return movement.usesCategoryName ? categoryForMovement(movement) || movement.desc : movement.desc;
}

function applyCategoryChange(type, nextList, message, focusId) {
  const next = { ...categoryCatalog, [type]: nextList };
  try {
    if (categoryLoadFailed) throw new Error('Categorias não carregadas');
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify({ version: 2, ...next }));
  } catch {
    categoryStatus.textContent = 'Não foi possível salvar as categorias neste navegador.';
    return false;
  }

  categoryCatalog = next;
  renderCategories(type, focusId);
  if (!movementPanel.hidden && movementType === type) {
    const selected = categoryInput.value;
    const active = categoriesFor(type);
    renderCategoryOptions(active);
    categoryInput.value = active.some((category) => category.id === selected) ? selected : '';
  }
  renderExpenseList();
  categoryStatus.textContent = message;
  return true;
}

function getCategoryName(type, field, exceptId) {
  const name = field.value.trim().replace(/\s+/g, ' ');
  if (!isValidCategoryName(name)) {
    categoryStatus.textContent = 'Digite um nome de até 40 caracteres.';
  } else if (categoriesFor(type).some((category) =>
    category.id !== exceptId && categoryCollator.compare(category.name, name) === 0
  )) {
    categoryStatus.textContent = 'Essa categoria já existe para esse tipo de lançamento.';
  } else {
    return name;
  }
  field.focus();
  return null;
}

function categoryAction(label, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  return button;
}

function createCategoryRow(type, category) {
  const row = document.createElement('li');
  const header = document.createElement('div');
  const name = document.createElement('span');
  const actions = document.createElement('div');
  const rename = categoryAction('Renomear');
  const remove = categoryAction('Excluir', 'category-delete');
  const editor = document.createElement('form');
  const label = document.createElement('label');
  const field = document.createElement('input');
  const editorActions = document.createElement('div');
  const save = categoryAction('Salvar', 'secondary-button');
  const cancel = categoryAction('Cancelar');

  row.className = 'category-row';
  header.className = 'category-row-header';
  name.className = 'category-name';
  name.textContent = category.name;
  actions.className = editorActions.className = 'category-actions';
  rename.setAttribute('aria-label', 'Renomear categoria: ' + category.name);
  rename.setAttribute('aria-expanded', 'false');
  remove.setAttribute('aria-label', 'Excluir categoria: ' + category.name);
  editor.className = 'category-editor';
  editor.hidden = true;
  label.textContent = 'Novo nome';
  field.required = true;
  field.maxLength = 40;
  label.append(field);
  save.type = 'submit';
  editorActions.append(save, cancel);
  editor.append(label, editorActions);

  function closeEditor() {
    editor.hidden = true;
    rename.setAttribute('aria-expanded', 'false');
    rename.focus();
  }

  rename.addEventListener('click', () => {
    if (!editor.hidden) {
      closeEditor();
      return;
    }
    field.value = category.name;
    categoryStatus.textContent = '';
    editor.hidden = false;
    rename.setAttribute('aria-expanded', 'true');
    field.focus();
    field.select();
  });
  cancel.addEventListener('click', closeEditor);
  editor.addEventListener('submit', (event) => {
    event.preventDefault();
    const nextName = getCategoryName(type, field, category.id);
    if (!nextName) return;
    if (nextName === category.name) {
      closeEditor();
      return;
    }
    const nextList = categoryCatalog[type].map((item) =>
      item.id === category.id ? { ...item, name: nextName } : item
    );
    applyCategoryChange(type, nextList, 'Categoria renomeada para ' + nextName + '.', category.id);
  });
  remove.addEventListener('click', () => {
    if (!confirm('Excluir a categoria “' + category.name + '”? Os lançamentos já registrados serão mantidos.')) {
      return;
    }
    const active = categoriesFor(type);
    const index = active.findIndex((item) => item.id === category.id);
    const nextFocus = active[index + 1] ?? active[index - 1];
    const nextList = categoryCatalog[type].map((item) =>
      item.id === category.id ? { ...item, archived: true } : item
    );
    if (applyCategoryChange(type, nextList, 'Categoria excluída. Seus lançamentos foram mantidos.', nextFocus?.id) &&
        !nextFocus) {
      newCategoryName.focus();
    }
  });

  actions.append(rename, remove);
  header.append(name, actions);
  row.append(header, editor);
  return { row, rename };
}

function renderCategories(focusType, focusId) {
  if (categoryLoadFailed) {
    categoryStatus.textContent = 'Não consegui carregar suas categorias neste navegador. Nenhuma alteração será salva.';
  }
  for (const [type, list] of [['expense', expenseCategoryList], ['income', incomeCategoryList]]) {
    list.replaceChildren();
    const active = categoriesFor(type);
    if (!active.length) {
      const empty = document.createElement('li');
      empty.className = 'hint';
      empty.textContent = 'Nenhuma categoria cadastrada.';
      list.append(empty);
      continue;
    }
    for (const category of active) {
      const { row, rename } = createCategoryRow(type, category);
      list.append(row);
      if (type === focusType && category.id === focusId) rename.focus();
    }
  }
}

function saveNewCategory(event) {
  event.preventDefault();
  const type = newCategoryType.value === 'income' ? 'income' : 'expense';
  const name = getCategoryName(type, newCategoryName);
  if (!name) return;
  const nextList = [...categoryCatalog[type], { id: 'category:' + createId(), name, archived: false }];
  if (applyCategoryChange(type, nextList, 'Categoria cadastrada: ' + name + '.')) {
    newCategoryName.value = '';
    newCategoryName.focus();
  }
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
    renderCategories();
    if (focus) document.getElementById('settings-title').focus();
    return;
  }

  if (focus) {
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
  categoryForm.addEventListener('submit', saveNewCategory);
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
    option.value = category.id;
    option.textContent = category.name;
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
    ? 'Informe o nome ou escolha uma categoria de entrada.'
    : 'Informe o nome ou escolha uma categoria de despesa.';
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
  if (!confirm('Excluir o lançamento “' + displayDescription(expense) + '”?')) {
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
  description.textContent = displayDescription(expense);
  const dateLabel = expense.date.split('-').reverse().join('/');
  const category = categoryForMovement(expense) || (isIncome(expense) ? 'Entrada' : 'Despesa');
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
  deleteButton.setAttribute('aria-label', 'Excluir lançamento: ' + displayDescription(expense));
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

function createId() {
  return globalThis.crypto?.randomUUID?.() ??
    (Date.now().toString(36) + Math.random().toString(36).slice(2));
}

function handleExpenseSubmit(event) {
  event.preventDefault();
  statusMessage.textContent = '';

  const category = categoriesFor(movementType).find((item) => item.id === categoryInput.value);
  const showingIncome = movementType === 'income';
  const manualDescription = descriptionInput.value.trim();
  const description = manualDescription || category?.name;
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

  const newExpense = {
    id: createId(),
    desc: description,
    cents: amountInCents,
    date: dateInput.value,
    type: movementType,
    category: category?.name ?? null,
    categoryId: category?.id ?? null,
    usesCategoryName: !manualDescription,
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
