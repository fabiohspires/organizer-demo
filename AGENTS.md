# AGENTS.md — Organizer

## Escopo e ambientes

O Organizer é um aplicativo de finanças domésticas em português do Brasil. Registra entradas, despesas da conta, compras no cartão e contas recorrentes. Exibe o saldo acumulado, faturas, estatísticas e limites mensais.

- Este repositório publica a [demo](https://fabiohspires.github.io/organizer-demo/) no GitHub Pages. Use dados fictícios e o Supabase de testes. A demo exige uma das duas contas de teste provisionadas.
- O ambiente privado e a futura versão 1.0 têm publicação e dados próprios. Valide as mudanças na demo antes de promover uma versão. A publicação da demo não autoriza alterar o ambiente privado.
- Open Finance e importação automática por e-mail dependem de requisitos e aprovação próprios. Os fluxos atuais usam importação de arquivos e lançamentos manuais.

## Organização do código

| Arquivo | Responsabilidade |
| --- | --- |
| `index.html` | Estrutura, navegação, formulários, diálogos e acessibilidade |
| `style.css` e `theme.js` | Visual responsivo e preferência de tema por navegador |
| `script.js` | Inicialização, lançamentos, classificações, resumo, detalhes e recorrências |
| `credit.js` | Cartões, importador de fatura, antecipações e conciliação |
| `csv.js` e `statement.js` | Leitura comum de CSV e importação do extrato bancário |
| `reports.js` | Estatísticas e limites mensais |
| `tests/` | Regressões da interface e das migrações em ambiente isolado |
| `demo-cloud.js` | Login, perfil, conta ativa, salvamento automático e atualização dos gastos recebidos |
| `demo-database-config.js` | Endereço e chave publicável do Supabase de testes |
| `supabase/migrations/` | Migrações versionadas do banco |

Trabalhe com HTML, CSS e JavaScript separados. Reutilize os seletores em etapas, os diálogos e os cálculos que já existem. Mantenha os nomes de campos legíveis, teste a mudança pelos fluxos normais da interface e evite dependências desnecessárias. Uma tarefa pontual pode ser concluída por um agente. Delegue quando a tarefa exigir ou o usuário pedir.

## Conta, perfil e salvamento

- Exija login nas contas provisionadas. O Supabase associa cada sessão a seu usuário e valida o acesso a seus dados no servidor. A interface exibe o nome da conta. **Meu perfil** permite editar o nome, solicitar a troca de e-mail com confirmação do provedor e alterar a senha após validar a atual. **Sair** fica no menu.
- Preencha o login com o e-mail do último acesso bem-sucedido no navegador. A senha começa oculta e pode ser mostrada sob demanda. **Esqueci minha senha** usa o e-mail informado para pedir um link ao Supabase. A lista de URLs de redirecionamento do Supabase deve permitir a página do Organizer para que o link abra o formulário de nova senha.
- O salvamento no banco é automático para alterações nos dados financeiros. Use a fila de gravação, preserve as alterações pendentes quando a conexão falhar e tente novamente. Avise antes de abandonar uma tela com alterações pendentes. Ao sair, tente concluir o salvamento.
- Use a revisão do snapshot para impedir que uma aba sobrescreva outra. Em conflito ou recusa permanente da gravação, suspenda a edição e ofereça uma cópia das pendências antes de recarregar. Valide o limite de 256 KiB do conjunto completo antes de alterar os dados locais. Uma tentativa repetida cujo conteúdo já foi salvo pode adotar a revisão confirmada.
- Os snapshots da demo expiram 30 dias após o último salvamento. Preserve as chaves e identificadores dos registros existentes em migrações. Valide a recarga de dados antigos e proteja o conteúdo original quando houver erro de leitura.
- Use a chave publicável no frontend. Guarde segredos e dados reais fora do repositório e da demo. Use dados fictícios em testes, exemplos e capturas.

## Lançamentos e classificação

- A tela inicial começa pelo **Resumo do mês**. Os botões **Adicionar entrada** e **Adicionar despesa** abrem seus formulários sob demanda. Os cartões aparecem antes de **Estatísticas**. Controle a ordem dos lançamentos pelo histórico, do mais recente ao mais antigo.
- Nome e classificação são alternativas. Exija pelo menos um dos dois. Se a pessoa preencher o nome, preserve seu texto. Se escolher apenas uma classificação, use o nome do nível selecionado. Valide datas de calendário e valores positivos. Armazene dinheiro em centavos inteiros e exiba em BRL.
- Em despesas e entradas, use **Classe → Espécie → Subclasse**. Mostre o nível seguinte quando houver opções e limpe as seleções inferiores ao mudar a escolha anterior. O nível mais específico escolhido identifica a classificação. Aplique esse fluxo na criação e edição de lançamentos e na inclusão de gastos no cartão.
- Gerencie as classificações em **Configurações**, com árvores separadas para entradas e despesas. Preserve os IDs ao renomear ou mover itens. Ao excluir, arquive o item com confirmação e preserve o histórico. Resolva os itens filhos ativos antes de arquivar seu pai. Evite nomes duplicados entre itens ativos com o mesmo pai e tipo, ignorando caixa e acentos.
- O histórico permite filtrar **Todos**, **Entradas**, **Despesas** e **Pagamentos de fatura**. Ao tocar no lançamento, abra os detalhes. Edite ou exclua a partir dos detalhes e confirme a exclusão. Mantenha o filtro independente do resumo mensal.

## Gastos compartilhados

- Em **Adicionar despesa** ou **Editar** uma despesa elegível, **Compartilhar gasto** lista a outra conta provisionada por e-mail. Informe o valor total. O banco registra metade em cada conta. Se o valor tiver centavos ímpares, o centavo excedente fica com quem lançou.
- O lançamento de origem guarda o total, a conta destinatária e a parte do titular. A parte recebida é derivada do registro salvo, possui identificador estável e fica disponível na conta destinatária após a atualização dos dados. Exclua as partes recebidas do snapshot gravável da conta destinatária.
- Quem lançou edita o valor total, escolhe a conta destinatária ou remove o compartilhamento. Ao remover a divisão, o valor integral volta para sua conta e a parte recebida desaparece. Ao excluir, a parte recebida também desaparece. A conta destinatária pode consultar o gasto.
- O compartilhamento por e-mail se aplica às despesas da conta e à edição de compras do cartão. No cartão, a outra conta recebe metade do valor registrado na data da compra, inclusive quando o registro é uma parcela importada. O Acerto usa essa mesma data. A fatura do titular mantém o valor integral. A divisão sem destinatário continua sendo uma classificação da compra. Entradas e pagamentos de fatura seguem seus fluxos próprios.

## Acerto do mês

- Abra o Acerto do mês no período selecionado no resumo. Alterar o mês em Acerto também altera o período do resumo.
- Some as despesas compartilhadas por mês da despesa e confronte a parcela devida de cada conta. Mostre os valores pagos por cada pessoa e o saldo de quem deve transferir para quem.
- O devedor pode registrar uma transferência que já fez, de valor positivo até a dívida pendente. O registro aparece no histórico das duas contas, suporta acerto parcial e reduz o saldo devido sem criar despesa ou entrada. Só uma solicitação com o mesmo identificador deve ser registrada.
- O acerto reflete edições posteriores nas despesas. Quando as despesas que sustentam transferências expiram, preserve o histórico e suspenda o cálculo e novos acertos no período incompleto. Atualize o acerto aberto sem apagar o valor em edição.

## Extrato, cartões e totais

- Na importação da fatura, separe pagamentos recebidos das compras. Permita confirmar antecipações da fatura selecionada e revisar a escolha ao reimportar o CSV. Abata as antecipações do valor a quitar, preserve o valor das compras nas estatísticas e registre cada antecipação como despesa da conta na data do pagamento. Reaproveite a saída do extrato com a mesma data e valor. Ao quitar a fatura, desconte o abatimento no total do cartão.

- Na prévia do extrato, deixe desmarcados os débitos reconhecidos como cartão de crédito, inclusive pagamentos de fatura. A seleção da linha controla a importação. Em Estatísticas, agrupe as compras de todos os cartões na classe **Cartão de crédito**, preservando a classificação individual de cada compra.

- **Importar extrato da conta** aceita o CSV bancário do Nubank e OFX bancário em reais. Leia o arquivo no navegador, mostre a prévia e contabilize apenas as linhas confirmadas. Preserve a data, a descrição e o identificador bancário. Valores positivos são entradas e valores negativos são saídas. Reutilize as regras de classificação quando houver correspondência e revise possíveis duplicatas.
- Reimportar o mesmo identificador bancário não deve duplicar o lançamento. Identificadores distintos podem representar movimentos legítimos no mesmo dia e valor. Compare o valor integral pago pelo titular em despesas compartilhadas. Ignore parcelas recebidas nessa comparação. Permita vincular a linha ao lançamento manual existente sem duplicar a despesa. Mantenha o importador da conta separado do importador de fatura.
- Cada cartão tem nome, dia de fechamento, vencimento opcional e últimos quatro dígitos opcionais. A fatura lista compras e parcelas individuais. Uma compra até o dia de fechamento entra no ciclo do mês. Depois do fechamento, entra no próximo. Ajuste datas para o último dia em meses curtos. Distribua o total em até 60 parcelas sem perder centavos e conserve o ciclo originalmente salvo quando a data da compra não mudar.
- Importe as compras do cartão pelo CSV da fatura na aba Cartão. Revise as linhas antes de confirmar, preserve compras individuais e o valor cobrado no ciclo e proteja contra duplicatas. A quitação manual usa a data informada e requer revisão se o total da fatura mudar.
- Use os detalhes da compra para excluir um gasto individual. **Excluir todos os gastos** pede confirmação para limpar as compras, parcelas e marcações de quitação de todas as faturas do cartão aberto. Preserve o cadastro do cartão e as movimentações da conta.
- O **saldo acumulado** soma as entradas da conta e deduz suas saídas, incluindo pagamentos integrais e parciais de fatura, até o mês selecionado. Traga o saldo líquido dos meses anteriores, mesmo em meses vazios. Em **Despesas do mês**, conte as compras de faturas quitadas no mês da quitação. A quitação pode vir do pagamento integral vinculado ao extrato ou da confirmação manual. Os pagamentos do extrato ficam no saldo e no histórico da conta.
- Desconte do saldo a quitação manual na data informada, inclusive nos saldos transportados para meses seguintes. Abata da quitação os pagamentos de extrato selecionados para aquela fatura. Associe automaticamente um pagamento integral único pelo valor e pela data de quitação ou pela janela de dez dias do vencimento ou fechamento. Conte cada saída vinculada uma única vez. Preserve os identificadores bancários dos vínculos na reimportação. Se um débito vinculado faltar, peça revisão da quitação. Recuse vínculos acima do saldo após as antecipações.

## Estatísticas, limites e recorrências

- No Resumo do mês, mostre os gastos pessoais da conta e a parte do titular nas despesas compartilhadas, incluindo as recebidas. No cartão, conte compras pessoais e a parte do titular nas compras divididas conforme a data da quitação da fatura. Mostre compras sem divisão definida em um aviso separado e mantenha os totais gerais do mês.

- **Estatísticas** tem navegação por mês, gastos por dia e detalhamento por Classe, Espécie e Subclasse. Permite filtrar conta, cartão ou ambos. Derive os números dos lançamentos atuais. Mostre também as despesas sem classificação.
- Os limites mensais são definidos por classificação e mês. Use o ID estável da classificação e inclua as despesas dos níveis inferiores nos limites dos níveis superiores. Compare o limite com as despesas da conta e as compras do cartão segundo a regra de contabilização da fatura. Alterar ou excluir um limite não muda o histórico.
- Contas recorrentes guardam nome, valor previsto, vencimento e classificação opcional. Exiba as previsões deste mês e do próximo e destaque as vencidas do mês anterior separadamente. Confirmar uma ocorrência gera uma única despesa associada. Parar a recorrência preserva pagamentos anteriores.
- Na criação e edição de recorrências, **Compartilhar gasto** seleciona a outra conta por e-mail. Mantenha o valor total na previsão. Ao confirmar a ocorrência, aplique a divisão padrão em dois no lançamento e inclua as partes no Acerto do mês da data do pagamento. A recorrência em si não gera lançamento. Ao editar, preserve o ID e os pagamentos anteriores.

## Exportação e backup

- Em Configurações, exporte o mês do resumo em CSV UTF-8 com BOM, separador ponto e vírgula e valores com vírgula decimal. Inclua conta e cartão e identifique pagamentos de fatura. Escape valores de texto para evitar interpretação como fórmulas em planilhas.
- O JSON versionado reúne os registros salvos da conta, as classificações, as partes recebidas e os acertos que envolvem a sessão autenticada. Aguarde o salvamento automático e obtenha os dados e a revisão na mesma consulta ao banco. Não inclua credenciais ou tokens. O arquivo é uma cópia de dados, sem fluxo de restauração nesta etapa.

## Interface, testes e entrega

- Preserve a interface em português, o visual bancário e os temas claro, escuro e do aparelho. Use rótulos acessíveis, foco visível e botões utilizáveis no celular. **Meu perfil** e **Configurações** são telas próprias com retorno ao início. A tela de login exibe um cartão centralizado.
- Para testar, sirva os arquivos por HTTP local ou use a demo publicada. Use somente contas e registros fictícios. O ambiente local usa o mesmo banco de testes ao autenticar, conforme a configuração da demo.
- Confirme os fluxos afetados e suas fronteiras. Para autenticação e persistência, teste as duas contas, recarga, isolamento, falha de rede e conflitos. Para gastos compartilhados, teste valor par e ímpar, edição, remoção e reflexo nos dois históricos. Para cálculos, confira a virada do mês, a importação repetida e a dupla contagem da fatura.
- Use uma branch e um PR para alterações. Atualize as versões dos arquivos estáticos no HTML ou no carregador quando mudar JavaScript ou CSS. Distinga alteração no repositório de publicação verificada. Quando houver publicação, confirme o deploy e o fluxo na página final.
- Atualize este guia quando uma regra de negócio ou um fluxo aprovado mudar. Registre testes realizados e limites da verificação sem afirmar que uma função foi testada quando só foi inspecionada.
