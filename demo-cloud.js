'use strict';

const demoParameters = new URLSearchParams(location.search);
const demoCloudEnabled = demoParameters.has('banco');
const demoLoginEnabled = demoCloudEnabled && demoParameters.get('sessao') !== 'local';

function startDemo() {
  const script = document.createElement('script');
  script.src = './script.js?v=classificacao-em-etapas-1';
  document.body.append(script);
}

if (demoCloudEnabled) {
  startCloudDemo();
} else {
  startDemo();
}

async function startCloudDemo() {
  const endpoints = window.organizerDemoDatabase;
  const app = document.querySelector('main');
  const panel = document.querySelector('#demo-cloud-panel');
  const status = document.querySelector('#demo-cloud-status');
  const save = document.querySelector('#demo-cloud-save');
  const tokenKey = 'organizer-demo-cloud-session-v1';
  const storageKeys = [
    '', '-categorias', '-cartoes-v1', '-recorrencias-v1', '-limites-v1', '-regras-extrato',
  ].map((suffix) => 'organizer-demo-gastos-v1' + suffix);
  const data = new Map();
  let token;
  let account;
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

  async function request(operation, body) {
    const headers = { apikey: endpoints.key, 'Content-Type': 'application/json' };
    if (demoLoginEnabled) {
      if (account.expires_at <= Date.now() / 1000 + 30) {
        await authenticate('refresh_token', { refresh_token: account.refresh_token });
      }
      headers.Authorization = 'Bearer ' + account.access_token;
      operation = 'account_' + operation;
    }
    const response = await fetch(endpoints.url + '/rest/v1/rpc/organizer_demo_' + operation, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('A solicitação da demo falhou.');
    return response.json();
  }

  function updateButton() {
    save.disabled = busy || conflict || savedGeneration === generation;
  }

  document.querySelector('#demo-cloud-link').hidden = true;
  panel.hidden = false;
  app.hidden = true;
  if (demoLoginEnabled) {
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
    accountLabel.textContent = account.user.email;
    accountLabel.hidden = false;
    logout.hidden = false;
    logout.addEventListener('click', () => {
      if (busy) return;
      if (savedGeneration !== generation && !window.confirm('Sair e perder as alterações ainda sem salvar?')) return;
      savedGeneration = generation;
      sessionStorage.removeItem(accountKey);
      location.reload();
    });
  }

  status.textContent = 'Carregando banco de testes…';
  try {
    if (!endpoints?.url || !endpoints?.key) throw new Error('Banco de testes indisponível.');
    if (!demoLoginEnabled) {
      token = localStorage.getItem(tokenKey);
      if (!/^[a-f0-9]{64}$/.test(token ?? '')) {
        token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
          byte.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(tokenKey, token);
      }
    }
    const snapshot = await request('load', demoLoginEnabled ? {} : { session_key: token });
    revision = snapshot?.revision ?? 0;
    for (const key of storageKeys) {
      if (typeof snapshot?.data?.[key] === 'string') data.set(key, snapshot.data[key]);
    }
  } catch {
    status.textContent = 'Não foi possível abrir o banco de testes. Use Voltar à demo local ou atualize a página.';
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
      if (!demoLoginEnabled) payload.session_key = token;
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

  document.querySelector('.footer-hint').textContent = demoLoginEnabled
    ? 'Os registros fictícios ficam na conta por 30 dias após o último salvamento.'
    : 'Os registros fictícios ficam disponíveis neste navegador por 30 dias após salvar no banco.';
  if (demoLoginEnabled) {
    document.querySelector('#demo-profile-label').textContent = 'Conta de teste';
    document.querySelector('#demo-profile-description').textContent = account.user.email;
  }
  status.textContent = revision ? 'Dados de teste carregados do banco.' : 'Banco de testes conectado.';
  app.hidden = false;
  startDemo();
}
