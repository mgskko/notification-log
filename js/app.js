import { parseLog, formatTime, dayKey } from './parse.js';
import { toText } from './export.js';
import * as db from './db.js';

const $ = (id) => document.getElementById(id);
const DAY = 86400000;

let records = []; // 최신순
let retentionDays = 30;

// ---------- 공통 ----------

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text; // 알림 내용은 항상 텍스트로만 넣는다
  return e;
}

function startOfDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

function todayStr(offsetDays = 0) {
  return dayKey(Date.now() - offsetDays * DAY);
}

function inRange(ts, from, to) {
  if (from && ts < startOfDay(from)) return false;
  if (to && ts >= startOfDay(to) + DAY) return false;
  return true;
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
function dayLabel(key) {
  if (key === todayStr()) return '오늘';
  if (key === todayStr(1)) return '어제';
  const [y, m, d] = key.split('-').map(Number);
  const w = WEEK[new Date(y, m - 1, d).getDay()];
  return `${y}년 ${m}월 ${d}일 (${w})`;
}

async function reload() {
  records = (await db.getAll()).sort((a, b) => b.ts - a.ts);
  renderAppFilter();
  renderList();
  renderExportCount();
  renderStorage();
}

async function applyRetention() {
  if (retentionDays > 0) await db.deleteBefore(Date.now() - retentionDays * DAY);
}

// ---------- 탭 ----------

const TITLES = { list: '기록', export: '내보내기', settings: '설정' };
document.querySelectorAll('.tabbar button').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.tabbar button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${b.dataset.tab}`));
    $('page-title').textContent = TITLES[b.dataset.tab];
    window.scrollTo(0, 0);
  }),
);

// ---------- 가져오기 ----------

$('file-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const status = $('import-status');
  status.textContent = '읽는 중…';
  try {
    const { records: parsed, skipped } = parseLog(await file.text());
    const clearedAt = await db.getMeta('clearedAt', 0);
    const cutoff = retentionDays > 0 ? Date.now() - retentionDays * DAY : 0;
    // 전체 삭제 이전 기록, 자동 삭제 기간을 넘은 기록은 다시 들이지 않는다.
    const fresh = parsed.filter((r) => r.ts > clearedAt && r.ts >= cutoff);
    const added = await db.addMany(fresh);
    await db.setMeta('lastImport', Date.now());
    const parts = [`새 기록 ${added}건 추가`];
    const existing = fresh.length - added;
    if (existing) parts.push(`이미 있음 ${existing}건`);
    if (parsed.length - fresh.length) parts.push(`기간 지남·삭제됨 ${parsed.length - fresh.length}건`);
    if (skipped.empty) parts.push(`제목·본문 없음 ${skipped.empty}건`);
    if (skipped.duplicate) parts.push(`중복 ${skipped.duplicate}건`);
    if (skipped.badTime) parts.push(`시각을 못 읽음 ${skipped.badTime}건`);
    if (!parsed.length && !skipped.badTime) parts.splice(0, parts.length, '읽을 수 있는 기록이 없습니다. 설정 탭의 형식을 확인해 주세요.');
    status.textContent = parts.join(' · ');
    await reload();
  } catch (err) {
    status.textContent = `가져오지 못했습니다: ${err.message}`;
  }
});

// ---------- 목록 / 검색 / 필터 ----------

function renderAppFilter() {
  const sel = $('filter-app');
  const current = sel.value;
  const apps = [...new Set(records.map((r) => r.app))].sort((a, b) => a.localeCompare(b, 'ko'));
  sel.replaceChildren(el('option', null, '모든 앱'));
  sel.firstChild.value = '';
  for (const a of apps) {
    const o = el('option', null, a);
    o.value = a;
    sel.append(o);
  }
  sel.value = apps.includes(current) ? current : '';
}

function filtered() {
  const q = $('search').value.trim().toLowerCase();
  const app = $('filter-app').value;
  const from = $('filter-from').value;
  const to = $('filter-to').value;
  return records.filter(
    (r) =>
      (!app || r.app === app) &&
      inRange(r.ts, from, to) &&
      (!q || [r.app, r.title, r.subtitle, r.body].some((s) => s && s.toLowerCase().includes(q))),
  );
}

function renderList() {
  const list = $('list');
  const items = filtered();
  const filtering = items.length !== records.length;
  $('count').textContent = records.length
    ? filtering
      ? `${records.length}건 중 ${items.length}건`
      : `전체 ${records.length}건`
    : '';

  if (!items.length) {
    list.replaceChildren(
      el('p', 'empty', records.length ? '조건에 맞는 기록이 없습니다.' : '아직 기록이 없습니다. 설정 탭의 안내대로 단축어를 만든 뒤 기록 파일을 가져오세요.'),
    );
    return;
  }

  const frag = document.createDocumentFragment();
  let group = null;
  let lastDay = '';
  for (const r of items) {
    const key = dayKey(r.ts);
    if (key !== lastDay) {
      lastDay = key;
      frag.append(el('h2', 'day', dayLabel(key)));
      group = el('ul', 'group');
      frag.append(group);
    }
    const li = el('li', 'item');
    const head = el('div', 'item-head');
    head.append(el('span', 'app', r.app), el('time', 'time', formatTime(r.ts).slice(11)));
    li.append(head);
    if (r.title || r.subtitle) {
      const t = el('div', 'title', r.title);
      if (r.subtitle) t.append(el('span', 'subtitle', r.subtitle));
      li.append(t);
    }
    if (r.body) li.append(el('div', 'body', r.body));
    group.append(li);
  }
  list.replaceChildren(frag);
}

let searchTimer;
$('search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(renderList, 120);
});
['filter-app', 'filter-from', 'filter-to'].forEach((id) => $(id).addEventListener('change', renderList));
$('filter-reset').addEventListener('click', () => {
  $('search').value = '';
  $('filter-app').value = '';
  $('filter-from').value = '';
  $('filter-to').value = '';
  renderList();
});

// ---------- 내보내기 ----------

function setExportPreset(days) {
  document.querySelectorAll('#export-presets button').forEach((b) => b.classList.toggle('on', Number(b.dataset.days) === days));
  $('export-to').value = days ? todayStr() : '';
  $('export-from').value = days ? todayStr(days - 1) : '';
  renderExportCount();
}

function exportItems() {
  return records.filter((r) => inRange(r.ts, $('export-from').value, $('export-to').value));
}

function renderExportCount() {
  const n = exportItems().length;
  $('export-count').textContent = `${n}건을 내보냅니다.`;
  $('export-btn').disabled = n === 0;
  $('export-fallback').hidden = true;
}

document.querySelectorAll('#export-presets button').forEach((b) =>
  b.addEventListener('click', () => setExportPreset(Number(b.dataset.days))),
);
['export-from', 'export-to'].forEach((id) =>
  $(id).addEventListener('change', () => {
    document.querySelectorAll('#export-presets button').forEach((b) => b.classList.remove('on'));
    renderExportCount();
  }),
);

$('export-btn').addEventListener('click', async () => {
  const items = exportItems();
  if (!items.length) return;
  const from = $('export-from').value || dayKey(items[items.length - 1].ts);
  const to = $('export-to').value || dayKey(items[0].ts);
  const name = `notifications_${from}_${to}.txt`;
  const file = new File([toText(items)], name, { type: 'text/plain' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // 사용자가 공유 시트를 닫음
    }
  }
  const a = $('export-fallback');
  if (a.href) URL.revokeObjectURL(a.href);
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.textContent = `${name} 내려받기`;
  a.hidden = false;
  a.click();
});

// ---------- 설정 ----------

function renderRetention() {
  document.querySelectorAll('#retention button').forEach((b) => b.classList.toggle('on', Number(b.dataset.days) === retentionDays));
}

document.querySelectorAll('#retention button').forEach((b) =>
  b.addEventListener('click', async () => {
    const days = Number(b.dataset.days);
    if (days > 0) {
      const old = records.filter((r) => r.ts < Date.now() - days * DAY).length;
      if (old && !confirm(`${days}일보다 오래된 기록 ${old}건이 지금 삭제됩니다. 계속할까요?`)) return;
    }
    retentionDays = days;
    await db.setMeta('retentionDays', days);
    renderRetention();
    await applyRetention();
    await reload();
  }),
);

$('clear-all').addEventListener('click', async () => {
  if (!records.length) return;
  if (!confirm(`기록 ${records.length}건을 모두 삭제할까요? 되돌릴 수 없습니다.\n\n지금 시각 이전의 기록은 같은 파일을 다시 가져와도 들어오지 않습니다.`)) return;
  await db.clearAll();
  await db.setMeta('clearedAt', Date.now());
  $('import-status').textContent = '';
  await reload();
});

async function renderStorage() {
  const lastImport = await db.getMeta('lastImport', 0);
  let text = `저장된 기록 ${records.length}건`;
  if (lastImport) text += ` · 마지막 가져오기 ${formatTime(lastImport).slice(0, 16)}`;
  $('storage-info').textContent = text;
}

// ---------- 시작 ----------

(async () => {
  // 홈 화면 앱의 저장소가 정리되지 않도록 요청 (지원할 때만)
  navigator.storage?.persist?.().catch(() => {});
  retentionDays = await db.getMeta('retentionDays', 30);
  renderRetention();
  await applyRetention();
  await reload();
  setExportPreset(30);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
