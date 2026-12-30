/* أول الشهر — extra.js — دخل إضافي

   قسم اختياري تحت الراتب: أي دخل غير الراتب (شغل جانبي، إيجار، مكافأة).
   كل بند ليه اسم ومبلغ، والبنود بتتجمّع مع الراتب في كل حسابات الشهر
   (الأساس، النسب، اليومي، الاحتياطي).

   البنود بتتخزن في نفس حالة الشهر (budget.extra) فبتتحفظ مع الشهر
   وبتيجي في النسخة الاحتياطية. اختياري تمامًا: لو مفيش بنود، مفيش غير
   زرار الإضافة.
*/
(function () {
  'use strict';

  var GROUP = 'mz-extra-group';

  function MZ() { return window.__mz; }
  function ok() { try { return !!(MZ() && MZ().budget && MZ().budget()); } catch (e) { return false; } }
  function budget() { try { return MZ().budget() || {}; } catch (e) { return {}; } }
  function money(n) { try { return MZ().money(n); } catch (e) { return String(n || 0); } }
  function list() { var b = budget(); return Array.isArray(b.extra) ? b.extra : []; }
  function num(v) { var d = String(v == null ? '' : v).replace(/[^\d]/g, ''); return d ? parseInt(d, 10) : 0; }
  function uid() { try { var i = MZ().ids(); if (i) return i; } catch (e) { } return 'ex' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function save(next) {
    try {
      MZ().set(function (s) {
        return Object.assign({}, s, {
          months: (s.months || []).map(function (m) {
            if (m.key !== s.active) return m;
            var b = Object.assign({}, m.budget || {});
            if (next.length) b.extra = next; else delete b.extra;
            return Object.assign({}, m, { budget: b });
          })
        });
      });
    } catch (e) { }
  }

  function incomeSection() {
    var inp = document.querySelector('input[aria-label="الدخل الشهري"]');
    return inp ? inp.closest('section.file-group') : null;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var box = null, rowsUl = null, totalEl = null;

  function paintTotal(sum) {
    if (!totalEl) return;
    if (!(sum > 0)) { totalEl.textContent = ''; totalEl.style.display = 'none'; return; }
    totalEl.textContent = '';
    totalEl.appendChild(document.createTextNode('إجمالي الدخل الإضافي '));
    var numEl = document.createElement('bdi');
    numEl.className = 'mz-extra-sum';
    numEl.textContent = money(sum);
    totalEl.appendChild(numEl);
    totalEl.appendChild(document.createTextNode(' جنيه'));
    totalEl.style.display = '';
  }

  function renderRows(items) {
    if (!rowsUl) return;
    rowsUl.textContent = '';
    items.forEach(function (it) { rowsUl.appendChild(rowEl(it)); });
    var sum = items.reduce(function (a, x) { return a + num(x && x.amount); }, 0);
    paintTotal(sum);
  }

  function ensureBox() {
    if (box && box.isConnected) return true;
    var income = incomeSection();
    if (!income) return false;
    box = build();
    income.parentNode.insertBefore(box, income.nextSibling);
    return true;
  }

  function rowEl(item) {
    var li = el('li', 'bud-row');
    li.setAttribute('data-id', item.id);

    var name = el('span', 'bud-name');
    var nameInp = document.createElement('input');
    nameInp.className = 'bud-input bud-name-input';
    nameInp.type = 'text';
    nameInp.placeholder = 'اسم الدخل';
    nameInp.setAttribute('aria-label', 'اسم الدخل الإضافي');
    nameInp.value = item.name || '';
    nameInp.addEventListener('input', function () {
      item.name = nameInp.value.slice(0, 40);
      save(list());
    });
    name.appendChild(nameInp);

    var amount = el('span', 'bud-amount');
    var amountInp = document.createElement('input');
    amountInp.className = 'bud-input bud-amount-input';
    amountInp.type = 'text';
    amountInp.inputMode = 'numeric';
    amountInp.dir = 'ltr';
    amountInp.placeholder = '0';
    amountInp.setAttribute('aria-label', 'مبلغ الدخل الإضافي');
    amountInp.value = item.amount ? money(item.amount) : '';
    amountInp.addEventListener('input', function () {
      item.amount = num(amountInp.value);
      var shown = item.amount ? money(item.amount) : '';
      if (shown !== amountInp.value) {
        var pos = amountInp.selectionStart;
        amountInp.value = shown;
        try { amountInp.setSelectionRange(pos, pos); } catch (e) { }
      }
      save(list());
      paintTotal(list().reduce(function (a, x) { return a + num(x && x.amount); }, 0));
    });
    amount.appendChild(amountInp);
    amount.appendChild(el('span', 'bud-unit', 'جنيه'));

    var del = el('button', 'bud-entry-del');
    del.type = 'button';
    del.setAttribute('aria-label', 'امسح ' + (item.name || 'الدخل الإضافي'));
    del.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    del.addEventListener('click', function () {
      var rest = list().filter(function (x) { return x.id !== item.id; });
      save(rest);
      if (ensureBox()) renderRows(rest);
    });

    li.appendChild(name);
    li.appendChild(amount);
    li.appendChild(del);
    return li;
  }

  function addRow(focus) {
    var items = list().slice();
    var item = { id: uid(), name: '', amount: 0 };
    items.push(item);
    save(items);
    if (ensureBox()) renderRows(items);
    if (focus && rowsUl) {
      var last = rowsUl.querySelector('li[data-id="' + item.id + '"] .bud-name-input');
      if (last) last.focus();
    }
  }

  function build() {
    var sec = el('section', 'file-group ' + GROUP);
    var head = el('div', 'file-group-head');
    head.appendChild(el('span', 'file-group-label', 'إضافي'));
    head.appendChild(el('h2', 'file-group-heading', 'دخل إضافي'));
    sec.appendChild(head);
    sec.appendChild(el('p', 'file-caption', 'أي دخل غير الراتب: شغل جانبي، إيجار، مكافأة. اختياري — سيبه فاضي لو مش محتاجه، وبيتحسب مع الراتب في التقسيمة واليومي.'));

    rowsUl = el('ul', 'bud-rows mz-extra-rows');
    sec.appendChild(rowsUl);

    var addWrap = el('div', 'mz-extra-add');
    var addBtn = el('button', 'mz-extra-addbtn');
    addBtn.type = 'button';
    addBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>إضافة دخل إضافي</span>';
    addBtn.addEventListener('click', function () { addRow(true); });
    addWrap.appendChild(addBtn);
    sec.appendChild(addWrap);

    totalEl = el('p', 'mz-extra-total');
    totalEl.style.display = 'none';
    sec.appendChild(totalEl);
    return sec;
  }

  function render(force) {
    if (!incomeSection()) return false;
    if (!ensureBox()) return false;
    if (!force) return true;
    var active = document.activeElement;
    var typing = !!(active && active.tagName === 'INPUT' && rowsUl.contains(active));
    if (typing) return true;
    renderRows(list());
    return true;
  }

  function start() {
    var tries = 0;
    (function wait() {
      if (!ok() || !incomeSection()) {
        if (++tries > 100) return;
        return setTimeout(wait, 150);
      }
      render(true);
      try {
        var obs = new MutationObserver(function () {
          if (!box || !box.isConnected) render(true);
        });
        obs.observe(document.body, { childList: true, subtree: true });
      } catch (e) { }
    })();
  }

  window.__mzExtra = { add: addRow, render: render, list: list };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
