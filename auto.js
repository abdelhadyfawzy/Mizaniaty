/* أول الشهر — auto.js — نسخة أوتوماتيك على الجهاز نفسه

   كل تعديل بيتحفظ في كذا نسخة ورا بعضها في المتصفح (localStorage).
   لو اتمسح كل حاجة، الصفحة بتعرض ترجّع آخر نسخة، وبعدها بتشتغل عادي.
   مفيش سيرفر ومفيش نت: النسخ عايشة على الجهاز ده لوحده.

   ليه بتنجي المسح والتحديث: زرار المسح بيشيل budget-house-v1 بس، والنسخ
   محفوظة في مفتاح تاني، وتحديث الـ service worker مابيمسحش localStorage.
*/
(function () {
  'use strict';

  var K_STATE = 'budget-house-v1';
  var K_AUTO = 'budget-house-auto';
  var MAX = 20;                     // آخر 20 تعديل، الأقدم بيتشال لوحده

  function read() {
    try { var a = JSON.parse(window.localStorage.getItem(K_AUTO) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function write(list) {
    try { window.localStorage.setItem(K_AUTO, JSON.stringify(list.slice(-MAX))); } catch (e) { }
  }

  // بنقرا الشكل اللي التطبيق بيحفظ بيه (نفس اللي في اللينك) عشان نعرف
  // الحالة دي فيها أرقام حقيقية ولا مجرد صفحة فاضية بعد المسح
  function decode(v) {
    try {
      var m = String(v).match(/b[12]\.([A-Za-z0-9_-]+)/);
      if (!m) return null;
      var s = m[1].replace(/-/g, '+').replace(/_/g, '/');
      s += '='.repeat((4 - s.length % 4) % 4);
      var bin = window.atob(s), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { return null; }
  }
  function hasContent(v) {
    if (String(v).indexOf('b1.') === 0 || String(v).indexOf('b1.') > 0) return true;
    var o = decode(v);
    if (!o) return false;
    var months = Array.isArray(o.m) ? o.m : [];
    for (var i = 0; i < months.length; i++) {
      var t = months[i] || [];
      if (Number(t[1]) > 0) return true;                 // دخل
      if ((t[2] || []).length) return true;              // فواتير
      if ((t[4] || []).length) return true;              // مصروف
    }
    return false;
  }

  function snap(v) {
    if (!v || String(v).length < 20) return;
    if (String(v).indexOf('b2.') < 0) return;         // مش حالة مفهومة، مانحفظهاش
    if (!hasContent(v)) return;                        // صفحة فاضية مش نسخة
    var list = read();
    var last = list[list.length - 1];
    if (last && last.b === v) return;                 // نفس الأرقام
    list.push({ at: Date.now(), b: v });
    write(list);
  }

  function hook() {
    try {
      var orig = window.localStorage.setItem;
      window.localStorage.setItem = function (k, v) {
        orig.call(window.localStorage, k, v);
        if (k === K_STATE) { try { snap(String(v)); } catch (e) { } }
      };
    } catch (e) { }
  }

  function fmt(at) {
    var d = new Date(at || Date.now());
    var hh = d.getHours(), mm = String(d.getMinutes()).padStart(2, '0');
    var ap = hh >= 12 ? 'م' : 'ص';
    var h12 = hh % 12; if (!h12) h12 = 12;
    return d.getDate() + '/' + (d.getMonth() + 1) + ' الساعة ' + h12 + ':' + mm + ' ' + ap;
  }

  function offer() {
    var list = read();
    if (!list.length) return;
    var last = list[list.length - 1];
    var box = document.createElement('div');
    box.className = 'mz-auto';
    var t = document.createElement('p');
    t.className = 'mz-auto-t';
    t.textContent = 'في نسخة أوتوماتيك من أرقامك';
    var b = document.createElement('p');
    b.className = 'mz-auto-b';
    b.textContent = 'آخر نسخة محفوظة على الجهاز ده من ' + fmt(last.at) + '. لو المسح كان بالغلط، ترجّعها زي ما كانت.';
    var row = document.createElement('div');
    row.className = 'mz-auto-row';
    var yes = document.createElement('button');
    yes.type = 'button'; yes.className = 'mz-auto-yes'; yes.textContent = 'رجّع النسخة';
    var no = document.createElement('button');
    no.type = 'button'; no.className = 'mz-auto-no'; no.textContent = 'امسحها';
    yes.addEventListener('click', function () {
      try { window.localStorage.setItem(K_STATE, last.b); } catch (e) { }
      location.replace(location.pathname);
    });
    no.addEventListener('click', function () {
      write([]);
      if (box.parentNode) box.parentNode.removeChild(box);
    });
    row.appendChild(yes); row.appendChild(no);
    box.appendChild(t); box.appendChild(b); box.appendChild(row);
    document.body.insertBefore(box, document.body.firstChild);
    // الصفحة بتترحّل لوحدها لأول الشهر، فبنرجّعها لفوق عشان النسخة تبان
    var top = function () { try { window.scrollTo(0, 0); } catch (e) { } };
    top(); setTimeout(top, 300); setTimeout(top, 1200);
  }

  function boot() {
    hook();
    var cur = null;
    try { cur = window.localStorage.getItem(K_STATE); } catch (e) { }
    if (cur) snap(cur);
    if (!cur || !hasContent(cur)) offer();
  }

  window.__mzAuto = { list: read, snap: snap, clear: function () { write([]); } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
