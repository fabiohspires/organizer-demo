'use strict';

function startDemo() {
  const script = document.createElement('script');
  script.src = './script.js?v=editar-compartilhamento-1';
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
  const loginForm = document.querySelector('#demo-login-form');
  const logout = document.querySelector('#demo-logout');
  const accountLabel = document.querySelector('#demo-account');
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
    if (!response.ok) throw new Error('A solicitação da demo falhou.');
    return response.json();
  }

  async function fetchUser(changes) {
    const response = await fetch(endpoints.url + '/auth/v1/user', {
      method: changes ? 'PUT' : 'GET',
      headers: await authorizedHeaders(),
      body: changes ? JSON.stringify(changes) : undefined,
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('A atualização da conta falhou.');
    account.user = await response.json();
    sessionStorage.setItem(accountKey, JSON.stringify(account));
  }

  function showProfile() {
    const user = account.user;
    const name = user.user_metadata?.display_name || user.email.split('@')[0];
    accountLabel.textContent = name;
    document.querySelector('#demo-profile-label').textContent = name;
    document.querySelector('#demo-profile-description').textContent = user.email;
    document.querySelector('#demo-profile-initial').textContent = name[0].toLocaleUpperCase('pt-BR');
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
  {
    try { account = JSON.parse(sessionStorage.getItem(accountKey)); } catch { account = null; }
    if (!account?.access_token) {
      document.body.classList.add('demo-sign-in');
      loginForm.hidden = false;
      status.textContent = '';
      loginForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = loginForm.querySelector('button');
        const password = document.querySelector('#demo-login-password');
        button.disabled = true;
        status.textContent = 'Entrando…';
        try {
          await authenticate('password', {
            email: document.querySelector('#demo-login-email').value.trim(),
            password: password.value,
          });
          location.reload();
        } catch {
          status.textContent = 'Não foi possível entrar. Confira o e-mail e a senha e tente novamente.';
          button.disabled = false;
        } finally {
          password.value = '';
        }
      });
      return;
    }
    accountLabel.hidden = false;
    logout.hidden = false;
    logout.addEventListener('click', async () => {
      if (updatingProfile || logout.disabled) return;
      logout.disabled = true;
      document.querySelector('#account-menu').open = false;
      try {
        while (savedGeneration !== generation) {
          if (!await flushSave()) return;
        }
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

  window.organizerDemoStorage = {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) {
      if (data.get(key) === value) return;
      data.set(key, value);
      if (!storageKeys.includes(key)) return;
      generation += 1;
      if (!saving && !conflict) status.textContent = 'Aguardando salvamento automático…';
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
    const snapshot = Object.fromEntries(storageKeys.filter((key) => data.has(key)).map((key) => [key, data.get(key)]));
    status.textContent = 'Salvando automaticamente…';
    saving = (async () => {
      try {
        let next = await request('save', { expected_revision: revision, snapshot });
        if (next === null) {
          const remote = await request('load', {});
          const alreadySaved = remote && storageKeys.every((key) => remote.data[key] === snapshot[key]);
          if (!alreadySaved) {
            conflict = true;
            status.textContent = 'Outra aba salvou alterações. Revise os dados desta tela antes de recarregar.';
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
      } catch {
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

  setupProfile();
  document.querySelector('.footer-hint').textContent = 'As alterações são salvas automaticamente na conta. Os registros fictícios ficam disponíveis por 30 dias após o último salvamento.';
  status.textContent = revision ? 'Dados de teste carregados do banco.' : 'Banco de testes conectado.';
  app.hidden = false;
  startDemo();

  let checkingShared = false;
  async function refreshShared() {
    if (document.hidden || checkingShared) return;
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
