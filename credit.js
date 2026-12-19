'use strict';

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
  let cachedPayments;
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
        const [, ...lines] = tokenizeCsv(content, separator);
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
        notice.textContent = demoStorage.lastError || 'Não foi possível salvar a importação.';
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
        (payment.statementBankIds === undefined || (Array.isArray(payment.statementBankIds) &&
          payment.statementBankIds.length === payment.statementIds?.length &&
          payment.statementBankIds.every(id => id === null || typeof id === 'string'))) &&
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
      status.textContent = demoStorage.lastError || 'Não foi possível salvar. Seus cartões e compras não foram alterados.';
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
    const reserved = new Map();
    for (const card of cards) {
      for (const [cycle, paid] of Object.entries(card.paidInvoices ?? {})) {
        for (const id of paid.statementIds ?? []) reserved.set(id, card.id + '/' + cycle);
      }
    }
    const available = expenses.filter(isInvoicePayment);
    const entries = [];
    for (const card of cards) {
      for (const [cycle, advances] of Object.entries(card.advances ?? {})) {
        for (const advance of advances) {
          const sameDebit = item => item.date === advance.date && item.cents === advance.cents;
          // Preferir saídas livres. Se a única saída já foi vinculada a este
          // ciclo antes da importação da antecipação, reutilizá-la uma vez.
          let index = available.findIndex(item => sameDebit(item) && !reserved.has(item.id));
          if (index < 0) index = available.findIndex(item => sameDebit(item) && reserved.get(item.id) === card.id + '/' + cycle);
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

  // Os arrays de cartões e lançamentos são substituídos a cada gravação ou recarga.
  function matchingPayments() {
    if (cachedPayments?.cards !== cards || cachedPayments.expenses !== expenses) {
      cachedPayments = { cards, expenses, matches: findPayments() };
    }
    return cachedPayments.matches;
  }

  function findPayments() {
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

  // Antes de remover um débito antigo, guarde a identidade bancária na mesma
  // gravação. Uma reimportação pode então recuperar o ID usado pela quitação.
  function saveWithMovements(changes) {
    const bankIds = new Map(expenses.filter(isInvoicePayment).map(item => [item.id, item.bankId]));
    let upgraded = false;
    const next = cards.map(card => {
      if (!card.paidInvoices) return card;
      const paidInvoices = { ...card.paidInvoices };
      for (const [month, paid] of Object.entries(paidInvoices)) {
        if (!paid.statementIds?.length || paid.statementBankIds) continue;
        const ids = paid.statementIds.map(id => bankIds.get(id) ?? null);
        if (!ids.some(Boolean)) continue;
        paidInvoices[month] = { ...paid, statementBankIds: ids };
        upgraded = true;
      }
      return { ...card, paidInvoices };
    });
    if (upgraded) changes[storageKey] = JSON.stringify(next);
    if (demoStorage.setItems) demoStorage.setItems(changes);
    else for (const [key, value] of Object.entries(changes)) demoStorage.setItem(key, value);
    if (upgraded) {
      cards = next;
      storageSnapshot = changes[storageKey];
    }
  }

  function previousPaymentId(bankId) {
    for (const card of cards) {
      for (const paid of Object.values(card.paidInvoices ?? {})) {
        const index = paid.statementBankIds?.indexOf(bankId) ?? -1;
        if (index >= 0) return paid.statementIds[index];
      }
    }
  }

  // Uma saída já usada como antecipação neste ciclo só pode ser abatida uma vez.
  function remainingPayment(card, cycle, paid) {
    const prepaid = advanceTotal(card, cycle);
    const advances = prepaid && paid.statementIds?.length
      ? new Set(advanceEntries().map(entry => entry.id)) : null;
    let remaining = paid.cents - prepaid;
    for (const id of paid.statementIds ?? []) {
      const debit = expenses.find(item => item.id === id && isInvoicePayment(item));
      if (!debit || debit.date > paid.paidOn) return null;
      if (!advances?.has(id)) remaining -= debit.cents;
    }
    return remaining < 0 ? null : remaining;
  }

  function manualSettlements() {
    if (loadFailed) return null;
    const linked = new Set(matchingPayments().map(({ card, closingMonth }) => card.id + '/' + closingMonth));
    const settlements = [];
    for (const card of cards) {
      for (const [cycle, paid] of Object.entries(card.paidInvoices ?? {})) {
        if (linked.has(card.id + '/' + cycle)) continue;
        if (invoiceTotal(invoiceLines(card, cycle)) !== paid.cents) continue;
        const cents = remainingPayment(card, cycle, paid);
        if (cents !== null) settlements.push({ paidOn: paid.paidOn, cents });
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
    if (payment) return payment.cents === total && remainingPayment(card, month, payment) !== null ? 'paid' : 'review';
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
      !linkedMonths.has(month) && paymentState(card, month, total, null) !== 'paid')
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
      state === 'review' ? 'Confira o valor e os pagamentos vinculados à quitação (' + formatCurrency(payment.cents) + '). Desmarque e confira a fatura.' :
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
      const payment = { cents, paidOn: dateField.value, statementIds,
        statementBankIds: statementIds.map(id => selected.find(item => item.id === id)?.bankId ?? null) };
      if (remainingPayment(card, invoiceMonth, payment) === null) {
        status.textContent = 'Confira as datas e o total dos pagamentos selecionados para esta fatura.';
        return;
      }
      paidInvoices[invoiceMonth] = payment;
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
      empty.textContent = 'Não consegui carregar seus cartões na conta. Nenhum dado foi apagado.';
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
          return demoStorage.lastError || 'Não foi possível salvar a alteração na conta.';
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
          return demoStorage.lastError || 'Não foi possível excluir a compra na conta.';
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
        if (!linked.has(closingMonth) && paymentState(card, closingMonth, invoiceTotal(lines), null) !== 'paid') return [];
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

  return { setup, renderPage, renderDashboard, previousPaymentId, saveWithMovements, monthlyPurchases, linkedInvoices, manualSettlements, accountMovements };
}
