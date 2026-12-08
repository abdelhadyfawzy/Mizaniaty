/* أول الشهر — قسم المستهدف: أهداف بتحوّش لها */
(function () {
  'use strict';

  function st() { return window.__mz ? window.__mz.get() : null; }
  function set(fn) { if (window.__mz) window.__mz.set(fn); }
  function money(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); }
  function digits(s) { var d = String(s == null ? '' : s).replace(/[^\d]/g, ''); return d ? Number(d.slice(0, 8)) : 0; }
  function activeMonth(s) {
    var found = (s.months || []).filter(function (m) { return m.key === s.active; })[0];
    return found || (s.months || [])[0];
  }
  function baseOf(b) {
    return Math.max(0, (b.income || 0) - (b.fixed || []).reduce(function (t, f) { return t + (f.amount || 0); }, 0));
  }
  function savingOf(b, gid) {
    var sv = (b.savings || []).filter(function (x) { return x.goalId === gid; })[0];
    return sv || { goalId: gid, pct: 0, amount: 0, source: 'pct' };
  }
  function monthSaving(b, gid) {
    var sv = savingOf(b, gid);
    return sv.source === 'pct' ? Math.round(baseOf(b) * (sv.pct || 0) / 100) : (sv.amount || 0);
  }
  function savedTotal(s, gid) {
    return (s.months || []).reduce(function (t, m) { return t + monthSaving(m.budget || {}, gid); }, 0);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function writeGoal(id, patch) {
    set(function (s) {
      return Object.assign({}, s, { goals: (s.goals || []).map(function (g) { return g.id === id ? Object.assign({}, g, patch) : g; }) });
    });
  }

  function writeSaving(id, patch) {
    set(function (s) {
      return Object.assign({}, s, {
        months: s.months.map(function (m) {
          if (m.key !== s.active) return m;
          var sv = (m.budget.savings || []).slice();
          var i = -1;
          sv.forEach(function (x, k) { if (x.goalId === id) i = k; });
          var next = Object.assign({ goalId: id, pct: 0, amount: 0, source: 'pct' }, i >= 0 ? sv[i] : {}, patch);
          if (i >= 0) sv[i] = next; else sv.push(next);
          return Object.assign({}, m, { budget: Object.assign({}, m.budget, { savings: sv }) });
        })
      });
    });
  }

  function addGoal(name, target) {
    var id = (window.__mz.ids ? window.__mz.ids() : 'g' + Date.now());
    set(function (s) {
      return Object.assign({}, s, {
        goals: (s.goals || []).concat([{ id: id, name: name, target: target || 0 }]),
        months: s.months.map(function (m) {
          if (m.key !== s.active) return m;
          var sv = (m.budget.savings || []).concat([{ goalId: id, pct: 0, amount: 0, source: 'pct' }]);
          return Object.assign({}, m, { budget: Object.assign({}, m.budget, { savings: sv }) });
        })
      });
    });
  }

  function deleteGoal(id) {
    set(function (s) {
      return Object.assign({}, s, {
        goals: (s.goals || []).filter(function (g) { return g.id !== id; }),
        months: s.months.map(function (m) {
          return Object.assign({}, m, {
            budget: Object.assign({}, m.budget, {
              savings: (m.budget.savings || []).filter(function (x) { return x.goalId !== id; })
            })
          });
        })
      });
    });
  }

  function goalCard(s, g) {
    var b = activeMonth(s).budget || {};
    var sv = savingOf(b, g.id);
    var saved = savedTotal(s, g.id);
    var target = g.target || 0;
    var left = Math.max(0, target - saved);
    var pct = target > 0 ? Math.min(100, Math.round(saved / target * 100)) : 0;
    var done = target > 0 && saved >= target;

    var li = el('li', 'mz-goal');
    li.setAttribute('data-state', done ? 'done' : 'ok');

    var top = el('div', 'mz-goal-top');
    var nameIn = document.createElement('input');
    nameIn.className = 'mz-goal-name';
    nameIn.type = 'text';
    nameIn.value = g.name || '';
    nameIn.setAttribute('aria-label', 'اسم الهدف');
    nameIn.addEventListener('change', function () { writeGoal(g.id, { name: nameIn.value.trim().slice(0, 40) || g.name }); });
    nameIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') nameIn.blur(); });
    top.appendChild(nameIn);

    var del = el('button', 'mz-goal-del', '');
    del.type = 'button';
    del.setAttribute('aria-label', 'امسح هدف ' + (g.name || ''));
    del.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    var armed = false;
    del.addEventListener('click', function () {
      if (armed) { deleteGoal(g.id); return; }
      armed = true;
      del.classList.add('ask');
      del.textContent = 'متأكد؟';
      setTimeout(function () { if (!armed) return; armed = false; del.classList.remove('ask'); del.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'; }, 4000);
    });
    var badge = el('span', 'mz-goal-pct-badge', target > 0 ? pct + '%' : '—');
    badge.setAttribute('aria-label', target > 0 ? 'اتحوّش ' + pct + '% من الهدف' : 'مفيش مبلغ مستهدف');
    top.appendChild(badge);

    top.appendChild(del);
    li.appendChild(top);

    var nums = el('div', 'mz-goal-nums');
    var savedWrap = el('span', 'mz-goal-saved');
    var bSaved = el('b', null, money(saved));
    savedWrap.appendChild(bSaved);
    savedWrap.appendChild(document.createTextNode(' جنيه اتحوّشوا'));
    nums.appendChild(savedWrap);

    var tWrap = el('span', 'mz-goal-target');
    if (target > 0) {
      tWrap.appendChild(document.createTextNode('من '));
      var bTarget = el('b', null, money(target));
      tWrap.appendChild(bTarget);
      tWrap.appendChild(document.createTextNode(' جنيه'));
    } else {
      tWrap.appendChild(document.createTextNode('مفيش مبلغ مستهدف'));
    }
    nums.appendChild(tWrap);
    li.appendChild(nums);

    var bar = el('div', 'mz-goal-bar');
    var fill = el('span');
    fill.style.width = (target > 0 ? pct : 0) + '%';
    bar.appendChild(fill);
    li.appendChild(bar);

    var foot = el('div', 'mz-goal-left');
    if (target > 0) {
      if (done) foot.textContent = 'وصلت للهدف 🎉';
      else {
        foot.appendChild(document.createTextNode('فاضل '));
        foot.appendChild(el('b', null, money(left)));
        foot.appendChild(document.createTextNode(' جنيه · اتحوّش ' + pct + '% من الهدف'));
      }
    } else {
      foot.textContent = 'حدّد المبلغ المستهدف عشان تشوف فاضل كام';
    }
    li.appendChild(foot);

    var save = el('div', 'mz-goal-save');
    save.appendChild(el('span', 'mz-goal-save-label', 'بتحوّش له كل شهر'));

    var pctIn = document.createElement('input');
    pctIn.className = 'mz-goal-pct';
    pctIn.type = 'text';
    pctIn.dir = 'ltr';
    pctIn.inputMode = 'decimal';
    pctIn.value = sv.source === 'pct' ? (sv.pct || 0) : (baseOf(b) > 0 ? Math.round((sv.amount || 0) / baseOf(b) * 1000) / 10 : 0);
    pctIn.setAttribute('aria-label', 'نسبة التحويش من الفاضل');
    pctIn.addEventListener('change', function () { writeSaving(g.id, { pct: Number(String(pctIn.value).replace(/[^\d.]/g, '')) || 0, source: 'pct' }); });
    save.appendChild(pctIn);
    save.appendChild(el('span', 'mz-goal-unit', '%'));

    var amtIn = document.createElement('input');
    amtIn.className = 'mz-goal-amt';
    amtIn.type = 'text';
    amtIn.dir = 'ltr';
    amtIn.inputMode = 'numeric';
    amtIn.value = money(monthSaving(b, g.id));
    amtIn.setAttribute('aria-label', 'مبلغ التحويش في الشهر');
    amtIn.addEventListener('change', function () { writeSaving(g.id, { amount: digits(amtIn.value), source: 'amount' }); });
    save.appendChild(amtIn);
    save.appendChild(el('span', 'mz-goal-unit', 'جنيه'));

    var tIn = document.createElement('input');
    tIn.className = 'mz-goal-target-in';
    tIn.type = 'text';
    tIn.dir = 'ltr';
    tIn.inputMode = 'numeric';
    tIn.placeholder = 'المبلغ المستهدف';
    tIn.value = target ? money(target) : '';
    tIn.setAttribute('aria-label', 'المبلغ المستهدف لـ ' + (g.name || ''));
    tIn.addEventListener('change', function () { writeGoal(g.id, { target: digits(tIn.value) }); });
    var tLabel = el('span', 'mz-goal-unit', 'المستهدف');
    save.appendChild(tLabel);
    save.appendChild(tIn);

    li.appendChild(save);
    return li;
  }

  function section(s) {
    var sec = el('section', 'file-group mz-goals');
    var head = el('div', 'file-group-head');
    head.appendChild(el('span', 'file-group-label', 'أهداف'));
    head.appendChild(el('h2', 'file-group-heading', 'أهداف بتحوّش لها'));
    sec.appendChild(head);

    var cap = el('p', 'mz-goal-cap', 'اللي بتحوّشه كل شهر بيتجمع لوحده على الهدف، والشهور كلها بتتحسب.');
    sec.appendChild(cap);

    var goals = (s.goals || []).filter(function (g) { return g.name; });
    if (goals.length) {
      var ul = el('ul', 'mz-goal-list');
      goals.forEach(function (g) { ul.appendChild(goalCard(s, g)); });
      sec.appendChild(ul);
    } else {
      var empty = el('div', 'mz-goal-empty', 'لسه مفيش هدف. ضيف هدف تحت وابدأ تحوّش له.');
      sec.appendChild(empty);
    }

    var add = el('div', 'mz-goal-add');
    var nameIn = document.createElement('input');
    nameIn.className = 'mz-goal-add-name';
    nameIn.type = 'text';
    nameIn.placeholder = 'اسم الهدف';
    nameIn.setAttribute('aria-label', 'اسم هدف جديد');
    var targetIn = document.createElement('input');
    targetIn.className = 'mz-goal-add-target';
    targetIn.type = 'text';
    targetIn.dir = 'ltr';
    targetIn.inputMode = 'numeric';
    targetIn.placeholder = 'المبلغ المستهدف (اختياري)';
    targetIn.setAttribute('aria-label', 'مبلغ هدف جديد');
    var go = el('button', 'mz-goal-add-go');
    go.type = 'button';
    go.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg> ضيف';
    function submit() {
      var name = nameIn.value.trim().slice(0, 40);
      if (!name) { nameIn.focus(); return; }
      addGoal(name, digits(targetIn.value));
      nameIn.value = '';
      targetIn.value = '';
    }
    go.addEventListener('click', submit);
    [nameIn, targetIn].forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); }); });
    add.appendChild(nameIn);
    add.appendChild(targetIn);
    add.appendChild(go);
    sec.appendChild(add);
    return sec;
  }

  function mount() {
    var s = st();
    if (!s) return;
    var main = document.querySelector('main.file-card');
    if (!main) return;
    var existing = main.querySelector('.mz-goals');
    if (existing && existing.querySelector('input:focus')) return; // ممنوع نبوّظ الكتابة

    var next = section(s);
    if (existing) existing.parentNode.replaceChild(next, existing);
    else {
      var anchor = main.querySelector('.bud-split-state');
      var sec = anchor ? anchor.closest('section') : null;
      if (sec && sec.parentNode) sec.parentNode.insertBefore(next, sec.nextSibling);
      else main.appendChild(next);
    }
  }

  var lastSnap = '';
  function tick() {
    var s = st();
    if (!s) return;
    var snap = JSON.stringify([s.active, s.goals, (activeMonth(s).budget || {}).savings, (activeMonth(s).budget || {}).income]);
    if (snap === lastSnap && document.querySelector('.mz-goals')) return;
    lastSnap = snap;
    mount();
  }

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () { scheduled = false; tick(); }, 60);
  }

  function boot() {
    tick();
    if (window.MutationObserver) {
      var obs = new MutationObserver(schedule);
      var main = document.querySelector('main.file-card');
      if (main) obs.observe(main, { childList: true, subtree: true });
    }
    document.addEventListener('change', function (e) {
      if (e.target && /mz-goal/.test(e.target.className || '')) { lastSnap = ''; schedule(); }
    }, true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 120); });
  else setTimeout(boot, 120);
})();
