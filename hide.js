/* أول الشهر — hide.js — اخفاء الدخل من الشاشة

   زرار عين جنب خانة الدخل. دوسة تخفي الرقم، دوسة ترجّعه.
   الإخفاء عرض بس: الرقم بيفضل زي ما هو في الحالة والحساب، والنسب واليومية
   والفلوس كلها زي ما هي — إحنا بس بنخلي الرقم مايتقريش على الشاشة.

   التفضيل بيتحفظ على الجهاز لوحده (budget-house-hide-income)، ومش داخل في:
     الحالة المتزامنة (budget-house-v1)، ولا اللينك، ولا ملف النسخة (JSON)،
     ولا التليفون التاني. ده اختيار شاشة، مش رقم.
*/
(function () {
  'use strict';

  var KEY = 'budget-house-hide-income';
  var SEL = 'input[aria-label="الدخل الشهري"]';

  function on() { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } }
  function apply() {
    var root = document.documentElement;
    if (on()) root.classList.add('mz-hide-income');
    else root.classList.remove('mz-hide-income');
    paintBtn();
  }

  function eye(closed) {
    return closed
      ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.1 10.1 0 0 1 12 20c-7 0-10-8-10-8a18.4 18.4 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M2 2l20 20"/></svg>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  }

  var btn = null;

  function paintBtn() {
    if (!btn) return;
    var hidden = on();
    btn.innerHTML = eye(hidden);
    btn.setAttribute('aria-label', hidden ? 'اظهر الدخل' : 'اخفي الدخل');
    btn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    btn.title = hidden ? 'اظهر الدخل' : 'اخفي الدخل';
  }

  function toggle() {
    try { localStorage.setItem(KEY, on() ? '0' : '1'); } catch (e) { }
    apply();
  }

  function mount() {
    var inp = document.querySelector(SEL);
    if (!inp) return false;
    var amount = inp.parentNode;
    var row = amount && amount.parentNode;
    if (!row) return false;
    var mine = row.querySelector('.mz-eye:not(.mz-vis-eye)');
    if (mine) { mine.classList.add('mz-hide-eye'); btn = mine; paintBtn(); return true; }

    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mz-eye mz-hide-eye';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      toggle();
    });
    row.insertBefore(btn, amount);
    paintBtn();
    return true;
  }

  function start() {
    apply();
    var tries = 0;
    (function wait() {
      if (mount() || ++tries > 80) return;
      setTimeout(wait, 150);
    })();
    // لو React بنى الصف من جديد، نرجّع الزرار مكانه
    try {
      var obs = new MutationObserver(function () {
        if (!document.querySelector('.mz-eye:not(.mz-vis-eye)')) mount();
      });
      obs.observe(document.body, { childList: true, subtree: true });
    } catch (e) { }
  }

  window.__mzHide = { on: on, toggle: toggle, apply: apply };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
