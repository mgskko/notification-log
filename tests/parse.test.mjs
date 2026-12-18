import assert from 'node:assert/strict';
import { parseLog, parseTime, formatTime } from '../js/parse.js';
import { toText } from '../js/export.js';

const log = `@@REC@@
time: 2026-12-18 14:17:05
app: 카카오톡
title: 홍길동
subtitle: 우리 모임
body: 내일 7시
늦지 마
@@REC@@
time: 2026-12-18 14:17:06
app: 카카오톡
title: 홍길동
subtitle: 우리 모임
body: 내일 7시
늦지 마
@@REC@@
time: 2026-12-18 15:00:00
app: 카카오톡
title:
subtitle:
body:
@@REC@@
time: 엉망
app: 메일
title: x
body: y
@@REC@@
time: 2026. 12. 17. 오후 2:05:09
app: 메일
title: 영수증
subtitle:
body:
`;
const { records, skipped } = parseLog(log);
assert.equal(records.length, 2);
assert.deepEqual(skipped, { empty: 1, badTime: 1, duplicate: 1 });
assert.equal(records[1].body, '내일 7시\n늦지 마');
assert.equal(formatTime(records[0].ts), '2026-12-17 14:05:09');
assert.equal(formatTime(parseTime('2026-01-02 12:00 AM')), '2026-01-02 00:00:00');
assert.equal(
  toText(records),
  '[2026-12-17 14:05:09] 메일 · 영수증 / \n[2026-12-18 14:17:05] 카카오톡 · 홍길동 (우리 모임) / 내일 7시 늦지 마\n',
);
// 같은 파일 두 번 → 같은 key
assert.equal(parseLog(log).records[0].key, records[0].key);
console.log('ok');
