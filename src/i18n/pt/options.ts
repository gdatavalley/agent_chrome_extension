// Settings (entrypoints/options). See common.ts for conventions.
// Section headings reuse the nav labels (options.nav.*).
import type { options as en } from '../en/options';

export const options: { readonly [K in keyof typeof en]: string } = {
  'options.back': '← Geral e automatizações',
  'options.nav.runs': 'Execuções',
  'options.nav.guardrails': 'Limites de segurança',
  'options.nav.sites': 'Sites',
  'options.nav.keys': 'Chaves',
  'options.nav.models': 'Modelos',
  'options.nav.yourData': 'Os seus dados',
  'options.nav.spending': 'Gastos',
  'options.nav.account': 'Conta',

  // A switch's state, shown next to it.
  'options.on': 'ativado',
  'options.off': 'desativado',
  // Screen-reader name of a switch: "Read only — on".
  'options.toggleAria': '{label} — {value}',

  // Runs: every run and conversation. The filter buttons are lower case.
  'options.runs.intro': 'Todas as execuções de automatizações e conversas. Selecione uma para ler os passos. Para voltar a executar uma automatização, use o separador Geral e automatizações.',
  'options.runs.filter.all': 'todas',
  'options.runs.filter.complete': 'concluídas',
  'options.runs.filter.stopped': 'paradas',
  'options.runs.filter.paused': 'em pausa',
  'options.runs.empty': 'Ainda sem execuções. Aparecem aqui depois da primeira.',
  'options.runs.noMatch': 'Nenhuma execução corresponde a esse filtro.',
  // Tag in front of a General conversation's title.
  'options.runs.general': 'Geral',
  // A run whose automation was deleted; {title} is the automation's name.
  'options.runs.deleted': '{title} (eliminada)',

  // Guardrails: defaults for new automations.
  'options.guardrails.intro': 'O perfil predefinido para novas automatizações e o limite para as conversas de Geral.',
  'options.guardrails.readOnly': 'Só leitura',
  'options.guardrails.maxSteps': 'Máx. de passos',
  'options.guardrails.newTabs': 'Novos separadores',
  'options.guardrails.offOrigin': 'Outros sites',
  'options.guardrails.iframes': 'Entrar em iframes',
  'options.guardrails.limit': 'Limite da conversa',
  'options.guardrails.limitNote': 'Uma conversa de Geral é arquivada quando usa este número de tokens, e começa uma nova. Cada passo reenvia a conversa até aqui, por isso uma conversa longa custa mais por passo.',

  // Sites: the sites the agent may work on.
  'options.sites.intro': 'Os sites onde o agente pode trabalhar. As automatizações usam os que indicam; as conversas de Geral podem usar todos. A revogação tem efeito imediato.',
  'options.sites.empty': 'Ainda nada concedido. O agente pede acesso a cada site da primeira vez que precisa dele.',
  'options.sites.revoke': 'Revogar',
  // {list} is the provider hosts, e.g. "api.openai.com".
  'options.sites.providers': 'O acesso a {list} é o que permite à sua chave chegar ao seu fornecedor. É gerido em Chaves e o agente nunca abre estes sites.',

  // Keys: your own provider keys.
  'options.keys.intro': 'As chaves guardadas nunca voltam a ser mostradas. Para trocar de chave, adicione a nova e elimine a antiga.',
  'options.keys.creditsIntro': 'Está a usar créditos, por isso o agente não usa nenhuma das suas chaves de API. Para usar a sua própria chave, escolha «a sua própria chave» abaixo.',
  'options.keys.unused_one': '{n} chave guardada não é usada enquanto estiver a usar créditos.',
  'options.keys.unused_other': '{n} chaves guardadas não são usadas enquanto estiver a usar créditos.',
  'options.keys.verified': 'verificada a {date}',
  'options.keys.unverified': 'não verificada',
  'options.keys.testing': 'A testar…',
  'options.keys.works': 'Funciona',
  'options.keys.test': 'Testar',
  'options.keys.delete': 'Eliminar',
  'options.keys.inUse': 'em uso',
  'options.keys.use': 'Usar esta chave',
  'options.keys.provider': 'Fornecedor',
  'options.keys.addTitle': 'Adicionar uma chave',
  'options.keys.keyAria': 'Chave de API de {provider}',
  'options.keys.verifying': 'A verificar…',
  'options.keys.add': 'Adicionar',
  'options.keys.addNote': 'Antes de ser guardada, a chave é verificada com um pequeno pedido ao seu fornecedor. Fica guardada encriptada neste computador e nunca volta a ser mostrada. O agente usa a chave que adicionar, até escolher outra.',
  // Followed by the mode drop-down.
  'options.keys.mode': 'Modo:',
  'options.keys.modeAria': 'Modo de pagamento',
  'options.keys.modeMock': 'mock (dev, sem chave)',
  'options.keys.modeByok': 'a sua própria chave',
  'options.keys.modeHosted': 'créditos',

  // Models: model id, reasoning effort and prices.
  'options.models.needsKey': 'Adicione primeiro uma chave de API em <link>Chaves</link>. Depois pode escolher aqui o modelo e ver os preços.',
  'options.models.intro': 'O agente usa este modelo em cada passo e às vezes envia-lhe uma imagem da página. Escolha um que a conta do seu fornecedor possa usar e que aceite imagens. Se a chave falhar o teste, o motivo costuma ser o modelo.',
  'options.models.provider': 'Fornecedor',
  'options.models.model': 'Modelo',
  'options.models.modelAria': 'ID do modelo',
  'options.models.effort': 'Esforço de raciocínio',
  'options.models.effortLow': 'baixo',
  'options.models.effortMedium': 'médio',
  'options.models.effortHigh': 'alto',
  'options.models.effortOff': 'desligado',
  'options.models.input': 'Entrada / 1M',
  'options.models.cachedInput': 'Entrada em cache / 1M',
  'options.models.output': 'Saída / 1M',
  'options.models.prices': 'Preços',
  'options.models.unpriced': 'desconhecidos',
  'options.models.unpricedNote': 'Os preços deste modelo não são conhecidos aqui, por isso as suas execuções mostram tokens sem custo. O painel do seu fornecedor tem os valores reais.',
  'options.models.reportedNote': 'O {provider} indica o custo de cada pedido, por isso as suas execuções mostram o custo real.',
  'options.models.notOffered': 'O {provider} não oferece nenhum modelo com este ID. Verifique a ortografia ou escolha um da lista.',
  'options.models.noPictures': 'Este modelo não aceita imagens, e por vezes o agente precisa de enviar uma. Escolha um modelo que as aceite.',
  // <m>…</m> is the option name in monospace: the text of effortOff.
  'options.models.costNote': 'O raciocínio é cobrado como saída, que custa várias vezes mais do que a entrada, por isso um nível mais alto torna cada execução mais cara. Escolha <m>desligado</m> se o seu modelo não aceitar esta definição.',

  // Your data: what the agent remembers about pages.
  'options.data.intro': 'O agente memoriza a estrutura das páginas que já usou, para trabalhar mais depressa da próxima vez. Isto fica na sua máquina.',
  'options.data.pages_one': '{n} página',
  'options.data.pages_other': '{n} páginas',
  'options.data.sites_one': '{n} site',
  'options.data.sites_other': '{n} sites',
  'options.data.forget': 'Esquecer',
  'options.data.export': 'Exportar tudo',
  'options.data.deleteAll': 'Eliminar todas as páginas memorizadas',
  'options.data.deleteAllConfirm': 'Eliminar todas as páginas memorizadas? O agente volta a aprendê-las nas próximas execuções.',
  'options.data.neverStored': 'O que nunca é guardado',
  'options.data.neverStoredBody': 'Texto das páginas, valores de formulários, palavras-passe e tudo o que corresponda a um número de cartão ou de identificação. Apenas a estrutura das páginas e os passos que resultaram.',
  'options.data.collectException': 'A única exceção é o que escolher guardar com Recolher dados. Essas linhas ficam tal como a página as mostrava, só neste dispositivo, e pode exportá-las ou eliminá-las no separador Dados de cada automatização.',
  'options.data.telemetry': 'Partilhar estatísticas de utilização anónimas — número de execuções e totais de créditos, nunca conteúdo das páginas, instruções ou URLs.',

  // Spending: what runs cost, per billing mode.
  'options.spending.byokIntro': 'Paga diretamente ao seu fornecedor pelo que o agente usa. Aqui não definimos limite, por isso defina um junto do seu fornecedor.',
  'options.spending.tokensThisMonth': 'Tokens este mês',
  'options.spending.estimatedCost': 'Custo estimado',
  'options.spending.byokNote': 'Estimado a partir do custo que o fornecedor indica em cada pedido, ou dos preços em Modelos. O que conta é o painel do próprio fornecedor.',
  'options.spending.unpricedNote': '{tokens}K destes tokens foram de modelos sem preço conhecido, por isso a estimativa não os inclui.',
  'options.spending.licenceNote': 'A primeira execução com a sua própria chave é gratuita. Depois é precisa uma licença: paga uma só vez, e o fornecedor continua a cobrar-lhe o modelo.',
  'options.spending.mockIntro': 'O agente está a funcionar com o fornecedor mock integrado, por isso nada está a ser gasto. Adicione uma chave em Chaves ou inicie sessão para obter créditos do serviço.',
  'options.spending.hostedIntro': 'O seu saldo de créditos. Uma execução custa 1 crédito para começar, mais o que os seus passos usarem.',
  'options.spending.plan': 'Plano',
  'options.spending.balance': 'Saldo',
  'options.spending.estimate': 'Estimativa',

  // Account: plan and deletion.
  'options.account.intro': 'O seu início de sessão, o plano e a eliminação da conta.',
  'options.account.plan': 'Plano',
  'options.account.planByok': 'a sua própria chave',
  'options.account.planMock': 'fornecedor mock',
  'options.account.planTrial': 'período experimental',
  'options.account.planCredits': 'créditos',
  'options.account.licence': 'Licença',
  'options.account.licenceActive': 'vitalícia, ativa',
  'options.account.licenceFreeRun': 'primeira execução gratuita',
  'options.account.licenceNone': 'nenhuma, execução gratuita usada',
  'options.account.signIn': 'Sessão',
  'options.account.signedIn': 'iniciada',
  'options.account.signedOut': 'não iniciada',
  'options.account.byokNote': 'Está a usar a sua própria chave do fornecedor. Não há subscrição para cancelar: a licença é um pagamento único, e o modelo é-lhe cobrado pelo fornecedor.',
  'options.account.delete': 'Eliminar conta',
  'options.account.deleteBody': 'Elimina a sua conta e tudo o que guardamos sobre ela: o endereço de e-mail, os créditos, a licença e os inícios de sessão. Neste computador, elimina as suas automatizações, o histórico de execuções, a memória das páginas, os dados recolhidos, as chaves e o acesso aos sites. Só ficam as definições de idioma e aspeto.',
  'options.account.deleteLoss': 'Os créditos por usar e a licença perdem-se, e eliminar a conta não os reembolsa. A Paddle, que trata dos pagamentos, conserva os seus próprios dados sobre os que fez.',
  'options.account.deleting': 'A eliminar…',
  'options.account.deleteConfirm': 'Eliminar a sua conta e tudo o que a extensão guarda neste computador? Esta ação não pode ser anulada.',
  'options.account.loseCredits': 'Perde {credits}.',
  'options.account.loseLicence': 'Perde a sua licença vitalícia.',
  'options.account.erase': 'Eliminar tudo neste computador',
  'options.account.eraseBody': 'Não tem sessão iniciada, por isso só este computador é limpo: as suas automatizações, o histórico de execuções, a memória das páginas, os dados recolhidos, as chaves e o acesso aos sites. Para eliminar também a conta, inicie sessão primeiro.',
  'options.account.eraseConfirm': 'Eliminar tudo o que a extensão guarda neste computador? Se tiver uma conta, ela mantém-se, com os créditos e a licença. Esta ação não pode ser anulada.',
};
