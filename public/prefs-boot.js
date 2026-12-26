// Applies the saved theme, font and language before the first paint, from
// the localStorage mirror that src/ui/prefs.ts keeps. A plain script in each
// page's <head> (the extension CSP allows 'self'): the React bundle loads
// later and would otherwise flash the wrong theme. Keep the theme rule in
// step with resolveTheme() in src/ui/prefs.ts (tests/prefs.test.ts checks).
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('ui.prefs') || 'null');
    if (!p) return;
    var root = document.documentElement;
    var systemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var dark = p.theme === 'dark' || (p.theme !== 'light' && systemDark);
    root.setAttribute('data-theme', dark ? (p.darkStyle === 'black' ? 'black' : 'navy') : 'light');
    if (p.font) root.setAttribute('data-font', p.font);
    if (p.lang) root.lang = p.lang === 'pt' ? 'pt-PT' : p.lang;
  } catch (e) { /* no mirror yet: CSS follows Chrome */ }
})();
