// Collect data: the page script.
//
// Runs inside the user's tab, in an isolated world, through Runtime.evaluate
// (src/collect/extract.ts), so page JavaScript can neither see nor tamper with
// it. Plain JavaScript imported with ?raw, so the bundler never rewrites it.
// The whole file is ONE expression that evaluates to the API object; keep it
// that way, and keep it free of imports.
//
// It finds repeating items (posts, listings, table rows) and reads them. Code
// builds every selector here: the model only ever sees numbered fields and a
// few sample values (architecture rule 4).
(function () {
  'use strict';

  var MAX_FIELDS = 15;
  var MAX_DETECT_ITEMS = 40;
  var MAX_EXTRACT_ITEMS = 300;
  var MAX_PARENTS = 30000;
  var MAX_NODES_PER_ITEM = 600;
  var SAMPLE_LEN = 80;
  var VALUE_LEN = 5000;
  var MIN_FILL = 0.15;

  // Never read inside these, and never treat them as items.
  var SKIP = {
    script: 1, style: 1, noscript: 1, template: 1, svg: 1, iframe: 1, head: 1,
    link: 1, meta: 1, button: 1, select: 1, option: 1, input: 1, textarea: 1,
    canvas: 1, object: 1, embed: 1,
  };
  // Lists inside these are site chrome, not content.
  var CHROME = 'nav, header, footer, aside, [role="navigation"], [role="banner"], ' +
    '[role="contentinfo"], [role="menu"], [role="menubar"], [role="tablist"], ' +
    '[role="toolbar"], [role="listbox"], datalist';
  // Text that is only there for screen readers repeats what is on screen.
  var SR_ONLY = /(^|\s)(sr-only|visually-hidden|visuallyhidden|screen-reader-text|screenreader|a11y-text|a11y-hidden|assistive-text)(\s|$)/;
  var STATE = /^(is|has)-|^(active|selected|hover|focus|focused|open|opened|closed|visible|hidden|show|shown|collapsed|expanded|disabled|loading|loaded|lazy|lazyload|lazyloaded|current|odd|even|first|last)$/i;

  var NUMBER = /^[-+]?[$€£¥₹]?\s?\d[\d.,\s]*\s?(%|[kKmMbB]|€|\$|£)?$/;
  var DATE = new RegExp([
    '^\\d{4}-\\d{2}-\\d{2}',
    '^\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}$',
    '^(\\d{1,2}\\s)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s\\d{1,4}(,?\\s\\d{4})?$',
    '^\\d{1,2}\\s?(s|m|h|d|w|mo|y|yr)s?( ago)?$',
    '^\\d+ (seconds?|minutes?|hours?|days?|weeks?|months?|years?) ago$',
    '^(yesterday|today)$',
  ].join('|'), 'i');

  // Pages in a test DOM have no layout; treat everything as rendered there.
  var LAYOUT = (function () {
    var r = document.documentElement.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  })();

  function rendered(el) {
    if (!LAYOUT) return true;
    return el.getClientRects().length > 0;
  }

  function esc(s) {
    if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(s);
    return String(s).replace(/([^\w-])/g, '\\$1');
  }

  function norm(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  function abs(u) {
    if (!u) return '';
    try { return new URL(u, document.baseURI).href; } catch (e) { return ''; }
  }

  // --- signatures and selectors ---------------------------------------------

  function stableClass(c) {
    if (c.length < 2 || c.length > 40) return false;
    if (/\d{3,}/.test(c)) return false;
    if (/^[a-z]{1,2}\d[a-z0-9]{3,}$/i.test(c)) return false; // atomic CSS (x1yztbdb)
    if (/^(css|sc|jsx|emotion|styled|svelte)-[a-z0-9]+$/i.test(c)) return false;
    if (/^_[a-z0-9]{4,}$/i.test(c) || /__[a-z0-9]{5}$/i.test(c)) return false; // CSS modules
    if (/[:[\]/@!]/.test(c)) return false; // utility variants (md:flex, w-[10px])
    if (c.indexOf('ba-') === 0) return false;
    return !STATE.test(c);
  }

  function stableClasses(el, n) {
    var out = [];
    var list = el.classList || [];
    for (var i = 0; i < list.length && out.length < n; i++) {
      if (stableClass(list[i])) out.push(list[i]);
    }
    return out;
  }

  function stableId(id) {
    return !!id && /^[A-Za-z][\w-]{1,40}$/.test(id) && !/\d{3,}/.test(id) &&
      !/^(ember|react|radix|headlessui|mui|ext-gen|yui|j_id)/i.test(id);
  }

  // An element's own signature: tag, a few stable classes, stable attributes.
  function sig(el) {
    var s = el.localName;
    var cls = stableClasses(el, 3);
    for (var i = 0; i < cls.length; i++) s += '.' + esc(cls[i]);
    var role = el.getAttribute('role');
    if (role && /^[a-z]+$/.test(role)) s += '[role="' + role + '"]';
    var testid = el.getAttribute('data-testid');
    if (testid && testid.length <= 40 && !/\d{3,}/.test(testid) && !/["\\]/.test(testid)) {
      s += '[data-testid="' + testid + '"]';
    }
    return s;
  }

  function distinctive(s) {
    return /[.[]/.test(s);
  }

  function nthOfType(el) {
    var n = 0;
    for (var c = el.parentElement && el.parentElement.firstElementChild; c; c = c.nextElementSibling) {
      if (c.localName === el.localName) n++;
      if (c === el) return n;
    }
    return 1;
  }

  function queryAll(sel, root) {
    try { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); } catch (e) { return null; }
  }

  function count(sel) {
    var found = queryAll(sel);
    return found ? found.length : -1;
  }

  // A selector that matches exactly one element: el.
  function uniqueSel(el, depth) {
    if (el === document.body) return 'body';
    if (stableId(el.id) && count('#' + esc(el.id)) === 1) return '#' + esc(el.id);
    var s = sig(el);
    if (distinctive(s) && count(s) === 1) return s;
    var parent = el.parentElement;
    if (!parent || (depth || 0) > 25) return s;
    var up = uniqueSel(parent, (depth || 0) + 1);
    var nth = el.localName + ':nth-of-type(' + nthOfType(el) + ')';
    if (distinctive(s) && count(up + ' > ' + s) === 1) return up + ' > ' + s;
    return up + ' > ' + nth;
  }

  // The selector for a group of sibling items. Prefer one that also matches
  // the same kind of item in other containers (feeds that load in batches).
  function itemSelector(group) {
    var s = group.sig;
    var psig = sig(group.parent);
    function family(sel) {
      var found = queryAll(sel);
      if (!found || found.length < group.members.length) return false;
      for (var i = 0; i < group.members.length; i++) {
        if (found.indexOf(group.members[i]) < 0) return false;
      }
      for (var j = 0; j < found.length; j++) {
        if (!found[j].parentElement || sig(found[j].parentElement) !== psig) return false;
      }
      return true;
    }
    if (distinctive(s) && family(s)) return s;
    if (distinctive(psig) && family(psig + ' > ' + s)) return psig + ' > ' + s;
    return uniqueSel(group.parent, 0) + ' > ' + s;
  }

  // One step of a field's path, relative to its parent.
  function seg(el) {
    var cls = stableClasses(el, 2);
    var s = el.localName;
    for (var i = 0; i < cls.length; i++) s += '.' + esc(cls[i]);
    var key = cls.join('.');
    var same = 0;
    var p = el.parentElement;
    for (var c = p && p.firstElementChild; c; c = c.nextElementSibling) {
      if (c.localName === el.localName && stableClasses(c, 2).join('.') === key) same++;
    }
    if (same > 1) s += ':nth-of-type(' + nthOfType(el) + ')';
    return s;
  }

  function pathFrom(item, el) {
    var parts = [];
    while (el && el !== item) {
      parts.unshift(seg(el));
      el = el.parentElement;
    }
    return parts.join(' > ');
  }

  // The next element beside el that holds content.
  function nextPart(el) {
    var n = el.nextElementSibling;
    while (n && (SKIP[n.localName] || hiddenEl(n))) n = n.nextElementSibling;
    return n;
  }

  // The node a path leads to. "+2 > td" starts at the second element after
  // the item, for an item spread over several rows (see `splitGroup`); it
  // finds nothing when another item starts before that.
  function at(item, path, itemSel) {
    var beside = /^\+(\d)(?: > (.*))?$/.exec(path);
    if (beside) {
      path = beside[2];
      for (var n = Number(beside[1]); n > 0; n--) {
        item = nextPart(item);
        if (!item || item.matches(itemSel)) return null;
      }
    }
    if (!path) return item;
    try { return item.querySelector(':scope > ' + path); } catch (e) { return null; }
  }

  // --- reading values ---------------------------------------------------------

  function hiddenEl(el) {
    if (el.hasAttribute('hidden')) return true;
    var cls = typeof el.className === 'string' ? el.className : '';
    return SR_ONLY.test(cls);
  }

  var BLOCK = /^(p|div|li|tr|td|th|h[1-6]|section|article|header|footer|blockquote|pre|dd|dt|ul|ol|table|br)$/;

  // Visible text, without screen-reader copies or controls.
  function textOf(root) {
    var out = [];
    var budget = VALUE_LEN;
    (function walk(node) {
      for (var n = node.firstChild; n && budget > 0; n = n.nextSibling) {
        if (n.nodeType === 3) {
          out.push(n.nodeValue);
          budget -= n.nodeValue.length;
        } else if (n.nodeType === 1) {
          if (SKIP[n.localName] || hiddenEl(n)) continue;
          var block = BLOCK.test(n.localName);
          if (block) out.push(' ');
          walk(n);
          if (block) out.push(' ');
        }
      }
    })(root);
    return norm(out.join('')).slice(0, VALUE_LEN);
  }

  function ownText(el) {
    var t = '';
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) t += n.nodeValue;
    return norm(t);
  }

  var PROSE = {
    span: 1, a: 1, b: 1, i: 1, em: 1, strong: 1, small: 1, mark: 1, abbr: 1, cite: 1,
    code: 1, sub: 1, sup: 1, u: 1, s: 1, br: 1, wbr: 1, time: 1, img: 1, label: 1,
    q: 1, bdi: 1, bdo: 1, font: 1, p: 1, ul: 1, ol: 1, li: 1, blockquote: 1,
  };

  // Text split into lines or paragraphs that reads as one piece: a post body
  // made of <span>s and <br>s, or of several <p>s. Decided by structure, never
  // by length, so every item of a list gets the same path: "Name · 3h" in two
  // <span>s stays two fields on every item.
  function textBlock(el) {
    var lines = false;
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
      if (c.localName === 'br' || c.localName === 'p') lines = true;
    }
    if (!lines) return false;
    var all = el.getElementsByTagName('*');
    if (all.length > 300) return false;
    for (var i = 0; i < all.length; i++) {
      if (!PROSE[all[i].localName]) return false;
    }
    return true;
  }

  function firstSrcset(v) {
    if (!v) return '';
    var first = v.split(',')[0];
    return first ? first.trim().split(/\s+/)[0] : '';
  }

  // Lazy images keep the real address in a data attribute until they load.
  function imgSrc(img) {
    var cands = [
      img.getAttribute('data-src'), img.getAttribute('data-lazy-src'),
      img.getAttribute('data-original'), firstSrcset(img.getAttribute('data-srcset')),
      img.currentSrc, img.getAttribute('src'), firstSrcset(img.getAttribute('srcset')),
    ];
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c && c.indexOf('data:') !== 0 && c.indexOf('blob:') !== 0) return abs(c);
    }
    return '';
  }

  function videoSrc(v) {
    var poster = v.getAttribute('poster');
    if (poster) return abs(poster);
    var src = v.getAttribute('src');
    if (src && src.indexOf('blob:') !== 0) return abs(src);
    var source = v.querySelector('source[src]');
    return source ? abs(source.getAttribute('src')) : '';
  }

  function tinyImage(img) {
    var w = Number(img.getAttribute('width'));
    var h = Number(img.getAttribute('height'));
    if ((w && w < 24) || (h && h < 24)) return true;
    if (LAYOUT) {
      var r = img.getBoundingClientRect();
      if (r.width > 0 && r.width < 24 && r.height < 24) return true;
    }
    return false;
  }

  function read(node, attr) {
    if (!node) return '';
    if (attr === 'href') {
      var href = node.getAttribute('href');
      return href && !/^(javascript:|#)/i.test(href) ? abs(href) : '';
    }
    if (attr === 'src') return imgSrc(node);
    if (attr === 'poster') return videoSrc(node);
    if (attr === 'datetime') return node.getAttribute('datetime') || textOf(node);
    return textOf(node);
  }

  // Text that only joins the pieces inside el: "by" and "|" in
  // "12 points by Ann | 3 comments". Each piece is then a field of its own.
  function onlyJoins(el) {
    var pieces = 0;
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
      if (!SKIP[c.localName] && !hiddenEl(c)) pieces++;
    }
    var words = ownText(el);
    return pieces > 1 && !/\p{N}/u.test(words) && words.replace(/[^\p{L}]/gu, '').length <= 3;
  }

  // Every value-bearing node inside one item, keyed by kind and path.
  // `from` is what comes before each path: "+1" for the row after the item.
  function fieldsOf(item, into, order, from) {
    var seen = 0;
    (function walk(el, inText) {
      for (var c = el.firstElementChild; c && seen < MAX_NODES_PER_ITEM; c = c.nextElementSibling) {
        seen++;
        var tag = c.localName;
        if (SKIP[tag] || hiddenEl(c)) continue;
        if (LAYOUT && !rendered(c)) continue;
        var path = null;
        var p = function () { return path || (path = (from ? from + ' > ' : '') + pathFrom(item, c)); };
        var textHere = false;
        if (tag === 'a') add(into, order, 'link', p(), 'href', read(c, 'href'));
        if (tag === 'img' && !tinyImage(c)) add(into, order, 'image', p(), 'src', imgSrc(c));
        if (tag === 'video') add(into, order, 'video', p(), 'poster', videoSrc(c));
        if (tag === 'time') {
          add(into, order, 'date', p(), 'datetime', read(c, 'datetime'));
          textHere = true;
        } else if (!inText && ((ownText(c) && !onlyJoins(c)) || textBlock(c))) {
          add(into, order, 'text', p(), 'text', textOf(c));
          textHere = true;
        }
        walk(c, inText || textHere);
      }
    })(item, false);
    // The item itself may carry its text directly (a plain <li>text</li>).
    if (ownText(item)) add(into, order, 'text', from || '', 'text', textOf(item));
  }

  function add(into, order, kind, path, attr, value) {
    var key = kind + '|' + path;
    if (into[key] != null) return; // the first node on a path wins
    into[key] = { kind: kind, path: path, attr: attr, value: value || '' };
    if (order.indexOf(key) < 0) order.push(key);
  }

  function inferKind(kind, values) {
    if (kind !== 'text' || values.length === 0) return kind;
    var nums = 0;
    var dates = 0;
    for (var i = 0; i < values.length; i++) {
      if (NUMBER.test(values[i])) nums++;
      else if (DATE.test(values[i])) dates++;
    }
    if (nums / values.length >= 0.8) return 'number';
    if (dates / values.length >= 0.8) return 'date';
    return kind;
  }

  // The fields shared by a set of items, best first, numbered f1…f15.
  // `parts` is how many of the elements after each item belong to it.
  function describe(items, parts) {
    var order = [];
    var perItem = items.map(function (item) {
      var into = {};
      fieldsOf(item, into, order, '');
      var next = item;
      for (var n = 1; n <= (parts || 0); n++) {
        next = nextPart(next);
        if (!next || items.indexOf(next) >= 0) break;
        fieldsOf(next, into, order, '+' + n);
      }
      return into;
    });
    var fields = [];
    for (var i = 0; i < order.length; i++) {
      var key = order[i];
      var values = [];
      var first = null;
      for (var j = 0; j < perItem.length; j++) {
        var f = perItem[j][key];
        if (f && f.value) {
          values.push(f.value);
          if (!first) first = f;
        }
      }
      if (!first) continue;
      var fill = values.length / items.length;
      if (fill < MIN_FILL) continue;
      var distinct = [];
      for (var k = 0; k < values.length; k++) if (distinct.indexOf(values[k]) < 0) distinct.push(values[k]);
      // The same value on every item is boilerplate ("Like", "Share", a logo).
      if (values.length >= 3 && distinct.length === 1) continue;
      if (first.kind === 'text' && distinct.every(function (v) { return v.length <= 1; })) continue;
      fields.push({
        order: i,
        kind: inferKind(first.kind, values),
        path: first.path,
        attr: first.attr,
        fill: Math.round(fill * 100) / 100,
        // Share of distinct values: 1 for a link to each item, low for an
        // author on their own feed. Tells a key from a repeated value.
        unique: Math.round((distinct.length / values.length) * 100) / 100,
        samples: distinct.slice(0, 3).map(function (v) { return v.slice(0, SAMPLE_LEN); }),
      });
    }
    // Keep the best-filled fields, then show them in page order.
    fields.sort(function (a, b) { return b.fill - a.fill || a.order - b.order; });
    fields = fields.slice(0, MAX_FIELDS);
    fields.sort(function (a, b) { return a.order - b.order; });
    return fields.map(function (f, n) {
      return {
        id: 'f' + (n + 1), kind: f.kind, path: f.path, attr: f.attr,
        fill: f.fill, unique: f.unique, samples: f.samples,
      };
    });
  }

  // --- detection ---------------------------------------------------------------

  // What most of these elements are made of: their tag and their children's.
  function shape(els) {
    var seen = {};
    var best = '';
    for (var i = 0; i < els.length; i++) {
      var s = els[i].localName;
      for (var c = els[i].firstElementChild; c; c = c.nextElementSibling) s += ' ' + c.localName;
      seen[s] = (seen[s] || 0) + 1;
      if (!best || seen[s] > seen[best]) best = s;
    }
    return best;
  }

  // Items spread over several siblings: a title row, then a row of details,
  // then a gap; or <dt>, <dd>. The first kind of element becomes the item and
  // the rest its parts. Rows that only take turns in colour are alike inside,
  // so they stay items of their own.
  function splitGroup(p, bySig) {
    var kids = [];
    var sigs = [];
    for (var c = p.firstElementChild; c; c = c.nextElementSibling) {
      if (SKIP[c.localName] || hiddenEl(c)) continue;
      kids.push(c);
      sigs.push(sig(c));
    }
    var best = null;
    for (var s in bySig) {
      var members = bySig[s].filter(rendered);
      if (members.length < 3) continue;
      var units = {};
      var top = '';
      var start = sigs.indexOf(s);
      for (var i = start, j; i >= 0; i = j) {
        j = sigs.indexOf(s, i + 1);
        if (j < 0) break;
        var unit = sigs.slice(i + 1, j).join('\n');
        units[unit] = (units[unit] || 0) + 1;
        if (!top || units[unit] > units[top]) top = unit;
      }
      if (!top || units[top] < 0.8 * (bySig[s].length - 1)) continue;
      var parts = top.split('\n');
      if (parts.length > 3) continue;
      // A named kind of row beats a plain one, which may be a heading; then
      // the one that comes first.
      if (best && (distinctive(best.sig) > distinctive(s)
        || (distinctive(best.sig) === distinctive(s) && best.start <= start))) continue;
      best = { parent: p, sig: s, members: members, parts: parts, start: start };
    }
    if (!best) return null;
    var own = shape(best.members);
    var says = false;
    for (var k = 0; k < best.parts.length; k++) {
      var els = bySig[best.parts[k]] || [];
      if (!els.some(function (el) { return textOf(el); })) continue;
      if (shape(els) === own) return null;
      says = true;
    }
    if (!says) return null;
    // The selector must find these rows only, not their parts as well.
    var found = queryAll(itemSelector(best)) || [];
    for (var m = 0; m < found.length; m++) {
      if (found[m].parentElement === p && bySig[best.sig].indexOf(found[m]) < 0) return null;
    }
    best.parts = best.parts.length;
    return best;
  }

  function groups() {
    var out = [];
    if (!document.body) return out;
    var all = document.body.getElementsByTagName('*');
    var n = Math.min(all.length, MAX_PARENTS);
    for (var i = -1; i < n; i++) {
      var p = i < 0 ? document.body : all[i];
      if (p.childElementCount < 3 || SKIP[p.localName]) continue;
      var bySig = {};
      for (var c = p.firstElementChild; c; c = c.nextElementSibling) {
        if (SKIP[c.localName] || hiddenEl(c)) continue;
        var s = sig(c);
        (bySig[s] = bySig[s] || []).push(c);
      }
      var split = splitGroup(p, bySig);
      if (split) {
        out.push(split);
        continue;
      }
      for (var s2 in bySig) {
        var members = bySig[s2].filter(rendered);
        if (members.length >= 3) out.push({ parent: p, sig: s2, members: members });
      }
    }
    return out;
  }

  function score(items, fields) {
    var richness = 0;
    for (var i = 0; i < fields.length; i++) richness += fields[i].fill * fields[i].fill;
    if (richness < 1) return 0;
    var text = 0;
    for (var j = 0; j < items.length; j++) text += Math.min(textOf(items[j]).length, 2000);
    var avg = text / Math.max(items.length, 1);
    var few = items.length >= 5 ? 1 : 0.5;
    var huge = avg > 3000 ? 0.5 : 1;
    return Math.sqrt(Math.min(items.length, 100)) * Math.pow(richness, 1.5) * Math.log(2 + avg) * few * huge;
  }

  // A quick first ranking, so only the most promising groups get the full
  // (slower) field analysis: many items, with text and some inner structure.
  function roughScore(g) {
    var n = Math.min(g.members.length, 40);
    var text = 0;
    var nodes = 0;
    for (var i = 0; i < n; i++) {
      text += Math.min((g.members[i].textContent || '').length, 2000);
      nodes += Math.min(g.members[i].getElementsByTagName('*').length, 300);
    }
    var avgText = text / n;
    if (avgText < 3) return 0;
    return Math.sqrt(Math.min(g.members.length, 100)) * Math.log(2 + avgText) * Math.log(2 + nodes / n);
  }

  var SHORTLIST = 12;

  function detect(arg) {
    var max = (arg && arg.max) || 3;
    var bySelector = {};
    var gs = groups()
      .filter(function (g) { return !g.parent.closest(CHROME); })
      .map(function (g) { return { g: g, rough: roughScore(g) }; })
      .filter(function (x) { return x.rough > 0; })
      .sort(function (a, b) { return b.rough - a.rough; })
      .slice(0, SHORTLIST)
      .map(function (x) { return x.g; });
    for (var i = 0; i < gs.length; i++) {
      var g = gs[i];
      var sel = itemSelector(g);
      if (bySelector[sel]) continue;
      var found = queryAll(sel);
      if (!found) continue;
      var items = found.filter(rendered);
      if (items.length < 3) continue;
      var sample = items.slice(0, MAX_DETECT_ITEMS);
      var fields = describe(sample, g.parts);
      var sc = score(sample, fields);
      if (sc <= 0) continue;
      bySelector[sel] = { itemSelector: sel, count: items.length, fields: fields, score: sc };
    }
    var cands = Object.keys(bySelector).map(function (k) { return bySelector[k]; });
    cands.sort(function (a, b) { return b.score - a.score; });
    return {
      url: location.href,
      title: document.title,
      candidates: cands.slice(0, max).map(function (c) {
        return { itemSelector: c.itemSelector, count: c.count, fields: c.fields };
      }),
    };
  }

  // --- extraction ----------------------------------------------------------------

  function extract(recipe) {
    var found = queryAll(recipe.itemSelector) || [];
    var rows = [];
    for (var i = 0; i < found.length && rows.length < MAX_EXTRACT_ITEMS; i++) {
      var item = found[i];
      if (!rendered(item)) continue;
      var values = {};
      for (var j = 0; j < recipe.fields.length; j++) {
        var f = recipe.fields[j];
        values[f.id] = read(at(item, f.path, recipe.itemSelector), f.attr);
      }
      rows.push(values);
    }
    var doc = document.documentElement;
    var atBottom = LAYOUT
      ? window.scrollY + window.innerHeight >= doc.scrollHeight - 4
      : true;
    return { url: location.href, total: found.length, rows: rows, atBottom: atBottom };
  }

  // Bring the last item into view: endless feeds load more when you near
  // the end, and a fixed scroll distance can run out of rounds before it
  // gets there. Returns how many items are on the page.
  function reveal(arg) {
    var found = (queryAll(arg.itemSelector) || []).filter(rendered);
    var last = found[found.length - 1];
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'end' });
    return found.length;
  }

  // --- showing the user which item was found ------------------------------------

  function clearOutline() {
    var marked = queryAll('[data-ba-outline]') || [];
    for (var i = 0; i < marked.length; i++) {
      var el = marked[i];
      el.style.outline = el.getAttribute('data-ba-outline') || '';
      el.style.outlineOffset = '';
      el.removeAttribute('data-ba-outline');
    }
    return true;
  }

  function outline(arg) {
    clearOutline();
    var found = queryAll(arg.itemSelector) || [];
    var el = found.filter(rendered)[arg.index || 0];
    if (!el) return false;
    el.setAttribute('data-ba-outline', el.style.outline || '');
    // The product's accent blue (no red anywhere, PROJECT.md departures).
    el.style.outline = '3px solid #1F5FCC';
    el.style.outlineOffset = '2px';
    if (el.scrollIntoView) el.scrollIntoView({ block: 'center' });
    return true;
  }

  return { version: 1, detect: detect, extract: extract, reveal: reveal, outline: outline, clearOutline: clearOutline };
})()
