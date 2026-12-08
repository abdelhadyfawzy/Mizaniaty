/* أول الشهر — report.js — تقرير الشهر

   سكشن بيقرا من الحالة اللي في الصفحة (window.__mz.get) وما بيحسبش أي رقم جديد:
   فواتير الشهر، اللي اتدفع منها، والمصروف المسجل. وبيقارن بالشهر اللي قبله.
   "فين راح الفلوس": أكبر بنود المصروف، ونسبة كل بند من المصروف الكلي (مش من الدخل).
   مافيش دخل ولا فاضل هنا: الأرقام دي بتتقرا زي ما هي.
*/
(function () {
  'use strict';

  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function st() { try { return window.__mz && window.__mz.get ? window.__mz.get() : null; } catch (e) { return null; } }
  function money(n) { return (Math.round(num(n))).toLocaleString('en-US'); }
  // نفس قراءة الأرقام اللي في app.js: فاصلة أو مسافة أو جنيه في النص ما تبوّظش المجموع
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined || v === '') return 0;
    var s = String(v)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 1776); })
      .replace(/[^\d.,\-]/g, '');
    if (!s) return 0;
    var neg = s.charAt(0) === '-';
    s = s.replace(/-/g, '');
    if (s.indexOf('.') >= 0 && s.indexOf(',') >= 0) s = s.replace(/,/g, '');
    else if (s.indexOf(',') >= 0) {
      var q = s.split(',');
      if (q.length === 2 && q[1].length <= 2) s = q[0] + '.' + q[1];
      else s = s.replace(/,/g, '');
    }
    var x = parseFloat(s);
    if (!isFinite(x)) return 0;
    return neg ? -x : x;
  }
  function q(sel, root) { return (root || document).querySelector(sel); }

  function label(key) {
    var p = String(key || '').split('-');
    var y = p[0], m = Number(p[1]);
    return (MONTHS[m - 1] || '') + ' ' + y;
  }
  function prevKey(key) {
    var p = String(key || '').split('-').map(Number);
    if (!p[0] || !p[1]) return null;
    return p[1] <= 1 ? (p[0] - 1) + '-12' : p[0] + '-' + String(p[1] - 1).padStart(2, '0');
  }
  function findMonth(s, key) {
    var ms = (s && s.months) || [];
    for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].key === key) return ms[i];
    return null;
  }

  function fig(m) {
    if (!m) return null;
    var b = m.budget || {}, key = m.key;
    var fixed = b.fixed || [], spend = b.spend || [];
    var bills = 0, paid = 0;
    fixed.forEach(function (f) {
      var a = num(f.amount);
      bills += a;
      if (f.paid && f.paidIn === key) paid += a;
    });
    var spent = 0, byCat = {};
    spend.forEach(function (x) {
      var a = num(x.amount);
      spent += a;
      byCat[x.cat] = (byCat[x.cat] || 0) + a;
    });
    return { key: key, bills: bills, paid: paid, spent: spent, byCat: byCat, cats: b.cats || [] };
  }

  function diff(now, before) {
    if (before == null || now == null) return '';
    var d = Math.round(now) - Math.round(before);
    if (!d) return 'زي ما هو';
    return (d > 0 ? '+' : '−') + money(Math.abs(d));
  }

  function row(title, now, before) {
    return '<li class="mz-rep-row">' +
      '<span class="mz-rep-name">' + title + '</span>' +
      '<span class="mz-rep-now">' + money(now) + '</span>' +
      '<span class="mz-rep-before">' + (before == null ? '—' : money(before)) + '</span>' +
      '<span class="mz-rep-diff">' + diff(now, before) + '</span>' +
      '</li>';
  }

  function nameOf(f, id) {
    var cs = (f && f.cats) || [];
    for (var i = 0; i < cs.length; i++) if (cs[i] && cs[i].id === id) return cs[i].name || id;
    return id;
  }

  function render() {
    var s = st(); if (!s) return;
    var cur = findMonth(s, s.active) || (s.months || [])[0];
    if (!cur) return;
    var pk = prevKey(cur.key);
    var old = pk ? findMonth(s, pk) : null;
    var a = fig(cur), b = old ? fig(old) : null;

    var host = q('#root .file-card') || document.body;
    var box = q('.mz-rep', host);
    if (!box) {
      box = document.createElement('section');
      box.className = 'mz-rep file-group';
      var close = q('.file-closing', host);
      if (close && close.parentNode) close.parentNode.insertBefore(box, close);
      else host.appendChild(box);
    }

    var top = Object.keys(a.byCat).map(function (id) { return { id: id, amt: a.byCat[id] }; })
      .sort(function (x, y) { return y.amt - x.amt; }).slice(0, 4);
    var spent = a.spent || 0;
    var where = top.length
      ? top.map(function (t) {
        var pct = spent > 0 ? Math.round(t.amt * 100 / spent) : 0;
        return '<li class="mz-rep-cat"><span class="mz-rep-name">' + esc(nameOf(a, t.id)) + '</span>' +
          '<span class="mz-rep-bar" aria-hidden="true"><span style="width:' + Math.min(100, pct) + '%"></span></span>' +
          '<span class="mz-rep-amt">' + money(t.amt) + '</span>' +
          '<span class="mz-rep-pct">' + pct + '%</span></li>';
      }).join('')
      : '<li class="mz-rep-empty">لسه مفيش مصروف مسجل الشهر ده.</li>';

    var html =
      '<div class="file-group-head"><span class="file-group-label">التقرير</span><h2 class="file-group-heading">تقرير الشهر</h2></div>' +
      '<p class="mz-rep-sub">' + esc(label(cur.key)) + (old ? ' مقابل ' + esc(label(old.key)) : ' · مفيش شهر قبله نقارن بيه') + '</p>' +
      '<ul class="mz-rep-rows">' +
      '<li class="mz-rep-row mz-rep-head"><span class="mz-rep-name"></span><span class="mz-rep-now">الشهر ده</span><span class="mz-rep-before">' + (old ? 'اللي قبله' : '') + '</span><span class="mz-rep-diff">الفرق</span></li>' +
      row('فواتير الشهر', a.bills, b ? b.bills : null) +
      row('اتدفع منها', a.paid, b ? b.paid : null) +
      row('مصروف مسجل', a.spent, b ? b.spent : null) +
      '</ul>' +
      '<p class="mz-rep-h">فين راح الفلوس</p>' +
      '<ul class="mz-rep-cats">' + where + '</ul>';
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  var pending = 0;
  function refresh() {
    if (pending) return;
    pending = setTimeout(function () { pending = 0; try { render(); } catch (e) { } }, 180);
  }

  function start() {
    refresh();
    try { new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true }); } catch (e) { }
    window.addEventListener('storage', refresh);
    setInterval(refresh, 3000);
  }

  window.__mzReport = { refresh: refresh };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
