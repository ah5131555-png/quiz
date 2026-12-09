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
    var oc = document.getElementById('quizOpenBtn');
    if (!oc) {
      oc = document.createElement('button');
      oc.id = 'quizOpenBtn';
      oc.type = 'button';
      oc.style.cssText = 'margin-inline-start:6px;padding:7px 14px;border-radius:10px;border:0;font-weight:800;font-family:inherit;font-size:13px;cursor:pointer;color:#fff';
      tools.insertBefore(oc, sel.nextSibling);
    }
    function paintOpen() {
      var tag = document.getElementById('closedTag');
      var isClosed = !!(tag && tag.style.display !== 'none');
      oc.textContent = isClosed ? '\u0627\u0641\u062a\u062d \u0627\u0644\u0643\u0648\u064a\u0632 \u062f\u0644\u0648\u0642\u062a\u064a' : '\u0627\u0642\u0641\u0644 \u0627\u0644\u0643\u0648\u064a\u0632';
      oc.style.background = isClosed ? '#2e8b57' : '#a33b3b';
    }
    paintOpen();
    if (!oc.__wired) {
      oc.__wired = true;
      setInterval(paintOpen, 1500);
      oc.onclick = function () {
        var tag = document.getElementById('closedTag');
        var isClosed = !!(tag && tag.style.display !== 'none');
        var want = isClosed;
        oc.disabled = true;
        oc.textContent = want ? '\u0628\u064a\u0641\u062a\u062d\u2026' : '\u0628\u064a\u0642\u0641\u0644\u2026';
        post({ action: 'adminClose', on: want }).then(function (j) {
          oc.disabled = false;
          if (j && j.ok) {
            try { window.__closed = !!j.closed; } catch (e) {}
            paintOpen();
            location.reload();
            return;
          }
          paintOpen();
          alert('\u0645\u0634 \u0642\u0627\u062f\u0631 \u0623\u063a\u064a\u0631 \u062d\u0627\u0644\u0629 \u0627\u0644\u0643\u0648\u064a\u0632 \u062f\u0644\u0648\u0642\u062a\u064a.');
        }).catch(function () { oc.disabled = false; paintOpen(); alert('\u0645\u0634\u0643\u0644\u0629 \u0641\u064a \u0627\u0644\u0627\u062a\u0635\u0627\u0644.'); });
      };
    }
    var isLiveNow = list.some(function (x) { return x.id === QUIZ && x.live; });
    var del = document.getElementById('quizDelBtn');
    if (!del) {
      del = document.createElement('button');
      del.id = 'quizDelBtn';
      del.type = 'button';
      del.textContent = '\u00d7';
      del.title = 'احذف الكويز ده';
      del.style.cssText = 'margin-inline-start:6px;padding:5px 12px;border-radius:10px;border:1px solid rgba(255,120,120,.55);background:transparent;color:#ff9b9b;font-weight:800;font-size:15px;cursor:pointer';
      tools.insertBefore(del, sel.nextSibling);
    }
    del.style.display = (list.length > 1 && !isLiveNow) ? 'inline-block' : 'none';
    var ren = document.getElementById('quizRenBtn');
    if (!ren) {
      ren = document.createElement('button');
      ren.id = 'quizRenBtn';
      ren.type = 'button';
      ren.textContent = '\u270e';
      ren.title = '\u063a\u064a\u0651\u0631 \u0627\u0633\u0645 \u0627\u0644\u0643\u0648\u064a\u0632';
      ren.style.cssText = 'margin-inline-start:6px;padding:5px 10px;border-radius:10px;border:1px solid rgba(220,188,115,.55);background:transparent;color:#dcbc73;font-weight:800;font-size:15px;cursor:pointer';
      tools.insertBefore(ren, sel.nextSibling);
    }
    ren.onclick = function () {
      var box = document.getElementById('quizRenBox');
      if (box) { box.parentNode.removeChild(box); }
      var cur = (sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : '').replace(' \u2014 \u0642\u062f\u064a\u0645', '');
      box = document.createElement('div');
      box.id = 'quizRenBox';
      box.style.cssText = 'display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap';
      var inp = document.createElement('input');
      inp.type = 'text'; inp.value = cur; inp.maxLength = 120;
      inp.style.cssText = 'flex:1;min-width:160px;padding:9px 11px;border-radius:10px;border:1px solid rgba(220,188,115,.5);background:rgba(255,255,255,.06);color:#f3ead3;font-family:inherit;font-size:14px';
      var ok = document.createElement('button');
      ok.type = 'button'; ok.textContent = '\u062d\u0641\u0638';
      ok.style.cssText = 'padding:9px 16px;border-radius:10px;border:0;background:#dcbc73;color:#101c2c;font-weight:800;font-family:inherit;font-size:14px;cursor:pointer';
      var no = document.createElement('button');
      no.type = 'button'; no.textContent = '\u0625\u0644\u063a\u0627\u0621';
      no.style.cssText = 'padding:9px 12px;border-radius:10px;border:1px solid rgba(220,188,115,.4);background:transparent;color:#b6c4d6;font-family:inherit;font-size:14px;cursor:pointer';
      no.onclick = function () { if (box.parentNode) { box.parentNode.removeChild(box); } };
      ok.onclick = function () {
        var t = (inp.value || '').replace(/\s+/g, ' ').trim();
        if (t.length < 2) { inp.style.borderColor = '#ff8a8a'; return; }
        ok.disabled = true; ok.textContent = '\u0628\u062d\u0641\u0638\u2026';
        post({ action: 'quizRename', id: QUIZ, title: t }).then(function (r) {
          if (r && r.ok) { location.reload(); return; }
          ok.disabled = false; ok.textContent = '\u062d\u0641\u0638';
          var e = (r && r.error) || '';
          alert(e === 'not_found' ? '\u0645\u0634 \u0644\u0627\u0642\u064a \u0627\u0644\u0643\u0648\u064a\u0632 \u062f\u0647.' : (e === 'short' ? '\u0627\u0644\u0627\u0633\u0645 \u0642\u0635\u064a\u0631 \u0623\u0648\u064a.' : '\u0645\u0634 \u0642\u0627\u062f\u0631 \u0623\u063a\u064a\u0651\u0631 \u0627\u0644\u0627\u0633\u0645 \u062f\u0644\u0648\u0642\u062a\u064a.'));
        }).catch(function () { ok.disabled = false; ok.textContent = '\u062d\u0641\u0638'; alert('\u0645\u0634\u0643\u0644\u0629 \u0641\u064a \u0627\u0644\u0627\u062a\u0635\u0627\u0644.'); });
      };
      box.appendChild(inp); box.appendChild(ok); box.appendChild(no);
      if (sel.parentNode) { sel.parentNode.insertBefore(box, sel.nextSibling); }
      try { inp.focus(); inp.select(); } catch (e) {}
    };
    del.onclick = function () {
      post({ action: 'quizDeletePreview', id: QUIZ }).then(function (pv) {
        if (!pv || !pv.ok) { alert('مش قادر أقرا الكويز ده.'); return; }
        var msg = 'هتحذف «' + pv.title + '» خالص؟\nهيتشال الكويز وأسئلته من عندك، و' + pv.attempts + ' نتيجة طالب هتتشال من اللوحة معاه.\nمفيش رجوع بعد كده.';
        if (!confirm(msg)) { return; }
        post({ action: 'quizDelete', id: QUIZ }).then(function (r) {
          if (r && r.ok) { lsd(QK); alert('اتحذف: ' + (r.title || '') + ' — اتشال ' + r.attempts + ' نتيجة.'); location.reload(); return; }
          var e = (r && r.error) || '';
          if (e === 'live_quiz') { alert('الكويز ده هو المفتوح دلوقتي — اقفله الأول من اللوحة، وبعدين احذفه.'); }
          else if (e === 'last_quiz') { alert('ده آخر كويز عندك — مينفعش يتحذف.'); }
          else { alert('مش قادر أحذف: ' + e); }
        }).catch(function () { alert('مشكلة في الاتصال.'); });
      }).catch(function () { alert('مشكلة في الاتصال.'); });
    };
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
