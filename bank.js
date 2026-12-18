/* 문제은행 검증·채점 로직 (브라우저와 Node 검증 명령에서 함께 사용) */
(function (root) {
  'use strict';

  var isText = function (v) { return typeof v === 'string' && v.trim() !== ''; };

  /* F-01, F-08: 문항을 검사해 유효 문항과 오류 목록으로 나눈다. */
  function validateBank(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.questions)) {
      throw new Error('문제 파일 형식이 올바르지 않습니다. (questions 배열 없음)');
    }
    var errors = [];
    var idCount = {};
    data.questions.forEach(function (q) {
      var id = q && isText(q.id) ? q.id.trim() : null;
      if (id) idCount[id] = (idCount[id] || 0) + 1;
    });
    var valid = [];
    data.questions.forEach(function (q, i) {
      var id = q && isText(q.id) ? q.id.trim() : '(' + (i + 1) + '번째 문항, ID 없음)';
      var reasons = [];
      if (!q || !isText(q.id)) reasons.push('ID 없음');
      else if (idCount[id] > 1) reasons.push('ID 중복');
      if (!q || !isText(q.question)) reasons.push('문제 문장 누락');
      if (!q || !Array.isArray(q.choices) || q.choices.length !== 4 || !q.choices.every(isText)) reasons.push('보기 누락');
      if (!q || !(q.answer === 1 || q.answer === 2 || q.answer === 3 || q.answer === 4)) reasons.push('정답 번호 오류');
      if (reasons.length) {
        errors.push({ id: id, reasons: reasons });
      } else {
        valid.push({
          id: id,
          question: q.question.trim(),
          choices: q.choices.map(function (c) { return c.trim(); }),
          answer: q.answer,
          explanation: isText(q.explanation) ? q.explanation.trim() : '',
          clause: isText(q.clause) ? q.clause.trim() : ''
        });
      }
    });
    return {
      title: isText(data.title) ? data.title.trim() : '철도안전법 문제은행',
      lawBaseDate: isText(data.lawBaseDate) ? data.lawBaseDate.trim() : '',
      questions: valid,
      errors: errors
    };
  }

  /* F-04: 점수 = 반올림(정답 수 ÷ 출제 수 × 100) */
  function grade(questionIds, answers, bankById) {
    var correctIds = questionIds.filter(function (id) {
      var q = bankById[id];
      return q && answers[id] === q.answer;
    });
    var total = questionIds.length;
    return {
      correctIds: correctIds,
      correct: correctIds.length,
      total: total,
      score: total ? Math.round(correctIds.length / total * 100) : 0
    };
  }

  var api = { validateBank: validateBank, grade: grade };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RailBank = api;
})(this);
