/* أول الشهر — قفل التطبيق بكود 4 أرقام
   بيتخزن hash بس، مفيش الكود نفسه في أي حتة. */
(function () {
  'use strict';

  var LS_LOCK = 'budget-lock-v1';
  var LS_DATA = 'budget-house-v1';
  var LS_ASKED = 'budget-lock-asked-v1';
  var HIDDEN_KEY = 'mz-hidden-at';
  var BG_LIMIT = 5 * 60 * 1000;
  var MAX_FAILS = 5;
  var WAIT_SEC = 30;
  var BRAND = 'أول الشهر';

  var state = {
    mode: 'unlock',      // unlock | setup | confirm | forgot | wipe
    first: '',           // كود أول مرة في التسجيل
    entry: '',
    msg: '',
    msgQuiet: true,
    busy: false,
    hadLock: false   // كان فيه كود قبل ما ندخل شاشة التغيير؟
  };
  var overlay = null;
  var ticker = null;

  /* ---------- التخزين ---------- */

  function readLock() {
    try { var raw = localStorage.getItem(LS_LOCK); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeLock(o) {
    try { localStorage.setItem(LS_LOCK, JSON.stringify(o)); } catch (e) {}
  }
  function clearLock() {
    try { localStorage.removeItem(LS_LOCK); } catch (e) {}
  }
  function hasLock() {
    var l = readLock();
    return !!(l && l.h);
  }
  function offeredBefore() {
    try { return localStorage.getItem(LS_ASKED) === '1'; } catch (e) { return true; }
  }

  function markOffered() {
    try { localStorage.setItem(LS_ASKED, '1'); } catch (e) {}
  }

  function newSalt() {
    var a = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
    else for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function hash(code, salt) {
    var data = salt + ':' + code;
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
      return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      }).catch(function () { return weakHash(data); });
    }
    return Promise.resolve(weakHash(data));
  }
  function weakHash(s) {
    var h1 = 0x811c9dc5, h2 = 0x1000193;
    for (var i = 0; i < s.length; i++) {
      h1 = ((h1 ^ s.charCodeAt(i)) * 16777619) >>> 0;
      h2 = (h2 + s.charCodeAt(i) * (i + 7)) >>> 0;
    }
    return 'w' + h1.toString(16) + h2.toString(16);
  }

  /* ---------- شاشة القفل ---------- */

  function ensureOverlay() {
    if (overlay && overlay.parentNode) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'mz-lock';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'قفل التطبيق');
    overlay.dir = 'rtl';
    document.body.appendChild(overlay);
    return overlay;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function render() {
    var root = ensureOverlay();
    root.innerHTML = '';

    var top = el('div', 'mz-top');
    top.appendChild(el('div', 'mz-brand', BRAND));
    top.appendChild(el('div', 'mz-sub', state.mode === 'unlock' ? 'التطبيق مقفول' : 'حماية أرقامك'));
    root.appendChild(top);

    var mid = el('div', 'mz-mid');

    if (state.mode === 'unlock' || state.mode === 'setup' || state.mode === 'confirm') {
      var title = state.mode === 'unlock' ? 'اكتب الكود بتاعك'
        : state.mode === 'setup' ? 'اختار كود من 4 أرقام'
        : 'أكّد الكود تاني';
      mid.appendChild(el('h2', 'mz-title', title));

      var dots = el('div', 'mz-dots');
      for (var i = 0; i < 4; i++) {
        var d = el('span', 'mz-dot' + (state.entry.length > i ? ' on' : ''));
        dots.appendChild(d);
      }
      mid.appendChild(dots);

      var err = el('p', 'mz-err' + (state.msgQuiet ? ' quiet' : ''), state.msg || ' ');
      mid.appendChild(err);
      mid.dataset.role = 'err';
      root.appendChild(mid);

      root.appendChild(buildPad());
    } else {
      root.appendChild(mid);
      root.appendChild(panel(state.mode));
    }

    var foot = el('div', 'mz-foot');
    if (state.mode === 'unlock') {
      var forgot = el('button', 'mz-link', 'نسيت الكود؟');
      forgot.type = 'button';
      forgot.addEventListener('click', function () { go('forgot'); });
      foot.appendChild(forgot);
    } else if (state.mode === 'setup' || state.mode === 'confirm') {
      var skip = el('button', 'mz-link', 'مش دلوقتي، سيبها من غير قفل');
      skip.type = 'button';
      skip.addEventListener('click', function () {
        if (state.mode === 'confirm') { go('setup'); return; }
        // كان فيه كود قديم؟ يبقى "مش دلوقتي" معناها بلاش تغيير، مش بلاش قفل.
        if (!state.hadLock) clearLock();
        unlockApp();
      });
      foot.appendChild(skip);
    }
    root.appendChild(foot);
  }

  function buildPad() {
    var pad = el('div', 'mz-pad');
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', 'لوحة الأرقام');

    var wait = waitLeft();
    if (wait > 0) pad.setAttribute('aria-disabled', 'true');

    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    keys.forEach(function (k) {
      if (k === '') { var sp = el('span', 'mz-key ghost'); sp.setAttribute('aria-hidden', 'true'); pad.appendChild(sp); return; }
      var b = el('button', 'mz-key' + (k === 'del' ? ' small' : ''));
      b.type = 'button';
      if (k === 'del') {
        b.setAttribute('aria-label', 'امسح رقم');
        b.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6H9l-5 6 5 6h11z"/><path d="M13 10l4 4M17 10l-4 4"/></svg>';
        b.addEventListener('click', function () { digit('del'); });
      } else {
        b.textContent = k;
        b.setAttribute('aria-label', k);
        b.addEventListener('click', function () { digit(k); });
      }
      pad.appendChild(b);
    });
    return pad;
  }

  function panel(mode) {
    var p = el('div', 'mz-panel');
    if (mode === 'forgot') {
      p.appendChild(el('h3', null, 'نسيت الكود؟'));
      var p1 = el('p');
      p1.innerHTML = 'الكود ده حماية للجهاز بس. <b>أرقامك مش بتضيع.</b> لو حفظت اللينك بتاعك (زرار «احفظ وطلع اللينك»)، افتحه وهتلاقي كل حاجة زي ما هي.';
      p.appendChild(p1);
      var p2 = el('p');
      p2.innerHTML = 'ولو مفيش معاك لينك، تقدر تمسح الكود وتبدأ من الأول. <b>الأرقام اللي على الجهاز ده هتتشال</b>، واللي في اللينك المحفوظ مش بيتأثر.';
      p.appendChild(p2);

      var b1 = el('button', 'mz-btn ghost', 'رجوع');
      b1.type = 'button';
      b1.addEventListener('click', function () { go('unlock'); });
      p.appendChild(b1);

      var b2 = el('button', 'mz-btn danger', 'امسح الكود وابدأ من الأول');
      b2.type = 'button';
      b2.addEventListener('click', function () { go('wipe'); });
      p.appendChild(b2);
      return p;
    }
    // wipe
    p.appendChild(el('h3', null, 'متأكد؟'));
    var w1 = el('p');
    w1.innerHTML = 'الكود هيتشال، والأرقام اللي على الجهاز ده هتتشال كمان. اللي في اللينك المحفوظ مش بيتأثر.';
    p.appendChild(w1);

    var c1 = el('button', 'mz-btn danger', 'أيوه، امسح');
    c1.type = 'button';
    c1.addEventListener('click', wipeAll);
    p.appendChild(c1);

    var c2 = el('button', 'mz-btn ghost', 'رجوع');
    c2.type = 'button';
    c2.addEventListener('click', function () { go('unlock'); });
    p.appendChild(c2);
    return p;
  }

  function go(mode) {
    // لما ندخل شاشة "اختار كود"، بنفتكر إذا كان فيه كود قديم،
    // عشان "مش دلوقتي" تلغي التغيير مش تلغي القفل نفسه.
    if (mode === 'setup') state.hadLock = hasLock();
    state.mode = mode;
    state.entry = '';
    state.first = '';
    state.msg = '';
    state.msgQuiet = true;
    render();
  }

  function setMsg(text, quiet) {
    state.msg = text || '';
    state.msgQuiet = !!quiet;
    var err = overlay ? overlay.querySelector('.mz-err') : null;
    if (err) {
      err.textContent = state.msg || ' ';
      err.className = 'mz-err' + (state.msgQuiet ? ' quiet' : '');
    }
  }

  function waitLeft() {
    var l = readLock();
    if (!l || !l.until) return 0;
    var left = Math.ceil((l.until - Date.now()) / 1000);
    return left > 0 ? left : 0;
  }

  function startWaitTicker() {
    if (ticker) clearInterval(ticker);
    ticker = setInterval(function () {
      var left = waitLeft();
      if (left <= 0) {
        clearInterval(ticker); ticker = null;
        setMsg('', true);
        render();
        return;
      }
      setMsg('استنى ' + left + ' ثانية وجرّب تاني', false);
    }, 1000);
  }

  function digit(k) {
    if (state.busy) return;
    var left = waitLeft();
    if (left > 0) { startWaitTicker(); return; }

    if (k === 'del') {
      state.entry = state.entry.slice(0, -1);
      setMsg('', true);
      paintDots();
      return;
    }
    if (state.entry.length >= 4) return;
    state.entry += k;
    setMsg('', true);
    paintDots();
    if (state.entry.length === 4) submit();
  }

  function paintDots() {
    if (!overlay) return;
    var dots = overlay.querySelectorAll('.mz-dot');
    for (var i = 0; i < dots.length; i++) {
      dots[i].className = 'mz-dot' + (state.entry.length > i ? ' on' : '');
    }
  }

  function shake() {
    var dots = overlay ? overlay.querySelector('.mz-dots') : null;
    if (!dots) return;
    dots.classList.remove('shake');
    void dots.offsetWidth;
    dots.classList.add('shake');
  }

  function submit() {
    var code = state.entry;
    state.busy = true;

    if (state.mode === 'setup') {
      state.first = code;
      state.busy = false;
      state.mode = 'confirm';
      state.entry = '';
      render();
      return;
    }

    if (state.mode === 'confirm') {
      if (code !== state.first) {
        state.busy = false;
        state.entry = '';
        state.mode = 'setup';
        render();
        setMsg('الكودين مش زي بعض. جرّب تاني', false);
        shake();
        return;
      }
      var salt = newSalt();
      hash(code, salt).then(function (h) {
        writeLock({ v: 1, salt: salt, h: h, fails: 0, until: 0 });
        state.busy = false;
        unlockApp();
      });
      return;
    }

    // unlock
    var l = readLock();
    if (!l || !l.h) { state.busy = false; unlockApp(); return; }
    hash(code, l.salt || '').then(function (h) {
      state.busy = false;
      if (h === l.h) {
        l.fails = 0; l.until = 0;
        writeLock(l);
        unlockApp();
        return;
      }
      var fails = (l.fails || 0) + 1;
      state.entry = '';
      if (fails >= MAX_FAILS) {
        l.fails = 0;
        l.until = Date.now() + WAIT_SEC * 1000;
        writeLock(l);
        render();
        setMsg('استنى ' + WAIT_SEC + ' ثانية وجرّب تاني', false);
        startWaitTicker();
        return;
      }
      l.fails = fails;
      writeLock(l);
      paintDots();
      setMsg(fails >= 3 ? (MAX_FAILS - fails === 1 ? 'الكود غلط. فاضل محاولة واحدة' : ('الكود غلط. فاضل ' + (MAX_FAILS - fails) + ' محاولات')) : 'الكود غلط، جرّب تاني', false);
      shake();
    });
  }

  function lockApp() {
    if (!hasLock()) return;
    document.documentElement.classList.add('mz-locked');
    state.mode = 'unlock';
    state.entry = '';
    state.first = '';
    state.msg = '';
    state.msgQuiet = true;
    render();
    var left = waitLeft();
    if (left > 0) { setMsg('استنى ' + left + ' ثانية وجرّب تاني', false); startWaitTicker(); }
  }

  function unlockApp() {
    document.documentElement.classList.remove('mz-locked');
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    if (ticker) { clearInterval(ticker); ticker = null; }
    try { sessionStorage.removeItem(HIDDEN_KEY); } catch (e) {}
    refreshControl();
  }

  function wipeAll() {
    clearLock();
    try { localStorage.removeItem(LS_DATA); } catch (e) {}
    try { localStorage.removeItem(LS_ASKED); } catch (e) {}   // بداية جديدة = نسأله تاني
    try { sessionStorage.removeItem(HIDDEN_KEY); } catch (e) {}
    var base = location.pathname + location.search.replace(/([?&])b=[^&]*/g, '$1').replace(/[?&]$/, '');
    location.replace(base || './');
  }

  /* ---------- الرجوع من الخلفية ---------- */

  function onVisibility() {
    if (document.visibilityState === 'hidden') {
      try { sessionStorage.setItem(HIDDEN_KEY, String(Date.now())); } catch (e) {}
      return;
    }
    if (!hasLock()) return;
    var since = 0;
    try { since = Number(sessionStorage.getItem(HIDDEN_KEY) || 0); } catch (e) {}
    try { sessionStorage.removeItem(HIDDEN_KEY); } catch (e) {}
    if (since && Date.now() - since >= BG_LIMIT) lockApp();
  }

  /* ---------- صف التحكم جوه قسم الحفظ ---------- */

  function mountControl() {
    var save = document.querySelector('.bud-save');
    if (!save) return;
    var group = save.closest('.file-group') || save.parentNode;
    if (!group || group.querySelector('.mz-ctl')) return;

    var row = el('div', 'mz-ctl');
    var label = el('span', 'mz-ctl-label', hasLock() ? 'التطبيق مقفول بكود من 4 أرقام' : 'التطبيق مش مقفول');
    row.appendChild(label);

    var actions = el('div', 'mz-ctl-actions');

    if (hasLock()) {
      var now = el('button', null, 'اقفل دلوقتي');
      now.type = 'button';
      now.addEventListener('click', function () { lockApp(); });
      actions.appendChild(now);

      var change = el('button', null, 'غيّر الكود');
      change.type = 'button';
      change.addEventListener('click', function () {
        document.documentElement.classList.add('mz-locked');
        go('setup');
      });
      actions.appendChild(change);

      var off = el('button', null, 'شيل الكود');
      off.type = 'button';
      off.addEventListener('click', function () {
        if (off.dataset.armed) { clearLock(); refreshControl(); return; }
        off.dataset.armed = '1';
        off.textContent = 'متأكد؟';
        setTimeout(function () { off.dataset.armed = ''; off.textContent = 'شيل الكود'; }, 4000);
      });
      actions.appendChild(off);
    } else {
      var on = el('button', null, 'حط كود للقفل');
      on.type = 'button';
      on.addEventListener('click', function () {
        document.documentElement.classList.add('mz-locked');
        go('setup');
      });
      actions.appendChild(on);
    }

    row.appendChild(actions);
    group.appendChild(row);
  }

  function refreshControl() {
    var old = document.querySelector('.mz-ctl');
    if (old) old.parentNode.removeChild(old);
    mountControl();
  }

  function watchSaveSection() {
    if (!window.MutationObserver) return;
    var obs = new MutationObserver(function () {
      if (document.documentElement.classList.contains('mz-locked')) return;
      if (!document.querySelector('.mz-ctl')) mountControl();
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  /* ---------- الإقلاع ---------- */

  function offerFirst() {
    if (offeredBefore() || !window.__mzFresh) return false;
    markOffered();
    document.documentElement.classList.add('mz-locked');
    state.hadLock = false;
    state.mode = 'setup';
    state.entry = '';
    state.first = '';
    state.msg = '\u062d\u0627\u0628\u0628 \u062a\u0642\u0641\u0644 \u0627\u0644\u062a\u0637\u0628\u064a\u0642 \u0628\u0643\u0648\u062f \u0645\u0646 4 \u0623\u0631\u0642\u0627\u0645\u061f';
    state.msgQuiet = true;
    render();
    return true;
  }

  // كيبورد الكمبيوتر: أرقام و Backspace على شاشة القفل
  function onKey(e) {
    if (!overlay || !document.documentElement.classList.contains('mz-locked')) return;
    if (state.mode !== 'unlock' && state.mode !== 'setup' && state.mode !== 'confirm') return;
    if (e.key >= '0' && e.key <= '9' && e.key.length === 1) { e.preventDefault(); digit(e.key); return; }
    if (e.key === 'Backspace') { e.preventDefault(); digit('del'); }
  }

  function boot() {
    document.addEventListener('keydown', onKey);
    if (hasLock()) lockApp();
    else if (offerFirst()) { /* أول مرة: بنعرض القفل، وفيه سكيب هادي */ }
    else mountControl();
    watchSaveSection();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', function (e) {
      if (e.persisted && hasLock()) lockApp();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0); });
  else setTimeout(boot, 0);
})();
