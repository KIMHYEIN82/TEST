/* 철도안전법 학습 도구 — PRD v1.1 구현 (순수 JavaScript, 서버 없음) */
(function () {
  'use strict';

  var KEY_REC = 'railSafetyQuiz.records.v1';
  var KEY_PROG = 'railSafetyQuiz.inprogress.v1';
  var KEY_CORRUPT = 'railSafetyQuiz.records.corrupt';
  var BACKUP_APP = 'railSafetyQuiz';
  var CIRCLES = ['①', '②', '③', '④'];

  var view = document.getElementById('app');
  var bank = null;          // {title, lawBaseDate, questions, errors}
  var bankById = {};
  var bankError = '';
  var storageOk = true;
  var corruptNotice = false;
  var memRecords = [];      // 저장에 실패한 기록(이번 화면에서만 유지)
  var currentAttempt = null;
  var submitting = false;
  var flash = null;
  var resultFilter = 'all';

  /* ── 유틸 ─────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '-';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function stamp() {
    var d = new Date();
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes());
  }
  function newId() { return 'A' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function go(hash, replace) {
    if (location.hash === hash) render();
    else if (replace) location.replace(hash);
    else location.hash = hash;
  }
  function setFlash(type, text) { flash = { type: type, text: text }; }
  function flashHtml() {
    if (!flash) return '';
    var f = flash; flash = null;
    return '<div class="banner ' + f.type + '" role="status">' + esc(f.text) + '</div>';
  }

  /* ── 저장소 ───────────────────────────────────────── */
  function checkStorage() {
    try { localStorage.setItem('railSafetyQuiz.test', '1'); localStorage.removeItem('railSafetyQuiz.test'); return true; }
    catch (e) { return false; }
  }
  function storedRecords() {
    if (!storageOk) return [];
    var raw;
    try { raw = localStorage.getItem(KEY_REC); } catch (e) { return []; }
    if (raw == null) return [];
    try {
      var list = JSON.parse(raw);
      if (!Array.isArray(list)) throw new Error('not array');
      return list.filter(function (r) { return r && typeof r.id === 'string'; });
    } catch (e) {
      // F-06 예외: 깨진 원본은 지우지 않고 따로 보관한 뒤 빈 목록으로 시작
      try {
        if (localStorage.getItem(KEY_CORRUPT) == null) localStorage.setItem(KEY_CORRUPT, raw);
        localStorage.setItem(KEY_REC, '[]');
      } catch (e2) { /* 보관 실패 시에도 화면은 계속 */ }
      corruptNotice = true;
      return [];
    }
  }
  function saveRecords(list) {
    if (!storageOk) throw new Error('storage unavailable');
    localStorage.setItem(KEY_REC, JSON.stringify(list));
  }
  function allRecords() {
    var list = storedRecords();
    var ids = {};
    list.forEach(function (r) { ids[r.id] = true; });
    memRecords.forEach(function (r) { if (!ids[r.id]) list.push(r); });
    return list;
  }
  function findRecord(id) {
    return allRecords().filter(function (r) { return r.id === id; })[0] || null;
  }
  function byNewest(a, b) { return String(b.submittedAt).localeCompare(String(a.submittedAt)); }
  function descendants(id, list) {
    var out = [];
    (function walk(pid) {
      list.forEach(function (r) { if (r.parentId === pid) { out.push(r); walk(r.id); } });
    })(id);
    return out;
  }
  function loadProgress() {
    if (currentAttempt) return currentAttempt;
    try {
      var p = JSON.parse(localStorage.getItem(KEY_PROG) || 'null');
      if (p && Array.isArray(p.questionIds) && p.answers) return p;
    } catch (e) { /* 무시 */ }
    return null;
  }
  function saveProgress(a) {
    currentAttempt = a;
    try { localStorage.setItem(KEY_PROG, JSON.stringify(a)); } catch (e) { /* 임시 저장 실패는 진행에 영향 없음 */ }
  }
  function clearProgress() {
    currentAttempt = null;
    try { localStorage.removeItem(KEY_PROG); } catch (e) { /* 무시 */ }
  }

  /* ── 대화상자 ─────────────────────────────────────── */
  function modal(o) {
    return new Promise(function (resolve) {
      var dlg = document.createElement('dialog');
      dlg.className = 'modal';
      dlg.innerHTML =
        '<form method="dialog">' +
        '<h2>' + esc(o.title) + '</h2>' +
        (o.message || []).map(function (m) { return '<p>' + esc(m) + '</p>'; }).join('') +
        (o.requireText ? '<label class="field">확인을 위해 “' + esc(o.requireText) + '”를 입력하세요<input name="confirmText" autocomplete="off"></label><p class="error" hidden>“' + esc(o.requireText) + '”를 정확히 입력하세요.</p>' : '') +
        '<div class="actions">' +
        (o.cancelText === null ? '' : '<button value="cancel" class="btn">' + esc(o.cancelText || '취소') + '</button>') +
        '<button value="ok" class="btn ' + (o.danger ? 'danger' : 'primary') + '">' + esc(o.confirmText || '확인') + '</button>' +
        '</div></form>';
      document.body.appendChild(dlg);
      var form = dlg.querySelector('form');
      form.addEventListener('submit', function (ev) {
        var v = ev.submitter ? ev.submitter.value : 'ok';
        if (v === 'ok' && o.requireText) {
          var input = form.querySelector('input');
          if (input.value.trim() !== o.requireText) {
            ev.preventDefault();
            form.querySelector('.error').hidden = false;
            input.focus();
            return;
          }
        }
        dlg.returnValue = v;
      });
      dlg.addEventListener('close', function () {
        var ok = dlg.returnValue === 'ok';
        dlg.remove();
        resolve(ok);
      });
      dlg.showModal();
      var first = dlg.querySelector('input') || dlg.querySelector('button[value="ok"]');
      if (first) first.focus();
    });
  }
  function alertBox(title, message) { return modal({ title: title, message: [message], confirmText: '확인', cancelText: null }); }

  /* ── 시험 시작·채점 ───────────────────────────────── */
  function startAttempt(opts) {
    clearProgress();
    saveProgress({
      id: newId(), type: opts.type, parentId: opts.parentId || null, mode: opts.mode,
      startedAt: new Date().toISOString(), questionIds: opts.questionIds, answers: {}, current: 0
    });
    go('#/quiz');
  }

  function startReview(record) {
    var wrong = record.questionIds.filter(function (id) { return record.correctIds.indexOf(id) < 0; });
    if (!wrong.length) { alertBox('오답 다시 풀기', '틀린 문항이 없습니다.'); return; }
    var avail = wrong.filter(function (id) { return bankById[id]; });
    var excluded = wrong.length - avail.length;
    if (!avail.length) {
      alertBox('오답 다시 풀기', '현재 문제은행에 없는 문항 ' + excluded + '개는 제외했습니다. 다시 풀 문항이 없습니다.');
      return;
    }
    if (excluded) setFlash('warn', '현재 문제은행에 없는 문항 ' + excluded + '개는 제외했습니다.');
    startAttempt({ type: 'review', parentId: record.id, mode: 'review', questionIds: avail });
  }

  async function submitAttempt(btn) {
    if (submitting) return;
    var a = loadProgress();
    if (!a) return;
    var unanswered = a.questionIds.filter(function (id) { return a.answers[id] == null; });
    if (unanswered.length) {
      var ok = await modal({
        title: '제출 확인',
        message: ['미응답 문항이 ' + unanswered.length + '개 있습니다. 미응답은 오답으로 처리됩니다. 제출할까요?'],
        confirmText: '제출', cancelText: '취소'
      });
      if (!ok) { a.current = a.questionIds.indexOf(unanswered[0]); saveProgress(a); render(); return; }
    }
    if (submitting) return;
    submitting = true;
    if (btn) btn.disabled = true;
    try {
      if (findRecord(a.id)) { clearProgress(); go('#/result/' + a.id, true); return; }
      var g = RailBank.grade(a.questionIds, a.answers, bankById);
      var answers = {};
      a.questionIds.forEach(function (id) { answers[id] = a.answers[id] == null ? null : a.answers[id]; });
      var record = {
        id: a.id, type: a.type, parentId: a.parentId, mode: a.mode,
        startedAt: a.startedAt, submittedAt: new Date().toISOString(),
        questionIds: a.questionIds, answers: answers, correctIds: g.correctIds,
        total: g.total, correct: g.correct, score: g.score,
        bankTitle: bank.title, lawBaseDate: bank.lawBaseDate || null
      };
      try {
        var list = storedRecords();
        list.push(record);
        saveRecords(list);
      } catch (e) {
        record.unsaved = true;
        memRecords.push(record);
      }
      clearProgress();
      resultFilter = 'all';
      go('#/result/' + record.id, true);   // 뒤로 가기로 풀이 화면에 돌아가지 않도록 교체
    } finally {
      submitting = false;
    }
  }

  /* ── 화면: 홈 ─────────────────────────────────────── */
  function renderHome() {
    var n = bank ? bank.questions.length : 0;
    var disabled = !bank || n === 0 ? ' disabled' : '';
    var recent = allRecords().sort(byNewest)[0];
    var prog = bank ? loadProgress() : null;
    var html = flashHtml();
    if (bankError) {
      html += '<div class="banner error" role="alert">문제 파일을 불러오지 못했습니다. 운영자에게 문의하세요.</div>';
    }
    if (bank && bank.errors.length) {
      html += '<details class="banner warn"><summary>오류가 있는 문항 ' + bank.errors.length + '개를 제외했습니다. [자세히]</summary><ul>' +
        bank.errors.map(function (e) { return '<li>' + esc(e.id) + ' (' + esc(e.reasons.join(', ')) + ')</li>'; }).join('') +
        '</ul></details>';
    }
    if (!storageOk) {
      html += '<div class="banner warn">이 브라우저에서는 기록을 저장할 수 없습니다(사생활 보호 모드 등). 시험은 풀 수 있지만 기록이 남지 않습니다.</div>';
    }
    html += '<section class="card hero">' +
      '<p class="eyebrow">' + esc(bank ? bank.title : '문제은행') + '</p>' +
      '<h1>철도안전법 학습 도구</h1>' +
      '<p class="meta">' + (bank && bank.lawBaseDate ? '법령 기준일: ' + esc(bank.lawBaseDate) + ' · ' : '') + '출제 가능 문항 ' + n + '개</p>' +
      (recent ? '<p class="recent">최근 응시: ' + fmt(recent.submittedAt) + ' · ' + (recent.type === 'review' ? '오답 복습' : '시험') + ' · <strong>' + recent.score + '점</strong> (' + recent.correct + '/' + recent.total + ')</p>' : '') +
      '</section>';
    if (prog) {
      var answered = prog.questionIds.filter(function (id) { return prog.answers[id] != null; }).length;
      html += '<section class="card continue"><p>풀던 ' + (prog.type === 'review' ? '오답 복습' : '시험') + '이 있습니다. (응답 ' + answered + ' / ' + prog.questionIds.length + ')</p>' +
        '<button class="btn primary" data-action="continue">이어서 풀기</button></section>';
    }
    html += '<section class="card">' +
      '<h2>시험 시작</h2>' +
      '<button class="btn primary block" data-action="start-all"' + disabled + '>전체 문항 풀기 (' + n + '문항)</button>' +
      '<div class="count-row">' +
      '<button class="btn block" data-action="toggle-count"' + disabled + ' aria-expanded="false" aria-controls="count-box">문항 수 골라 풀기</button>' +
      '<div id="count-box" hidden>' +
      '<label class="field" for="count-input">풀 문항 수 (1~' + n + ')<input id="count-input" type="number" inputmode="numeric" min="1" max="' + n + '" placeholder="예: 10"></label>' +
      '<p class="error" id="count-error" hidden>1~' + n + ' 사이의 숫자를 입력하세요.</p>' +
      '<button class="btn primary" data-action="start-count">시작</button>' +
      '</div></div>' +
      '</section>' +
      '<section class="card"><button class="btn block" data-action="records">학습 기록</button></section>' +
      '<p class="note">학습 기록은 이 브라우저에만 저장됩니다. 다른 기기에서 보려면 [기록 백업] 파일을 옮겨 복원하세요.</p>';
    view.innerHTML = html;
  }

  /* ── 화면: 문제 풀이 ──────────────────────────────── */
  function renderQuiz() {
    var a = bank ? loadProgress() : null;
    if (a) {
      var keep = a.questionIds.filter(function (id) { return bankById[id]; });
      if (keep.length !== a.questionIds.length) { a.questionIds = keep; a.current = 0; saveProgress(a); }
    }
    if (!a || !a.questionIds.length) { clearProgress(); go('#/', true); return; }
    var total = a.questionIds.length;
    var cur = Math.min(Math.max(a.current || 0, 0), total - 1);
    var qid = a.questionIds[cur];
    var q = bankById[qid];
    var answered = a.questionIds.filter(function (id) { return a.answers[id] != null; }).length;
    var parent = a.type === 'review' ? findRecord(a.parentId) : null;
    var html = flashHtml();
    if (a.type === 'review') {
      html += '<div class="review-strip">오답 복습' + (parent ? ' · 원 시험 ' + fmt(parent.submittedAt) : '') + '</div>';
    }
    html += '<div class="quiz-top">' +
      '<span class="pos">문항 ' + (cur + 1) + ' / ' + total + '</span>' +
      '<span class="answered">응답 ' + answered + ' / ' + total + '</span>' +
      '</div>' +
      '<div class="progress" role="progressbar" aria-label="응답 진행률" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + answered + '"><span style="width:' + (answered / total * 100) + '%"></span></div>' +
      '<section class="card question">' +
      '<fieldset><legend><span class="qno">' + esc(q.id) + '</span> ' + esc(q.question) + '</legend>' +
      q.choices.map(function (c, i) {
        var n = i + 1;
        var checked = a.answers[qid] === n ? ' checked' : '';
        return '<label class="choice' + (checked ? ' selected' : '') + '"><input type="radio" name="choice" value="' + n + '"' + checked + '>' +
          '<span class="mark">' + CIRCLES[i] + '</span><span class="text">' + esc(c) + '</span></label>';
      }).join('') +
      '</fieldset></section>' +
      '<div class="nav">' +
      '<button class="btn" data-action="prev"' + (cur === 0 ? ' disabled' : '') + '>이전</button>' +
      '<button class="btn" data-action="next"' + (cur === total - 1 ? ' disabled' : '') + '>다음</button>' +
      '</div>' +
      '<nav class="grid" aria-label="문항 번호">' +
      a.questionIds.map(function (id, i) {
        var cls = (a.answers[id] != null ? ' done' : '') + (i === cur ? ' current' : '');
        return '<button class="num' + cls + '" data-action="goto" data-index="' + i + '" aria-label="' + (i + 1) + '번 문항' + (a.answers[id] != null ? ', 응답함' : ', 미응답') + '"' + (i === cur ? ' aria-current="true"' : '') + '>' + (i + 1) + '</button>';
      }).join('') +
      '</nav>' +
      '<div class="actions-bottom">' +
      '<button class="btn" data-action="quit">홈으로</button>' +
      '<button class="btn primary" data-action="submit">제출하기</button>' +
      '</div>';
    view.innerHTML = html;
  }

  /* ── 화면: 채점 결과 / 기록 상세 ──────────────────── */
  function renderResult(id, isDetail) {
    var r = findRecord(id);
    if (!r) {
      view.innerHTML = '<section class="card"><p>기록을 찾을 수 없습니다.</p><button class="btn" data-action="records">학습 기록으로</button></section>';
      return;
    }
    var list = allRecords();
    var parent = r.parentId ? list.filter(function (x) { return x.id === r.parentId; })[0] : null;
    var reviews = descendants(r.id, list);
    var reviewCorrect = {};
    reviews.forEach(function (x) { x.correctIds.forEach(function (cid) { reviewCorrect[cid] = true; }); });
    var wrongCount = r.total - r.correct;
    var unanswered = r.questionIds.filter(function (q) { return r.answers[q] == null; }).length;
    var html = flashHtml();
    if (r.unsaved) {
      html += '<div class="banner error" role="alert">기록 저장에 실패했습니다. 브라우저 저장 공간을 확인하거나 [기록 백업]으로 파일을 받아 두세요.</div>';
    }
    html += '<section class="card score-card">' +
      '<p class="eyebrow">' + (r.type === 'review' ? '오답 복습 결과' + (parent ? ' (원 시험: ' + fmt(parent.submittedAt) + ')' : '') : (isDetail ? '시험 기록' : '채점 결과')) + '</p>' +
      '<p class="score"><strong>' + r.score + '</strong>점</p>' +
      '<p class="meta">정답 ' + r.correct + ' / 출제 ' + r.total + ' · 미응답 ' + unanswered + ' · ' + fmt(r.submittedAt) + '</p>' +
      '<div class="actions">' +
      (wrongCount > 0 ? '<button class="btn primary" data-action="review" data-id="' + esc(r.id) + '">오답 다시 풀기</button>' : '<p class="empty">틀린 문항이 없습니다.</p>') +
      (isDetail ?
        '<button class="btn danger" data-action="delete" data-id="' + esc(r.id) + '">이 기록 삭제</button><button class="btn" data-action="records">목록으로</button>' :
        '<button class="btn" data-action="home">홈으로</button><button class="btn" data-action="records">학습 기록 보기</button>') +
      '</div></section>';
    if (isDetail && reviews.length) {
      html += '<section class="card"><h2>연결된 오답 복습</h2><ul class="plain">' +
        reviews.sort(byNewest).map(function (x) {
          return '<li><a href="#/record/' + encodeURIComponent(x.id) + '">' + fmt(x.submittedAt) + ' · ' + x.score + '점 (' + x.correct + '/' + x.total + ')</a></li>';
        }).join('') + '</ul></section>';
    }
    html += '<div class="tabs" role="tablist">' +
      '<button role="tab" data-action="filter" data-filter="all" aria-selected="' + (resultFilter === 'all') + '">전체</button>' +
      '<button role="tab" data-action="filter" data-filter="wrong" aria-selected="' + (resultFilter === 'wrong') + '">오답만 (' + wrongCount + ')</button>' +
      '</div><ol class="items">';
    var shown = 0;
    r.questionIds.forEach(function (qid, i) {
      var correct = r.correctIds.indexOf(qid) >= 0;
      if (resultFilter === 'wrong' && correct) return;
      shown++;
      var q = bankById[qid];
      var pick = r.answers[qid];
      var status = correct ? 'ok' : (pick == null ? 'none' : 'bad');
      var label = { ok: '✓ 정답', bad: '✗ 오답', none: '– 미응답(오답)' }[status];
      var badge = '';
      if (r.type === 'review' && correct) badge = '<span class="badge">복습 정답</span>';
      else if (r.type !== 'review' && !correct && reviewCorrect[qid]) badge = '<span class="badge">복습에서 맞힘</span>';
      html += '<li class="item ' + status + '"><div class="item-head"><span class="qno">' + (i + 1) + '. ' + esc(qid) + '</span><span class="status">' + label + '</span>' + badge + '</div>';
      if (!q) {
        html += '<p class="muted">현재 문제은행에 없는 문항</p></li>';
        return;
      }
      html += '<p class="q">' + esc(q.question) + '</p><ul class="opts">' +
        q.choices.map(function (c, ci) {
          var n = ci + 1, tags = [];
          if (n === q.answer) tags.push('<span class="tag right">정답</span>');
          if (n === pick) tags.push('<span class="tag mine">내 답</span>');
          return '<li class="' + (n === q.answer ? 'is-answer' : '') + (n === pick && n !== q.answer ? ' is-wrong' : '') + '">' + CIRCLES[ci] + ' ' + esc(c) + ' ' + tags.join('') + '</li>';
        }).join('') + '</ul>' +
        (q.clause || q.explanation ? '<p class="expl">' + (q.clause ? '<strong>근거:</strong> ' + esc(q.clause) + (q.explanation ? ' · ' : '') : '') + esc(q.explanation) + '</p>' : '') +
        '</li>';
    });
    html += '</ol>';
    if (!shown) html += '<p class="empty">틀린 문항이 없습니다.</p>';
    view.innerHTML = html;
  }

  /* ── 화면: 학습 기록 ──────────────────────────────── */
  function renderRecords() {
    var list = allRecords();
    var html = flashHtml();
    var hasCorrupt = false;
    try { hasCorrupt = localStorage.getItem(KEY_CORRUPT) != null; } catch (e) { /* 무시 */ }
    if (corruptNotice || hasCorrupt) {
      html += '<div class="banner error">저장된 기록을 읽을 수 없습니다. 읽지 못한 원본은 지우지 않고 보관했습니다. ' +
        '<button class="btn small" data-action="download-corrupt">손상된 원본 내려받기</button></div>';
    }
    if (!storageOk) html += '<div class="banner warn">이 브라우저에서는 기록을 저장할 수 없습니다.</div>';
    html += '<section class="card"><h1>학습 기록</h1>' +
      '<div class="actions wrap">' +
      '<button class="btn" data-action="backup">기록 백업</button>' +
      '<button class="btn" data-action="restore">기록 복원</button>' +
      '<button class="btn danger" data-action="delete-all"' + (list.length ? '' : ' disabled') + '>전체 기록 삭제</button>' +
      '<button class="btn" data-action="home">홈으로</button>' +
      '</div><input type="file" id="restore-file" accept=".json,application/json" hidden></section>';
    if (!list.length) {
      html += '<section class="card empty-state"><p>아직 학습 기록이 없습니다. 시험을 시작해 보세요.</p><button class="btn primary" data-action="home">시험 시작하러 가기</button></section>';
      view.innerHTML = html;
      return;
    }
    var ids = {};
    list.forEach(function (r) { ids[r.id] = true; });
    var roots = list.filter(function (r) { return !r.parentId || !ids[r.parentId]; }).sort(byNewest);
    function row(r, depth) {
      var kids = list.filter(function (x) { return x.parentId === r.id; }).sort(byNewest);
      return '<li class="rec depth' + Math.min(depth, 3) + '"><a href="#/record/' + encodeURIComponent(r.id) + '">' +
        '<span class="when">' + fmt(r.submittedAt) + '</span>' +
        '<span class="kind ' + (r.type === 'review' ? 'review' : 'exam') + '">' + (r.type === 'review' ? '복습' : '시험') + '</span>' +
        '<span class="pts">' + r.score + '점</span><span class="cnt">' + r.correct + '/' + r.total + '</span>' +
        (r.unsaved ? '<span class="tag mine">저장 안 됨</span>' : '') +
        '</a></li>' + kids.map(function (k) { return row(k, depth + 1); }).join('');
    }
    html += '<section class="card"><ul class="records">' + roots.map(function (r) { return row(r, 0); }).join('') + '</ul></section>';
    view.innerHTML = html;
  }

  /* ── 백업·복원·삭제 ───────────────────────────────── */
  function download(name, text) {
    var blob = new Blob([text], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function backup() {
    var data = { app: BACKUP_APP, version: 1, exportedAt: new Date().toISOString(), records: allRecords() };
    download('철도안전법학습기록_' + stamp() + '.json', JSON.stringify(data, null, 1));
  }
  function validBackupRecord(r) {
    return r && typeof r.id === 'string' && (r.type === 'exam' || r.type === 'review') &&
      Array.isArray(r.questionIds) && Array.isArray(r.correctIds) && r.answers && typeof r.answers === 'object' &&
      typeof r.score === 'number' && typeof r.total === 'number' && typeof r.correct === 'number' && typeof r.submittedAt === 'string';
  }
  async function restoreFromText(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!data || data.app !== BACKUP_APP || data.version !== 1 || !Array.isArray(data.records) || !data.records.every(validBackupRecord)) {
      await alertBox('기록 복원', '이 파일은 학습 기록 백업 파일이 아닙니다.');
      return;
    }
    var ok = await modal({
      title: '기록 복원',
      message: ['파일의 기록 ' + data.records.length + '건을 현재 기록에 합칩니다. 기존 기록은 지워지지 않습니다.'],
      confirmText: '합치기'
    });
    if (!ok) return;
    var current = storedRecords();
    var have = {};
    current.forEach(function (r) { have[r.id] = true; });
    var add = data.records.filter(function (r) { if (have[r.id]) return false; have[r.id] = true; return true; })
      .map(function (r) { var c = Object.assign({}, r); delete c.unsaved; return c; });
    var skipped = data.records.length - add.length;
    try {
      saveRecords(current.concat(add));
    } catch (e) {
      await alertBox('기록 복원', '복원에 실패했습니다. 기존 기록은 바뀌지 않았습니다.');
      return;
    }
    setFlash('ok', '기록 ' + add.length + '건을 추가했습니다. (이미 있던 기록 ' + skipped + '건은 건너뜀)');
    render();
  }
  async function deleteOne(id) {
    var list = allRecords();
    var r = list.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    var kids = descendants(id, list);
    var msg = ['이 기록을 삭제할까요? 삭제하면 되돌릴 수 없습니다.'];
    if (kids.length) msg.push('연결된 복습 기록 ' + kids.length + '건도 함께 삭제됩니다.');
    var ok = await modal({ title: '기록 삭제', message: msg, confirmText: '삭제', danger: true });
    if (!ok) return;
    var remove = {};
    remove[id] = true;
    kids.forEach(function (k) { remove[k.id] = true; });
    try {
      saveRecords(storedRecords().filter(function (x) { return !remove[x.id]; }));
    } catch (e) {
      if (storedRecords().some(function (x) { return remove[x.id]; })) { await alertBox('기록 삭제', '삭제에 실패했습니다. 잠시 후 다시 시도하세요.'); return; }
    }
    memRecords = memRecords.filter(function (x) { return !remove[x.id]; });
    setFlash('ok', '기록을 삭제했습니다.');
    go('#/records');
  }
  async function deleteAll() {
    var ok = await modal({
      title: '전체 기록 삭제',
      message: ['모든 학습 기록을 삭제합니다. 삭제하면 되돌릴 수 없습니다.', '먼저 [기록 백업]을 권장합니다.'],
      confirmText: '전체 삭제', danger: true, requireText: '삭제'
    });
    if (!ok) return;
    try { saveRecords([]); } catch (e) {
      if (storedRecords().length) { await alertBox('전체 기록 삭제', '삭제에 실패했습니다.'); return; }
    }
    memRecords = [];
    setFlash('ok', '모든 기록을 삭제했습니다.');
    render();
  }

  /* ── 이벤트 ───────────────────────────────────────── */
  view.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.name === 'choice') {
      var a = loadProgress();
      if (!a) return;
      a.answers[a.questionIds[a.current || 0]] = Number(t.value);
      saveProgress(a);
      var keepFocus = t.value;
      renderQuiz();
      var again = view.querySelector('input[name="choice"][value="' + keepFocus + '"]');
      if (again) again.focus();
    } else if (t.id === 'restore-file' && t.files && t.files[0]) {
      var file = t.files[0];
      t.value = '';
      file.text().then(restoreFromText, function () { alertBox('기록 복원', '파일을 읽지 못했습니다.'); });
    }
  });

  view.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-action]');
    if (!b || b.disabled) return;
    var act = b.getAttribute('data-action');
    var a;
    switch (act) {
      case 'home': go('#/'); break;
      case 'records': go('#/records'); break;
      case 'continue': go('#/quiz'); break;
      case 'start-all':
        startAttempt({ type: 'exam', mode: 'all', questionIds: bank.questions.map(function (q) { return q.id; }) });
        break;
      case 'toggle-count':
        var box = document.getElementById('count-box');
        box.hidden = !box.hidden;
        b.setAttribute('aria-expanded', String(!box.hidden));
        if (!box.hidden) document.getElementById('count-input').focus();
        break;
      case 'start-count':
        var input = document.getElementById('count-input');
        var err = document.getElementById('count-error');
        var raw = input.value.trim();
        var n = Number(raw);
        if (!/^\d+$/.test(raw) || n < 1 || n > bank.questions.length) { err.hidden = false; input.focus(); return; }
        err.hidden = true;
        startAttempt({ type: 'exam', mode: 'count', questionIds: shuffle(bank.questions.map(function (q) { return q.id; })).slice(0, n) });
        break;
      case 'prev': case 'next': case 'goto':
        a = loadProgress();
        if (!a) return;
        a.current = act === 'goto' ? Number(b.getAttribute('data-index')) : (a.current || 0) + (act === 'next' ? 1 : -1);
        saveProgress(a);
        renderQuiz();
        var focusTarget = view.querySelector(act === 'goto' ? '.num.current' : '[data-action="' + act + '"]:not([disabled])') || view.querySelector('legend');
        if (focusTarget) focusTarget.focus();
        break;
      case 'submit': submitAttempt(b); break;
      case 'quit':
        modal({ title: '시험 그만두기', message: ['풀던 시험을 그만두시겠습니까? 답안은 저장되지 않습니다.'], confirmText: '그만두기', danger: true })
          .then(function (ok) { if (ok) { clearProgress(); go('#/'); } });
        break;
      case 'review': var r = findRecord(b.getAttribute('data-id')); if (r) startReview(r); break;
      case 'filter': resultFilter = b.getAttribute('data-filter'); render(); break;
      case 'delete': deleteOne(b.getAttribute('data-id')); break;
      case 'delete-all': deleteAll(); break;
      case 'backup': backup(); break;
      case 'restore': document.getElementById('restore-file').click(); break;
      case 'download-corrupt':
        var rawCorrupt = null;
        try { rawCorrupt = localStorage.getItem(KEY_CORRUPT); } catch (e) { /* 무시 */ }
        if (rawCorrupt != null) download('철도안전법학습기록_손상된원본_' + stamp() + '.json', rawCorrupt);
        break;
    }
  });

  /* ── 라우팅 ───────────────────────────────────────── */
  var lastRoute = '';
  function render() {
    var h = location.hash || '#/';
    var m;
    if (h !== lastRoute) { window.scrollTo(0, 0); if (!/^#\/(result|record)\//.test(h)) resultFilter = 'all'; }
    lastRoute = h;
    if (h === '#/quiz') renderQuiz();
    else if ((m = h.match(/^#\/result\/(.+)$/))) renderResult(decodeURIComponent(m[1]), false);
    else if ((m = h.match(/^#\/record\/(.+)$/))) renderResult(decodeURIComponent(m[1]), true);
    else if (h === '#/records') renderRecords();
    else renderHome();
    var heading = view.querySelector('h1, .quiz-top, .score-card');
    if (heading && !document.querySelector('dialog[open]')) { heading.setAttribute('tabindex', '-1'); }
  }
  window.addEventListener('hashchange', render);

  /* ── 시작 ─────────────────────────────────────────── */
  storageOk = checkStorage();
  view.innerHTML = '<p class="loading">문제를 불러오는 중…</p>';
  fetch('data/questions.json', { cache: 'no-cache' })
    .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
    .then(function (data) {
      bank = RailBank.validateBank(data);
      bank.questions.forEach(function (q) { bankById[q.id] = q; });
    })
    .catch(function (e) { bank = null; bankError = String(e && e.message || e); })
    .then(render);
})();
