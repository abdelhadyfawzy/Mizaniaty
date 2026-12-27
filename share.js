/* أول الشهر — share.js — زرار "شير" في شريط الشهور.
   بيشارك رابط التطبيق نفسه (مش لينك فيه أرقام البودجت).
   على الموبايل بيفتح شيت المشاركة بتاع النظام (واتساب، تليجرام، أي حاجة)،
   ولو المتصفح ماعندهوش، بينسخ اللينك ويقول للمستخدم إنه اتنسخ. */
(function () {
  'use strict';

  var BTN_ID = 'mz-share-btn';
  var ICON =
    '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false">' +
    '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>' +
    '<path d="M8.6 10.7 15.4 6.4M8.6 13.3l6.8 4.3"/>' +
    '</g></svg>';

  // اللينك النضيف: الأصل + المسار، من غير ?query أو #hash
  // (اللينك المحفوظ بيفضل في الصورة b2.<...> وفيه أرقام البودجت، فمش بيتشارك)
  function appUrl() {
    return location.origin + location.pathname;
  }

  function toast(msg) {
    var t = document.getElementById('mz-share-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'mz-share-toast';
      t.setAttribute('role', 'status');
      t.setAttribute('aria-live', 'polite');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('is-on'); }, 2600);
  }

  function copyLink(url) {
    var done = function () { toast('اللينك اتنسخ — ابعته لأي حد'); };
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) { done(); return; }
      } catch (e) {}
      window.prompt('انسخ اللينك:', url);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(fallback);
    } else fallback();
  }

  function share() {
    var url = appUrl();
    var data = {
      title: 'mizaniaty — أول الشهر',
      text: 'ميزانيتي — تطبيق أول الشهر',
      url: url
    };
    if (navigator.share) {
      navigator.share(data).catch(function (err) {
        // المستخدم قفل الشيت بنفسه: مفيش حاجة تتعمل
        if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) return;
        copyLink(url);
      });
      return;
    }
    copyLink(url);
  }

  function makeBtn() {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = BTN_ID;
    b.className = 'bud-month bud-share';
    b.setAttribute('aria-label', 'شير التطبيق');
    b.title = 'شير التطبيق';
    b.innerHTML = ICON + '<span>شير</span>';
    b.addEventListener('click', share);
    return b;
  }

  function place() {
    var nav = document.querySelector('main .bud-months');
    if (!nav) return false;
    var btn = document.getElementById(BTN_ID);
    if (!btn) btn = makeBtn();
    if (btn.parentNode !== nav || btn !== nav.lastElementChild) nav.appendChild(btn);
    return true;
  }

  function boot() {
    place();
    // الـReact بيرسم الشريط من جديد لما الشهور تتغير، فالزرار بيترجع مكانه
    var obs = new MutationObserver(function () { place(); });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
