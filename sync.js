/* أول الشهر — sync.js — نفس الميزانية على تليفونين

   الفكرة كلها في سر واحد (٣٢ بايت) بيتولّد على التليفون نفسه، ومحدش بياخده غير
   اللي عنده اللينك:
       • عنوان الغرفة  = مشتق من السر (الريلي بيشوفه، ومش بيعرف السر)
       • مفتاح التشفير = مشتق من السر (AES-GCM، والتشفير بيحصل على التليفون)
       • هوية التوقيع  = مشتقة من السر (secp256k1، التليفونين بيتكلموا بنفس الهوية)
   يعني: مفيش حساب، مفيش سيرفر بيملك حاجة، والريلي بيشوف حاجة مش مفهومة.

   النقل: Nostr (kind 30078) على أربع ريليهات في نفس الوقت. واجهة النقل تحت
   (transport) ليها تنفيذ تاني على MQTT لو احتجناها.

   اللي مش بيتزامن أبداً: كود القفل (budget-lock-v1) وعلامة "سألناه" — دول
   لكل تليفون لوحده. اللي بيتزامن هو budget-house-v1 بس.

   قواعد الأمان اللي الكود بيمشي عليها:
     1) ممنوع ننشر حالة فاضية. لو حد مسح بياناته، المسح بيفضل على تليفونه.
     2) أول ما نفتح، بنسحب الأول قبل ما ننشر — عشان تليفون جديد ميمسحش أرقام
        التليفون التاني بحالته الفاضية.
     3) لو الجهازين اتعدّلوا من غير ما يشوفوا بعض، بنعمل دمج شهر بشهر،
        ونسخة الخسران بتتحفظ كاملة وزرار واحد بيرجّعها.
*/
(function () {
  'use strict';

  var K_STATE = 'budget-house-v1';
  var K_SECRET = 'budget-house-sync';
  var K_META = 'budget-house-sync-meta';
  var K_BASE = 'budget-house-sync-base';
  var K_ALT = 'budget-house-alt';
  var K_VIS = 'budget-house-vis';
  var K_DEAD = 'budget-house-dead-rooms';
  var K_DEV = 'budget-house-device';

  var KIND = 30078;
  var RELAYS = ['wss://relay.primal.net', 'wss://relay.snort.social', 'wss://nostr.mom', 'wss://nos.lol'];
  var MQTT_URLS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  var PUB_DEBOUNCE = 900;
  var PULL_TIMEOUT = 4000;
  var RETRY_MAX = 30000;

  var TE = window.TextEncoder ? new TextEncoder() : null;
  var TD = window.TextDecoder ? new TextDecoder() : null;

  var LOG = [];
  function log(o) { LOG.push(o); if (LOG.length > 60) LOG.shift(); }

  var S = {
    active: false, keys: null, room: null, transport: null, mode: 'nostr',
    pullDone: false, suppressUntil: 0, pubTimer: 0, lastCanon: '', conflict: false,
    status: 'idle', lastOk: 0, ui: {}
  };

  /* ---------- أدوات صغيرة ---------- */

  function ls(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { } }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) { } }
  function json(k) { try { return JSON.parse(ls(k) || 'null'); } catch (e) { return null; } }
  function jsonSet(k, v) { lsSet(k, JSON.stringify(v)); }

  function hex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return s;
  }
  function b64u(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64u(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // مقارنة سماحية: نفس المعنى مهما اختلف ترتيب المفاتيح أو وجود علامة فاضية
  var OPT = { once: 1, paid: 1, paidIn: 1, note: 1, at: 1, source: 1 };
  function canon(v) {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
      var o = {};
      Object.keys(v).sort().forEach(function (k) {
        var val = v[k];
        if (val === undefined || val === null) return;
        if (OPT[k] && (val === false || val === '')) return;
        o[k] = canon(val);
      });
      return o;
    }
    return v;
  }
  function eq(a, b) { return JSON.stringify(canon(a)) === JSON.stringify(canon(b)); }
  function rand(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
  function deviceId() {
    var d = ls(K_DEV);
    if (!d) { d = b64u(rand(6)); lsSet(K_DEV, d); }
    return d;
  }
  function meta() {
    var m = json(K_META) || {};
    return {
      t: Number(m.t) || 0, lastOk: Number(m.lastOk) || 0, dev: m.dev || deviceId(),
      c: Number(m.c) || 0, room: m.room || '', mine: !!m.mine
    };
  }
  function setMeta(patch) { var m = meta(); for (var k in patch) m[k] = patch[k]; jsonSet(K_META, m); return m; }
  function base() { return json(K_BASE); }
  function setBase(t, s, c) { jsonSet(K_BASE, { t: t, s: s, c: Number(c) || 0 }); }
  function alt() { return json(K_ALT); }
  function setAlt(t, s) { jsonSet(K_ALT, { t: t, s: s, at: Date.now() }); }
  function clearAlt() { lsDel(K_ALT); }

  /* إعداد الظهور: مين الأدمن وإيه المخفي عن التليفون التاني. بيسافر مع الحالة. */
  function vis() { var v = json(K_VIS); return (v && typeof v === 'object') ? v : null; }
  function setVisObj(v) { jsonSet(K_VIS, v); }
  function isAdmin() { var v = vis(); return !!v && v.admin && v.admin === meta().dev; }
  function visHid() { var v = vis(); return (v && v.hid && typeof v.hid === 'object') ? v.hid : {}; }
  function deadRooms() { var a = json(K_DEAD); return Array.isArray(a) ? a : []; }
  function markDead(room) { var a = deadRooms(); if (room && a.indexOf(room) < 0) { a.push(room); jsonSet(K_DEAD, a); } }
  function isDeadRoom(room) { return !!room && deadRooms().indexOf(room) >= 0; }

  function sign(state) { return JSON.stringify(canon(state)) + '|' + JSON.stringify(canon(vis() || {})); }

  function readState() { return json(K_STATE); }
  function liveState() { return (window.__mz && window.__mz.get && window.__mz.get()) || readState(); }

  /* ---------- اللي بيخرج من الجهاز ---------- */
  // المرتب مايخرجش من الجهاز ده خالص. اللي بيتبعت: الفواتير بأرقامها،
  // والبنود والتحويش بالنسبة بس. أي مبلغ متحسب من المرتب بيتشال من النشرة
  // نفسه، مش بيتغطى. التليفون التاني بياخد النسبة من غير المبلغ، فمش يقدر
  // يطلع منه المرتب ولا الفاضل ولا اليومي.
  function shareState(state) {
    if (!state) return state;
    var out;
    try { out = JSON.parse(JSON.stringify(state)); } catch (e) { return state; }
    (out.months || []).forEach(function (m) {
      var b = (m && m.budget) || {};
      delete b.income;
      // البنود بتخرج بمبلغها وبس. النسبة من الدخل مابتخرجش خالص:
      // مبلغ بند واحد ÷ نسبته = الدخل كله، فالاتنين مع بعض مش سر.
      (b.cats || []).forEach(function (c) {
        c.amount = Number(c.amount) || 0;
        c.source = 'amount';
        delete c.pct;
      });
      (b.savings || []).forEach(function (s) {
        s.pct = Number(s.pct) || 0;
        s.source = 'pct';
        delete s.amount;
      });
    });
    return out;
  }

  // على تليفون الأدمن: المرتب والمبالغ اللي هو كاتبها بيفضلوا بتوعه.
  // الغرفة بترجّعله النسب بس، فبيرجّع المبلغ بتاعه طول ما النسبة ما اتغيرتش.
  function keepOwn(merged, local) {
    if (!merged) return merged;
    var out;
    try { out = JSON.parse(JSON.stringify(merged)); } catch (e) { return merged; }
    var lm = {};
    ((local && local.months) || []).forEach(function (m) { if (m && m.key) lm[m.key] = m.budget || {}; });
    (out.months || []).forEach(function (m) {
      var b = m.budget || (m.budget = {});
      var lb = lm[m.key];
      if (!lb) return;
      b.income = Number(lb.income) || 0;
      (b.cats || []).forEach(function (c) {
        var lc = null;
        (lb.cats || []).forEach(function (x) { if (x && x.id === c.id) lc = x; });
        if (!lc) return;
        // البنود بقت بتمشي بمبلغها مش بنسبتها. الغرفة بترجّع مبلغ وبس من غير نسبة،
        // فلو المبلغ زي اللي عنده بالظبط يبقى مفيش حاجة اتغيرت: بند الأدمن يفضل زي ما هو
        // بنسبته ومبلغه. لو المبلغ اتغير فعلاً (حد عدّل من التليفون التاني) المبلغ الجديد هو اللي يمشي.
        if (c.pct === undefined || c.pct === null) {
          var lAmt = Number(lc.amount) || 0;
          var cAmt = Number(c.amount) || 0;
          if (lc.pct != null && cAmt === lAmt) { c.pct = Number(lc.pct); c.amount = lc.amount; c.source = lc.source || 'pct'; }
          else if (c.amount == null && lc.amount != null) { c.amount = lc.amount; c.source = lc.source || 'amount'; }
          return;
        }
        if (Number(c.pct) === Number(lc.pct) && lc.amount != null) { c.amount = lc.amount; c.source = lc.source || 'amount'; }
        else { c.pct = Number(c.pct) || 0; c.source = 'pct'; delete c.amount; }
      });
      (b.savings || []).forEach(function (sv) {
        var ls = null;
        (lb.savings || []).forEach(function (x) { if (x && x.goalId === sv.goalId) ls = x; });
        if (!ls) return;
        if (Number(sv.pct) === Number(ls.pct) && ls.amount != null) { sv.amount = ls.amount; sv.source = ls.source || 'amount'; }
        else { sv.pct = Number(sv.pct) || 0; sv.source = 'pct'; delete sv.amount; }
      });
    });
    return out;
  }

  function isEmptyState(s) {
    if (!s || !s.months || !s.months.length) return true;
    var any = false;
    for (var i = 0; i < s.months.length; i++) {
      var b = (s.months[i] && s.months[i].budget) || {};
      if (Number(b.income) > 0) any = true;
      if ((b.fixed || []).length) any = true;
      if ((b.spend || []).length) any = true;
      if ((b.savings || []).length) any = true;
    }
    return !any;
  }

  /* ---------- المفاتيح ---------- */

  function hkdf(secretBytes, info, len) {
    return crypto.subtle.importKey('raw', secretBytes, 'HKDF', false, ['deriveBits'])
      .then(function (k) {
        return crypto.subtle.deriveBits(
          { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: TE.encode(info) }, k, len * 8);
      })
      .then(function (bits) { return new Uint8Array(bits); });
  }

  function derive(secretB64) {
    var secret = unb64u(secretB64);
    return Promise.all([
      hkdf(secret, 'mizaniyati room v1', 16),
      hkdf(secret, 'mizaniyati enc v1', 32),
      hkdf(secret, 'mizaniyati sign v1', 32)
    ]).then(function (out) {
      var privHex = hex(out[2]);
      return crypto.subtle.importKey('raw', out[1], { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
        .then(function (key) {
          return {
            room: hex(out[0]),
            aes: key,
            priv: privHex,
            pub: hex(MZNoble.schnorr.getPublicKey(privHex))
          };
        });
    });
  }

  function encrypt(keys, text) {
    var iv = rand(12);
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, keys.aes, TE.encode(text)).then(function (ct) {
      var out = new Uint8Array(12 + ct.byteLength);
      out.set(iv, 0);
      out.set(new Uint8Array(ct), 12);
      return b64u(out);
    });
  }

  function decrypt(keys, b64) {
    try {
      var all = unb64u(b64);
      if (all.length < 20) return Promise.resolve(null);
      var iv = all.slice(0, 12), ct = all.slice(12);
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, keys.aes, ct)
        .then(function (pt) { return TD.decode(pt); })
        .catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  /* ---------- نقل ١: Nostr ---------- */

  function nostrTransport(keys, room, onPayload, onStatus) {
    var subs = [];
    var reqId = 'mz' + b64u(rand(4));
    var stopped = false;

    function status() {
      var ready = subs.filter(function (s) { return s.ready; }).length;
      onStatus(ready, subs.length);
    }

    function openRelay(slot) {
      if (stopped) return;
      var ws;
      try { ws = new WebSocket(slot.url); } catch (e) { retry(slot); return; }
      slot.ws = ws;
      ws.onopen = function () {
        log({ k: 'open', url: slot.url.replace('wss://', '') });
        slot.ready = true;
        slot.backoff = 2000;
        try {
          ws.send(JSON.stringify(['REQ', reqId, { kinds: [KIND], authors: [keys.pub], '#d': [room] }]));
        } catch (e) { }
        status();
      };
      ws.onmessage = function (ev) {
        var m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || !m.length) return;
        if (m[0] === 'EVENT' && m[2] && m[2].pubkey === keys.pub) {
          var hasD = (m[2].tags || []).some(function (t) { return t[0] === 'd' && t[1] === room; });
          if (hasD && typeof m[2].content === 'string') onPayload(m[2].content);
        } else if (m[0] === 'EOSE') {
          onPayload(null);
        } else if (m[0] === 'OK') {
          log({ k: 'ok', id: String(m[1] || '').slice(0, 6), accepted: m[2], msg: String(m[3] || '').slice(0, 40) });
          if (m[2] === true) slot.lastOk = Date.now(), status();
        } else if (m[0] === 'NOTICE' || m[0] === 'CLOSED') {
          log({ k: 'notice', url: slot.url.replace('wss://', ''), msg: String(m[1] || m[2] || '').slice(0, 60) });
        } else if (m[0] === 'PING') {
          try { ws.send(JSON.stringify(['PONG', m[1]])); } catch (e) { }
        }
      };
      ws.onerror = function () { try { ws.close(); } catch (e) { } };
      ws.onclose = function (e) {
        log({ k: 'close', url: slot.url.replace('wss://', ''), code: e && e.code });
        slot.ready = false;
        status();
        retry(slot);
      };
    }

    function retry(slot) {
      if (stopped) return;
      clearTimeout(slot.timer);
      slot.timer = setTimeout(function () { openRelay(slot); }, slot.backoff);
      slot.backoff = Math.min(slot.backoff * 2, RETRY_MAX);
    }

    RELAYS.forEach(function (url) {
      var slot = { url: url, ws: null, ready: false, backoff: 2000, timer: 0, lastOk: 0 };
      subs.push(slot);
      openRelay(slot);
    });

    return {
      publish: function (cipher, ca) {
        var ev;
        try {
          ev = {
            kind: KIND,
            created_at: ca || Math.floor(Date.now() / 1000),
            tags: [['d', room], ['t', 'mizaniyati']],
            content: cipher,
            pubkey: keys.pub
          };
          var ser = JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]);
          ev.id = hex(MZNoble.sha256(TE.encode(ser)));
          ev.sig = hex(MZNoble.schnorr.sign(ev.id, keys.priv));
        } catch (e) { return 0; }
        log({ k: 'ev', ca: ev.created_at, id: ev.id.slice(0, 6) });
        var raw = JSON.stringify(['EVENT', ev]);
        var n = 0;
        subs.forEach(function (s) { if (s.ready) { try { s.ws.send(raw); n++; } catch (e) { } } });
        return n;
      },
      poke: function () {
        subs.forEach(function (s) { if (!s.ready) { clearTimeout(s.timer); s.backoff = 2000; openRelay(s); } });
      },
      stop: function () {
        stopped = true;
        subs.forEach(function (s) { clearTimeout(s.timer); try { s.ws && s.ws.close(); } catch (e) { } });
      }
    };
  }

  /* ---------- نقل ٢: MQTT (احتياطي) ---------- */

  function mqttTransport(keys, room, onPayload, onStatus) {
    var topic = 'mizaniyati/v1/' + room;
    var slots = [], stopped = false;

    function frame(type, flags, body) {
      var len = body.length, rl = [], d;
      do { d = len % 128; len = Math.floor(len / 128); if (len > 0) d |= 128; rl.push(d); } while (len > 0);
      return new Uint8Array([(type << 4) | flags].concat(rl, body));
    }
    function str(s) { var b = TE.encode(s); return [b.length >> 8, b.length & 255].concat(Array.prototype.slice.call(b)); }
    function parse(buf) {
      var u = new Uint8Array(buf), type = u[0] >> 4, i = 1, len = 0, m = 1, x;
      for (; ;) { x = u[i++]; len += (x & 127) * m; m *= 128; if (!(x & 128)) break; }
      var body = u.slice(i, i + len);
      if (type === 3) {
        var tl = (body[0] << 8) | body[1];
        return { type: 3, topic: TD.decode(body.slice(2, 2 + tl)), payload: TD.decode(body.slice(2 + tl)) };
      }
      return { type: type };
    }
    function status() { onStatus(slots.filter(function (s) { return s.ready; }).length, slots.length); }
    function open(slot) {
      if (stopped) return;
      var ws;
      try { ws = new WebSocket(slot.url, 'mqtt'); } catch (e) { retry(slot); return; }
      ws.binaryType = 'arraybuffer';
      slot.ws = ws;
      ws.onopen = function () {
        ws.send(frame(1, 0, [0, 4, 0x4d, 0x51, 0x54, 0x54, 4, 0x02, 0, 60].concat(str('mz-' + room.slice(0, 12) + '-' + b64u(rand(3))))));
      };
      ws.onmessage = function (ev) {
        var d = ev.data;
        if (d && d.arrayBuffer && !(d instanceof ArrayBuffer)) {
          d.arrayBuffer().then(handle);
        } else handle(d);
      };
      function handle(buf) {
        var m = parse(buf);
        if (m.type === 2) {
          slot.ready = true; slot.backoff = 2000;
          ws.send(frame(8, 2, [0, 1].concat(str(topic), [0])));
          status();
        } else if (m.type === 3 && m.topic === topic) {
          slot.lastOk = Date.now();
          onPayload(m.payload);
        }
      }
      ws.onerror = function () { try { ws.close(); } catch (e) { } };
      ws.onclose = function () { slot.ready = false; status(); retry(slot); };
    }
    function retry(slot) {
      if (stopped) return;
      clearTimeout(slot.timer);
      slot.timer = setTimeout(function () { open(slot); }, slot.backoff);
      slot.backoff = Math.min(slot.backoff * 2, RETRY_MAX);
    }
    MQTT_URLS.forEach(function (url) {
      var slot = { url: url, ws: null, ready: false, backoff: 2000, timer: 0, lastOk: 0 };
      slots.push(slot);
      open(slot);
    });
    return {
      publish: function (cipher) {
        var raw = frame(3, 1, str(topic).concat(Array.prototype.slice.call(TE.encode(cipher))));
        var n = 0;
        slots.forEach(function (s) { if (s.ready) { try { s.ws.send(raw); n++; } catch (e) { } } });
        return n;
      },
      poke: function () {
        slots.forEach(function (s) { if (!s.ready) { clearTimeout(s.timer); s.backoff = 2000; open(s); } });
      },
      stop: function () {
        stopped = true;
        slots.forEach(function (s) { clearTimeout(s.timer); try { s.ws && s.ws.close(); } catch (e) { } });
      }
    };
  }

  /* ---------- الدمج ---------- */

  function pickVal(l, r, b, win) {
    if (eq(l, r)) return { v: l, conflict: false };
    if (b !== undefined && eq(l, b)) return { v: r, conflict: false };
    if (b !== undefined && eq(r, b)) return { v: l, conflict: false };
    return { v: win === 'r' ? r : l, conflict: true };
  }

  function mergeStates(L, R, B, lv, rv) {
    function winner() {
      if (!lv || !rv) return 'l';
      // العداد المنطقي الأول: بيزيد مع كل نشرة، ومش بيتأثر بساعة التليفون
      var lc = Number(lv.c) || 0, rc = Number(rv.c) || 0;
      if (lc !== rc) return lc > rc ? 'l' : 'r';
      if (lv.t !== rv.t) return lv.t > rv.t ? 'l' : 'r';
      return String(lv.d || '') >= String(rv.d || '') ? 'l' : 'r';
    }
    if (!L) return { state: R, conflicted: false };
    if (!R) return { state: L, conflicted: false };
    if (isEmptyState(L)) return { state: R, conflicted: false };
    if (isEmptyState(R)) return { state: L, conflicted: false };

    var conflicted = false;
    var out = { v: L.v || R.v || 2 };

    var win = winner();
    var active = pickVal(L.active, R.active, B ? B.active : undefined, win);
    out.active = active.v;

    var goals = pickVal(L.goals || [], R.goals || [], B ? (B.goals || []) : undefined, win);
    if (goals.conflict) conflicted = true;
    out.goals = goals.v;

    // المسح بيسب علامة: البند اللي اتشال أو الشهر اللي اتمسح مايرجعوش مع دمج تاني.
    // الاتحاد مقصود: علامة المسح عمرها ما بتتشال بالدمج، والمسح نفسه هو اللي بيفضل.
    var lg = L.gone || [], rg = R.gone || [], lmg = L.mgone || [], rmg = R.mgone || [];
    var lcg = L.cgone || [], rcg = R.cgone || [];
    out.cgone = lcg.slice();
    rcg.forEach(function (x) { if (out.cgone.indexOf(x) < 0) out.cgone.push(x); });
    out.gone = lg.slice();
    rg.forEach(function (x) { if (out.gone.indexOf(x) < 0) out.gone.push(x); });
    out.mgone = lmg.slice();
    rmg.forEach(function (x) { if (out.mgone.indexOf(x) < 0) out.mgone.push(x); });

    var lMonths = L.months || [], rMonths = R.months || [], bMonths = (B && B.months) || [];
    function byKey(list, k) { for (var i = 0; i < list.length; i++) if (list[i] && list[i].key === k) return list[i]; return undefined; }
    var keys = [];
    lMonths.forEach(function (m) { if (m && keys.indexOf(m.key) < 0) keys.push(m.key); });
    rMonths.forEach(function (m) { if (m && keys.indexOf(m.key) < 0) keys.push(m.key); });

    var months = [];
    keys.forEach(function (k) {
      var l = byKey(lMonths, k), r = byKey(rMonths, k), b = byKey(bMonths, k);
      if (l && !r) { months.push(b && eq(l, b) ? null : l); return; }
      if (!l && r) { months.push(b && eq(r, b) ? null : r); return; }
      if (!l && !r) return;
      var p = pickVal(l, r, b, win);
      if (p.conflict) conflicted = true;
      months.push(p.v);
    });
    out.months = months.filter(Boolean);
    if (!out.months.length) out.months = lMonths;
    if (out.mgone.length) {
      var keptMonths = out.months.filter(function (m) { return out.mgone.indexOf(m.key) < 0; });
      if (keptMonths.length) out.months = keptMonths;
    }
    if (!byKey(out.months, out.active)) out.active = out.months[0].key;

    return { state: out, conflicted: conflicted };
  }

  /* ---------- التطبيق ---------- */

  function applyState(next) {
    if (!next) return;
    if (!isAdmin()) next = shareState(next);
    log({ k: 'apply', inc: ((next.months || [])[0] || {}).budget ? next.months[0].budget.income : '?' });
    try { S.lastCanon = JSON.stringify(canon(next)); } catch (e) { }
    try {
      if (window.__mz && window.__mz.set) window.__mz.set(function () { return next; });
      else lsSet(K_STATE, JSON.stringify(next));
    } catch (e) { }
  }

  function publishNow() {
    if (!S.transport || !S.pullDone) return;
    if (S.dead || isDeadRoom(S.room)) return;
    var state = liveState();
    if (!state || isEmptyState(state)) return;
    var str = sign(state);
    if (str === S.lastCanon) return;
    var m = meta();
    var t = Math.max(Date.now(), (m.t || 0) + 1, S.minT || 0);
    var c = (m.c || 0) + 1;
    var shared = shareState(state);
    var payload = JSON.stringify({ t: t, d: m.dev, b: (base() || {}).t || 0, c: c, s: shared, v: vis() });
    encrypt(S.keys, payload).then(function (cipher) {
      if (!cipher) return;
      var ca = nextCreatedAt();
      var sent = S.transport.publish(cipher, ca);
      log({ k: 'tx', t: t, sent: sent, ca: ca, inc: (state.months || []).map(function (x) { return x.budget.income; }).join('/') });
      if (!sent) { S.pendingPublish = true; paint(); return; }
      S.pendingPublish = false;
      setMeta({ ca: ca });
      S.lastCanon = sign(state);
      setMeta({ t: t, dev: m.dev, lastOk: Date.now(), c: c });
      setBase(t, shared, c);
      S.minT = 0;
      S.keepMine = false;                  // أرقامنا طلعت للغرفة، خلاص مفيش حاجة نحميها
      paint();
    }).catch(function () { });
  }

  function nextCreatedAt() { return Math.max(Math.floor(Date.now() / 1000), (meta().ca || 0) + 1); }

  function publishTombstone() {
    if (!S.transport || !S.keys) return Promise.resolve(false);
    var m = meta();
    var t = Math.max(Date.now(), (m.t || 0) + 1);
    var ca = nextCreatedAt();
    var tr = S.transport;
    return encrypt(S.keys, JSON.stringify({ t: t, d: m.dev, b: t, s: null, gone: 1 })).then(function (c) {
      if (!c) return false;
      var n = 0;
      try { n = tr.publish(c, ca); } catch (e) { n = 0; }
      log({ k: 'tomb', sent: n, ca: ca });
      return n > 0;
    }).catch(function () { return false; });
  }

  function schedulePublish(delay) {
    if (!S.active || !S.pullDone) return;
    clearTimeout(S.pubTimer);
    S.pubTimer = setTimeout(publishNow, delay == null ? PUB_DEBOUNCE : delay);
  }

  function onLocalWrite() {
    if (!S.active || !S.pullDone) return;
    if (Date.now() < S.suppressUntil) return;         // بعد مسح البيانات: المسح بيفضل هنا
    var st = liveState();
    if (!st) return;
    if (sign(st) === S.lastCanon) return;   // ده مجرد حفظ للحالة اللي لسه وصلانا
    schedulePublish();
  }

  function handleRemote(cipher) {
    if (cipher === null) {           // EOSE: خلصنا اللي متخزن
      if (!S.pullDone) {
        S.pullDone = true;
        var st = liveState();
        if (!isEmptyState(st)) schedulePublish(200);
        paint();
      }
      return;
    }
    decrypt(S.keys, cipher).then(function (text) {
      if (!text) return;
      var p;
      try { p = JSON.parse(text); } catch (e) { return; }
      if (p && p.gone) {                       // اللينك القديم اتقفل من التليفون التاني
        if (p.d === meta().dev) return;        // ده إحنا اللي قفلناه
        log({ k: 'gone', d: p.d, dev: meta().dev });
        markDead(S.room);
        stopSync();
        lsDel(K_SECRET); lsDel(K_BASE); lsDel(K_ALT);
        S.dead = true;
        setBannerText(CLOSED_TEXT);
        showBanner(false);
        paint();
        return;
      }
      if (!p || !p.s || !p.t) return;

      if (Number(p.c) > meta().c) setMeta({ c: Number(p.c) });

      if (S.keepMine) {                    // اختار "خلي أرقامي": منتبنّاش اللي في الغرفة، بننشر فوقه
        S.minT = Math.max(S.minT || 0, (Number(p.t) || 0) + 1);
        S.pullDone = true;
        S.lastCanon = '';
        schedulePublish(60);
        paint();
        return;
      }
      if (S.forceAdopt) {                  // اختار "استخدم أرقام اللينك": بناخد اللي في الغرفة زي ما هو
        S.forceAdopt = false;
        S.lastCanon = '';
        adopt(p, null, false, null);
        return;
      }

      var m = meta();
      var local = liveState();
      var b = base();
      if (!local) return;

      var remoteNew = !b || !eq(p.s, b.s);
      var localNew = !b || !eq(local, b.s);
      log({ k: 'rx', pt: p.t, mt: m.t, bt: b ? b.t : null, rNew: remoteNew, lNew: localNew,
        pinc: (p.s.months || []).map(function (x) { return x.budget.income; }).join('/'),
        linc: (local.months || []).map(function (x) { return x.budget.income; }).join('/'),
        binc: b ? (b.s.months || []).map(function (x) { return x.budget.income; }).join('/') : '-' });

      if (p.d === m.dev && p.t <= m.t) { S.pullDone = true; return; }   // صدى قديم بتاعنا
      // نشرة أقدم من النسخة اللي إحنا عليها = صدى من ريلاي متأخر، مش تعديل جديد
      if (b) {
        var pC = Number(p.c) || 0, bC = Number(b.c) || 0;
        if (pC < bC || (pC === bC && (Number(p.t) || 0) <= (Number(b.t) || 0))) {
          S.pullDone = true;
          if (localNew) schedulePublish(300);
          return;
        }
      }
      if (!remoteNew) {
        S.pullDone = true;
        // نفس الأرقام، بس إعداد الظهور اتغير: بناخده من غير ما نلمس الحالة
        if (p.v && typeof p.v === 'object' && !eq(vis() || {}, p.v)) {
          setVisObj(p.v);
          if (!localNew) S.lastCanon = sign(local);
          if (window.__mzVis && window.__mzVis.refresh) window.__mzVis.refresh();
        }
        if (localNew) schedulePublish(300);
        return;
      }
      if (!localNew) {
        adopt(p, null, false, local);
        return;
      }
      var res = mergeStates(shareState(local), shareState(p.s), b ? shareState(b.s) : null, { t: m.t, d: m.dev, c: m.c }, { t: p.t, d: p.d, c: Number(p.c) || 0 });
      if (isAdmin()) res.state = keepOwn(res.state, local);
      log({ k: 'merge', pt: p.t, conf: res.conflicted, tookRemote: eq(res.state, p.s),
        minc: (res.state.months || []).map(function (x) { return x.budget.income; }).join('/') });
      adopt(p, res.state, res.conflicted, local);
    });
  }

  function adopt(p, merged, conflicted, prevLocal) {
    var m = meta();
    var next = merged || p.s;
    if (isAdmin()) next = keepOwn(next, liveState());
    else next = shareState(next);
    if (p.v && typeof p.v === 'object') {                 // إعداد الظهور بيمشي مع النسخة اللي بناخدها
      setVisObj(p.v);
      if (window.__mzVis && window.__mzVis.refresh) setTimeout(function () { try { window.__mzVis.refresh(); } catch (e) { } }, 30);
    }
    // لو اللي بعت التعديل مكنش شايف آخر نسخة عندنا، يبقى تعديلين في نفس الوقت
    if (!conflicted && prevLocal && p.b && p.b < m.t && !eq(p.s, shareState(prevLocal))) conflicted = true;
    var differs = !eq(next, liveState());
    log({ k: 'adopt', differs: differs, conf: !!conflicted, inc: ((next.months || [])[0] || {}).budget ? next.months[0].budget.income : '?' });
    if (differs) applyState(next);
    S.pullDone = true;
    S.lastCanon = sign(next);
    setMeta({ t: Math.max(p.t, m.t), dev: m.dev, lastOk: Date.now() });
    setBase(p.t, p.s, p.c);
    if (conflicted) {
      setAlt(p.t, prevLocal || p.s);
      S.conflict = true;
      showBanner();
      var t2 = Math.max(Date.now(), p.t + 1);
      var c2 = (meta().c || 0) + 1;
      encrypt(S.keys, JSON.stringify({ t: t2, d: m.dev, b: p.t, c: c2, s: shareState(next) })).then(function (c) {
        if (!c) return;
        var sent = S.transport.publish(c);
        if (sent > 0) { setMeta({ t: t2, dev: m.dev, lastOk: Date.now(), c: c2 }); setBase(t2, next, c2); }
      });
    }
    paint();
  }

  function onStatus(ready, total) {
    S.status = ready > 0 ? 'online' : 'offline';
    if (ready > 0) {
      S.lastOk = Date.now();
      setMeta({ lastOk: Date.now() });
      if (S.pendingPublish) { S.pendingPublish = false; schedulePublish(600); }
    }
    paint();
  }

  function startSync(secret) {
    stopSync();
    return derive(secret).then(function (keys) {
      S.keys = keys;
      S.room = keys.room;
      if (isDeadRoom(keys.room)) {
        S.dead = true; S.active = false; S.pullDone = false;
        setBannerText(CLOSED_TEXT);
        showBanner(false);
        paint();
        return;
      }
      if (meta().room !== keys.room) setMeta({ room: keys.room, c: 0 });
      S.active = true;
      S.dead = false;
      S.pullDone = false;
      S.lastCanon = '';
      S.conflict = false;
      S.mode = (ls('budget-house-sync-mode') === 'mqtt') ? 'mqtt' : 'nostr';
      var make = S.mode === 'mqtt' ? mqttTransport : nostrTransport;
      S.transport = make(keys, keys.room, handleRemote, onStatus);
      setTimeout(function () {
        if (!S.pullDone) { S.pullDone = true; var st = liveState(); if (!isEmptyState(st)) schedulePublish(200); paint(); }
      }, PULL_TIMEOUT);
      paint();
    });
  }

  function stopSync() {
    if (S.transport) { try { S.transport.stop(); } catch (e) { } }
    S.transport = null;
    S.active = false;
    S.pullDone = false;
  }

  /* ---------- اللينك ---------- */

  function linkFor(secret) {
    return location.origin + location.pathname + '#k=' + secret;
  }

  function secretFromUrl() {
    var h = String(location.hash || '').replace(/^#/, '');
    var q = String(location.search || '').replace(/^\?/, '');
    var m = (h + '&' + q).match(/(?:^|&)k=([A-Za-z0-9_-]{40,60})/);
    return m ? m[1] : null;
  }

  function newSecret() { return b64u(rand(32)); }

  /* ---------- الواجهة ---------- */

  function short(sec) { return sec ? (String(sec).slice(0, 6) + '…' + String(sec).slice(-4)) : ''; }

  // الانضمام لغرفة لينك: mode = 'use' ناخد أرقام اللينك، 'keep' نبعته أرقامنا فوقهم
  function joinRoom(sec, mode) {
    S.pendingJoin = null;
    lsSet(K_SECRET, sec);
    lsDel(K_BASE); lsDel(K_ALT);
    setMeta({ mine: mode === 'keep', room: '', c: 0 });
    if (mode === 'keep') setVisObj({ admin: meta().dev, hid: visHid() });
    else lsDel(K_VIS);
    S.conflict = false; S.dead = false; S.minT = 0;
    if (S.ui && S.ui.banner) S.ui.banner.hidden = true;
    try { history.replaceState(null, '', location.pathname + location.search + '#k=' + sec); } catch (e) { }
    if (mode === 'use') S.forceAdopt = true;
    else { S.keepMine = true; S.lastCanon = ''; setTimeout(function () { S.keepMine = false; }, 8000); }
    startSync(sec).then(function () {
      setTimeout(function () { if (!S.keepMine) publishNow(); }, 900);
    });
    paint();
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function timeStr(ts) {
    if (!ts) return '';
    try {
      var d = new Date(ts);
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    } catch (e) { return ''; }
  }

  function paint() {
    var u = S.ui;
    if (!u.box) return;
    var secret = ls(K_SECRET);

    if (S.pendingJoin) {                       // لينك على غرفة تانية وفيه أرقام هنا: منغيّرش حاجة قبل ما يقرر
      if (u.gate) u.gate.hidden = false;
      if (u.gateText) u.gateText.textContent =
        'الأرقام اللي على التليفون ده هتتبدّل بالأرقام المحفوظة في اللينك ' + short(S.pendingJoin) +
        '، ومش هترجع إلا لو رجّعتها من باك أب. تحب تعمل إيه؟';
      if (u.actions) u.actions.hidden = true;
      if (u.linkRow) u.linkRow.hidden = true;
      if (u.roomLine) u.roomLine.hidden = true;
      if (u.status) u.status.hidden = true;
      if (u.note) u.note.hidden = true;
      if (u.banner) u.banner.hidden = true;
      return;
    }
    if (u.gate) u.gate.hidden = true;
    if (u.actions) u.actions.hidden = false;
    if (u.status) u.status.hidden = false;
    if (u.note) u.note.hidden = false;

    if (!secret) {
      u.status.textContent = 'مش متزامن. اعمل لينك وابعته للتليفون التاني.';
      u.status.className = 'mz-sync-status';
      if (u.linkRow) u.linkRow.hidden = true;
      if (u.makeBtn) u.makeBtn.hidden = false;
      if (u.newBtn) u.newBtn.hidden = true;
      return;
    }
    if (u.linkRow) u.linkRow.hidden = false;
    if (u.makeBtn) u.makeBtn.hidden = true;
    if (u.newBtn) u.newBtn.hidden = false;
    if (u.linkInput) u.linkInput.value = linkFor(secret);
    if (u.roomLine) {
      u.roomLine.hidden = false;
      u.roomLine.textContent = 'انت على اللينك ' + short(secret) + ' · ' +
        (meta().mine ? 'أرقامك هي اللي في الغرفة دي' : 'الأرقام اللي في الغرفة دي جاية من لينك تاني');
    }

    var txt;
    if (S.status === 'online') {
      var t = timeStr(meta().lastOk);
      txt = t ? 'متصل · آخر مزامنة ' + t : 'متصل';
      u.status.className = 'mz-sync-status ok';
    } else if (S.status === 'offline') {
      txt = 'مش متصل دلوقتي. الأرقام هنا محفوظة، وبتتزامن أول ما النت يرجع.';
      u.status.className = 'mz-sync-status warn';
    } else {
      txt = 'بيحاول يتصل…';
      u.status.className = 'mz-sync-status';
    }
    u.status.textContent = txt;
  }

  var CONFLICT_TEXT = 'في تعديلين في نفس الوقت على نفس الشهر. نسخة التانية محفوظة.';
  var CLOSED_TEXT = 'اللينك ده اتقفل من التليفون التاني. خد اللينك الجديد منه.';
  function setBannerText(t) { if (S.ui.bannerText) S.ui.bannerText.textContent = t; }
  function showBanner(withRestore) {
    var u = S.ui;
    if (!u.banner) return;
    if (u.restoreBtn) u.restoreBtn.hidden = (withRestore === false);
    u.banner.hidden = false;
  }

  function mount() {
    var save = document.querySelector('.bud-save');
    if (!save) return false;
    var group = save.closest('.file-group') || save.parentNode;
    if (!group || group.querySelector('.mz-sync')) return true;

    var box = el('div', 'mz-backup mz-sync');
    box.appendChild(el('h3', 'mz-backup-title', 'مزامنة مع تليفون تاني'));
    box.appendChild(el('p', 'mz-backup-cap',
      'لينك واحد بيخلي التطبيق على تليفونين يقرا نفس الأرقام: اللي بيتحفظ في واحد بيظهر في التاني. الأرقام بتتشفر على التليفون قبل ما تطلع.'));

    var gate = el('div', 'mz-sync-gate');
    gate.hidden = true;
    gate.appendChild(el('div', 'mz-sync-gate-title', 'اللينك ده على غرفة تانية'));
    var gateText = el('p', 'mz-sync-gate-text', '');
    gate.appendChild(gateText);
    var gateUse = el('button', 'mz-backup-btn solid', 'استخدم أرقام اللينك');
    gateUse.type = 'button';
    gateUse.addEventListener('click', function () { if (S.pendingJoin) joinRoom(S.pendingJoin, 'use'); });
    gate.appendChild(gateUse);
    var gateKeep = el('button', 'mz-backup-btn', 'خلي أرقامي وأبعتها للغرفة دي');
    gateKeep.type = 'button';
    gateKeep.addEventListener('click', function () { if (S.pendingJoin) joinRoom(S.pendingJoin, 'keep'); });
    gate.appendChild(gateKeep);
    var gateSkip = el('button', 'mz-backup-btn ghost', 'سيبها زي ما هي');
    gateSkip.type = 'button';
    gateSkip.addEventListener('click', function () {
      S.pendingJoin = null;
      var cur = ls(K_SECRET);
      try { history.replaceState(null, '', location.pathname + location.search + (cur ? '#k=' + cur : '')); } catch (e) { }
      paint();
      if (cur && !S.active) startSync(cur).then(function () { setTimeout(paint, 400); });
    });
    gate.appendChild(gateSkip);
    box.appendChild(gate);

    var actions = el('div', 'mz-backup-actions');
    var makeBtn = el('button', 'mz-backup-btn solid', 'اعمل لينك المزامنة');
    makeBtn.type = 'button';
    makeBtn.addEventListener('click', function () {
      var sec = newSecret();
      lsSet(K_SECRET, sec);
      lsDel(K_BASE); lsDel(K_ALT);
      setMeta({ mine: true, room: '', c: 0 });
      setVisObj({ admin: meta().dev, hid: visHid() });
      S.conflict = false; S.dead = false; S.minT = 0;
      if (S.ui.banner) S.ui.banner.hidden = true;
      try { history.replaceState(null, '', location.pathname + location.search + '#k=' + sec); } catch (e) { }
      startSync(sec).then(function () { setTimeout(publishNow, 600); });
      paint();
    });
    actions.appendChild(makeBtn);

    var newBtn = el('button', 'mz-backup-btn', 'لينك جديد');
    newBtn.type = 'button';
    newBtn.hidden = true;
    var armed = false, armTimer = 0;
    newBtn.addEventListener('click', function () {
      if (!armed) {
        armed = true;
        newBtn.textContent = 'متأكد؟ اللينك القديم هيقف';
        newBtn.classList.add('ask');
        clearTimeout(armTimer);
        armTimer = setTimeout(function () {
          armed = false;
          newBtn.textContent = 'لينك جديد';
          newBtn.classList.remove('ask');
        }, 5000);
        return;
      }
      armed = false;
      clearTimeout(armTimer);
      newBtn.textContent = 'لينك جديد';
      newBtn.classList.remove('ask');
      var sec = newSecret();
      var oldRoom = S.room;
      markDead(oldRoom);
      var done = false;
      function go() {                        // بنستنى علامة القفل تطلع فعلًا قبل ما نسيب الغرفة القديمة
        if (done) return;
        done = true;
        lsSet(K_SECRET, sec);
        lsDel(K_BASE); lsDel(K_ALT);
        setMeta({ mine: true, room: '', c: 0 });
        setVisObj({ admin: meta().dev, hid: visHid() });
        S.conflict = false; S.dead = false; S.minT = 0;
        if (S.ui.banner) S.ui.banner.hidden = true;
        try { history.replaceState(null, '', location.pathname + location.search + '#k=' + sec); } catch (e) { }
        startSync(sec).then(function () { setTimeout(publishNow, 600); });
        paint();
      }
      publishTombstone().then(function () {
        setTimeout(function () { publishTombstone(); }, 700);   // تاني وتالت عشان الريليهات كلها تاخد بالها
        setTimeout(function () { publishTombstone(); }, 1500);
        setTimeout(go, 2100);
      });
      setTimeout(go, 3200);                  // لو الريلي اتأخر، منعلّقش الزرار
    });
    actions.appendChild(newBtn);
    box.appendChild(actions);

    var linkRow = el('div', 'mz-sync-link');
    linkRow.hidden = true;
    var linkInput = document.createElement('input');
    linkInput.type = 'text';
    linkInput.readOnly = true;
    linkInput.dir = 'ltr';
    linkInput.className = 'mz-sync-input';
    linkInput.setAttribute('aria-label', 'لينك المزامنة');
    linkInput.addEventListener('focus', function () { linkInput.select(); });
    var copyBtn = el('button', 'mz-backup-btn', 'انسخ');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', function () {
      var v = linkInput.value;
      var done = function () { copyBtn.textContent = 'اتنسخ'; setTimeout(function () { copyBtn.textContent = 'انسخ'; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(done).catch(function () { linkInput.select(); });
      else { linkInput.select(); try { document.execCommand('copy'); done(); } catch (e) { } }
    });
    linkRow.appendChild(linkInput);
    linkRow.appendChild(copyBtn);
    box.appendChild(linkRow);

    var roomLine = el('div', 'mz-sync-room', '');
    roomLine.hidden = true;
    box.appendChild(roomLine);

    var status = el('div', 'mz-sync-status', '');
    box.appendChild(status);

    var note = el('p', 'mz-sync-note',
      'اللينك ده هو المفتاح: اللي معاه يقدر يقرا الأرقام ويعدّلها. ابعته بس للتليفون اللي عايزه يشاركك.');
    box.appendChild(note);

    var banner = el('div', 'mz-sync-banner');
    banner.hidden = true;
    var bannerText = el('span', 'mz-sync-banner-text', CONFLICT_TEXT);
    banner.appendChild(bannerText);
    var restore = el('button', 'mz-backup-btn', 'رجّع النسخة التانية');
    restore.type = 'button';
    restore.addEventListener('click', function () {
      var a = alt();
      if (!a || !a.s) { banner.hidden = true; return; }
      applyState(a.s);
      setMeta({ t: Math.max(Date.now(), (meta().t || 0) + 1), dev: meta().dev });
      setBase(meta().t, a.s, meta().c);
      S.lastCanon = '';
      clearAlt();
      banner.hidden = true;
      S.conflict = false;
      setTimeout(function () { publishNow(); }, 400);
    });
    banner.appendChild(restore);
    box.appendChild(banner);

    group.appendChild(box);
    S.ui = { box: box, status: status, linkRow: linkRow, linkInput: linkInput, makeBtn: makeBtn, newBtn: newBtn, banner: banner, bannerText: bannerText, restoreBtn: restore,
      gate: gate, gateText: gateText, roomLine: roomLine, actions: actions, note: note };
    paint();
    return true;
  }

  /* ---------- التشغيل ---------- */

  function hookStorage() {
    try {
      var origSet = window.localStorage.setItem;
      window.localStorage.setItem = function (k, v) {
        origSet.call(window.localStorage, k, v);
        if (k === K_STATE) onLocalWrite();
      };
      var origRemove = window.localStorage.removeItem;
      window.localStorage.removeItem = function (k) {
        origRemove.call(window.localStorage, k);
        if (k === K_STATE) S.suppressUntil = Date.now() + 5000;   // المسح بيفضل على التليفون
      };
    } catch (e) { }
  }

  function boot() {
    hookStorage();
    var fromUrl = secretFromUrl();
    var candidate = (fromUrl && ls(K_SECRET) !== fromUrl) ? fromUrl : null;
    var secret = ls(K_SECRET);

    var tries = 0;
    (function waitDom() {
      if (mount() || ++tries > 60) {
        // القرار بعد ما التطبيق يبان، عشان نعرف التليفون ده فيه أرقام ولا لأ
        if (candidate) {
          if (!isEmptyState(liveState())) {
            S.pendingJoin = candidate;          // فيه أرقام: مندخلش غرفة تانية غير بسؤال
          } else {
            lsSet(K_SECRET, candidate); lsDel(K_BASE); lsDel(K_ALT);
            setMeta({ mine: false, room: '', c: 0 });
            secret = candidate;
          }
        }
        if (secret && !S.pendingJoin) startSync(secret).then(function () { setTimeout(function () { if (!S.pullDone) { S.pullDone = true; paint(); } }, 300); });
        else paint();
        return;
      }
      setTimeout(waitDom, 250);
    })();

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && S.transport && S.transport.poke) S.transport.poke();
    });
    window.addEventListener('online', function () { if (S.transport && S.transport.poke) S.transport.poke(); });
  }

  window.__mzSync = {
    status: function () { return { active: S.active, mode: S.mode, pullDone: S.pullDone, status: S.status, meta: meta(), room: S.room, secret: ls(K_SECRET), keepMine: !!S.keepMine, forceAdopt: !!S.forceAdopt, pendingJoin: S.pendingJoin || null }; },
    publishNow: publishNow,
    mergeStates: mergeStates,
    apply: applyState,
    log: function () { return LOG.slice(); },
    setMode: function (m) { lsSet('budget-house-sync-mode', m); },
    makeSecret: newSecret,
    linkFor: linkFor,
    vis: vis,
    isAdmin: isAdmin,
    hid: visHid,
    setVis: function (fn) {
      var v = vis() || { admin: meta().dev, hid: {} };
      var next = fn({ admin: v.admin, hid: (v.hid && typeof v.hid === 'object') ? v.hid : {} });
      setVisObj(next);
      if (S.active && S.pullDone) schedulePublish(300);
      return next;
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
