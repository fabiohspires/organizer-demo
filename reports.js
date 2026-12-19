'use strict';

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
      status.textContent = demoStorage.lastError || 'Não foi possível salvar os limites na conta.';
      return false;
    }
  }

  function currentLimits() {
    return limits.filter((item) => item.month === month);
  }

  function categoryName(limit) {
    const category = categoryCatalog.expense.find((item) => item.id === limit.categoryId);
    return (category ? categoryPath(category, 'expense') : limit.name) + (category?.archived ? ' (inativa)' : '');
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
    const catalog = categoryCatalog.expense;
    const categories = new Map(catalog.map(item => [item.id, item]));
    for (const record of expenses ?? []) {
      if (!record.categoryId || !record.date.startsWith(month + '-')) continue;
      const path = categoryLineage(categories.get(record.categoryId), catalog);
      for (const { id } of path.length ? path : [{ id: record.categoryId }]) {
        totals.set(id, (totals.get(id) ?? 0) + record.cents);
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
      ? 'Não consegui carregar esses gastos na conta. O total não foi calculado.' : message;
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
  return { show, refresh: () => renderStats({ preserveGroups: true }) };
}
