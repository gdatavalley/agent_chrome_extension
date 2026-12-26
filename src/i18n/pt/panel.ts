// The side panel: the run viewer for automations and General conversations
// (see common.ts for conventions). Mono status lines are lower case on
// purpose; they sit beside step numbers and costs.
import type { panel as en } from '../en/panel';

export const panel: { readonly [K in keyof typeof en]: string } = {
  // Every screen.
  'panel.settings': 'Definições',
  'panel.noRun': 'Ainda não há nenhuma execução para mostrar.',
  'panel.reading': 'A ler a página…',
  'panel.working': 'A tratar disso…',
  'panel.stoppedAfter': 'Parado após {steps}',
  'panel.stop': 'Parar',
  'panel.resume': 'Retomar',
  'panel.done': 'Concluído',
  'panel.viewData': 'Ver dados',
  'panel.readOnlyOn': 'só leitura ativado',
  'panel.readOnlyOff': 'só leitura desativado',
  'panel.stepN': 'passo {n}',

  // An automation's setup run, choosing the columns.
  'panel.setup.title': 'A configurar as colunas',
  'panel.setup.nothingSaved': 'ainda nada guardado',
  'panel.setup.untilConfirm': 'nada muda até confirmar',
  'panel.setup.cancel': 'Cancelar configuração',
  'panel.newRows': 'novas nesta execução',

  // Paused because the agent lost the tab.
  'panel.paused': 'Em pausa',
  'panel.detached.devtools': 'O DevTools tomou conta deste separador, por isso o agente perdeu o controlo.',
  'panel.detached.closed': 'O separador foi fechado, por isso o agente perdeu o controlo.',
  'panel.detached.dismissed': 'A barra de depuração foi fechada, por isso o agente perdeu o controlo.',
  'panel.detached.nothingLost': 'Nada se perdeu — pode continuar a partir do passo {n}.',

  // Paused because the hosted sign-in expired.
  'panel.signIn.title': 'É preciso iniciar sessão',
  'panel.signIn.body': 'A sua sessão expirou. A execução está em pausa no passo {n} e retoma quando voltar a iniciar sessão.',
  'panel.signIn.button': 'Iniciar sessão',

  // General conversation: header lines.
  'panel.general.title': 'Geral',
  'panel.general.archived': 'Arquivada',
  'panel.general.canUse': 'pode usar  {sites}',
  'panel.general.noSites': 'ainda sem sites aprovados',
  'panel.general.noStepLimit': 'sem limite de passos',
  'panel.general.collectOn': 'recolher dados ativado',
  'panel.general.approvalsOn': 'aprovações ativadas',
  'panel.general.tokensUsed': 'Tokens usados',
  'panel.general.tokens': '{used} de {limit} tokens',

  // Under each Done row in a conversation.
  'panel.done.saveAsAutomation': 'Guardar como automatização',
  'panel.done.downloadCsv': 'Transferir CSV',
  'panel.done.tableGone': 'Essa tabela já não existe.',

  // A conversation's status line under the step log.
  'panel.status.picking': 'Em pausa no passo {n}. Nada é guardado até confirmar ou indicar abaixo o que alterar.',
  'panel.status.waiting': 'Em pausa no passo {n}. Nada se perde: continua a partir daí quando responder e, até lá, não mexe no separador.',
  'panel.status.stopped': 'Parado no passo {n}. Envie outra instrução para continuar.',
  'panel.status.stuck': 'Não foi possível avançar. Reformule ou diga abaixo o que tentar.',

  // The instruction box at the bottom of a conversation.
  'panel.composer.limitWarning': 'Esta conversa já usou {used} dos seus {limit} tokens. Aos {limit} é arquivada e começa uma nova. Cada passo reenvia a conversa até aqui, por isso uma nova também custa menos.',
  'panel.composer.answer': 'Responda ou dê uma nova instrução',
  'panel.composer.add': 'Adicione uma instrução',
  'panel.composer.changeCourse': 'Acrescente algo à instrução ou mude de rumo',
  'panel.composer.another': 'Dê outra instrução',
  'panel.composer.send': 'Enviar',
  'panel.collect.ariaOn': 'Recolher dados, ativado',
  'panel.collect.ariaOff': 'Recolher dados, desativado',
  'panel.collect.on': 'Recolher dados — ativado',
  'panel.collect.off': 'Recolher dados — desativado',
  'panel.collect.infoLabel': 'O que faz Recolher dados',

  // A conversation archived at its token limit.
  'panel.archived.note': 'Ainda pode ler esta conversa e transferir os dados, mas já não pode enviar-lhe instruções.',
  'panel.archived.newConversation': 'Iniciar uma nova conversa',
  'panel.archived.sameSettings': 'Os mesmos sites e definições, sem este histórico.',
  'panel.archived.start': 'Iniciar',

  // Confirm gate. The detail and approve button come from the step log
  // (gate.detail.*, gate.approve.*).
  'panel.gate.title': 'Precisa da sua aprovação',
  'panel.gate.irreversible': 'Esta ação não pode ser anulada.',
  'panel.gate.stop': 'Parar aqui',

  // An automation that couldn't make progress.
  'panel.stuck.tried': 'O que tentei',
  'panel.stuck.triedDefault': 'Procurei o elemento de que a tarefa precisa',
  'panel.stuck.retried': 'Esperei e tentei de novo',
  'panel.stuck.help': 'O que ajudaria',
  'panel.stuck.helpText': 'Mostre-me onde clicar ou descreva-o de outra forma.',
  'panel.stuck.showMe': 'Mostrar-me',
  'panel.stuck.rephrase': 'Reformular',

  // Out of hosted credits. {credits} and {price} are filled in.
  'panel.credits.title': 'Ficou sem créditos',
  'panel.credits.body': 'Esta execução parou no passo {n}. Nada se perdeu — retoma a partir daí quando carregar créditos.',
  'panel.credits.topUp': 'Carregar — {credits} por {price}',
  'panel.credits.upgrade': 'Passar para Pro — {credits}/mês',
  'panel.credits.ownKey': 'Ou <b>use a sua própria chave de API</b> e execute sem créditos.',

  // An automation run that finished.
  'panel.complete.notSaved': 'A automatização ainda não está guardada. Volte ao separador Nova automatização e clique em Guardar.',
  'panel.complete.runAgain': 'Executar novamente',
  'panel.complete.fullLog': 'Ver registo completo',

  // Blocked: the run needs a site the user hasn't approved. <host> wraps
  // the site's address.
  'panel.blocked.title': 'Sem acesso a este site',
  'panel.blocked.general': 'O agente quer abrir <host>{host}</host>, que não é um dos seus sites aprovados. Fica à espera aqui até decidir.',
  'panel.blocked.automation': 'Esta automatização precisa de permissão para <host>{host}</host> antes de poder ser executada.',
  'panel.blocked.revoke': 'Pode revogar o acesso a qualquer momento nas Definições.',
  'panel.blocked.revokeGeneral': 'Pode revogar o acesso a qualquer momento nas Definições. Ou diga abaixo o que deve fazer em vez disso.',
  'panel.blocked.grant': 'Conceder acesso',
  'panel.blocked.notNow': 'Agora não',
  'panel.blocked.granted': 'Acesso já concedido',

  // Footer while an automation runs, and the spend meter otherwise.
  'panel.footer.notStarted': 'não iniciada',
  'panel.footer.progress': 'passo {n} de {max} · {cost}',
  'panel.meter.byok': '{tokens}K tokens · {usd} este mês',
  'panel.meter.yourKey': 'a sua chave',
  'panel.meter.mock': 'fornecedor mock',
  'panel.meter.nothingSpent': 'nada está a ser gasto',
};
