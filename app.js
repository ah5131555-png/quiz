/* كويز السكاشن — student app (static PWA front end)
   Talks to the same Google Apps Script backend as a JSON API. */
(function () {
  'use strict';

  var EXEC = (window.QZ_EXEC || '').trim();
  var S = { attempt: null, token: null, qs: [], ans: [], cur: 0, deadline: 0, offset: 0, hbT: null, tickT: null, over: false, progKey: '', progT: null, meta: null };
  var $ = function (id) { return document.getElementById(id); };
  var TRIAL = '';
  try { var mT = String(location.search || '').match(/[?&]trial=([A-Za-z0-9]+)/); if (mT) { TRIAL = mT[1]; } } catch (eT) {}

  /* ---------- transport ---------- */
  function api(action, payload) {
    var body = Object.assign({ action: action }, payload || {});
    return fetch(EXEC, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      cache: 'no-store'
    }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }

  function err(m) { $('err0').textContent = m || ''; }

  /* ---------- device fingerprint (same shape the backend expects) ---------- */
  var S_did = '';
  (function () {
    function gen() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('d' + Date.now() + '-' + Math.random().toString(16).slice(2)); }
    var stores = [];
    try { if (window.localStorage) { stores.push(window.localStorage); } } catch (e0) {}
    try { if (window.sessionStorage) { stores.push(window.sessionStorage); } } catch (e1) {}
    for (var i = 0; i < stores.length; i++) { try { var v = stores[i].getItem('quiz_did'); if (v) { S_did = v; break; } } catch (e2) {} }
    if (!S_did) { try { var mc = String(document.cookie || '').match(/(?:^|;\s*)quiz_did=([^;]+)/); if (mc) { S_did = decodeURIComponent(mc[1]); } } catch (e3) {} }
    if (!S_did) { S_did = gen(); }
    for (var j = 0; j < stores.length; j++) { try { stores[j].setItem('quiz_did', S_did); } catch (e4) {} }
    try { document.cookie = 'quiz_did=' + encodeURIComponent(S_did) + ';path=/;max-age=31536000;SameSite=Lax'; } catch (e5) {}
  })();

  var S_ip = '';
  try {
    if (window.fetch) {
      var ipc = window.AbortController ? new AbortController() : null;
      var ipt = setTimeout(function () { try { if (ipc) ipc.abort(); } catch (e0) {} }, 4000);
      fetch('https://api.ipify.org?format=json', { cache: 'no-store', signal: ipc ? ipc.signal : undefined })
        .then(function (r) { return r.json(); })
        .then(function (j) { try { clearTimeout(ipt); S_ip = String((j && j.ip) || '').slice(0, 45); } catch (e2) {} })
        .catch(function () {});
    }
  } catch (e1) {}

  var S_ua = String(navigator.userAgent || '');
  var S_uh = '';
  try {
    if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      navigator.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion', 'uaFullVersion'])
        .then(function (h) { try { S_uh = JSON.stringify({ m: h.model || '', p: h.platform || '', pv: h.platformVersion || '', v: h.uaFullVersion || '' }); } catch (e2) {} })
        .catch(function () {});
    }
  } catch (e1) {}

  /* ---------- code formatting (Django tags -> <code>) ---------- */
  function fmtCode(t) {
    if (typeof t !== 'string') t = String(t);
    return t.replace(/(\{%.*?%\}|\{\{.*?\}\}|<\/?[a-zA-Z][^>]*>|\b(?:upper|lower|capfirst|title|truncatewords|truncatechars|slice|cut|add|wordcount|length_is|length|filesizeformat|divisibleby|get_digit|phone2numeric|timesince|first|last|humanize|intcomma|naturalday|if|elif|else|for|endfor|endif|item|items_list|name|views|Condition|settings|py|load)\b)/g, '<code>$1</code>');
  }

  /* ---------- meta (quiz title / counts) ---------- */
  var S_quiz = '';
  function loadMeta() {
    api('meta', { quiz: S_quiz }).then(function (m) {
      if (!m || !m.ok) return;
      S.meta = m;
      if (m.title) { $('metaTitle').textContent = m.title; document.title = m.title + ' — م. أحمد حسام'; }
      if (m.sub) $('metaSub').textContent = m.sub;
      if (m.count) $('metaCount').textContent = m.count;
      if (m.minutes) { $('metaMin').textContent = m.minutes; $('timer').textContent = pad(m.minutes) + ':00'; }
    }).catch(function () {});
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function paintState(hasOpen) {
    var s = $('s-start'), k = $('s-soon'), w = document.querySelector('.wrap');
    if (hasOpen) {
      if (k) { k.style.display = 'none'; }
      if (s) { s.style.display = ''; }
      if (w) { w.style.justifyContent = ''; }
    } else {
      if (s) { s.style.display = 'none'; }
      if (k) { k.style.display = 'block'; }
      if (w) { w.style.justifyContent = 'center'; }
    }
  }
  function saveState(open) {
    try {
      var slim = [];
      for (var i = 0; i < open.length; i++) { slim.push({ id: open[i].id, title: open[i].title || '', live: !!open[i].live }); }
      localStorage.setItem('qz_state', JSON.stringify({ open: slim, ts: Date.now() }));
    } catch (e) {}
  }
  /* cheap public state feed (a static file), falls back to the backend list */
  function fetchState() {
    var url = String(window.QZ_STATE_URL || '');
    if (!url) { return api('quizList'); }
    return fetch(url + (url.indexOf('?') > -1 ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) { throw new Error('state ' + r.status); } return r.text(); })
      .then(function (t) {
        var i = t.indexOf('setResponse(');
        var st = t.indexOf('{', i > -1 ? i : 0);
        var en = t.lastIndexOf('}');
        if (i < 0 || st < 0 || en < 0) { throw new Error('state parse'); }
        var obj = JSON.parse(t.slice(st, en + 1));
        var cell = obj && obj.table && obj.table.rows && obj.table.rows[0] && obj.table.rows[0].c && obj.table.rows[0].c[0];
        var raw = cell ? cell.v : null;
        if (typeof raw !== 'string') { throw new Error('state empty'); }
        var s = JSON.parse(raw);
        var open = [];
        var arr = (s && s.open) || [];
        for (var k2 = 0; k2 < arr.length; k2++) { if (arr[k2] && arr[k2].id) { open.push({ id: arr[k2].id, title: arr[k2].title || '', live: !!arr[k2].live, closed: false }); } }
        return { ok: true, list: open };
      });
  }
  function loadQuizPick() {
    if (S.pickBusy) { return; }
    S.pickBusy = true;
    fetchState().then(function (d) {
      if (!d || !d.ok || !d.list) { return; }
      var open = [];
      for (var i = 0; i < d.list.length; i++) { if (d.list[i] && d.list[i].closed === false) { open.push(d.list[i]); } }
      var box = $('quizPick'), sel = $('quizSel2'), btn = $('startBtn');
      saveState(open);
      if (!open.length) {
        S_quiz = '';
        if (box) { box.style.display = 'none'; }
        if (btn) { btn.disabled = true; btn.textContent = '\u0645\u0641\u064a\u0634 \u0643\u0648\u064a\u0632 \u0645\u0641\u062a\u0648\u062d \u062f\u0644\u0648\u0642\u062a\u064a'; }
        paintState(false);
        return;
      }
      paintState(true);
      if (btn) { btn.disabled = false; if (btn.textContent === '\u0645\u0641\u064a\u0634 \u0643\u0648\u064a\u0632 \u0645\u0641\u062a\u0648\u062d \u062f\u0644\u0648\u0642\u062a\u064a') { btn.textContent = '\u0627\u0628\u062f\u0623 \u0627\u0644\u0643\u0648\u064a\u0632'; } }
      if (open.length === 1) {
        if (box) { box.style.display = 'none'; }
        if (open[0].title && $('metaTitle')) { $('metaTitle').textContent = open[0].title; }
        if (S_quiz !== open[0].id) { S_quiz = open[0].id; loadMeta(); }
        return;
      }
      if (box && sel) {
        box.style.display = '';
        var html = '';
        for (var j = 0; j < open.length; j++) { html += '<option value="' + open[j].id + '">' + open[j].title + '</option>'; }
        if (sel.innerHTML !== html) {
          sel.innerHTML = html;
          sel.value = open[0].id;
          sel.onchange = function () { S_quiz = sel.value; loadMeta(); };
          S_quiz = sel.value;
          loadMeta();
        }
      }
    }).catch(function () {}).then(function () { S.pickBusy = false; });
  }


  /* ---------- start ---------- */
  var S_group = '';
  Array.prototype.forEach.call(document.querySelectorAll('.segb'), function (b) {
    b.onclick = function () {
      Array.prototype.forEach.call(document.querySelectorAll('.segb'), function (x) { x.classList.remove('sel'); });
      b.classList.add('sel');
      S_group = b.dataset.g;
      err('');
    };
  });

  function startGo(n, tries) {
    api('start', { name: n, group: S_group, did: S_did, ua: S_ua, uh: S_uh, ip: S_ip, quiz: S_quiz }).then(function (d) {
      if (!d || !d.ok) {
        if (d && d.busy && tries < 60) {
          $('startBtn').textContent = 'جاري الدخول...';
          setTimeout(function () { startGo(n, tries + 1); }, 700 + Math.random() * 1600);
          return;
        }
        err((d && d.error) || 'مشكلة في الاتصال، حاول تاني');
        $('startBtn').disabled = false;
        $('startBtn').textContent = 'ابدأ الكويز';
        return;
      }
      S.attempt = d.attempt; S.token = d.token; S.qs = d.questions;
      S.ans = (d.resumed && d.answers && d.answers.length === d.questions.length) ? d.answers.slice() : d.questions.map(function () { return -1; });
      S.cur = (d.resumed && typeof d.cur === 'number' && d.cur >= 0 && d.cur < S.qs.length) ? d.cur : 0;
      S.progKey = '';
      S.deadline = d.deadline * 1000; S.offset = d.serverNow * 1000 - Date.now();
      $('stname').textContent = n;
      $('s-start').style.display = 'none';
      $('s-quiz').style.display = 'flex';
      $('topbar').style.display = 'flex';
      render(); startTimers(); setTimeout(loadVideo, 1500);
    }).catch(function () {
      if (tries < 60) {
        $('startBtn').textContent = 'جاري الدخول...';
        setTimeout(function () { startGo(n, tries + 1); }, 900 + Math.random() * 1800);
        return;
      }
      err('مشكلة في الاتصال، حاول تاني');
      $('startBtn').disabled = false;
      $('startBtn').textContent = 'ابدأ الكويز';
    });
  }

  $('startBtn').onclick = function () {
    var n = $('name').value.trim();
    if (n.split(/\s+/).join(' ').length < 2) { err('اكتب اسمك الأول'); return; }
    if (!S_group) { err('اختار مجموعتك الأول'); return; }
    err('');
    $('startBtn').disabled = true;
    $('startBtn').textContent = 'جاري التحضير...';
    startGo(n, 0);
  };

  /* ---------- render ---------- */
  function blankAns(a) { return (typeof a === 'number') ? (a < 0) : !String(a == null ? '' : a).trim(); }
  function updSubmitLabel() {
    var un = 0;
    for (var i = 0; i < S.ans.length; i++) { if (blankAns(S.ans[i])) { un++; } }
    var b = $('submitBtn');
    if (b) { b.textContent = un > 0 ? ('تسليم الكويز (' + un + ' بدون إجابة)') : 'تسليم الكويز'; }
  }

  function render() {
    var q = S.qs[S.cur];
    $('qtext').innerHTML = (S.cur + 1) + '. ' + fmtCode(q.q);
    if (String(q.t) === 'essay') {
      var curTxt = (typeof S.ans[S.cur] === 'string') ? S.ans[S.cur] : '';
      $('opts').innerHTML = "<textarea id='essayBox' class='essaybox' rows='6' placeholder='اكتب إجابتك هنا'>" + curTxt.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</textarea>';
      var ta = $('essayBox');
      if (ta) {
        ta.oninput = function () { S.ans[S.cur] = ta.value; progSend(); updSubmitLabel(); };
      }
    } else {
      var h = '';
      q.o.forEach(function (o, i) {
        h += "<button class='opt" + (S.ans[S.cur] === i ? ' sel' : '') + "' data-i='" + i + "'><span class='ol'>" + ['أ', 'ب', 'ج', 'د', 'هـ'][i] + '</span>' + fmtCode(o) + '</button>';
      });
      $('opts').innerHTML = h;
      Array.prototype.forEach.call($('opts').children, function (b) {
        b.onclick = function () { S.ans[S.cur] = Number(b.dataset.i); render(); };
      });
    }
    $('progfill').style.width = ((S.cur + 1) / S.qs.length * 100) + '%';
    $('prevBtn').style.visibility = S.cur === 0 ? 'hidden' : 'visible';
    $('nextBtn').style.visibility = S.cur === S.qs.length - 1 ? 'hidden' : 'visible';
    $('submitBtn').style.display = (S.cur === S.qs.length - 1) ? 'block' : 'none';
    updSubmitLabel();
    if (S.pq !== S.cur) { S.pq = S.cur; progSend(); }
    if (window.__qzAfterRender) { try { window.__qzAfterRender(); } catch (eA) {} }
  }

  $('prevBtn').onclick = function () { if (S.cur > 0) { S.cur--; render(); } };
  $('nextBtn').onclick = function () { if (S.cur < S.qs.length - 1) { S.cur++; render(); } };

  /* ---------- progress + heartbeat ---------- */
  function progSend() {
    if (!S.attempt || S.over) return;
    var un = 0;
    S.ans.forEach(function (a) { if (!blankAns(a)) { un++; } });
    var key = S.cur + '|' + ((typeof S.ans[S.cur] === 'number') ? S.ans[S.cur] : String(S.ans[S.cur] || '').length) + '|' + un;
    if (key === S.progKey) return;
    if (S.progT) clearTimeout(S.progT);
    S.progT = setTimeout(function () {
      var k = S.cur + '|' + ((typeof S.ans[S.cur] === 'number') ? S.ans[S.cur] : String(S.ans[S.cur] || '').length) + '|' + un;
      S.progKey = k;
      var selv = (typeof S.ans[S.cur] === 'number') ? S.ans[S.cur] : -1;
      api('prog', { attempt: S.attempt, token: S.token, cur: S.cur + 1, sel: selv, un: un, all: JSON.stringify(S.ans) }).catch(function () {});
    }, 600);
  }

  function startTimers() {
    S.tickT = setInterval(function () {
      var left = Math.max(0, S.deadline - (Date.now() + S.offset));
      var m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000);
      $('timer').textContent = pad(m) + ':' + pad(s);
      $('timer').className = 'timer' + (left < 60000 ? ' low' : '');
      if (left <= 0) { doSubmit(true); }
    }, 500);
    S.hbT = setInterval(function () {
      api('hb', { attempt: S.attempt, token: S.token }).then(function (d) {
        if (d && d.stop && !S.over) showLocked(d.why);
      }).catch(function () {});
    }, 30000);
  }

  function stopAll() { clearInterval(S.tickT); clearInterval(S.hbT); S.over = true; }

  function showLocked(why) {
    if ($('s-locked').style.display === 'block') return;
    stopAll();
    $('s-quiz').style.display = 'none';
    $('s-start').style.display = 'none';
    $('s-done').style.display = 'none';
    $('topbar').style.display = 'none';
    $('s-locked').style.display = 'block';
    $('lockwhy').textContent = why || 'خرجت من صفحة الكويز، والمحاولة اتقفلت نهائيًا.';
  }

  function progStr() {
    if (!S.attempt) return '';
    var un = 0;
    S.ans.forEach(function (a) { if (!blankAns(a)) un++; });
    return (S.cur + 1) + '|' + (typeof S.ans[S.cur] === 'number' ? S.ans[S.cur] : -1) + '|' + un;
  }

  function sendLock(reason) {
    try {
      var pg = progStr();
      var q = EXEC + '?lk=1&a=' + encodeURIComponent(S.attempt) + '&t=' + encodeURIComponent(S.token) + '&r=' + encodeURIComponent(reason) + '&p=' + encodeURIComponent(pg);
      var im = new Image();
      im.src = q;
      try { fetch(q, { method: 'GET', keepalive: true, mode: 'no-cors' }); } catch (e2) {}
    } catch (e) {}
    try {
      var body = JSON.stringify({ action: 'lock', attempt: S.attempt, token: S.token, reason: reason, prog: pg });
      navigator.sendBeacon(EXEC, new Blob([body], { type: 'text/plain' }));
    } catch (e) {}
    api('lock', { attempt: S.attempt, token: S.token, r: reason, p: pg }).catch(function () {});
  }

  document.addEventListener('visibilitychange', function () {
    if (S.over || !S.attempt) return;
    if (document.hidden) {
      try {
        clearTimeout(S.progT);
        var un0 = 0;
        S.ans.forEach(function (a) { if (a >= 0) un0++; });
        api('prog', { attempt: S.attempt, token: S.token, cur: S.cur + 1, sel: S.ans[S.cur], un: un0, all: JSON.stringify(S.ans) }).catch(function () {});
      } catch (e6) {}
      sendLock('غادر صفحة الكويز');
      showLocked();
    }
  });
  window.addEventListener('pagehide', function () { if (!S.over && S.attempt) sendLock('أغلق صفحة الكويز'); });

  /* ---------- submit ---------- */
  var armed = false;
  $('submitBtn').onclick = function () {
    if (!armed) {
      armed = true;
      $('submitBtn').textContent = 'متأكد؟ اضغط مرة تانية للتسليم';
      setTimeout(function () { armed = false; render(); }, 4000);
      return;
    }
    doSubmit(false);
  };

  function trialFinish() {
    stopAll();
    $('s-quiz').style.display = 'none';
    $('topbar').style.display = 'none';
    $('wrongsBtn').style.display = 'none';
    $('s-done').style.display = 'block';
    var sc = 0, tot = S.qs.length;
    for (var i = 0; i < tot; i++) {
      if (String(S.qs[i].t || 'mcq') === 'essay') { continue; }
      if (Number(S.ans[i]) === Number((S.key || [])[i])) { sc++; }
    }
    $('score').textContent = sc + ' من ' + tot;
    var esEl = document.getElementById('essayNote');
    if (!esEl) {
      esEl = document.createElement('p');
      esEl.id = 'essayNote';
      esEl.style.cssText = 'color:#dcbc73;margin-top:10px;line-height:1.9';
      $('score').parentNode.insertBefore(esEl, $('score').nextSibling);
    }
    esEl.textContent = 'دي تجربة — مفيش حاجة اتسجلت ومفيش درجة اتحفظت.';
    window.scrollTo(0, 0);
  }

  function doSubmit(auto) {
    if (S.over) return;
    if (S.trial) { trialFinish(); return; }
    stopAll();
    $('s-quiz').style.display = 'none';
    $('topbar').style.display = 'none';
    $('score').textContent = 'جاري تسجيل النتيجة...';
    $('wrongsBtn').style.display = 'none';
    $('s-done').style.display = 'block';
    playVid();
    window.scrollTo(0, 0);
    try { localStorage.setItem('pendingSub', JSON.stringify({ attempt: S.attempt, token: S.token, ans: S.ans })); } catch (e) {}
    submitBg(0);
  }

  function retrySub(n) { setTimeout(function () { submitBg(n + 1); }, Math.min(1000 * Math.pow(2, n), 15000)); }

  function submitBg(n) {
    api('submit', { attempt: S.attempt, token: S.token, ans: S.ans }).then(function (d) {
      if (d && d.ok && d.status === 'submitted' && typeof d.score !== 'undefined') {
        try { localStorage.removeItem('pendingSub'); } catch (e) {}
        var tot = d.total || S.qs.length;
        $('score').textContent = d.score + ' من ' + tot;
        if (Number(d.essayPending) > 0) {
          var esEl = document.getElementById('essayNote');
          if (!esEl) { esEl = document.createElement('p'); esEl.id = 'essayNote'; esEl.style.cssText = 'color:#ffd166;margin-top:10px;line-height:1.9'; $('score').parentNode.insertBefore(esEl, $('score').nextSibling); }
          esEl.textContent = 'في ' + d.essayPending + ' سؤال مقالي مستني تصحيح، ودرجتك النهائية تظهر بعد كده.';
        }
        if (d.score < tot) { $('wrongsBtn').style.display = 'inline-block'; prefetchWrongs(); }
      } else if (d && d.ok && d.status === 'locked') {
        try { localStorage.removeItem('pendingSub'); } catch (e) {}
        showLocked(d.why);
      } else if (d && d.stop) {
        try { localStorage.removeItem('pendingSub'); } catch (e) {}
        showLocked(d.why);
      } else {
        try { $('score').textContent = 'الاتصال ضعيف — بنعيد تسجيل النتيجة (' + (n + 1) + ')...'; } catch (eV) {}
        retrySub(n);
      }
    }).catch(function () { retrySub(n); });
  }

  function prefetchWrongs() {
    api('wrongs', { attempt: S.attempt, token: S.token }).then(function (d) {
      if (d && d.ok) { S.wrongsCache = d.wrong; if (S.wrongsCache.length) $('wrongsBtn').style.display = 'inline-block'; }
    }).catch(function () {});
  }

  function resumePending() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem('pendingSub') || 'null'); } catch (e) {}
    if (!p || !p.attempt) return;
    var showRecovered = function (d) {
      try { localStorage.removeItem('pendingSub'); } catch (e) {}
      if (!d || typeof d.score === 'undefined') return;
      var tot = d.total || S.qs.length || 15;
      $('score').textContent = d.score + ' من ' + tot;
      if (d.score < tot) { $('wrongsBtn').style.display = 'inline-block'; try { prefetchWrongs(); } catch (eW) {} }
      $('s-start').style.display = 'none';
      $('s-quiz').style.display = 'none';
      $('s-done').style.display = 'block';
      $('topbar').style.display = 'none';
      window.scrollTo(0, 0);
    };
    (function trySend(n) {
      api('submit', { attempt: p.attempt, token: p.token, ans: p.ans }).then(function (d) {
        if (d && d.ok && d.status === 'submitted') { showRecovered(d); }
        else if (d && d.ok && d.status === 'locked') { try { localStorage.removeItem('pendingSub'); } catch (e) {} }
        else { setTimeout(function () { trySend(n + 1); }, Math.min(1000 * Math.pow(2, n), 15000)); }
      }).catch(function () { setTimeout(function () { trySend(n + 1); }, Math.min(1000 * Math.pow(2, n), 15000)); });
    })(0);
  }

  /* ---------- wrong answers + note ---------- */
  function renderWrongs(list) {
    var h = '';
    if (!list.length) { h = "<p style='text-align:center;line-height:2.2;font-size:18px'>ما شاء الله، مفيش ولا إجابة غلط</p>"; }
    list.forEach(function (w, i) {
      h += "<div class='wcard'><div class='wq'>" + (i + 1) + '. ' + fmtCode(w.q) + '</div>' +
        "<div class='wa bad'>إجابتك: " + fmtCode(w.yours) + '</div>' +
        "<div class='wa good'>الإجابة الصحيحة: " + fmtCode(w.right) + '</div>' +
        "<div class='wexp'><b>الشرح:</b> " + fmtCode(w.e || '') + '</div></div>';
    });
    $('wrongsList').innerHTML = h;
    stopVid();
    $('s-done').style.display = 'none';
    $('s-wrongs').style.display = 'block';
    window.scrollTo(0, 0);
  }

  $('wrongsBtn').onclick = function () {
    if (S.wrongsCache) { renderWrongs(S.wrongsCache); return; }
    api('wrongs', { attempt: S.attempt, token: S.token }).then(function (d) {
      if (d && d.ok) { S.wrongsCache = d.wrong; renderWrongs(d.wrong); }
    }).catch(function () {});
  };
  $('backBtn').onclick = function () {
    $('s-wrongs').style.display = 'none';
    $('s-done').style.display = 'block';
    playVid();
    window.scrollTo(0, 0);
  };

  $('noteBtn').onclick = function () {
    var t = $('noteTxt').value.trim();
    if (!t) { $('noteMsg').style.color = '#e3a95b'; $('noteMsg').textContent = 'اكتب رسالتك أولًا.'; return; }
    this.disabled = true; this.textContent = 'جاري الإرسال...';
    var self = this;
    api('note', { attempt: S.attempt, token: S.token, text: t }).then(function (d) {
      if (d && d.ok) {
        $('noteMsg').style.color = '#6cc3b3';
        $('noteMsg').textContent = 'تم إرسال رسالتك بنجاح.';
        $('noteTxt').disabled = true;
        self.textContent = 'تم الإرسال';
      } else {
        self.disabled = false; self.textContent = 'إرسال الرسالة';
        $('noteMsg').style.color = '#e3a95b';
        $('noteMsg').textContent = 'حصلت مشكلة في الإرسال، حاول مرة تانية.';
      }
    }).catch(function () {
      self.disabled = false; self.textContent = 'إرسال الرسالة';
      $('noteMsg').style.color = '#e3a95b';
      $('noteMsg').textContent = 'حصلت مشكلة في الإرسال، حاول مرة تانية.';
    });
  };

  /* ---------- the sticker video (served in chunks by the backend) ---------- */
  var vidReq = false;
  function vidReady() { var v = $('doneVid'); return !!(v && v.getAttribute('src')); }
  function loadVideo() {
    if (vidReq || vidReady()) return;
    vidReq = true;
    var CH = 200000, parts = [], i = 0, guard = 0;
    function step() {
      if (guard++ > 40) { vidReq = false; return; }
      api('videoChunk', { i: i }).then(function (s) {
        if (typeof s !== 'string' || !s) { vidReq = false; return; }
        parts.push(s); i++;
        if (s.length === CH) { step(); return; }
        var joined = parts.join('');
        var v = $('doneVid');
        try { v.src = 'data:video/mp4;base64,' + joined; v.load(); } catch (e) {}
      }).catch(function () { vidReq = false; });
    }
    step();
  }

  function playVid() {
    var v = $('doneVid');
    if (!v || !v.getAttribute('src')) { loadVideo(); return; }
    v.currentTime = 0; v.muted = false;
    $('sndBtn').style.display = 'none';
    $('playBtn').style.display = 'none';
    function toMuted() {
      if (v.muted) return;
      v.muted = true;
      var p2 = v.play();
      if (p2 && p2.catch) { p2.catch(function () { $('playBtn').style.display = 'inline-block'; }); }
      $('sndBtn').style.display = 'inline-block';
    }
    var p = v.play();
    if (p && p.catch) { p.catch(toMuted); }
    setTimeout(function () { if (v.paused) toMuted(); }, 1500);
  }
  $('playBtn').onclick = function () {
    var v = $('doneVid'); this.style.display = 'none'; v.muted = false;
    var p = v.play();
    if (p && p.catch) { p.catch(function () { v.muted = true; v.play().catch(function () {}); $('sndBtn').style.display = 'inline-block'; }); }
  };
  $('sndBtn').onclick = function () {
    var v = $('doneVid'); v.muted = false; v.currentTime = 0;
    v.play().catch(function () {}); this.style.display = 'none';
  };
  function stopVid() { var v = $('doneVid'); if (v) v.pause(); }

  /* ---------- anti-capture ---------- */
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('copy', function (e) { e.preventDefault(); });
  document.addEventListener('cut', function (e) { e.preventDefault(); });

  /* ---------- AI / automation flags (same rules as before) ---------- */
  (function () {
    try {
      var G = { shown: {}, rec: {}, sent: {}, q: [], t0: 0, pre: false, copies: 0, warnedS: false, warnedC: false, gaps: [] };
      function now() { return Date.now(); }
      function post(code) {
        if (G.sent[code]) return;
        G.sent[code] = 1;
        var tries = 0;
        (function go() {
          api('flag', { attempt: S.attempt, token: S.token, code: code }).then(function (d) {
            if (d && d.busy && tries < 3) { tries++; setTimeout(go, 2000 + Math.random() * 2000); }
          }).catch(function () { if (tries < 3) { tries++; setTimeout(go, 3000 + Math.random() * 3000); } });
        })();
      }
      function warn() {
        try {
          var d = document.getElementById('aiw');
          if (d) return;
          d = document.createElement('div'); d.id = 'aiw';
          d.setAttribute('style', 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;background:#2d3b4e;color:#f3ead7;border:1px solid #c9a96a;border-radius:14px;padding:14px 16px;font-size:15px;line-height:1.7;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.35)');
          d.textContent = 'تنبيه: استخدام الذكاء الاصطناعي أو أي أداة آلية لحل الكويز ممنوع، وتم تسجيل ملاحظة للمعيد.';
          var b = document.createElement('button');
          b.textContent = 'تمام';
          b.setAttribute('style', 'display:block;margin:10px auto 0;padding:6px 22px;border:0;border-radius:10px;background:#c9a96a;color:#1b2430;font-size:15px');
          b.onclick = function () { if (d.parentNode) d.parentNode.removeChild(d); };
          d.appendChild(b);
          document.body.appendChild(d);
        } catch (e) {}
      }
      function strong(code) { post(code); if (!G.warnedS) { G.warnedS = true; warn(); } }
      function active() { return !!(S && S.attempt && !S.over); }
      function checkAuto() {
        try {
          var ua = String(navigator.userAgent || '');
          var de = document.documentElement;
          if (navigator.webdriver === true || /HeadlessChrome|PhantomJS|Puppeteer|Playwright/i.test(ua) || window.callPhantom || window._phantom || window.__nightmare || (de && (de.getAttribute('webdriver') || de.getAttribute('selenium') || de.getAttribute('driver')))) strong('auto');
        } catch (e) {}
      }
      function sd(a) { var m = 0, i; for (i = 0; i < a.length; i++) m += a[i]; m /= a.length; var v = 0; for (i = 0; i < a.length; i++) v += (a[i] - m) * (a[i] - m); return Math.sqrt(v / a.length); }
      function afterRender() {
        try {
          if (!active()) return;
          var k = S.cur;
          if (!G.t0) { G.t0 = now(); }
          if (G.shown[k] === undefined) { G.shown[k] = now(); if (typeof S.ans[k] === 'number' && S.ans[k] >= 0) { G.rec[k] = -1; G.pre = true; } }
          if (G.rec[k] === undefined && typeof S.ans[k] === 'number' && S.ans[k] >= 0) {
            var gap = (now() - G.shown[k]) / 1000; G.rec[k] = gap; G.gaps.push(gap);
            var fast = 0, i; for (i in G.rec) { if (G.rec[i] >= 0 && G.rec[i] < 2) fast++; }
            if (fast >= 3) strong('fast');
            if (G.gaps.length >= 8 && sd(G.gaps) < 0.25) strong('rhythm');
            var n = 0; for (i = 0; i < S.ans.length; i++) { if (S.ans[i] >= 0) n++; }
            if (n >= S.qs.length && !G.pre && (now() - G.t0) / 1000 < 90) strong('total');
          }
        } catch (e) {}
      }
      window.__qzAfterRender = afterRender;
      document.addEventListener('click', function (e) {
        try { if (active() && e.isTrusted === false && e.target && e.target.closest && e.target.closest('#opts')) strong('synth'); } catch (x) {}
      }, true);
      function cp() {
        try {
          if (!active()) return;
          G.copies++;
          if (G.copies >= 2) { post('copy'); if (!G.warnedC && !G.warnedS) { G.warnedC = true; warn(); } }
        } catch (e) {}
      }
      document.addEventListener('copy', cp, true);
      document.addEventListener('cut', cp, true);
      document.addEventListener('contextmenu', cp, true);
      setInterval(function () { if (active() && !G.sent.auto) checkAuto(); }, 2000);
    } catch (e) {}
  })();

  /* ---------- watermark + hide-on-blur ---------- */
  (function () {
    try {
      var st = document.createElement('style');
      st.textContent = "@media print{html,body{display:none!important}}#qtext,#opts,#s-quiz{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}#aiwm{position:fixed;left:0;top:0;right:0;bottom:0;z-index:9990;pointer-events:none;overflow:hidden}#aiwm span{position:absolute;white-space:nowrap;font-size:18px;color:#ffffff;opacity:.07;transform:rotate(-24deg);font-weight:700}#aihide{position:fixed;left:0;top:0;right:0;bottom:0;z-index:99998;background:#0c1b30;display:none}";
      document.head.appendChild(st);
      var wmOn = false;
      function name() { var n = document.getElementById('name'); return n ? String(n.value || '').trim() : ''; }
      function wm() {
        if (wmOn) return;
        if (!(S && S.attempt && !S.over)) return;
        wmOn = true;
        var d = document.createElement('div'); d.id = 'aiwm';
        var nm = name() || 'طالب';
        var r, c;
        for (r = 0; r < 9; r++) {
          for (c = 0; c < 3; c++) {
            var s = document.createElement('span');
            s.textContent = nm;
            s.style.top = (r * 13 - 4) + '%';
            s.style.left = (c * 38 - 6 + (r % 2) * 14) + '%';
            d.appendChild(s);
          }
        }
        document.body.appendChild(d);
      }
      var hd = document.createElement('div'); hd.id = 'aihide';
      document.body.appendChild(hd);
      function hideQ() { try { if (S && S.attempt && !S.over) hd.style.display = 'block'; } catch (e) {} }
      function showQ() { hd.style.display = 'none'; }
      window.addEventListener('blur', hideQ);
      window.addEventListener('focus', showQ);
      document.addEventListener('pointerdown', showQ, true);
      document.addEventListener('touchstart', showQ, true);
      document.addEventListener('selectstart', function (e) {
        try { if (S && S.attempt && !S.over && !(e.target && e.target.id === 'name')) e.preventDefault(); } catch (x) {}
      }, true);
      document.addEventListener('contextmenu', function (e) { try { if (S && S.attempt && !S.over) e.preventDefault(); } catch (x) {} }, true);
      document.addEventListener('keydown', function (e) {
        try {
          var k = String(e.key || '').toLowerCase();
          if ((e.ctrlKey || e.metaKey) && (k === 'p' || k === 's' || k === 'u')) e.preventDefault();
          if (k === 'printscreen') { hideQ(); }
        } catch (x) {}
      }, true);
      setInterval(function () { try { wm(); } catch (e) {} }, 1500);
    } catch (e) {}
  })();

  /* ---------- service worker + instant update check ---------- */
  var BUILD = (window.QZ_BUILD || '');
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).catch(function () {});
    });
  }
  function checkVersion() {
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.build && BUILD && j.build !== BUILD) {
          var u = new URL(location.href);
          u.searchParams.set('b', j.build);
          location.replace(u.toString());
        }
      })
      .catch(function () {});
  }
  setInterval(checkVersion, 60000); setTimeout(checkVersion, 1200);
  try { if ('serviceWorker' in navigator) { navigator.serviceWorker.getRegistration().then(function (r) { if (r) { r.update(); } }).catch(function () {}); } } catch (eSW) {}

  /* ---------- boot ---------- */
  function onStartScreen() {
    var q = $('s-quiz');
    return !(q && q.style.display !== 'none');
  }
  loadQuizPick();
  var POLL = window.QZ_STATE_URL ? 1200 : 15000;
  setInterval(function () {
    try { if (document.hidden) { return; } if (!onStartScreen()) { return; } loadQuizPick(); } catch (e) {}
  }, POLL);
  ['visibilitychange', 'focus', 'pageshow'].forEach(function (ev) {
    window.addEventListener(ev, function () { try { if (!document.hidden && onStartScreen()) { S.pickBusy = false; loadQuizPick(); } } catch (e) {} });
  });
  resumePending();

  /* ---------- trial mode (no sheet row, nothing saved) ---------- */
  if (TRIAL) {
    S.trial = true;
    $('s-start').style.display = 'none';
    api('trial', { trial: TRIAL }).then(function (d) {
      if (!d || !d.ok) {
        S.trial = false;
        $('s-start').style.display = '';
        err('التجربة مش متاحة دلوقتي.');
        return;
      }
      S.qs = d.questions || [];
      S.key = d.key || [];
      S.ans = S.qs.map(function () { return -1; });
      S.cur = 0; S.pq = null; S.progKey = '';
      S.deadline = (d.serverNow + d.duration) * 1000;
      S.offset = d.serverNow * 1000 - Date.now();
      $('stname').textContent = 'تجربة';
      $('s-quiz').style.display = 'flex';
      $('topbar').style.display = 'flex';
      var nb = document.createElement('div');
      nb.style.cssText = 'background:rgba(220,188,115,.14);border:1px solid rgba(220,188,115,.5);color:#dcbc73;border-radius:10px;padding:8px 10px;margin-bottom:8px;font-size:13px;text-align:center';
      nb.textContent = 'دي تجربة — مفيش حاجة بتتسجل ومفيش درجة بتتحفظ.';
      var wrapEl = $('s-quiz');
      if (wrapEl && wrapEl.firstChild) { wrapEl.insertBefore(nb, wrapEl.firstChild); } else if (wrapEl) { wrapEl.appendChild(nb); }
      render();
      S.tickT = setInterval(function () {
        var left = Math.max(0, S.deadline - (Date.now() + S.offset));
        var m = Math.floor(left / 60000), sec = Math.floor(left % 60000 / 1000);
        if ($('timer')) { $('timer').textContent = pad(m) + ':' + pad(sec); $('timer').className = 'timer' + (left < 60000 ? ' low' : ''); }
        if (left <= 0 && !S.over) { doSubmit(true); }
      }, 500);
    }).catch(function () {
      S.trial = false;
      $('s-start').style.display = '';
      err('التجربة مش متاحة دلوقتي.');
    });
  }
})();

/* ---- نتيجتي: read-only look at a student's own result on this phone ---- */
(function () {
  function ready(fn) { if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', fn); } else { fn(); } }
  function did() { try { return S_did || localStorage.getItem('quiz_did') || ''; } catch (e) { return S_did || ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  ready(function () {
    var host = document.getElementById('s-start');
    if (!host) { return; }
    var btn = document.createElement('button');
    btn.id = 'myResultBtn';
    btn.type = 'button';
    btn.textContent = 'نتيجتي';
    btn.style.cssText = 'margin-top:12px;width:100%;padding:12px;border-radius:12px;border:1px solid rgba(220,188,115,.5);background:rgba(255,255,255,.06);color:#dcbc73;font-family:inherit;font-size:15px;font-weight:700;cursor:pointer';
    host.appendChild(btn);

    var wrap = document.createElement('div');
    wrap.id = 'myResWrap';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0b1f3a;color:#f3ead3;display:none;flex-direction:column;padding:18px;overflow-y:auto;font-family:inherit';
    wrap.innerHTML =
      '<div style="font-size:19px;font-weight:700;color:#dcbc73;margin-bottom:6px">نتيجتي</div>' +
      '<div style="font-size:13px;color:#b6c4d6;line-height:1.9;margin-bottom:12px">اكتب اسمك زي ما كتبته وقت الكويز. النتيجة تظهر بس على الموبايل اللي عملت بيه الكويز.</div>' +
      '<input id="myResName" type="text" placeholder="الاسم الثلاثي" style="width:100%;padding:12px;border-radius:10px;border:1px solid rgba(220,188,115,.35);background:rgba(255,255,255,.06);color:#f3ead3;font-family:inherit;font-size:15px">' +
      '<div style="font-size:13px;color:#b6c4d6;margin:12px 0 6px">اختار الكويز</div>' +
      '<select id="myResQuiz" style="width:100%;padding:12px;border-radius:10px;border:1px solid rgba(220,188,115,.35);background:#0f2a4a;color:#f3ead3;font-family:inherit;font-size:15px"><option value="">الكويز الحالي</option></select>' +
      '<button id="myResGo" type="button" style="margin-top:12px;width:100%;padding:12px;border-radius:10px;border:0;background:#dcbc73;color:#1b2430;font-family:inherit;font-size:15px;font-weight:700">اعرض نتيجتي</button>' +
      '<div id="myResMsg" style="margin-top:12px;font-size:13.5px;color:#ffd166;line-height:1.9"></div>' +
      '<div id="myResOut" style="margin-top:6px;font-size:13.5px;line-height:2"></div>' +
      '<button id="myResBack" type="button" style="margin-top:18px;width:100%;padding:12px;border-radius:10px;border:1px solid rgba(220,188,115,.5);background:transparent;color:#dcbc73;font-family:inherit;font-size:15px;font-weight:700">رجوع</button>';
    document.body.appendChild(wrap);

    var inp = wrap.querySelector('#myResName');
    var msg = wrap.querySelector('#myResMsg');
    var out = wrap.querySelector('#myResOut');
    var go = wrap.querySelector('#myResGo');

    var qsel = wrap.querySelector('#myResQuiz');
    function fillQuizzes() {
      fetch(window.QZ_EXEC, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'quizList' }), redirect: 'follow', cache: 'no-store'
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d || !d.ok || !d.list || !d.list.length) { return; }
        qsel.innerHTML = d.list.map(function (q) {
          return '<option value="' + q.id + '">' + esc(q.title) + (q.live ? ' — الحالي' : '') + '</option>';
        }).join('');
        for (var i = 0; i < d.list.length; i++) { if (d.list[i].live) { qsel.value = d.list[i].id; } }
      }).catch(function () {});
    }
    btn.onclick = function () { wrap.style.display = 'flex'; msg.textContent = ''; out.innerHTML = ''; fillQuizzes(); inp.focus(); };
    wrap.querySelector('#myResBack').onclick = function () { wrap.style.display = 'none'; };

    go.onclick = function () {
      var n = String(inp.value || '').trim();
      if (n.length < 2) { msg.textContent = 'اكتب اسمك الأول.'; return; }
      go.disabled = true; go.textContent = 'بجيب نتيجتك…'; msg.textContent = ''; out.innerHTML = '';
      fetch(window.QZ_EXEC, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'myresult', name: n, did: did(), quiz: (qsel ? qsel.value : '') }),
        redirect: 'follow', cache: 'no-store'
      }).then(function (r) { return r.json(); }).then(function (d) {
        go.disabled = false; go.textContent = 'اعرض نتيجتي';
        if (!d || !d.ok) { msg.textContent = (d && d.error) || 'مش قادر أجيب النتيجة دلوقتي.'; return; }
        var h = '<div style="background:rgba(255,255,255,.06);border:1px solid rgba(220,188,115,.35);border-radius:12px;padding:12px;margin-bottom:10px">' +
          '<div style="font-size:15px;font-weight:700;margin-bottom:4px">' + esc(d.name) + '</div>' +
          '<div style="font-size:17px;font-weight:700;color:#7fd4a1">' + d.score + ' من ' + d.total + '</div></div>';
        if (d.wrong && d.wrong.length) {
          h += '<div style="color:#b6c4d6;margin-bottom:6px">الأسئلة اللي غلطت فيها:</div>';
          d.wrong.forEach(function (w) {
            h += '<div style="border-top:1px solid rgba(220,188,115,.2);padding:8px 0">' +
              '<div style="color:#dcbc73;font-size:12.5px">سؤال ' + w.n + '</div>' +
              '<div>اخترت: ' + esc(w.yours || 'لم يجب') + '</div>' +
              '<div style="color:#7fd4a1">الصح: ' + esc(w.right) + '</div></div>';
          });
        } else if (d.wrong && !d.wrong.length) {
          h += '<div style="color:#7fd4a1">كل الأسئلة صح.</div>';
        }
        out.innerHTML = h;
      }).catch(function () {
        go.disabled = false; go.textContent = 'اعرض نتيجتي';
        msg.textContent = 'مشكلة في الاتصال، جرّب تاني.';
      });
    };
  });
})();
