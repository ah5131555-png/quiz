/* Quiz switcher for the admin board (his alone).
   Keeps several quizzes side by side: each keeps its own students and grades.
   Works without touching the rest of the dashboard. */
(function () {
  'use strict';
  var K = 'qz_admin_k', QK = 'qz_quiz', MK = 'qz_cache_map', CK = 'qz_board_cache';
  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lss(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsd(k) { try { localStorage.removeItem(k); } catch (e) {} }
  var TOK = ls(K);
  if (!TOK) { return; }
  var QUIZ = ls(QK);
  var MAP = {};
  try { MAP = JSON.parse(ls(MK) || '{}') || {}; } catch (e) { MAP = {}; }
  function saveMap() { try { lss(MK, JSON.stringify(MAP)); } catch (e) {} }

  // Paint the right quiz's rows first: swap the cached board before the dashboard reads it.
  function swapCache() {
    if (!QUIZ) { return; }
    if (MAP[QUIZ] && MAP[QUIZ].rows && MAP[QUIZ].rows.length) { lss(CK, JSON.stringify(MAP[QUIZ])); }
    else { lsd(CK); }
  }
  swapCache();

  // Every board request carries the selected quiz; every board answer is remembered per quiz.
  var orig = window.fetch;
  if (orig) {
    window.fetch = function (url, opts) {
      var mine = null;
      try {
        if (QUIZ && opts && typeof opts.body === 'string') {
          var b = JSON.parse(opts.body);
          if (b && (b.action === 'adminTick' || b.action === 'adminReport')) {
            b.quiz = QUIZ;
            opts = Object.assign({}, opts, { body: JSON.stringify(b) });
            mine = b.action;
          }
        }
      } catch (e) {}
      var p = orig.call(window, url, opts);
      if (mine === 'adminTick' && p && p.then) {
        p.then(function (r) {
          try {
            if (!r || !r.ok) { return; }
            r.clone().json().then(function (d) {
              if (d && d.ok && d.rows && !d.same && d.quizId) {
                MAP[d.quizId] = { rows: d.rows, closed: !!d.closed, now: d.now || 0, live: d.quizLive !== false };
                saveMap();
              }
            }).catch(function () {});
          } catch (e) {}
        }).catch(function () {});
      }
      return p;
    };
  }

  function post(body) {
    body.admin = TOK;
    return fetch(window.QZ_EXEC, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body), redirect: 'follow', cache: 'no-store'
    }).then(function (r) { return r.json(); });
  }

  function build(list, liveId) {
    var tools = document.querySelector('#paneLive .tools');
    if (!tools) { return; }
    var sel = document.getElementById('quizSel');
    if (!sel) {
      sel = document.createElement('select');
      sel.id = 'quizSel';
      sel.style.cssText = 'max-width:190px;padding:6px 8px;font-size:12.5px;font-weight:700';
      tools.insertBefore(sel, tools.firstChild);
    }
    if (!QUIZ || !list.some(function (q) { return q.id === QUIZ; })) {
      QUIZ = liveId || list[list.length - 1].id;
      lss(QK, QUIZ);
      swapCache();
    }
    sel.innerHTML = list.map(function (q) {
      return '<option value="' + q.id + '">' + q.title + (q.live ? '' : ' — قديم') + '</option>';
    }).join('');
    sel.value = QUIZ;
    var isLive = list.some(function (q) { return q.id === QUIZ && q.live; });
    var cb = document.getElementById('closeBtn');
    if (cb) { cb.style.display = isLive ? '' : 'none'; }
    sel.style.display = list.length > 1 ? 'inline-block' : 'none';
    sel.onchange = function () {
      QUIZ = this.value;
      lss(QK, QUIZ);
      swapCache();
      location.reload();
    };
  }

  function boot() {
    post({ action: 'quizzes' }).then(function (j) {
      if (!j || !j.ok || !j.list || !j.list.length) { return; }
      build(j.list, j.liveId);
    }).catch(function () {});
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); }
  else { boot(); }
})();
