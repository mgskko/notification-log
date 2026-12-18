// 단축어 자동화가 "텍스트 파일에 추가"로 쌓은 기록 파일을 읽는다.
// 한 건의 형식 (단축어의 텍스트 동작에서 이 순서 그대로 만든다):
//
//   @@REC@@
//   time: 2026-12-18 14:17:05
//   app: 카카오톡
//   title: 홍길동
//   subtitle: 우리 모임
//   body: 본문 (여러 줄이어도 됨, 다음 @@REC@@ 전까지가 본문)
//
// body를 마지막에 두는 이유: 본문에 줄바꿈이 있어도 한 건으로 읽기 위해서.

export const MARK = '@@REC@@';

const FIELD = /^(time|app|title|subtitle|body)\s*[:：]\s?(.*)$/i;

// "2026-12-18 14:17:05", "2026. 12. 18. 오후 2:17:05", "2026/12/18 14:17" 등을 받는다.
const DATE =
  /(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?\s*(?:(오전|오후|AM|PM)\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i;

export function parseTime(text) {
  const m = DATE.exec(text || '');
  if (!m) return null;
  let [, y, mo, d, ampm1, h, mi, s, ampm2] = m;
  let hour = Number(h);
  const ampm = (ampm1 || ampm2 || '').toUpperCase();
  if ((ampm === '오후' || ampm === 'PM') && hour < 12) hour += 12;
  if ((ampm === '오전' || ampm === 'AM') && hour === 12) hour = 0;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), hour, Number(mi), Number(s || 0));
  return isNaN(date) ? null : date;
}

export function pad(n) {
  return String(n).padStart(2, '0');
}

export function formatTime(ts) {
  const d = new Date(ts);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

export function dayKey(ts) {
  return formatTime(ts).slice(0, 10);
}

function parseBlock(block) {
  const rec = { time: '', app: '', title: '', subtitle: '', body: '' };
  let inBody = false;
  const bodyLines = [];
  for (const line of block.split(/\r?\n/)) {
    if (inBody) {
      bodyLines.push(line);
      continue;
    }
    const m = FIELD.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === 'body') {
      inBody = true;
      bodyLines.push(m[2]);
    } else {
      rec[key] = m[2].trim();
    }
  }
  rec.body = bodyLines.join('\n').trim();
  return rec;
}

// 텍스트 전체 → { records, skipped }
// records: { key, ts, app, title, subtitle, body } (시간순)
// skipped: { empty, badTime, duplicate }
export function parseLog(text) {
  const skipped = { empty: 0, badTime: 0, duplicate: 0 };
  const out = [];
  const seen = new Set();
  const blocks = String(text || '').replace(/^\uFEFF/, '').split(MARK);
  for (const block of blocks) {
    if (!block.trim()) continue;
    const r = parseBlock(block);
    if (!r.title && !r.body) {
      // 제목과 본문이 모두 비면 저장하지 않는다.
      if (r.time || r.app) skipped.empty++;
      continue;
    }
    const date = parseTime(r.time);
    if (!date) {
      skipped.badTime++;
      continue;
    }
    const ts = date.getTime();
    const key = [ts, r.app, r.title, r.subtitle, r.body].join('\u241F');
    if (seen.has(key)) {
      skipped.duplicate++;
      continue;
    }
    seen.add(key);
    out.push({ key, ts, app: r.app || '(앱 이름 없음)', title: r.title, subtitle: r.subtitle, body: r.body });
  }
  out.sort((a, b) => a.ts - b.ts);

  // 자동화가 같은 알림에 두 번 실행된 경우: 같은 내용이 3초 안에 다시 오면 버린다.
  const result = [];
  for (const r of out) {
    const prev = result[result.length - 1];
    if (
      prev &&
      r.ts - prev.ts <= 3000 &&
      prev.app === r.app &&
      prev.title === r.title &&
      prev.subtitle === r.subtitle &&
      prev.body === r.body
    ) {
      skipped.duplicate++;
      continue;
    }
    result.push(r);
  }
  return { records: result, skipped };
}
