/* أول الشهر — طبقة العرض. بتقرا الدوم اللي موجود وتبني الكورات والهيرو.
   مابتلمسش الحالة ولا الحفظ: كل الأرقام بتتقرا من الصفحة نفسها.
   نسخة الدمج: صفوف التقسيمة الحقيقية بتفضل مكانها (مش نسخة)، والشهور الحقيقية
   هي اللي بتتشكل، والأرقام بتتحدّث مع أي تغيير في الصفحة. */
(function () {
  'use strict';
  var WAVE = 'M-100 0 q25 -2.4 50 0 t50 0 t50 0 t50 0 t50 0 t50 0';

  function digits(s) { return parseInt(String(s == null ? '' : s).replace(/[^\d]/g, ''), 10) || 0; }
  // الأرقام اللي بتيجي من data-* ممكن تبقى سالبة (فاضل بالسالب = زيادة)،
  // فالعلامة لازم تتحفظ قبل ما نقص الأرقام.
  function signed(v) {
    var t = String(v == null ? '' : v).replace(/[^\d.\-]/g, '');
    var n = parseFloat(t);
    return isNaN(n) ? 0 : n;
  }
  function fmt(n) { return (Math.round(n) || 0).toLocaleString('en-US'); }
  function mk(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }

  function sphere(fill, uid, d1, d2, pct, tone) {
    var y = Math.min(96, Math.max(6, 100 - fill)).toFixed(1);
    var w = mk('div', 'sph');
    w.innerHTML =
      '<svg viewBox="0 0 100 100" aria-hidden="true"><defs>' +
      '<linearGradient id="g' + uid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A66BE"/><stop offset="1" stop-color="#223C82"/></linearGradient>' +
      '<radialGradient id="r' + uid + '" cx="50%" cy="50%" r="50%"><stop offset="58%" stop-color="#141A22" stop-opacity="0"/><stop offset="100%" stop-color="#141A22" stop-opacity=".10"/></radialGradient>' +
      '<radialGradient id="s' + uid + '" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '</defs><rect class="sph-empty" width="100" height="100" fill="#FBF7EC"/>' +
      '<rect y="' + y + '" width="100" height="' + (100 - y + 6).toFixed(1) + '" fill="url(#g' + uid + ')"/>' +
      '<g transform="translate(0,' + y + ')">' +
      '<g class="wave a" style="--d:' + d1 + 's"><path d="' + WAVE + ' V150 H-100 Z" fill="#3B54A4"/></g>' +
      '<g class="wave b" style="--d:' + d2 + 's"><path d="' + WAVE + ' V150 H-100 Z" fill="url(#g' + uid + ')"/>' +
      '<path d="' + WAVE + '" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="1" stroke-linecap="round"/></g>' +
      '</g><rect width="100" height="100" fill="url(#r' + uid + ')"/>' +
      '<ellipse cx="34" cy="20" rx="15" ry="8.5" fill="url(#s' + uid + ')"/></svg>' +
      '<span class="sph-pct ' + tone + '">' + pct + '</span>';
    return w;
  }

  function ball(i, name, budget, rem, spent) {
    var over = budget > 0 && spent > budget;
    // النسبة جوه الكورة = نسبة اللي فاضل. البند اللي اتعدى فاضله صفر،
    // فالزيادة بتتكتب لوحدها بالرقم وباللون بدل ما تختلط مع "فاضل".
    var fill = budget > 0 ? (over ? 0 : Math.max(2, Math.min(100, Math.round(rem * 100 / budget)))) : 0;
    var item = mk('div', 'sph-item' + (over ? ' sph-over' : ''));
    var tone = over ? 'over' : (fill > 74 ? 'light' : 'dark');
    item.appendChild(sphere(fill, i, (-0.4 - i * 1.3).toFixed(1), (-1.1 - i * 0.7).toFixed(1), fill + '%', tone));
    var n = mk('div', 'sph-name'); n.textContent = name; item.appendChild(n);
    var a = mk('div', 'sph-amt' + (over ? ' over' : ''));
    a.textContent = over ? fmt(spent - budget) : fmt(rem);
    item.appendChild(a);
    var m = mk('div', 'sph-meta' + (over ? ' over' : ''));
    m.textContent = budget > 0 ? (over ? 'زيادة عن البند' : 'من ' + fmt(budget)) : 'مفيش مبلغ';
    item.appendChild(m);
    return item;
  }

  // الأرقام بتتقرا من data-* اللي التطبيق نفسه بيحطها على الصفوف،
  // ولو مش موجودة بنرجع لقراءة النص زي الأول. نفس الأرقام، مفيش حساب جديد.
  function num(el, name) {
    var v = el && el.getAttribute('data-' + name);
    return v == null ? null : digits(v);
  }

  function readCats() {
    var rows = [].slice.call(document.querySelectorAll('.bud-cat-row'));
    var spends = [].slice.call(document.querySelectorAll('.bud-spend'));
    return rows.map(function (r, i) {
      var t = r.querySelector('.bud-title'), inp = r.querySelector('.bud-name-input');
      var name = (t && t.textContent.trim()) || (inp && inp.value.trim()) || 'بند';
      var amtIn = r.querySelector('.bud-amount-input');
      var amount = num(r, 'amount');
      if (amount == null) amount = digits(amtIn && amtIn.value);
      var spent = r.getAttribute('data-spent') == null ? null : signed(r.getAttribute('data-spent'));
      var rem = r.getAttribute('data-remaining') == null ? null : signed(r.getAttribute('data-remaining'));
      var sp = spends[i];
      if (rem == null) {
        rem = amount;
        if (sp) {
          var txt = (sp.querySelector('.bud-spend-sum') || {}).textContent || '';
          var over = txt.match(/زيادة\s*([\d,]+)/);
          var left = txt.match(/فاضل\s*([\d,]+)/);
          if (over) rem = 0;
          else if (left) rem = digits(left[1]);
          else {
            var bar = sp.querySelector('.bud-bar span');
            var pct = bar ? parseFloat(bar.style.width) || 0 : 0;
            rem = Math.round(amount * (1 - pct / 100));
          }
        }
      }
      if (spent == null) spent = Math.max(0, amount - rem);
      return {
        name: name,
        amount: amount,
        rem: Math.max(0, Math.min(amount, rem)),
        spent: spent
      };
    });
  }

  function heroData() {
    var daily = document.querySelector('.bud-daily b');
    if (!daily) return null;
    var bufRow = document.querySelector('.bud-buffer-row .bud-amount b');
    var span = document.querySelector('.bud-daily span');
    return {
      day: digits(daily.textContent),
      buf: digits(bufRow && bufRow.textContent),
      days: digits(span && span.textContent)
    };
  }

  function sectionOf(el) {
    while (el && !(el.tagName === 'SECTION' && el.classList.contains('file-group'))) el = el.parentElement;
    return el;
  }

  var applying = false;

  // ---- بند "مرة واحدة" ----
  // شيب صغير في صف كل بند ثابت؛ الضغط عليه بيقلب العلامة في حالة التطبيق،
  // والتطبيق نفسه هو اللي بيعرف يعرضها ويحفظها.
  function activeFixed(s) {
    var m = (s.months || []).filter(function (x) { return x.key === s.active; })[0] || (s.months || [])[0];
    return (m && m.budget && m.budget.fixed) || [];
  }

  function toggleOnce(id) {
    if (!window.__mz) return;
    window.__mz.set(function (s) {
      return Object.assign({}, s, {
        months: s.months.map(function (m) {
          if (m.key !== s.active) return m;
          return Object.assign({}, m, {
            budget: Object.assign({}, m.budget, {
              fixed: m.budget.fixed.map(function (f) {
                return f.id === id ? Object.assign({}, f, { once: f.once ? undefined : true }) : f;
              })
            })
          });
        })
      });
    });
    // التغيير بيغيّر كلاس الصف بس (مش النص)، فالمراقب مش هيلاحظه —
    // فبنزامن الشيب مع الحالة على طول.
    setTimeout(function () { try { decorateOnce(); } catch (e) {} }, 0);
    setTimeout(function () { try { decorateOnce(); } catch (e) {} }, 160);
  }

  function decorateOnce() {
    if (!window.__mz) return;
    var s = window.__mz.get();
    if (!s) return;
    var items = activeFixed(s);
    var rows = [].slice.call(document.querySelectorAll('li.bud-row[data-id]'));
    rows.forEach(function (row) {
      var id = row.getAttribute('data-id');
      var item = items.filter(function (f) { return f.id === id; })[0];
      if (!item) return;
      var name = row.querySelector('.bud-name');
      if (!name) return;
      var chip = name.querySelector('.bud-once-chip');
      if (!chip) {
        chip = mk('button', 'bud-once-chip');
        chip.type = 'button';
        chip.textContent = 'مرة واحدة';
        chip.addEventListener('click', function () { toggleOnce(id); });
        name.appendChild(chip);
      }
      var on = !!item.once;
      if (chip.getAttribute('aria-pressed') !== String(on)) {
        chip.setAttribute('aria-pressed', String(on));
        chip.setAttribute('aria-label', on
          ? 'البند ده مرة واحدة — دوس عشان يرجع شهري'
          : 'البند ده شهري — دوس عشان يبقى مرة واحدة');
      }
    });
  }

  function render() {
    try { decorateOnce(); } catch (e) {}
    var cats = readCats();
    var grid = document.getElementById('sph-grid');
    if (!grid) return;
    if (!cats.length) { grid.textContent = ''; document.body.classList.remove('sph-full'); return; }
    var frag = document.createDocumentFragment();
    cats.forEach(function (c, i) { frag.appendChild(ball(i + 1, c.name, c.amount, c.rem, c.spent)); });
    var add = mk('button', 'sph-item sph-add');
    add.type = 'button';
    add.setAttribute('aria-label', 'ضيف بند');
    add.innerHTML = '<div class="sph"><span class="plus">+</span></div><div class="sph-name">ضيف بند</div><div class="sph-amt">&nbsp;</div><div class="sph-meta">&nbsp;</div>';
    add.addEventListener('click', function () {
      var chip = document.querySelector('.bud-chip');
      if (chip) chip.click();
    });
    frag.appendChild(add);
    grid.textContent = '';
    grid.appendChild(frag);
    observeSpheres(grid);

    markSpendPct();
    ensureLegend(grid);
    var st = document.querySelector('.bud-split-state');
    if (st && !st.querySelector('bdi')) isolatePct(st);

    var split = sectionOf(document.querySelector('.bud-cat-row'));
    if (!split) return;
    var h = heroData();
    var hero = document.getElementById('sph-hero');
    if (!hero) {
      hero = mk('div', 'sph-hero'); hero.id = 'sph-hero';
      split.parentNode.insertBefore(hero, split);
    }
    if (!h) {
      hero.innerHTML =
        '<div class="hero-grid">' +
        '<div class="hl">تقدير اليوم</div><div class="hl end">احتياطي حر</div>' +
        '<div class="hn">—</div><div class="hn2">—</div>' +
        '<div class="hnote">جنيه في اليوم</div><div class="hnote end">بيغطي أي زيادة</div>' +
        '</div>' +
        '<div class="hero-meta">اكتب دخلك الشهر ده فوق، والأرقام هتتحسب لوحدها</div>';
      return;
    }
    var heroHTML =
      '<div class="hero-grid">' +
      '<div class="hl">تقدير اليوم</div><div class="hl end">احتياطي حر</div>' +
      '<div class="hn">' + fmt(h.day) + '</div><div class="hn2">' + fmt(h.buf) + '</div>' +
      '<div class="hnote">جنيه في اليوم</div><div class="hnote end">بيغطي أي زيادة</div>' +
      '</div>' +
      '<div class="hero-meta">' + (h.days ? h.days + ' ' : '') + 'يوم باقي، بعد التحويش والثابت</div>';
    if (hero.innerHTML !== heroHTML) hero.innerHTML = heroHTML;
  }

  // سطر توضيحي فوق الكورات: النسبة جوه الكورة = اللي فاضل من البند
  function ensureLegend(grid) {
    var wrap = grid.parentNode;
    if (!wrap || wrap.querySelector('.sph-legend')) return;
    var legend = mk('p', 'sph-legend');
    legend.textContent = 'النسبة جوه الكورة نسبة اللي فاضل من البند. لو البند اتعدى، الكورة بتبقى 0% والرقم اللي تحتها يبقى قيمة الزيادة، بالأحمر.';
    wrap.insertBefore(legend, grid);
  }

  // نسبة المصروف من مبلغ البند، بتتحط كـ data-pct عشان تظهر جنب "فاضل"
  function markSpendPct() {
    var rows = [].slice.call(document.querySelectorAll('.bud-spend'));
    rows.forEach(function (row) {
      var sum = row.querySelector('.bud-spend-sum');
      if (!sum) return;
      var amount = digits(row.getAttribute('data-amount'));
      var spent = digits(row.getAttribute('data-spent'));
      if (amount > 0) sum.setAttribute('data-pct', Math.round(spent * 100 / amount) + '%');
      else sum.removeAttribute('data-pct');
    });
  }

  // نسبة مكتوبة جوه جملة عربية بتطلع معكوسة (%84). بنعزلها لوحدها بالاتجاه الصح.
  function isolatePct(root) {
    var re = /(\d[\d.,]*\s?%)/;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var jobs = [], node;
    while ((node = walker.nextNode())) if (re.test(node.nodeValue)) jobs.push(node);
    jobs.forEach(function (t) {
      var parts = t.nodeValue.split(re), frag = document.createDocumentFragment(), hit = false;
      parts.forEach(function (p) {
        if (!p) return;
        if (re.test(p) && /^\s*\d/.test(p)) {
          hit = true;
          var b = document.createElement('bdi');
          b.setAttribute('dir', 'ltr');
          b.textContent = p.trim();
          frag.appendChild(b);
        } else {
          frag.appendChild(document.createTextNode(p));
        }
      });
      if (hit && t.parentNode) t.parentNode.replaceChild(frag, t);
    });
  }

  function observeSpheres(grid) {
    var items = grid.querySelectorAll('.sph-item');
    if (!items.length) return;
    if (!('IntersectionObserver' in window)) {
      [].forEach.call(items, function (i) { i.classList.add('sph-live'); });
      return;
    }
    if (!window.__sphIO) {
      window.__sphIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { en.target.classList.toggle('sph-live', en.isIntersecting); });
      }, { rootMargin: '120px' });
    }
    [].forEach.call(items, function (i) { window.__sphIO.observe(i); });
  }

  function build() {
    var row = document.querySelector('.bud-cat-row');
    if (!row) return;
    var split = sectionOf(row);
    if (!split) return;
    var list = split.querySelector('ul.bud-rows');
    if (!list) return;

    if (!document.getElementById('sph-wrap')) {
      var head = split.querySelector('.file-group-heading');
      if (head) head.textContent = 'بنود الشهر';

      var wrap = mk('div', 'sph-wrap');
      wrap.id = 'sph-wrap';
      var grid = mk('div', 'sph-grid');
      grid.id = 'sph-grid';
      wrap.appendChild(grid);

      var lab = mk('div', 'sph-editlabel');
      lab.textContent = 'التقسيمة — عدّل النسب والمبالغ';

      var anchor = split.querySelector('.bud-split-state') || list;
      split.insertBefore(wrap, anchor);
      split.insertBefore(lab, anchor);

      [].forEach.call(document.querySelectorAll('section.file-group'), function (sec) {
        if (sec === split) return;
        if (sec.querySelector('.bud-total')) sec.classList.add('awwal-hide');
      });
      document.body.classList.add('sph-full');
    }

    if (!list.classList.contains('sph-edit')) list.classList.add('sph-edit');
    applying = true;
    render();
    setTimeout(function () { applying = false; }, 0);
  }

  function once() {
    if (applying) return;
    try { build(); } catch (e) { /* الصفحة لسه بتبني */ }
  }

  function run() {
    once();
    setTimeout(once, 200);
    setTimeout(once, 600);
  }

  // الحركة بتقف لما التاب مش ظاهر، عشان ما تسحبش بطارية ولا معالج عالفاضي
  document.addEventListener('visibilitychange', function () {
    document.body.classList.toggle('sph-hidden', document.hidden);
  });

  if (document.readyState === 'complete') run(); else window.addEventListener('load', run);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(once, 150); });

  var t = null;
  new MutationObserver(function () {
    if (applying) return;
    if (t) return;
    t = setTimeout(function () {
      t = 0;
      if (!document.getElementById('sph-wrap') || !document.getElementById('sph-grid')) once();
      else {
        applying = true;
        try { render(); } catch (e) {}
        setTimeout(function () { applying = false; }, 0);
      }
    }, 180);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
})();
