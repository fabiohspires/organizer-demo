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
  descriptionLabel.textContent = showingIncome ? 'Nome da entrada (opcional)' : 'Nome da despesa';
  descriptionInput.placeholder = showingIncome ? 'Se deixar em branco, usamos a categoria' : 'Ex.: Conta de luz';
  descriptionInput.required = !showingIncome;
  submitButton.textContent = showingIncome ? 'Salvar entrada' : 'Salvar despesa';
  categoryExamples.textContent = showingIncome
    ? 'Exemplos: salário, renda extra ou reembolso.'
    : 'Exemplos: aluguel de casa, fatura de água, conta de luz ou internet.';
  renderCategoryOptions(showingIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES);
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
  const details = document.createElement('div');
  const description = document.createElement('span');
  const date = document.createElement('small');
  const amount = document.createElement('span');
  const deleteButton = document.createElement('button');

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
  deleteButton.textContent = 'Excluir';
  deleteButton.setAttribute('aria-label', 'Excluir lançamento: ' + expense.desc);
  deleteButton.addEventListener('click', () => deleteExpense(expense));

  row.append(details, amount, deleteButton);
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
  const description = descriptionInput.value.trim() || (showingIncome ? category : '');
  const amountInCents = parseAmountInCents(amountInput.value);

  if (!showingIncome && !description) {
    statusMessage.textContent = 'Digite uma descrição.';
    descriptionInput.focus();
    return;
  }

  if (amountInCents === null) {
    statusMessage.textContent = 'Digite um valor positivo, como 12,50.';
    amountInput.focus();
    return;
  }

  if (!category) {
    statusMessage.textContent = showingIncome
      ? 'Selecione a categoria da entrada.'
      : 'Selecione a categoria da despesa.';
    categoryInput.focus();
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
    category,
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
render();
