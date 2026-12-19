import { describe, it, expect } from 'vitest';
import { approvedOrigins, displayOrigin, originAllowed, originKey } from '../src/shared/origins';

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
  it('turns permission patterns into origins and drops model providers', () => {
    expect(approvedOrigins([
      'https://acme.com/*',
      'https://api.openai.com/*',
      'https://generativelanguage.googleapis.com/*',
      'https://*.northgate.io/*',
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
