import { formatTime } from './parse.js';

const oneLine = (s) => String(s || '').replace(/\s*\r?\n\s*/g, ' ').trim();

// [2026-12-18 14:17:05] 앱 · 제목 / 본문
// 부제목이 있으면 제목 뒤에 괄호로 붙인다: 앱 · 제목 (부제목) / 본문
export function toLine(r) {
  const title = oneLine(r.title) + (r.subtitle ? ` (${oneLine(r.subtitle)})` : '');
  return `[${formatTime(r.ts)}] ${oneLine(r.app)} · ${title} / ${oneLine(r.body)}`;
}

export function toText(records) {
  return [...records].sort((a, b) => a.ts - b.ts).map(toLine).join('\n') + '\n';
}
