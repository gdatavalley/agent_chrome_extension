import { describe, it, expect } from 'vitest';
import { approvedOrigins, displayOrigin, firstKeySite, isKeySite, offLimits, originAllowed, originKey } from '../src/shared/origins';
import { PROVIDERS } from '../src/llm/providers';

describe('pages no run may use (work package E)', () => {
  it('covers every provider: where its key is sent and where it is made', () => {
    for (const spec of Object.values(PROVIDERS)) {
      expect(isKeySite(spec.url), spec.url).toBe(true);
      expect(isKeySite(spec.keyPage), spec.keyPage).toBe(true);
    }
  });

  it('covers the consoles of the providers still to come, and their subdomains', () => {
    for (const url of [
      'https://platform.openai.com/api-keys', 'https://console.anthropic.com/settings/keys',
      'https://platform.claude.com/settings/keys', 'https://aistudio.google.com/apikey',
      'https://console.cloud.google.com/apis/credentials', 'https://openrouter.ai/settings/keys',
      'https://www.openrouter.ai/', 'https://opencode.ai/auth', 'http://api.anthropic.com/',
      'blob:https://platform.openai.com/0b6d-4f',
      // A final dot is the same place, written differently.
      'https://platform.openai.com./api-keys', 'https://www.openrouter.ai./settings/keys',
    ]) expect(offLimits(url), url).toEqual({ kind: 'key-site', site: expect.any(String) });
    expect(offLimits('https://console.anthropic.com/x')).toEqual({ kind: 'key-site', site: 'console.anthropic.com' });
  });

  it('does not catch look-alikes or ordinary sites', () => {
    for (const url of ['https://openai.com/news', 'https://chatgpt.com/', 'https://notopenrouter.ai/',
      'https://openrouter.ai.evil.test/', 'https://mail.google.com/', 'https://acme.com/']) {
      expect(offLimits(url), url).toBeNull();
    }
  });

  it('stops on the browser’s and extensions’ own pages, not on blank or error pages', () => {
    for (const url of ['chrome-extension://abcdefghijklmnop/options.html', 'chrome://settings/', 'file:///C:/notes.txt',
      'devtools://devtools/bundled/inspector.html', 'view-source:https://acme.com/', 'blob:chrome-extension://abc/1']) {
      expect(offLimits(url), url).toEqual({ kind: 'browser-page' });
    }
    for (const url of ['about:blank', 'data:text/html,hi', 'chrome-error://chromewebdata/', 'blob:https://acme.com/1', '']) {
      expect(offLimits(url), url).toBeNull();
    }
  });

  it('names the first key site among an automation’s sites', () => {
    expect(firstKeySite(['https://acme.com', 'https://platform.openai.com'])).toBe('platform.openai.com');
    expect(firstKeySite(['https://acme.com'])).toBeNull();
  });
});

describe('originKey', () => {
  it('keeps scheme and host, drops port and path', () => {
    expect(originKey('http://localhost:8899/spike.html')).toBe('http://localhost');
    expect(originKey('https://acme.com')).toBe('https://acme.com');
  });

  it('is null for anything that is not a web page', () => {
    expect(originKey('about:blank')).toBeNull();
    expect(originKey('javascript:alert(1)')).toBeNull();
    expect(originKey('chrome://settings')).toBeNull();
    expect(originKey('not a url')).toBeNull();
  });
});

describe('originAllowed (§5.2 allowlist in code)', () => {
  it('matches an exact origin and ignores ports, like Chrome match patterns', () => {
    expect(originAllowed('http://localhost:8899/spike.html', ['http://localhost'])).toBe(true);
    expect(originAllowed('http://localhost:8787/health', ['http://localhost:8899'])).toBe(true);
    expect(originAllowed('https://acme.com/invoices', ['https://acme.com'])).toBe(true);
  });

  it('refuses other hosts and other schemes', () => {
    expect(originAllowed('https://evil.com/', ['https://acme.com'])).toBe(false);
    expect(originAllowed('http://acme.com/', ['https://acme.com'])).toBe(false);
    expect(originAllowed('https://acme.com.evil.com/', ['https://acme.com'])).toBe(false);
  });

  it('supports subdomain wildcards without matching look-alikes', () => {
    const list = ['https://*.acme.com'];
    expect(originAllowed('https://billing.acme.com/', list)).toBe(true);
    expect(originAllowed('https://acme.com/', list)).toBe(true);
    expect(originAllowed('https://notacme.com/', list)).toBe(false);
  });

  it('supports all-sites grants', () => {
    expect(originAllowed('https://anything.example/', ['https://*'])).toBe(true);
    expect(originAllowed('http://anything.example/', ['https://*'])).toBe(false);
    expect(originAllowed('http://anything.example/', ['*://*'])).toBe(true);
    expect(originAllowed('https://x.y/', ['<all_urls>'])).toBe(true);
  });

  it('never allows non-web schemes, whatever the list says', () => {
    for (const url of ['javascript:alert(1)', 'file:///C:/secrets.txt', 'chrome://settings', 'data:text/html,hi']) {
      expect(originAllowed(url, ['<all_urls>', '*://*'])).toBe(false);
    }
  });
});

describe('approvedOrigins (sites a general conversation may use)', () => {
  it('turns permission patterns into origins and drops model providers and key sites', () => {
    expect(approvedOrigins([
      'https://acme.com/*',
      'https://api.openai.com/*',
      'https://generativelanguage.googleapis.com/*',
      'https://*.northgate.io/*',
      'https://platform.openai.com/*',
      'https://openrouter.ai/*',
      'https://*.openrouter.ai/*',
    ])).toEqual(['https://acme.com', 'https://*.northgate.io']);
  });

  it('drops a remote Worker host but keeps loopback, which the dev test site shares', () => {
    expect(approvedOrigins(['https://api.agent.example/*', 'https://acme.com/*'], 'https://api.agent.example'))
      .toEqual(['https://acme.com']);
    expect(approvedOrigins(['http://localhost/*'], 'http://localhost:8787'))
      .toEqual(['http://localhost']);
  });

  it('de-duplicates and passes all-sites grants through', () => {
    expect(approvedOrigins(['https://acme.com/*', 'https://acme.com/*', '<all_urls>']))
      .toEqual(['https://acme.com', '<all_urls>']);
  });
});

describe('displayOrigin', () => {
  it('reads as a bare host', () => {
    expect(displayOrigin('https://acme.com')).toBe('acme.com');
    expect(displayOrigin('http://localhost:8899')).toBe('localhost:8899');
    expect(displayOrigin('https://*.acme.com/*')).toBe('*.acme.com');
  });
});
