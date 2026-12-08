/* أول الشهر — نسخة احتياطية من الأرقام (تصدير واستيراد JSON)

   اللي بيتصدّر: حالة التطبيق كلها (الشهور، الدخل، الثابت، البنود، المصروف،
   التحويش، والأهداف) زي ما هي في localStorage تحت budget-house-v1.
   اللي مش بيتصدّر أبداً: كود القفل (budget-lock-v1) ولا علامة "سألناه قبل كده".
   الاستيراد بيستبدل الأرقام بس، ومابيلمسش القفل اللي على الجهاز.

   بيستخدم window.__mz.get() / set() — نفس الباب اللي goals.js بيستخدمه،
   فمفيش أي حساب جديد هنا: الأرقام بتتنقل زي ما هي. */
(function () {
  'use strict';

  var APP = 'mizaniyati';
  var FORMAT = 1;
  var MAX_MONTHS = 120;

  function st() { return window.__mz ? window.__mz.get() : null; }
  function setState(next) { if (window.__mz) window.__mz.set(next); }
  function newId() { return window.__mz && window.__mz.ids ? window.__mz.ids() : 'x' + Date.now(); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function str(v, max) { return String(v == null ? '' : v).slice(0, max || 80); }

  /* ---------- التصدير ---------- */

  function stamp() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function doExport() {
    var s = st();
    if (!s) { msg('مفيش أرقام تتصدّر.', true); return; }
    var payload = { app: APP, format: FORMAT, exportedAt: new Date().toISOString(), state: s };
    var text = JSON.stringify(payload, null, 2);
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'mizaniyati-' + stamp() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    msg('نزل الملف. فيه أرقامك بس، من غير كود القفل.', false);
  }

  /* ---------- التحقق والتنضيف ---------- */

  function check(obj) {
    if (!obj || typeof obj !== 'object') return 'الملف مش مقروء.';
    if (obj.app && obj.app !== APP) return 'الملف ده مش نسخة من التطبيق.';
    var s = obj.state || obj;
    if (!s || typeof s !== 'object') return 'الملف مفيهوش بيانات.';
    if (!Array.isArray(s.months) || !s.months.length) return 'مفيش شهور في الملف.';
    if (s.months.length > MAX_MONTHS) return 'الملف فيه شهور أكتر من المعقول.';
    var bad = s.months.filter(function (m) {
      return !m || typeof m.key !== 'string' || !/^\d{4}-\d{2}$/.test(m.key) || !m.budget || typeof m.budget !== 'object';
    });
    if (bad.length) return 'فيه شهر في الملف مش مظبوط.';
    return '';
  }

  function clean(s) {
    var months = s.months.map(function (m) {
      var b = m.budget || {};
      var out = {
        key: m.key,
        budget: {
          v: 1,
          income: num(b.income),
          fixed: (Array.isArray(b.fixed) ? b.fixed : []).map(function (f) {
            var o = {
              id: str(f.id, 40) || newId(),
              name: str(f.name),
              amount: num(f.amount),
              paid: !!f.paid,
              paidIn: str(f.paidIn, 7)
            };
            if (f.once) o.once = true;
            return o;
          }),
          cats: (Array.isArray(b.cats) ? b.cats : []).map(function (c) {
            return {
              id: str(c.id, 40) || newId(),
              name: str(c.name) || 'بند',
              pct: num(c.pct),
              amount: num(c.amount),
              source: c.source === 'amount' ? 'amount' : 'pct'
            };
          }),
          spend: (Array.isArray(b.spend) ? b.spend : []).map(function (x) {
            return {
              id: str(x.id, 40) || newId(),
              cat: str(x.cat, 40),
              amount: num(x.amount),
              note: str(x.note, 120),
              at: str(x.at, 10)
            };
          }),
          savings: (Array.isArray(b.savings) ? b.savings : []).map(function (v) {
            return {
              goalId: str(v.goalId, 40),
              pct: num(v.pct),
              amount: num(v.amount),
              source: v.source === 'amount' ? 'amount' : 'pct'
            };
          })
        }
      };
      return out;
    });
    var goals = (Array.isArray(s.goals) ? s.goals : []).map(function (g) {
      return { id: str(g.id, 40) || newId(), name: str(g.name, 40), target: num(g.target) };
    });
    var active = months.some(function (m) { return m.key === s.active; }) ? s.active : months[0].key;
    return { v: 3, active: active, months: months, goals: goals };
  }

  /* ---------- الاستيراد ---------- */

  var pending = null;

  function readFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var obj;
      try { obj = JSON.parse(String(reader.result)); }
      catch (e) { msg('الملف مش JSON سليم.', true); return; }
      var problem = check(obj);
      if (problem) { msg(problem, true); return; }
      pending = clean(obj.state || obj);
      showConfirm(pending);
    };
    reader.onerror = function () { msg('مقدرتش أقرا الملف.', true); };
    reader.readAsText(file);
  }

  function applyPending() {
    if (!pending) return;
    var count = pending.months.length;
    setState(pending);
    pending = null;
    // اللينك المحفوظ في العنوان بيغلب الملف عند أول تحميل، فبنشيله
    try {
      if (/([?&])b=/.test(location.search)) {
        history.replaceState(null, '', location.pathname);
      }
    } catch (e) {}
    msg('تم. الأرقام بقت زي اللي في الملف (' + count + ' شهر). القفل زي ما هو.', false);
    hideConfirm();
  }

  /* ---------- الشكل ---------- */

  var box = null;
  var msgEl = null;
  var confirmEl = null;
  var fileInput = null;

  function msg(text, bad) {
    if (!msgEl) return;
    msgEl.textContent = text || '';
    msgEl.className = 'mz-backup-msg' + (bad ? ' bad' : '');
  }

  function showConfirm(state) {
    if (!confirmEl) return;
    confirmEl.textContent = '';
    var months = state.months.length;
    var bills = state.months.reduce(function (t, m) { return t + (m.budget.fixed || []).length; }, 0);
    confirmEl.appendChild(el('p', 'mz-backup-ask',
      'الملف فيه ' + months + ' شهر و' + bills + ' بند. الاستيراد هيستبدل الأرقام اللي على الجهاز. كود القفل مش هيتغيّر.'));
    var yes = el('button', 'mz-backup-btn solid', 'استورد واستبدل');
    yes.type = 'button';
    yes.addEventListener('click', applyPending);
    var no = el('button', 'mz-backup-btn', 'إلغاء');
    no.type = 'button';
    no.addEventListener('click', function () { pending = null; hideConfirm(); msg('', false); });
    var row = el('div', 'mz-backup-actions');
    row.appendChild(yes);
    row.appendChild(no);
    confirmEl.appendChild(row);
    confirmEl.hidden = false;
  }

  function hideConfirm() { if (confirmEl) { confirmEl.hidden = true; confirmEl.textContent = ''; } }

  function mount() {
    var save = document.querySelector('.bud-save');
    if (!save) return;
    var group = save.closest('.file-group') || save.parentNode;
    if (!group || group.querySelector('.mz-backup')) return;

    box = el('div', 'mz-backup');
    box.appendChild(el('h3', 'mz-backup-title', 'نسخة احتياطية من أرقامك'));
    box.appendChild(el('p', 'mz-backup-cap',
      'نزّل ملف فيه شهورك وبنودك ومصروفك. تقدر ترجّعه على أي جهاز، أو بعد ما تمسح بيانات المتصفح. كود القفل مش بيتصدّر.'));

    var actions = el('div', 'mz-backup-actions');
    var exp = el('button', 'mz-backup-btn solid', 'نزّل نسخة (JSON)');
    exp.type = 'button';
    exp.addEventListener('click', doExport);
    var imp = el('button', 'mz-backup-btn', 'استورد نسخة');
    imp.type = 'button';
    imp.addEventListener('click', function () { if (fileInput) fileInput.click(); });
    actions.appendChild(exp);
    actions.appendChild(imp);
    box.appendChild(actions);

    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'application/json,.json';
    fileInput.hidden = true;
    fileInput.addEventListener('change', function () {
      readFile(fileInput.files && fileInput.files[0]);
      fileInput.value = '';
    });
    box.appendChild(fileInput);

    msgEl = el('p', 'mz-backup-msg');
    msgEl.setAttribute('role', 'status');
    box.appendChild(msgEl);

    confirmEl = el('div', 'mz-backup-confirm');
    confirmEl.hidden = true;
    box.appendChild(confirmEl);

    group.appendChild(box);
  }

  function watch() {
    mount();
    if (!window.MutationObserver) return;
    var obs = new MutationObserver(function () {
      if (document.documentElement.classList.contains('mz-locked')) return;
      if (!document.querySelector('.mz-backup')) mount();
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(watch, 60); });
  else setTimeout(watch, 60);
})();
