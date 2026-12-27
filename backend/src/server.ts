// The production server, on Cloud Run: Firestore, Firebase Authentication and
// Paddle behind the same hono app as dev.ts. Secrets arrive as environment
// variables from Secret Manager; Firebase uses the service's own credentials.
import { serve } from '@hono/node-server';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { createApp } from './app.js';
import { FirestoreStore } from './firestore-store.js';
import type { PaddleConfig } from './paddle.js';

const optional = (name: string): string => (process.env[name] ?? '').trim();
function required(name: string): string {
  const value = optional(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const jwtSecret = required('JWT_SECRET');
if (Buffer.byteLength(jwtSecret) < 32) throw new Error('JWT_SECRET must be at least 32 bytes');

// All of Paddle's settings, or none: without them the payment routes answer
// 503 and everything else works.
const PADDLE = ['PADDLE_API_KEY', 'PADDLE_WEBHOOK_SECRET', 'PADDLE_PRICE_CREDITS', 'PADDLE_PRICE_LICENCE'];
function paddle(): PaddleConfig | undefined {
  if (!PADDLE.some(optional)) return undefined;
  const environment = required('PADDLE_ENVIRONMENT');
  if (environment !== 'sandbox' && environment !== 'live') {
    throw new Error('PADDLE_ENVIRONMENT must be sandbox or live');
  }
  return {
    apiKey: required('PADDLE_API_KEY'),
    webhookSecret: required('PADDLE_WEBHOOK_SECRET'),
    priceCredits: required('PADDLE_PRICE_CREDITS'),
    priceLicence: required('PADDLE_PRICE_LICENCE'),
    apiUrl: environment === 'live' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com',
  };
}

const firebase = initializeApp({ projectId: required('GOOGLE_CLOUD_PROJECT') });
const auth = getAuth(firebase);

const app = createApp({
  store: new FirestoreStore(getFirestore(firebase)),
  jwtSecret,
  openAiKey: required('OPENAI_API_KEY'),
  verifyUrl: required('VERIFY_URL').replace(/\/+$/, ''),
  environment: 'production',
  paddle: paddle(),
  verifyIdToken: async (idToken) => {
    try {
      const token = await auth.verifyIdToken(idToken);
      return { uid: token.uid, email: token.email ?? '', emailVerified: token.email_verified === true };
    } catch (err) {
      console.warn('[auth] sign-in token refused', (err as { code?: string }).code ?? 'unknown');
      return null;
    }
  },
  deleteIdentity: async (uid) => {
    try {
      await auth.deleteUser(uid);
    } catch (err) {
      if ((err as { code?: string }).code !== 'auth/user-not-found') throw err;
    }
  },
});

const server = serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8080) }, (info) => {
  console.log(`[backend] listening on ${info.port}`);
});

// Cloud Run gives 10 s after SIGTERM. Finish the open requests: a model call
// cut off here would be billed to us and never charged.
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
