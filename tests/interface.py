"""Regressões da demo. O Chromium usa apenas arquivos locais e respostas simuladas."""
import json
import shutil
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://localhost:8078/'
KEY = 'organizer-demo-gastos-v1'
CARDS = KEY + '-cartoes-v1'
MONTH = '2026-12'
DAY = MONTH + '-01'
state = {}
errors = []
attempts = []
settlement = dict(partner='B', ownPaid=0, partnerPaid=0, balance=0, history=[])


def route(r):
    url = r.request.url
    if url.startswith(BASE):
        path = urlsplit(url).path.lstrip('/') or 'index.html'
        if '/' in path or path == 'favicon.ico':
            return r.abort()
        return r.fulfill(path=ROOT / path)
    if '/auth/v1/logout' in url:
        state['logout'] = url
        return r.fulfill(status=204)
    if '/auth/v1/user' in url:
        return r.fulfill(json={'email': 'a@example.test'})
    action = url.split('_account_')[-1]
    if action == 'load':
        return r.fulfill(json=state)
    if action == 'recipients':
        return r.fulfill(json=[{'email': 'b@example.test', 'id': 'B'}])
    if action == 'save':
        body = r.request.post_data_json
        attempts.append(body)
        if state.pop('offline', False):
            return r.abort()
        if state.pop('reject', False):
            return r.fulfill(status=400, json={'code': '22023'})
        if body['expected_revision'] != state['revision']:
            return r.fulfill(body='null', content_type='application/json')
        state.update(data=body['snapshot'], revision=state['revision'] + 1)
        return r.fulfill(json=state['revision'])
    if action == 'settlement':
        return r.fulfill(json=settlement)
    if action == 'backup':
        return r.fulfill(json={'snapshot': state, 'settlements': []})
    return r.abort()


def debit(cents=4000):
    return dict(id='pay', type='expense', date=DAY, desc='Pagamento de fatura',
                bankId='id-pagamento', invoicePayment=True, cents=cents)


def card(**fields):
    purchase = dict(id='p', name='Mercado', firstMonth=MONTH, installments=1, cents=10000, date=DAY)
    return dict(id='c', name='Cartão A', lastFour='', closeDay=31, purchases=[purchase], **fields)


def start(expenses=(), cards=()):
    state.clear()
    attempts.clear()
    state.update(revision=1, data={KEY: json.dumps(expenses), CARDS: json.dumps(cards)}, shared=[])
    page.goto('about:blank')
    page.goto(BASE)
    page.wait_for_function('typeof creditSection !== "undefined"')


def statement(csv):
    click('#statement-open')
    page.set_input_files('#statement-file', {
        'name': 'extrato.csv', 'mimeType': 'text/csv',
        'buffer': ('Data,Valor,Identificador,Descrição\n' + csv).encode()})
    page.wait_for_selector('#statement-list li')


def waitsave():
    page.wait_for_function("document.querySelector('#demo-cloud-status').textContent.startsWith('Alterações salvas')")


def add_expense():
    click('#add-expense')
    page.select_option('#category', label='Moradia')
    page.select_option('#category-species', label='Aluguel')
    page.fill('#amount', '120,00')
    click('#submit-movement')


def check_payments():
    for legacy in (False, True):
        paid = {MONTH: dict(statementIds=['pay'], paidOn=DAY, cents=10000)}
        start([debit()], [card(paidInvoices=paid) if legacy else card()])
        if not legacy:
            click('a.credit-tile')
            click('#credit-statement-payments-field summary')
            click('#credit-statement-payments input')
            click('#credit-toggle-paid')
            click('#credit-back')
        assert val('#balance-total').endswith('100,00')
        page.get_by_role('button', name='Excluir todos os lançamentos da conta').click()
        waitsave()
        page.reload()
        statement(DAY + ',-40.00,id-pagamento,Pagamento de fatura')
        page.locator('#statement-list input').first.check()
        click('#statement-save')
        waitsave()
        assert val('#balance-total').endswith('100,00')
        assert ev('creditSection.manualSettlements()[0].cents') == 6000
    start([debit(6000)], [card(advances={MONTH: [dict(date=DAY, cents=7000, key='pre')]})])
    click('a.credit-tile')
    click('#credit-statement-payments-field summary')
    click('#credit-statement-payments input')
    click('#credit-toggle-paid')
    assert 'Confira' in val('#credit-status')
    assert ev('creditSection.manualSettlements().length') == 0
    click('#credit-statement-payments input')
    click('#credit-toggle-paid')
    assert ev('creditSection.manualSettlements()[0].cents') == 3000
    waitsave()
    # Dois pagamentos iguais com identificadores diferentes. Apenas o primeiro
    # foi usado como antecipação. O segundo deve quitar o restante.
    second = debit(5000) | dict(id='other', bankId='other-payment')
    start([debit(5000), second], [card(advances={MONTH: [dict(date=DAY, cents=5000, key='pre')]})])
    click('a.credit-tile')
    click('#credit-statement-payments-field summary')
    click('#credit-statement-payments input')
    click('#credit-toggle-paid')
    waitsave()
    assert ev('creditSection.manualSettlements()[0].cents') == 0
    assert val('#balance-total').endswith('100,00')
    start([debit(10000) | dict(date='2026-12-28')], [card()])
    assert ev('creditSection.linkedInvoices().size') == 1
    assert val('#total').endswith('100,00')


def check_import():
    start([dict(id='expense', desc='Aluguel', date=DAY, type='expense',
                cents=5001, sharedWith='B', sharedTotalCents=10001)])
    statement(DAY + ',-100.01,banco1,Aluguel')
    assert not page.locator('#statement-list input').first.is_checked()
    page.select_option('#statement-list select[aria-label="Conciliar Aluguel"]', 'expense')
    click('#statement-save')
    waitsave()
    assert ev('expenses.length === 1 && expenses[0].bankId === "banco1"')
    assert val('#balance-total').endswith('100,01')
    assert 'conta de teste' in val('#statement-panel')
    statement(DAY + ',-100.01,banco1,Aluguel\n' + DAY + ',-100.01,banco2,Outro')
    assert page.locator('#statement-list li').count() == 1
    assert page.locator('#statement-list input').first.is_checked()
    start([], [card()])
    click('a.credit-tile')
    click('#credit-open-import')
    click('#credit-import-example')
    click('#credit-import-save')
    waitsave()
    click('#credit-open-import')
    click('#credit-import-example')
    assert '2 já importadas' in val('#credit-import-status')
    start()
    statement('\n'.join(f'{DAY},-10.00,{n:036d},Compra fictícia na loja do bairro {n}' for n in range(1000)))
    click('#statement-save')
    assert '256 KiB' in val('#statement-status')
    assert ev('expenses.length') == 0 and not attempts
    assert page.is_visible('#statement-preview')
    ev("""() => {
        const boxes = document.querySelectorAll('#statement-list li > label > input');
        for (const box of [...boxes].slice(1)) box.checked = false;
        boxes[0].dispatchEvent(new Event('change'));
    }""")
    click('#statement-save')
    waitsave()
    assert ev('expenses.length') == 1
    assert not val('#storage-warning')


def check_reports():
    start()
    add_expense()
    click('a[href="#estatisticas"]')
    page.select_option('#budget-category', label='Moradia')
    page.fill('#budget-amount', '100,00')
    click('#budget-save')
    waitsave()
    assert '20,00 acima do limite' in val('#budget-list')
    click('#stats-by-category summary')
    state['shared'] = [dict(id='shared:x', sharedReceived=True, desc='Taxi', date=DAY,
                            type='expense', cents=500)]
    ev("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_function('expenses.length===2')
    assert val('#stats-total').endswith('125,00')
    assert page.locator('#stats-by-category details[open]').count() == 1
    click('#stats-panel .back-link')
    settlement.update(balance=-5000, partnerPaid=10000)
    click('a[href="#acerto"]')
    page.fill('#settlement-amount', '10,00')
    settlement.update(balance=-2000, history=[dict(sent=True, date=DAY, cents=3000)])
    ev("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_selector('#settlement-entries li')
    assert '20,00' in val('#settlement-balance')
    assert page.input_value('#settlement-amount') == '10,00'
    settlement.update(incomplete=True, balance=None)
    ev("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_selector('#settlement-form', state='hidden')
    assert 'expirados' in val('#settlement-balance')
    assert page.is_visible('#settlement-history')


def check_storage():
    start()
    state['offline'] = True
    add_expense()
    page.wait_for_function("document.querySelector('#demo-cloud-status').textContent.includes('indisponível')")
    ev("window.dispatchEvent(new Event('online'))")
    waitsave()
    assert len(attempts) == 2 and attempts[0] == attempts[1]
    click('#account-menu summary')
    click('#open-settings')
    remote = dict(version=5, expense=[dict(id='food', name='Feira', archived=False)], income=[])
    state['data'][KEY + '-categorias'] = json.dumps(remote)
    state['revision'] = 3
    with page.expect_download() as download:
        click('#export-account-backup')
    backup = json.loads(download.value.path().read_text())
    assert backup['classifications']['expense'] == remote['expense'] and backup['revision'] == 3
    start()
    add_expense()
    click('#account-menu summary')
    with page.expect_navigation():
        click('#demo-logout')
    assert state['logout'].endswith('scope=local') and len(attempts) == 1
    for reject in (False, True):
        start()
        state.update(revision=2, reject=reject)
        add_expense()
        page.wait_for_selector('#download-pending')
        assert ev("document.querySelector('main').inert")
        with page.expect_download() as download:
            click('#download-pending')
        local = json.loads(download.value.path().read_text())
        assert json.loads(local['data'][KEY])[0]['cents'] == 12000
        assert 'access_token' not in str(local)
        assert state['data'][KEY] == '[]' and len(attempts) == 1


def check_mobile_menu():
    for width in (320, 360, 430, 1024):
        page.set_viewport_size({'width': width, 'height': 800})
        start()
        menu = page.get_by_label('Abrir menu do Organizer', exact=True)
        title = page.locator('.topbar .brand')
        if width < 820:
            # Reproduz uma barra do aplicativo sobreposta ao início da página.
            ev("""() => {
                const bar = document.createElement('div');
                bar.style.cssText = 'position: fixed; inset: 0 0 auto; height: 64px; z-index: 1000';
                document.body.append(bar);
            }""")
            assert menu.bounding_box()['y'] > title.bounding_box()['y'] + title.bounding_box()['height']
        menu.tap()
        nav = page.get_by_role('navigation', name='Menu do Organizer')
        bounds = nav.bounding_box()
        assert bounds['x'] >= 0 and bounds['x'] + bounds['width'] <= width
        nav.get_by_role('button', name='Configurações').tap()
        page.wait_for_selector('#settings-panel')
        page.locator('#settings-panel').get_by_role('link', name='Voltar').tap()
        menu.tap()
        nav.get_by_role('button', name='Meu perfil').focus()
        page.keyboard.press('Escape')
        assert not nav.is_visible()
        assert ev("document.activeElement === document.querySelector('#account-menu summary')")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 360, 'height': 800}, timezone_id='UTC', has_touch=True)
    page.clock.set_fixed_time('2026-12-19T12:00:00Z')
    page.set_default_timeout(10000)
    page.route('**/*', route)
    page.add_init_script("""if(location.origin==="http://localhost:8078")
        sessionStorage.setItem('organizer-demo-auth-v1',JSON.stringify({access_token:'mock',expires_at:5000000000}))""")
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('dialog', lambda dialog: dialog.accept())
    click, val, ev = page.click, page.text_content, page.evaluate
    for check in (check_payments, check_import, check_reports, check_storage, check_mobile_menu):
        check()
        assert not errors, errors
        print('OK', check.__name__)
    browser.close()
