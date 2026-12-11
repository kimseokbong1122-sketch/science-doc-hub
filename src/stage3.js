/* ======================================================================
   ③ 과학피드 스크립트 분석 → 프롬프트 TXT → 내레이션 → 플레이어 HTML
   ====================================================================== */
const hasHangul = s => /[가-힣]/.test(s);
const normWs = s => String(s || '').replace(/\s+/g, '');

function s3Parsed() { const s = P().s3; if (!s.script.trim()) throw new Error('3-1 대본이 비어 있습니다.'); s.parsed = parseScript(s.script); if (!s.parsed.sentences.length) throw new Error('문장을 찾지 못했습니다.'); return s.parsed; }
function renderParseInfo() {
  const s = P().s3; if (!s.parsed) { $('#s3-parseinfo').textContent = ''; return; }
  const n = s.parsed.sentences.length, e = estimateTiming(s.parsed.sentences, +P().s1.cpm || S.settings.cpm);
  $('#s3-parseinfo').innerHTML = `문장 ${n}개 · 단락 ${s.parsed.sentences[n - 1].para}개 · 챕터 카드 ${s.parsed.chapters.length}개 · 본문 ${countChars(s.script).toLocaleString()}자 · 추정 낭독 ${fmtClock(e.total)}`;
}

/* ---------- 3-2 자막 끊기 ---------- */
function autoChunks(text) { // 폴백: 공백 기준으로 12~18자 덩어리
  const words = text.split(/\s+/); const out = []; let cur = '';
  for (const w of words) { if (cur && (cur + ' ' + w).length > 16) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
  if (cur) out.push(cur); return out;
}
const dropPunct = s => s.replace(/(?<!\d)[.,]|[.,](?!\d)/g, '');
const stripPunct = s => s.replace(/[.,?!…“”"'’‘]/g, '').replace(/\s+/g, '');
async function runChunks() {
  const parsed = s3Parsed(); const s3 = P().s3;
  log(`③ 자막 끊기 준비 — ${parsed.sentences.length}문장`);
  const lv = makeLive('#s3-live', '3-2 자막 끊기');
  const list = parsed.sentences.map(x => `S${x.i}: ${x.text}`).join('\n');
  const sys = `당신은 방송 자막 편집자입니다. 각 문장을 화면에 한 번에 한 조각씩 보여 줄 '의미 단위' 조각으로 나눕니다.
규칙:
- 한 조각은 대체로 6~18자. 구(句)·절의 의미가 끊기지 않는 곳에서만 자릅니다(조사·어미 앞에서 자르지 말 것. 예: "질병과 풍기 | 문란의"는 틀림).
- 마침표와 쉼표는 모두 지웁니다. 물음표는 남기고, 숫자의 천 단위 쉼표(1,044)와 소수점은 그대로 둡니다.
- 글자를 바꾸거나 빼거나 더하지 마세요. 오직 조각 사이에 ' | '를 넣어 나누기만 합니다.
- 출력은 입력과 같은 줄 수로, 각 줄 형식은 정확히 "S번호: 조각1 | 조각2 | 조각3". 다른 설명은 쓰지 마세요.`;
  let r; try { r = await claude({ stage: 's3', system: sys, messages: [{ role: 'user', content: list }], search: false, effort: 'low', onText: lv.onText, onTick: lv.onTick }); } catch (e) { lv.fail(e); throw e; }
  log(`③ 자막 조각 답변 ${r.text.split('\n').filter(x => x.trim()).length}줄 받음 → 원문과 글자 대조 중`);
  const got = {}; r.text.split('\n').forEach(l => { const m = l.match(/^\s*S(\d+)\s*:\s*(.+)$/); if (m) got[+m[1]] = m[2].split('|').map(x => x.trim()).filter(Boolean); });
  let bad = 0; s3.chunks = {};
  for (const x of parsed.sentences) {
    const c = got[x.i];
    if (c && stripPunct(c.join('')) === stripPunct(x.text)) s3.chunks[x.i] = c; else { bad++; s3.chunks[x.i] = autoChunks(dropPunct(x.text)); }
  }
  lv.done(`✓ 자막 끊기 완료 — ${parsed.sentences.length}문장${bad ? ` (원문과 글자가 달라 자동 분할로 대체: ${bad}문장)` : ''}`); saveNow(); renderChunks();
}
function renderChunks() {
  const s3 = P().s3; const box = $('#s3-chunkview'); if (!s3.parsed || !Object.keys(s3.chunks || {}).length) { box.style.display = 'none'; return; }
  box.style.display = ''; box.innerHTML = `<table class="stat">${s3.parsed.sentences.slice(0, 400).map(x => `<tr><td style="width:46px">S${x.i}</td><td>${(s3.chunks[x.i] || []).map(esc).join(' <span class="hint">|</span> ')}</td></tr>`).join('')}</table>`;
  $('#s3-chunkinfo').textContent = `${Object.keys(s3.chunks).length}문장 끊기 완료`;
}

/* ---------- 3-3 장면 설계 ---------- */
const PLAN_SYS = `당신은 과학 다큐멘터리 영상 연출가입니다. 대본(문장마다 [S번호])을 읽고 '하이브리드 다큐 시각 제작' 설계를 JSON 하나(\`\`\`json 코드블록)로만 출력합니다.

[연출 원칙]
1. 슬라이드쇼 금지. 장면마다 다음을 섞습니다: 만화풍 전체화면 배경(image, variant comic), 옛 인물·시대 소개용 흑백 카드(image, variant bw), 움직임이 중요한 순간의 실사 AI 영상(video), 실제 사료·과학 자료(real), 종이 콜라주 스티커(stickers), 2D 인포그래픽(layer kind "2d" + els).
2. 비율 참고(대본에 맞게 조정): 만화풍 배경 장면 55~60%, 2D 인포그래픽 25~30%, 영상 6~7%, 실자료 6~8%. 콜라주는 별도 오버레이.
3. 문장마다 이미지를 새로 만들지 않습니다. 핵심 이미지 하나를 여러 장면에서 같은 n으로 재사용하고 cam만 바꿉니다(zoom-in, zoom-out, pan-left, pan-right, pan-up, pan-down, still). 재사용할 때마다 새 정보(스티커·요소)를 얹습니다.
4. 영상(video)은 물·불·증기·파도·폭풍·동물의 사냥/이동·사람의 작업처럼 실제 움직임이 중요한 곳에만. 8초 클립 기준. 해부·행동은 정확하게.
5. 실자료(real)는 역사 사진·옛 지도·박물관 소장품·논문 도표·NASA/USGS·위성사진처럼 실제로 존재하는 자료를 가리킵니다. AI 이미지를 실제 사료처럼 내세우지 않습니다. search에 검색 키워드, caption에 중립적 설명만 쓰고 출처 표기는 제작자가 직접 합니다.
6. 2D 장면(layer kind "2d")은 어두운 한지 배경 위에 els(요소)로 구성합니다. 이 영상에서 이미 쓴 구성(요소 종류·배치·순서)을 다시 쓰지 말고, 장면마다 다른 구도로 새로 짭니다. tone(0~7)도 장면마다 바꿉니다.
7. 지도는 점 마커만 찍지 말고 region(구역)과 route(경로)로 대본의 범위·이동을 보여 줍니다.
8. 어떤 그래픽도 그 단어가 말해지기 전에 나오면 안 됩니다. 모든 stickers/els에 at(그 장면 문장 안에 실제로 있는 단어·구절, 글자까지 똑같이)을 넣어 그 말이 나올 때 등장시킵니다.
9. 논문·DOI·수치를 지어내지 않습니다. 숫자·단위는 대본에 나온 것만 씁니다.
10. 노란/빨간 하이라이트 원(ring)은 쓰지 않습니다.
11. 3~5초마다 화면에 변화가 생기도록 한 장면 안에서 요소의 at을 다르게 해 시간차로 등장시킵니다. 화면 전체를 한꺼번에 움직이지 않습니다.
12. 좌표는 0~1 비율이며 x는 가로, y는 세로, 요소의 중심 기준입니다. 안전영역 x 0.08~0.92, y 0.10~0.74(아래쪽은 자막 자리). 요소끼리 겹치지 않게 배치합니다.
13. 이 영상만의 색(identity)과 분위기(concept)를 정합니다. 이전 영상의 디자인을 그대로 쓰지 않습니다.

[JSON 스키마]
{"concept":"시각 컨셉 2~3문장","identity":{"paper":"#hex","ink":"#hex","accent":"#hex","accent2":"#hex","dark":"#hex"},
 "assets":{
  "images":[{"n":1,"variant":"comic","prompt":"English"},{"n":2,"variant":"bw","prompt":"English"}],
  "videos":[{"n":1,"prompt":"English, one 8-second shot: first frame, subject motion, camera motion, environment, speed"}],
  "collages":[{"n":1,"name":"한글 이름","prompt":"English, a single photoreal cut-out subject"}]},
 "scenes":[
  {"from":1,"to":3,"layer":{"kind":"image","n":1,"cam":"zoom-in"},"stickers":[{"n":1,"at":"구절","x":0.75,"y":0.55,"w":0.24,"rot":-3}],"els":[{"t":"label","text":"짧은 문구","at":"구절","x":0.3,"y":0.2,"w":0.3,"rot":-2}]},
  {"from":4,"to":6,"layer":{"kind":"2d","tone":3},"els":[ ... ]},
  {"from":7,"to":7,"layer":{"kind":"video","n":1}},
  {"from":8,"to":9,"layer":{"kind":"real","n":1,"caption":"중립적 설명","search":"검색 키워드"}}]}

[els 종류와 필드]
- label {text, at, x, y, w, rot}                 노란 라벨 박스(짧은 문구)
- title {text, at, x, y, w}                      큰 제목 글자
- card {title, body, at, x, y, w, h}             크림색 카드(설명)
- counter {to, from, unit, label, at, x, y, w}   숫자가 올라가는 카운터(대본에 있는 숫자만)
- bars {items:[{name,v}], unit, at, x, y, w, h}  막대 비교(대본에 있는 숫자만)
- arrow {x, y, x2, y2, label, at}                화살표(시작→끝 좌표)
- flow {steps:[...], dir:"row"|"col", at, x, y, w, h}  단계 흐름
- timeline {points:[{label,sub}], at, x, y, w}   연표
- region {label, at, x, y, rx, ry, seed}         구역(손으로 그린 듯한 영역)
- route {points:[{x,y,label}], at}               이동 경로

[규칙]
- scenes는 S1부터 마지막 문장까지 빠짐없이, 겹침 없이 연속입니다(from은 이전 장면의 to+1). 한 장면은 보통 1~4문장.
- 챕터 카드는 대본에 '### CHAPTER' 로 표시된 것을 앱이 만들므로 따로 만들지 않습니다.
- 프롬프트는 영어. 이미지 안에 글자를 넣지 않습니다(글자는 편집에서). 콜라주는 실사 누끼 한 피사체, 흑백 카드는 옛 인물·시대 소개 전용, 나머지 이미지는 만화풍 전체화면 배경. 스타일 꼬리말은 앱이 붙이니 쓰지 말고, "(등장 단어: …)" 같은 주석도 쓰지 않습니다.
- 모든 자산은 실제로 어떤 장면에서 쓰여야 합니다. 쓰지 않을 자산은 만들지 마세요.`;

function numberedScript(parsed) {
  const out = []; let lastPara = 0; const chAt = {}; parsed.chapters.forEach(c => { (chAt[c.sentence] = chAt[c.sentence] || []).push(c); });
  for (const s of parsed.sentences) {
    (chAt[s.i] || []).forEach(c => out.push(`### CHAPTER ${c.n}: ${c.title}`));
    if (s.para !== lastPara && lastPara) out.push(''); lastPara = s.para; out.push(`[S${s.i}] ${s.text}`);
  }
  return out.join('\n');
}
const KNOWN_EL = ['label', 'title', 'card', 'counter', 'bars', 'arrow', 'flow', 'timeline', 'region', 'route'];
function normalizePlan(raw, parsed) {
  const N = parsed.sentences.length, warns = []; const text = parsed.sentences.map(s => s.text); const digits = text.join(' ').replace(/[,\s]/g, '');
  const plan = { concept: raw.concept || '', identity: { paper: '#ead9b8', ink: '#1c1a17', accent: '#c8451d', accent2: '#f0c030', dark: '#17130f', ...(raw.identity || {}) }, assets: { images: [], videos: [], collages: [] }, scenes: [] };
  for (const k of ['images', 'videos', 'collages']) plan.assets[k] = ((raw.assets || {})[k] || []).filter(a => a && Number.isFinite(+a.n)).map(a => ({ ...a, n: +a.n, prompt: String(a.prompt || '').replace(/\s+/g, ' ').trim() }));
  const has = (k, n) => plan.assets[k].some(a => a.n === n); const imgVar = Object.fromEntries(plan.assets.images.map(a => [a.n, a.variant === 'bw' ? 'bw' : 'comic']));
  let sc = (raw.scenes || []).filter(s => s && s.layer && Number.isFinite(+s.from)).map(s => ({ from: +s.from, to: +s.to, layer: { ...s.layer }, stickers: Array.isArray(s.stickers) ? s.stickers : [], els: Array.isArray(s.els) ? s.els : [] })).sort((a, b) => a.from - b.from);
  const fixed = []; let next = 1;
  for (const s of sc) {
    if (s.from > next) { if (fixed.length) { fixed[fixed.length - 1].to = s.from - 1; warns.push(`S${next}~S${s.from - 1} 빈 구간: 앞 장면을 연장했습니다`); } else s.from = 1; } else if (s.from < next) s.from = next;
    if (!(s.to >= s.from)) s.to = s.from; s.to = Math.min(s.to, N); if (s.from > N) break; fixed.push(s); next = s.to + 1; if (next > N) break;
  }
  if (next <= N) { if (fixed.length) { fixed[fixed.length - 1].to = N; warns.push(`S${next}~S${N} 빈 구간: 마지막 장면을 연장했습니다`); } else fixed.push({ from: 1, to: N, layer: { kind: 'image', n: 1 }, stickers: [], els: [] }); }
  let realSeq = 1;
  fixed.forEach((s, k) => {
    const L = s.layer; const kind = ['image', 'video', 'real', '2d'].includes(L.kind) ? L.kind : '2d'; L.kind = kind;
    if (kind === 'image') { L.n = +L.n; if (!has('images', L.n)) { warns.push(`장면${k + 1}: 없는 이미지${L.n} → 2D로 대체`); L.kind = '2d'; L.tone = k % 8; } else { L.variant = imgVar[L.n]; L.cam = L.cam || 'zoom-in'; } }
    else if (kind === 'video') { L.n = +L.n; if (!has('videos', L.n)) { warns.push(`장면${k + 1}: 없는 영상${L.n} → 2D로 대체`); L.kind = '2d'; L.tone = k % 8; } }
    else if (kind === 'real') { L.n = Number.isFinite(+L.n) ? +L.n : realSeq++; }
    else { L.tone = Number.isFinite(+L.tone) ? +L.tone : k % 8; }
    s.stickers = s.stickers.filter(x => { if (!has('collages', +x.n)) { warns.push(`장면${k + 1}: 없는 콜라주${x.n} 제거`); return false; } x.n = +x.n; return true; });
    s.els = s.els.filter(e => e && KNOWN_EL.includes(e.t));
    const sent = []; for (let i = s.from; i <= s.to; i++) sent.push(normWs(text[i - 1]));
    [...s.stickers, ...s.els].forEach(e => { if (e.at && !sent.some(t => t.includes(normWs(e.at)))) { warns.push(`장면${k + 1}: at "${e.at}"이(가) 해당 문장에 없어 장면 시작 시점으로 처리`); delete e.at; } });
    s.els.forEach(e => { const nums = e.t === 'counter' ? [e.to] : e.t === 'bars' ? (e.items || []).map(i => i.v) : []; nums.forEach(v => { if (v != null && !digits.includes(String(v).replace(/,/g, '')) && Math.abs(+v) > 1) warns.push(`장면${k + 1}: 숫자 ${v}이(가) 대본에 없습니다 — 확인 필요`); }); });
  });
  plan.scenes = fixed;
  const used = { images: new Set(), videos: new Set(), collages: new Set() };
  fixed.forEach(s => { if (s.layer.kind === 'image') used.images.add(s.layer.n); if (s.layer.kind === 'video') used.videos.add(s.layer.n); s.stickers.forEach(x => used.collages.add(x.n)); });
  for (const k of ['images', 'videos', 'collages']) { const un = plan.assets[k].filter(a => !used[k].has(a.n)).map(a => a.n); if (un.length) warns.push(`쓰이지 않는 ${k}: ${un.join(', ')} (프롬프트에서 제외하려면 JSON에서 삭제)`); }
  return { plan, warns };
}
async function runPlan() {
  const parsed = s3Parsed(); const s3 = P().s3; log(`③ 장면 설계 준비 — ${parsed.sentences.length}문장 (시간이 가장 오래 걸리는 단계예요)`); const lv = makeLive('#s3-live', '3-3 장면 설계 (문장 ' + parsed.sentences.length + '개)');
  let r; try { r = await claude({ stage: 's3', system: PLAN_SYS, messages: [{ role: 'user', content: `[대본]\n${numberedScript(parsed)}` }], search: false, onText: lv.onText, onTick: lv.onTick }); } catch (e) { lv.fail(e); throw e; }
  let raw; try { raw = parseJsonLoose(r.text); } catch (e) { lv.fail(e); throw new Error('설계 JSON을 해석하지 못했습니다. 다시 실행해 주세요. (' + e.message + ')'); }
  log('③ 설계 JSON 해석 완료 → 장면 연속성·자산 참조·등장 단어(at) 검증 중');
  const { plan, warns } = normalizePlan(raw, parsed); plan.warns = warns; s3.plan = plan; s3.planJson = JSON.stringify(plan, null, 1);
  log(`③ 검증 끝: 장면 ${plan.scenes.length}개 · 확인할 항목 ${warns.length}건 → 프롬프트 TXT 만드는 중`);
  lv.done(`✓ 장면 ${plan.scenes.length}개 설계${warns.length ? ` · 확인할 항목 ${warns.length}건` : ''}`); saveNow(); renderPlan(); buildPrompts();
}
function renderPlan() {
  const pl = P().s3.plan; const box = $('#s3-planinfo'); $('textarea[data-bind="p.s3.planJson"]').value = P().s3.planJson || '';
  if (!pl) { box.innerHTML = ''; return; }
  const cnt = {}; pl.scenes.forEach(s => { const k = s.layer.kind === 'image' ? (s.layer.variant === 'bw' ? '흑백 카드' : '만화풍 배경') : s.layer.kind === 'video' ? '실사 영상' : s.layer.kind === 'real' ? '실자료' : '2D 인포그래픽'; cnt[k] = (cnt[k] || 0) + 1; });
  const tot = pl.scenes.length;
  box.innerHTML = `<div class="hint" style="margin:8px 0">${esc(pl.concept)}</div>
  <table class="stat"><tr><th>구성</th>${Object.keys(cnt).map(k => `<th>${k}</th>`).join('')}<th>콜라주 스티커</th></tr><tr><td>${tot}장면</td>${Object.keys(cnt).map(k => `<td>${cnt[k]} (${(cnt[k] / tot * 100).toFixed(0)}%)</td>`).join('')}<td>${pl.scenes.reduce((a, s) => a + s.stickers.length, 0)}개</td></tr></table>
  <div>자산: 이미지 ${pl.assets.images.length} · 영상 ${pl.assets.videos.length} · 콜라주 ${pl.assets.collages.length} · 실자료 ${pl.scenes.filter(s => s.layer.kind === 'real').length}</div>
  ${(pl.warns || []).length ? `<div class="warn"><b>확인할 항목</b><br>${pl.warns.slice(0, 40).map(esc).join('<br>')}</div>` : '<div class="good">검증 통과 — 장면 연속성·참조·at(등장 단어) 모두 정상</div>'}
  ${pl.scenes.filter(s => s.layer.kind === 'real').map(s => `<div class="hint">실자료 자료${s.layer.n}: ${esc(s.layer.caption || '')} — 검색 키워드 <b>${esc(s.layer.search || '')}</b> (라이선스·출처 확인 후 사용)</div>`).join('')}`;
}
function applyPlanJson() {
  const s3 = P().s3; const parsed = s3.parsed || s3Parsed(); const raw = JSON.parse($('textarea[data-bind="p.s3.planJson"]').value);
  const { plan, warns } = normalizePlan(raw, parsed); plan.warns = warns; s3.plan = plan; s3.planJson = JSON.stringify(plan, null, 1); saveNow(); renderPlan(); buildPrompts();
}

/* ---------- 3-4 프롬프트 TXT ---------- */
function buildPrompts() {
  const pl = P().s3.plan; if (!pl) return null; const st = S.settings;
  const mk = (label, items, sufFn) => items.slice().sort((a, b) => a.n - b.n).map(a => `[${label}${a.n}]\n${(a.prompt + ' ' + sufFn(a)).replace(/\s+/g, ' ').trim()}\n`).join('\n');
  const prompts = { collage: mk('콜라주', pl.assets.collages, () => st.sfxCollage), image: mk('이미지', pl.assets.images, a => a.variant === 'bw' ? st.sfxBw : st.sfxComic), video: mk('영상', pl.assets.videos, () => st.sfxVideo) };
  const hangul = [...pl.assets.collages, ...pl.assets.images, ...pl.assets.videos].filter(a => hasHangul(a.prompt)).length;
  P().s3.prompts = prompts; saveSoon();
  $('#s3-promptinfo').innerHTML = `콜라주 ${pl.assets.collages.length} · 이미지 ${pl.assets.images.length}(흑백 카드 ${pl.assets.images.filter(a => a.variant === 'bw').length}) · 영상 ${pl.assets.videos.length}` + (hangul ? ` <span class="tag wa">한글이 섞인 프롬프트 ${hangul}개 — 영어로 고쳐 주세요(설계 JSON)</span>` : ' <span class="tag ok">영문 확인</span>');
  $('#s3-promptview').textContent = `# collage_prompts.txt\n${prompts.collage}\n# image_prompts.txt\n${prompts.image}\n# video_prompts.txt\n${prompts.video}`;
  return prompts;
}

/* ---------- 3-5 내레이션 ---------- */
const NARR_PAD = 0.4, TTS_LIMIT = 4500;
function ttsText(i, s3) { return (s3.ttsMap && s3.ttsMap[i]) || s3.parsed.sentences[i - 1].text; }
function buildTtsChunks(s3) {
  const sents = s3.parsed.sentences; const paras = []; sents.forEach(s => { (paras[s.para] = paras[s.para] || []).push(s); });
  const chunks = []; let cur = null;
  const open = () => cur = { text: '', items: [] };
  const push = () => { if (cur && cur.items.length) chunks.push(cur); cur = null; };
  paras.filter(Boolean).forEach(ps => {
    const ptxt = ps.map(s => ttsText(s.i, s3)).join(' ');
    if (cur && cur.text.length + ptxt.length + 2 > TTS_LIMIT) push();
    if (ptxt.length > TTS_LIMIT) { // 단락이 너무 길면 문장 경계에서 분할
      push(); open(); ps.forEach(s => { const t = ttsText(s.i, s3); if (cur.text.length + t.length + 1 > TTS_LIMIT) { push(); open(); } if (cur.text) cur.text += ' '; cur.items.push({ i: s.i, off: cur.text.length, len: t.length }); cur.text += t; }); return;
    }
    if (!cur) open(); if (cur.text) cur.text += '\n\n';
    let first = true; ps.forEach(s => { const t = ttsText(s.i, s3); if (!first) cur.text += ' '; first = false; cur.items.push({ i: s.i, off: cur.text.length, len: t.length }); cur.text += t; });
  });
  push(); return chunks;
}
async function elTTS(text) {
  const st = S.settings; const base = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(st.elVoice)}`; const hd = { 'xi-api-key': st.elKey, 'content-type': 'application/json' };
  let res = await fetch(base + '/with-timestamps?output_format=mp3_44100_128', { method: 'POST', headers: hd, body: JSON.stringify({ text, model_id: st.elModel }) });
  if (res.ok) { const j = await res.json(); return { b64: j.audio_base64, al: j.alignment || j.normalized_alignment || null }; }
  const e1 = await res.text(); log('타임스탬프 API 실패 → 일반 TTS로 재시도: ' + e1.slice(0, 160), 'e');
  res = await fetch(base + '?output_format=mp3_44100_128', { method: 'POST', headers: hd, body: JSON.stringify({ text, model_id: st.elModel }) });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const buf = new Uint8Array(await res.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return { b64: btoa(bin), al: null };
}
async function decodeInfo(b64) {
  const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const ac = new (window.AudioContext || window.webkitAudioContext)(); try { const buf = await ac.decodeAudioData(u8.buffer); const d = buf.getChannelData(0); let sum = 0, n = 0; for (let i = 0; i < d.length; i += 7) { sum += d[i] * d[i]; n++; } return { dur: buf.duration, rms: Math.sqrt(sum / Math.max(1, n)) }; } finally { ac.close(); }
}
async function runNarration() {
  const st = S.settings, s3 = P().s3; if (!st.elKey) throw new Error('설정 탭에서 ElevenLabs API 키를 입력하세요.');
  const parsed = s3.parsed || s3Parsed(); const chunks = buildTtsChunks(s3); const chars = chunks.reduce((a, c) => a + c.text.length, 0);
  const had = !!(await idbGet('narr:' + P().id));
  const ok = confirm(`ElevenLabs로 내레이션을 생성합니다.\n\n· 문장 ${parsed.sentences.length}개 · ${chars.toLocaleString()}자 · 큰 덩어리 ${chunks.length}개\n· 목소리 ${st.elVoice} · 모델 ${st.elModel}\n· 예상 크레딧: 약 ${chars.toLocaleString()} (1자≈1크레딧 가정, 실제는 요금제·모델에 따라 다릅니다)\n${had ? '\n⚠ 이미 생성본이 있습니다. 다시 생성하면 크레딧이 또 소모됩니다.\n' : ''}\n숫자 읽기는 확인하셨나요? 진행할까요?`);
  if (!ok) { log('내레이션 생성을 취소했습니다.'); return; }
  const out = []; const lv = makeLive('#s3-narrinfo', '내레이션 생성');
  for (let k = 0; k < chunks.length; k++) {
    $('#s3-narrinfo').textContent = `⏳ 내레이션 ${k + 1}/${chunks.length} 생성 중…`;
    const r = await elTTS(chunks[k].text); const info = await decodeInfo(r.b64);
    out.push({ ...r, ...info, text: chunks[k].text, items: chunks[k].items });
  }
  // 음량 맞춤 + 문장 시간
  const avg = out.reduce((a, c) => a + c.rms, 0) / out.length; let off = 0; const start = [], end = []; let aligned = true;
  out.forEach(c => {
    c.gain = Math.max(0.6, Math.min(1.6, avg / Math.max(c.rms, 1e-4))); c.off = off; const T = c.text.length;
    if (c.al && c.al.character_start_times_seconds && c.al.character_start_times_seconds.length) {
      const L = c.al.character_start_times_seconds.length, ix = o => Math.min(L - 1, Math.max(0, Math.round(o * L / T)));
      c.items.forEach(it => { start[it.i - 1] = off + c.al.character_start_times_seconds[ix(it.off)]; end[it.i - 1] = off + c.al.character_end_times_seconds[ix(it.off + it.len - 1)]; });
    } else { aligned = false; c.items.forEach(it => { start[it.i - 1] = off + (it.off / T) * c.dur; end[it.i - 1] = off + ((it.off + it.len) / T) * c.dur * 0.98; }); }
    off += c.dur + NARR_PAD;
  });
  for (let i = 0; i < start.length; i++) { if (end[i] <= start[i]) end[i] = start[i] + 0.5; }
  const timing = { start, end, total: off - NARR_PAD, source: aligned ? 'alignment' : 'estimated-audio' };
  const narr = { voice: st.elVoice, model: st.elModel, pad: NARR_PAD, chunks: out.map(c => ({ b64: c.b64, mime: 'audio/mpeg', dur: c.dur, gain: c.gain, off: c.off })), timing };
  await idbSet('narr:' + P().id, narr); s3.timing = timing; S.narr = narr; saveNow(); renderNarr();
  log(`내레이션 생성 완료: ${out.length}조각 · 총 ${fmtClock(timing.total)} · ${aligned ? '문자 단위 타임스탬프 적용' : '타임스탬프 없음 → 길이 비례 추정'}`, 'o');
}
async function loadNarr() { S.narr = (await idbGet('narr:' + P().id)) || null; renderNarr(); }
function renderNarr() {
  const n = S.narr, box = $('#s3-narrinfo'); if (!n) { box.innerHTML = '<span class="hint">생성된 내레이션 없음 — 플레이어는 글자 수 기반 추정 타이밍으로 만들어지고, 플레이어에서 mp3를 직접 첨부할 수 있습니다.</span>'; return; }
  const mb = n.chunks.reduce((a, c) => a + c.b64.length * 0.75, 0) / 1048576;
  box.innerHTML = `<div class="good">내레이션 ${n.chunks.length}조각 · 총 ${fmtClock(n.timing.total)} · 약 ${mb.toFixed(1)}MB · 타이밍 <b>${n.timing.source === 'alignment' ? 'ElevenLabs 문자 단위 정렬' : '길이 비례 추정'}</b> · 목소리 ${esc(n.voice)}</div>`;
}
function renderNums() {
  const s3 = P().s3, box = $('#s3-nums'); if (!s3.parsed) { box.style.display = 'none'; return; }
  const rows = s3.parsed.sentences.filter(s => /\d|[A-Za-z]{2,}/.test(s.text)); if (!rows.length) { box.style.display = 'none'; return; }
  box.style.display = ''; box.innerHTML = `<table class="stat"><tr><th>#</th><th>원문</th><th>TTS가 읽을 표기(비우면 원문 그대로)</th></tr>${rows.map(s => `<tr><td>S${s.i}</td><td>${esc(s.text)}</td><td><input type="text" data-tts="${s.i}" value="${esc((s3.ttsMap || {})[s.i] || '')}"></td></tr>`).join('')}</table>`;
  $$('input[data-tts]', box).forEach(inp => inp.oninput = () => { s3.ttsMap = s3.ttsMap || {}; if (inp.value.trim()) s3.ttsMap[inp.dataset.tts] = inp.value.trim(); else delete s3.ttsMap[inp.dataset.tts]; saveSoon(); });
}
async function suggestNums() {
  const s3 = P().s3; const parsed = s3.parsed || s3Parsed(); const rows = parsed.sentences.filter(s => /\d|[A-Za-z]{2,}/.test(s.text)); if (!rows.length) { alert('숫자·영문이 있는 문장이 없습니다.'); return; }
  const lv = makeLive('#s3-live', '숫자 읽기 제안');
  const sys = '한국어 TTS가 자연스럽게 읽도록, 문장 속 숫자·단위·영문 약어를 한글 발음 표기로 바꿉니다. 숫자 외의 글자와 문장 구조는 그대로 둡니다(예: "1,044명" → "천사십사 명", "3.5km" → "삼 점 오 킬로미터", "NASA" → "나사"). 연도는 "천구백팔십 년"처럼, 고유명사는 통용 발음으로. 출력은 JSON 객체 하나: {"문장번호":"바꾼 문장 전체"}. 바꿀 것이 없는 문장은 생략.';
  let r; try { r = await claude({ stage: 's3', system: sys, messages: [{ role: 'user', content: rows.map(s => `S${s.i}: ${s.text}`).join('\n') }], search: false, effort: 'low', onText: lv.onText, onTick: lv.onTick }); } catch (e) { lv.fail(e); throw e; }
  const j = parseJsonLoose(r.text); s3.ttsMap = s3.ttsMap || {}; Object.entries(j).forEach(([k, v]) => { const i = +String(k).replace(/\D/g, ''); if (i && typeof v === 'string' && v.trim() && v.trim() !== parsed.sentences[i - 1].text) s3.ttsMap[i] = v.trim(); });
  lv.done('✓ 제안 완료 — 표에서 확인·수정하세요'); saveNow(); renderNums();
}

/* ---------- 3-6 플레이어 ---------- */
const jsonSafe = o => JSON.stringify(o).replace(/</g, '\\u003c').replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028').replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
function currentTiming(s3) { const sents = s3.parsed.sentences; if (S.narr && S.narr.timing && S.narr.timing.start.length === sents.length) return S.narr.timing; return estimateTiming(sents, +P().s1.cpm || S.settings.cpm); }
function sentenceChunks(s3, i) { const c = (s3.chunks || {})[i]; return c && c.length ? c : autoChunks(dropPunct(s3.parsed.sentences[i - 1].text)); }
function playerPlan() {
  const p = P(), s3 = p.s3; if (!s3.plan) throw new Error('먼저 3-3 장면 설계를 실행하세요.'); const parsed = s3.parsed || s3Parsed();
  if (parsed.sentences.length !== (s3.plan.scenes.length ? s3.plan.scenes[s3.plan.scenes.length - 1].to : 0)) { const { plan, warns } = normalizePlan(s3.plan, parsed); plan.warns = warns; s3.plan = plan; }
  return { id: p.id, title: p.name, identity: s3.plan.identity, sentences: parsed.sentences.map(s => ({ i: s.i, para: s.para, text: s.text, chunks: sentenceChunks(s3, s.i) })), chapters: parsed.chapters, timing: currentTiming(s3), scenes: s3.plan.scenes, assets: s3.plan.assets };
}
function makePlayerHTML(embed) {
  const plan = playerPlan(); const narr = embed && S.narr ? { pad: S.narr.pad, chunks: S.narr.chunks } : null;
  const bg = S.bgm && S.bgm.tracks.filter(t => t.on !== false).length ? { vol: S.bgm.vol, tracks: S.bgm.tracks.filter(t => t.on !== false).map(t => ({ b64: t.b64 })) } : null;
  return PLAYER_TEMPLATE.replace(/__TITLE__/g, () => esc(plan.title)).replace('__PLAN__', () => jsonSafe(plan)).replace('__NARR__', () => narr ? jsonSafe(narr) : 'null').replace('__BGM__', () => bg ? jsonSafe(bg) : 'null');
}
function buildSubCues() { // 챕터 카드 2초까지 반영한 한국어 SRT 조각
  const s3 = P().s3, parsed = s3.parsed || s3Parsed(), timing = currentTiming(s3), map = makeTimeMap(parsed.chapters, parsed.sentences, timing); const cues = [];
  parsed.sentences.forEach((s, i) => {
    const ch = sentenceChunks(s3, s.i).map(c => dropPunct(c).replace(/\s+/g, ' ').trim()).filter(Boolean); const tot = ch.reduce((a, c) => a + c.replace(/\s/g, '').length, 0) || 1; let acc = 0; const a0 = timing.start[i], a1 = timing.end[i];
    ch.forEach((c, k) => { const st = a0 + (acc / tot) * (a1 - a0); acc += c.replace(/\s/g, '').length; const en = k === ch.length - 1 ? a1 + 0.25 : a0 + (acc / tot) * (a1 - a0); const ms = map(st), me = Math.max(ms + 0.4, map(en)); cues.push({ a: ms, b: me, text: c }); });
  });
  for (let k = 0; k < cues.length - 1; k++) if (cues[k].b > cues[k + 1].a) cues[k].b = Math.max(cues[k].a + 0.3, cues[k + 1].a - 0.02);
  return cues.map((c, k) => ({ n: k + 1, a: c.a, b: c.b, tc: `${srtTime(c.a)} --> ${srtTime(c.b)}`, text: c.text }));
}

/* ---------- 3 한 번에 ---------- */
async function pullS3Script() { const p = P(); const src = p.s2.final || p.s1.final; if (!src) throw new Error('가져올 최종 대본이 없습니다(①/② 먼저).'); p.s3.script = src; p.s3.parsed = null; p.s3.chunks = {}; p.s3.plan = null; p.s3.planJson = ''; p.s3.prompts = null; p.s3.ttsMap = {}; await idbDel('narr:' + p.id); S.narr = null; s3Parsed(); saveNow(); refreshBindings(); renderS3(); }
async function runStage3Auto() { s3Parsed(); renderParseInfo(); await runChunks(); await runPlan(); setDone('s3'); renderS3(); }
function renderS3() { renderParseInfo(); renderChunks(); renderPlan(); renderNums(); renderNarr(); const pr = P().s3.prompts; if (P().s3.plan) buildPrompts(); else { $('#s3-promptinfo').textContent = ''; $('#s3-promptview').textContent = ''; } }

/* ---------- 배경음악(BGM) 라이브러리: 모든 프로젝트 공통 ---------- */
async function loadBgm() { S.bgm = (await idbGet('bgm:lib')) || { vol: 12, tracks: [] }; renderBgm(); }
async function saveBgm() { await idbSet('bgm:lib', S.bgm); renderBgm(); }
function renderBgm() {
  const b = S.bgm || { vol: 12, tracks: [] }, box = $('#s3-bgminfo'); if (!box) return;
  if (!b.tracks.length) { box.innerHTML = '<span class="hint">등록된 배경음악 없음 — 위 버튼으로 mp3를 추가하면 모든 영상에서 재사용됩니다.</span>'; return; }
  box.innerHTML = b.tracks.map((t, i) => `<div><label><input type="checkbox" data-bgm="${i}" ${t.on !== false ? 'checked' : ''}> ${esc(t.name)} · ${(t.b64.length * 0.75 / 1048576).toFixed(1)}MB</label> <button class="b" data-bgmdel="${i}">삭제</button></div>`).join('') + '<div class="hint">체크한 곡이 순서대로 이어 재생되고(곡 사이 4초 크로스페이드, 시작 2초 페이드인, 끝 4초 페이드아웃) 영상 길이에 맞춰 반복됩니다.</div>';
  $$('input[data-bgm]', box).forEach(c => c.onchange = async () => { b.tracks[+c.dataset.bgm].on = c.checked; await saveBgm(); });
  $$('button[data-bgmdel]', box).forEach(x => x.onclick = async () => { b.tracks.splice(+x.dataset.bgmdel, 1); await saveBgm(); });
}
async function addBgmFiles(files) {
  S.bgm = S.bgm || { vol: 12, tracks: [] };
  for (const f of files) { const u8 = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); S.bgm.tracks.push({ name: f.name.replace(/^[0-9a-f]{8}-/, ''), b64: btoa(bin), on: true }); }
  await saveBgm();
}
