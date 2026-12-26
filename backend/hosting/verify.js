// The sign-in page. The extension opens /verify?code=XXXX-XXXX. The person
// signs in with Google, or with a Firebase link we email, which comes back
// here. The signed-in ID token confirms the code with our server. The
// extension is polling, and signs in. One email is one account either way.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  GoogleAuthProvider, browserPopupRedirectResolver, initializeAuth, inMemoryPersistence,
  isSignInWithEmailLink, sendSignInLinkToEmail, signInWithEmailLink, signInWithPopup,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { SERVER_URL } from './config.js';

const EMAIL_KEY = 'sign-in-email';
const $ = (id) => document.getElementById(id);
const code = (new URLSearchParams(location.search).get('code') ?? '').toUpperCase();

const ERRORS = {
  'auth/invalid-email': "That email address doesn't look right.",
  'auth/missing-email': 'Enter your email address.',
  'auth/invalid-action-code': 'This link has already been used or has expired. Start again from the extension.',
  'auth/expired-action-code': 'This link has expired. Start again from the extension.',
  'auth/user-disabled': 'This account is disabled.',
  'auth/quota-exceeded': 'Too many sign-in emails were sent today. Try again tomorrow.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this page and try again.',
  'auth/account-exists-with-different-credential': 'You signed in with an email link before. Use the email link for this address.',
  'auth/network-request-failed': "Couldn't connect. Check your internet connection and try again.",
};
// Closing Google's window is a choice, not an error.
const CANCELLED = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']);
const explain = (err) => ERRORS[err?.code] ?? err?.shown ?? 'Something went wrong. Try again in a moment.';

function show({ title, message = '', button = null, withCode = false, google = false }) {
  $('title').textContent = title;
  document.title = title;
  $('message').textContent = message;
  $('message').hidden = !message;
  $('code').textContent = code;
  $('code-block').hidden = !withCode;
  $('google-block').hidden = !google;
  $('form').hidden = button === null;
  if (button !== null) $('submit').textContent = button;
  $('alert').hidden = true;
}

function alertWith(text) {
  $('alert').textContent = text;
  $('alert').hidden = false;
}

/** Runs `action` with the typed email on submit, once at a time. */
function onSubmit(action) {
  $('form').onsubmit = async (event) => {
    event.preventDefault();
    $('submit').disabled = true;
    $('alert').hidden = true;
    try { await action($('email').value.trim()); } catch (err) { alertWith(explain(err)); }
    $('submit').disabled = false;
  };
}

const withLink = async (auth, email) => confirm((await signInWithEmailLink(auth, email, location.href)).user);

/** Hands the signed-in person's token to our server, which confirms the code. */
async function confirm(user) {
  const res = await fetch(`${SERVER_URL}/auth/device/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ user_code: code, id_token: await user.getIdToken() }),
  }).catch(() => { throw { code: 'auth/network-request-failed' }; });
  if (res.status === 400) throw { shown: 'This code has expired. Start again from the extension.' };
  if (res.status === 429) throw { shown: 'Too many sign-ins from this network. Try again in an hour.' };
  if (!res.ok) throw { shown: "We couldn't sign you in. Start again from the extension." };
  localStorage.removeItem(EMAIL_KEY);
  // The link in the address bar is used up; don't leave it in the history.
  history.replaceState(null, '', '/verify');
  show({ title: "You're signed in", message: 'Go back to the extension. You can close this tab.' });
}

async function start() {
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
    show({ title: 'This link is incomplete', message: 'Start the sign-in again from the extension.' });
    return;
  }
  // Firebase Hosting serves the project's own settings here.
  const settings = await fetch('/__/firebase/init.json');
  if (!settings.ok) throw new Error('no Firebase settings');
  const auth = initializeAuth(initializeApp(await settings.json()), {
    persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver,
  });

  if (!isSignInWithEmailLink(auth, location.href)) {
    show({
      title: 'Sign in', withCode: true, google: true, button: 'Email me a sign-in link',
      message: 'No password needed. The first time, this opens your account.',
    });
    $('google').onclick = async () => {
      $('google').disabled = true;
      $('alert').hidden = true;
      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        await confirm((await signInWithPopup(auth, provider)).user);
      } catch (err) { if (!CANCELLED.has(err?.code)) alertWith(explain(err)); }
      $('google').disabled = false;
    };
    onSubmit(async (email) => {
      await sendSignInLinkToEmail(auth, email, { url: `${location.origin}/verify?code=${code}`, handleCodeInApp: true });
      localStorage.setItem(EMAIL_KEY, email);
      show({ title: 'Check your email', message: `We sent a sign-in link to ${email}. Open it within 10 minutes. If it isn't there, look in your spam folder.` });
    });
    return;
  }

  const stored = localStorage.getItem(EMAIL_KEY);
  if (stored) {
    show({ title: 'Signing you in', message: 'This takes a moment.' });
    try { await withLink(auth, stored); } catch (err) {
      show({ title: "We couldn't sign you in" });
      alertWith(explain(err));
    }
    return;
  }
  // Opened on another device, or sent by someone else. Never confirm the code
  // on its own here: it could belong to a stranger's extension.
  show({
    title: 'Confirm your email', withCode: true, button: 'Sign in',
    message: 'Enter the email address this link was sent to.',
  });
  onSubmit((email) => withLink(auth, email));
}

start().catch(() => {
  show({ title: "This page couldn't load", message: 'Check your internet connection and reload the page.' });
});
