# Testes locais do Organizer

Execute na raiz do repositório. Os testes usam dados fictícios e não exigem credenciais. Use Node.js 24, Python 3.12 e um Chromium local.

## Banco em memória

```sh
npm ci --prefix tests --ignore-scripts
node tests/database.mjs
```

O PGlite cria um PostgreSQL em memória, simula o esquema de autenticação, aplica as migrações em ordem e exercita as funções com duas contas. Cobre permissões, isolamento de dados, concorrência por revisão, compartilhamento, idempotência, expiração, backup e limite de armazenamento.

## Interface

```sh
python3 -m venv /tmp/organizer-tests
/tmp/organizer-tests/bin/python -m pip install playwright==1.62.0
/tmp/organizer-tests/bin/python tests/interface.py
```

Se não houver `chromium` no PATH, instale o navegador com `/tmp/organizer-tests/bin/python -m playwright install chromium`. O Playwright atende as requisições de arquivos locais e simula a API em um contexto novo, com relógio fixo em dezembro de 2026. Não é preciso iniciar servidor HTTP. Os testes verificam conciliação, importação, atualização dos relatórios, backup, falhas de rede e conflitos.

## Publicação

A migração `20261219230000_organizer_demo_consistency.sql` deve preceder os arquivos estáticos. Ela cria a função de backup consistente, restringe as funções antigas por chave e preserva o histórico de acertos de meses incompletos. Valide a demo com as duas contas de teste antes de qualquer promoção. A suíte local não cobre o provedor de autenticação nem o ambiente publicado.
