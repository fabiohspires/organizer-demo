'use strict';

function startDemo(onLoad) {
  const script = document.createElement('script');
  script.src = './script.js?v=conciliacao-1';
  script.addEventListener('load', onLoad, { once: true });
  script.addEventListener('error', () => {
    document.getElementById('demo-cloud-status').textContent = 'Falha ao abrir o Organizer. Recarregue a página.';
  }, { once: true });
  document.body.append(script);
}

startCloudDemo();

async function startCloudDemo() {
  const endpoints = window.organizerDemoDatabase;
  const app = document.querySelector('main');
  const panel = document.querySelector('#demo-cloud-panel');
  const status = document.querySelector('#demo-cloud-status');
  const storageKeys = [
    '', '-categorias', '-cartoes-v1', '-recorrencias-v1', '-limites-v1', '-regras-extrato',
  ].map((suffix) => 'organizer-demo-gastos-v1' + suffix);
  const data = new Map();
  let account;
  let refreshing;
  let updatingProfile = false;
  const accountKey = 'organizer-demo-auth-v1';
  const lastLoginEmailKey = 'organizer-demo-last-login-email-v1';
  const loginForm = document.querySelector('#demo-login-form');
  const resetForm = document.querySelector('#demo-reset-form');
  const logout = document.querySelector('#demo-logout');
  const menuInitial = document.querySelector('#demo-menu-initial');
  let revision = 0;
  let generation = 0;
  let savedGeneration = 0;
  let saveTimer;
  let saving;
  let retryDelay = 1000;
  let conflict = false;

  async function authenticate(grant, body) {
    const response = await fetch(endpoints.url + '/auth/v1/token?grant_type=' + grant, {
      method: 'POST',
      headers: { apikey: endpoints.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Não foi possível entrar.');
    account = await response.json();
    sessionStorage.setItem(accountKey, JSON.stringify(account));
  }

  async function authorizedHeaders() {
    if (account.expires_at <= Date.now() / 1000 + 30) {
      refreshing ??= authenticate('refresh_token', { refresh_token: account.refresh_token })
        .finally(() => { refreshing = undefined; });
      await refreshing;
    }
    return { apikey: endpoints.key, 'Content-Type': 'application/json', Authorization: 'Bearer ' + account.access_token };
  }

  async function request(operation, body) {
    const response = await fetch(endpoints.url + '/rest/v1/rpc/organizer_demo_account_' + operation, {
      method: 'POST',
      headers: await authorizedHeaders(),
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    if (!response.ok) {
      const error = new Error('A solicitação da demo falhou.');
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  async function requestUser(changes, headers) {
    const response = await fetch(endpoints.url + '/auth/v1/user', {
      method: changes ? 'PUT' : 'GET',
      headers,
      body: changes ? JSON.stringify(changes) : undefined,
      cache: 'no-store',
    });
    return response;
  }

  async function fetchUser(changes) {
    const response = await requestUser(changes, await authorizedHeaders());
    if (!response.ok) throw new Error('A atualização da conta falhou.');
    account.user = await response.json();
    sessionStorage.setItem(accountKey, JSON.stringify(account));
  }

  function setupLogin() {
    const email = document.querySelector('#demo-login-email');
    const password = document.querySelector('#demo-login-password');
    const toggle = document.querySelector('#demo-toggle-password');
    const [showIcon, hideIcon] = toggle.querySelectorAll('svg');
    const submit = document.querySelector('#demo-login-submit');
    const recover = document.querySelector('#demo-recover-password');

    try {
      if (!email.value) email.value = localStorage.getItem(lastLoginEmailKey) ?? '';
    } catch {
      // Login still works when browser storage is unavailable.
    }

    function showPassword(visible) {
      password.type = visible ? 'text' : 'password';
      toggle.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
      showIcon.toggleAttribute('hidden', visible);
      hideIcon.toggleAttribute('hidden', !visible);
    }

    function setBusy(busy) {
      submit.disabled = busy;
      recover.disabled = busy;
    }

    toggle.addEventListener('click', () => showPassword(password.type === 'password'));
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      setBusy(true);
      status.textContent = 'Entrando…';
      const loginEmail = email.value.trim();
      try {
        await authenticate('password', { email: loginEmail, password: password.value });
        try {
          localStorage.setItem(lastLoginEmailKey, loginEmail);
        } catch {
          // Browser storage is optional for remembering the address.
        }
        location.reload();
      } catch {
        status.textContent = 'Não foi possível entrar. Confira o e-mail e a senha e tente novamente.';
        setBusy(false);
      } finally {
        password.value = '';
        showPassword(false);
      }
    });

    recover.addEventListener('click', async () => {
      if (recover.disabled || !email.reportValidity()) return;
      setBusy(true);
      status.textContent = 'Solicitando link de recuperação…';
      try {
        const url = new URL(endpoints.url + '/auth/v1/recover');
        url.searchParams.set('redirect_to', new URL('./', location.href).href);
        const response = await fetch(url, {
          method: 'POST',
          headers: { apikey: endpoints.key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.value.trim() }),
        });
        if (!response.ok) throw new Error('A solicitação de recuperação falhou.');
        status.textContent = 'Se houver uma conta com esse e-mail, você receberá um link para redefinir a senha.';
      } catch {
        status.textContent = 'Não foi possível solicitar o link agora. Tente novamente em alguns minutos.';
      } finally {
        setBusy(false);
      }
    });
  }

  function showLogin(message = '') {
    document.body.classList.add('demo-sign-in');
    loginForm.hidden = false;
    status.textContent = message;
  }

  function showPasswordReset(accessToken) {
    const password = document.querySelector('#demo-reset-password');
    const confirmation = document.querySelector('#demo-reset-confirmation');
    const submit = resetForm.querySelector('button[type="submit"]');
    const back = document.querySelector('#demo-reset-back');
    document.body.classList.add('demo-sign-in');
    resetForm.hidden = false;
    password.focus();

    function closeReset(message) {
      accessToken = '';
      resetForm.reset();
      resetForm.hidden = true;
      showLogin(message);
      document.querySelector('#demo-login-email').focus();
    }

    back.addEventListener('click', () => closeReset(''));
    resetForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!accessToken || submit.disabled) return;
      if (password.value !== confirmation.value) {
        status.textContent = 'As novas senhas precisam ser iguais.';
        confirmation.focus();
        return;
      }

      submit.disabled = true;
      back.disabled = true;
      status.textContent = 'Salvando nova senha…';
      try {
        const response = await requestUser({ password: password.value }, {
          apikey: endpoints.key,
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + accessToken,
        });
        if (response.status === 401 || response.status === 403) {
          closeReset('Este link expirou ou é inválido. Solicite um novo link de recuperação.');
          return;
        }
        if (!response.ok) {
          status.textContent = 'Não foi possível usar essa senha. Escolha uma senha diferente e tente novamente.';
          return;
        }
        try {
          sessionStorage.removeItem(accountKey);
        } catch {
          // The reset token is only held in memory.
        }
        closeReset('Senha redefinida. Entre com sua nova senha.');
      } catch {
        status.textContent = 'Não foi possível salvar agora. Confira sua conexão e tente novamente.';
      } finally {
        submit.disabled = false;
        back.disabled = false;
      }
    });
  }

  function showProfile() {
    const user = account.user;
    const name = user.user_metadata?.display_name || user.email.split('@')[0];
    const [firstCharacter] = name.trim() || user.email;
    const initial = firstCharacter.toLocaleUpperCase('pt-BR');
    menuInitial.textContent = initial;
    document.querySelector('#demo-profile-label').textContent = name;
    document.querySelector('#demo-profile-description').textContent = user.email;
    document.querySelector('#demo-profile-name').value = name;
  }

  function profileForm(section, update) {
    const form = document.querySelector('#demo-profile-' + section + '-form');
    const message = document.querySelector(section === 'name'
      ? '#demo-profile-status' : '#demo-profile-' + section + '-status');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (updatingProfile) return;
      const button = form.querySelector('button');
      updatingProfile = true;
      button.disabled = true;
      message.textContent = 'Atualizando…';
      try {
        message.textContent = await update();
      } catch {
        message.textContent = 'Não foi possível atualizar. Confira os dados e tente novamente.';
      } finally {
        button.disabled = false;
        updatingProfile = false;
      }
    });
  }

  function setupProfile() {
    showProfile();
    profileForm('name', async () => {
      const name = document.querySelector('#demo-profile-name').value.trim();
      if (!name) return 'Informe um nome.';
      await fetchUser({ data: { display_name: name } });
      showProfile();
      return 'Nome atualizado.';
    });
    profileForm('email', async () => {
      const field = document.querySelector('#demo-profile-email');
      const email = field.value.trim();
      if (email.toLowerCase() === account.user.email.toLowerCase()) return 'Informe um endereço diferente do atual.';
      await fetchUser({ email });
      field.value = '';
      showProfile();
      return account.user.email === email ? 'E-mail atualizado.' : 'Confirme a troca pelos links enviados pelo Supabase.';
    });
    profileForm('password', async () => {
      const current = document.querySelector('#demo-profile-current-password');
      const password = document.querySelector('#demo-profile-new-password');
      const confirmation = document.querySelector('#demo-profile-confirm-password');
      if (password.value !== confirmation.value) return 'As novas senhas precisam ser iguais.';
      try {
        await authenticate('password', { email: account.user.email, password: current.value });
        await fetchUser({ password: password.value });
        return 'Senha atualizada.';
      } finally {
        current.value = '';
        password.value = '';
        confirmation.value = '';
      }
    });
  }

  panel.hidden = false;
  app.hidden = true;
  const callback = new URLSearchParams(location.hash.slice(1));
  const isRecovery = callback.get('type') === 'recovery';
  const expiredLink = callback.get('error_code') === 'otp_expired';
  if (isRecovery || expiredLink) {
    history.replaceState(history.state, '', location.pathname + location.search);
    setupLogin();
    const accessToken = callback.get('access_token');
    if (isRecovery && accessToken && !callback.has('error')) {
      showPasswordReset(accessToken);
    } else {
      showLogin('Este link expirou ou é inválido. Solicite um novo link de recuperação.');
    }
    return;
  }
  {
    try { account = JSON.parse(sessionStorage.getItem(accountKey)); } catch { account = null; }
    if (!account?.access_token) {
      setupLogin();
      showLogin();
      return;
    }
    logout.hidden = false;
    logout.addEventListener('click', async () => {
      if (updatingProfile || logout.disabled) return;
      logout.disabled = true;
      document.querySelector('#account-menu').open = false;
      try {
        while (savedGeneration !== generation) {
          if (!await flushSave()) return;
        }
        app.inert = true;
        try {
          await fetch(endpoints.url + '/auth/v1/logout?scope=local', {
            method: 'POST', headers: await authorizedHeaders(), signal: AbortSignal.timeout(5000),
          });
        } catch { /* Encerre a sessão local mesmo se o provedor estiver fora do ar. */ }
        sessionStorage.removeItem(accountKey);
        location.reload();
      } finally {
        logout.disabled = false;
      }
    });
  }

  status.textContent = 'Carregando banco de testes…';
  try {
    if (!endpoints?.url || !endpoints?.key) throw new Error('Banco de testes indisponível.');
    await fetchUser();
    const [snapshot, recipients] = await Promise.all([request('load', {}), request('recipients', {})]);
    window.organizerDemoRecipients = recipients;
    data.set('organizer-demo-gastos-v1-shared', JSON.stringify(snapshot?.shared ?? []));
    revision = snapshot?.revision ?? 0;
    for (const key of storageKeys) {
      if (typeof snapshot?.data?.[key] === 'string') data.set(key, snapshot.data[key]);
    }
  } catch {
    sessionStorage.removeItem(accountKey);
    status.textContent = 'Não foi possível carregar a conta. Recarregue a página para entrar novamente.';
    return;
  }

  const recovery = document.getElementById('save-recovery');
  function snapshotData() {
    return Object.fromEntries(storageKeys.filter(key => data.has(key)).map(key => [key, data.get(key)]));
  }

  function stopSaving(message) {
    conflict = true;
    status.textContent = message;
    recovery.hidden = false;
    document.querySelector('#record-dialog').close();
    app.inert = true;
    document.getElementById('download-pending').focus();
  }

  document.getElementById('download-pending').addEventListener('click', () => {
    const copy = { format: 'organizer-pending', version: 1, baseRevision: revision,
      exportedAt: new Date().toISOString(), data: snapshotData() };
    downloadOrganizerFile('organizer-pendencias-' + formatLocalDate() + '.json',
      JSON.stringify(copy, null, 2), 'application/json');
  });
  document.getElementById('reload-account').addEventListener('click', () => {
    if (!confirm('Recarregar a conta e descartar as alterações não salvas desta aba?')) return;
    savedGeneration = generation;
    location.reload();
  });

  window.organizerDemoStorage = {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) {
      if (!storageKeys.includes(key)) {
        data.set(key, value);
        return;
      }
      this.setItems({ [key]: value });
    },
    setItems(changes) {
      this.lastError = '';
      if (conflict) throw new Error('Gravação suspensa.');
      const entries = Object.entries(changes).filter(([key, value]) => data.get(key) !== value);
      if (!entries.length) return;
      // O banco mede snapshot::text. O JSONB acrescenta espaços após os
      // separadores do objeto externo. Os valores internos já são strings.
      const next = { ...snapshotData(), ...changes };
      const fields = Object.entries(next).map(([key, value]) => JSON.stringify(key) + ': ' + JSON.stringify(value));
      const bytes = new TextEncoder().encode('{' + fields.join(', ') + '}').length;
      if (bytes > 262144) {
        this.lastError = 'Limite de 256 KiB da conta excedido em ' + (bytes - 262144) +
          ' bytes. Reduza a seleção ou os dados antes de tentar novamente. Nada foi adicionado.';
        document.getElementById('storage-warning').textContent = this.lastError;
        throw new Error(this.lastError);
      }
      document.getElementById('storage-warning').textContent = '';
      for (const [key, value] of entries) data.set(key, value);
      generation += 1;
      if (!saving) status.textContent = 'Aguardando salvamento automático…';
      scheduleSave();
    },
  };
  window.addEventListener('beforeunload', (event) => {
    if (savedGeneration === generation) return;
    event.preventDefault();
    event.returnValue = '';
  });

  function scheduleSave(delay = 250) {
    if (conflict || saving || saveTimer || savedGeneration === generation) return;
    saveTimer = setTimeout(flushSave, delay);
  }

  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    if (conflict) return Promise.resolve(false);
    if (saving) return saving;
    if (savedGeneration === generation) return Promise.resolve(true);

    const savingGeneration = generation;
    const snapshot = snapshotData();
    status.textContent = 'Salvando automaticamente…';
    saving = (async () => {
      try {
        let next = await request('save', { expected_revision: revision, snapshot });
        if (next === null) {
          const remote = await request('load', {});
          const alreadySaved = remote && storageKeys.every((key) => remote.data[key] === snapshot[key]);
          if (!alreadySaved) {
            stopSaving('Outra aba salvou alterações ou os dados expiraram. As edições estão suspensas.');
            return false;
          }
          next = remote.revision;
        }
        revision = next;
        savedGeneration = savingGeneration;
        retryDelay = 1000;
        status.textContent = savedGeneration === generation
          ? 'Alterações salvas automaticamente.'
          : 'Aguardando salvamento automático…';
        return true;
      } catch (error) {
        if (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) {
          stopSaving('O servidor recusou a gravação. As edições estão suspensas.');
          return false;
        }
        status.textContent = 'O banco está indisponível. Mantenha a página aberta enquanto tentamos salvar novamente.';
        retryDelay = Math.min(retryDelay * 2, 30000);
        return false;
      } finally {
        saving = undefined;
        scheduleSave(savedGeneration < savingGeneration ? retryDelay : 250);
      }
    })();
    return saving;
  }

  window.addEventListener('online', flushSave);

  function setupSettlement() {
    const byId = (name) => document.getElementById('settlement-' + name);
    const month = byId('month');
    const form = byId('form');
    const amount = byId('amount');
    const notice = byId('status');
    const submit = form.querySelector('button');
    const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    let pending = 0;
    let activeRequest;
    let loadVersion = 0;

    let lastResult;
    let edited = false;
    amount.addEventListener('input', () => { edited = true; });

    function display(result, background = false) {
      lastResult = JSON.stringify(result);
      if (!background) edited = false;
      pending = result.incomplete ? 0 : Math.max(0, -result.balance);
      byId('own').textContent = currency.format(result.ownPaid / 100);
      byId('partner-label').textContent = result.partner + ' pagou';
      byId('partner').textContent = currency.format(result.partnerPaid / 100);
      const transfers = result.history.reduce((sum, entry) => sum + (entry.sent ? entry.cents : -entry.cents), 0);
      const expenseBalance = result.balance - transfers;
      byId('own-due').textContent = currency.format((result.ownPaid - expenseBalance) / 100);
      byId('partner-due').textContent = currency.format((result.partnerPaid + expenseBalance) / 100);
      byId('balance').textContent = result.balance < 0
        ? 'Você precisa transferir ' + currency.format(pending / 100) + ' para ' + result.partner + '.'
        : result.balance > 0 ? result.partner + ' precisa transferir ' + currency.format(result.balance / 100) + ' para você.'
          : 'O mês está acertado.';
      if (result.incomplete) {
        for (const field of ['own', 'partner', 'own-due', 'partner-due']) byId(field).textContent = '—';
        byId('balance').textContent = 'Dados do período expirados ou incompletos. Novos acertos estão suspensos. O histórico foi preservado.';
      }
      byId('summary').hidden = false;
      form.hidden = !pending;
      if (!edited) amount.value = pending ? (pending / 100).toFixed(2).replace('.', ',') : '';
      byId('history').hidden = !result.history.length;
      byId('entries').replaceChildren(...result.history.map((entry) => {
        const row = document.createElement('li');
        const day = new Date(entry.date).toLocaleDateString('pt-BR');
        row.textContent = (entry.sent ? 'Enviado' : 'Recebido') + ' · ' + currency.format(entry.cents / 100) + ' · ' + day;
        return row;
      }));
    }

    async function refresh(background = false) {
      if (location.hash !== '#acerto' || !month.value || submit.disabled || conflict) return;
      const version = ++loadVersion;
      if (!background) {
        edited = false;
        lastResult = undefined;
        byId('summary').hidden = form.hidden = byId('history').hidden = true;
        notice.textContent = 'Calculando o acerto…';
      }
      try {
        while (savedGeneration !== generation) {
          if (!await flushSave()) throw new Error('Aguarde o salvamento.');
        }
        const result = await request('settlement', { target_month: month.value });
        if (version !== loadVersion || location.hash !== '#acerto') return;
        if (background && JSON.stringify(result) === lastResult) return;
        display(result, background);
        notice.textContent = background && edited ? 'O saldo mudou. Confira o valor informado antes de registrar.' : '';
      } catch {
        if (version === loadVersion && (!background || !lastResult)) notice.textContent = 'Não foi possível calcular o acerto. Abra a tela novamente após a conexão voltar.';
      }
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled || conflict) return;
      const parts = amount.value.trim().match(/^(\d+)(?:[,.](\d{1,2}))?$/);
      const cents = parts ? Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0')) : 0;
      if (!Number.isSafeInteger(cents) || cents < 1 || cents > pending) {
        notice.textContent = 'Informe um valor positivo até o saldo pendente.';
        return;
      }
      const signature = month.value + '/' + cents;
      if (activeRequest?.signature !== signature) activeRequest = { signature, id: crypto.randomUUID() };
      loadVersion++;
      month.disabled = submit.disabled = true;
      try {
        const result = await request('record_settlement', { target_month: month.value, amount: cents, request_id: activeRequest.id });
        activeRequest = undefined;
        display(result);
        notice.textContent = 'Acerto registrado.';
      } catch {
        notice.textContent = 'Não foi possível confirmar o acerto. Tente novamente com o mesmo valor.';
      } finally {
        month.disabled = submit.disabled = false;
      }
    });
    function showSelectedMonth() {
      if (location.hash !== '#acerto') return;
      month.value = currentSummaryMonth();
      refresh();
    }
    month.addEventListener('change', () => {
      if (!validSummaryMonth(month.value)) {
        month.value = currentSummaryMonth();
        return;
      }
      chooseSummaryMonth(month.value);
      render();
      refresh();
    });
    window.addEventListener('hashchange', showSelectedMonth);
    showSelectedMonth();
    window.addEventListener('organizer-refresh-settlement', () => refresh(true));
  }

  function setupBackup() {
    const button = document.getElementById('export-account-backup');
    const notice = document.getElementById('export-backup-status');
    button.addEventListener('click', async () => {
      button.disabled = true;
      notice.textContent = 'Preparando a cópia da conta…';
      try {
        while (savedGeneration !== generation) {
          if (!await flushSave()) throw new Error('Há alterações pendentes.');
        }
        const { snapshot, settlements } = await request('backup', {});
        const records = Object.fromEntries(Object.entries(snapshot?.data ?? {})
          .map(([key, value]) => [key, JSON.parse(value)]));
        const exportedAt = new Date().toISOString();
        const backup = {
          format: 'organizer-account-backup',
          version: 1,
          exportedAt,
          records,
          revision: snapshot?.revision ?? 0,
          classifications: parseCategoryCatalog(records['organizer-demo-gastos-v1-categorias'] ?? {}),
          sharedReceived: snapshot?.shared ?? [],
          settlements,
        };
        downloadOrganizerFile('organizer-backup-' + formatLocalDate() + '.json',
          JSON.stringify(backup, null, 2), 'application/json');
        notice.textContent = 'Cópia da conta exportada.';
      } catch {
        notice.textContent = 'Não foi possível exportar a cópia completa. Aguarde o salvamento e tente novamente.';
      } finally {
        button.disabled = false;
      }
    });
  }

  setupProfile();
  document.querySelector('.footer-hint').textContent = 'As alterações são salvas automaticamente na conta. Os registros fictícios ficam disponíveis por 30 dias após o último salvamento.';
  status.textContent = revision ? 'Dados de teste carregados do banco.' : 'Banco de testes conectado.';
  startDemo(() => {
    app.hidden = false;
    setupSettlement();
    setupBackup();
  });

  let checkingShared = false;
  async function refreshShared() {
    if (document.hidden || checkingShared || conflict) return;
    if (location.hash === '#acerto') window.dispatchEvent(new Event('organizer-refresh-settlement'));
    checkingShared = true;
    try {
      const snapshot = await request('load', {});
      const key = 'organizer-demo-gastos-v1-shared';
      const incoming = JSON.stringify(snapshot?.shared ?? []);
      if (incoming === data.get(key)) return;
      data.set(key, incoming);
      window.dispatchEvent(new Event('organizer-shared-updated'));
    } catch {
      // The next refresh will retry without changing the current view.
    } finally {
      checkingShared = false;
    }
  }
  document.addEventListener('visibilitychange', refreshShared);
  setInterval(refreshShared, 15000);
}
