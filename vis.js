/* أول الشهر — vis.js — مين يشوف إيه

   الأدمن = التليفون اللي عمل لينك المزامنة. الأدمن بس هو اللي بيشوف زرار العين
   جنب كل بند، وهو الوحيد اللي يقدر يغيّر الإعداد. التليفون التاني بياخد الإعداد
   من الحالة المشتركة ومش بيقدر يغيّره ولا يعدّل بند مخفي.

   الإخفاء عرض بس: مفيش أي رقم بيتغير في الحالة ولا في الحساب. اللي بيحصل إن
   الرقم بيتغطى بنقط على التليفون التاني، والخانة بتتقفل.

   القاعدة لما المرتب يبقى مخفي: كل رقم متحسب من المرتب بيتغطى كمان
   (مبالغ البنود، التحويش، الفاضل، اليومي، تقدم الهدف)، لأنها لو ظهرت يتعرف
   المرتب بالحساب. الفواتير والنسب بتفضل زي ما هي.
*/
(function () {
  'use strict';

  var DOTS = '\u2022\u2022\u2022\u2022';
  var NOTE = 'المرتب مخفي على التليفون ده، فكل رقم متحسب منه مخفي كمان.';
  var SPLIT_HIDDEN = 'المرتب مخفي على التليفون ده، فمبالغ التقسيمة والفاضل مش ظاهرة.';

  function S() { return window.__mzSync; }
  function state() { try { return window.__mz && window.__mz.get ? window.__mz.get() : null; } catch (e) { return null; } }
  function active() { var s = state(); if (!s) return null; return (s.months || []).filter(function (m) { return m.key === s.active; })[0] || (s.months || [])[0] || null; }
  function budget() { var m = active(); return (m && m.budget) || {}; }

  function admin() { try { return !!(S() && S().isAdmin && S().isAdmin()); } catch (e) { return false; } }
  function hid() { try { return (S() && S().hid && S().hid()) || {}; } catch (e) { return {}; } }
  function incomeHidden() { return !!hid().income; }

  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function incomeRow() {
    var inp = q('input[aria-label="\u0627\u0644\u062f\u062e\u0644 \u0627\u0644\u0634\u0647\u0631\u064a"]');
    return inp ? inp.closest('li.bud-row') : null;
  }
  function billRows() { return qa('li.bud-row').filter(function (r) { return !!q('button.bud-tick', r); }); }
  function catRows() { return qa('li.bud-row.bud-cat-row'); }
  function goalRows() { return qa('li.mz-goal'); }
  function spheres() { return qa('.sph-item').filter(function (x) { return !x.classList.contains('sph-add'); }); }

  function idsOf(list) { return (list || []).map(function (x) { return x && x.id; }); }

  /* ---------- تغطية الأرقام ---------- */

  function cover(el, on) {
    if (!el) return;
    if (on) {
      if (!el.classList.contains('mz-vis-hid')) {
        try { el.style.setProperty('--mz-dot', getComputedStyle(el).color); } catch (e) { }
        el.classList.add('mz-vis-hid');
      }
    } else if (el.classList.contains('mz-vis-hid')) {
      el.classList.remove('mz-vis-hid');
      try { el.style.removeProperty('--mz-dot'); } catch (e) { }
    }
  }

  function coverInput(inp, on) {
    if (!inp) return;
    if (on) {
      inp.classList.add('mz-vis-mask');
      inp.setAttribute('readonly', 'readonly');
      inp.setAttribute('tabindex', '-1');
    } else {
      inp.classList.remove('mz-vis-mask');
      if (inp.getAttribute('data-mz-ro') !== '1') { inp.removeAttribute('readonly'); inp.removeAttribute('tabindex'); }
    }
  }

  function lockRow(row, on) {
    if (!row) return;
    if (on) row.classList.add('mz-vis-locked');
    else row.classList.remove('mz-vis-locked');
  }

  /* ---------- سطر توضيحي ---------- */

  function noteFor(host, cls, text, on) {
    if (!host) return;
    var n = q('.' + cls);
    if (on) {
      if (!n) {
        n = document.createElement('p');
        n.className = cls + ' mz-vis-note';
        n.textContent = text;
        host.parentNode.insertBefore(n, host.nextSibling);
      }
    } else if (n) {
      n.parentNode.removeChild(n);
    }
  }

  /* ---------- زرار العين (أدمن بس) ---------- */

  function eyeSvg(hidden) {
    return hidden
      ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.1 10.1 0 0 1 12 20c-7 0-10-8-10-8a18.4 18.4 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M2 2l20 20"/></svg>'
      : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  }

  function paintEye(btn, hidden) {
    btn.innerHTML = eyeSvg(hidden);
    btn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    btn.setAttribute('aria-label', hidden ? 'ظاهر على تليفونها — دوس تخفيه' : 'ظاهر على تليفونها — دوس تخفيه');
    btn.title = hidden ? 'مخفي عن تليفونها' : 'ظاهر على تليفونها';
    btn.classList.toggle('is-hidden', !!hidden);
  }

  function toggleKey(kind, id) {
    if (!S() || !S().setVis) return;
    S().setVis(function (v) {
      var h = v.hid || {};
      var bucket = (kind === 'income') ? null : (h[kind] || {});
      if (kind === 'income') {
        h.income = h.income ? 0 : 1;
      } else {
        bucket[id] = bucket[id] ? 0 : 1;
        h[kind] = bucket;
      }
      return { admin: v.admin, hid: h };
    });
    refresh();
  }

  function syncLocalMask() {
    try {
      localStorage.setItem('budget-house-hide-income', incomeHidden() ? '1' : '0');
      if (window.__mzHide && window.__mzHide.apply) window.__mzHide.apply();
    } catch (e) { }
  }

  function ensureEye(row, kind, id, hidden) {
    if (!row) return;
    var host = q('.mz-goal-top', row) || row;
    var btn = q('button.mz-vis-eye', row);
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mz-eye mz-vis-eye';
      btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); toggleKey(kind, id); });
      row.insertBefore(btn, row.firstChild || null);
    }
    btn.classList.remove('mz-vis-off');
    paintEye(btn, hidden);
  }

  /* عين المشاركة بس هي اللي بتتقفل على التليفون اللي مش أدمن.
     عين الإخفاء المحلية (بتاعة hide.js) مالهاش علاقة بالمشاركة، وبتفضل على كل تليفون. */
  function dropShareEyes() {
    qa('button.mz-vis-eye').forEach(function (b) { b.classList.add('mz-vis-off'); });
  }

  function keepLocalEyes() {
    qa('button.mz-eye').forEach(function (b) {
      if (!b.classList.contains('mz-vis-eye')) b.classList.remove('mz-vis-off');
    });
  }

  /* ---------- التطبيق ---------- */

  var HINT = 'العين اللي في أول السطر بتخفي البند عن تليفونها. عين المرتب اللي جنب الرقم بتخفيه على شاشتك انت بس.';
  function hint(on) {
    var box = q('.mz-sync');
    if (!box) return;
    var h = q('.mz-vis-hint', box);
    if (on) {
      if (!h) {
        h = document.createElement('p');
        h.className = 'mz-vis-hint';
        h.textContent = HINT;
        var cap = q('.mz-backup-cap', box);
        if (cap && cap.nextSibling) box.insertBefore(h, cap.nextSibling);
        else box.appendChild(h);
      }
    } else if (h) h.parentNode.removeChild(h);
  }

  var labelTries = 0;
  function refresh() {
    keepLocalEyes();
    // الصفوف بتترسم بعد أول نداء، فبنعيد مرة أو مرتين لحد ما التسمية تلاقي مكانها
    if (labelTries < 3 && !q('.mz-col-label')) {
      labelTries++;
      setTimeout(function () { try { refresh(); } catch (e) { } }, 450);
    }
    var s = state();
    if (!s) return;
    var isAdmin = admin();
    var stat0 = null;
    try { stat0 = (S() && S().status) ? S().status() : null; } catch (e) { stat0 = null; }
    try { document.body.classList.toggle('mz-alone', !(stat0 && (stat0.room || stat0.secret))); } catch (e) { }
    var h = hid();
    var b = budget();
    var incomeH = !!h.income;

    if (isAdmin) {
      // الأدمن: عين جنب كل بند، ومفيش تغطية على شاشته
      qa('button.mz-eye').forEach(function (b) { b.classList.remove('mz-vis-off'); });
      // مفيش عين مشاركة على صف المرتب: المرتب مابيخرجش من الجهاز ده خالص
      var ir0 = incomeRow();
      var oldOwn = ir0 ? q('button.mz-vis-eye', ir0) : null;
      if (oldOwn && oldOwn.parentNode) oldOwn.parentNode.removeChild(oldOwn);
      var bills = billRows(), bIds = idsOf(b.fixed);
      bills.forEach(function (r, i) { if (bIds[i]) ensureEye(r, 'bills', bIds[i], (h.bills || {})[bIds[i]]); });
      var cats = catRows(), cIds = idsOf(b.cats);
      cats.forEach(function (r, i) { if (cIds[i]) ensureEye(r, 'cats', cIds[i], (h.cats || {})[cIds[i]]); });
      var gls = goalRows(), gIds = idsOf(s.goals);
      gls.forEach(function (r, i) { if (gIds[i]) ensureEye(r, 'goals', gIds[i], (h.goals || {})[gIds[i]]); });
      uncoverAll();
      qa('.mz-share').forEach(function (x) { x.parentNode && x.parentNode.removeChild(x); });
      qa('li.bud-cat-row .bud-pct').forEach(function (c) { c.classList.remove('mz-vis-gone'); });
      qa('li.bud-cat-row .bud-detail').forEach(function (d) { d.classList.remove('mz-vis-gone'); });
      columnLabel('\u0627\u0644\u0646\u0633\u0628\u0629 \u062F\u064A \u0646\u0633\u0628\u0629 \u0645\u0646 \u0627\u0644\u062F\u062E\u0644 \u0628\u0639\u062F \u0627\u0644\u062B\u0627\u0628\u062A');
      hint(true);
      return;
    }

    // التليفون التاني: مفيش عين، وفي تغطية
    hint(false);
    dropShareEyes();
    // التغطية الكاملة بتحصل بس لما التليفون يبقى جوه غرفة مش هو الأدمن فيها.
    // تليفون جديد لسه مامعاهوش غرفة ولا علامة أدمن: الصفحة بتفضل زي ما هي،
    // وإلا كان ماحدش يقدر يكتب مرتبه أول مرة.
    var raw = null, stat = null;
    try { raw = (S() && S().vis) ? S().vis() : null; } catch (e) { raw = null; }
    try { stat = (S() && S().status) ? S().status() : null; } catch (e) { stat = null; }
    var inRoom = !!(stat && (stat.room || stat.secret));
    var strip = !!raw && inRoom;
    if (!strip) { uncoverAll(); hint(false); columnLabel('\u0627\u0644\u0646\u0633\u0628\u0629 \u062F\u064A \u0646\u0633\u0628\u0629 \u0645\u0646 \u0627\u0644\u062F\u062E\u0644 \u0628\u0639\u062F \u0627\u0644\u062B\u0627\u0628\u062A'); }
    qa('li.bud-cat-row .bud-pct').forEach(function (c) { c.classList.remove('mz-vis-gone'); });
    qa('li.bud-cat-row .bud-detail').forEach(function (d) { d.classList.remove('mz-vis-gone'); });
    applyMask(h, strip ? true : incomeH, b, s, strip);
    if (inRoom) {
      // التليفون التاني: اسم البند والمبلغ وبس، مفيش نسبة خالص
      qa('li.bud-cat-row .bud-pct').forEach(function (c) { c.classList.add('mz-vis-gone'); });
      qa('li.bud-cat-row .bud-detail').forEach(function (d) { d.classList.add('mz-vis-gone'); });
      qa('.mz-share').forEach(function (x) { x.parentNode && x.parentNode.removeChild(x); });
      // التليفون التاني مفيهوش نسب، فالعنوان مايقولش "النسب والمبالغ"
      qa('main p, main h2, main h3, main span, main div').forEach(function (el) {
        if (el.children.length) return;
        var tx = el.textContent || '';
        if (tx.indexOf('\u0639\u062f\u0651\u0644 \u0627\u0644\u0646\u0633\u0628 \u0648\u0627\u0644\u0645\u0628\u0627\u0644\u063a') < 0) return;
        el.textContent = tx.replace('\u0639\u062f\u0651\u0644 \u0627\u0644\u0646\u0633\u0628 \u0648\u0627\u0644\u0645\u0628\u0627\u0644\u063a', '\u0639\u062f\u0651\u0644 \u0627\u0644\u0645\u0628\u0627\u0644\u063a');
      });
      var lbl0 = q('.mz-col-label');
      if (lbl0 && lbl0.parentNode) lbl0.parentNode.removeChild(lbl0);
    }
  }

  // التليفون التاني: النسبة اللي في خانة البند معناها "صرفت كام من مبلغ البند"،
  // مش نسبة من الدخل. النسبة من الدخل مابتخرجش من الجهاز أصلاً.
  function nz(v) {
    var t = String(v == null ? '' : v).replace(/[^\d.\-]/g, '');
    var n = parseFloat(t);
    return isFinite(n) ? n : 0;
  }

  function catShare() {
    qa('li.bud-cat-row').forEach(function (r) {
      var amount = nz(r.getAttribute('data-amount'));
      var spent = nz(r.getAttribute('data-spent'));
      var cell = q('.bud-pct', r);
      if (!cell) return;
      var inp = q('input.bud-pct-input', cell);
      if (inp) inp.classList.add('mz-vis-gone');
      var unit = q('.bud-unit', cell);
      if (unit) unit.classList.add('mz-vis-gone');
      var out = q('.mz-share', cell);
      if (!out) { out = document.createElement('span'); out.className = 'mz-share'; cell.appendChild(out); }
      out.textContent = amount > 0 ? (Math.round(spent * 100 / amount) + '%') : '\u2014';
      out.setAttribute('title', amount > 0 ? '\u0627\u0644\u0644\u064A \u0627\u062A\u0635\u0631\u0641 \u0645\u0646 \u0645\u0628\u0644\u063A \u0627\u0644\u0628\u0646\u062F' : '\u0645\u0641\u064A\u0634 \u0645\u0628\u0644\u063A \u0645\u062D\u062F\u062F \u0644\u0644\u0628\u0646\u062F');
    });
  }

  // سطر واحد فوق البنود يقول النسبة معناها إيه على التليفون ده
  function columnLabel(text) {
    var first = q('li.bud-cat-row');
    if (!first) return;
    var rows = first.closest('.bud-rows');
    if (!rows || !rows.parentNode) return;
    var el = q('.mz-col-label', rows.parentNode);
    if (!el) { el = document.createElement('p'); el.className = 'mz-col-label'; rows.parentNode.insertBefore(el, rows); }
    if (el.textContent !== text) el.textContent = text;
  }

  function uncoverAll() {
    qa('.mz-vis-hid').forEach(function (el) { el.classList.remove('mz-vis-hid'); });
    qa('.mz-vis-mask').forEach(function (el) { el.classList.remove('mz-vis-mask'); el.removeAttribute('readonly'); el.removeAttribute('tabindex'); });
    qa('.mz-vis-locked').forEach(function (el) { el.classList.remove('mz-vis-locked'); });
    qa('.mz-vis-bar').forEach(function (el) { el.classList.remove('mz-vis-bar'); });
    qa('.mz-vis-note').forEach(function (n) { n.parentNode && n.parentNode.removeChild(n); });
    qa('.mz-vis-hide-line').forEach(function (n) { n.classList.remove('mz-vis-hide-line'); });
    qa('.mz-vis-gone').forEach(function (n) { n.classList.remove('mz-vis-gone'); });
    qa('input[data-mz-ph]').forEach(function (i) { i.setAttribute('placeholder', i.getAttribute('data-mz-ph')); i.removeAttribute('data-mz-ph'); });
  }

  function applyMask(h, incomeH, b, s, strip) {
    var bills = billRows(), bIds = idsOf(b.fixed);
    var cats = catRows(), cIds = idsOf(b.cats);
    var gls = goalRows(), gIds = idsOf(s.goals);
    var sph = spheres();

    // الدخل
    var ir = incomeRow();
    var incomeInput = ir ? q('input.bud-amount-input', ir) : null;
    coverInput(incomeInput, incomeH);
    lockRow(ir, incomeH);
    noteFor(ir, 'mz-vis-income-note', NOTE, incomeH);

    // الفواتير
    bills.forEach(function (r, i) {
      var id = bIds[i], on = !!(id && (h.bills || {})[id]);
      var inp = q('input.bud-amount-input', r);
      coverInput(inp, on);
      lockRow(r, on);
      if (on) {
        qa('input,button', r).forEach(function (x) {
          if (x.classList.contains('bud-entry-del') || x.classList.contains('bud-tick') || x.classList.contains('bud-once-chip')) x.classList.add('mz-vis-locked');
        });
      }
    });

    // بنود التقسيمة
    cats.forEach(function (r, i) {
      var id = cIds[i], on = !!(id && (h.cats || {})[id]);
      coverInput(q('input.bud-amount-input', r), on);
      // مفيش مبلغ على التليفون ده: الخانة بتفضل فاضية بدل ما تبان صفر
      if (on) {
        var ai = q('input.bud-amount-input', r);
        if (ai && ai.getAttribute('placeholder')) { ai.setAttribute('data-mz-ph', ai.getAttribute('placeholder')); ai.setAttribute('placeholder', ''); }
      }
      lockRow(r, on);
      var sp = sph[i];
      if (sp) {
        cover(q('.sph-amt', sp), on);
        cover(q('.sph-meta', sp), on);
      }
    });

    // سطور سجل المصروف: صرفت بتاعها هي، وفاضل بتاع البند
    qa('li.bud-spend').forEach(function (r, i) {
      var id = cIds[i];
      var catH = !!(id && (h.cats || {})[id]);
      var nums = qa('bdi', r);
      cover(nums[0], catH);
      cover(nums[1], catH || incomeH);
      var bar = q('.bud-bar', r);
      if (bar) bar.classList.toggle('mz-vis-bar', catH || incomeH);
      lockRow(r, catH);
    });

    // الأهداف والتحويش
    gls.forEach(function (r, i) {
      var id = gIds[i], on = incomeH || !!(id && (h.goals || {})[id]);
      cover(q('.mz-goal-saved b', r), on);
      cover(q('.mz-goal-left b', r), on);
      coverInput(q('input.mz-goal-amt', r), on);
      var bar = q('.mz-goal-bar', r);
      if (bar) bar.classList.toggle('mz-vis-bar', on);
      lockRow(r, on);
    });

    // الفاضل واليومي والاحتياطي
    cover(q('.sph-hero .hn'), incomeH);
    cover(q('.sph-hero .hn2'), incomeH);
    cover(q('li.bud-buffer-row bdi'), incomeH);
    // صفوف بقت بتتحسب من مرتب مش موجود هنا: بتتشال مش بتتغطى
    var irGroup = ir ? ir.closest('.file-group') : null;
    if (strip && irGroup) irGroup.classList.add('mz-vis-gone');
    if (strip) qa('.bud-total-row').forEach(function (row) {
      var lab = ((row.firstChild && row.firstChild.textContent) || '').trim();
      if (lab === '\u0627\u0644\u062f\u062e\u0644' || lab === '\u0627\u0644\u062a\u0642\u0633\u064a\u0645\u0629' || lab === '\u0627\u062d\u062a\u064a\u0627\u0637\u064a \u062d\u0631' || lab === '\u0627\u0644\u0645\u062c\u0645\u0648\u0639') row.classList.add('mz-vis-gone');
    });
    if (strip) qa('p.bud-key').forEach(function (n) { n.classList.add('mz-vis-gone'); });
    if (strip) qa('li.bud-buffer-row').forEach(function (r) { r.classList.add('mz-vis-gone'); });
    // الكورات والهيرو بيرسموا مبالغ، والمبالغ دي مش موجودة على التليفون ده
    if (strip) ['#sph-hero', '#sph-wrap'].forEach(function (sel) {
      var el = q(sel);
      if (el) el.classList.add('mz-vis-gone');
    });

    var split = q('p.bud-split-state');
    if (split) {
      split.classList.toggle('mz-vis-hide-line', incomeH);
      var n = q('.mz-vis-split-note');
      if (incomeH) {
        if (!n) {
          n = document.createElement('p');
          n.className = 'mz-vis-split-note mz-vis-note';
          n.textContent = SPLIT_HIDDEN;
          split.parentNode.insertBefore(n, split.nextSibling);
        }
      } else if (n) n.parentNode.removeChild(n);
    }
  }

  /* ---------- التشغيل ---------- */

  var pending = 0;
  function schedule() {
    if (pending) return;
    pending = setTimeout(function () { pending = 0; try { refresh(); } catch (e) { } }, 120);
  }

  function start() {
    refresh();
    try {
      var obs = new MutationObserver(schedule);
      obs.observe(document.body, { childList: true, subtree: true });
    } catch (e) { }
    window.addEventListener('storage', schedule);
    setInterval(schedule, 2500);
  }

  window.__mzVis = {
    admin: admin,
    hid: hid,
    incomeHidden: incomeHidden,
    refresh: refresh,
    toggle: toggleKey
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
