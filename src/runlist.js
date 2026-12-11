/* ======================================================================
   🚀 한큐 탭 — 단계별 복붙 목록
   자료 3가지(링크·원본·1차 대본)와 앞 단계 결과를 받아 각 단계 프롬프트를 자동으로 채운다.
   ====================================================================== */
const RL_PH = t => `【${t}】`;
function rlTarget() {
  const p = P(); const m = +p.s1.minutes > 0 ? +p.s1.minutes : 20; const c = +p.s1.cpm > 0 ? +p.s1.cpm : 350; const t = m * c;
  return { m, c, t, lo: Math.round(t * 0.97), hi: Math.round(t * 1.03) };
}
/* '출처' 줄 앞까지가 본문 */
function rlBody(t) {
  const lines = (t || '').replace(/\r/g, '').split('\n');
  const k = lines.findIndex(l => /^\s*[\[(【]?\s*출처\s*[\])】]?\s*[:：]?\s*$/.test(l));
  return k < 0 ? lines.join('\n') : lines.slice(0, k).join('\n');
}
const rlN = t => countChars(rlBody(t));
const rlNum = n => n.toLocaleString();

const RL = {
  p1() {
    const p = P(), g = rlTarget(), url = ytClean(p.s1.ytUrl) || RL_PH('유튜브 링크');
    return `과학다큐 대본 독립성 검수 및 전체 수정 스킬(science-doc-script-revision)로 작업해줘.

[영상]
${url}

[분량]
${g.m}분 (분당 ${g.c}자로 계산해서 목표 ${rlNum(g.t)}자, 공백 포함 · 줄바꿈 제외, ±3% 이내)
분량은 이미 정했으니 다시 묻지 말고 바로 진행해줘.

[원본 영상 스크립트]
${(p.s1.orig || '').trim() || RL_PH('원본 스크립트를 위쪽 2번 칸에 붙여넣으세요')}

[내 1차 대본]
${(p.s1.draft || '').trim() || RL_PH('제미나이 1차 대본을 위쪽 3번 칸에 붙여넣으세요')}

[진행 방식]
- 과학적 사실과 수치는 웹 검색으로 직접 확인하고, 확인 못 한 항목은 숨기지 말고 '확인 필요'로 표시해줘.
- 원본의 독창적 문장·비유·도입부·구성·결론은 따라가지 말고, 이해하기 가장 좋은 흐름으로 새로 설계해줘.
- 1차 대본의 중요한 정보·사례·문단은 임의로 삭제하거나 줄이지 마. 부족한 설명은 검증된 사실로만 보강해줘.
- 문체는 습니다체, 사람이 설명하는 듯한 호흡, TTS에 맞는 문장 길이로 써줘.
- 글자 수는 눈대중 말고 코드로 세서 1차 대본 글자 수, 최종본 글자 수, 증감률을 꼭 표시해줘.
- 수정 후 원본과 다시 비교해서 유사한 부분이 남아 있으면 고치고, 고친 뒤 글자 수를 다시 세줘.

[결과물]
- 설명은 스킬의 출력 순서대로 보여주고,
- 최종 수정 대본은 소제목·시간 없이 본문만 담은 TXT 파일로 줘.
- 같은 TXT 맨 아래에 '출처'를 두고, 실제로 확인한 허용 가능한 자료(정부·학술·공식 자료) 핵심 5개만 어떤 내용을 확인했는지와 링크로 적어줘.`;
  },
  p2a() {
    const r = P().run.res;
    return `과학 다큐멘터리 대본 검수 스킬(science-doc-script-review)로 작업해줘.
아래 대본을 처음부터 끝까지 검수하고, 지적한 문제와 팩트 오류를 모두 반영해서 대본 전체를 수정해줘.

${(r.s1 || '').trim() || RL_PH('1단계 결과 대본을 아래 1단계 칸에 붙여넣으면 여기에 자동으로 들어가요')}

[진행 방식]
- 팩트 체크는 웹 검색으로 직접 하고, 근거를 확인하지 못한 내용은 확인된 범위로 낮추거나 고쳐줘. 확인 못 한 것을 확인했다고 하지 마.
- 1차 검수 결과(스킬의 9개 항목)를 먼저 보여준 뒤, 내 승인을 기다리지 말고 곧바로 전체 수정까지 이어서 해줘.
- 분량은 그대로 유지해줘. 수정 전후 글자 수를 코드로 세서 표시하고 ±3% 안인지 확인해줘.
- 습니다체, 사람이 설명하는 호흡, 문장당 4~8초 TTS 낭독을 지켜줘.

[결과물]
- 최종 대본은 소제목·시간 없이 본문만 담은 TXT 파일 하나로 줘.
- 맨 아래 '출처'에는 실제 확인한 허용 가능한 자료 핵심 5개만 넣어줘.`;
  },
  p2b() {
    return `이 대본을 분량 그대로, 오프닝 제외 5개 챕터로 나눠줘.
오프닝은 번호 없이 맨 앞에 두고, 그 뒤를 "#1. 제목", "#2. 제목" … "#5. 제목" 형식의 줄로 구분해줘.
본문 글자는 한 글자도 바꾸지 말고 챕터 제목 줄만 넣어줘. 나눈 뒤 본문 글자 수가 나누기 전과 똑같은지 코드로 확인해서 알려줘.
결과는 TXT 파일로 줘 (출처 5개는 맨 아래 그대로 유지).`;
  },
  p31() {
    const r = P().run.res; const s = (r.s2b || r.s2a || r.s1 || '').trim();
    return `과학피드 스크립트 분석을 시작할게. 아래 대본이야.

${s || RL_PH('2단계 최종 대본을 아래 칸에 붙여넣으면 여기에 자동으로 들어가요')}

영상 80개 이미지 60개 정도 어떰?`;
  },
  p32() { return '너가 선호하는 이미지수와 영상수는 몇개인데?'; },
  p33() {
    return `그럼 이대로 진행해. 누끼와 영상, 이미지 프롬프트 줘. 최대한 실사 느낌으로.

[조건]
- 프롬프트는 모두 영어로 써줘. 누끼는 실사 컷아웃 느낌으로.
- 파일은 콜라주(누끼)/이미지/영상 프롬프트 TXT로 따로 줘. 각 항목은 "콜라주N" / "이미지N" / "영상N" 한 줄 다음에 프롬프트 한 문단 형식으로.
- 이전에 쓴 2D 인포그래픽 모션은 재사용하지 말아줘.
- 대본에 나오는 단어보다 먼저 화면이 나오지 않게, 각 컷이 대본의 어느 문장에 대응하는지 지켜줘.`;
  },
  p4() {
    const r = P().run.res; const s = (r.s2b || r.s2a || r.s1 || '').trim();
    return `아래 최종 대본과 출처로 유튜브 업로드 텍스트를 만들어줘.

${s || RL_PH('2단계 최종 대본을 아래 칸에 붙여넣으면 여기에 자동으로 들어가요')}

[제목]
- 한국어 3개, 서로 다른 접근으로.
- 국가·포식자·과학자·천적 같은 핵심어를 넣고, 조회수 잘 나오는 제목들의 공통 패턴을 분석해서 반영해줘.
- 3개 중 딱 하나에만 '과학자들'을 넣고, 나머지 2개는 과학자 없이 떡상 가능한 제목으로 써줘.
- 제목은 100자를 넘기지 말고, 가장 추천하는 제목을 표시해줘.
- 과장·왜곡 없이, 확인된 사실 범위 안에서.

[설명란]
- 4개 단락(흥미로운 도입 / 과학적 원리 / 핵심 내용 / 마무리) + 간략한 출처 안내.
- 맨 아래에 #해시태그 14개를 붙여줘.

[태그]
- 쉼표로 구분한 복사용 목록 하나, 500자 이내에서 최대한 많이(60개 이상 목표). 광고 친화적이고 알고리즘에 잘 잡히는 짧은 검색어 위주.
- 개수·글자 수·중복은 코드로 확인해서 알려줘.

[결과물] 복사해서 바로 쓸 수 있게 TXT 파일 하나로 줘.`;
  },
  p5() {
    return `최종 대본(#N 챕터 제목 줄은 낭독하지 않음)으로 ElevenLabs 내레이션을 만들어줘.
- 목소리 ID: YBRudLRm83BV5Mazcr42, 모델: Eleven v3
- 만들기 전에 먼저 글자 수와 예상 크레딧 사용량을 알려주고, 내가 확인한다고 답하면 그때 만들어줘.
- 한 번만 만들고, 다시 만들어야 할 땐 먼저 물어봐줘.
- 결과는 mp3 파일(청크별)과 타이밍 정보로 줘.`;
  },
  p6() {
    return `첨부한 썸네일을 아래처럼 고쳐줘.
- 화면의 영어 글자는 모두 지워줘.
- 남자가 쓰고 있는 마스크를 없애줘.
- 장소와 옷을 바꿔줘 (장소는 바닷속으로).
- 검은 생물은 몸이 더 울퉁불퉁하게 해줘.
- 물고기는 다른 종류로 바꿔줘.
- 심해 갑각류(딱정벌레처럼 보이는 생물)는 더 크게 키워줘.
- 한글 글자는 넣지 말아줘.
- 비율은 16:9로.`;
  }
};
const RL_ORDER = [['p1', '1단계 · 저작권 수정 (새 대화)'], ['p2a', '2-1 · 검수+수정 (새 대화)'], ['p2b', '2-2 · 챕터 나누기 (2-1과 같은 대화에서 이어서)'], ['p31', '3-1 · 프롬프트 분석 시작 (새 대화 · Claude Code)'], ['p32', '3-2 · (3-1 답이 나오면 이어서)'], ['p33', '3-3 · (3-2 답이 나오면 이어서)'], ['p4', '4단계 · 제목·설명·태그 (새 대화)'], ['p5', '5단계 · 내레이션 (선택 · 크레딧 듦)'], ['p6', '6단계 · 썸네일 수정 (선택)']];

function rlOpenClaude(text) {
  const enc = encodeURIComponent(text); const url = enc.length < 5500 ? 'https://claude.ai/new?q=' + enc : 'https://claude.ai/new';
  const w = window.open(url, '_blank'); try { if (w) w.opener = null; } catch (e) { } return w;
}
function rlAllText() {
  const p = P(); let o = `과학다큐 복붙 명령 목록 — ${p.name}\n\n`;
  RL_ORDER.forEach(([k, t]) => { o += `══════ ${t} ══════\n▼ 복사 시작\n${RL[k]()}\n▲ 복사 끝\n\n`; });
  return o;
}

function updateRunList() {
  if (!$('#run-steps')) return; const p = P(); if (!p.run) return;
  const r = p.run.res, d = p.run.done, g = rlTarget();
  RL_ORDER.forEach(([k]) => { const ta = $('#rl-t-' + k); if (ta) { const txt = RL[k](); if (ta.value !== txt) ta.value = txt; const n = $('#rl-n-' + k); if (n) n.textContent = rlNum(txt.length) + '자'; } });
  const ok = t => `<span class="tag ok">${t}</span>`, wa = t => `<span class="tag wa">${t}</span>`, er = t => `<span class="tag er">${t}</span>`;
  const set = (id, h) => { const e = $('#' + id); if (e) e.innerHTML = h; };
  const inR = (n, base) => base > 0 && Math.abs(n - base) / base <= 0.03;
  // 1단계
  const n1 = rlN(r.s1); set('rl-c-s1', !(r.s1 || '').trim() ? '' : (n1 >= g.lo && n1 <= g.hi ? ok('✓ ' + rlNum(n1) + '자 · 목표 ' + rlNum(g.t) + '자 ±3% 안') : er('⚠ ' + rlNum(n1) + '자 · 목표 ' + rlNum(g.lo) + '~' + rlNum(g.hi) + '자 밖 (' + ((n1 / g.t - 1) * 100).toFixed(1) + '%)')) + (/\d{1,2}:\d{2}/.test(rlBody(r.s1)) ? wa('타임스탬프처럼 보이는 글이 있어요') : ''));
  // 2-1
  const n2a = rlN(r.s2a); set('rl-c-s2a', !(r.s2a || '').trim() ? '' : (n1 ? (inR(n2a, n1) ? ok('✓ ' + rlNum(n2a) + '자 · 1단계(' + rlNum(n1) + '자) ±3% 안') : er('⚠ ' + rlNum(n2a) + '자 · 1단계(' + rlNum(n1) + '자)와 3% 넘게 달라요')) : wa(rlNum(n2a) + '자')));
  // 2-2
  const b2b = rlBody(r.s2b), heads = (b2b.match(/^\s*#\s*\d+\s*[.)]/gm) || []).length, n2b = countChars(b2b), base = n2a || n1;
  set('rl-c-s2b', !(r.s2b || '').trim() ? '' : (heads === 5 ? ok('✓ 챕터 5개') : er('⚠ 챕터 ' + heads + '개 (5개 필요)')) + (base ? (n2b === base ? ok('✓ 본문 글자 수 그대로(' + rlNum(n2b) + '자)') : er('⚠ 본문 글자 수가 달라요 (' + rlNum(base) + ' → ' + rlNum(n2b) + '자)')) : wa('본문 ' + rlNum(n2b) + '자')));
  // 4
  const t4 = r.s4 || ''; let h4 = '';
  if (t4.trim()) {
    const lines = t4.split('\n'); let hb = 0; lines.forEach(l => { const m = l.match(/(^|\s)#[^\s#,]+/g) || []; if (m.length > hb && m.length >= 5) hb = m.length; });
    const tl = lines.filter(l => (l.match(/,/g) || []).length >= 30).sort((a, b) => b.length - a.length)[0];
    h4 += hb ? (hb === 14 ? ok('✓ 해시태그 14개') : er('⚠ 해시태그 ' + hb + '개 (14개 필요)')) : wa('해시태그 줄을 못 찾았어요');
    if (tl) { const list = tl.split(',').map(s => s.trim()).filter(Boolean), L = tagLen(list); h4 += L <= S.settings.tagLimit ? ok('✓ 태그 ' + list.length + '개 · ' + L + '/' + S.settings.tagLimit + '자') : er('⚠ 태그 ' + L + '/' + S.settings.tagLimit + '자 초과'); }
  }
  set('rl-c-s4', h4);
  // 칩
  const chip = (id, on, txt) => set(id, on ? ok(txt || '✅ 완료') : '');
  chip('rl-chip-p1', (r.s1 || '').trim()); chip('rl-chip-p2a', (r.s2a || '').trim()); chip('rl-chip-p2b', (r.s2b || '').trim()); chip('rl-chip-p31', d.s3); chip('rl-chip-p4', (r.s4 || '').trim()); chip('rl-chip-p5', d.s5); chip('rl-chip-p6', d.s6);
  set('rl-warn', (p.s1.orig || '').trim() && (p.s1.draft || '').trim() ? '' : wa('⚠ 위의 2번·3번 칸에 원본 스크립트와 제미나이 1차 대본을 넣어야 1단계 프롬프트가 채워져요'));
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-rlcopy],[data-rlopen],[data-rldl],[data-rlall],[data-rlsend3]'); if (!t) return;
  const p = P();
  if (t.dataset.rlcopy || t.dataset.rlopen) {
    const k = t.dataset.rlcopy || t.dataset.rlopen, txt = RL[k](), msg = $('#rl-m-' + k);
    await copyText(txt); let m = '✓ 복사했어요 — 새 대화에 붙여넣으세요';
    if (t.dataset.rlopen) { const w = rlOpenClaude(txt); m = w === null ? '✓ 복사 완료 · 탭이 막혔을 수 있어요 — claude.ai를 직접 열어 Ctrl+V' : '✓ 복사 완료 · claude.ai 새 탭이 열렸어요. 입력칸이 비어 있으면 Ctrl+V'; }
    if (/【/.test(txt)) m += ' (⚠ 아직 채워지지 않은 【 】 칸이 있어요)'; if (msg) msg.textContent = m; return;
  }
  if (t.dataset.rldl) { const k = t.dataset.rldl, nm = (p.name || 'doc').replace(/[\\/:*?"<>|]/g, '_'); const L = { s1: '1단계_수정대본', s2a: '2-1_검수수정본', s2b: '2단계_최종대본', s4: '4단계_업로드텍스트' }; const v = p.run.res[k]; if (!(v || '').trim()) return alert('붙여넣은 결과가 없어요.'); download(`${nm}_${L[k]}.txt`, v); return; }
  if (t.dataset.rlall !== undefined) { download(`${(p.name || 'doc').replace(/[\\/:*?"<>|]/g, '_')}_복붙명령목록.txt`, rlAllText()); return; }
  if (t.dataset.rlsend3 !== undefined) { const v = (p.run.res.s2b || p.run.res.s2a || p.run.res.s1 || '').trim(); if (!v) return alert('먼저 2단계 최종 대본을 위 칸에 붙여넣어 주세요.'); p.s2.final = v; saveSoon(); refreshBindings(); renderAll(); goto('s3'); }
});
