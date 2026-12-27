// Onboarding (entrypoints/onboarding): six steps in a full tab. See common.ts
// for conventions.
import type { onboarding as en } from '../en/onboarding';

export const onboarding: { readonly [K in keyof typeof en]: string } = {
  // Progress, top left of every step: "2 of 6".
  'onboarding.stepOf': '{n} de {total}',

  // Language picker, top right of the first step.
  'onboarding.language': 'Idioma',
  'onboarding.languageDetected': 'detetado a partir do Chrome',

  'onboarding.deleted.account': 'A sua conta e tudo o que a extensão guardava neste computador foram eliminados.',
  'onboarding.deleted.data': 'Tudo o que a extensão guardava neste computador foi eliminado.',

  // Step 1: welcome.
  'onboarding.welcome.title': 'O seu navegador, a trabalhar sozinho',
  'onboarding.welcome.body': 'Descreva uma tarefa. O agente executa-a no seu próprio navegador, com as contas em que já tem sessão iniciada.',
  'onboarding.welcome.stops': 'Mostra-lhe cada passo e detém-se antes de qualquer ação que não possa anular.',
  'onboarding.welcome.start': 'Começar',

  // Step 2: hosted credits or your own key.
  'onboarding.provider.title': 'Como deve o agente obter a sua inteligência?',
  'onboarding.provider.hosted': 'Nós tratamos disso',
  'onboarding.provider.hostedBody': 'Nada para configurar. As suas automatizações e os dados recolhidos ficam no seu computador. Para fazer uma tarefa, o agente envia a página em que está a trabalhar aos nossos fornecedores, através dos nossos servidores. Não a guardamos. Os nossos fornecedores não treinam com ela e podem guardá-la até 30 dias para detetar abusos.',
  // <b>…</b> is the clickable part.
  'onboarding.provider.byok': 'Já tem uma chave de API? <b>Use antes a sua própria chave</b> — a primeira execução é gratuita; depois, a licença vitalícia custa {price}, uma só vez. As suas páginas vão diretamente para o seu fornecedor, sem passar por nós.',
  'onboarding.continue': 'Continuar',
  'onboarding.skip': 'Ignorar por agora',

  // Step 3, hosted: confirm the sign-in code shown here in the other tab.
  'onboarding.hosted.title': 'Confirme o início de sessão',
  'onboarding.hosted.waiting': 'À espera de confirmação…',
  'onboarding.hosted.expired': 'O código expirou. Obtenha um novo para tentar novamente.',
  'onboarding.hosted.newCode': 'Obter um novo código',
  'onboarding.hosted.tabOpened': 'Acabou de abrir um separador — inicie sessão aí e introduza este código.',
  'onboarding.hosted.openAgain': 'Abrir o separador novamente',

  // Step 3, own key: enter and test an API key.
  'onboarding.key.title': 'A sua chave de API',
  'onboarding.key.provider': 'Fornecedor',
  'onboarding.key.keyAria': 'Chave de API',
  'onboarding.key.testing': 'A testar…',
  'onboarding.key.works': 'Funciona',
  'onboarding.key.test': 'Testar',
  'onboarding.key.billingConfirm': 'Este é um projeto do Google Cloud com faturação ativada',
  'onboarding.key.geminiTitle': 'As chaves Gemini gratuitas não são privadas',
  'onboarding.key.geminiBody': 'No nível gratuito da Google, o conteúdo das páginas que o agente lê pode ser usado para treinar os modelos da Google, e pode ser lido por revisores. Use um projeto com faturação ativada.',
  'onboarding.key.storedTitle': 'Onde fica guardada',
  'onboarding.key.storedBody': 'Encriptada neste computador e enviada apenas ao fornecedor que escolheu, nunca a nós. É apagada se a eliminar nas Definições ou remover a extensão.',

  // Step 4: the two things Chrome asks about.
  'onboarding.permissions.title': 'Duas coisas sobre as quais o Chrome vai perguntar',
  'onboarding.permissions.siteAccess': 'Acesso a sites',
  'onboarding.permissions.siteAccessBody': 'O agente precisa de permissão para cada site em que o usa. Concede-as uma de cada vez e pode revogar qualquer uma mais tarde. Nunca pedimos acesso a todos os sites.',
  'onboarding.permissions.banner': 'O banner de depuração',
  // A picture of Chrome's own bar; match the wording Chrome uses in your
  // language. {name} is the extension's name.
  'onboarding.permissions.bannerText': '{name} começou a depurar este navegador',
  'onboarding.permissions.bannerCancel': 'Cancelar',
  'onboarding.permissions.bannerBody': 'O Chrome mostra esta barra sempre que o agente está a controlar uma página. É a forma de o Chrome lhe dizer que algo tem controlo real — não a podemos ocultar, nem deveria querer que o fizéssemos. Desaparece quando a execução termina.',
  'onboarding.permissions.ok': 'Faz sentido',

  // Step 5: grant the first site.
  'onboarding.site.title': 'Que site primeiro?',
  'onboarding.site.urlAria': 'URL do site',
  'onboarding.site.thisTab': '(este separador)',
  'onboarding.site.badUrl': 'Isso não parece um URL de site.',
  'onboarding.site.refused': 'O Chrome recusou. Pode conceder o acesso mais tarde a partir de uma automatização.',
  'onboarding.site.grant': 'Conceder acesso',

  // Step 6: hand-off to the Tasks tab.
  'onboarding.ready.title': 'Tudo pronto',
  'onboarding.ready.body': 'Crie a sua primeira automatização e execute-a sempre que quiser.',
  'onboarding.ready.tip': 'Comece por algo pequeno e reversível — ler e resumir em vez de submeter.',
  'onboarding.ready.create': 'Criar uma automatização',
};
