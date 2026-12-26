// The page behind a Paddle checkout link: /pay?_ptxn=txn_… Paddle.js reads the
// transaction from the address and opens its payment window over this page.
import { PADDLE_CLIENT_TOKEN, PADDLE_ENVIRONMENT } from './config.js';

const $ = (id) => document.getElementById(id);
function show(title, message, again = false) {
  $('title').textContent = title;
  $('message').textContent = message;
  $('again').hidden = !again;
}
$('again').onclick = () => location.reload();

let paid = false;
function onEvent(event) {
  if (event.name === 'checkout.completed') {
    paid = true;
    show('Payment received', 'Your account is updated within a minute. Go back to the extension.');
  } else if (event.name === 'checkout.closed' && !paid) {
    show('Payment not finished', 'You closed the payment window, and nothing was charged.', true);
  } else if (event.name === 'checkout.error') {
    show("The payment window couldn't open", 'Start the purchase again from the extension.');
  }
}

if (!new URLSearchParams(location.search).get('_ptxn')) {
  show('This link is incomplete', 'Start the purchase again from the extension.');
} else if (!window.Paddle || !PADDLE_CLIENT_TOKEN) {
  show("The payment window couldn't open", 'Turn off content blocking for this page, then reload it.');
} else {
  if (PADDLE_ENVIRONMENT === 'sandbox') window.Paddle.Environment.set('sandbox');
  window.Paddle.Initialize({ token: PADDLE_CLIENT_TOKEN, eventCallback: onEvent });
}
