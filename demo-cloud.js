'use strict';

const demoParameters = new URLSearchParams(location.search);
const demoCloudEnabled = demoParameters.has('banco');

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
  let revision = 0;
  let generation = 0;
  let savedGeneration = 0;
  let busy = false;
  let conflict = false;

  async function request(operation, body) {
    const response = await fetch(endpoints.url + '/rest/v1/rpc/organizer_demo_' + operation, {
      method: 'POST',
      headers: { apikey: endpoints.key, 'Content-Type': 'application/json' },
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
  status.textContent = 'Carregando banco de testes…';
  try {
    if (!endpoints?.url || !endpoints?.key) throw new Error('Banco de testes indisponível.');
    token = localStorage.getItem(tokenKey);
    if (!/^[a-f0-9]{64}$/.test(token ?? '')) {
      token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
        byte.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(tokenKey, token);
    }
    const snapshot = await request('load', { session_key: token });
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

  save.addEventListener('click', async () => {
    if (save.disabled) return;
    const savingGeneration = generation;
    const snapshot = Object.fromEntries(storageKeys.filter((key) => data.has(key)).map((key) => [key, data.get(key)]));
    busy = true;
    status.textContent = 'Salvando no banco de testes…';
    updateButton();
    try {
      const next = await request('save', { session_key: token, expected_revision: revision, snapshot });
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

  document.querySelector('.footer-hint').textContent = 'Os registros fictícios ficam disponíveis neste navegador por 30 dias após salvar no banco.';
  status.textContent = revision ? 'Dados de teste carregados do banco.' : 'Banco de testes conectado.';
  app.hidden = false;
  startDemo();
}
