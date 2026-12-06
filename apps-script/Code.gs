/**
 * デジタル野帳 受け口（Google Apps Script Webアプリ）
 *
 * 使い方
 *  1. 受け取り用のスプレッドシートを作り、［拡張機能］→［Apps Script］を開く
 *  2. このコードを Code.gs に貼り付け、下の PASSPHRASE を自分の合言葉に変える
 *  3. ［デプロイ］→［新しいデプロイ］→ 種類「ウェブアプリ」
 *       次のユーザーとして実行：自分
 *       アクセスできるユーザー：全員
 *     → 表示された「…/exec」で終わるURLをアプリの設定「送信先」に貼る
 *  ※ コードを直したら［デプロイを管理］→ 編集 →「新バージョン」で更新（URLは変わらない）
 *
 * 列は1行目の見出し名で探すので、列の並べ替えをしても大丈夫。
 * 旧版のシート（入力者名の列がない）には、測定者名の右に自動で列を足す。
 */

const PASSPHRASE = 'ここに合言葉';        // ← アプリ側の「合言葉」と同じ文字列にする
const SHEET_NAME = '殻長記録';
const HEADERS = ['日時', '調査日', '調査地', '種名', '測定者名', '入力者名', '備考', '個体番号',
                 '殻長mm', '殻高mm', '殻幅mm', '重さg', '修正前の値', '修正日時', '記録ID'];
// 測定項目の列 → アプリ側のキー（測らなかった項目は空欄）
const VALUE_COLS = { '殻長mm': 'length', '殻高mm': 'height', '殻幅mm': 'width', '重さg': 'weight' };
const ITEM_NAMES = [['length', '殻長', ''], ['height', '殻高', ''], ['width', '殻幅', ''], ['weight', '重さ', 'g']];
// 見出し名 → 受け取ったデータのキー
const KEYS = {
  '日時': 'ts', '調査日': 'surveyDate', '調査地': 'site', '種名': 'species',
  '測定者名': 'measurer', '入力者名': 'operator', '備考': 'note', '個体番号': 'no',
  '修正前の値': 'origValues', '修正日時': 'editedAt', '記録ID': 'id'
};

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }
  if (!body || String(body.key) !== PASSPHRASE) {
    return json_({ ok: false, error: 'auth' });   // 合言葉が違えば何も書き込まない
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'busy' });
  try {
    const sh = getSheet_();
    const head = readHeader_(sh);
    const idCol = head.indexOf('記録ID') + 1;

    // --- 追加（同じ記録IDが既にあれば飛ばす＝再送しても二重にならない） ---
    const existing = new Set(readIds_(sh, idCol));
    const rows = [];
    (body.records || []).forEach(function (r) {
      if (!r || !r.id || existing.has(String(r.id))) return;
      const vals = values_(r), no = Number(r.no);
      if (!isFinite(no) || !Object.keys(vals).length) return;
      rows.push(head.map(function (h) {
        if (VALUE_COLS[h]) return num_(vals[VALUE_COLS[h]]);
        const k = KEYS[h];
        if (!k) return '';
        if (k === 'no') return no;
        if (k === 'id') return String(r.id);
        if (k === 'origValues') return origText_(r);
        return txt_(r[k]);
      }));
      existing.add(String(r.id));
    });
    if (rows.length) {
      const start = sh.getLastRow() + 1;
      sh.getRange(start, 1, rows.length, head.length).setValues(rows);
      Object.keys(VALUE_COLS).forEach(function (h) {
        const c = head.indexOf(h) + 1;
        if (c > 0) sh.getRange(start, c, rows.length, 1).setNumberFormat('0.00');
      });
    }

    // --- 修正（記録IDで行を探して値を書き換え。修正前の値は最初の1回だけ書く） ---
    let updated = 0;
    const ups = body.updates || [];
    if (ups.length) {
      const ids = readIds_(sh, idCol);
      const cOrig = head.indexOf('修正前の値') + 1, cAt = head.indexOf('修正日時') + 1;
      ups.forEach(function (u) {
        if (!u) return;
        const vals = values_(u);
        const i = ids.indexOf(String(u.id));
        if (i < 0 || !Object.keys(vals).length) return;   // 見つからない（削除済みなど）は無視
        const row = i + 2;
        Object.keys(VALUE_COLS).forEach(function (h) {
          const c = head.indexOf(h) + 1, v = vals[VALUE_COLS[h]];
          if (c > 0 && v !== undefined) sh.getRange(row, c).setValue(num_(v)).setNumberFormat('0.00');
        });
        if (cOrig > 0 && sh.getRange(row, cOrig).getValue() === '') {
          const t = origText_(u);
          if (t !== '') sh.getRange(row, cOrig).setValue(t);
        }
        if (cAt > 0) sh.getRange(row, cAt).setValue(txt_(u.editedAt));
        updated++;
      });
    }

    // --- 取消（記録IDが一致する行を削除） ---
    let deleted = 0;
    const del = new Set((body.deletes || []).map(String));
    if (del.size) {
      const ids = readIds_(sh, idCol);
      for (let i = ids.length - 1; i >= 0; i--) {
        if (del.has(ids[i])) { sh.deleteRow(i + 2); deleted++; }
      }
    }

    return json_({ ok: true, added: rows.length, updated: updated, deleted: deleted });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// ブラウザでURLを開いたときの動作確認用
function doGet() {
  return json_({ ok: true, message: 'デジタル野帳 受け口は動いています' });
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return sh;
  }
  // 足りない見出しを補う（旧版シートの移行）
  let head = readHeader_(sh);
  HEADERS.forEach(function (h, idx) {
    if (head.indexOf(h) >= 0) return;
    const prev = idx > 0 ? head.indexOf(HEADERS[idx - 1]) : -1;
    if (prev >= 0) {
      sh.insertColumnAfter(prev + 1);
      sh.getRange(1, prev + 2).setValue(h).setFontWeight('bold');
    } else {
      sh.getRange(1, head.length + 1).setValue(h).setFontWeight('bold');
    }
    head = readHeader_(sh);
  });
  return sh;
}

function readHeader_(sh) {
  const n = sh.getLastColumn();
  if (n === 0) return [];
  return sh.getRange(1, 1, 1, n).getValues()[0].map(function (v) { return String(v).trim(); });
}

function readIds_(sh, idCol) {
  const n = sh.getLastRow() - 1;
  if (n <= 0 || idCol <= 0) return [];
  return sh.getRange(2, idCol, n, 1).getValues().map(function (r) { return String(r[0]); });
}

// 測定値（新版は values、旧版アプリは length）
function values_(r) {
  if (r.values && typeof r.values === 'object') return r.values;
  return isFinite(Number(r.length)) && r.length !== '' && r.length != null ? { length: Number(r.length) } : {};
}

// 修正前の値を「殻長 45.67 / 重さ 12.30g」の形の文字列に
function origText_(r) {
  let o = r.origValues;
  if (!o && r.origLength != null) o = { length: r.origLength };
  if (!o) return '';
  return ITEM_NAMES.filter(function (x) { return num_(o[x[0]]) !== ''; })
    .map(function (x) { return x[1] + ' ' + Number(o[x[0]]).toFixed(2) + x[2]; }).join(' / ');
}

function num_(v) {
  const n = Number(v);
  return v === null || v === undefined || v === '' || !isFinite(n) ? '' : n;
}

// 「=」などで始まる文字列が数式として解釈されないようにする
function txt_(v) {
  const s = String(v == null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
