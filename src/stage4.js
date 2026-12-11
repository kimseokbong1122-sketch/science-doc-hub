/* ======================================================================
   ④ 제목 · 설명 · 태그 (+ 다국어 SRT/제목)
   ====================================================================== */
const tagLen = tags => tags.reduce((a, t) => a + t.length + (/\s/.test(t) ? 2 : 0), 0) + Math.max(0, tags.length - 1);
function fitTags(tags, limit) { const seen = new Set(); let list = []; for (let t of tags) { t = String(t || '').replace(/^#/, '').replace(/,/g, ' ').trim(); const k = t.toLowerCase(); if (!t || seen.has(k)) continue; seen.add(k); list.push(t); } while (list.length && tagLen(list) > limit) list.pop(); return list; }
const SEC12 = () => SKILLS.review.slice(SKILLS.review.indexOf('## 12.'), SKILLS.review.indexOf('## 13.') > 0 ? SKILLS.review.indexOf('## 13.') : undefined);

function pullS4() {
  const p = P(); p.s4.script = p.s2.final || p.s1.final || p.s4.script; p.s4.sources = p.s2.sources || p.s1.sources || p.s4.sources;
  if (!p.s4.koTitle && p.s4.pkg) { const r = (p.s4.pkg.titles || []).find(t => t.recommended) || (p.s4.pkg.titles || [])[0]; if (r) p.s4.koTitle = r.text; }
  refreshBindings();
}
function srtFrom3() {
  const s3 = P().s3; if (!s3.script.trim()) { const p = P(); s3.script = p.s2.final || p.s1.final || ''; } if (!s3.script.trim()) throw new Error('대본이 없습니다.');
  s3.parsed = parseScript(s3.script); const cues = buildSubCues(); P().s4.srt = srtString(cues);
  $('#s4-srtinfo').textContent = `${cues.length}개 자막 · ${S.narr ? '내레이션 타이밍 기준' : '글자 수 추정 타이밍(내레이션 생성 후 다시 만들기 권장)'}`; refreshBindings(); saveNow();
}
function cuesForPrompt() { // SRT 없으면 추정
  let cues = parseSrt(P().s4.srt); let est = false;
  if (!cues.length) { const parsed = parseScript(P().s4.script); const t = estimateTiming(parsed.sentences, +P().s1.cpm || S.settings.cpm); cues = parsed.sentences.map((s, i) => ({ n: i + 1, a: t.start[i], text: s.text })); est = true; }
  return { cues, est };
}
async function runPackage() {
  const p = P(), s4 = p.s4, st = S.settings; if (!s4.script.trim()) throw new Error('대본이 비어 있습니다.');
  const { cues, est } = cuesForPrompt(); const sci = Math.max(0, Math.min(3, +st.sciTitleCount || 0)), hn = +st.hashtagCount || 14;
  const sys = `${SEC12()}

---
## [허브 실행 규칙 — 위 12번 규칙보다 우선합니다]
- 앱이 자동 호출합니다. 질문하지 말고 바로 만듭니다.
- 제목은 정확히 3개. 그중 정확히 ${sci}개만 '과학자들'(또는 '과학자')을 제목 중간이나 끝에 넣고, 나머지 ${3 - sci}개는 '과학자' 없이 조회수가 잘 나올 만한 제목으로 씁니다. 국가·지역, 포식자, 천적, 생물명, 충격적 사실 같은 검색 핵심어와 궁금증·반전을 조합합니다. 과학자가 놀랐다는 근거가 없으면 그런 반응을 지어내지 않습니다.
- <REFERENCE_TITLES>가 있으면 공통 패턴(구조, 숫자, 핵심어 위치, 길이, 호기심 장치)을 분석해 "pattern"에 3줄로 요약하고 제목에 반영합니다. 없으면 일반 원칙으로 씁니다. 과장·왜곡·무관한 자극 문구는 금지.
- 해시태그는 정확히 ${hn}개, 모두 '#'로 시작하고 공백이 없습니다.
- 검색 태그는 쉼표 뒤 공백 없이 60개 이상, 합계 ${st.tagLimit}자 이내를 목표로 합니다(앱이 검증·보정합니다).
- 설명은 정확히 4개 단락(p1~p4)과 별도 source_note(출처 안내 1~2문장). 챕터 타임라인과 해시태그는 앱이 붙이니 설명 안에 쓰지 마세요.
- chapters: <SRT_CUES>의 번호(cue)를 골라 6~12개 챕터를 만듭니다. 첫 챕터는 cue 1이고, 의미가 바뀌는 지점마다 짧은 제목(15자 안팎)을 붙입니다.
- 출력은 JSON 하나(\`\`\`json 코드블록)만:
{"pattern":"…","titles":[{"text":"…","recommended":true,"hasScientist":false,"why":"…"}],"description":{"p1":"…","p2":"…","p3":"…","p4":"…","source_note":"…"},"hashtags":["#…"],"tags":["…"],"chapters":[{"cue":1,"title":"…"}]}`;
  const cueTxt = cues.map(c => `${c.n}|${fmtClock(c.a)}|${String(c.text).replace(/\n/g, ' ').slice(0, 70)}`).join('\n');
  const user = `<SCRIPT>\n${s4.script.trim()}\n</SCRIPT>\n\n<SOURCES>\n${(s4.sources || '').trim()}\n</SOURCES>\n\n<SRT_CUES>\n${cueTxt}\n</SRT_CUES>\n\n<REFERENCE_TITLES>\n${(s4.refTitles || '').trim()}\n</REFERENCE_TITLES>\n\n<NOTES>\n${(s4.keywords || '').trim()}\n</NOTES>`;
  log(`④ 요청 준비 — 대본 ${s4.script.length.toLocaleString()}자 · 자막 조각 ${cues.length}개`);
  const lv = makeLive('#s4-live', '④ 제목·설명·태그 작성');
  let r; try { r = await claude({ stage: 's4', system: sys, messages: [{ role: 'user', content: user }], search: false, maxTokens: 24000, onText: lv.onText, onTick: lv.onTick }); } catch (e) { lv.fail(e); throw e; }
  let j; try { j = parseJsonLoose(r.text); } catch (e) { lv.fail(e); throw new Error('결과 JSON을 해석하지 못했습니다. 다시 실행해 주세요.'); }
  log('④ 답변 JSON 해석 완료 → 제목·태그·해시태그 검증 중');
  /* --- 검증·보정 --- */
  const warns = []; let titles = (j.titles || []).slice(0, 3).map(t => ({ ...t, hasScientist: /과학자/.test(t.text) }));
  const sc = titles.filter(t => t.hasScientist).length; if (titles.length !== 3) warns.push(`제목이 ${titles.length}개입니다`); if (sc !== sci) warns.push(`'과학자' 포함 제목 ${sc}개 (설정은 ${sci}개)`);
  titles.forEach(t => { if (/^\s*과학자/.test(t.text)) warns.push(`'${t.text}' — 맨 앞에 과학자가 있습니다`); });
  if (!titles.some(t => t.recommended) && titles[0]) titles[0].recommended = true;
  let tags = fitTags(j.tags || [], st.tagLimit);
  if (tagLen(tags) < st.tagLimit - 40) { // 1회 보충
    try { const rest = st.tagLimit - tagLen(tags) - 1; const r2 = await claude({ stage: 's4', skippable: true, title: '④ 검색 태그 보충', system: '영상과 관련된 유튜브 검색 태그를 추가합니다. 한국어 중심의 짧은 검색어, 기존과 의미가 겹치지 않게, 무관한 키워드 금지. 출력은 JSON 문자열 배열 하나만.', messages: [{ role: 'user', content: `영상 제목 후보: ${titles.map(t => t.text).join(' / ')}\n기존 태그: ${tags.join(',')}\n남은 글자 수: ${rest}자 (태그마다 글자 수+쉼표 1자, 공백이 있으면 +2자). 이 안에 최대한 가깝게 채울 추가 태그를 주세요.` }], search: false, effort: 'low', maxTokens: 4000 }); tags = fitTags([...tags, ...parseJsonLoose(r2.text)], st.tagLimit); } catch (e) { warns.push('태그 보충 호출 실패: ' + e.message); }
  }
  if (tags.length < st.tagMin) warns.push(`검색 태그 ${tags.length}개 — 최소 ${st.tagMin}개에 못 미칩니다(관련 있는 태그만 넣은 결과일 수 있습니다)`);
  let hashtags = (j.hashtags || []).map(h => '#' + String(h).replace(/^#+/, '').replace(/\s+/g, '')).filter((h, k, a) => h.length > 1 && a.indexOf(h) === k); if (hashtags.length > hn) hashtags = hashtags.slice(0, hn); if (hashtags.length < hn) warns.push(`해시태그 ${hashtags.length}개 (설정 ${hn}개)`);
  /* 챕터 */
  let chs = (j.chapters || []).map(c => ({ t: (cues.find(x => x.n === +c.cue) || {}).a, title: String(c.title || '').trim() })).filter(c => c.t != null && c.title).sort((a, b) => a.t - b.t);
  if (!chs.length) chs = [{ t: 0, title: '도입' }]; chs[0].t = 0; chs = chs.filter((c, k) => k === 0 || c.t - chs[k - 1].t >= 10);
  const d = j.description || {}; const srcLines = (s4.sources || '').split('\n').map(l => l.trim()).filter(Boolean);
  const chapterBlock = chs.length >= 3 ? `⏱ 타임라인${est ? ' (추정 — 최종 영상 기준으로 시간을 확인하세요)' : ''}\n${chs.map(c => `${fmtClock(c.t)} ${c.title}`).join('\n')}` : '';
  const desc = [d.p1, d.p2, d.p3, d.p4].filter(Boolean).join('\n\n') + (chapterBlock ? '\n\n' + chapterBlock : '') + `\n\n자료 출처: ${d.source_note || ''}${srcLines.length ? '\n' + srcLines.join('\n') : ''}\n\n${hashtags.join(' ')}`;
  log(`④ 설명·챕터 타임라인 조립 완료 — 검색 태그 ${tags.length}개(${tagLen(tags)}자) → 저장`);
  s4.pkg = { pattern: j.pattern || '', titles, warns, est, hashtags }; s4.desc = desc.trim(); s4.tags = tags.join(','); if (!s4.koTitle) { const rt = titles.find(t => t.recommended) || titles[0]; if (rt) s4.koTitle = rt.text; }
  lv.done(`✓ 완료 — 검색 태그 ${tags.length}개 · ${tagLen(tags)}자`); setDone('s4'); saveNow(); renderS4(); refreshBindings();
}
function renderS4() {
  const s4 = P().s4, pk = s4.pkg; $('#s4-out').style.display = pk ? '' : 'none'; if (!pk) return;
  $('#s4-titles').innerHTML = (pk.pattern ? `<div class="hint" style="margin-bottom:6px">참고 패턴 분석: ${esc(pk.pattern)}</div>` : '') + pk.titles.map((t, i) => `<div class="card" style="margin:6px 0"><button class="b copy" data-ctext="${esc(t.text)}">복사</button><b>${i + 1}. ${esc(t.text)}</b> ${t.recommended ? '<span class="pill">추천</span>' : ''} <span class="tag ${t.hasScientist ? 'wa' : ''}">${t.hasScientist ? '과학자 포함' : '과학자 없음'}</span><span class="hint"> ${[...t.text].length}자</span><div class="hint">${esc(t.why || '')}</div></div>`).join('') +
    (pk.warns.length ? `<div class="warn">${pk.warns.map(esc).join('<br>')}</div>` : '');
  const list = s4.tags ? s4.tags.split(',') : []; $('#s4-tagcnt').innerHTML = `<span class="tag ${tagLen(list) <= S.settings.tagLimit ? 'ok' : 'er'}">${list.length}개 · ${tagLen(list)}/${S.settings.tagLimit}자</span>`;
  $$('[data-ctext]', $('#s4-titles')).forEach(b => b.onclick = () => { copyText(b.dataset.ctext); b.textContent = '복사됨'; setTimeout(() => b.textContent = '복사', 1200); });
}
function s4Text() { const s4 = P().s4, pk = s4.pkg; return `■ 제목\n${(pk ? pk.titles : []).map((t, i) => `${i + 1}. ${t.text}${t.recommended ? '  ← 추천' : ''}`).join('\n')}\n\n■ 설명란\n${s4.desc}\n\n■ 검색 태그 (${(s4.tags || '').split(',').length}개 · ${tagLen((s4.tags || '').split(','))}자)\n${s4.tags}\n`; }

/* ---------- 다국어 ---------- */
const LANGS = { en: 'English', ru: 'Russian', es: 'Spanish', vi: 'Vietnamese', de: 'German', ja: 'Japanese' };
async function translateTexts(texts, lang, lv) {
  const sys = `You are a professional subtitle translator. Translate Korean documentary subtitle lines into ${LANGS[lang]}. Natural spoken narration, accurate science terms, concise enough for subtitles. Keep one output string per input string, in the same order; never merge, split, drop or add lines (a line may contain \\n — keep it as \\n). Output ONLY a JSON array of strings.`;
  const out = []; const B = 70;
  const run = async chunk => {
    const r = await claude({ model: S.settings.transModel, system: sys, messages: [{ role: 'user', content: JSON.stringify(chunk) }], search: false, effort: 'low', maxTokens: 16000, onTick: lv && lv.onTick });
    const arr = parseJsonLoose(r.text); if (!Array.isArray(arr) || arr.length !== chunk.length) throw new Error('줄 수 불일치'); return arr.map(String);
  };
  for (let i = 0; i < texts.length; i += B) {
    const chunk = texts.slice(i, i + B); let res;
    try { res = await run(chunk); } catch (e) { log(`${lang}: ${i + 1}번째 묶음 재시도(${e.message})`, 'e'); res = []; for (let k = 0; k < chunk.length; k += 20) res.push(...await run(chunk.slice(k, k + 20))); }
    out.push(...res); if (lv) lv.msg(`${LANGS[lang]} 번역 ${Math.min(texts.length, i + B)}/${texts.length}`);
  }
  return out;
}
async function runTranslate() {
  const s4 = P().s4; const cues = parseSrt(s4.srt); if (!cues.length) throw new Error('한국어 SRT가 비어 있습니다(③에서 만들거나 붙여넣으세요).');
  const langs = $$('#s4-langs input:checked').map(x => x.value); if (!langs.length) throw new Error('언어를 선택하세요.');
  const live = $('#s4-tlive'); const lv = { onTick: () => { }, msg: m => { live.className = 'live'; live.textContent = '⏳ ' + m; } };
  const files = [], rep = []; const titles = {};
  if (s4.koTitle.trim()) {
    lv.msg('제목 번역');
    try { const r = await claude({ model: S.settings.transModel, system: `Translate the Korean YouTube video title into each requested language: ${langs.map(l => l + '=' + LANGS[l]).join(', ')}. Each title MUST be 100 characters or fewer, natural and click-worthy but faithful, no clickbait distortion. Output ONLY a JSON object {"en":"...", ...}.`, messages: [{ role: 'user', content: s4.koTitle.trim() }], search: false, effort: 'low', maxTokens: 4000 }); Object.assign(titles, parseJsonLoose(r.text)); } catch (e) { rep.push('제목 번역 실패: ' + e.message); }
    for (const l of langs) if (titles[l] && [...titles[l]].length > 100) {
      try { const r = await claude({ model: S.settings.transModel, system: `Shorten this ${LANGS[l]} YouTube title to 100 characters or fewer, keeping meaning. Output only the title.`, messages: [{ role: 'user', content: titles[l] }], search: false, effort: 'low', maxTokens: 1000 }); titles[l] = r.text.trim().replace(/^["“]|["”]$/g, ''); } catch (e) { } }
  }
  for (const l of langs) {
    try {
      const texts = await translateTexts(cues.map(c => c.text), l, lv);
      const srt = cues.map((c, k) => `${c.n}\n${c.tc}\n${texts[k]}\n`).join('\n'); const chk = parseSrt(srt);
      const same = chk.length === cues.length && chk.every((c, k) => c.tc.replace(/\./g, ',') === cues[k].tc.replace(/\./g, ','));
      files.push({ name: `subtitles_${l}.srt`, data: srt }); rep.push(`${LANGS[l]}: ${cues.length}개 · 번호/타임스탬프 ${same ? '한국어와 동일 ✓' : '⚠ 불일치'}`);
    } catch (e) { rep.push(`${LANGS[l]}: 실패 — ${e.message}`); }
  }
  files.unshift({ name: 'subtitles_ko.srt', data: s4.srt });
  const tl = langs.filter(l => titles[l]).map(l => `[${l.toUpperCase()}] (${[...titles[l]].length}자)\n${titles[l]}\n`); if (s4.koTitle.trim()) files.push({ name: 'titles.txt', data: `[KO]\n${s4.koTitle.trim()}\n\n` + tl.join('\n') });
  const over = langs.filter(l => titles[l] && [...titles[l]].length > 100); if (over.length) rep.push('⚠ 100자 초과 제목: ' + over.join(', '));
  const zip = makeZip(files); s4.i18n = { done: Date.now(), rep }; window.__i18nZip = zip; download('multilang_subtitles.zip', zip, 'application/zip');
  live.className = 'live'; live.textContent = '✓ 완료 — zip을 내려받았습니다.'; $('#s4-tinfo').innerHTML = `<div class="good">${rep.map(esc).join('<br>')}</div>`; setDone('s4'); saveNow();
}
