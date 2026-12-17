'use strict';

function startDemo() {
  const script = document.createElement('script');
  script.src = './script.js?v=classificacao-em-etapas-1';
  document.body.append(script);
}

startCloudDemo();

async function startCloudDemo() {
  const endpoints = window.organizerDemoDatabase;
  const app = document.querySelector('main');
  const panel = document.querySelector('#demo-cloud-panel');
  const status = document.querySelector('#demo-cloud-status');
  const save = document.querySelector('#demo-cloud-save');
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
  let busy = false;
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

  function updateButton() {
    save.disabled = busy || conflict || savedGeneration === generation;
  }

  panel.hidden = false;
  app.hidden = true;
  {
    try { account = JSON.parse(sessionStorage.getItem(accountKey)); } catch { account = null; }
    if (!account?.access_token) {
      loginForm.hidden = false;
      status.textContent = 'Entre com sua conta de teste.';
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
    logout.addEventListener('click', () => {
      if (busy || updatingProfile) return;
      if (savedGeneration !== generation && !window.confirm('Sair e perder as alterações ainda sem salvar?')) return;
      savedGeneration = generation;
      sessionStorage.removeItem(accountKey);
      location.reload();
    });
  }

  status.textContent = 'Carregando banco de testes…';
  try {
    if (!endpoints?.url || !endpoints?.key) throw new Error('Banco de testes indisponível.');
    await fetchUser();
    const snapshot = await request('load', {});
    revision = snapshot?.revision ?? 0;
    for (const key of storageKeys) {
      if (typeof snapshot?.data?.[key] === 'string') data.set(key, snapshot.data[key]);
    }
  } catch {
    status.textContent = 'Não foi possível carregar esta conta. Saia e entre novamente com uma das contas de teste.';
    return;
  }

  window.organizerDemoStorage = {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) {
      if (data.get(key) === value) return;
      data.set(key, value);
      if (!storageKeys.includes(key)) return;
      generation += 1;
      if (!busy && !conflict) status.textContent = 'Há alterações de teste a salvar.';
      updateButton();
    },
  };
  window.addEventListener('beforeunload', (event) => {
    if (savedGeneration === generation) return;
    event.preventDefault();
    event.returnValue = '';
  });

  save.hidden = false;
  save.addEventListener('click', async () => {
    if (save.disabled) return;
    const savingGeneration = generation;
    const snapshot = Object.fromEntries(storageKeys.filter((key) => data.has(key)).map((key) => [key, data.get(key)]));
    busy = true;
    status.textContent = 'Salvando no banco de testes…';
    updateButton();
    try {
      const payload = { expected_revision: revision, snapshot };
      const next = await request('save', payload);
      if (next === null) {
        conflict = true;
        status.textContent = 'Outra aba mudou os dados. Confira esta tela antes de recarregar.';
        return;
      }
      revision = next;
      savedGeneration = savingGeneration;
      status.textContent = savedGeneration === generation
        ? 'Dados de teste salvos no banco.'
        : 'Há novas alterações de teste a salvar.';
    } catch {
      status.textContent = 'Falha ao salvar. Os dados seguem nesta tela. Tente novamente.';
    } finally {
      busy = false;
      updateButton();
    }
  });

  setupProfile();
  document.querySelector('.footer-hint').textContent = 'Os registros fictícios ficam na conta por 30 dias após o último salvamento.';
  status.textContent = revision ? 'Dados de teste carregados do banco.' : 'Banco de testes conectado.';
  app.hidden = false;
  startDemo();
}
