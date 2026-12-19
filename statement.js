'use strict';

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
      return tokenizeCsv(content, delimiter).slice(1).map((row) => {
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

  function matchingManual(tx) {
    return expenses.filter(item => !item.bankId && !item.sharedReceived && item.date === tx.date &&
      (isIncome(item) ? 'income' : 'expense') === tx.type && (item.sharedTotalCents ?? item.cents) === tx.cents &&
      isInvoicePayment(item) === tx.invoicePayment);
  }

  function riskOfDuplicate(tx, matches) {
    const bankText = fold(tx.name);
    if (/^(?:aplicacao (?:rdb|em rdb)|resgate (?:rdb|de rdb))\b/.test(bankText)) {
      return 'Confira se é uma movimentação entre seus saldos.';
    }
    return matches.length ? 'Pode já estar no histórico. Confira antes de marcar.' : '';
  }

  function updateTotal() {
    const picked = choices.filter(({ box }) => box.checked);
    const totals = { income: 0, expense: 0, payment: 0 };
    for (const { tx, link } of picked) {
      if (!link?.value) totals[tx.invoicePayment ? 'payment' : tx.type] += tx.cents;
    }
    const linked = picked.filter(({ link }) => link?.value).length;
    byId('total').textContent = picked.length + ' selecionadas · ' + linked + ' vinculadas · Entradas novas ' + formatCurrency(totals.income) +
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
      const matches = matchingManual(tx);
      const flag = isCardDebit(tx) ? 'Cartão de crédito · desmarcado por padrão.' : riskOfDuplicate(tx, matches);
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
      const link = matches.length ? document.createElement('select') : null;
      if (link) {
        link.setAttribute('aria-label', 'Conciliar ' + tx.name);
        link.add(new Option('Importar como novo lançamento', ''));
        matches.forEach(item => link.add(new Option('Vincular a ' + displayDescription(item), item.id)));
        link.addEventListener('change', () => {
          controls.hidden = !!link.value;
          box.checked = true;
          updateTotal();
        });
        li.append(label, link, controls);
      } else {
        li.append(label, controls);
      }
      list.append(li);
      choices.push({ tx, box, category, remember, key, link });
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
    const links = new Map();
    for (const { tx, link } of selected) {
      if (!link?.value) continue;
      if (links.has(link.value) || !matchingManual(tx).some(item => item.id === link.value)) {
        notice.textContent = 'Confira os vínculos. Cada lançamento deve corresponder a uma única linha do extrato.';
        return;
      }
      links.set(link.value, tx);
    }
    const reconciled = latest.map(item => {
      const tx = links.get(item.id);
      return tx ? { ...item, bankId: tx.bankId, bankDescription: tx.name, invoicePayment: tx.invoicePayment } : item;
    });
    const added = selected.filter(({ link }) => !link?.value).map(({ tx, category, remember, key }) => {
      const chosen = categoriesFor(tx.type).find((item) => item.id === category.value);
      if (chosen && remember.checked && key) {
        learned.set(key, !learned.has(key) || learned.get(key) === chosen.id ? chosen.id : null);
      }
      return {
        id: (tx.invoicePayment && creditSection.previousPaymentId(tx.bankId)) || createId(),
        bankId: tx.bankId, type: tx.type, date: tx.date, cents: tx.cents,
        desc: tx.name.slice(0, 240), category: chosen?.name ?? null,
        categoryId: chosen?.id ?? null, usesCategoryName: false,
        ...(tx.type === 'expense' ? { invoicePayment: tx.invoicePayment } : {}),
      };
    });
    if (!selected.length) {
      expenses = latest;
      render();
      draw();
      return;
    }
    const extra = {};
    let rulesFailed = false;
    if (learned.size) {
      try {
        const rules = readRules();
        for (const [key, id] of learned) {
          if (id) rules.set(key, id);
          else rules.delete(key);
        }
        extra[rulesKey] = JSON.stringify([...rules]);
      } catch {
        rulesFailed = true;
      }
    }
    if (!saveExpenses([...added, ...reconciled], extra)) {
      notice.textContent = demoStorage.lastError || 'Não foi possível salvar as movimentações.';
      return;
    }
    const latestMonth = selected.map(({ tx }) => tx).reduce((month, item) => item.date.slice(0, 7) > month ? item.date.slice(0, 7) : month, '');
    chooseSummaryMonth(latestMonth);
    movementFilter.value = 'all';
    render();
    close();
    const income = added.filter(isIncome).reduce((sum, item) => sum + item.cents, 0);
    const expense = added.filter((item) => !isIncome(item) && !isInvoicePayment(item)).reduce((sum, item) => sum + item.cents, 0);
    const payments = added.filter(isInvoicePayment).reduce((sum, item) => sum + item.cents, 0);
    statusMessage.textContent = 'Extrato importado: ' + added.length + ' novas e ' + links.size + ' vinculadas. Entradas importadas: ' +
      formatCurrency(income) + '. Despesas importadas: ' + formatCurrency(expense) +
      '. Pagamentos de fatura: ' + formatCurrency(payments) +
      '. O resumo mostra ' + monthLabel.textContent + '.' +
      (rulesFailed ? ' Não foi possível salvar as regras de classificação.' : '');
    open.focus();
  });

  return { close };

}
