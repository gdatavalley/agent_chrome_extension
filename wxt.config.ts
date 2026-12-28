import { defineConfig } from 'wxt';
import { readFileSync } from 'node:fs';

// Bridge a plain OPENAI_API_KEY in .env into the WXT_* channel Vite exposes
// to the bundle. Only for the dev build of the paid E2E `real` scenario
// (run-e2e.mjs sets E2E_REAL_KEY=1 for it): Vite inlines env vars, so the
// build holds the key in plain text, and Chrome copies it into the test
// profile's caches. Every other build, production above all, carries no key
// (keys belong in the encrypted store, §10.5).
if (process.env.NODE_ENV === 'development' && process.env.E2E_REAL_KEY === '1' && !process.env.WXT_OPENAI_API_KEY) {
  try {
    const m = readFileSync('.env', 'utf8').match(/^OPENAI_API_KEY=["']?([^"'\r\n]+)["']?\s*$/m)
      ?? readFileSync('.env', 'utf8').match(/^WXT_OPENAI_API_KEY=["']?([^"'\r\n]+)["']?\s*$/m);
    if (m?.[1]) process.env.WXT_OPENAI_API_KEY = m[1];
  } catch { /* no .env — mock mode still works */ }
}

// Manifest per spec §6.1. optional_host_permissions are requested per-site at
// runtime; host_permissions stays empty in production. Dev builds (wxt serve,
// NODE_ENV=development) get http://localhost/* so the E2E harness works, and
// http://shop.localhost/*, the same server under a second approved name.
const isDev = process.env.NODE_ENV === 'development';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  webExt: {
    chromiumArgs: [`--remote-debugging-port=${process.env.SPIKE_CDP_PORT ?? '9223'}`],
  },
  manifest: {
    // Text lives in public/_locales (en, it, fr, es, de, pt_PT); Chrome picks
    // the one matching its own language. The in-product language is separate
    // (Settings › Language and appearance).
    default_locale: 'en',
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    minimum_chrome_version: '116',
    permissions: [
      // Not "tabs": opening and watching the run's own tab doesn't need it,
      // and the store asks for the narrowest set.
      'debugger', 'sidePanel', 'storage', 'unlimitedStorage',
      'offscreen', 'alarms', 'notifications',
    ],
    host_permissions: isDev ? ['http://localhost/*', 'http://shop.localhost/*', 'https://api.openai.com/*'] : [],
    // localhost is for the dev harness only: production would have to justify
    // it to store review, and nothing in a production build uses it.
    optional_host_permissions: isDev ? ['https://*/*', 'http://localhost/*'] : ['https://*/*'],
    action: { default_title: '__MSG_actionTitle__' },
    options_ui: { page: 'options.html', open_in_tab: true },
    commands: {
      'halt-agent': {
        suggested_key: { default: 'Ctrl+Shift+Period', mac: 'Command+Shift+Period' },
        description: '__MSG_haltCommand__',
      },
    },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
  },
});
