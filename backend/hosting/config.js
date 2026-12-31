// Settings of the hosted pages. All of these are public: they reach every
// visitor. Secrets live in Secret Manager only.

// The Cloud Run service, without a trailing slash.
export const SERVER_URL = 'https://backend-883243986945.europe-west1.run.app';

// Paddle's client-side token, made to be public. 'sandbox' or 'production'.
export const PADDLE_ENVIRONMENT = 'sandbox';
export const PADDLE_CLIENT_TOKEN = 'test_5cabb2293b3d5d55aca3f2211bb';

// The privacy policy, terms and refunds (website/build.mjs --publish) are
// online on this same address. Until then the pages don't link to them.
export const LEGAL_PAGES = false;
if (LEGAL_PAGES) document.getElementById('legal').hidden = false;
