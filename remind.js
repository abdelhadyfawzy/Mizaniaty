/* أول الشهر — remind.js — فواتير الشهر اللي لسه ماتدفعتش

   بيقرا من الحالة اللي في الصفحة نفسها (window.__mz.get) وما بيحسبش أي رقم جديد:
   الفواتير وأرقامها زي ما هي، وبيعرض اللي لسه ماتدفعش الشهر ده.
   وكمان بيدّي كل فاتورة يوم استحقاق اختياري (يوم كام في الشهر).

   مفيش إشعار مجدول: مفيش سيرفر ومفيش push. التنبيه بيظهر أول ما يفتح التطبيق.
*/
(function () {
  'use strict';

  function st() { try { return window.__mz && window.__mz.get ? window.__mz.get() : null; } catch (e) { return null; } }
  function set(fn) { try { if (window.__mz && window.__mz.set) window.__mz.set(fn); } catch (e) { } }
  function money(n) { return (Math.round(Number(n) || 0)).toLocaleString('en-US'); }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function activeMonth(s) {
    if (!s) return null;
    var ms = s.months || [];
    for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].key === s.active) return ms[i];
    return ms[0] || null;
  }
  function today() { var d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }; }
  function monthKeyNow() { var t = today(); return t.y + '-' + String(t.m).padStart(2, '0'); }
  function isPaid(f, key) { return !!(f && f.paid && f.paidIn === key); }

  function unpaidOf(m) {
    if (!m) return [];
    var key = m.key, list = (m.budget && m.budget.fixed) || [];
    return list.filter(function (f) { return f && !isPaid(f, key); });
  }

  /* ---------- يوم الاستحقاق على صف الفاتورة ---------- */

  function billRows() { return qa('li.bud-row').filter(function (r) { return !!q('button.bud-tick', r); }); }

  function setDue(id, day) {
    set(function (s) {
      return Object.assign({}, s, {
        months: (s.months || []).map(function (m) {
          if (m.key !== s.active) return m;
          var b = m.budget || {};
          return Object.assign({}, m, {
            budget: Object.assign({}, b, {
              fixed: (b.fixed || []).map(function (f) { return f.id === id ? Object.assign({}, f, { due: day || 0 }) : f; })
            })
          });
        })
      });
    });
  }

  function dayBox(row, id, due) {
    var box = q('.mz-due', row);
    if (!box) {
      box = document.createElement('span');
      box.className = 'mz-due';
      var lab = document.createElement('span');
      lab.className = 'mz-due-l';
      lab.textContent = 'يوم';
      var inp = document.createElement('input');
      inp.className = 'mz-due-in';
      inp.type = 'text';
      inp.inputMode = 'numeric';
      inp.dir = 'ltr';
      inp.maxLength = 2;
      inp.setAttribute('aria-label', 'يوم استحقاق الفاتورة');
      inp.addEventListener('change', function () {
        var v = parseInt(String(inp.value).replace(/[^\d]/g, ''), 10);
        if (!isFinite(v) || v < 1 || v > 31) v = 0;
        setDue(id, v);
      });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') inp.blur(); });
      box.appendChild(lab); box.appendChild(inp);
      var amt = q('.bud-amount', row);
      if (amt && amt.parentNode === row) row.insertBefore(box, amt);
      else row.appendChild(box);
    }
    var i2 = q('.mz-due-in', box);
    if (i2 && document.activeElement !== i2) i2.value = due ? String(due) : '';
    return box;
  }

  function paintRows(m) {
    var rows = billRows(), list = (m && m.budget && m.budget.fixed) || [];
    rows.forEach(function (r, i) {
      var f = list[i];
      if (!f || !f.id) return;
      dayBox(r, f.id, f.due);
    });
  }

  /* ---------- كارت التنبيه ---------- */

  function card() { return q('.mz-remind'); }

  function render(m) {
    var box = card();
    var list = unpaidOf(m);
    if (!list.length) { if (box) box.parentNode.removeChild(box); return; }
    if (!box) {
      box = document.createElement('div');
      box.className = 'mz-remind';
      var host = q('#root .file-card') || document.body;
      if (host === document.body) document.body.insertBefore(box, document.body.firstChild);
      else host.insertBefore(box, host.firstChild);
    }
    var now = today();
    var thisMonth = m.key === monthKeyNow();
    var over = list.filter(function (f) { return thisMonth && f.due && f.due < now.d; }).length;
    var total = list.reduce(function (t, f) { return t + (Number(f.amount) || 0); }, 0);
    var head = 'لسه فاضل ' + list.length + (list.length === 1 ? ' فاتورة' : ' فواتير') + ' الشهر ده';
    var sub = 'مجموعهم ' + money(total) + ' جنيه' + (over ? ' · ' + over + (over === 1 ? ' منهم فات يومه' : ' منهم فات يومهم') : '');
    var rows = list.map(function (f) {
      var late = thisMonth && f.due && f.due < now.d;
      return '<li class="mz-remind-row' + (late ? ' is-late' : '') + '">' +
        '<span class="mz-remind-name">' + esc(f.name || 'فاتورة') + '</span>' +
        '<span class="mz-remind-amt">' + money(f.amount) + '</span>' +
        (f.due ? '<span class="mz-remind-day">يوم ' + f.due + '</span>' : '') +
        '</li>';
    }).join('');
    var html = '<p class="mz-remind-t">' + head + '</p>' +
      '<p class="mz-remind-s">' + sub + '</p>' +
      '<ul class="mz-remind-list">' + rows + '</ul>';
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  /* ---------- التشغيل ---------- */

  var pending = 0;
  function refresh() {
    if (pending) return;
    pending = setTimeout(function () {
      pending = 0;
      var s = st(); if (!s) return;
      var m = activeMonth(s);
      try { paintRows(m); } catch (e) { }
      try { render(m); } catch (e) { }
    }, 150);
  }

  function start() {
    refresh();
    try { new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true }); } catch (e) { }
    window.addEventListener('storage', refresh);
    setInterval(refresh, 3000);
  }

  window.__mzRemind = { refresh: refresh, unpaid: function () { return unpaidOf(activeMonth(st())).map(function (f) { return { name: f.name, amount: f.amount, due: f.due }; }); } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
