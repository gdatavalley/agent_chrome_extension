// Settings of the hosted pages. All of these are public: they reach every
// visitor. Secrets live in Secret Manager only.

// The Cloud Run service, without a trailing slash.
export const SERVER_URL = '';

// Paddle's client-side token, made to be public. 'sandbox' or 'production'.
export const PADDLE_ENVIRONMENT = 'sandbox';
export const PADDLE_CLIENT_TOKEN = '';
