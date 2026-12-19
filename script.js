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

function parseCategoryCatalog(raw) {
  if ([2, 3, 4, 5].includes(raw?.version) && isValidCategoryList(raw.income) && isValidCategoryList(raw.expense)) {
    const catalog = { income: raw.income, expense: raw.expense };
    return raw.version === 5 ? catalog : seedClassification(catalog);
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && !('version' in raw) &&
      ['income', 'expense'].every((type) => !(type in raw) || Array.isArray(raw[type]))) {
    return seedClassification(defaultCategoryCatalog(raw));
  }
  throw new Error('Formato de classificação inválido');
}

function loadCategoryCatalog() {
  try {
    return parseCategoryCatalog(JSON.parse(demoStorage.getItem(CATEGORY_STORAGE_KEY) ?? '{}'));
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
    categoryStatus.textContent = demoStorage.lastError || 'Não foi possível salvar as categorias na conta.';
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
    categoryStatus.textContent = 'Não consegui carregar suas categorias na conta. Nenhuma alteração será salva.';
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
    statusMessage.textContent = 'Não foi possível carregar o histórico da conta.';
    return [];
  }
}

function receivedSharedExpenses() {
  const received = JSON.parse(demoStorage.getItem(STORAGE_KEY + '-shared') ?? '[]');
  return received.filter(isValidSavedExpense);
}

function saveExpenses(nextExpenses, extra = {}) {
  // Não sobrescreva dados que o navegador não conseguiu carregar.
  if (storageLoadFailed) {
    statusMessage.textContent = 'O histórico não foi carregado por completo. Os dados originais foram preservados.';
    return false;
  }

  try {
    const ownExpenses = nextExpenses.filter((expense) => !expense.sharedReceived);
    const changes = { ...extra, [STORAGE_KEY]: JSON.stringify(ownExpenses) };
    creditSection.saveWithMovements(changes);
    expenses = [...ownExpenses, ...receivedSharedExpenses()];
    return true;
  } catch {
    statusMessage.textContent =
      demoStorage.lastError || 'Não foi possível salvar na conta. Seus gastos não foram alterados.';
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
        return demoStorage.lastError || 'Não foi possível salvar a alteração na conta.';
      }
      render();
      statusMessage.textContent = 'Lançamento atualizado.';
      onChange('Lançamento atualizado.');
    },
    remove: () => {
      if (!saveExpenses(expenses.filter((item) => item.id !== expense.id))) {
        return demoStorage.lastError || 'Não foi possível excluir o lançamento na conta.';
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
      status.textContent = demoStorage.lastError || 'Não foi possível registrar o pagamento.';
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
      status.textContent = demoStorage.lastError || 'Não foi possível remover a conta recorrente.';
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
      status.textContent = demoStorage.lastError || 'Não foi possível salvar a conta mensal.';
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
  if (!window.confirm('Excluir os lançamentos próprios desta conta em todos os dispositivos? Os gastos da conta que você compartilhou também desaparecerão para a outra pessoa. As compras do cartão serão mantidas. A exclusão é definitiva. Para baixar um backup antes, cancele e abra Configurações.')) return;
  loadExpenses();
  if (!saveExpenses([])) return;
  statementImport.close();
  render();
  statusMessage.textContent = 'Lançamentos próprios excluídos. Reimporte os pagamentos ou revise as quitações vinculadas.';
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
  if (!statsPanel.hidden) statisticsSection.refresh();
});
