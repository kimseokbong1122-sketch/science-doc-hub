'use strict';
/* ======================================================================
   공용 라이브러리: 유틸 · 상태 · 저장 · Claude 호출 · 글자 수 · zip
   ====================================================================== */
const SKILLS = __SKILLS_JSON__;
const PLAYER_TEMPLATE = __PLAYER_JSON__;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setPath = (o, p, v) => { const ks = p.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { a = a[ks[i]] ?? (a[ks[i]] = {}); } a[ks[ks.length - 1]] = v; };
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- 설정 / 프로젝트 ---------- */
const DEFAULT_SETTINGS = {
  geminiTpl: '{URL}\n이 동영상의 대본을 원본 유지해서 작성해 txt로 다운가능하게 해줘. 소제목과 시간 없이 원본 대본만 준비해준다. 소제목과 시간없이 {분}분량으로 대본을 작성해줘.',
  anthropicKey: '', model: 'claude-sonnet-5-5', transModel: 'claude-sonnet-5-5', effort: 'high', stageCfg: {}, defaultsV: 2, manual: true, manAuto: true, webSearch: true, maxSearches: 10, fallbacks: true,
  elKey: '', elVoice: 'YBRudLRm83BV5Mazcr42', elModel: 'eleven_v3',
  cpm: 350, sciTitleCount: 1, hashtagCount: 14, tagLimit: 500, tagMin: 60,
  sfxCollage: 'photorealistic cut-out subject with a thin black outline, isolated on a solid flat single-color background, studio lighting, crisp edges, no text, no watermark. NOT paper texture, NOT paper craft.',
  sfxComic: 'European graphic-novel comic illustration, ligne claire, clear black ink outlines, warm calm color palette, flat shading, detailed full-screen background, 16:9, no text, no letters, no watermark.',
  sfxBw: 'black-and-white archival-style card, vintage photographic portrait look, pure grayscale with film grain, plain neutral background, 16:9, no text, no letters, no watermark.',
  sfxVideo: 'photorealistic, cinematic natural lighting, realistic motion, 8 seconds, 16:9, no text, no subtitles, no watermark.'
};
const newProject = (name = '새 영상') => ({
  id: uid(), name, created: Date.now(),
  s1: { orig: '', draft: '', minutes: '', cpm: 350, mode: 'time', final: '', analysis: '', verify: '', sources: '', stats: null },
  s2: { input: '', review: '', final: '', sources: '', stats: null, auto: true, chN: 5, plain: '', chInfo: null },
  s3: { script: '', parsed: null, chunks: {}, planJson: '', plan: null, prompts: null, ttsMap: {}, timing: null, embedAudio: true },
  s4: { script: '', srt: '', sources: '', refTitles: '', keywords: '', pkg: null, desc: '', tags: '', koTitle: '', i18n: null },
  all: { autoApprove: true, doS3: true, doS4: true },
  run: { res: {}, done: {} },
  done: {}
});
const LS_S = 'sdh.settings.v1', LS_P = 'sdh.projects.v1', LS_C = 'sdh.current.v1';
const S = { settings: { ...DEFAULT_SETTINGS }, projects: {}, cur: null, usage: { usd: 0, calls: 0 }, narr: null };
function loadState() {
  try { Object.assign(S.settings, JSON.parse(localStorage.getItem(LS_S) || '{}')); } catch (e) { }
  if (!(S.settings.defaultsV >= 2)) { if (S.settings.model === 'claude-opus-5-5') S.settings.model = 'claude-sonnet-5-5'; S.settings.defaultsV = 2; } if (!S.settings.stageCfg || typeof S.settings.stageCfg !== 'object') S.settings.stageCfg = {};
  try { S.projects = JSON.parse(localStorage.getItem(LS_P) || '{}'); } catch (e) { S.projects = {}; }
  S.cur = localStorage.getItem(LS_C);
  if (!S.cur || !S.projects[S.cur]) { const p = newProject('첫 영상'); S.projects[p.id] = p; S.cur = p.id; }
  // 구버전 프로젝트에 새 필드 보강
  for (const id in S.projects) { const base = newProject(); const p = S.projects[id]; for (const k in base) { if (p[k] === undefined) p[k] = base[k]; else if (typeof base[k] === 'object' && base[k] && !Array.isArray(base[k])) { for (const kk in base[k]) if (p[k][kk] === undefined) p[k][kk] = base[k][kk]; } } }
}
let _saveT = null;
function saveSoon() { clearTimeout(_saveT); _saveT = setTimeout(saveNow, 400); }
function saveNow() {
  try { localStorage.setItem(LS_S, JSON.stringify(S.settings)); localStorage.setItem(LS_P, JSON.stringify(S.projects)); localStorage.setItem(LS_C, S.cur); }
  catch (e) { log('저장 공간이 부족합니다. 프로젝트 탭에서 JSON 백업 후 오래된 프로젝트를 삭제하세요.', 'e'); }
}
const P = () => S.projects[S.cur];

/* ---------- IndexedDB (내레이션 등 큰 데이터) ---------- */
let _db = null;
const idb = () => _db || (_db = new Promise((res, rej) => { const r = indexedDB.open('sdh-hub', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
async function idbSet(k, v) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
async function idbGet(k) { const db = await idb(); return new Promise(res => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); }); }
async function idbDel(k) { const db = await idb(); return new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; }); }

/* ---------- 로그 ---------- */
function log(msg, kind = '') {
  const b = $('#logbox'); const d = document.createElement('div'); if (kind) d.className = kind;
  d.textContent = new Date().toLocaleTimeString('ko-KR') + '  ' + msg; b.appendChild(d); b.scrollTop = b.scrollHeight;
  if (kind === 'e') b.classList.add('on');
  try { plog(msg, kind); } catch (e) { }
}

/* ---------- 글자 수 · 문장 ---------- */
const isHeading = l => /^\s*#\s*\d+\s*[.)]/.test(l);
const bodyOf = t => (t || '').replace(/\r/g, '').split('\n').filter(l => !isHeading(l)).join('\n');
/* 기준: 본문만, 공백 포함, 줄바꿈 제외 (len(text.strip().replace('\r','').replace('\n',''))) */
const countChars = t => bodyOf(t).trim().replace(/\n/g, '').length;
function cleanScript(t) {
  return (t || '').replace(/\r/g, '').replace(/^\s*```[a-z]*\s*$/gim, '').replace(/\*\*/g, '').split('\n')
    .filter(l => !/^\s*(제목|소제목|대본|최종 수정 대본)\s*[:：]/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function splitSentences(p) {
  const out = []; let cur = '';
  for (let i = 0; i < p.length; i++) {
    const c = p[i]; cur += c;
    if ('.?!…'.includes(c)) {
      const prev = p[i - 1] || '', next = p[i + 1] || '';
      if (c === '.' && /\d/.test(prev) && /\d/.test(next)) continue;
      let j = i + 1; while (j < p.length && /["'”’)\]」』.?!…]/.test(p[j])) { cur += p[j]; j++; }
      i = j - 1;
      if (j >= p.length || /\s/.test(p[j])) { out.push(cur.trim()); cur = ''; }
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function parseScript(t) {
  const lines = (t || '').replace(/\r/g, '').split('\n'); const sentences = [], chapters = []; let para = 0, buf = [];
  const flush = () => { if (!buf.length) return; para++; splitSentences(buf.join(' ').trim()).forEach(s => sentences.push({ i: sentences.length + 1, para, text: s })); buf = []; };
  for (const l of lines) {
    if (isHeading(l)) { flush(); const m = l.match(/^\s*#\s*(\d+)\s*[.)]\s*(.*)$/); chapters.push({ n: +m[1], title: m[2].trim(), sentence: sentences.length + 1 }); }
    else if (!l.trim()) flush(); else buf.push(l.trim());
  }
  flush(); return { sentences, chapters };
}
function estimateTiming(sentences, cpm) {
  const cps = (cpm || 350) / 60; let t = 0; const start = [], end = [];
  sentences.forEach((s, k) => { start.push(t); t += s.text.length / cps; end.push(t); t += (sentences[k + 1] && sentences[k + 1].para !== s.para) ? 0.7 : 0.25; });
  return { start, end, total: end[end.length - 1] || 0, source: 'estimated' };
}
/* 챕터 카드(2초) 시간 보정: 나레이션 시간 a → 최종 영상 시간 m */
const CH_GAP = 2.0;
function makeTimeMap(chapters, sentences, timing) {
  const N = sentences.length; const as = chapters.map(c => c.sentence > N ? timing.total : timing.start[Math.max(0, c.sentence - 1)]).sort((x, y) => x - y);
  return a => { let off = 0; for (const c of as) { if (c <= a + 1e-6) off += CH_GAP; else break; } return a + off; };
}
function fmtClock(sec) { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; }
function srtTime(s) { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = Math.floor(s % 60), ms = Math.min(999, Math.round((s - Math.floor(s)) * 1000)); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms).padStart(3, '0')}`; }
function parseSrt(txt) {
  const blocks = (txt || '').replace(/\r/g, '').trim().split(/\n\s*\n/); const cues = [];
  for (const b of blocks) { const L = b.split('\n'); let i = 0; if (/^\d+$/.test(L[0].trim())) i = 1; const m = (L[i] || '').match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)/); if (!m) continue;
    const t = (h, mi, s, ms) => (+h) * 3600 + (+mi) * 60 + (+s) + (+ms.padEnd(3, '0').slice(0, 3)) / 1000;
    cues.push({ n: cues.length + 1, a: t(m[1], m[2], m[3], m[4]), b: t(m[5], m[6], m[7], m[8]), tc: L[i].trim(), text: L.slice(i + 1).join('\n').trim() }); }
  return cues;
}
const srtString = cues => cues.map((c, k) => `${k + 1}\n${c.tc}\n${c.text}\n`).join('\n');

/* ---------- 구분자 파싱 ---------- */
function section(text, name) {
  const re = new RegExp('<<<' + name + '>>>([\\s\\S]*?)(?=<<<[A-Z_0-9]+>>>|$)'); const m = (text || '').match(re); return m ? m[1].trim() : '';
}
function parseJsonLoose(text) {
  let t = String(text || ''); const f = t.match(/```(?:json)?\s*([\s\S]*?)```/); if (f) t = f[1];
  const a = t.indexOf('{'), b = t.lastIndexOf('}'); const a2 = t.indexOf('['), b2 = t.lastIndexOf(']');
  let s = t; if (a >= 0 && b > a && (a2 < 0 || a < a2)) s = t.slice(a, b + 1); else if (a2 >= 0 && b2 > a2) s = t.slice(a2, b2 + 1);
  return JSON.parse(s);
}

/* ---------- Claude 호출 (브라우저 직접 · 스트리밍) ---------- */
const PRICES = { 'claude-opus-5-5': [4, 20], 'claude-fable-5-2': [8, 40], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
let ABORT = null;
function setBusy(on) { $('#btnAbort').style.display = on ? '' : 'none'; }
function addCost(model, u) { const pr = PRICES[model] || [4, 20]; S.usage.usd += (u.in * pr[0] + u.out * pr[1]) / 1e6; S.usage.calls++; $('#costInfo').textContent = `이번 세션 추정 비용 $${S.usage.usd.toFixed(2)} (호출 ${S.usage.calls}회)`; }

async function readStream(res, onText) {
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = ''; const blocks = []; const urls = new Set(); let stop = null, details = null; const usage = { in: 0, out: 0 };
  const addUrl = u => { if (u) urls.add(String(u).replace(/[#].*$/, '')); };
  const handle = ev => {
    switch (ev.type) {
      case 'message_start': usage.in = (ev.message.usage?.input_tokens || 0) + (ev.message.usage?.cache_creation_input_tokens || 0); break;
      case 'content_block_start': { const b = clone(ev.content_block); if (b.type === 'text') b.text = b.text || ''; if (b.type === 'server_tool_use') b._json = ''; if (Array.isArray(b.content)) b.content.forEach(x => addUrl(x.url)); blocks[ev.index] = b; break; }
      case 'content_block_delta': { const d = ev.delta, b = blocks[ev.index]; if (!b) break;
        if (d.type === 'text_delta') { b.text += d.text; onText && onText(d.text); }
        else if (d.type === 'input_json_delta') b._json = (b._json || '') + d.partial_json;
        else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking;
        else if (d.type === 'signature_delta') b.signature = (b.signature || '') + d.signature;
        else if (d.type === 'citations_delta') { (b.citations || (b.citations = [])).push(d.citation); addUrl(d.citation && d.citation.url); }
        break; }
      case 'content_block_stop': { const b = blocks[ev.index]; if (b && b._json !== undefined) { try { b.input = JSON.parse(b._json || '{}'); } catch (e) { } delete b._json; } break; }
      case 'message_delta': stop = ev.delta.stop_reason || stop; details = ev.delta.stop_details || details; usage.out = ev.usage?.output_tokens ?? usage.out; break;
      case 'error': throw new Error('스트림 오류: ' + (ev.error?.message || JSON.stringify(ev.error)));
    }
  };
  for (; ;) {
    const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n\n')) >= 0) { const raw = buf.slice(0, i); buf = buf.slice(i + 2); const line = raw.split('\n').find(l => l.startsWith('data:')); if (!line) continue; let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; } handle(ev); }
  }
  return { blocks: blocks.filter(Boolean), stop, details, usage, urls, text: blocks.filter(b => b && b.type === 'text').map(b => b.text).join('') };
}


/* ---------- 진행 현황 (화면 상단 고정) ---------- */
const PSTEPS = [['s1', '① 대본 작성'], ['rv', '② 1차 검수'], ['fx', '② 수정·확정'], ['ch', '② 챕터 나누기'], ['ck', '③ 자막 끊기'], ['pl', '③ 장면 설계·프롬프트'], ['s4', '④ 제목·설명·태그']];
const PROG = { ov: {}, cur: null, waiting: null, t0: {}, all0: 0, allOn: false, msg: '', allMsg: '', scope: null, depth: 0, log: [], logT0: Date.now() };
function plog(msg, kind = '') { PROG.log.push({ t: Date.now(), msg: String(msg), kind }); if (PROG.log.length > 80) PROG.log.shift(); progRender(); }
function progData(k) { try { const p = P(); return { s1: !!p.s1.final, rv: !!p.s2.review, fx: !!p.s2.final, ch: !!p.s2.chInfo, ck: Object.keys(p.s3.chunks || {}).length > 0, pl: !!p.s3.plan, s4: !!p.s4.pkg }[k]; } catch (e) { return false; } }
const progState = k => PROG.ov[k] || (progData(k) ? 'done' : 'idle');
function progSet(k, st) { if (st === 'done' || st === 'idle') delete PROG.ov[k]; else PROG.ov[k] = st; if (st === 'run') { PROG.cur = k; PROG.t0[k] = Date.now(); PROG.msg = ''; } progRender(); }
function withProg(k, fn, scope) {
  return async function (...a) {
    const top = PROG.depth === 0; PROG.depth++;
    if (top && !PROG.allOn) { PROG.scope = scope || [k]; PROG.log = []; PROG.logT0 = Date.now(); PROG.msg = ''; PROG.allMsg = ''; (scope || [k]).forEach(x => delete PROG.ov[x]); }
    if (k) { progSet(k, 'run'); plog(`▶ ${(PSTEPS.find(x => x[0] === k) || [0, k])[1]} 시작`, 'o'); }
    try { const r = await fn.apply(this, a); if (k) { progSet(k, 'done'); plog(`✅ ${(PSTEPS.find(x => x[0] === k) || [0, k])[1]} 끝 (${mmss(Date.now() - (PROG.t0[k] || Date.now()))})`, 'o'); } return r; }
    catch (e) { if (k) { progSet(k, 'err'); } PROG.msg = e.message || String(e); plog('❌ ' + PROG.msg, 'e'); throw e; }
    finally { PROG.depth--; }
  };
}
function progWait(on, title, n) { PROG.waiting = on ? { title, n } : null; const k = PROG.cur; if (k && (PROG.ov[k] === 'run' || PROG.ov[k] === 'wait')) PROG.ov[k] = on ? 'wait' : 'run'; progRender(); }
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function progHTML(full = true) {
  const show = PROG.allOn || PROG.allMsg || PROG.scope; const list = PROG.scope && !PROG.allOn ? PSTEPS.filter(x => PROG.scope.includes(x[0])) : PSTEPS;
  const states = list.map(([k, n]) => [k, n, progState(k)]); const done = states.filter(x => x[2] === 'done').length; const pct = states.length ? Math.round(done / states.length * 100) : 0;
  const ic = { done: '✅', run: '⏳', wait: '✋', err: '❌', pend: '○', idle: '○' }, tx = { done: '완료', run: '진행 중', wait: '내 차례', err: '오류', pend: '대기', idle: '' };
  const chips = states.map(([k, n, s]) => `<span class="pchip ${s}" title="${tx[s]}">${ic[s]} ${n}</span>`).join('<i class="parr">›</i>');
  const runK = Object.keys(PROG.ov).find(k => PROG.ov[k] === 'wait') || Object.keys(PROG.ov).find(k => PROG.ov[k] === 'run'); const errK = Object.keys(PROG.ov).find(k => PROG.ov[k] === 'err');
  const lab = k => (PSTEPS.find(x => x[0] === k) || [0, k])[1]; let line, cls = '';
  if (PROG.waiting) { line = `<b>✋ 지금 할 일</b> — 「${esc(PROG.waiting.title)}」 팝업에서 <b>프롬프트 복사</b> → claude.ai <b>새 대화</b>에 붙여넣기 → 답변 전체를 복사해 팝업에 붙여넣고 <b>적용</b> (이번이 ${PROG.waiting.n}번째 요청)`; cls = 'wait'; }
  else if (runK) { const last = PROG.log.length ? PROG.log[PROG.log.length - 1] : null; line = `<b>⏳ ${esc(lab(runK))}</b> 처리 중… ${mmss(Date.now() - (PROG.t0[runK] || Date.now()))} 경과${last ? ` · 방금: ${esc(last.msg.replace(/^[▶✅❌]\s*/, '').slice(0, 70))} (${mmss(Date.now() - last.t)} 전)` : ''}`; cls = 'run'; }
  else if (errK) { line = `<b>❌ ${esc(lab(errK))} 실패</b> — ${esc(PROG.msg || '로그를 확인하세요')}`; cls = 'err'; }
  else if (PROG.allMsg) { line = PROG.allMsg; cls = /^❌/.test(PROG.allMsg) ? 'err' : /^✋/.test(PROG.allMsg) ? 'wait' : 'done'; }
  else if (PROG.scope) { line = done === states.length ? '✅ 끝났어요' : '대기 중'; cls = 'done'; }
  else line = '대기 중 — <b>🚀 한큐</b> 탭에 자료를 넣고 단계별 복붙 목록을 따라가거나, 각 단계 버튼을 눌러요';
  const all = PROG.allOn ? ` · 한큐 전체 경과 ${mmss(Date.now() - PROG.all0)}` : '';
  const cnt = show ? ` · ${done}/${states.length} 단계 완료${all}` : '';
  const ent = PROG.log.slice(-8); const logh = full && ent.length ? `<div class="plog">${ent.map(e => `<div class="${e.kind}"><span>${mmss(e.t - PROG.logT0)}</span> ${esc(e.msg)}</div>`).join('')}</div>` : '';
  return `${show ? `<div class="pchips">${chips}</div><div class="pbar"><i style="width:${pct}%"></i></div>` : ''}<div class="pline ${cls}">${line}<span class="hint">${cnt}</span></div>${logh}`;
}
function progRender() { const el = document.getElementById('prog'); if (el) { el.innerHTML = progHTML(); const pl = el.querySelector('.plog'); if (pl) pl.scrollTop = pl.scrollHeight; } const m = document.getElementById('man-prog'); if (m) m.innerHTML = progHTML(false); }
setInterval(() => { try { progRender(); } catch (e) { } }, 1000);

/* ---------- 수동 모드: API를 부르지 않고 claude.ai 등 Claude 대화에 복사·붙여넣기 (크레딧 0원) ---------- */
const MAN_LABEL = { s1: '① 저작권 수정 · 대본 작성', s2: '② 최종 검수·수정', ch: '② 챕터 나누기', s3: '③ 영상 설계', s4: '④ 제목·설명·태그' };
let MAN_N = 0, MAN_OK_T = 0;
const msgText = c => typeof c === 'string' ? c : (c || []).map(b => (b && b.text) || '').join('');
function buildManualPrompt(o) {
  const ms = o.messages, multi = ms.length > 1;
  const conv = multi ? ms.map(m => (m.role === 'user' ? '[사용자]\n' : '[Claude의 이전 답변]\n') + msgText(m.content)).join('\n\n') : msgText(ms[0].content);
  return `아래 [지시문]을 따라 작업하세요.${o.search ? ' 웹 검색을 켜고 사실·수치·출처를 검색으로 확인하세요.' : ''}\n답은 지시문이 정한 출력 형식(<<<구분자>>>, JSON 등)을 정확히 지키고, 그 밖의 인사말·설명은 붙이지 마세요.${multi ? '\n[대화]의 마지막 [사용자] 메시지에 답하세요.' : ''}\n\n[지시문]\n${o.system}\n\n[${multi ? '대화' : '요청 내용'}]\n${conv}`;
}
function manualClaude(o) {
  return new Promise((resolve, reject) => {
    MAN_N++; const prompt = buildManualPrompt(o); const title = o.title || MAN_LABEL[o.stage] || (o.model ? '번역' : 'Claude 요청');
    const ov = document.createElement('div'); ov.id = 'man-modal'; ov.innerHTML = `<div class="man-box">
      <h3 style="margin:0 0 6px">✋ 수동 모드 · ${esc(title)} <span class="hint">(${MAN_N}번째 요청)</span></h3>
      <ol class="steps" style="margin:6px 0">
        <li>아래 <b>파란 버튼</b>을 누르면 프롬프트가 <b>복사</b>되고 <b>claude.ai 새 대화</b>가 새 탭으로 열려요.</li>
        <li>열린 탭의 입력칸에 <b>붙여넣기(Ctrl+V)</b> 하고 보내요${o.search ? ' (웹 검색 켜기 권장)' : ''}. (이미 채워져 있으면 그냥 보내요)</li>
        <li>답변이 끝나면 답변 아래 <b>복사 버튼</b>을 누르고, 이 탭으로 돌아와 <b>"📋 복사한 답변 붙여넣기"</b> → <b>적용</b>.</li>
      </ol>
      <div class="btns"><button class="b pri" id="man-open">🚀 복사하고 claude.ai 새 대화 열기</button><button class="b" id="man-copy">프롬프트 복사만</button><span class="hint" id="man-info">${prompt.length.toLocaleString()}자</span></div>
      <details><summary class="hint">프롬프트 미리보기</summary><textarea readonly id="man-prompt" style="min-height:140px"></textarea></details>
      <div class="btns" style="margin-top:8px"><label class="f" style="margin:0">Claude의 답변 (전체 붙여넣기)</label><button class="b" id="man-paste">📋 복사한 답변 붙여넣기</button></div>
      <textarea id="man-ans" style="min-height:200px" placeholder="여기에 붙여넣으세요"></textarea>
      <div class="btns"><button class="b pri" id="man-ok" disabled>적용</button>${o.skippable ? '<button class="b" id="man-skip">이 보정은 건너뛰기</button>' : ''}<button class="b" id="man-cancel" style="color:var(--er)">중단</button></div></div>`;
    ov.querySelector('.man-box').insertAdjacentHTML('afterbegin', '<div id="man-prog" class="prog-in"></div>'); document.body.appendChild(ov); progWait(true, title, MAN_N); log(`수동 모드: 「${title}」 프롬프트 ${prompt.length.toLocaleString()}자를 만들었어요 → 팝업에서 복사·붙여넣기를 기다리는 중 (${MAN_N}번째 요청)`); const q = s => ov.querySelector(s); q('#man-prompt').value = prompt; const ans = q('#man-ans');
    const close = () => { ov.remove(); progWait(false); if (ov._vis) document.removeEventListener('visibilitychange', ov._vis); };
    q('#man-copy').onclick = async () => { await copyText(prompt); q('#man-info').textContent = '✓ 복사했어요 — claude.ai에 붙여넣으세요'; };
    const doOpen = async (auto) => {
      await copyText(prompt); const enc = encodeURIComponent(prompt); const url = enc.length < 5500 ? 'https://claude.ai/new?q=' + enc : 'https://claude.ai/new';
      const w = window.open(url, '_blank'); try { if (w) w.opener = null; } catch (e) { }
      log(`${auto ? '자동으로 ' : ''}claude.ai 새 대화를 열었어요 — 프롬프트는 클립보드에 복사됨(입력칸이 비어 있으면 Ctrl+V)`);
      q('#man-info').textContent = w === null ? '✓ 복사 완료 · 탭이 차단됐을 수 있어요 — 안 열렸다면 claude.ai를 직접 열어 Ctrl+V 하세요.' : '✓ 복사 완료 · claude.ai 새 탭이 열렸어요. 입력칸이 비어 있으면 Ctrl+V로 붙여넣고 보내세요.';
    };
    q('#man-open').onclick = () => doOpen(false);
    q('#man-paste').onclick = async () => {
      try { const t = await navigator.clipboard.readText(); if (!t.trim()) throw new Error('empty'); ans.value = t; ans.oninput(); q('#man-info').textContent = `✓ 클립보드에서 ${t.length.toLocaleString()}자를 붙여넣었어요 — 내용을 확인하고 「적용」을 누르세요`; }
      catch (e) { q('#man-info').textContent = '클립보드를 읽지 못했어요 — 아래 칸을 클릭하고 Ctrl+V로 붙여넣어 주세요.'; ans.focus(); }
    };
    const onVis = () => { if (document.visibilityState === 'visible' && !ans.value.trim() && document.body.contains(ov)) { q('#man-info').textContent = '돌아오셨네요! 답변을 복사했다면 「📋 복사한 답변 붙여넣기」를 눌러 주세요'; } };
    document.addEventListener('visibilitychange', onVis); ov._vis = onVis;
    ans.oninput = () => { q('#man-ok').disabled = !ans.value.trim(); };
    q('#man-ok').onclick = () => { const text = ans.value.trim(); MAN_OK_T = Date.now(); close(); o.onText && o.onText(text, text); log(`답변 ${text.length.toLocaleString()}자를 받았어요 → 앱이 결과를 분석·저장하는 중`, 'o'); resolve({ text, urls: new Set(), usage: { in: 0, out: 0 }, truncated: false }); };
    const sk = q('#man-skip'); if (sk) sk.onclick = () => { close(); reject(Object.assign(new Error('보정을 건너뛰었습니다.'), { manualSkip: true })); };
    q('#man-cancel').onclick = () => { close(); reject(new Error('수동 입력을 중단했습니다.')); };
    q('#man-open').focus();
    // 자동 열기: 직전 「적용」 클릭 직후(브라우저가 팝업을 허용하는 시간)에 다음 요청이 뜨면 복사+새 대화 열기를 자동으로 한다
    if (S.settings.manAuto !== false && navigator.userActivation && navigator.userActivation.isActive) doOpen(true).catch(() => { });
    else if (S.settings.manAuto !== false) q('#man-info').textContent = '위의 파란 버튼을 눌러 주세요 (자동 열기는 방금 버튼을 누른 직후에만 가능해요)';
  });
}
async function claude(o) {
  const st = S.settings; if (st.manual) return manualClaude(o); if (!st.anthropicKey) throw new Error('설정 탭에서 Anthropic API 키를 먼저 입력하세요.');
  const sc = (st.stageCfg && st.stageCfg[o.stage]) || {}; const model = o.model || sc.model || st.model; const useSearch = !!(o.search && st.webSearch);
  const canFb = st.fallbacks && /^claude-(fable|opus-5|sonnet-5-5)/.test(model);
  const variants = []; const add = (fb, stp) => { if (!variants.some(v => v.fb === fb && v.stp === stp)) variants.push({ fb, stp }); };
  const newT = useSearch ? 'web_search_20260318' : null, oldT = useSearch ? 'web_search_20250305' : null;
  add(canFb, newT); add(false, newT); add(false, oldT);
  ABORT = new AbortController(); setBusy(true);
  let messages = o.messages.map(m => ({ ...m })), acc = '', urls = new Set(), usageT = { in: 0, out: 0 }, firstErr = null, lastErr = null;
  const t0 = Date.now(); const tick = o.onTick ? setInterval(() => o.onTick(Math.round((Date.now() - t0) / 1000)), 1000) : null;
  try {
    for (const v of variants) {
      try {
        for (let hop = 0; hop < 6; hop++) {
          const body = { model, max_tokens: o.maxTokens || 64000, stream: true, system: o.system, messages, thinking: { type: 'adaptive' }, output_config: { effort: sc.effort || o.effort || st.effort } };
          if (v.stp) body.tools = [{ type: v.stp, name: 'web_search', max_uses: st.maxSearches || 8 }];
          const headers = { 'content-type': 'application/json', 'x-api-key': st.anthropicKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
          if (v.fb) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
          if (hop === 0) log(`Claude(${model}) 요청 전송 — 노력 ${sc.effort || o.effort || st.effort}${v.stp ? ' · 웹 검색 사용' : ''}${v.fb ? ' · 대체모델 허용' : ''}`);
          const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body), signal: ABORT.signal });
          if (!res.ok) { let m = await res.text(); try { m = JSON.parse(m).error.message; } catch (e) { } const e = new Error(`Claude API ${res.status}: ${m}`); e.status = res.status; throw e; }
          let first = true; const r = await readStream(res, t => { if (first) { first = false; log(`응답 수신 시작 (${Math.round((Date.now() - t0) / 1000)}초 만에 첫 글자)`); } acc += t; o.onText && o.onText(t, acc); });
          usageT.in += r.usage.in; usageT.out += r.usage.out; r.urls.forEach(u => urls.add(u));
          if (r.stop === 'refusal') throw Object.assign(new Error('모델이 이 요청을 거부했습니다' + (r.details?.category ? ` (분류: ${r.details.category})` : '') + '. 설정에서 모델을 바꿔 다시 시도해 보세요.'), { fatal: true });
          if (r.stop === 'pause_turn') { messages = [...messages, { role: 'assistant', content: r.blocks }]; continue; }
          addCost(model, usageT);
          if (r.stop === 'max_tokens') log('⚠ 출력이 최대 길이에서 잘렸습니다. 결과를 확인하세요.', 'e');
          log(`Claude ${model} 완료 · 입력 ${usageT.in.toLocaleString()} / 출력 ${usageT.out.toLocaleString()} 토큰 · ${Math.round((Date.now() - t0) / 1000)}초`, 'o');
          return { text: acc, urls, usage: usageT, truncated: r.stop === 'max_tokens' };
        }
        throw new Error('검색 중단(pause_turn)이 반복되었습니다.');
      } catch (e) {
        if (e.name === 'AbortError') throw new Error('사용자가 중단했습니다.');
        if (e.fatal || e.status !== 400) throw e;
        firstErr = firstErr || e; lastErr = e; log(`요청 방식 조정 후 재시도: ${e.message.slice(0, 160)}`, 'e'); acc = '';
      }
    }
    throw firstErr || lastErr;
  } finally { if (tick) clearInterval(tick); setBusy(false); }
}
$('#btnAbort')?.addEventListener('click', () => ABORT && ABORT.abort());

/* ---------- 마크다운(최소) ---------- */
function md(t) {
  const lines = String(t || '').replace(/\r/g, '').split('\n'); let out = '', i = 0;
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      const hd = l.trim().replace(/^\||\|$/g, '').split('|').map(x => x.trim()); i += 2; let rows = '';
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows += '<tr>' + lines[i].trim().replace(/^\||\|$/g, '').split('|').map(x => `<td>${inline(x.trim())}</td>`).join('') + '</tr>'; i++; }
      out += `<table><tr>${hd.map(h => `<th>${inline(h)}</th>`).join('')}</tr>${rows}</table>`; continue;
    }
    if (/^#{1,4}\s/.test(l)) { out += `<h4>${inline(l.replace(/^#{1,4}\s*/, ''))}</h4>`; i++; continue; }
    out += inline(l) + '\n'; i++;
  }
  return out;
}

/* ---------- 파일 · 클립보드 · zip ---------- */
function download(name, data, type = 'text/plain;charset=utf-8') {
  const blob = data instanceof Blob ? data : new Blob([data], { type }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } }
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function makeZip(files) { // files: [{name, data(string|Uint8Array)}] — 무압축(store) zip, UTF-8 파일명
  const enc = new TextEncoder(); const parts = [], central = []; let off = 0;
  const now = new Date(); const dt = ((now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate()) & 0xFFFF, tm = (now.getHours() << 11 | now.getMinutes() << 5 | (now.getSeconds() >> 1)) & 0xFFFF;
  for (const f of files) {
    const nm = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, tm, true); h.setUint16(12, dt, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, tm, true); c.setUint16(14, dt, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + data.length;
  }
  let csz = 0; central.forEach(p => csz += p.length);
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csz, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
