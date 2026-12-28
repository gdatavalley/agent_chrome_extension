# Store listing, six languages

What goes in the **Store listing** tab, one block per language. In the
dashboard, pick the language at the top, then paste. Replace `[Product name]`
and `[Company]` first.

- **Title** and **summary** aren't typed in the dashboard. They come from the
  package (`public/_locales/<language>/messages.json`: `extName` up to 45
  characters, `extDescription` up to 132). The summaries below are the ones in
  the package now.
- **Category:** Workflow & Planning.
- **Screenshots:** `docs/store/screenshots/<language>/`, in the order of their
  numbers. Each language has its own.
- The text never names the company behind our credits (PROJECT.md, rule 13),
  and it lists no keywords: the store refuses both padding and superlatives.

If a price changes, change it here in all six languages
(`src/shared/offers.ts` holds the ones the product shows).

## English

Summary: An AI agent that does repetitive tasks on web pages for you, on the sites you allow. You see every step.

```text
[Product name] is an AI agent that does repetitive tasks on web pages for you, in your own browser and only on the sites you allow.

Describe a task in your own words, such as “Download this month’s invoices from the supplier portal”. The agent works through it on the page, with the accounts you’re already signed in to, and lists every step as it goes.

WHAT YOU CAN DO
• Save a task as an automation, and run it again with one click or on a schedule while Chrome is open.
• Ask for something once in General, and change course while the agent works.
• Collect repeating items, such as listings or prices, into a table you can download as CSV or Excel.

YOU STAY IN CONTROL
• The agent can use only the sites you allow, one by one. You can take access back whenever you like.
• New automations are read only until you decide otherwise.
• It stops and asks before actions such as paying, sending or deleting.
• Every step is listed in the side panel, and you can stop it at any time.
• While it works, Chrome shows a bar saying that debugging has started. That is how Chrome tells you that an extension is controlling a page.

WHAT HAPPENS TO YOUR DATA
• To do a task, the agent sends the texts, links and buttons of the page it is working on to an AI model. When that isn’t enough, it also sends a picture of the page.
• Password fields are left out. Card numbers, IBANs, other long numbers and API keys are removed or covered first. Names and other text aren’t.
• With credits, pages pass through our server and we don’t keep them. Our providers don’t train on them, and may keep them for up to 30 days to detect abuse.
• With your own API key, pages go straight to the provider you chose and never through us.
• Your automations, run history and collected data are kept on your computer, not with us.

WHAT IT COSTS
Installing the extension is free. To use it, choose one of these:
• Credits: a new account gets 10 free credits, enough for a short task. After that, 3,000 credits cost €6.99 ($6.99 in the US) and don’t expire.
• Your own API key: the first run is free, then a lifetime licence costs €15.99 ($15.99 in the US), paid once. You pay your provider for the model.
There is no subscription. [Company] sells the credits and the licence through Paddle. Google is not the seller.

GOOD TO KNOW
Some websites don’t allow automation. Check a site’s terms before you use the agent there.
Available in English, Italian, French, Spanish, German and Portuguese.
```

## Italian (it)

Summary: Un agente IA che svolge al posto tuo le attività ripetitive sulle pagine web, sui siti che autorizzi. Vedi ogni passaggio.

```text
[Product name] è un agente IA che svolge al posto tuo le attività ripetitive sulle pagine web, nel tuo browser e solo sui siti che autorizzi.

Descrivi un’attività con parole tue, per esempio «Scarica le fatture di questo mese dal portale fornitori». L’agente la svolge sulla pagina, con gli account a cui hai già effettuato l’accesso, ed elenca ogni passaggio.

COSA PUOI FARE
• Salva un’attività come automazione ed eseguila di nuovo con un clic, oppure a orari fissi mentre Chrome è aperto.
• Chiedi qualcosa una volta sola in Generale, e cambia rotta mentre l’agente lavora.
• Raccogli elementi che si ripetono, come annunci o prezzi, in una tabella da scaricare in CSV o Excel.

IL CONTROLLO RESTA A TE
• L’agente può usare solo i siti che autorizzi, uno per uno. Puoi togliere l’accesso quando vuoi.
• Le nuove automazioni sono in sola lettura finché non decidi diversamente.
• Si ferma e chiede prima di azioni come pagare, inviare o eliminare.
• Ogni passaggio è elencato nel pannello laterale e puoi fermare l’agente in qualsiasi momento.
• Mentre lavora, Chrome mostra una barra che dice che il debug è iniziato. È così che Chrome ti avvisa che un’estensione sta controllando una pagina.

COSA SUCCEDE AI TUOI DATI
• Per svolgere un’attività, l’agente invia a un modello di IA i testi, i link e i pulsanti della pagina su cui sta lavorando. Quando non basta, invia anche un’immagine della pagina.
• I campi password sono esclusi. I numeri di carta, gli IBAN, gli altri numeri lunghi e le chiavi API vengono prima tolti o coperti. I nomi e il resto del testo no.
• Con i crediti, le pagine passano dal nostro server e non le conserviamo. I nostri fornitori non le usano per l’addestramento e possono conservarle fino a 30 giorni per individuare abusi.
• Con la tua chiave API, le pagine vanno direttamente al provider che hai scelto e non passano mai da noi.
• Le automazioni, la cronologia delle esecuzioni e i dati raccolti restano sul tuo computer, non da noi.

QUANTO COSTA
Installare l’estensione è gratis. Per usarla, scegli una di queste due opzioni:
• Crediti: un nuovo account riceve 10 crediti gratuiti, sufficienti per una breve attività. Poi 3.000 crediti costano 6,99 € e non scadono.
• La tua chiave API: la prima esecuzione è gratuita, poi serve una licenza a vita da 15,99 €, che si paga una volta sola. Il modello lo paghi al tuo provider.
Non c’è nessun abbonamento. I crediti e la licenza li vende [Company] tramite Paddle. Il venditore non è Google.

DA SAPERE
Alcuni siti non consentono le automazioni. Controlla le condizioni di un sito prima di usare l’agente lì.
Disponibile in italiano, inglese, francese, spagnolo, tedesco e portoghese.
```

## French (fr)

Summary: Un agent IA qui fait pour vous les tâches répétitives sur les pages web, sur les sites que vous autorisez, étape par étape.

```text
[Product name] est un agent IA qui fait pour vous les tâches répétitives sur les pages web, dans votre propre navigateur et uniquement sur les sites que vous autorisez.

Décrivez une tâche avec vos mots, par exemple « Télécharger les factures du mois sur le portail fournisseurs ». L’agent s’en charge sur la page, avec les comptes auxquels vous êtes déjà connecté, et note chaque étape.

CE QUE VOUS POUVEZ FAIRE
• Enregistrez une tâche comme automatisation, puis relancez-la en un clic ou selon une planification, tant que Chrome est ouvert.
• Demandez quelque chose une seule fois dans Général, et changez de cap pendant que l’agent travaille.
• Collectez des éléments répétés, comme des annonces ou des prix, dans un tableau à télécharger en CSV ou Excel.

VOUS GARDEZ LE CONTRÔLE
• L’agent n’utilise que les sites que vous autorisez, un par un. Vous pouvez retirer l’accès quand vous voulez.
• Les nouvelles automatisations sont en lecture seule tant que vous n’en décidez pas autrement.
• Il s’arrête et demande avant des actions comme payer, envoyer ou supprimer.
• Chaque étape figure dans le panneau latéral, et vous pouvez arrêter l’agent à tout moment.
• Pendant qu’il travaille, Chrome affiche une barre indiquant que le débogage a commencé. C’est ainsi que Chrome vous signale qu’une extension contrôle une page.

CE QUE DEVIENNENT VOS DONNÉES
• Pour accomplir une tâche, l’agent envoie à un modèle d’IA les textes, les liens et les boutons de la page sur laquelle il travaille. Quand cela ne suffit pas, il envoie aussi une image de la page.
• Les champs de mot de passe sont exclus. Les numéros de carte, les IBAN, les autres numéros longs et les clés API sont d’abord retirés ou masqués. Les noms et le reste du texte ne le sont pas.
• Avec les crédits, les pages passent par notre serveur et nous ne les conservons pas. Nos fournisseurs ne les utilisent pas pour entraîner leurs modèles et peuvent les conserver jusqu’à 30 jours pour détecter les abus.
• Avec votre propre clé API, les pages vont directement au fournisseur que vous avez choisi et ne passent jamais par nous.
• Vos automatisations, l’historique des exécutions et les données collectées restent sur votre ordinateur, pas chez nous.

COMBIEN ÇA COÛTE
L’installation est gratuite. Pour utiliser l’extension, choisissez l’une de ces options :
• Crédits : un nouveau compte reçoit 10 crédits gratuits, assez pour une courte tâche. Ensuite, 3 000 crédits coûtent 6,99 € et n’expirent pas.
• Votre propre clé API : la première exécution est gratuite, puis une licence à vie coûte 15,99 €, à payer une seule fois. Vous payez le modèle à votre fournisseur.
Il n’y a pas d’abonnement. [Company] vend les crédits et la licence par l’intermédiaire de Paddle. Google n’est pas le vendeur.

BON À SAVOIR
Certains sites n’autorisent pas l’automatisation. Vérifiez les conditions d’un site avant d’y utiliser l’agent.
Disponible en français, anglais, italien, espagnol, allemand et portugais.
```

## Spanish (es)

Summary: Un agente de IA que hace por ti tareas repetitivas en páginas web, en los sitios que autorices. Ves cada paso.

```text
[Product name] es un agente de IA que hace por ti tareas repetitivas en páginas web, en tu propio navegador y solo en los sitios que autorices.

Describe una tarea con tus palabras, por ejemplo «Descargar las facturas de este mes del portal de proveedores». El agente la lleva a cabo en la página, con las cuentas en las que ya has iniciado sesión, y anota cada paso.

QUÉ PUEDES HACER
• Guarda una tarea como automatización y vuelve a ejecutarla con un clic o a una hora programada, mientras Chrome esté abierto.
• Pide algo una sola vez en General y cambia de rumbo mientras el agente trabaja.
• Recopila elementos que se repiten, como anuncios o precios, en una tabla que puedes descargar en CSV o Excel.

TÚ TIENES EL CONTROL
• El agente solo puede usar los sitios que autorices, uno a uno. Puedes retirar el acceso cuando quieras.
• Las automatizaciones nuevas son de solo lectura mientras no decidas otra cosa.
• Se detiene y pregunta antes de acciones como pagar, enviar o eliminar.
• Cada paso aparece en el panel lateral y puedes detener el agente en cualquier momento.
• Mientras trabaja, Chrome muestra una barra que indica que ha empezado la depuración. Así te avisa Chrome de que una extensión está controlando una página.

QUÉ PASA CON TUS DATOS
• Para hacer una tarea, el agente envía a un modelo de IA los textos, enlaces y botones de la página en la que trabaja. Cuando no basta, también envía una imagen de la página.
• Los campos de contraseña quedan fuera. Los números de tarjeta, los IBAN, otros números largos y las claves de API se quitan o se tapan antes. Los nombres y el resto del texto no.
• Con créditos, las páginas pasan por nuestro servidor y no las guardamos. Nuestros proveedores no entrenan con ellas y pueden guardarlas hasta 30 días para detectar abusos.
• Con tu propia clave de API, las páginas van directamente al proveedor que hayas elegido y nunca pasan por nosotros.
• Tus automatizaciones, el historial de ejecuciones y los datos recopilados se quedan en tu ordenador, no con nosotros.

CUÁNTO CUESTA
Instalar la extensión es gratis. Para usarla, elige una de estas opciones:
• Créditos: una cuenta nueva recibe 10 créditos gratis, suficientes para una tarea corta. Después, 3000 créditos cuestan 6,99 € y no caducan.
• Tu propia clave de API: la primera ejecución es gratis y después hace falta una licencia de por vida de 15,99 €, que se paga una sola vez. El modelo se lo pagas a tu proveedor.
No hay suscripción. [Company] vende los créditos y la licencia a través de Paddle. Google no es el vendedor.

CONVIENE SABER
Algunos sitios no permiten la automatización. Consulta las condiciones de un sitio antes de usar el agente en él.
Disponible en español, inglés, italiano, francés, alemán y portugués.
```

## German (de)

Summary: Ein KI-Agent, der wiederkehrende Aufgaben auf Webseiten erledigt, nur auf Websites, die Sie erlauben. Sie sehen jeden Schritt.

```text
[Product name] ist ein KI-Agent, der wiederkehrende Aufgaben auf Webseiten für Sie erledigt, in Ihrem eigenen Browser und nur auf den Websites, die Sie erlauben.

Beschreiben Sie eine Aufgabe in eigenen Worten, zum Beispiel „Die Rechnungen dieses Monats aus dem Lieferantenportal herunterladen“. Der Agent erledigt sie auf der Seite, mit den Konten, bei denen Sie schon angemeldet sind, und hält jeden Schritt fest.

WAS SIE TUN KÖNNEN
• Speichern Sie eine Aufgabe als Automatisierung und führen Sie sie mit einem Klick oder nach Zeitplan erneut aus, solange Chrome geöffnet ist.
• Geben Sie in Allgemein eine einmalige Aufgabe und ändern Sie die Richtung, während der Agent arbeitet.
• Sammeln Sie wiederkehrende Einträge wie Anzeigen oder Preise in einer Tabelle, die Sie als CSV oder Excel herunterladen.

SIE BEHALTEN DIE KONTROLLE
• Der Agent nutzt nur die Websites, die Sie einzeln erlauben. Sie können den Zugriff jederzeit entziehen.
• Neue Automatisierungen dürfen nur lesen, bis Sie etwas anderes festlegen.
• Er stoppt und fragt vor Aktionen wie Bezahlen, Senden oder Löschen.
• Jeder Schritt steht in der Seitenleiste, und Sie können den Agenten jederzeit stoppen.
• Während er arbeitet, zeigt Chrome eine Leiste an, dass das Debugging gestartet wurde. So weist Chrome darauf hin, dass eine Erweiterung eine Seite steuert.

WAS MIT IHREN DATEN GESCHIEHT
• Für eine Aufgabe sendet der Agent die Texte, Links und Buttons der Seite, an der er arbeitet, an ein KI-Modell. Reicht das nicht, sendet er auch ein Bild der Seite.
• Passwortfelder bleiben außen vor. Kartennummern, IBANs, andere lange Nummern und API-Schlüssel werden vorher entfernt oder geschwärzt. Namen und der übrige Text nicht.
• Mit Credits laufen die Seiten über unseren Server, und wir speichern sie nicht. Unsere Anbieter trainieren nicht damit und können sie bis zu 30 Tage aufbewahren, um Missbrauch zu erkennen.
• Mit Ihrem eigenen API-Schlüssel gehen die Seiten direkt an den Anbieter, den Sie gewählt haben, und nie über uns.
• Ihre Automatisierungen, der Verlauf und die gesammelten Daten bleiben auf Ihrem Computer, nicht bei uns.

WAS ES KOSTET
Die Installation ist kostenlos. Zur Nutzung wählen Sie eine dieser Möglichkeiten:
• Credits: Ein neues Konto erhält 10 kostenlose Credits, genug für eine kurze Aufgabe. Danach kosten 3.000 Credits 6,99 € und verfallen nicht.
• Ihr eigener API-Schlüssel: Die erste Ausführung ist kostenlos, danach kostet eine unbefristete Lizenz einmalig 15,99 €. Das Modell bezahlen Sie bei Ihrem Anbieter.
Es gibt kein Abonnement. [Company] verkauft die Credits und die Lizenz über Paddle. Google ist nicht der Verkäufer.

GUT ZU WISSEN
Manche Websites erlauben keine Automatisierung. Prüfen Sie die Bedingungen einer Website, bevor Sie den Agenten dort einsetzen.
Verfügbar auf Deutsch, Englisch, Italienisch, Französisch, Spanisch und Portugiesisch.
```

## Portuguese, Portugal (pt_PT)

Summary: Um agente de IA que faz por si tarefas repetitivas em páginas web, nos sites que autorizar. Vê cada passo.

```text
[Product name] é um agente de IA que faz por si tarefas repetitivas em páginas web, no seu próprio navegador e apenas nos sites que autorizar.

Descreva uma tarefa por palavras suas, por exemplo «Descarregar as faturas deste mês do portal de fornecedores». O agente executa-a na página, com as contas em que já tem sessão iniciada, e regista cada passo.

O QUE PODE FAZER
• Guarde uma tarefa como automatização e volte a executá-la com um clique ou segundo um agendamento, enquanto o Chrome estiver aberto.
• Peça algo uma única vez em Geral e mude de rumo enquanto o agente trabalha.
• Recolha elementos que se repetem, como anúncios ou preços, numa tabela que pode descarregar em CSV ou Excel.

O CONTROLO É SEU
• O agente só pode usar os sites que autorizar, um a um. Pode retirar o acesso quando quiser.
• As novas automatizações são só de leitura até decidir o contrário.
• Para e pergunta antes de ações como pagar, enviar ou eliminar.
• Cada passo aparece no painel lateral e pode parar o agente a qualquer momento.
• Enquanto trabalha, o Chrome mostra uma barra a indicar que a depuração começou. É assim que o Chrome avisa que uma extensão está a controlar uma página.

O QUE ACONTECE AOS SEUS DADOS
• Para fazer uma tarefa, o agente envia a um modelo de IA os textos, os links e os botões da página em que está a trabalhar. Quando isso não chega, envia também uma imagem da página.
• Os campos de palavra-passe ficam de fora. Os números de cartão, os IBAN, outros números longos e as chaves de API são primeiro retirados ou tapados. Os nomes e o resto do texto não são.
• Com créditos, as páginas passam pelo nosso servidor e não as guardamos. Os nossos fornecedores não treinam com elas e podem guardá-las até 30 dias para detetar abusos.
• Com a sua própria chave de API, as páginas vão diretamente para o fornecedor que escolheu e nunca passam por nós.
• As suas automatizações, o histórico de execuções e os dados recolhidos ficam no seu computador, não connosco.

QUANTO CUSTA
Instalar a extensão é gratuito. Para a usar, escolha uma destas opções:
• Créditos: uma conta nova recebe 10 créditos gratuitos, suficientes para uma tarefa curta. Depois, 3000 créditos custam 6,99 € e não expiram.
• A sua própria chave de API: a primeira execução é gratuita e depois é necessária uma licença vitalícia de 15,99 €, paga uma única vez. O modelo é pago ao seu fornecedor.
Não há subscrição. [Company] vende os créditos e a licença através da Paddle. A Google não é o vendedor.

CONVÉM SABER
Alguns sites não permitem automatização. Consulte as condições de um site antes de usar lá o agente.
Disponível em português, inglês, italiano, francês, espanhol e alemão.
```
