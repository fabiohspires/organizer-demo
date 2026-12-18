'use strict';

const STORAGE_KEY = 'organizer-demo-gastos-v1';
const demoStorage = window.organizerDemoStorage ?? window.localStorage;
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
const shareRecipient = document.getElementById('share-expense-recipient');
const shareField = document.getElementById('share-expense-field');
const movementClassification = createClassificationPicker('category', 'category-species', 'category-subclass');
const submitButton = document.getElementById('submit-movement');
const incomeTotal = document.getElementById('income-total');
const balanceTotal = document.getElementById('balance-total');
const openingBalance = document.getElementById('opening-balance');
const invoiceAmount = document.getElementById('summary-invoice-payments');

const accountMenu = document.getElementById('account-menu');
const dashboardView = document.getElementById('dashboard-view');
const profilePanel = document.getElementById('profile-panel');
const settingsPanel = document.getElementById('settings-panel');
const creditPanel = document.getElementById('credit-panel');
const statsPanel = document.getElementById('stats-panel');
const categoryForm = document.getElementById('category-form');
const newCategoryType = document.getElementById('new-category-type');
const newCategoryParent = document.getElementById('new-category-parent');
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

function seedClassification(catalog) {
  const groups = {
    expense: [
      ['Moradia', ['Aluguel', 'Água', 'Luz', 'Gás', 'Condomínio', 'IPTU', 'Internet e telefone',
        ['Manutenção', ['Reparos', 'Limpeza']]]],
      ['Alimentação', [['Mercado', ['Mercearia', 'Hortifruti', 'Açougue', 'Padaria']], 'Restaurante', 'Refeições no trabalho']],
      ['Fast food', ['Pizza', ['Lanche', ['Hambúrguer', 'Sanduíche', 'Salgado']], 'Açaí', 'Sorvete']],
      ['Transporte', ['Combustível', 'Transporte público', 'Aplicativo de transporte', 'Estacionamento e pedágio',
        ['Veículo', ['Manutenção do veículo', 'Seguro do veículo', 'IPVA e licenciamento']]]],
      ['Saúde', [['Farmácia', ['Medicamentos', 'Higiene e cuidados']], 'Consultas', 'Exames', 'Plano de saúde', 'Odontologia']],
      ['Compras em geral', [['Roupas', ['Vestuário', 'Calçados', 'Acessórios']], 'Eletrônicos', 'Itens para casa', 'Presentes']],
      ['Serviços', [['Assinaturas', ['Streaming', 'Música', 'Aplicativos e software', 'Clubes']], 'Serviços avulsos']],
      ['Educação', ['Mensalidade', 'Cursos', 'Livros e material escolar']],
      ['Lazer', ['Cinema e eventos', 'Jogos', 'Passeios e viagens', 'Esporte e academia']],
      ['Família e pets', ['Creche', 'Cuidados infantis', 'Ração', 'Veterinário']],
      ['Despesas financeiras', ['Tarifas', 'Juros', 'Empréstimos', 'Impostos e taxas']],
      ['Outros', ['Contas em geral', 'Doações', 'Imprevistos']],
    ],
    income: [
      ['Rendimentos', ['Salário', 'Renda extra', 'Benefícios', 'Rendimentos de investimentos']],
      ['Recebimentos', ['Reembolso', 'Transferência recebida', 'Outras entradas']],
    ],
  };
  const result = {};
  for (const [type, seeds] of Object.entries(groups)) {
    const list = catalog[type].map((item) => ({ ...item }));
    const attachSeeds = (nodes, parentId = null) => {
      for (const seed of nodes) {
        const [name, children = []] = Array.isArray(seed) ? seed : [seed];
        const id = 'classification:' + JSON.stringify([parentId, name]);
        const matching = list.find((item) => (item.parentId ?? null) === parentId &&
          categoryCollator.compare(item.name, name) === 0);
        const legacy = list.find((item) => item.id === legacyCategoryId(name));
        const item = list.find((entry) => entry.id === id) ?? matching ?? legacy;
        if (item) {
          if (item.archived) continue;
          if (item === legacy && item.parentId === undefined && parentId &&
              !list.some((child) => child.parentId === item.id)) item.parentId = parentId;
          attachSeeds(children, item.id);
        } else {
          list.push({ id, parentId, name, archived: false });
          attachSeeds(children, id);
        }
      }
    };
    attachSeeds(seeds);
    result[type] = list;
  }
  return result;
}

function loadCategoryCatalog() {
  try {
    const raw = JSON.parse(demoStorage.getItem(CATEGORY_STORAGE_KEY) ?? '{}');
    if ([2, 3, 4, 5].includes(raw?.version) && isValidCategoryList(raw.income) && isValidCategoryList(raw.expense)) {
      const catalog = { income: raw.income, expense: raw.expense };
      return raw.version === 5 ? catalog : seedClassification(catalog);
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw) && !('version' in raw) &&
        ['income', 'expense'].every((type) => !(type in raw) || Array.isArray(raw[type]))) {
      return seedClassification(defaultCategoryCatalog(raw));
    }
    throw new Error('Formato de classificação inválido');
  } catch {
    categoryLoadFailed = true;
    return seedClassification(defaultCategoryCatalog());
  }
}

function categoriesFor(type) {
  return categoryCatalog[type].filter((category) => !category.archived);
}

function categoryLineage(category, list) {
  const path = [];
  while (category && !path.some((item) => item.id === category.id)) {
    path.unshift(category);
    category = list.find((item) => item.id === category.parentId);
  }
  return path;
}

function categoryPath(category, type) {
  return categoryLineage(category, categoryCatalog[type]).map((item) => item.name).join(' › ');
}

function categoryDepth(category, type) {
  return categoryLineage(category, categoryCatalog[type]).length - 1;
}

function fillParentOptions(select, type, depth) {
  select.replaceChildren(new Option(depth === 2 ? 'Selecione uma espécie' : 'Selecione uma classe', ''));
  if (!depth) return;
  for (const item of categoriesFor(type)) {
    if (categoryDepth(item, type) === depth - 1) {
      select.add(new Option(categoryPath(item, type), item.id));
    }
  }
}

function categoryForMovement(movement) {
  // Categorias arquivadas ainda identificam os lançamentos do histórico.
  const id = movement.categoryId ?? (movement.category ? legacyCategoryId(movement.category) : null);
  const type = isIncome(movement) ? 'income' : 'expense';
  const category = categoryCatalog[type].find((item) => item.id === id);
  return category ? categoryPath(category, type) : movement.category;
}

function displayDescription(movement) {
  return movement.usesCategoryName ? categoryForMovement(movement) || movement.desc : movement.desc;
}

function applyCategoryChange(type, nextList, message, focusId) {
  const next = { ...categoryCatalog, [type]: nextList };
  try {
    if (categoryLoadFailed) throw new Error('Categorias não carregadas');
    demoStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify({ version: 5, ...next }));
  } catch {
    categoryStatus.textContent = 'Não foi possível salvar as categorias neste navegador.';
    return false;
  }

  categoryCatalog = next;
  renderCategories(type, focusId);
  if (!movementPanel.hidden && movementType === type) {
    movementClassification.set(type, movementClassification.selectedId());
  }
  renderExpenseList();
  if (type === 'expense') renderMonthlyTotal();
  categoryStatus.textContent = message;
  return true;
}

function getCategoryName(type, field, parentId, exceptId) {
  const name = field.value.trim().replace(/\s+/g, ' ');
  if (!isValidCategoryName(name)) {
    categoryStatus.textContent = 'Digite um nome de até 40 caracteres.';
  } else if (categoriesFor(type).some((category) =>
    category.id !== exceptId && (category.parentId ?? null) === parentId &&
    categoryCollator.compare(category.name, name) === 0
  )) {
    categoryStatus.textContent = 'Já existe um item com esse nome neste nível.';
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
  const rename = categoryAction('Editar');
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
  const depth = categoryDepth(category, type);
  const level = ['classe', 'espécie', 'subclasse'][depth];
  name.textContent = category.name;
  actions.className = editorActions.className = 'category-actions';
  rename.setAttribute('aria-label', 'Editar ' + level + ': ' + category.name);
  rename.setAttribute('aria-expanded', 'false');
  remove.setAttribute('aria-label', 'Excluir ' + level + ': ' + category.name);
  editor.className = 'category-editor';
  editor.hidden = true;
  label.textContent = 'Novo nome';
  field.required = true;
  field.maxLength = 40;
  label.append(field);
  save.type = 'submit';
  editorActions.append(save, cancel);
  const parentLabel = document.createElement('label');
  const parent = document.createElement('select');
  parentLabel.append(depth === 2 ? 'Espécie' : 'Classe', parent);
  parent.required = depth > 0;
  editor.append(label, parentLabel, editorActions);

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
    fillParentOptions(parent, type, depth);
    parent.value = category.parentId ?? '';
    parentLabel.hidden = depth === 0;
    categoryStatus.textContent = '';
    editor.hidden = false;
    rename.setAttribute('aria-expanded', 'true');
    field.focus();
    field.select();
  });
  cancel.addEventListener('click', closeEditor);
  editor.addEventListener('submit', (event) => {
    event.preventDefault();
    const nextName = getCategoryName(type, field, parent.value || null, category.id);
    if (!nextName) return;
    if (nextName === category.name && parent.value === (category.parentId ?? '')) {
      closeEditor();
      return;
    }
    const nextList = categoryCatalog[type].map((item) =>
      item.id === category.id ? { ...item, name: nextName, parentId: parent.value || null } : item
    );
    applyCategoryChange(type, nextList, 'Item atualizado: ' + nextName + '.', category.id);
  });
  remove.addEventListener('click', () => {
    if (categoriesFor(type).some((item) => item.parentId === category.id)) {
      categoryStatus.textContent = 'Mova ou exclua os itens vinculados antes de excluir este item.';
      return;
    }
    if (!confirm('Excluir “' + category.name + '”? Os lançamentos já registrados serão mantidos.')) {
      return;
    }
    const active = categoriesFor(type);
    const index = active.findIndex((item) => item.id === category.id);
    const nextFocus = active[index + 1] ?? active[index - 1];
    const nextList = categoryCatalog[type].map((item) =>
      item.id === category.id ? { ...item, archived: true } : item
    );
    if (applyCategoryChange(type, nextList, 'Item excluído. Seus lançamentos foram mantidos.', nextFocus?.id) &&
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
  const openBranches = new Set([...document.querySelectorAll('.classification-branch:not([hidden])')].map((branch) => branch.dataset.id));
  const previousParent = newCategoryParent.value;
  fillParentOptions(newCategoryParent, newCategoryType.value, newCategoryDepth);
  if ([...newCategoryParent.options].some((option) => option.value === previousParent)) {
    newCategoryParent.value = previousParent;
  }
  for (const [type, list] of [['expense', expenseCategoryList], ['income', incomeCategoryList]]) {
    list.replaceChildren();
    const active = categoriesFor(type);
    if (!active.length) {
      const empty = document.createElement('li');
      empty.className = 'hint';
      empty.textContent = 'Nenhuma classe cadastrada.';
      list.append(empty);
      continue;
    }
    let focused;
    const focusPath = type === focusType ? categoryLineage(active.find((item) => item.id === focusId), active) : [];
    const addRow = (target, category) => {
      const { row, rename } = createCategoryRow(type, category);
      target.append(row);
      if (type === focusType && category.id === focusId) focused = rename;
      return row;
    };
    const addBranch = (target, category) => {
      const row = addRow(target, category);
      const children = active.filter((item) => item.parentId === category.id);
      if (children.length) {
        const toggle = categoryAction(category.name, 'classification-toggle');
        const nested = document.createElement('ul');
        const label = row.querySelector('.category-name');
        nested.className = 'category-list classification-branch';
        nested.dataset.id = category.id;
        nested.id = 'classification-branch-' + type + '-' + active.indexOf(category);
        nested.hidden = !(openBranches.has(category.id) || focusPath.some((item) => item.id === category.id));
        toggle.setAttribute('aria-controls', nested.id);
        toggle.setAttribute('aria-expanded', String(!nested.hidden));
        toggle.addEventListener('click', () => {
          nested.hidden = !nested.hidden;
          toggle.setAttribute('aria-expanded', String(!nested.hidden));
        });
        label.replaceChildren(toggle);
        row.append(nested);
        for (const child of children) addBranch(nested, child);
      }
    };
    for (const category of active.filter((item) => !item.parentId)) addBranch(list, category);
    focused?.focus();
  }
}

const categoryButtons = ['create-category', 'create-class', 'create-subcategory']
  .map((id) => document.getElementById(id));
let newCategoryDepth = 0;

function openCategoryForm(depth) {
  newCategoryDepth = depth;
  categoryForm.hidden = false;
  categoryButtons.forEach((button, index) => button.setAttribute('aria-expanded', String(depth === index)));
  document.getElementById('new-category-parent-field').hidden = depth === 0;
  document.getElementById('new-category-parent-label').textContent = depth === 2 ? 'Espécie' : 'Classe';
  newCategoryParent.required = depth > 0;
  fillParentOptions(newCategoryParent, newCategoryType.value, depth);
  newCategoryName.placeholder = ['Ex.: Moradia', 'Ex.: Lanche', 'Ex.: Hambúrguer'][depth];
  categoryStatus.textContent = '';
  newCategoryName.focus();
}

categoryButtons.forEach((button, depth) => button.addEventListener('click', () => openCategoryForm(depth)));

function saveNewCategory(event) {
  event.preventDefault();
  const type = newCategoryType.value === 'income' ? 'income' : 'expense';
  const parentId = newCategoryDepth ? newCategoryParent.value : null;
  if (newCategoryDepth && !categoriesFor(type).some((item) =>
    item.id === parentId && categoryDepth(item, type) === newCategoryDepth - 1)) {
    categoryStatus.textContent = 'Escolha o item principal para continuar.';
    newCategoryParent.focus();
    return;
  }
  const name = getCategoryName(type, newCategoryName, parentId);
  if (!name) return;
  const nextList = [...categoryCatalog[type], { id: 'category:' + createId(), name, archived: false, parentId }];
  if (applyCategoryChange(type, nextList, 'Item cadastrado: ' + name + '.')) {
    newCategoryName.value = '';
    newCategoryName.focus();
  }
}

function renderPage({ focus = false } = {}) {
  recordDetails.close();
  const currentPage = window.location.hash.slice(1);
  if (currentPage && currentPage !== 'inicio') statementImport.close();
  const showingProfile = currentPage === 'perfil';
  const showingSettings = currentPage === 'configuracoes';
  const showingCredit = currentPage === 'cartoes' || currentPage.startsWith('cartao/');
  const showingStats = currentPage === 'estatisticas';
  const showingSettlement = currentPage === 'acerto';
  document.getElementById('settlement-panel').hidden = !showingSettlement;
  if (showingSettlement && focus) document.getElementById('settlement-title').focus();
  const showingRecurring = currentPage === 'contas-recorrentes';

  accountMenu.open = false;
  dashboardView.hidden = showingProfile || showingSettings || showingCredit || showingStats || showingRecurring || showingSettlement;
  profilePanel.hidden = !showingProfile;
  settingsPanel.hidden = !showingSettings;
  creditPanel.hidden = !showingCredit;
  statsPanel.hidden = !showingStats;
  recurringSection.panel.hidden = !showingRecurring;

  if (showingRecurring) {
    recurringSection.show(focus);
    return;
  }

  if (showingStats) {
    statisticsSection.show(focus);
    return;
  }

  if (showingCredit) {
    creditSection.renderPage(currentPage, focus);
    return;
  }

  creditSection.renderDashboard();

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

function downloadOrganizerFile(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function spreadsheetCell(value) {
  const text = String(value ?? '');
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function exportSelectedMonth() {
  const notice = document.getElementById('export-csv-status');
  const month = currentSummaryMonth();
  const purchases = creditSection.monthlyPurchases(month);
  if (storageLoadFailed || purchases === null) {
    notice.textContent = 'Não foi possível ler todos os lançamentos deste mês.';
    return;
  }

  const rows = [];
  for (const expense of creditSection.accountMovements()) {
    if (expense.date.slice(0, 7) !== month) continue;
    const type = isIncome(expense) ? 'Entrada' : isInvoicePayment(expense) ? 'Pagamento de fatura' : 'Despesa';
    rows.push([expense.date, expense.date, 'Conta', type, displayDescription(expense),
      categoryForMovement(expense), expense.cents, expense.sharedWith || expense.sharedReceived ? 'Sim' : '']);
  }
  for (const purchase of purchases) {
    rows.push([purchase.date, purchase.purchaseDate ?? purchase.date, purchase.cardName, purchase.advanceOffset ? 'Abatimento' : 'Compra no cartão',
      purchase.name, purchase.category, purchase.cents, purchase.allocation === 'shared' ? 'Sim' : '']);
  }
  rows.sort((a, b) => b[0].localeCompare(a[0]));
  const columns = ['Data de contabilização', 'Data original', 'Origem', 'Tipo', 'Descrição',
    'Classificação', 'Valor (BRL)', 'Compartilhado'];
  const csv = [columns.map(spreadsheetCell).join(';'), ...rows.map((row) => {
    const cells = row.map((value, index) => index === 6 ? (value / 100).toFixed(2).replace('.', ',') : spreadsheetCell(value));
    return cells.join(';');
  })].join('\r\n');
  downloadOrganizerFile('organizer-lancamentos-' + month + '.csv', '\uFEFF' + csv + '\r\n', 'text/csv;charset=utf-8');
  notice.textContent = 'CSV exportado. Lançamentos: ' + rows.length + '.';
}

function setupMenu() {
  document.getElementById('open-profile').addEventListener('click', () => goToPage('perfil'));
  document.getElementById('open-settings').addEventListener('click', () => goToPage('configuracoes'));
  categoryForm.addEventListener('submit', saveNewCategory);
  document.getElementById('export-month-csv').addEventListener('click', exportSelectedMonth);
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

function createClassificationPicker(classId, speciesId, subclassId) {
  const classSelect = document.getElementById(classId);
  const species = document.getElementById(speciesId);
  const subclass = document.getElementById(subclassId);
  const speciesField = document.getElementById(speciesId + '-field');
  const subclassField = document.getElementById(subclassId + '-field');
  return bindClassificationPicker(classSelect, species, subclass, speciesField, subclassField);
}

function importClassification(type, initialId, name) {
  const element = document.createElement('div');
  const selects = ['Classe', 'Espécie', 'Subclasse'].map(label => {
    const select = document.createElement('select');
    select.setAttribute('aria-label', label + ' de ' + name);
    element.append(select);
    return select;
  });
  const [root, species, subclass] = selects;
  const picker = bindClassificationPicker(root, species, subclass, species, subclass);
  picker.set(type, initialId);
  return { element, get value() { return picker.selectedId(); } };
}

function bindClassificationPicker(classSelect, species, subclass, speciesField, subclassField) {
  let type;

  function populate(select, items, placeholder, selected) {
    select.replaceChildren(new Option(placeholder, ''), ...items.map((item) => new Option(item.name, item.id)));
    select.value = items.some((item) => item.id === selected) ? selected : '';
  }

  function childrenOf(parentId) {
    return parentId ? categoriesFor(type).filter((item) => item.parentId === parentId) : [];
  }

  function showSubclasses(selected) {
    const children = childrenOf(species.value);
    populate(subclass, children, 'Sem subclasse', selected);
    subclassField.hidden = !children.length;
  }

  function showSpecies(selected, selectedSubclass) {
    const children = childrenOf(classSelect.value);
    populate(species, children, 'Sem espécie', selected);
    speciesField.hidden = !children.length;
    showSubclasses(selectedSubclass);
  }

  classSelect.addEventListener('change', () => showSpecies());
  species.addEventListener('change', () => showSubclasses());

  return {
    set(nextType, selectedId, inactiveName) {
      type = nextType;
      const categories = categoriesFor(type);
      const active = categories.find((item) => item.id === selectedId);
      const path = categoryLineage(active, categoryCatalog[type]);
      const classes = categories.filter((item) => !item.parentId);
      const savedClass = path[0]?.id ?? (inactiveName ? 'preserve-category' : '');
      if (inactiveName && !path.length) {
        classes.push({ id: savedClass, name: inactiveName + ' (classificação inativa)' });
      }
      populate(classSelect, classes, 'Selecione uma classe', savedClass);
      showSpecies(path[1]?.id, path[2]?.id);
    },
    selectedId() { return subclass.value || species.value || classSelect.value; },
  };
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

function renderShareRecipients(select, selected = '') {
  const accounts = window.organizerDemoRecipients ?? [];
  select.replaceChildren(new Option('Não compartilhar', ''), ...accounts.map((account) =>
    new Option(account.email, account.id)));
  if (selected && !accounts.some((account) => account.id === selected)) {
    select.add(new Option('Conta compartilhada atual', selected));
  }
  select.value = selected;
}

function applyExpenseShare(expense, sharedWith) {
  if (sharedWith) {
    expense.sharedWith = sharedWith;
    expense.sharedTotalCents = expense.cents;
    expense.cents = Math.ceil(expense.cents / 2);
  } else {
    delete expense.sharedWith;
    delete expense.sharedTotalCents;
  }
  return expense;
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
  descriptionInput.placeholder = showingIncome ? 'Se deixar em branco, usamos a classificação' : 'Ex.: Conta de luz';
  submitButton.textContent = showingIncome ? 'Salvar entrada' : 'Salvar despesa';
  categoryExamples.textContent = showingIncome
    ? 'Informe o nome ou escolha uma classificação de entrada.'
    : 'Informe o nome ou escolha uma classificação de despesa.';
  movementClassification.set(type);
  renderShareRecipients(shareRecipient);
  shareField.hidden = showingIncome || shareRecipient.options.length < 2;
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

function closingDay(month, day) {
  const [year, number] = month.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const length = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][number - 1];
  return Math.min(day, length);
}

function validMonth(month) {
  return typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) &&
    Number(month.slice(0, 4)) > 0;
}

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const month = date.slice(0, 7);
  const day = Number(date.slice(8));
  return validMonth(month) && day >= 1 && day === closingDay(month, day);
}

function isValidSavedExpense(expense) {
  return Boolean(
    expense &&
      typeof expense.desc === 'string' &&
      Number.isSafeInteger(expense.cents) &&
      expense.cents > 0 &&
      validDate(expense.date) &&
      typeof expense.id === 'string'
  );
}

function isInvoicePayment(expense) {
  return !isIncome(expense) && (expense.invoicePayment ?? Boolean(expense.bankId &&
    /^pagamento (?:(?:antecipado|parcial) )?(?:d[aeo] )?(?:fatura|cartao)\b/.test(foldImportText(expense.desc))));
}

function foldImportText(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function loadExpenses() {
  try {
    const savedExpenses = JSON.parse(demoStorage.getItem(STORAGE_KEY) ?? '[]');

    if (!Array.isArray(savedExpenses)) {
      throw new Error('Formato inválido');
    }

    const validExpenses = savedExpenses.filter(isValidSavedExpense);
    if (validExpenses.length !== savedExpenses.length) {
      storageLoadFailed = true;
      statusMessage.textContent =
        'Alguns lançamentos não puderam ser lidos. O histórico original foi preservado e a gravação está bloqueada.';
    }
    return [...validExpenses, ...receivedSharedExpenses()];
  } catch {
    storageLoadFailed = true;
    statusMessage.textContent = 'Não consegui carregar o armazenamento deste navegador.';
    return [];
  }
}

function receivedSharedExpenses() {
  const received = JSON.parse(demoStorage.getItem(STORAGE_KEY + '-shared') ?? '[]');
  return received.filter(isValidSavedExpense);
}

function saveExpenses(nextExpenses) {
  // Não sobrescreva dados que o navegador não conseguiu carregar.
  if (storageLoadFailed) {
    statusMessage.textContent = 'O histórico não foi carregado por completo. Os dados originais foram preservados.';
    return false;
  }

  try {
    const ownExpenses = nextExpenses.filter((expense) => !expense.sharedReceived);
    demoStorage.setItem(STORAGE_KEY, JSON.stringify(ownExpenses));
    expenses = [...ownExpenses, ...receivedSharedExpenses()];
    return true;
  } catch {
    statusMessage.textContent =
      'Não foi possível salvar neste navegador. Seus gastos não foram alterados.';
    return false;
  }
}

const SUMMARY_MONTH_KEY = STORAGE_KEY + '-mes-resumo-v1';
const previousSummaryMonth = document.getElementById('summary-prev');
const nextSummaryMonth = document.getElementById('summary-next');
const resetSummaryMonth = document.getElementById('summary-current');
const historyMonth = document.getElementById('history-month');

function validSummaryMonth(month) {
  return typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && !month.startsWith('0000-');
}

function readSummaryMonth() {
  try {
    const month = demoStorage.getItem(SUMMARY_MONTH_KEY);
    return validSummaryMonth(month) ? month : null;
  } catch {
    return null;
  }
}

let summaryMonth = readSummaryMonth();

function currentSummaryMonth() {
  return summaryMonth ?? formatLocalDate().slice(0, 7);
}

function chooseSummaryMonth(month) {
  if (month !== null && !validSummaryMonth(month)) return;
  summaryMonth = month;
  try {
    demoStorage.setItem(SUMMARY_MONTH_KEY, month ?? '');
  } catch {
    // A navegação ainda funciona durante a sessão se não puder ser lembrada.
  }
}

function shiftSummaryMonth(offset) {
  const [year, month] = currentSummaryMonth().split('-').map(Number);
  const index = year * 12 + month - 1 + offset;
  const nextYear = Math.floor(index / 12);
  if (nextYear < 1 || nextYear > 9999) return;
  chooseSummaryMonth(String(nextYear).padStart(4, '0') + '-' + String(index % 12 + 1).padStart(2, '0'));
  render();
}

function addPersonalSpending(totals, item, fromCard = false) {
  if (!fromCard) {
    const key = item.sharedWith || item.sharedReceived ? 'shared' : 'personal';
    totals[key] += item.cents;
  } else if (item.allocation === 'shared') {
    totals.shared += item.sharedOwnerCents ?? Math.ceil(item.cents / 2);
  } else if (item.allocation === 'self') {
    totals.personal += item.cents;
  } else if (item.allocation !== 'partner') {
    totals.unassigned += item.cents;
  }
}

function statisticsPath(record, byId, catalog) {
  if (record.cardName) return [{ id: 'source:credit', name: 'Cartão de crédito' }];
  const id = record.categoryId ?? (record.category ? legacyCategoryId(record.category) : null);
  const category = byId.get(id);
  if (category) return categoryLineage(category, catalog);
  const name = record.category || 'Sem classificação';
  return [{ id: 'label:' + name, name }];
}

function renderCategoryChart(records) {
  const legend = document.getElementById('chart-legend');
  const message = document.getElementById('chart-message');
  const ring = document.querySelector('.chart-ring');
  const catalog = categoryCatalog.expense;
  const byId = new Map(catalog.map((item) => [item.id, item]));
  const groups = new Map();
  for (const record of records ?? []) {
    // A classe do cartão inclui os abatimentos das antecipações.
    const [category] = statisticsPath(record, byId, catalog);
    const group = groups.get(category.id) ?? { label: category.name, cents: 0 };
    group.cents += record.cents;
    groups.set(category.id, group);
  }
  const entries = [...groups.values()].filter((item) => item.cents > 0)
    .sort((a, b) => b.cents - a.cents || categoryCollator.compare(a.label, b.label));
  legend.replaceChildren();
  legend.hidden = !entries.length;
  message.hidden = !!entries.length;
  message.textContent = records ? 'Nenhuma despesa neste mês.' : 'Gastos indisponíveis.';
  document.getElementById('chart-total').textContent = monthlyTotal.textContent;
  ring.style.removeProperty('background');
  if (!entries.length) return;

  const colors = ['#204f3d', '#acc6ad', '#ce9033', '#b65337', '#547a89', '#93789d'];
  const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  const total = entries.reduce((sum, item) => sum + item.cents, 0);
  const stops = [];
  let subtotal = 0;
  for (const [index, entry] of entries.entries()) {
    const color = colors[index] ?? 'hsl(' + (index * 137.5 % 360) + ' 40% 47%)';
    subtotal += entry.cents;
    stops.push(color + ' 0 ' + (100 * subtotal / total) + '%');
    const row = document.createElement('li');
    row.style.setProperty('--slice', color);
    const label = document.createElement('span');
    label.textContent = entry.label + ' · ' + percent.format(entry.cents / total);
    const value = document.createElement('strong');
    value.textContent = formatCurrency(entry.cents);
    row.append(label, value);
    legend.append(row);
  }
  ring.style.background = 'conic-gradient(' + stops.join(', ') + ')';
}

function renderMonthlyTotal() {
  const month = currentSummaryMonth();
  let opening = 0;
  let income = 0;
  let spending = 0;
  const monthlyExpenses = [];
  let bankOutflow = 0;
  let invoicePayments = 0;
  const personalSpending = { personal: 0, shared: 0, unassigned: 0 };
  for (const expense of creditSection.accountMovements()) {
    const entryMonth = expense.date.slice(0, 7);
    if (entryMonth > month) continue;
    const paid = expense.sharedReceived ? 0 : (expense.sharedTotalCents ?? expense.cents);
    if (entryMonth < month) {
      opening += isIncome(expense) ? expense.cents : -paid;
    } else if (isIncome(expense)) {
      income += expense.cents;
    } else {
      bankOutflow += paid;
      if (isInvoicePayment(expense)) {
        invoicePayments += paid;
      } else {
        spending += expense.cents;
        monthlyExpenses.push(expense);
        // A divisão pessoal vem das compras originais da fatura.
        if (!expense.advanceCard) addPersonalSpending(personalSpending, expense);
      }
    }
  }

  const settlements = creditSection.manualSettlements();
  for (const { paidOn, cents } of settlements ?? []) {
    const paidMonth = paidOn.slice(0, 7);
    if (paidMonth < month) opening -= cents;
    if (paidMonth === month) {
      bankOutflow += cents;
      invoicePayments += cents;
    }
  }
  const label = monthFormatter.format(new Date(month + '-15T12:00:00'));
  const shares = document.getElementById('credit-shares');
  const personalTotal = document.getElementById('personal-spending-total');
  const sharedTotal = document.getElementById('shared-spending-total');
  const unassigned = document.getElementById('unassigned-spending-note');
  monthLabel.textContent = label;
  historyMonth.textContent = label;
  resetSummaryMonth.hidden = month === formatLocalDate().slice(0, 7);
  previousSummaryMonth.disabled = month === '0001-01';
  nextSummaryMonth.disabled = month === '9999-12';
  invoiceAmount.textContent = 'Pagamentos de fatura na conta: ' + (storageLoadFailed || !settlements ? '—' : formatCurrency(invoicePayments));
  if (storageLoadFailed || !settlements) {
    shares.hidden = unassigned.hidden = true;
    for (const total of [openingBalance, incomeTotal, monthlyTotal, balanceTotal, personalTotal, sharedTotal]) {
      total.textContent = '—';
    }
    renderCategoryChart(null);
    return;
  }
  openingBalance.textContent = formatCurrency(opening);
  incomeTotal.textContent = formatCurrency(income);
  const cardSpending = creditSection.monthlyPurchases(month);
  monthlyTotal.textContent = cardSpending === null ? '—' :
    formatCurrency(spending + cardSpending.reduce((sum, item) => sum + item.cents, 0));
  renderCategoryChart(cardSpending === null ? null : monthlyExpenses.concat(cardSpending));
  balanceTotal.textContent = formatCurrency(opening + income - bankOutflow);
  for (const item of cardSpending ?? []) {
    if (!item.advanceOffset) addPersonalSpending(personalSpending, item, true);
  }
  personalTotal.textContent = cardSpending === null ? '—' : formatCurrency(personalSpending.personal);
  sharedTotal.textContent = cardSpending === null ? '—' : formatCurrency(personalSpending.shared);
  unassigned.hidden = !personalSpending.unassigned;
  if (!unassigned.hidden) {
    unassigned.textContent = 'Cartão sem divisão definida · ' + formatCurrency(personalSpending.unassigned);
  }
  const assigned = cardSpending?.filter((item) => item.allocation);
  shares.hidden = !assigned?.length;
  if (!shares.hidden) {
    const total = { self: 0, partner: 0 };
    for (const item of assigned) {
      const self = item.allocation === 'shared' ? (item.sharedOwnerCents ?? Math.ceil(item.cents / 2)) :
        item.allocation === 'self' ? item.cents : 0;
      total.self += self;
      total.partner += item.cents - self;
    }
    const pending = cardSpending.filter((item) => !item.advanceOffset && !item.allocation).length;
    shares.textContent = 'Compras do cartão com divisão definida · Você ' + formatCurrency(total.self) +
      ' · Sua esposa ' + formatCurrency(total.partner) + (pending ? ' · ' + pending + ' sem divisão definida' : '');
  }
}

function openExpenseDetails(expense, { restoreFocus, onChange = () => {} }) {
  const income = isIncome(expense);
  const type = income ? 'income' : 'expense';
  const category = categoryForMovement(expense);
  const name = displayDescription(expense);
  const payment = isInvoicePayment(expense);
  const invoice = payment ? creditSection.linkedInvoices().get(expense.id) : null;
  recordDetails.open({
    ...expense, type, name, category,
    categoryId: expense.categoryId ?? (expense.category ? legacyCategoryId(expense.category) : null),
    context: expense.sharedWith || expense.sharedReceived ? 'Gasto compartilhado' : payment ? 'Pagamento de fatura' : income ? 'Entrada' : 'Despesa',
    readOnly: expense.sharedReceived || Boolean(expense.advanceCard),
    canShare: !income && !payment && !expense.sharedReceived,
    extra: expense.advanceCard ? [['Cartão', expense.advanceCard], ['Fatura', expense.advanceMonth]] : expense.sharedWith ? [['Valor total compartilhado', formatCurrency(expense.sharedTotalCents)]] :
      payment ? [['Fatura', invoice ?? 'Sem vínculo automático · saída da conta']] : [],
    save: ({ name: desc, cents, date, category, categoryId, usesCategoryName, sharedWith }) => {
      if (sharedWith && cents < 2) return 'Use pelo menos R$ 0,02 para dividir o gasto.';
      const updated = applyExpenseShare({ ...expense, desc, cents, date, category, categoryId, usesCategoryName }, sharedWith);
      if (payment) updated.invoicePayment = true;
      if (!saveExpenses(expenses.map((item) => item.id === expense.id ? updated : item))) {
        return 'Não foi possível salvar a alteração neste navegador.';
      }
      render();
      statusMessage.textContent = 'Lançamento atualizado.';
      onChange('Lançamento atualizado.');
    },
    remove: () => {
      if (!saveExpenses(expenses.filter((item) => item.id !== expense.id))) {
        return 'Não foi possível excluir o lançamento neste navegador.';
      }
      render();
      statusMessage.textContent = 'Lançamento excluído.';
      onChange('Lançamento excluído.');
    },
    restoreFocus,
  });
}

function createExpenseRow(expense, linkedInvoices) {
  const row = document.createElement('li');
  const line = recordTrigger(expense.id, 'movement-line');
  const icon = document.createElement('span');
  const details = document.createElement('span');
  const description = document.createElement('span');
  const date = document.createElement('small');
  const amount = document.createElement('span');
  const income = isIncome(expense);
  const payment = isInvoicePayment(expense);
  const category = expense.open ? expense.category : categoryForMovement(expense);
  const name = expense.open ? expense.name : displayDescription(expense);

  row.className = 'movement-row';
  icon.className = income ? 'movement-icon is-income' : 'movement-icon';
  icon.textContent = income ? '↗' : '↘';
  icon.setAttribute('aria-hidden', 'true');
  description.className = 'movement-description';
  description.textContent = name;
  date.className = 'movement-meta';
  const label = payment ? linkedInvoices.get(expense.id) ?? 'Fatura sem detalhamento' :
    category || (income ? 'Entrada' : 'Despesa');
  date.textContent = [readableDate(expense.purchaseDate ?? expense.date), label, expense.sharedWith || expense.sharedReceived ? 'Compartilhado' : '', expense.cardName, expense.part]
    .filter(Boolean).join(' · ');
  details.append(description, date);
  amount.className = income ? 'value value-income' : 'value';
  amount.textContent = (income || expense.advanceOffset ? '+ ' : '− ') + formatCurrency(Math.abs(expense.cents));

  line.addEventListener('click', () => {
    const options = { restoreFocus: () => focusRecord(expenseList, expense.id, movementFilter) };
    if (expense.open) expense.open(options);
    else openExpenseDetails(expense, options);
  });

  line.append(icon, details, amount, recordChevron());
  row.append(line);
  return row;
}

function renderExpenseList() {
  const filter = movementFilter.value || 'all';
  const month = currentSummaryMonth();
  const account = creditSection.accountMovements().filter((expense) => expense.date.slice(0, 7) === month);
  const card = creditSection.monthlyPurchases(month) ?? [];
  const visibleExpenses = account.concat(card)
    .filter((expense) => filter === 'all' || filter ===
      (isInvoicePayment(expense) ? 'payment' : isIncome(expense) ? 'income' : 'expense'))
    .sort((first, second) => (second.purchaseDate ?? second.date).localeCompare(first.purchaseDate ?? first.date));

  emptyMessage.hidden = visibleExpenses.length > 0;
  emptyMessage.textContent = {
    all: 'Nenhum lançamento neste mês.',
    income: 'Nenhuma entrada neste mês.',
    expense: 'Nenhuma despesa neste mês.',
    payment: 'Nenhum pagamento de fatura neste mês.',
  }[filter];
  expenseList.replaceChildren();

  const linkedInvoices = creditSection.linkedInvoices();
  for (const expense of visibleExpenses) {
    expenseList.append(createExpenseRow(expense, linkedInvoices));
  }
}

function render() {
  renderMonthlyTotal();
  renderExpenseList();
  creditSection.renderDashboard();
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ??
    (Date.now().toString(36) + Math.random().toString(36).slice(2));
}

function handleExpenseSubmit(event) {
  event.preventDefault();
  statusMessage.textContent = '';

  const category = categoriesFor(movementType).find((item) => item.id === movementClassification.selectedId());
  const showingIncome = movementType === 'income';
  const manualDescription = descriptionInput.value.trim();
  const description = manualDescription || category?.name;
  const amountInCents = parseAmountInCents(amountInput.value);

  if (!description) {
    statusMessage.textContent = 'Informe um nome ou escolha uma classificação.';
    descriptionInput.focus();
    return;
  }

  if (amountInCents === null) {
    statusMessage.textContent = 'Digite um valor positivo, como 12,50.';
    amountInput.focus();
    return;
  }

  if (!validDate(dateInput.value)) {
    statusMessage.textContent = 'Informe uma data válida.';
    dateInput.focus();
    return;
  }

  const sharedWith = showingIncome ? '' : shareRecipient.value;
  if (sharedWith && amountInCents < 2) {
    statusMessage.textContent = 'Use pelo menos R$ 0,02 para dividir o gasto.';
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

  if (!saveExpenses([applyExpenseShare(newExpense, sharedWith), ...expenses])) {
    return;
  }

  chooseSummaryMonth(newExpense.date.slice(0, 7));
  closeMovementForm();
  render();
  statusMessage.textContent = showingIncome ? 'Entrada registrada.' : 'Despesa registrada.';
}

function createCreditSection() {
  const storageKey = STORAGE_KEY + '-cartoes-v1';
  const byId = (name) => document.getElementById('credit-' + name);
  const cardsList = byId('cards');
  const cardForm = byId('card-form');
  const purchaseForm = byId('purchase-form');
  const title = byId('page-title');
  const status = byId('status');
  const purchaseClassification = createClassificationPicker(
    'credit-purchase-category', 'credit-purchase-species', 'credit-purchase-subclass'
  );
  const dateField = byId('date');
  const addPurchase = byId('open-purchase');
  let loadFailed = false;
  let storageSnapshot = null;
  let cards = load();
  let cardId = null;
  let editing = false;
  let invoiceMonth = null;
  const importer = createInvoiceImporter();

  function createInvoiceImporter() {
    const form = byId('import-form');
    const open = byId('open-import');
    const file = byId('import-file');
    const month = byId('import-month');
    const preview = byId('import-preview');
    const list = byId('import-rows');
    const notice = byId('import-status');
    const submit = byId('import-save');
    let report = null;
    let advances = [];
    const advanceList = byId('import-advances');
    let selected = [];
    let version = 0;

    const fold = foldImportText;

    function tokenize(text, delimiter) {
      const rows = [];
      let row = [];
      let value = '';
      let quote = false;
      let closed = false;
      const cell = () => { row.push(value.trim()); value = ''; closed = false; };
      const line = () => {
        cell();
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (rows.length > 1001) throw Error('Use um CSV com até 1.000 lançamentos.');
      };
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quote) {
          if (ch !== '"') value += ch;
          else if (text[i + 1] === '"') { value += ch; i++; }
          else { quote = false; closed = true; }
        } else if (ch === delimiter) {
          cell();
        } else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && text[i + 1] === '\n') i++;
          line();
        } else if (closed) {
          if (ch !== ' ' && ch !== '\t') throw Error('O arquivo tem aspas fora do padrão CSV.');
        } else if (ch === '"') {
          if (value.trim()) throw Error('O arquivo tem aspas fora do padrão CSV.');
          value = '';
          quote = true;
        } else {
          value += ch;
        }
      }
      if (quote) throw Error('O arquivo tem aspas incompletas.');
      line();
      return rows;
    }

    function parseAmount(text) {
      let value = text.replace(/R\$/gi, '').replace(/\s/g, '').replace('−', '-');
      if (/^[+-]?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(value)) value = value.replace(/\./g, '');
      if (!/^[+-]?\d{1,8}(?:[.,]\d{1,2})?$/.test(value)) return null;
      const absolute = value.replace(/^[+-]/, '');
      const cents = parseAmountInCents(absolute) ?? 0;
      return value.startsWith('-') ? -cents : cents;
    }

    function parse(text) {
      const content = text.replace(/^\uFEFF/, '').trim();
      const header = content.split(/\r\n|\n|\r/, 1)[0];
      const aliases = { date: ['date','data'], name: ['title','titulo','descricao'],
        cents: ['amount','valor'], category: ['category','categoria'] };
      for (const separator of [',', ';', '\t']) {
        const columns = header.split(separator).map((name) => fold(name.replace(/^\s*"|"\s*$/g, '')));
        if (columns.includes('identificador') || columns.includes('identifier')) continue;
        const idx = Object.fromEntries(Object.entries(aliases).map(([key, names]) =>
          [key, columns.findIndex((name) => names.includes(name))]));
        if ([idx.date, idx.name, idx.cents].includes(-1)) continue;
        const [, ...lines] = tokenize(content, separator);
        const result = { rows: [], payments: [], credits: 0, invalid: 0 };
        const occurrences = new Map();
        for (const row of lines) {
          const rawDate = row[idx.date] ?? '';
          const date = rawDate.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1');
          const name = (row[idx.name] ?? '').replace(/\s+/g, ' ');
          const cents = parseAmount(row[idx.cents] ?? '');
          const category = row[idx.category] ?? '';
          if (row.length !== columns.length || !validDate(date) || !name || name.length > 300 || cents === null) {
            result.invalid++;
            continue;
          }
          const payment = fold(category) === 'payment' ||
            /^(?:pagamento (?:recebido|da fatura|de fatura)|payment received|fatura paga)(?:$|\s*[-:])/.test(fold(name));
          const signature = JSON.stringify([date, fold(name), cents]);
          const count = (occurrences.get(signature) ?? 0) + 1;
          occurrences.set(signature, count);
          if (payment && cents < 0) {
            result.payments.push({ date, cents: -cents, key: JSON.stringify([signature, count]) });
            continue;
          }
          if (cents <= 0 || payment) {
            result.credits++;
            continue;
          }
          const part = name.match(/(?:\s|^)([1-9]\d?)\s*\/\s*([1-9]\d?)$/);
          result.rows.push({ date, name, cents, category, signature, count,
            part: part && Number(part[1]) <= Number(part[2]) && Number(part[2]) > 1 ? part[1] + '/' + part[2] : null });
        }
        return result;
      }
      throw Error('Use o CSV da fatura com data, descrição e valor. PDF, OFX e extrato da conta não são aceitos.');
    }

    function selection() {
      const card = cardInView();
      const chosen = selected.filter((entry) => entry.checkbox.checked);
      const existing = card.advances?.[month.value] ?? [];
      const changed = advances.some(({ checkbox, saved }) => checkbox.checked !== saved);
      const keys = new Set(advances.map(({ item }) => item.key));
      const payments = existing.filter((item) => !keys.has(item.key));
      for (const { checkbox, item } of advances) {
        if (checkbox.checked) payments.push(item);
      }
      const total = invoiceTotal(invoiceLines(card, month.value)) +
        chosen.reduce((sum, entry) => sum + entry.item.cents, 0);
      const prepaid = payments.reduce((sum, item) => sum + item.cents, 0);
      return { chosen, payments, changed, total, prepaid };
    }

    function updateSelection() {
      const { chosen, changed, total, prepaid } = selection();
      byId('import-total').textContent = chosen.length + ' compras selecionadas · Total da fatura ' +
        formatCurrency(total) + ' · Antecipações ' + formatCurrency(prepaid) +
        (prepaid > total ? ' · Confira as antecipações acima do total.' : ' · Restante ' + formatCurrency(total - prepaid));
      submit.disabled = (!chosen.length && !changed) || prepaid > total || !validMonth(month.value);
    }

    function drawAdvances(card) {
      const saved = card.advances?.[month.value] ?? [];
      const total = selection().total;
      const due = Date.parse(invoiceAccountingDate(card, month.value));
      const possible = expenses.filter((entry) => isInvoicePayment(entry) &&
        Math.abs(Date.parse(entry.date) - due) <= 10 * 86400000);
      const matches = report.payments.filter((item) => possible.some((entry) =>
        entry.cents === total - item.cents && entry.date >= item.date));
      for (const item of report.payments) {
        const checkbox = node('input', '');
        checkbox.type = 'checkbox';
        const prior = saved.some((entry) => entry.key === item.key);
        const suggested = !card.advances?.[month.value] && matches.length === 1 && matches[0] === item;
        checkbox.checked = prior || suggested;
        const row = node('li', 'credit-import-row');
        const label = node('label', '');
        const detail = node('span', '');
        detail.append(node('strong', '', 'Antecipação desta fatura'),
          node('small', '', readableDate(item.date) + (suggested ? ' · Confira a sugestão pelo extrato' : ' · Pagamento recebido')));
        label.append(checkbox, detail, node('strong', 'credit-purchase-value', formatCurrency(item.cents)));
        row.append(label);
        advanceList.append(row);
        advances.push({ item, checkbox, saved: prior });
        checkbox.addEventListener('change', updateSelection);
      }
      byId('import-payments').hidden = !advances.length;
    }

    function draw() {
      selected = [];
      advances = [];
      advanceList.replaceChildren();
      byId('import-payments').hidden = true;
      list.replaceChildren();
      preview.hidden = !report;
      submit.disabled = true;
      const card = cardInView();
      if (!report || !card) return;
      if (!validMonth(month.value)) {
        notice.textContent = 'Informe o mês da fatura no formato AAAA-MM.';
        byId('import-total').textContent = '';
        return;
      }
      const imported = new Set(card.purchases.map((purchase) => purchase.csvKey).filter(Boolean));
      const manual = invoiceLines(card, month.value).filter(({ purchase }) => !purchase.csvKey);
      const activeCategories = categoriesFor('expense');
      const categories = new Map(activeCategories.map((category) => [fold(category.name), category]));
      const remembered = rememberedCategories(activeCategories);
      let duplicates = 0;
      let review = 0;
      for (const item of report.rows) {
        const key = JSON.stringify([month.value, item.signature, item.count]);
        if (imported.has(key)) { duplicates++; continue; }
        const suspect = manual.some(({ purchase, cents }) => cents === item.cents &&
          (purchase.date === item.date || fold(purchase.name) === fold(item.name)));
        if (suspect) review++;
        const row = node('li', 'credit-import-row');
        const label = node('label', '');
        const checkbox = node('input', '');
        checkbox.type = 'checkbox';
        checkbox.checked = !suspect;
        const detail = node('span', '');
        const savedCategory = remembered.get(merchantKey(item.name, item.part));
        const category = savedCategory === undefined ? categories.get(fold(item.category)) : savedCategory;
        detail.append(node('strong', '', item.name), node('small', '',
          [readableDate(item.date), category?.name, suspect ? 'Possível duplicata: confira antes de marcar.' : ''].filter(Boolean).join(' · ')));
        label.append(checkbox, detail, node('strong', 'credit-purchase-value', formatCurrency(item.cents)));
        const picker = importClassification('expense', category?.id, item.name);
        row.append(label, picker.element);
        list.append(row);
        selected.push({ item, key, checkbox, get category() { return activeCategories.find(entry => entry.id === picker.value); } });
        checkbox.addEventListener('change', updateSelection);
      }
      drawAdvances(card);
      notice.textContent = [
        selected.length ? selected.length + ' lançamentos para revisar' : 'Nenhuma compra nova',
        duplicates ? duplicates + ' já importadas' : '',
        review ? review + ' possíveis duplicatas desmarcadas' : '',
        report.credits ? report.credits + ' linhas de pagamentos, créditos ou valor zero ignoradas' : '',
        report.invalid ? report.invalid + ' linhas inválidas ignoradas' : '',
      ].filter(Boolean).join(' · ') + '.';
      updateSelection();
    }

    function previewText(text) {
      try {
        report = parse(text);
        draw();
      } catch (error) {
        report = null;
        draw();
        notice.textContent = error.message;
      }
    }

    function reset() {
      version++;
      form.hidden = true;
      open.setAttribute('aria-expanded', 'false');
      file.value = '';
      report = null;
      notice.textContent = '';
      draw();
    }

    open.addEventListener('click', () => {
      if (form.hidden) {
        hidePurchaseForm();
        month.value = invoiceMonth;
        form.hidden = false;
        open.setAttribute('aria-expanded', 'true');
      }
      file.focus();
    });
    byId('import-cancel').addEventListener('click', () => { reset(); open.focus(); });
    month.addEventListener('input', draw);
    file.addEventListener('change', async () => {
      const token = ++version;
      const picked = file.files?.[0];
      report = null;
      notice.textContent = '';
      draw();
      if (!picked) return;
      if (!/\.csv$/i.test(picked.name) || picked.size > 1024 * 1024) {
        notice.textContent = 'Escolha um arquivo .csv de até 1 MB.';
        return;
      }
      notice.textContent = 'Lendo arquivo…';
      try {
        const text = await picked.text();
        if (token === version) previewText(text);
      } catch {
        if (token === version) notice.textContent = 'Não consegui abrir o arquivo neste navegador.';
      }
    });
    byId('import-example').addEventListener('click', () => {
      version++;
      file.value = '';
      const m = validMonth(month.value) ? month.value : invoiceMonth;
      previewText('date,title,amount,category\n' + m + '-03,"Mercado, exemplo",75.40,Mercado\n' +
        m + '-06,Fone fictício - Parcela 2/3,49.90,\n' + m + '-08,Pagamento recebido,-125.30,payment');
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const card = cardInView();
      if (!card || !validMonth(month.value)) return;
      const existing = new Set(card.purchases.map((purchase) => purchase.csvKey).filter(Boolean));
      const additions = selected.filter(({ checkbox, key }) => checkbox.checked && !existing.has(key))
        .map(({ item, key, category }) => ({
          id: createId(), name: item.name, csvDescription: item.name, csvDate: item.date, date: item.date, cents: item.cents,
          firstMonth: month.value, installments: 1, category: category?.name ?? null,
          categoryId: category?.id ?? null, usesCategoryName: false, csvKey: key, csvPart: item.part,
        }));
      const { payments, changed, total, prepaid } = selection();
      if ((!additions.length && !changed) || prepaid > total) return;
      const updated = { ...card, purchases: [...card.purchases, ...additions] };
      if (advances.length) updated.advances = { ...card.advances, [month.value]: payments };
      if (!save(cards.map((entry) => entry.id === card.id ? updated : entry))) {
        notice.textContent = 'Não foi possível salvar a importação neste navegador.';
        return;
      }
      invoiceMonth = month.value;
      reset();
      renderInvoice(updated);
      status.textContent = 'Importação concluída: ' + additions.length + ' lançamentos em ' + monthLabelFor(invoiceMonth) + '.';
      open.focus();
    });
    return { reset };
  }

  function load() {
    try {
      storageSnapshot = demoStorage.getItem(storageKey);
      const value = JSON.parse(storageSnapshot ?? '[]');
      if (!Array.isArray(value) || !value.every(validCard) ||
          new Set(value.map((card) => card.id)).size !== value.length) {
        throw new Error('Formato de cartões inválido');
      }
      return value;
    } catch {
      loadFailed = true;
      return [];
    }
  }

  function validCard(card) {
    return Boolean(card && typeof card.id === 'string' && /^[a-z0-9-]+$/i.test(card.id) &&
      typeof card.name === 'string' && card.name.trim() && card.name.length <= 40 &&
      typeof card.lastFour === 'string' && /^(?:\d{4})?$/.test(card.lastFour) &&
      Number.isInteger(card.closeDay) && card.closeDay >= 1 && card.closeDay <= 31 &&
      (card.dueDay == null || Number.isInteger(card.dueDay) && card.dueDay >= 1 && card.dueDay <= 31) &&
      (card.advances === undefined || (card.advances && Object.entries(card.advances).every(([cycle, entries]) =>
        validMonth(cycle) && Array.isArray(entries) && entries.every((entry) => entry && validDate(entry.date) &&
          typeof entry.key === 'string' && Number.isSafeInteger(entry.cents) && entry.cents > 0)))) &&
      (card.paidInvoices === undefined || validPaidInvoices(card.paidInvoices)) &&
      Array.isArray(card.purchases) && card.purchases.every(validPurchase));
  }

  function validPaidInvoices(payments) {
    return Boolean(payments && typeof payments === "object" && !Array.isArray(payments) &&
      Object.entries(payments).every(([month, payment]) => validMonth(month) && payment &&
        (payment.statementIds === undefined || (Array.isArray(payment.statementIds) &&
          payment.statementIds.every((id) => typeof id === 'string'))) &&
        Number.isSafeInteger(payment.cents) && payment.cents > 0 && validDate(payment.paidOn)));
  }

  function validPurchase(purchase) {
    return Boolean(purchase && typeof purchase.id === 'string' &&
      typeof purchase.name === 'string' && purchase.name.trim() &&
      Number.isSafeInteger(purchase.cents) && purchase.cents > 0 &&
      validDate(purchase.date) && Number.isInteger(purchase.installments) &&
      purchase.installments >= 1 && purchase.installments <= 60 &&
      purchase.cents >= purchase.installments &&
      validMonth(purchase.firstMonth) && monthAt(purchase.firstMonth, purchase.installments - 1));
  }

  function save(next) {
    try {
      if (loadFailed || demoStorage.getItem(storageKey) !== storageSnapshot) {
        throw new Error('Recarregue os cartões antes de salvar');
      }
      const serialized = JSON.stringify(next);
      demoStorage.setItem(storageKey, serialized);
      storageSnapshot = serialized;
    } catch {
      status.textContent = 'Não foi possível salvar. Seus cartões e compras não foram alterados.';
      return false;
    }
    cards = next;
    render();
    return true;
  }

  function monthNumber(month) {
    const [year, number] = month.split('-').map(Number);
    return year * 12 + number - 1;
  }

  function monthAt(month, distance) {
    const target = monthNumber(month) + distance;
    const year = Math.floor(target / 12);
    if (year < 1 || year > 9999) return null;
    return String(year).padStart(4, '0') + '-' + String(target % 12 + 1).padStart(2, '0');
  }

  function firstInvoiceMonth(date, day) {
    const month = date.slice(0, 7);
    return Number(date.slice(8)) <= closingDay(month, day) ? month : monthAt(month, 1);
  }

  function currentInvoice(card) {
    const today = formatLocalDate();
    return firstInvoiceMonth(today, card.closeDay) ?? today.slice(0, 7);
  }

  function invoiceLines(card, month) {
    return card.purchases.flatMap((purchase) => {
      const index = monthNumber(month) - monthNumber(purchase.firstMonth);
      if (index < 0 || index >= purchase.installments) return [];
      // Distribuir os centavos restantes nas primeiras parcelas preserva o total.
      const cents = Math.floor(purchase.cents / purchase.installments) +
        Number(index < purchase.cents % purchase.installments);
      return [{ purchase, index, cents }];
    }).sort((a, b) => b.purchase.date.localeCompare(a.purchase.date));
  }

  function invoiceTotal(lines) {
    return lines.reduce((total, line) => total + line.cents, 0);
  }

  function invoiceDueDate(card, month) {
    if (!card.dueDay) return null;
    const dueMonth = card.dueDay <= card.closeDay ? monthAt(month, 1) : month;
    return dueMonth ? dueMonth + '-' + String(closingDay(dueMonth, card.dueDay)).padStart(2, '0') : null;
  }

  function invoiceAccountingDate(card, month) {
    return invoiceDueDate(card, month) ?? month + '-' + String(closingDay(month, card.closeDay)).padStart(2, '0');
  }

  function advanceTotal(card, cycle) {
    return (card.advances?.[cycle] ?? []).reduce((sum, entry) => sum + entry.cents, 0);
  }

  // Derivar da fatura mantém a despesa sincronizada ao reimportar ou desfazer a seleção.
  function advanceEntries() {
    const available = expenses.filter(isInvoicePayment);
    const entries = [];
    for (const card of cards) {
      for (const [cycle, advances] of Object.entries(card.advances ?? {})) {
        for (const advance of advances) {
          const index = available.findIndex((item) => item.date === advance.date && item.cents === advance.cents);
          const debit = index >= 0 ? available.splice(index, 1)[0] : null;
          entries.push({
            id: debit?.id ?? JSON.stringify(['advance', card.id, cycle, advance.key]),
            type: 'expense', date: advance.date, cents: advance.cents,
            desc: 'Antecipação', category: 'Antecipação', invoicePayment: false,
            advanceCard: card.name, advanceMonth: monthLabelFor(cycle),
          });
        }
      }
    }
    return entries;
  }

  function accountMovements() {
    const advances = advanceEntries();
    const replaced = new Set(advances.map((entry) => entry.id));
    return expenses.filter((item) => !replaced.has(item.id)).concat(advances);
  }

  function assignedPaymentIds() {
    return new Set(cards.flatMap((card) => Object.values(card.paidInvoices ?? {})
      .flatMap((payment) => payment.statementIds ?? [])));
  }

  function matchingPayments() {
    const assigned = assignedPaymentIds();
    for (const entry of advanceEntries()) assigned.add(entry.id);
    const payments = expenses.filter((item) => isInvoicePayment(item) && !assigned.has(item.id));
    const candidates = new Map();
    const invoiceCounts = new Map();
    const windowMs = 10 * 24 * 60 * 60 * 1000;
    for (const payment of payments) {
      const date = Date.parse(payment.date);
      const month = payment.date.slice(0, 7);
      const nearby = [-2, -1, 0, 1].map((offset) => monthAt(month, offset)).filter(Boolean);
      const matches = [];
      for (const card of cards) {
        const months = new Set(nearby);
        for (const [cycle, paid] of Object.entries(card.paidInvoices ?? {})) {
          if (paid.paidOn === payment.date) months.add(cycle);
        }
        for (const closingMonth of months) {
          const marked = card.paidInvoices?.[closingMonth];
          if (marked?.statementIds?.length) continue;
          const dueDate = invoiceAccountingDate(card, closingMonth);
          if (marked?.paidOn !== payment.date && Math.abs(Date.parse(dueDate) - date) > windowMs) continue;
          if (invoiceTotal(invoiceLines(card, closingMonth)) - advanceTotal(card, closingMonth) !== payment.cents) continue;
          const key = card.id + '/' + closingMonth;
          matches.push({ key, card, closingMonth, payment });
          invoiceCounts.set(key, (invoiceCounts.get(key) ?? 0) + 1);
        }
      }
      candidates.set(payment.id, matches);
    }
    return [...candidates.values()].flatMap((matches) =>
      matches.length === 1 && invoiceCounts.get(matches[0].key) === 1 ? matches : []);
  }

  function linkedInvoices() {
    const linked = new Map(matchingPayments().map(({ payment, card, closingMonth }) =>
      [payment.id, 'Fatura de ' + card.name + ' · ' + monthLabelFor(closingMonth)]));
    for (const card of cards) {
      for (const [cycle, paid] of Object.entries(card.paidInvoices ?? {})) {
        for (const id of paid.statementIds ?? []) linked.set(id, 'Fatura de ' + card.name + ' · ' + monthLabelFor(cycle));
      }
    }
    return linked;
  }

  function manualSettlements() {
    if (loadFailed) return null;
    const linked = new Set(matchingPayments().map(({ card, closingMonth }) => card.id + '/' + closingMonth));
    const debits = new Map(expenses.filter(isInvoicePayment).map((item) => [item.id, item]));
    const settlements = [];
    for (const card of cards) {
      for (const [cycle, paid] of Object.entries(card.paidInvoices ?? {})) {
        if (linked.has(card.id + '/' + cycle)) continue;
        if (invoiceTotal(invoiceLines(card, cycle)) !== paid.cents) continue;
        const advances = [...(card.advances?.[cycle] ?? [])];
        let imported = advanceTotal(card, cycle);
        for (const id of paid.statementIds ?? []) {
          const debit = debits.get(id);
          if (!debit) continue;
          const index = advances.findIndex((entry) => entry.date === debit.date && entry.cents === debit.cents);
          if (index >= 0) advances.splice(index, 1);
          else imported += debit.cents;
        }
        settlements.push({ paidOn: paid.paidOn, cents: Math.max(0, paid.cents - imported) });
      }
    }
    return settlements;
  }

  function merchantKey(name, part) {
    const text = foldImportText(name);
    return part ? text.replace(/(?:\s*[-–]\s*)?(?:parcela\s+)?\d+\s*\/\s*\d+$/, '').trim() : text;
  }

  function rememberedCategories(activeCategories) {
    const choices = cards.flatMap((card) => card.purchases).filter((purchase) => purchase.categoryChosen)
      .sort((a, b) => a.categoryChosen - b.categoryChosen);
    const active = new Map(activeCategories.map((category) => [category.id, category]));
    return new Map(choices.map((purchase) => [
      merchantKey(purchase.csvDescription ?? purchase.name, purchase.csvPart),
      purchase.categoryId ? active.get(purchase.categoryId) : null,
    ]));
  }

  function paymentState(card, month, total, dueDate) {
    const payment = card.paidInvoices?.[month];
    if (payment) return payment.cents === total ? 'paid' : 'review';
    if (!total) return 'empty';
    return dueDate && dueDate < formatLocalDate() ? 'overdue' : 'unpaid';
  }

  function dashboardInvoice(card, linkedMonths = new Set(matchingPayments()
    .filter((match) => match.card.id === card.id).map((match) => match.closingMonth))) {
    const current = currentInvoice(card);
    const pastTotals = new Map();
    for (const purchase of card.purchases) {
      const base = Math.floor(purchase.cents / purchase.installments);
      const remainder = purchase.cents % purchase.installments;
      for (let index = 0; index < purchase.installments; index++) {
        const month = monthAt(purchase.firstMonth, index);
        if (!month || month >= current) break;
        pastTotals.set(month, (pastTotals.get(month) ?? 0) + base + Number(index < remainder));
      }
    }
    for (const month of Object.keys(card.paidInvoices ?? {})) {
      if (month < current && !pastTotals.has(month)) pastTotals.set(month, 0);
    }
    // Não esconda uma fatura fechada e ainda pendente ao mudar o ciclo.
    return [...pastTotals].filter(([month, total]) =>
      !linkedMonths.has(month) && card.paidInvoices?.[month]?.cents !== total)
      .map(([month]) => month).sort()[0] ?? current;
  }

  function renderPayment(card, total) {
    const dueDate = invoiceDueDate(card, invoiceMonth);
    byId('invoice-due').textContent = dueDate ? 'Vencimento: ' + readableDate(dueDate) : 'Vencimento não informado.';
    const payment = card.paidInvoices?.[invoiceMonth];
    const state = paymentState(card, invoiceMonth, total, dueDate);
    const label = byId('invoice-payment');
    const linked = matchingPayments().find((match) => match.card.id === card.id && match.closingMonth === invoiceMonth);
    label.setAttribute('data-state', linked ? 'paid' : state);
    label.textContent = linked ? 'Paga pelo extrato em ' + readableDate(linked.payment.date) :
      state === 'paid' ? 'Paga em ' + readableDate(payment.paidOn) :
      state === 'review' ? 'O valor mudou desde a marcação de pagamento (' + formatCurrency(payment.cents) + '). Desmarque e confira a fatura.' :
      state === 'overdue' ? 'Vencida · pagamento não marcado' :
      state === 'unpaid' ? 'Pagamento não marcado' : 'Sem valor a pagar';
    const button = byId('toggle-paid');
    const dateField = byId('paid-date');
    byId('paid-date-field').hidden = Boolean(linked || payment || !total);
    dateField.max = formatLocalDate();
    dateField.value = dateField.max;
    const options = byId('statement-payments');
    options.replaceChildren();
    if (!linked && !payment && total) {
      const used = linkedInvoices();
      for (const entry of advanceEntries()) used.set(entry.id, entry.advanceCard);
      for (const entry of expenses) {
        if (!isInvoicePayment(entry) || used.has(entry.id) || entry.cents > total) continue;
        const choice = document.createElement('input');
        choice.type = 'checkbox';
        choice.value = entry.id;
        const row = document.createElement('label');
        row.append(choice, readableDate(entry.date) + ' · ' + entry.desc + ' · ' + formatCurrency(entry.cents));
        options.append(row);
      }
    }
    byId('statement-payments-field').hidden = !options.childElementCount;
    button.textContent = payment ? 'Desmarcar pagamento' : 'Marcar como paga';
    button.hidden = Boolean(linked);
    button.disabled = Boolean(linked) || (!total && !payment);
  }

  function togglePayment() {
    const card = cardInView();
    if (!card || !invoiceMonth) return;
    const paidInvoices = { ...card.paidInvoices };
    const previous = paidInvoices[invoiceMonth];
    if (previous) {
      delete paidInvoices[invoiceMonth];
    } else {
      const cents = invoiceTotal(invoiceLines(card, invoiceMonth));
      if (!cents) return;
      const dateField = byId('paid-date');
      if (!dateField.reportValidity()) return;
      const statementIds = [...byId('statement-payments').querySelectorAll('input:checked')].map((input) => input.value);
      const selected = expenses.filter((item) => statementIds.includes(item.id));
      if (selected.some((item) => item.date > dateField.value) ||
          selected.reduce((sum, item) => sum + item.cents, 0) > cents) {
        status.textContent = 'Confira as datas e o total dos pagamentos selecionados para esta fatura.';
        return;
      }
      paidInvoices[invoiceMonth] = { cents, paidOn: dateField.value, statementIds };
    }
    const updated = { ...card, paidInvoices };
    if (save(cards.map((item) => item.id === card.id ? updated : item))) {
      renderInvoice(updated);
      status.textContent = previous ? 'Pagamento desmarcado.' : 'Fatura marcada como paga.';
    }
  }

  function monthLabelFor(month) {
    return monthFormatter.format(new Date(month + '-15T12:00:00'));
  }

  function node(tag, className, content) {
    const element = document.createElement(tag);
    element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function cardIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '1.6');
    const frame = document.createElementNS(ns, 'rect');
    for (const [key, value] of Object.entries({ x: 3, y: 5, width: 18, height: 14, rx: 3 })) {
      frame.setAttribute(key, String(value));
    }
    const lines = document.createElementNS(ns, 'path');
    lines.setAttribute('d', 'M3 10h18m-14 5h4');
    icon.append(frame, lines);
    return icon;
  }

  function renderDashboard() {
    cardsList.replaceChildren();
    const empty = byId('empty');
    empty.hidden = cards.length > 0;
    if (loadFailed) {
      empty.textContent = 'Não consegui carregar seus cartões neste navegador. Nenhum dado foi apagado.';
      return;
    }
    if (!cards.length) {
      const starter = node('a', 'credit-tile credit-tile-starter');
      starter.href = '#cartoes';
      const icon = node('span', 'credit-tile-icon');
      icon.append(cardIcon());
      const identity = node('span', 'credit-tile-identity');
      identity.append(node('strong', '', 'Cadastre seu primeiro cartão'));
      const arrow = node('span', 'credit-tile-arrow', '›');
      arrow.setAttribute('aria-hidden', 'true');
      starter.append(icon, identity, arrow);
      cardsList.append(starter);
      return;
    }
    const linked = matchingPayments();
    for (const card of cards) {
      const linkedMonths = new Set(linked.filter((match) => match.card.id === card.id).map((match) => match.closingMonth));
      const month = dashboardInvoice(card, linkedMonths);
      const total = invoiceTotal(invoiceLines(card, month));
      const dueDate = invoiceDueDate(card, month);
      const state = linkedMonths.has(month) ? 'paid' : paymentState(card, month, total, dueDate);
      const tile = node('a', 'credit-tile');
      tile.href = '#cartao/' + card.id;
      const icon = node('span', 'credit-tile-icon');
      icon.append(cardIcon());
      const identity = node('span', 'credit-tile-identity');
      identity.append(node('strong', '', card.name), node('small', '',
        card.lastFour ? 'Final •••• ' + card.lastFour : 'Cartão de crédito'));
      identity.append(node('small', '', 'Fecha dia ' + card.closeDay + (dueDate ? ' · Vence ' + readableDate(dueDate).slice(0, 5) : '')));
      const amount = node('span', 'credit-tile-amount');
      amount.append(node('small', '', 'Fatura de ' + monthLabelFor(month)),
        node('strong', '', formatCurrency(total)));
      if (['paid', 'review', 'overdue'].includes(state)) {
        amount.append(node('small', 'credit-payment-' + state, state === 'paid' ? 'Paga' : state === 'review' ? 'Revisar pagamento' : 'Vencida'));
      }
      const arrow = node('span', 'credit-tile-arrow', '›');
      arrow.setAttribute('aria-hidden', 'true');
      tile.append(icon, identity, amount, arrow);
      cardsList.append(tile);
    }
  }

  function cardInView() {
    return cards.find((card) => card.id === cardId);
  }

  function hidePurchaseForm() {
    purchaseForm.hidden = true;
    addPurchase.setAttribute('aria-expanded', 'false');
  }

  function renderPage(page, focus) {
    importer.reset();
    cardId = page.startsWith('cartao/') ? page.slice('cartao/'.length) : null;
    const card = cardInView();
    editing = false;
    invoiceMonth = card ? dashboardInvoice(card) : null;
    hidePurchaseForm();
    status.textContent = loadFailed
      ? 'Não consegui carregar seus cartões. Nenhuma alteração será salva.' : '';
    if (card) {
      showDetails(card);
    } else {
      showCardForm(null);
      if (cardId && !loadFailed) status.textContent = 'Cartão não encontrado. Volte ou cadastre outro.';
    }
    if (focus) title.focus();
  }

  function showCardForm(card) {
    importer.reset();
    editing = Boolean(card);
    hidePurchaseForm();
    byId('details').hidden = true;
    cardForm.hidden = false;
    title.textContent = card ? 'Editar cartão' : 'Novo cartão';
    byId('name').value = card?.name ?? '';
    byId('last-four').value = card?.lastFour ?? '';
    byId('close-day').value = card?.closeDay ?? '';
    byId('due-day').value = card?.dueDay ?? '';
    byId('close-hint').textContent = card
      ? 'Mudar o fechamento afeta só compras novas. Informe apenas os últimos 4 dígitos.'
      : 'Informe só os últimos 4 dígitos. Não digite o número completo.';
  }

  function showDetails(card) {
    editing = false;
    cardForm.hidden = true;
    byId('details').hidden = false;
    title.textContent = card.name;
    byId('card-meta').textContent = (card.lastFour ? 'Final •••• ' + card.lastFour + ' · ' : '') +
      'Dia de fechamento cadastrado: ' + card.closeDay;
    renderInvoice(card);
  }

  function openCardPurchase(card, purchase, { invoice = null, restoreFocus, onChange = () => {} }) {
    const category = categoryForMovement({ ...purchase, type: 'expense' });
    const name = purchase.usesCategoryName ? category || purchase.name : purchase.name;
    const extra = purchase.csvKey ? [
      ['Fatura importada', monthLabelFor(purchase.firstMonth)],
      ['Origem', purchase.csvPart ? 'CSV · Parcela ' + purchase.csvPart : 'CSV da fatura'],
      ['Descrição no CSV', purchase.csvDescription ?? purchase.name],
      ['Data no CSV', readableDate(purchase.csvDate ?? purchase.date)],
    ] : invoice ? [
      ['Fatura', monthLabelFor(invoice.month)],
      ['Nesta fatura', formatCurrency(invoice.cents)],
      ['Parcelamento', purchase.installments > 1 ? (invoice.index + 1) + ' de ' + purchase.installments : 'À vista'],
    ] : [
      ['Primeira fatura', monthLabelFor(purchase.firstMonth)],
      ['Parcelamento', purchase.installments > 1 ? purchase.installments + ' parcelas' : 'À vista'],
    ];
    const allocation = { self: 'Pessoal · você', partner: 'Pessoal · sua esposa', shared: 'Compartilhada · 50/50' };
    extra.push(['Divisão', allocation[purchase.allocation] ?? 'A definir']);
    if (purchase.sharedWith) {
      const recipient = (window.organizerDemoRecipients ?? []).find(({ id }) => id === purchase.sharedWith);
      extra.push(['Compartilhado com', recipient?.email ?? 'Conta compartilhada']);
    }

    recordDetails.open({
      ...purchase, name, category, card: true, canShare: true, type: 'expense', context: card.name, extra,
      save: (fields) => {
        const firstMonth = (purchase.csvKey && validDate(fields.date)) || fields.date === purchase.date ? purchase.firstMonth :
          validDate(fields.date) ? firstInvoiceMonth(fields.date, card.closeDay) : null;
        const updated = { ...purchase, ...fields, firstMonth };
        if (purchase.csvKey) {
          updated.csvDescription = purchase.csvDescription ?? purchase.name;
          updated.csvDate = purchase.csvDate ?? purchase.date;
          if (fields.categoryId !== purchase.categoryId) updated.categoryChosen = Date.now();
        }
        if (fields.sharedWith) {
          if (fields.cents < 2) return 'Informe pelo menos R$ 0,02 para compartilhar.';
          updated.allocation = 'shared';
        } else {
          delete updated.sharedWith;
        }
        if (!validPurchase(updated)) return 'Confira a data, o valor e o número de parcelas.';
        const updatedCard = { ...card, purchases: card.purchases.map((item) => item.id === purchase.id ? updated : item) };
        if (!save(cards.map((item) => item.id === card.id ? updatedCard : item))) {
          return 'Não foi possível salvar a alteração neste navegador.';
        }
        if (invoice?.inCardView) {
          invoiceMonth = monthAt(firstMonth, Math.min(invoice.index, fields.installments - 1));
          renderInvoice(updatedCard);
          status.textContent = 'Compra atualizada nas faturas.';
        }
        onChange('Compra atualizada.');
      },
      remove: () => {
        const updated = { ...card, purchases: card.purchases.filter((item) => item.id !== purchase.id) };
        if (!save(cards.map((item) => item.id === card.id ? updated : item))) {
          return 'Não foi possível excluir a compra neste navegador.';
        }
        if (invoice?.inCardView) {
          renderInvoice(updated);
          status.textContent = 'Compra excluída de todas as faturas.';
        }
        onChange('Compra excluída de todas as faturas.');
      },
      restoreFocus,
    });
  }

  function renderInvoice(card) {
    const lines = invoiceLines(card, invoiceMonth);
    const list = byId('purchases-list');
    byId('invoice-month').textContent = monthLabelFor(invoiceMonth);
    const total = invoiceTotal(lines);
    byId('invoice-total').textContent = formatCurrency(total);
    const prepaid = advanceTotal(card, invoiceMonth);
    byId('advance-total').textContent = prepaid ? 'Antecipações: ' + formatCurrency(prepaid) +
      ' · Valor após antecipações: ' + formatCurrency(Math.max(0, total - prepaid)) : '';
    renderPayment(card, total);
    byId('invoice-close').textContent = 'Fechamento previsto pelo cadastro atual: ' +
      String(closingDay(invoiceMonth, card.closeDay)).padStart(2, '0') + '/' +
      invoiceMonth.slice(5) + '/' + invoiceMonth.slice(0, 4);
    byId('current').hidden = invoiceMonth === currentInvoice(card);
    byId('prev').disabled = !monthAt(invoiceMonth, -1);
    byId('next').disabled = !monthAt(invoiceMonth, 1);
    byId('purchases-empty').hidden = lines.length > 0;
    byId('clear-purchases').disabled = !card.purchases.length;
    list.replaceChildren();
    for (const { purchase, cents, index } of lines) {
      const category = categoryForMovement({ ...purchase, type: 'expense' });
      const description = purchase.usesCategoryName ? category || purchase.name : purchase.name;
      const meta = [purchase.date.split('-').reverse().join('/'), category,
        purchase.csvKey ? (purchase.csvPart ? 'Parcela ' + purchase.csvPart + ' · CSV' : 'Importado por CSV') :
          purchase.installments > 1 ? 'Parcela ' + (index + 1) + '/' + purchase.installments : 'À vista'].filter(Boolean);
      const row = node('li', 'credit-purchase-row');
      const detail = node('span', 'credit-purchase-detail');
      detail.append(node('strong', '', description), node('small', '', meta.join(' · ')));
      const line = recordTrigger(purchase.id, 'credit-purchase-line');
      line.addEventListener('click', () => openCardPurchase(card, purchase, {
        invoice: { cents, index, month: invoiceMonth, inCardView: true },
        restoreFocus: () => focusRecord(list, purchase.id, addPurchase),
      }));
      line.append(detail, node('strong', 'credit-purchase-value', formatCurrency(cents)), recordChevron());
      row.append(line);
      list.append(row);
    }
  }

  function clearPurchases() {
    const card = cardInView();
    if (!card?.purchases.length) return;
    if (!window.confirm('Excluir todos os gastos de “' + card.name + '” em todas as faturas? Esta ação não pode ser desfeita.')) return;

    const updated = { ...card, purchases: [], paidInvoices: {}, advances: {} };
    if (!save(cards.map((item) => item.id === card.id ? updated : item))) return;
    importer.reset();
    hidePurchaseForm();
    renderInvoice(updated);
    status.textContent = 'Todos os gastos deste cartão foram excluídos.';
    addPurchase.focus();
  }

  function saveCard(event) {
    event.preventDefault();
    const name = byId('name').value.trim().replace(/\s+/g, ' ');
    const lastFour = byId('last-four').value.trim();
    const closeDay = Number(byId('close-day').value);
    const dueDay = byId('due-day').value === '' ? null : Number(byId('due-day').value);
    const previous = editing ? cardInView() : null;
    const card = { ...previous, id: previous?.id ?? createId(), name, lastFour, closeDay, dueDay, purchases: previous?.purchases ?? [] };
    if (!validCard(card)) {
      status.textContent = 'Informe um nome, dias de 1 a 31 para fechamento e vencimento, e no máximo os quatro últimos dígitos.';
      return;
    }
    const next = previous ? cards.map((item) => item.id === card.id ? card : item) : [...cards, card];
    if (!save(next)) return;
    if (previous) {
      showDetails(card);
      status.textContent = 'Cartão atualizado.';
      title.focus();
    } else {
      goToPage('cartao/' + card.id);
    }
  }

  function openPurchaseForm() {
    importer.reset();
    if (!purchaseForm.hidden) {
      byId('purchase-name').focus();
      return;
    }
    status.textContent = '';
    purchaseForm.reset();
    dateField.value = formatLocalDate();
    purchaseClassification.set('expense');
    purchaseForm.hidden = false;
    addPurchase.setAttribute('aria-expanded', 'true');
    byId('purchase-name').focus();
  }

  function savePurchase(event) {
    event.preventDefault();
    const card = cardInView();
    if (!card) return;
    const manual = byId('purchase-name').value.trim();
    const category = categoriesFor('expense').find((item) => item.id === purchaseClassification.selectedId());
    const name = manual || category?.name;
    const cents = parseAmountInCents(byId('amount').value);
    const date = dateField.value;
    const installments = Number(byId('installments').value);
    const firstMonth = validDate(date) ? firstInvoiceMonth(date, card.closeDay) : null;
    if (!name) {
      status.textContent = 'Informe um nome ou escolha uma classificação.';
      byId('purchase-name').focus();
      return;
    }
    const purchase = { id: createId(), name, cents, date, installments, firstMonth,
      category: category?.name ?? null, categoryId: category?.id ?? null, usesCategoryName: !manual };
    if (!validPurchase(purchase)) {
      status.textContent = 'Confira o valor, a data e as parcelas (1 a 60, com pelo menos R$ 0,01 por parcela).';
      return;
    }
    const updated = { ...card, purchases: [...card.purchases, purchase] };
    if (!save(cards.map((item) => item.id === card.id ? updated : item))) return;
    invoiceMonth = firstMonth;
    hidePurchaseForm();
    renderInvoice(updated);
    status.textContent = 'Compra salva. Primeira fatura: ' + monthLabelFor(firstMonth) + '.';
    addPurchase.focus();
  }

  function changeInvoice(distance) {
    const card = cardInView();
    if (!card) return;
    invoiceMonth = (distance === 0 ? currentInvoice(card) : monthAt(invoiceMonth, distance)) ?? invoiceMonth;
    renderInvoice(card);
    if (distance === 0) byId('prev').focus();
  }

  function setup() {
    cardForm.addEventListener('submit', saveCard);
    purchaseForm.addEventListener('submit', savePurchase);
    addPurchase.addEventListener('click', openPurchaseForm);
    byId('clear-purchases').addEventListener('click', clearPurchases);
    byId('purchase-cancel').addEventListener('click', () => {
      hidePurchaseForm();
      status.textContent = '';
      addPurchase.focus();
    });
    byId('edit-card').addEventListener('click', () => {
      const card = cardInView();
      if (card) {
        status.textContent = '';
        showCardForm(card);
        byId('name').focus();
      }
    });
    byId('card-cancel').addEventListener('click', () => {
      status.textContent = '';
      const card = cardInView();
      if (editing && card) {
        showDetails(card);
        byId('edit-card').focus();
      } else {
        goToPage('inicio');
      }
    });
    byId('prev').addEventListener('click', () => changeInvoice(-1));
    byId('next').addEventListener('click', () => changeInvoice(1));
    byId('current').addEventListener('click', () => changeInvoice(0));
    byId('toggle-paid').addEventListener('click', togglePayment);
  }

  function monthlyPurchases(month) {
    if (loadFailed) return null;
    const linkedByCard = new Map(cards.map((card) => [card.id, new Map()]));
    for (const { card, closingMonth, payment } of matchingPayments()) {
      linkedByCard.get(card.id).set(closingMonth, payment.date);
    }
    return cards.flatMap((card) => {
      const linked = linkedByCard.get(card.id);
      const closingMonths = new Set([...Object.keys(card.paidInvoices ?? {}), ...linked.keys()]);
      return [...closingMonths].flatMap((closingMonth) => {
        const marked = card.paidInvoices?.[closingMonth];
        const date = linked.get(closingMonth) ?? marked?.paidOn;
        if (date?.slice(0, 7) !== month) return [];
        const lines = invoiceLines(card, closingMonth);
        if (!linked.has(closingMonth) && marked.cents !== invoiceTotal(lines)) return [];
        const purchases = lines.map(({ purchase, index, cents }) => {
          const category = categoryForMovement({ ...purchase, type: 'expense' });
          const part = purchase.csvPart ?? (purchase.installments > 1 ? (index + 1) + '/' + purchase.installments : null);
          const previousCents = index * Math.floor(purchase.cents / purchase.installments) +
            Math.min(index, purchase.cents % purchase.installments);
          return {
            sharedOwnerCents: purchase.sharedWith
              ? Math.ceil((previousCents + cents) / 2) - Math.ceil(previousCents / 2)
              : undefined,
            id: card.id + '/' + purchase.id + '/' + closingMonth,
            type: 'expense',
            name: purchase.usesCategoryName ? category || purchase.name : purchase.name,
            date,
            purchaseDate: purchase.date,
            cents,
            category,
            categoryId: purchase.categoryId ?? (purchase.category ? legacyCategoryId(purchase.category) : null),
            cardName: card.name,
            part: part ? 'Parcela ' + part : '',
            allocation: purchase.allocation,
            open: (actions) => openCardPurchase(card, purchase, {
              ...actions, invoice: { index, cents, month: closingMonth },
            }),
          };
        });
        const prepaid = Math.min(advanceTotal(card, closingMonth), invoiceTotal(lines));
        if (prepaid) {
          purchases.push({
            id: card.id + '/advance-offset/' + closingMonth, type: 'expense',
            name: 'Abatimento de antecipação', date, cents: -prepaid,
            category: 'Antecipação', cardName: card.name, advanceOffset: true,
            open: ({ restoreFocus }) => recordDetails.open({
              name: 'Abatimento de antecipação', context: card.name, date, cents: -prepaid,
              category: 'Antecipação', readOnly: true, restoreFocus,
              extra: [['Fatura', monthLabelFor(closingMonth)]],
            }),
          });
        }
        return purchases;
      });
    });
  }

  return { setup, renderPage, renderDashboard, monthlyPurchases, linkedInvoices, manualSettlements, accountMovements };
}

function createRecordDetails() {
  const byId = (name) => document.getElementById('record-' + name);
  const dialog = byId('dialog');
  const view = byId('view');
  const form = byId('form');
  const confirmation = byId('confirm');
  const nameInput = byId('name');
  const classSelect = byId('category');
  const classification = createClassificationPicker('record-category', 'record-species', 'record-subclass');
  const installmentsInput = byId('installments');
  const shareSelect = byId('share-recipient');
  const notice = byId('status');
  let record = null;

  function show(screen) {
    view.hidden = screen !== 'view';
    form.hidden = screen !== 'edit';
    confirmation.hidden = screen !== 'confirm';
    notice.textContent = '';
  }

  function renderDetails() {
    const list = byId('details');
    const rows = [
      ['Nome', record.name],
      ['Classificação', record.category || 'Sem classificação'],
      [record.csvKey ? 'Data no CSV' : record.card ? 'Data da compra' : 'Data do lançamento', readableDate(record.date)],
      [record.csvKey ? 'Valor lançado na fatura' : record.card ? 'Valor total da compra' : 'Valor', formatCurrency(record.cents)],
      ...record.extra,
    ];
    list.replaceChildren();
    for (const [label, value] of rows) {
      const group = document.createElement('div');
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.textContent = label;
      detail.textContent = value;
      group.append(term, detail);
      list.append(group);
    }
  }

  function open(nextRecord) {
    record = nextRecord;
    byId('context').textContent = record.context;
    byId('title').textContent = record.card ? 'Detalhes da compra' : 'Detalhes do lançamento';
    byId('edit').hidden = Boolean(record.readOnly);
    byId('delete').hidden = Boolean(record.readOnly);
    renderDetails();
    show('view');
    dialog.showModal();
    byId('close').focus();
  }

  function updateEditAmountLabel() {
    byId('share-hint').textContent = record.card
      ? 'A outra conta recebe metade do valor registrado, na data da compra. O valor integral permanece na fatura.'
      : 'Informe o valor total. Ao compartilhar, o Organizer divide o valor entre as contas.';
    const allocation = byId('allocation');
    allocation.disabled = !!(record.card && shareSelect.value);
    if (allocation.disabled) allocation.value = 'shared';
    byId('amount-label').textContent = record.canShare && shareSelect.value ? 'Valor total compartilhado (R$)' :
      record.csvKey ? 'Valor na fatura (R$)' : record.card ? 'Valor total da compra (R$)' : 'Valor (R$)';
  }

  function openEdit() {
    classification.set(record.type, record.categoryId, record.category);
    nameInput.maxLength = record.csvKey ? 300 : record.bankId ? 240 : 80;
    nameInput.value = record.usesCategoryName ? '' : record.name;
    const amount = record.sharedTotalCents ?? record.cents;
    byId('amount').value = String(Math.floor(amount / 100)) + ',' + String(amount % 100).padStart(2, '0');
    byId('date').value = record.date;
    renderShareRecipients(shareSelect, record.sharedWith);
    byId('share-field').hidden = !record.canShare || shareSelect.options.length < 2;
    byId('date-label').textContent = record.csvKey ? 'Data no CSV' : record.card ? 'Data da compra' : 'Dia';
    byId('installments-field').hidden = !record.card || Boolean(record.csvKey);
    installmentsInput.disabled = !record.card || Boolean(record.csvKey);
    installmentsInput.value = String(record.installments ?? 1);
    byId('allocation-field').hidden = !record.card;
    byId('allocation').value = record.allocation ?? '';
    updateEditAmountLabel();
    show('edit');
    classSelect.focus();
  }

  function save(event) {
    event.preventDefault();
    if (!record) return;
    const typed = nameInput.value.trim();
    const selected = classification.selectedId();
    const active = categoriesFor(record.type).find((item) => item.id === selected);
    const category = selected === 'preserve-category' ? record.category : active?.name ?? null;
    const categoryId = selected === 'preserve-category' ? record.categoryId : active?.id ?? null;
    const name = typed || category;
    const cents = parseAmountInCents(byId('amount').value);
    const date = byId('date').value;
    const installments = Number(installmentsInput.value);
    if (!name) {
      notice.textContent = 'Informe um nome ou escolha uma classificação.';
      nameInput.focus();
      return;
    }
    if (!cents) {
      notice.textContent = 'Digite um valor positivo, como 12,50.';
      byId('amount').focus();
      return;
    }
    if (!validDate(date)) {
      notice.textContent = 'Informe uma data válida.';
      byId('date').focus();
      return;
    }
    if (record.card && (!Number.isInteger(installments) || installments < 1 || installments > 60 || cents < installments)) {
      notice.textContent = 'Use de 1 a 60 parcelas, de pelo menos R$ 0,01 cada.';
      installmentsInput.focus();
      return;
    }
    const fields = { name, category, categoryId, cents, date, installments, usesCategoryName: !typed };
    if (record.card) fields.allocation = byId('allocation').value || null;
    if (record.canShare) fields.sharedWith = shareSelect.value;
    const error = record.save(fields);
    if (error) {
      notice.textContent = error;
    } else {
      dialog.close();
    }
  }

  byId('close').addEventListener('click', () => dialog.close());
  byId('edit').addEventListener('click', openEdit);
  shareSelect.addEventListener('change', updateEditAmountLabel);
  byId('cancel-edit').addEventListener('click', () => {
    show('view');
    byId('edit').focus();
  });
  byId('delete').addEventListener('click', () => {
    show('confirm');
    byId('confirm-text').textContent = record.card
      ? (record.csvKey ? 'Excluir este lançamento importado da fatura?' : 'Excluir esta compra? Todas as parcelas serão removidas das faturas.')
      : 'Excluir este lançamento? Ele será removido do histórico e dos totais.';
    byId('cancel-delete').focus();
  });
  byId('cancel-delete').addEventListener('click', () => {
    show('view');
    byId('delete').focus();
  });
  byId('confirm-delete').addEventListener('click', () => {
    const error = record.remove();
    if (error) {
      notice.textContent = error;
    } else {
      dialog.close();
    }
  });
  form.addEventListener('submit', save);
  dialog.addEventListener('close', () => {
    const previous = record;
    record = null;
    previous?.restoreFocus();
  });
  return { open, close: () => { if (dialog.open) dialog.close(); } };
}

function readableDate(date) {
  return date.split('-').reverse().join('/');
}

function recordTrigger(id, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'record-trigger ' + className;
  button.setAttribute('data-record-id', id);
  button.setAttribute('aria-haspopup', 'dialog');
  return button;
}

function recordChevron() {
  const chevron = document.createElement('span');
  chevron.className = 'record-chevron';
  chevron.textContent = '›';
  chevron.setAttribute('aria-hidden', 'true');
  return chevron;
}

function focusRecord(list, id, fallback) {
  if (list.closest('[hidden]')) return;
  const triggers = [...list.querySelectorAll('.record-trigger')];
  (triggers.find((item) => item.getAttribute('data-record-id') === id) ?? fallback).focus();
}

function createBudgetSection(getExpenses) {
  const key = STORAGE_KEY + '-limites-v1';
  const byId = (id) => document.getElementById('budget-' + id);
  const picker = byId('category');
  const amount = byId('amount');
  const list = byId('list');
  const status = byId('status');
  let unavailable = false;
  let limits = loadLimits();
  let month = '';

  function loadLimits() {
    try {
      const records = JSON.parse(demoStorage.getItem(key) ?? '[]');
      if (!Array.isArray(records) || records.some((item) => !item ||
          typeof item.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(item.month) ||
          typeof item.categoryId !== 'string' || !item.categoryId ||
          typeof item.name !== 'string' || !Number.isSafeInteger(item.cents) || item.cents <= 0) ||
          new Set(records.map((item) => JSON.stringify([item.month, item.categoryId]))).size !== records.length) {
        throw new Error('Registro inválido');
      }
      return records;
    } catch {
      unavailable = true;
      return [];
    }
  }

  function write(next) {
    if (unavailable) return false;
    try {
      demoStorage.setItem(key, JSON.stringify(next));
      limits = next;
      return true;
    } catch {
      status.textContent = 'Não foi possível salvar os limites neste navegador.';
      return false;
    }
  }

  function currentLimits() {
    return limits.filter((item) => item.month === month);
  }

  function categoryName(limit) {
    const category = categoryCatalog.expense.find((item) => item.id === limit.categoryId);
    return (category?.name || limit.name) + (category?.archived ? ' (inativa)' : '');
  }

  function updatePicker() {
    const previous = picker.value;
    const options = new Map(categoriesFor('expense').map((category) => [category.id, categoryPath(category, 'expense')]));
    for (const limit of currentLimits()) options.set(limit.categoryId, categoryName(limit));
    picker.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Selecione uma categoria';
    picker.append(placeholder);
    for (const [id, name] of options) {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = name;
      picker.append(option);
    }
    picker.value = options.has(previous) ? previous : '';
  }

  function fillAmount() {
    const limit = currentLimits().find((item) => item.categoryId === picker.value);
    amount.value = limit
      ? String(Math.floor(limit.cents / 100)) + ',' + String(limit.cents % 100).padStart(2, '0') : '';
  }

  function render() {
    updatePicker();
    list.replaceChildren();
    const entries = currentLimits();
    byId('empty').hidden = unavailable || entries.length > 0;
    if (unavailable) {
      status.textContent = 'Não consegui carregar os limites. Nenhum dado foi sobrescrito.';
      byId('save').disabled = true;
      return;
    }
    const expenses = entries.length ? getExpenses() : [];
    const totals = new Map();
    for (const record of expenses ?? []) {
      if (record.categoryId && record.date.startsWith(month + '-')) {
        totals.set(record.categoryId, (totals.get(record.categoryId) ?? 0) + record.cents);
      }
    }
    for (const limit of entries) {
      const row = document.createElement('li');
      const detail = document.createElement('div');
      const name = document.createElement('strong');
      const value = document.createElement('span');
      const edit = document.createElement('button');
      const remove = document.createElement('button');
      const label = categoryName(limit);
      const spent = totals.get(limit.categoryId) ?? 0;
      const difference = limit.cents - spent;
      row.className = 'budget-row';
      name.textContent = label;
      value.className = difference < 0 ? 'budget-over' : '';
      value.textContent = expenses === null
        ? 'Limite de ' + formatCurrency(limit.cents) + ' · Gastos indisponíveis'
        : formatCurrency(spent) + ' de ' + formatCurrency(limit.cents) + ' · ' +
          (difference < 0 ? formatCurrency(-difference) + ' acima do limite' : formatCurrency(difference) + ' restantes');
      detail.append(name, value);
      edit.type = remove.type = 'button';
      edit.textContent = 'Editar';
      remove.textContent = 'Remover';
      edit.setAttribute('aria-label', 'Editar limite de ' + label);
      remove.setAttribute('aria-label', 'Remover limite de ' + label);
      edit.addEventListener('click', () => {
        picker.value = limit.categoryId;
        fillAmount();
        amount.focus();
      });
      remove.addEventListener('click', () => {
        if (!confirm('Remover o limite de ' + label + ' neste mês? Os gastos serão mantidos.')) return;
        if (!write(limits.filter((item) => item !== limit))) return;
        if (picker.value === limit.categoryId) {
          picker.value = '';
          amount.value = '';
        }
        status.textContent = 'Limite removido.';
        render();
        picker.focus();
      });
      row.append(detail, edit, remove);
      list.append(row);
    }
  }

  byId('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const prior = currentLimits().find((item) => item.categoryId === picker.value);
    const category = categoriesFor('expense').find((item) => item.id === picker.value);
    const cents = parseAmountInCents(amount.value);
    if (!month || (!prior && !category) || cents === null) {
      status.textContent = 'Escolha uma categoria e digite um limite positivo.';
      return;
    }
    const limit = { month, categoryId: picker.value, name: category?.name ?? prior?.name, cents };
    if (!write(prior ? limits.map((item) => item === prior ? limit : item) : [...limits, limit])) return;
    status.textContent = 'Limite salvo.';
    picker.value = '';
    amount.value = '';
    render();
    picker.focus();
  });
  picker.addEventListener('change', fillAmount);

  return {
    show(selectedMonth) {
      if (month !== selectedMonth) {
        month = selectedMonth;
        picker.value = '';
        amount.value = '';
        status.textContent = '';
      }
      render();
    },
  };
}

function createStatisticsSection() {
  const byId = (name) => document.getElementById('stats-' + name);
  const source = byId('source');
  const monthHeading = byId('month');
  const previous = byId('prev');
  const next = byId('next');
  const groups = new Map();
  let month = currentMonth();
  const budgets = createBudgetSection(() => readExpenses('all'));

  function currentMonth() {
    return formatLocalDate().slice(0, 7);
  }

  function offsetMonth(distance) {
    const [year, number] = month.split('-').map(Number);
    const total = year * 12 + number - 1 + distance;
    const nextYear = Math.floor(total / 12);
    if (nextYear < 1 || nextYear > 9999) return null;
    return String(nextYear).padStart(4, '0') + '-' + String(total % 12 + 1).padStart(2, '0');
  }

  function readExpenses(kind) {
    const credit = kind === 'account' ? [] : creditSection.monthlyPurchases(month);
    if (kind === 'credit' || credit === null) return credit;
    if (storageLoadFailed) return null;
    const account = creditSection.accountMovements().filter((expense) => !isIncome(expense) && !isInvoicePayment(expense)).map((expense) => ({
      id: expense.id,
      name: displayDescription(expense),
      date: expense.date,
      cents: expense.cents,
      category: categoryForMovement(expense),
      categoryId: expense.categoryId ?? (expense.category ? legacyCategoryId(expense.category) : null),
      open: (actions) => openExpenseDetails(expense, actions),
    }));
    return account.concat(credit);
  }

  function addToGroup(totals, name, record) {
    if (!totals.has(name)) totals.set(name, { cents: 0, records: [] });
    const group = totals.get(name);
    group.cents += record.cents;
    group.records.push(record);
  }

  function sortedCategories(totals) {
    return [...totals].sort((a, b) =>
      b[1].cents - a[1].cents || categoryCollator.compare(a[1].label, b[1].label));
  }

  function calculate(records) {
    const days = new Map();
    const categories = new Map();
    const catalog = categoryCatalog.expense;
    const byId = new Map(catalog.map((item) => [item.id, item]));
    let total = 0;
    for (const record of records) {
      if (!record.date.startsWith(month + '-')) continue;
      total += record.cents;
      addToGroup(days, record.date, record);

      const path = statisticsPath(record, byId, catalog);
      let level = categories;
      for (const [index, item] of path.entries()) {
        if (!level.has(item.id)) {
          level.set(item.id, { cents: 0, label: item.name, records: [], children: new Map() });
        }
        const group = level.get(item.id);
        group.cents += record.cents;
        if (index === path.length - 1) group.records.push(record);
        level = group.children;
      }
    }
    const byDay = [...days].sort((a, b) => a[0].localeCompare(b[0]));
    const byCategory = sortedCategories(categories);
    const peak = byDay.reduce((largest, day) => !largest || day[1].cents > largest[1].cents ? day : largest, null);
    return { total, byDay, byCategory, peak };
  }

  function element(tag, className, content) {
    const node = document.createElement(tag);
    node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function populateEntries(list, records, groupId) {
    const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));
    for (const record of sorted) {
      const row = element('li', 'insights-entry');
      const button = recordTrigger(record.id, 'insights-entry-button');
      const detail = element('span', 'insights-entry-detail');
      const meta = [readableDate(record.purchaseDate ?? record.date).slice(0, 5), record.category || 'Sem classificação', record.cardName, record.part]
        .filter(Boolean).join(' · ');
      detail.append(element('strong', '', record.name), element('small', '', meta));
      button.append(detail, element('strong', 'insights-entry-value', formatCurrency(record.cents)), recordChevron());
      button.addEventListener('click', () => record.open({
        restoreFocus: () => {
          if (statsPanel.hidden) return;
          const current = groups.get(groupId);
          if (current?.panel.open) {
            focusRecord(current.list, record.id, current.summary);
          } else {
            (current?.summary ?? source).focus();
          }
        },
        onChange: (message) => renderStats({ preserveGroups: true, message }),
      }));
      row.append(button);
      list.append(row);
    }
  }

  function renderBars(list, rows, labelFor, kind, openGroups) {
    const max = rows.reduce((largest, [, group]) => Math.max(largest, group.cents), 0);
    list.replaceChildren();
    for (const [key, { cents, records, label, children }] of rows) {
      const groupId = kind + ':' + key;
      const row = element('li', 'insights-group');
      const panel = element('details', '');
      const summary = element('summary', 'insights-group-summary');
      const title = element('span', 'insights-group-label', (label ?? labelFor(key)));
      const amount = element('strong', 'insights-group-value', formatCurrency(cents));
      const arrow = element('span', 'insights-expand', '⌄');
      const track = element('span', 'insights-track');
      const bar = element('span', '');
      const recordsList = element('ul', 'insights-group-list');
      arrow.setAttribute('aria-hidden', 'true');
      track.setAttribute('aria-hidden', 'true');
      bar.style.setProperty('--insights-width', (max ? 100 * cents / max : 0) + '%');
      track.append(bar);
      summary.append(title, amount, arrow, track);
      panel.append(summary, recordsList);
      groups.set(groupId, { panel, summary, list: recordsList });

      let populated = false;
      const populateOnOpen = () => {
        if (!panel.open || populated) return;
        if (children?.size) {
          const nested = sortedCategories(children);
          if (records.length) {
            nested.push([null, { label: kind === 'category' ? 'Sem espécie' : 'Sem subclasse', records,
              cents: records.reduce((total, record) => total + record.cents, 0) }]);
          }
          renderBars(recordsList, nested, (key) => key, groupId + '/subcategory', openGroups);
        } else {
          populateEntries(recordsList, records, groupId);
        }
        populated = true;
      };
      panel.addEventListener('toggle', populateOnOpen);
      panel.open = openGroups.has(groupId);
      populateOnOpen();
      row.append(panel);
      list.append(row);
    }
  }

  function renderStats({ preserveGroups = false, message = '' } = {}) {
    const openGroups = new Set(preserveGroups
      ? [...groups].filter(([, group]) => group.panel.open).map(([id]) => id)
      : []);
    groups.clear();
    const records = readExpenses(source.value);
    monthHeading.textContent = monthFormatter.format(new Date(month + '-15T12:00:00'));
    previous.disabled = !offsetMonth(-1);
    next.disabled = !offsetMonth(1);
    byId('note').textContent = {
      all: 'Despesas da conta e compras de faturas quitadas no mês do pagamento.',
      account: 'Despesas da conta na data do lançamento.',
      credit: 'Compras de faturas quitadas, agrupadas pela data do pagamento.',
    }[source.value];
    byId('status').textContent = records === null
      ? 'Não consegui carregar esses gastos neste navegador. O total não foi calculado.' : message;
    byId('content').hidden = records === null;
    budgets.show(month);
    if (records === null) return;

    const { total, byDay, byCategory, peak } = calculate(records);
    byId('total').textContent = formatCurrency(total);
    byId('days').textContent = String(byDay.length);
    byId('peak').textContent = peak ? formatCurrency(peak[1].cents) : '—';
    byId('peak-date').textContent = peak ? 'Em ' + readableDate(peak[0]).slice(0, 5) : '';
    byId('no-days').hidden = byDay.length > 0;
    byId('no-categories').hidden = byCategory.length > 0;
    renderBars(byId('by-day'), byDay, (day) => readableDate(day).slice(0, 5), 'day', openGroups);
    renderBars(byId('by-category'), byCategory, (category) => category, 'category', openGroups);
  }

  function show(focus) {
    month = currentSummaryMonth();
    renderStats();
    if (focus) byId('title').focus();
  }

  function moveMonth(distance) {
    month = distance === 0 ? currentMonth() : offsetMonth(distance) ?? month;
    renderStats();
  }

  previous.addEventListener('click', () => moveMonth(-1));
  next.addEventListener('click', () => moveMonth(1));
  byId('current').addEventListener('click', () => moveMonth(0));
  source.addEventListener('change', () => renderStats());
  return { show };
}

function createRecurringSection() {
  const key = STORAGE_KEY + '-recorrencias-v1';
  const el = (name) => document.getElementById('recurring-' + name);
  const panel = el('panel');
  const form = el('form');
  const categorySelect = el('category');
  const shareSelect = el('share-recipient');
  const list = el('list');
  const monthSelect = el('month');
  const status = el('status');
  const open = el('open');
  let failed = false;
  let editingBill = null;
  let bills = readBills();

  function readBills() {
    try {
      const data = JSON.parse(demoStorage.getItem(key) ?? '[]');
      if (!Array.isArray(data) || !data.every(validBill) ||
          new Set(data.map((bill) => bill.id)).size !== data.length) throw new Error('Contas recorrentes inválidas');
      return data;
    } catch {
      failed = true;
      return [];
    }
  }

  function validBill(bill) {
    return bill && typeof bill.id === 'string' && typeof bill.name === 'string' && Boolean(bill.name.trim()) &&
      bill.name.length <= 80 && Number.isSafeInteger(bill.cents) && bill.cents > 0 &&
      (bill.sharedWith === undefined || (typeof bill.sharedWith === 'string' && Boolean(bill.sharedWith) && bill.cents >= 2)) &&
      Number.isInteger(bill.day) && bill.day >= 1 && bill.day <= 31 &&
      typeof bill.startMonth === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(bill.startMonth);
  }

  function persist(next) {
    if (failed) return false;
    try {
      demoStorage.setItem(key, JSON.stringify(next));
      bills = next;
      return true;
    } catch {
      return false;
    }
  }

  function node(tag, value, cls) {
    const element = document.createElement(tag);
    if (value !== undefined) element.textContent = value;
    if (cls) element.className = cls;
    return element;
  }

  function option(value, label) {
    const item = node('option', label);
    item.value = value;
    return item;
  }

  function button(label, onclick, cls) {
    const item = node('button', label, cls);
    item.type = 'button';
    item.addEventListener('click', onclick);
    return item;
  }

  function monthOptions() {
    const selected = monthSelect.value;
    const [year, month] = formatLocalDate().split('-').map(Number);
    const dates = [new Date(year, month - 1, 1), new Date(year, month, 1)];
    const options = dates.map((date) => option(formatLocalDate(date).slice(0, 7), monthFormatter.format(date)));
    monthSelect.replaceChildren(...options);
    monthSelect.value = options.some((item) => item.value === selected) ? selected : options[0].value;
  }

  function dueDate(month, day) {
    const [year, index] = month.split('-').map(Number);
    return month + '-' + String(Math.min(day, new Date(year, index, 0).getDate())).padStart(2, '0');
  }

  function matchPayment(entries, bill, month) {
    return entries.find((item) => item.recurrenceId === bill.id && item.recurrenceMonth === month);
  }

  function pay(bill, month) {
    const today = formatLocalDate();
    const latest = loadExpenses();
    if (storageLoadFailed) {
      status.textContent = 'Não foi possível carregar seus lançamentos. Nenhum pagamento foi registrado.';
      return;
    }
    if (matchPayment(latest, bill, month)) {
      expenses = latest;
      render();
      draw();
      status.textContent = 'O pagamento deste mês já foi registrado.';
      return;
    }
    if (bill.sharedWith && !(window.organizerDemoRecipients ?? []).some((account) => account.id === bill.sharedWith)) {
      status.textContent = 'A outra conta não está disponível para compartilhar este pagamento.';
      return;
    }
    const choice = categoryForMovement({ ...bill, type: 'expense' });
    const entry = {
      id: createId(), type: 'expense', desc: bill.name, cents: bill.cents, date: today,
      category: choice || null, categoryId: bill.categoryId, usesCategoryName: false,
      recurrenceId: bill.id, recurrenceMonth: month,
    };
    if (!saveExpenses([applyExpenseShare(entry, bill.sharedWith), ...latest])) {
      status.textContent = 'Não foi possível registrar o pagamento.';
      return;
    }
    render();
    draw();
    status.textContent = 'Pagamento registrado no histórico em ' + readableDate(today) + '.';
    monthSelect.focus();
  }

  function stop(bill) {
    if (!confirm('Parar de prever “' + bill.name + '”? Os pagamentos já lançados não serão apagados.')) return;
    if (!persist(bills.filter((item) => item.id !== bill.id))) {
      status.textContent = 'Não foi possível remover a conta recorrente.';
      return;
    }
    if (editingBill?.id === bill.id) toggleForm(false);
    draw();
    status.textContent = 'Previsão removida. Os pagamentos no histórico foram mantidos.';
    monthSelect.focus();
  }

  function billRow(bill, month, paid, overdue = false) {
    const row = node('li', undefined, 'recurring-row');
    const caption = paid ? 'Paga em ' + readableDate(paid.date) :
      (overdue ? 'Venceu em ' : 'Prevista para ') + readableDate(dueDate(month, bill.day));
    const actions = node('div', undefined, 'recurring-actions');
    if (!paid && !storageLoadFailed) actions.append(button('Confirmar pagamento', () => pay(bill, month), 'secondary-button'));
    if (!overdue) {
      actions.append(button('Editar conta', () => toggleForm(true, bill), 'secondary-button'),
        button('Parar recorrência', () => stop(bill), 'recurring-stop'));
    }
    const total = paid ? (paid.sharedTotalCents ?? paid.cents) : bill.cents;
    const shared = paid ? paid.sharedWith : bill.sharedWith;
    row.append(node('strong', bill.name + ' · ' + formatCurrency(total)), node('p', caption, 'hint'));
    if (shared) {
      const ownCents = paid ? paid.cents : Math.ceil(bill.cents / 2);
      row.append(node('p', 'Compartilhado · Sua parte: ' + formatCurrency(ownCents), 'hint'));
    }
    row.append(actions);
    return row;
  }

  function draw() {
    list.replaceChildren();
    const month = monthSelect.value;
    const ordered = [...bills].sort((a, b) => a.day - b.day || a.name.localeCompare(b.name, 'pt-BR'));
    let pending = 0;
    for (const bill of ordered.filter((item) => item.startMonth <= month)) {
      const paid = matchPayment(expenses, bill, month);
      if (!paid) pending += bill.cents;
      list.append(billRow(bill, month, paid));
    }
    el('total').textContent = failed || storageLoadFailed ? '' : 'Total previsto a pagar: ' + formatCurrency(pending);
    if (!list.children.length && !failed) list.append(node('li', 'Nenhuma conta recorrente neste mês.', 'hint'));

    const lateList = el('late-list');
    lateList.replaceChildren();
    const [year, number] = formatLocalDate().split('-').map(Number);
    const previous = formatLocalDate(new Date(year, number - 2, 1)).slice(0, 7);
    const current = formatLocalDate().slice(0, 7);
    if (month === current && !failed && !storageLoadFailed) {
      for (const bill of ordered) {
        if (bill.startMonth <= previous && !matchPayment(expenses, bill, previous)) {
          lateList.append(billRow(bill, previous, null, true));
        }
      }
    }
    el('late').hidden = lateList.children.length === 0;
  }

  function toggleForm(show, bill = null) {
    editingBill = show ? bill : null;
    form.hidden = !show;
    open.setAttribute('aria-expanded', String(show));
    if (show) {
      categorySelect.replaceChildren(option('', 'Sem classificação'), ...categoriesFor('expense').map((item) => option(item.id, categoryPath(item, 'expense'))));
      form.reset();
      categorySelect.value = bill?.categoryId ?? '';
      renderShareRecipients(shareSelect, bill?.sharedWith);
      if (bill) {
        el('name').value = bill.name;
        el('amount').value = (bill.cents / 100).toFixed(2).replace('.', ',');
        el('day').value = bill.day;
      }
      el('share-field').hidden = shareSelect.options.length < 2;
      el('name').focus();
    } else {
      open.focus();
    }
  }

  open.addEventListener('click', () => toggleForm(form.hidden));
  el('cancel').addEventListener('click', () => toggleForm(false));
  monthSelect.addEventListener('change', draw);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const category = categoriesFor('expense').find((item) => item.id === categorySelect.value);
    const bill = {
      id: editingBill?.id ?? createId(), name: el('name').value.trim(), cents: parseAmountInCents(el('amount').value),
      day: Number(el('day').value), startMonth: editingBill?.startMonth ?? formatLocalDate().slice(0, 7),
      category: category?.name ?? null, categoryId: category?.id ?? null,
    };
    if (shareSelect.value) bill.sharedWith = shareSelect.value;
    if (bill.sharedWith && Number.isSafeInteger(bill.cents) && bill.cents < 2) {
      status.textContent = 'Use pelo menos R$ 0,02 para dividir a conta.';
      el('amount').focus();
      return;
    }
    if (!validBill(bill)) {
      status.textContent = 'Informe nome, valor positivo e dia entre 1 e 31.';
      return;
    }
    const editing = Boolean(editingBill);
    const next = editing ? bills.map((item) => item.id === bill.id ? bill : item) : [...bills, bill];
    if (!persist(next)) {
      status.textContent = 'Não foi possível salvar a conta mensal.';
      return;
    }
    form.reset();
    toggleForm(false);
    draw();
    status.textContent = editing ? 'Conta recorrente atualizada.' :
      'Conta cadastrada. Ela ainda não foi registrada como despesa.';
  });

  function show(focus) {
    monthOptions();
    draw();
    status.textContent = failed || storageLoadFailed
      ? 'Não foi possível carregar todos os dados. Nenhum pagamento será alterado.' : '';
    if (focus) el('title').focus();
  }

  return { panel, show };
}


const recurringSection = createRecurringSection();
function createStatementImport() {
  const byId = (id) => document.getElementById('statement-' + id);
  const panel = byId('panel');
  const open = byId('open');
  const file = byId('file');
  const notice = byId('status');
  const list = byId('list');
  const save = byId('save');
  let version = 0;
  let parsed = null;
  let choices = [];
  const rulesKey = STORAGE_KEY + '-regras-extrato';

  function readRules() {
    const saved = JSON.parse(demoStorage.getItem(rulesKey) ?? '[]');
    if (!Array.isArray(saved) || saved.some((rule) => !Array.isArray(rule) ||
      typeof rule[0] !== 'string' || typeof rule[1] !== 'string')) {
      throw Error('Regras de extrato inválidas.');
    }
    return new Map(saved);
  }

  function ruleKey(tx) {
    const name = fold(tx.name).replace(/(?:[\s#*]+\d{4,})+$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
    if (!name || /^(?:pix|ted|doc|transferencia|compra|debito|credito)(?: (?:pix|ted|doc|enviado|recebido|realizada|realizado|no|de|em|cartao|debito|credito|\d+))*$/.test(name)) return '';
    return tx.type + ':' + name;
  }

  const fold = foldImportText;

  function tokenize(text, delimiter) {
    const rows = [];
    let row = [];
    let value = '';
    let quote = false;
    let closed = false;
    const cell = () => { row.push(value.trim()); value = ''; closed = false; };
    const line = () => {
      cell();
      if (row.some(Boolean)) rows.push(row);
      row = [];
      if (rows.length > 1001) throw Error('Use um CSV com até 1.000 lançamentos.');
    };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch !== '"') value += ch;
        else if (text[i + 1] === '"') { value += ch; i++; }
        else { quote = false; closed = true; }
      } else if (ch === delimiter) {
        cell();
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        line();
      } else if (closed) {
        if (ch !== ' ' && ch !== '\t') throw Error('O arquivo tem aspas fora do padrão CSV.');
      } else if (ch === '"') {
        if (value.trim()) throw Error('O arquivo tem aspas fora do padrão CSV.');
        value = '';
        quote = true;
      } else {
        value += ch;
      }
    }
    if (quote) throw Error('O arquivo tem aspas incompletas.');
    line();
    return rows;
  }

  function parseAmount(text, ofx) {
    let value = text.trim().replace(/\u2212/g, '-').replace(/\s+/g, '');
    value = value.replace(/^([+-]?)R\$/i, '$1');
    const accountingDebit = /^\([^()]+\)$/.test(value);
    if (accountingDebit) value = '-' + value.slice(1, -1).replace(/^R\$/i, '');
    // Agrupamentos só são removidos quando o separador decimal é explícito.
    if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(value)) value = value.replace(/\./g, '');
    else if (/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/.test(value)) value = value.replace(/,/g, '');
    if (!ofx && /^[+-]?\d+[.,]\d{3,}$/.test(value)) return null;
    const parts = /^([+-]?)(\d{1,8})(?:[.,](\d{1,2})0*)?$/.exec(value);
    if (!parts) return null;
    const cents = Number(parts[2]) * CENTS_PER_REAL + Number((parts[3] ?? '').padEnd(2, '0'));
    return parts[1] === '-' ? -cents : cents;
  }

  function normalizedDate(value) {
    const date = value.replace(/^(\d{2})[\/-](\d{2})[\/-](\d{4})$/, '$3-$2-$1');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000-')) return null;
    const check = new Date(date + 'T12:00:00Z');
    return !Number.isNaN(check.getTime()) && check.toISOString().slice(0, 10) === date ? date : null;
  }

  function transaction(date, amount, id, description, ofx = false) {
    return { date: normalizedDate(date), amount: parseAmount(amount, ofx),
      bankId: id.trim(), name: description.trim().replace(/\s+/g, ' ') };
  }

  function parseStatementCsv(text) {
    const content = text.replace(/^\uFEFF/, '').trim();
    const header = content.split(/\r\n|\n|\r/, 1)[0];
    const aliases = { date: ['data','date'], amount: ['valor','amount'],
      id: ['identificador','id','fitid','identifier'], name: ['descricao','description','historico'] };
    for (const delimiter of [',', ';', '\t']) {
      const columnNames = header.split(delimiter).map((name) => fold(name.replace(/^\s*"|"\s*$/g, '')));
      const indexes = Object.fromEntries(Object.entries(aliases).map(([field, names]) =>
        [field, columnNames.findIndex((name) => names.includes(name))]));
      if (Object.values(indexes).includes(-1)) continue;
      return tokenize(content, delimiter).slice(1).map((row) => {
        if (row.length !== columnNames.length) return null;
        return transaction(row[indexes.date], row[indexes.amount], row[indexes.id], row[indexes.name]);
      });
    }
    throw Error('Escolha o CSV do extrato da conta: Data, Valor, Identificador e Descrição.');
  }

  function parseStatementOfx(text) {
    if (!/<OFX(?:\s|>)/i.test(text) || /<CCSTMTRS(?:\s|>)/i.test(text)) {
      throw Error('Esse OFX não é um extrato de conta bancária.');
    }
    const sections = [...text.matchAll(/<BANKTRANLIST>([\s\S]*?)<\/BANKTRANLIST>/gi)];
    if (sections.length !== 1) throw Error('O OFX deve trazer o extrato de uma conta por arquivo.');
    const value = (part, tag) => part.match(new RegExp('<' + tag + '>\\s*([^<\\r\\n]+)', 'i'))?.[1].trim() ?? '';
    const currency = value(text, 'CURDEF');
    if (currency && currency.toUpperCase() !== 'BRL') throw Error('O extrato deve estar em reais.');
    const entity = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    const decode = (name) => name.replace(/&(amp|lt|gt|quot|apos);/g, (_, code) => entity[code]);
    const blocks = [...sections[0][1].matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|$)/gi)];
    if (blocks.length > 1000) throw Error('Use um extrato com até 1.000 lançamentos.');
    return blocks.map(([, part]) => {
      const date = value(part, 'DTPOSTED').slice(0, 8).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
      const description = value(part, 'MEMO') || value(part, 'NAME');
      return transaction(date, value(part, 'TRNAMT'), value(part, 'FITID'), decode(description), true);
    });
  }

  function isCardDebit(tx) {
    if (tx.type !== 'expense') return false;
    const description = fold(tx.name);
    return tx.invoicePayment || /\bcartao (?:de )?credito\b/.test(description) ||
      /^(?:pgto|pgt|pag)\.? (?:d[aeo] )?(?:fatura|cartao)\b/.test(description) ||
      /^(?:antecipacao|adiantamento) (?:d[aeo] )?fatura\b/.test(description);
  }

  function riskOfDuplicate(tx) {
    const bankText = fold(tx.name);
    if (/^(?:aplicacao (?:rdb|em rdb)|resgate (?:rdb|de rdb))\b/.test(bankText)) {
      return 'Confira se é uma movimentação entre seus saldos.';
    }
    const match = expenses.some((item) => !item.bankId && item.date === tx.date && (isIncome(item) ? 'income' : 'expense') === tx.type && item.cents === tx.cents);
    return match ? 'Pode já estar no histórico. Confira antes de marcar.' : '';
  }

  function updateTotal() {
    const picked = choices.filter(({ box }) => box.checked);
    const totals = { income: 0, expense: 0, payment: 0 };
    for (const { tx } of picked) totals[tx.invoicePayment ? 'payment' : tx.type] += tx.cents;
    byId('total').textContent = picked.length + ' selecionadas · Entradas ' + formatCurrency(totals.income) +
      ' · Despesas ' + formatCurrency(totals.expense) + ' · Pagamentos de fatura ' + formatCurrency(totals.payment);
    save.disabled = storageLoadFailed || picked.length === 0;
  }

  function draw() {
    list.replaceChildren();
    choices = [];
    byId('preview').hidden = !parsed;
    save.disabled = true;
    if (!parsed) return;
    let rules = new Map();
    try { rules = readRules(); } catch { /* A classificação manual continua disponível. */ }
    const seen = new Set(expenses.map((item) => item.bankId).filter(Boolean));
    const skipped = { invalid: 0, duplicate: 0, review: 0 };
    for (const row of parsed) {
      if (!row || !row.date || !row.amount || !row.bankId || row.bankId.length > 200 || !row.name) {
        skipped.invalid++;
        continue;
      }
      if (seen.has(row.bankId)) { skipped.duplicate++; continue; }
      seen.add(row.bankId);
      const tx = { ...row, desc: row.name, type: row.amount > 0 ? 'income' : 'expense', cents: Math.abs(row.amount) };
      tx.invoicePayment = isInvoicePayment(tx);
      const flag = isCardDebit(tx) ? 'Cartão de crédito · desmarcado por padrão.' : riskOfDuplicate(tx);
      if (flag) skipped.review++;
      const li = document.createElement('li');
      const label = document.createElement('label');
      const box = document.createElement('input');
      const info = document.createElement('span');
      const title = document.createElement('strong');
      const meta = document.createElement('small');
      const amount = document.createElement('strong');
      box.type = 'checkbox';
      box.checked = !flag;
      title.textContent = tx.name;
      amount.className = tx.type === 'income' ? 'value value-income' : 'value';
      amount.textContent = (tx.type === 'income' ? '+ ' : '− ') + formatCurrency(tx.cents);
      info.append(title, meta);
      label.append(box, info, amount);
      const controls = document.createElement('div');
      controls.className = 'statement-category';
      const typeLabel = tx.invoicePayment ? 'Pagamento de fatura' : tx.type === 'income' ? 'Entrada' : 'Despesa';
      meta.textContent = readableDate(tx.date) + ' · ' + typeLabel + (flag ? ' · ' + flag : '');
      const key = flag ? '' : ruleKey(tx);
      const active = categoriesFor(tx.type);
      const savedId = rules.get(key);
      const suggested = active.find((item) => item.id === savedId);
      const category = importClassification(tx.type, suggested?.id, tx.name);
      const hint = document.createElement('small');
      const rememberLabel = document.createElement('label');
      const remember = document.createElement('input');
      remember.type = 'checkbox';
      rememberLabel.append(remember, 'Usar nas próximas importações');
      const updateCategory = () => {
        hint.textContent = !category.value ? 'Classificação a revisar' :
          category.value === suggested?.id ? 'Classificação lembrada' : '';
        rememberLabel.hidden = !key || !category.value || category.value === suggested?.id;
        if (rememberLabel.hidden) remember.checked = false;
      };
      category.element.addEventListener('change', updateCategory);
      updateCategory();
      controls.append(category.element, hint, rememberLabel);
      li.append(label, controls);
      list.append(li);
      choices.push({ tx, box, category, remember, key });
    }
    choices.sort((left, right) => Number(Boolean(left.category.value)) - Number(Boolean(right.category.value)));
    for (const { box, category } of choices) {
      list.append(category.element.closest('li'));
      box.addEventListener('change', updateTotal);
    }
    notice.textContent = [
      choices.length ? choices.length + ' movimentações novas' : 'Nenhuma movimentação nova',
      skipped.duplicate ? skipped.duplicate + ' repetidas ou já importadas' : '',
      skipped.invalid ? skipped.invalid + ' inválidas ou zeradas ignoradas' : '',
      skipped.review ? skipped.review + ' desmarcadas para revisão' : '',
    ].filter(Boolean).join(' · ') + '.';
    updateTotal();
  }

  function readText(text, ofx = false) {
    try { parsed = ofx ? parseStatementOfx(text) : parseStatementCsv(text); draw(); }
    catch (error) { parsed = null; draw(); notice.textContent = error.message; }
  }

  function close() {
    version++;
    panel.hidden = true;
    open.setAttribute('aria-expanded', 'false');
    file.value = '';
    parsed = null;
    notice.textContent = '';
    draw();
  }

  open.addEventListener('click', () => {
    if (!panel.hidden) { close(); open.focus(); return; }
    panel.hidden = false;
    open.setAttribute('aria-expanded', 'true');
    file.focus();
  });
  byId('cancel').addEventListener('click', () => { close(); open.focus(); });
  file.addEventListener('change', async () => {
    const token = ++version;
    const selected = file.files?.[0];
    parsed = null;
    notice.textContent = '';
    draw();
    if (!selected) return;
    if (!/\.(csv|ofx)$/i.test(selected.name) || selected.size > 1024 * 1024) {
      notice.textContent = 'Escolha um arquivo CSV ou OFX de até 1 MB.';
      return;
    }
    notice.textContent = 'Lendo extrato…';
    try {
      let text = await selected.text();
      if (text.includes('\uFFFD') && typeof selected.arrayBuffer === 'function') {
        text = new TextDecoder('windows-1252').decode(await selected.arrayBuffer());
      }
      if (token === version) readText(text, /\.ofx$/i.test(selected.name));
    } catch {
      if (token === version) notice.textContent = 'Não foi possível abrir o arquivo neste navegador.';
    }
  });
  byId('example').addEventListener('click', () => {
    version++;
    file.value = '';
    const month = formatLocalDate().slice(0, 7);
    readText('Data,Valor,Identificador,Descrição\n' + month + '-02,-35.40,exemplo-despesa,"Mercado, fictício"\n' +
      month + '-03,150.00,exemplo-entrada,Pix fictício recebido\n' + month + '-05,-70.00,exemplo-fatura,Pagamento de fatura');
  });
  byId('form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (storageLoadFailed) { notice.textContent = 'O histórico não pôde ser carregado. Nada foi importado.'; return; }
    const latest = loadExpenses();
    if (storageLoadFailed) { notice.textContent = 'O histórico não pôde ser carregado. Nada foi importado.'; return; }
    const existing = new Set(latest.map((item) => item.bankId).filter(Boolean));
    const selected = choices.filter(({ box, tx }) => box.checked && !existing.has(tx.bankId));
    const learned = new Map();
    const added = selected.map(({ tx, category, remember, key }) => {
      const chosen = categoriesFor(tx.type).find((item) => item.id === category.value);
      if (chosen && remember.checked && key) {
        learned.set(key, !learned.has(key) || learned.get(key) === chosen.id ? chosen.id : null);
      }
      return {
        id: createId(), bankId: tx.bankId, type: tx.type, date: tx.date, cents: tx.cents,
        desc: tx.name.slice(0, 240), category: chosen?.name ?? null,
        categoryId: chosen?.id ?? null, usesCategoryName: false,
        ...(tx.type === 'expense' ? { invoicePayment: tx.invoicePayment } : {}),
      };
    });
    if (!added.length) {
      expenses = latest;
      render();
      draw();
      return;
    }
    if (!saveExpenses([...added, ...latest])) {
      notice.textContent = 'Não foi possível salvar as movimentações.';
      return;
    }
    let rulesFailed = false;
    if (learned.size) {
      try {
        const rules = readRules();
        for (const [key, id] of learned) {
          if (id) rules.set(key, id);
          else rules.delete(key);
        }
        demoStorage.setItem(rulesKey, JSON.stringify([...rules]));
      } catch {
        rulesFailed = true;
      }
    }
    const latestMonth = added.reduce((month, item) => item.date.slice(0, 7) > month ? item.date.slice(0, 7) : month, '');
    chooseSummaryMonth(latestMonth);
    movementFilter.value = 'all';
    render();
    close();
    const income = added.filter(isIncome).reduce((sum, item) => sum + item.cents, 0);
    const expense = added.filter((item) => !isIncome(item) && !isInvoicePayment(item)).reduce((sum, item) => sum + item.cents, 0);
    const payments = added.filter(isInvoicePayment).reduce((sum, item) => sum + item.cents, 0);
    statusMessage.textContent = 'Extrato importado: ' + added.length + ' movimentações. Entradas importadas: ' +
      formatCurrency(income) + '. Despesas importadas: ' + formatCurrency(expense) +
      '. Pagamentos de fatura: ' + formatCurrency(payments) +
      '. O resumo mostra ' + monthLabel.textContent + '.' +
      (rulesFailed ? ' Não foi possível salvar as regras de classificação.' : '');
    open.focus();
  });

  return { close };

}

const statementImport = createStatementImport();
const recordDetails = createRecordDetails();
const creditSection = createCreditSection();
const statisticsSection = createStatisticsSection();
creditSection.setup();

expenses = loadExpenses();
const clearMovements = document.createElement('button');
clearMovements.type = 'button';
clearMovements.className = 'secondary-button';
clearMovements.textContent = 'Excluir todos os lançamentos da conta';
document.getElementById('statement-open').after(clearMovements);
clearMovements.addEventListener('click', () => {
  if (!window.confirm('Excluir todos os lançamentos da conta neste navegador? As categorias, regras e compras de cartão serão mantidas. Esta ação não pode ser desfeita.')) return;
  loadExpenses();
  if (!saveExpenses([])) return;
  statementImport.close();
  render();
  statusMessage.textContent = 'Lançamentos da conta excluídos. Você já pode importar o extrato novamente.';
});
newCategoryType.addEventListener('change', () => fillParentOptions(newCategoryParent, newCategoryType.value, newCategoryDepth));
dateInput.value = formatLocalDate();
incomeButton.addEventListener('click', () => openMovementForm('income'));
expenseButton.addEventListener('click', () => openMovementForm('expense'));
expenseForm.addEventListener('submit', handleExpenseSubmit);
cancelButton.addEventListener('click', () => {
  closeMovementForm();
  statusMessage.textContent = '';
});
movementFilter.addEventListener('change', renderExpenseList);
previousSummaryMonth.addEventListener('click', () => shiftSummaryMonth(-1));
nextSummaryMonth.addEventListener('click', () => shiftSummaryMonth(1));
resetSummaryMonth.addEventListener('click', () => { chooseSummaryMonth(null); render(); nextSummaryMonth.focus(); });
setupMenu();
render();
renderPage();


window.addEventListener('organizer-shared-updated', () => {
  expenses = loadExpenses();
  render();
});
