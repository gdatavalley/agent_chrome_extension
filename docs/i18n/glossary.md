# Translation glossary and reviewer brief

The product ships in English, Italian, French, Spanish, German and European
Portuguese. English is the source (`src/i18n/en/*.ts`); each other language is
a folder with the same files (`src/i18n/it/*.ts` and so on) that must contain
every key.

## For reviewers

What to send a reviewer: `how-to-review.md`, their sheet, their language's part
of `docs/store/listing.md`, and this file.

1. Run `npm run i18n:sheet` just before sending. It writes one spreadsheet per
   language to `docs/i18n/review/review-<lang>.xlsx`.
2. Each row is one text: where it appears, the English, the translation, and two
   empty columns, **Suggested change** and **Comment**. Fill those in; don't edit
   the translation column.
3. Yellow cells are identical to the English. That's often right (a brand name,
   "OK"), sometimes a text nobody translated.
4. Look hardest at these, where a wrong word costs the user something:
   - approvals before a payment, a deletion or a form submission ("Needs your
     approval", "This can't be undone.");
   - anything about credits, money or tokens;
   - Read only, Collect data and the site reminder;
   - deleting an automation, collected data or the account.

Things that look untranslated on purpose:

- `{name}` placeholders: the program fills them in. Keep each one, move it
  wherever the sentence needs it.
- `<b>…</b>`, `<link>…</link>` and similar tags: they mark bold text or a link.
  Keep the tags around the matching words.
- Element references like `⟨button #12⟩`, page text, URLs, file names, model
  names (gpt-5.4-mini), "OpenAI", keyboard shortcuts.
- Old run history recorded before the translation stays in English.

## Copy rules (every language)

These come from the UI spec (§14) and apply to every translation:

- **Sentence case.** Only the first word and proper nouns get a capital.
  German nouns keep their capitals, as German requires.
- **No exclamation marks, no "please".** Not *per favore*, *s'il vous plaît*,
  *por favor* or *bitte*. Not "successfully" (*con successo*, *avec succès*,
  *correctamente*, *erfolgreich*, *com sucesso*).
- **Short and active, verb first.** "Delete remembered pages", not "Deletion of
  remembered pages".
- **The agent never says "I".** Its log reports actions: "Clicked Invoices".
  Use the form each language uses for a log or a receipt (a past participle or
  a short past tense), not a first-person sentence. The one exception is the
  stuck screen's "What I tried".
- **An action keeps its name.** The button "Approve" produces the log row
  "Approved"; translate both with the same verb.
- **Errors say what happened and what to do**, in one sentence, no "Error:".
- **Keep it about as long as the English.** The side panel is 360 px wide.
  German and French run longer; shorten the wording before abbreviating.
- **Write for the person using the product.** No notes about what isn't
  built yet, and no words from the code ("LLM", "origin", "escalation",
  "Web Crypto"). If the English has one, flag it in the Comment column.
- **Never name the company behind our credits.** Say "our providers" (*i
  nostri fornitori*, *nos fournisseurs*, *nuestros proveedores*, *unsere
  Anbieter*, *os nossos fornecedores*). Only the own-key screens, where the
  user picks a provider and pastes its key, name OpenAI and the others.

## How to address the user

| Language | Form | Example |
|---|---|---|
| Italian | *tu*, informal | "Scegli le colonne" |
| French | *vous*, formal | "Choisissez les colonnes" |
| Spanish | *tú*, informal, Spain | "Elige las columnas" |
| German | *Sie*, formal | "Wählen Sie die Spalten" |
| Portuguese | European Portuguese, neutral-polite: *você* implied, never stated; avoid Brazilian forms (*tela*, *usuário*, *arquivo*) | "Escolha as colunas" |

Buttons and menu actions follow each language's usual interface convention:

| Language | Buttons | Example |
|---|---|---|
| Italian | *tu* imperative | "Salva", "Conferma le colonne" |
| French | infinitive | "Enregistrer", "Confirmer les colonnes" |
| Spanish | infinitive | "Guardar", "Confirmar las columnas" |
| German | infinitive | "Speichern", "Spalten bestätigen" |
| Portuguese | infinitive | "Guardar", "Confirmar as colunas" |

The form in the table above is for sentences that address the user.

## Terms

One translation per term, everywhere. If a term reads badly in a sentence,
rephrase the sentence, don't swap the term.

| English | Italian | French | Spanish | German | Portuguese (PT) |
|---|---|---|---|---|---|
| General (the conversation area) | Generale | Général | General | Allgemein | Geral |
| automation | automazione | automatisation | automatización | Automatisierung | automatização |
| conversation | conversazione | conversation | conversación | Unterhaltung | conversa |
| run (noun) | esecuzione | exécution | ejecución | Ausführung | execução |
| step | passaggio | étape | paso | Schritt | passo |
| agent | agente | agent | agente | Agent | agente |
| Read only | Sola lettura | Lecture seule | Solo lectura | Nur lesen | Só leitura |
| Collect data | Raccogli dati | Collecter des données | Recopilar datos | Daten sammeln | Recolher dados |
| column | colonna | colonne | columna | Spalte | coluna |
| row | riga | ligne | fila | Zeile | linha |
| collected data / table | dati raccolti / tabella | données collectées / tableau | datos recopilados / tabla | gesammelte Daten / Tabelle | dados recolhidos / tabela |
| Approve / approved | Approva / approvato | Approuver / approuvé | Aprobar / aprobado | Genehmigen / genehmigt | Aprovar / aprovado |
| Needs your approval | Serve la tua approvazione | Votre approbation est requise | Necesita tu aprobación | Ihre Genehmigung ist erforderlich | Precisa da sua aprovação |
| Stop | Ferma | Arrêter | Detener | Stoppen | Parar |
| stuck (couldn't make progress) | bloccato | bloqué | atascado | festgefahren | bloqueado |
| remembered path | percorso memorizzato | parcours mémorisé | ruta memorizada | gespeicherter Ablauf | percurso memorizado |
| allowed sites | siti consentiti | sites autorisés | sitios permitidos | erlaubte Websites | sites permitidos |
| schedule / scheduled | pianificazione / pianificato | planification / planifié | programación / programado | Zeitplan / geplant | agendamento / agendado |
| missed run | esecuzione saltata | exécution manquée | ejecución perdida | verpasste Ausführung | execução falhada |
| credits | crediti | crédits | créditos | Credits | créditos |
| licence (one payment, lifetime) | licenza (a vita) | licence (à vie) | licencia (de por vida) | Lizenz (unbefristet) | licença (vitalícia) |
| your own key | la tua chiave | votre propre clé | tu propia clave | Ihr eigener Schlüssel | a sua própria chave |
| tokens | token | tokens | tokens | Token | tokens |
| screenshot | screenshot | capture d'écran | captura de pantalla | Screenshot | captura de ecrã |
| side panel | pannello laterale | panneau latéral | panel lateral | Seitenleiste | painel lateral |
| tab (browser) | scheda | onglet | pestaña | Tab | separador |
| Settings | Impostazioni | Paramètres | Ajustes | Einstellungen | Definições |
| archive / archived | archivia / archiviata | archiver / archivée | archivar / archivada | archivieren / archiviert | arquivar / arquivada |
| guardrails | limiti di sicurezza | garde-fous | límites de seguridad | Schutzregeln | limites de segurança |
| Match Chrome | Come Chrome | Comme Chrome | Como Chrome | Wie Chrome | Como o Chrome |
| Light / Dark | Chiaro / Scuro | Clair / Sombre | Claro / Oscuro | Hell / Dunkel | Claro / Escuro |
| Navy / Black (dark styles) | Blu notte / Nero | Bleu nuit / Noir | Azul marino / Negro | Marineblau / Schwarz | Azul-marinho / Preto |

Not translated: Browser Agent, Chrome, OpenAI, model ids, CSV, Excel, ZIP,
URL, "mock".
