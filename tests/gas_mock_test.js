// デジタル野帳 Apps Script（Code.gs）の模擬テスト
// 使い方:  node tests/gas_mock_test.js
// スプレッドシートを配列で真似して、doPost の動きを確かめる。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let failures = 0;
function check(name, cond) { console.log((cond ? '  OK  ' : '  NG  ') + name); if (!cond) failures++; }

function mkSheet(rows) {
  const s = { data: rows };
  const cell = (r, c) => ((s.data[r - 1] || [])[c - 1] ?? '');
  Object.assign(s, {
    getLastRow: () => s.data.length,
    getLastColumn: () => s.data.reduce((m, r) => Math.max(m, r.length), 0),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValue: () => cell(r, c),
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r + i, c + j))),
      setValues(v) { for (let i = 0; i < nr; i++) { s.data[r - 1 + i] = s.data[r - 1 + i] || []; for (let j = 0; j < nc; j++) s.data[r - 1 + i][c - 1 + j] = v[i][j]; } return this; },
      setValue(v) { s.data[r - 1] = s.data[r - 1] || []; s.data[r - 1][c - 1] = v; return this; },
      setFontWeight() { return this; }, setNumberFormat() { return this; },
    }),
    insertColumnAfter: (c) => s.data.forEach(row => row.splice(c, 0, '')),
    deleteRow: (r) => s.data.splice(r - 1, 1),
    setFrozenRows() {},
  });
  return s;
}

function load(sheet) {
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, insertSheet: () => sheet }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) },
  };
  const src = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8')
    .replace(/const PASSPHRASE = '[^']*'/, "const PASSPHRASE = 'kai'");
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return b => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(b) } }));
}

const base = { ts: '2026/12/06 11:00:00', surveyDate: '2026-12-06', site: '川', species: 'ドブガイ類', measurer: 'A', operator: 'B', note: '晴れ' };

// 新しいシート
let sheet = mkSheet([]);
let post = load(sheet);
check('合言葉違いは書き込まない', post({ key: 'x', records: [{ ...base, id: 'a', no: 1, values: { length: 1 } }] }).error === 'auth' && sheet.data.length === 0);
check('追加できる', post({ key: 'kai', records: [{ ...base, id: 'a1', no: 1, values: { length: 45.67, weight: 12.3 } }] }).added === 1);
check('同じ記録IDは二重にならない', post({ key: 'kai', records: [{ ...base, id: 'a1', no: 1, values: { length: 45.67 } }] }).added === 0);
const head = sheet.data[0];
const col = h => head.indexOf(h);
check('見出しがそろう', ['日時', '入力者名', '備考', '殻長mm', '重さg', '修正前の値', '記録ID'].every(h => col(h) >= 0));
check('値が正しい列に入る', sheet.data[1][col('殻長mm')] === 45.67 && sheet.data[1][col('重さg')] === 12.3 && sheet.data[1][col('殻高mm')] === '');
post({ key: 'kai', updates: [{ id: 'a1', values: { length: 46, weight: 12.3 }, origValues: { length: 45.67, weight: 12.3 }, editedAt: 'e1' }] });
check('修正が反映される', sheet.data[1][col('殻長mm')] === 46 && sheet.data[1][col('修正日時')] === 'e1');
check('修正前の値が文字で残る', String(sheet.data[1][col('修正前の値')]).includes('殻長 45.67'));
post({ key: 'kai', records: [{ ...base, id: 'a2', no: 2, site: '=SUM(A1)', values: { length: 30 } }] });
check('数式にならない', String(sheet.data[2][col('調査地')]).startsWith("'"));
check('削除できる', post({ key: 'kai', deletes: ['a2'] }).deleted === 1 && sheet.data.length === 2);

// 旧版のシート（入力者名・備考・殻高などが無い）
sheet = mkSheet([['日時', '調査日', '調査地', '種名', '測定者名', '個体番号', '殻長mm', '記録ID'], ['t', 'd', 's', 'sp', 'm', 1, 40, 'old']]);
post = load(sheet);
post({ key: 'kai', records: [{ ...base, id: 'n1', no: 2, values: { length: 50 } }] });
const h2 = sheet.data[0];
check('旧版シートに足りない列が足される', ['入力者名', '備考', '殻高mm', '重さg', '修正前の値', '修正日時'].every(h => h2.includes(h)));
check('旧版の行は崩れない', sheet.data[1][h2.indexOf('殻長mm')] === 40 && sheet.data[1][h2.indexOf('記録ID')] === 'old');
check('旧版アプリの形（length）も受け付ける', post({ key: 'kai', records: [{ ...base, id: 'o2', no: 3, length: 33 }] }).added === 1);

console.log(failures ? `\nNG ${failures}件` : '\nすべて OK');
process.exit(failures ? 1 : 0);
