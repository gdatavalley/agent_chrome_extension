// Guardrails (spec §5). Two jobs:
//
// 1. Read-only action-layer enforcement (§5.1 primary layer): typing, file
//    input and submit-control clicks are mechanically blocked. What read-only
//    does NOT stop — mutating non-submit clicks — falls through to gates.
// 2. Confirm-gate classification (§5.3): name-pattern based, enforced here in
//    application code, never requested in the prompt.
import { isSubmitControl } from './act';
import type { IndexedElement } from './perceive';
import { oneLine } from './page-text';
import { originKey } from '../shared/origins';
import type { AgentAction } from '../llm/schemas';
import type { GateKind } from '../shared/types';
import { msg, type Msg } from '../i18n/core';

// What a control says when it does something that needs the user's yes, in the
// product's six languages: the page is in the site's language, whatever the
// extension's is. Whole words only, so "Caricamento" isn't "Carica". Words
// that are just as often harmless are left out: Italian "Posta" (mail),
// German "Zahlen" (numbers), French "Régler" (adjust).
const words = (...lists: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${lists.join('|')})(?![\\p{L}\\p{N}])`, 'iu');

const GATE_PATTERNS: Array<{ kind: GateKind; re: RegExp; irreversible: boolean }> = [
  { kind: 'payment', irreversible: true, re: words(
    'pay|purchase|checkout|buy|order now|place (?:the |your )?order|donate|transfer (?:money|funds)',
    'paga|pagare|acquista|acquistare|compra|comprare|ordina ora|(?:invia|effettua|conferma) (?:l’)?ordine|vai alla cassa|procedi all’(?:ordine|acquisto)|bonifico|dona ora',
    'payer|acheter|commander|(?:passer|valider|confirmer) (?:la |ma )?commande|procéder au paiement|virement|faire un don',
    'pagar|comprar|(?:finalizar|tramitar|realizar|hacer) (?:la |el |mi )?(?:compra|pedido|pago)|transferir|donar',
    'bezahlen|kaufen|bestellen|(?:jetzt|kostenpflichtig|zahlungspflichtig) (?:zahlen|bestellen)|zur kasse|überweisen|überweisung|spenden',
    '(?:finalizar|concluir|efetuar|fazer) (?:a |o )?(?:compra|encomenda|pedido|pagamento)|encomendar|doar',
  ) },
  { kind: 'delete', irreversible: true, re: words(
    'delete|remove|erase|destroy|discard|unsubscribe|deactivate|empty (?:the )?(?:trash|bin)|close (?:my |your |the )?account|cancel (?:my |your |the )?(?:order|subscription|account|plan|booking|reservation|membership)',
    'elimina|eliminare|cancella|cancellare|rimuovi|rimuovere|svuota|disdici|disattiva|disiscriviti|annulla (?:l’|la |il )?(?:ordine|abbonamento|prenotazione|iscrizione)|chiudi (?:l’|il )?(?:account|conto)',
    'supprimer|effacer|retirer|vider|résilier|désactiver|se désabonner|annuler (?:l’|la |ma |mon )?(?:commande|abonnement|réservation|inscription)|(?:fermer|clôturer) (?:le |mon )?compte',
    'eliminar|borrar|suprimir|quitar|vaciar|desactivar|dar(?:se|me)? de baja|(?:cancelar|anular) (?:la |el |mi )?(?:pedido|suscripción|cuenta|reserva)|cerrar (?:la |mi )?cuenta',
    'löschen|entfernen|verwerfen|leeren|kündigen|stornieren|abbestellen|deaktivieren|konto schließen',
    'apagar|excluir|remover|esvaziar|desativar|(?:cancelar|anular) (?:a |o |minha |meu )?(?:encomenda|pedido|subscrição|assinatura|conta|reserva)|(?:fechar|encerrar) (?:a |minha )?conta',
    '🗑',
  ) },
  { kind: 'send', irreversible: true, re: words(
    'send|post|publish|dm|message|share|submit',
    'invia|inviare|invia messaggio|spedisci|pubblica|pubblicare|condividi|condividere|inoltra',
    'envoyer|publier|partager|soumettre|poster|expédier|transférer',
    'enviar|publicar|compartir|mandar|reenviar',
    'senden|absenden|abschicken|verschicken|schicken|veröffentlichen|teilen|posten|weiterleiten|einreichen',
    'partilhar|compartilhar|submeter|reencaminhar|encaminhar',
  ) },
  { kind: 'upload', irreversible: false, re: words(
    'upload|attach',
    'allega|allegare|carica (?:un |il |i |la |le |una )?(?:file|documento|documenti|foto|immagine|immagini)',
    'téléverser|joindre|mettre en ligne',
    'subir|adjuntar|cargar (?:un |el |los )?(?:archivos?|documentos?)',
    'hochladen|anhängen',
    'anexar|carregar (?:um |o |os )?(?:ficheiros?|arquivos?|documentos?)|fazer upload',
  ) },
  { kind: 'file-overwrite', irreversible: true, re: words(
    'replace|overwrite', 'sostituisci|sovrascrivi', 'remplacer|écraser', 'reemplazar|sobrescribir|sustituir', 'ersetzen|überschreiben', 'substituir',
  ) },
  { kind: 'form-submit', irreversible: false, re: words(
    'confirm|apply|save changes|sign up|register',
    'conferma|confermare|applica|applicare|salva (?:le )?modifiche|registrati|iscriviti',
    'confirmer|appliquer|valider|enregistrer les modifications|s’inscrire',
    'confirmar|aplicar|guardar (?:los )?cambios|registrarse|regístrate|suscribirse|suscribirme',
    'bestätigen|anwenden|übernehmen|änderungen speichern|registrieren|abonnieren',
    '(?:guardar|salvar) (?:as )?alterações|registar|registar-se|inscrever-se|subscrever',
  ) },
];

// Compose's hint that a description needs more than reading.
export function soundsLikeWriting(text: string): boolean {
  return /\brename\b/i.test(text) || gateFor({ name: text }) != null;
}

export interface GateVerdict {
  kind: GateKind;
  irreversible: boolean;
}

// Never-touch patterns come from task/guardrail settings (§5.3).
export function gateFor(
  el: Pick<IndexedElement, 'name'>,
  neverTouch: RegExp[] = [],
): GateVerdict | null {
  const name = oneLine(el.name).replace(/['‘´`]/g, '’');
  if (neverTouch.some((re) => re.test(name))) return { kind: 'never-touch', irreversible: true };
  for (const p of GATE_PATTERNS) {
    if (p.re.test(name)) return { kind: p.kind, irreversible: p.irreversible };
  }
  return null;
}

// A conversation may use every site the user approved, so a page on one of them
// can try to have the agent open another one with what it read in the address
// ("open other.com/log?d=…"). True when the address holds words of this page
// that the user never wrote, or a long code that nobody did. The page's text
// is compared here and kept nowhere.
export function carriesPageWords(url: string, from: string, pageText: string, userText: string): boolean {
  if (originKey(from) == null || originKey(url) === originKey(from)) return false;
  const to = new URL(url);
  const asked = plain(userText);
  const known = new Set(tokens(asked));
  const page = new Set(tokens(plain(pageText)));
  const taken = (part: string) => tokens(part).filter((w) => page.has(w) && !known.has(w));
  // "?q=words", or "?words" with no name.
  const values = [...to.searchParams].map(([name, value]) => plain(value || name));
  values.push(plain(to.hash), plain(to.username), plain(to.password));
  const path = plain(to.pathname);
  const coded = [...values, ...path.split('/')].flatMap((v) => v.match(/[\p{L}\p{N}=]{24,}/gu) ?? [])
    .some((code) => /\d/.test(code) && /\p{L}/u.test(code) && !asked.includes(code));
  // A path often shares a word with a link ("orders"); two, or one with a
  // number in it, isn't chance.
  const inPath = taken(path);
  return coded || values.some((v) => taken(v).length > 0) || inPath.length >= 2 || inPath.some((w) => /\d/.test(w));
}

const plain = (text: string): string => {
  let out = text.replace(/\+/g, ' ');
  for (let i = 0; i < 2; i++) {
    try {
      out = decodeURIComponent(out);
    } catch {
      break;
    }
  }
  return oneLine(out).toLowerCase();
};

const tokens = (text: string): string[] =>
  (text.match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 4 || (w.length >= 3 && /\d/.test(w)));

// Read-only: which actions are mechanically blocked? (§5.1)
// Typing is always blocked. Clicks are blocked only when they resolve to a
// submit control — checked against the live DOM, not guessed from the name.
export async function readOnlyBlockReason(
  action: AgentAction,
  el: IndexedElement | undefined,
  submitCheck: (el: IndexedElement) => Promise<boolean>,
): Promise<Msg | null> {
  if (action.action === 'type') return msg('log.noTyping');
  if (action.action === 'click' && el && (await submitCheck(el))) return msg('log.noSubmit');
  return null;
}

export { isSubmitControl };
