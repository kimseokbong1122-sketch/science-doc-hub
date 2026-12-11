/* ======================================================================
   UI 연결 · 한큐 실행 · 프로젝트 · 내보내기
   ====================================================================== */
const STAGES = ['s1', 's2', 's3', 's4'];
function resolveBind(path) { if (path.startsWith('set.')) return [S.settings, path.slice(4)]; return [P(), path.slice(2)]; }
function refreshBindings() {
  $$('[data-bind]').forEach(el => { const [o, k] = resolveBind(el.dataset.bind); const v = getPath(o, k); if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? ''; });
  updateCounts();
}
function ytClean(s) { s = (s || '').trim(); const m = s.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/live\/|\/embed\/)([\w-]{11})/); return m ? 'https://www.youtube.com/watch?v=' + m[1] : s; }
function updateGem() {
  const out = $('#s1-gemout'); if (!out) return; const out2 = $('#run-gemout'); const p = P(); const url = ytClean(p.s1.ytUrl); const mins = +p.s1.minutes > 0 ? +p.s1.minutes : 20;
  const ok = /^https?:\/\/\S+$/.test(url); const msg = $('#s1-gemmsg');
  out.value = (S.settings.geminiTpl || DEFAULT_SETTINGS.geminiTpl).replace(/\{URL\}/g, url || '(유튜브 링크를 넣어주세요)').replace(/\{분\}/g, mins);
  if (out2) out2.value = out.value;
  if (msg) msg.textContent = !url ? '' : ok ? '' : '링크 형식이 아닌 것 같아요';
}
function updateCounts() {
  updateGem(); updateRunList();
  const p = P(); const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
  set('#s1-ocnt', `${(p.s1.orig || '').length.toLocaleString()}자`); set('#s1-dcnt', `${countChars(p.s1.draft).toLocaleString()}자 (공백 포함 · 줄바꿈 제외)`);
  set('#run-ocnt', `${(p.s1.orig || '').length.toLocaleString()}자`); set('#run-dcnt', `${countChars(p.s1.draft).toLocaleString()}자 (공백 포함 · 줄바꿈 제외)`);
  set('#s1-fcnt', `최종 대본 ${countChars(p.s1.final).toLocaleString()}자`); set('#s2-icnt', `${countChars(p.s2.input).toLocaleString()}자`); set('#s2-fcnt', `최종 대본 ${countChars(p.s2.final).toLocaleString()}자`);
  const list = (p.s4.tags || '').split(',').filter(Boolean); const tc = $('#s4-tagcnt'); if (tc && p.s4.pkg) tc.innerHTML = `<span class="tag ${tagLen(list) <= S.settings.tagLimit ? 'ok' : 'er'}">${list.length}개 · ${tagLen(list)}/${S.settings.tagLimit}자</span>`;
}
function onBindEvent(e) {
  const el = e.target; if (!el.dataset || !el.dataset.bind) return; const [o, k] = resolveBind(el.dataset.bind);
  let v = el.type === 'checkbox' ? el.checked : el.value; if (el.type === 'number' && el.dataset.bind.startsWith('set.')) v = v === '' ? '' : Number(v);
  setPath(o, k, v); saveSoon(); updateCounts();
  if (el.dataset.bind === 'p.s1.final' && P().s1.stats) $('#s1-stats').innerHTML = statsHTML({ ...P().s1.stats, final: countChars(v) });
  if (el.dataset.bind === 'p.s2.final' && P().s2.stats) { $('#s2-stats').innerHTML = statsHTML({ ...P().s2.stats, final: countChars(v) }); renderQA($('#s2-qa'), v); }
  if (el.dataset.bind === 'p.s2.sources') $('#s2-srcchk').innerHTML = checkSources(v, P().s2.seen);
  if (el.dataset.bind === 'p.name') renderProjSel();
}
document.addEventListener('input', onBindEvent); document.addEventListener('change', onBindEvent);

/* ---------- 네비 · 점 ---------- */
function goto(id) { $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.go === id)); $$('section.panel').forEach(s => s.classList.toggle('on', s.id === 'p-' + id)); $('main').scrollTop = 0; refreshBindings(); }
$$('#nav button').forEach(b => b.onclick = () => goto(b.dataset.go));
function setDot(stage, st) { const d = $(`.dot[data-d="${stage}"]`); if (!d) return; d.classList.toggle('run', st === 'run'); if (st === 'run') d.classList.remove('done'); }
function setDone(stage) { P().done[stage] = true; updateDots(); }
function updateDots() { STAGES.forEach(s => { const d = $(`.dot[data-d="${s}"]`); if (d) { d.classList.remove('run'); d.classList.toggle('done', !!P().done[s]); } }); }
function bindAction(sel, stage, liveId, fn) {
  const b = $(sel); if (!b) return;
  b.onclick = async () => { b.disabled = true; setDot(stage, 'run'); try { await fn(); } catch (e) { log('❌ ' + e.message, 'e'); const l = $(liveId); if (l) { l.className = 'live err'; l.textContent = '❌ ' + e.message; } } finally { b.disabled = false; updateDots(); } };
}

/* ---------- 단계 버튼 ---------- */
runStage1 = withProg('s1', runStage1); runReview = withProg('rv', runReview); runReviewFix = withProg('fx', runReviewFix, ['fx', 'ch']); runChapters = withProg('ch', runChapters); runChunks = withProg('ck', runChunks); runPlan = withProg('pl', runPlan); runPackage = withProg('s4', runPackage); runStage3Auto = withProg(null, runStage3Auto, ['ck', 'pl']);
bindAction('#s1-run', 's1', '#s1-live', runStage1);
$('#s1-next').onclick = () => { const p = P(); p.s2.input = p.s1.final; p.s2.review = ''; p.s2.final = ''; refreshBindings(); renderS2(); goto('s2'); };
$('#s2-pull').onclick = () => { const p = P(); if (!p.s1.final) return alert('①의 최종 대본이 아직 없습니다.'); p.s2.input = p.s1.final; refreshBindings(); };
bindAction('#s2-review', 's2', '#s2-live', async () => { await runReview(); if (P().s2.auto) await runReviewFix(); });
bindAction('#s2-chap', 's2', '#s2-live', () => runChapters());
$('#s2-chundo').onclick = () => undoChapters();
bindAction('#s2-fix', 's2', '#s2-live', runReviewFix);
$('#s2-next').onclick = async () => { try { await pullS3Script(); goto('s3'); } catch (e) { alert(e.message); } };
$('#s3-pull').onclick = async () => { try { await pullS3Script(); } catch (e) { alert(e.message); } };
$('#s3-parse').onclick = () => { try { s3Parsed(); saveNow(); renderParseInfo(); renderNums(); } catch (e) { alert(e.message); } };
bindAction('#s3-chunks', 's3', '#s3-live', runChunks);
bindAction('#s3-plan', 's3', '#s3-live', runPlan);
bindAction('#s3-all', 's3', '#s3-live', runStage3Auto);
$('#s3-planapply').onclick = () => { try { applyPlanJson(); } catch (e) { alert('JSON 오류: ' + e.message); } };
$('#s3-mkprompts').onclick = () => { if (!P().s3.plan) return alert('먼저 장면 설계를 실행하세요.'); buildPrompts(); };
bindAction('#s3-numsuggest', 's3', '#s3-live', suggestNums);
bindAction('#s3-narr', 's3', '#s3-narrinfo', runNarration);
$('#s1-gemcopy').onclick = async () => { updateGem(); if (!P().s1.ytUrl) { $('#s1-gemmsg').textContent = '먼저 유튜브 링크를 넣어주세요'; return; } await copyText($('#s1-gemout').value); $('#s1-gemmsg').textContent = '✓ 복사했어요! 제미나이에 붙여넣으세요'; };
$('#s3-bgmadd').onclick = () => $('#s3-bgmfile').click();
$('#s3-bgmfile').onchange = async e => { await addBgmFiles([...e.target.files]); e.target.value = ''; };
$('#s3-bgmvol').oninput = async e => { S.bgm = S.bgm || { vol: 12, tracks: [] }; S.bgm.vol = +e.target.value; $('#s3-bgmvolv').textContent = e.target.value; await idbSet('bgm:lib', S.bgm); };
$('#s3-narrdl').onclick = () => { if (!S.narr) return alert('생성된 내레이션이 없습니다.'); const files = S.narr.chunks.map((c, k) => { const bin = atob(c.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return { name: `narration_${String(k + 1).padStart(2, '0')}.mp3`, data: u8 }; }); download('narration_parts.zip', makeZip(files), 'application/zip'); };
$('#s3-narrclear').onclick = async () => { if (!confirm('생성된 내레이션을 지울까요? (다시 만들면 크레딧이 또 듭니다)')) return; await idbDel('narr:' + P().id); S.narr = null; P().s3.timing = null; renderNarr(); };
$('#s3-mkplayer').onclick = () => { try { const embed = P().s3.embedAudio !== false; const html = makePlayerHTML(embed); const nm = (P().name || 'documentary').replace(/[\\/:*?"<>|]/g, '_'); download(`${nm}_player.html`, html, 'text/html;charset=utf-8'); $('#s3-playerinfo').textContent = `플레이어 ${(html.length / 1048576).toFixed(1)}MB 생성 · 내레이션 ${embed && S.narr ? '포함' : '미포함'} · 타이밍 ${currentTiming(P().s3).source}`; } catch (e) { alert(e.message); } };
$('#s3-preview').onclick = () => { try { const html = makePlayerHTML(P().s3.embedAudio !== false); window.open(URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })), '_blank'); } catch (e) { alert(e.message); } };
$('#s4-pull').onclick = pullS4;
$('#s4-srtfrom3').onclick = () => { try { srtFrom3(); } catch (e) { alert(e.message); } };
$('#s4-srtfile').onchange = async e => { const f = e.target.files[0]; if (!f) return; P().s4.srt = await f.text(); refreshBindings(); saveNow(); $('#s4-srtinfo').textContent = `${parseSrt(P().s4.srt).length}개 자막을 불러왔습니다.`; e.target.value = ''; };
bindAction('#s4-run', 's4', '#s4-live', async () => { if (!P().s4.script.trim()) pullS4(); await runPackage(); });
bindAction('#s4-trans', 's4', '#s4-tlive', runTranslate);
$('#s4-transdl').onclick = () => window.__i18nZip ? download('multilang_subtitles.zip', window.__i18nZip, 'application/zip') : alert('이번 세션에 만든 zip이 없습니다. 번역을 다시 실행하세요.');

/* 복사 / 다운로드 */
document.addEventListener('click', async e => {
  const c = e.target.closest('[data-copy]'); if (c) { const [o, k] = resolveBind(c.dataset.copy); await copyText(getPath(o, k) || ''); const t = c.textContent; c.textContent = '복사됨 ✓'; setTimeout(() => c.textContent = t, 1200); return; }
  const d = e.target.closest('[data-dl]'); if (!d) return; const p = P(), k = d.dataset.dl, nm = (p.name || 'doc').replace(/[\\/:*?"<>|]/g, '_');
  if (k === 's1txt') download(`${nm}_수정대본.txt`, scriptWithSources(p.s1.final, p.s1.sources));
  else if (k === 's2txt') download(`${nm}_최종대본.txt`, scriptWithSources(p.s2.final, p.s2.sources));
  else if (k === 's4txt') download(`${nm}_업로드텍스트.txt`, s4Text());
  else if (['collage', 'image', 'video'].includes(k)) { const pr = p.s3.prompts || buildPrompts(); if (!pr) return alert('먼저 장면 설계를 실행하세요.'); download(`${k}_prompts.txt`, pr[k]); }
  else if (k === 'promptszip') { const pr = p.s3.prompts || buildPrompts(); if (!pr) return alert('먼저 장면 설계를 실행하세요.'); download('prompts.zip', makeZip(['collage', 'image', 'video'].map(x => ({ name: `${x}_prompts.txt`, data: pr[x] }))), 'application/zip'); }
});

/* ---------- 한큐 ---------- */
async function runAll() {
  const bs = [$('#s1-all'), $('#run-go'), $('#s1-run')], p = P();
  if (!(p.s1.orig || '').trim() || !(p.s1.draft || '').trim()) { const m = '원본 스크립트와 1차 대본을 둘 다 붙여넣어 주세요.'; const e = $('#run-status'); if (e) e.textContent = '⚠ ' + m; alert(m); return; }
  bs.forEach(b => b && (b.disabled = true));
  const say = m => { $('#all-status').textContent = m; const e = $('#run-status'); if (e) e.textContent = m; log(m); }; PROG.allOn = true; PROG.all0 = Date.now(); PROG.allMsg = ''; PROG.scope = null; PROG.log = []; PROG.logT0 = Date.now(); plog('▶ 한큐 시작', 'o'); PSTEPS.forEach(([k]) => { PROG.ov[k] = 'pend'; }); if (!(+(P().s2.chN === '' ? 5 : P().s2.chN) > 0)) delete PROG.ov.ch; if (!p.all.doS3) { delete PROG.ov.ck; delete PROG.ov.pl; } if (!p.all.doS4) delete PROG.ov.s4; progRender();
  try {
    say('▶ 한큐 ① 원본 분석·전체 수정…'); await runStage1();
    p.s2.input = p.s1.final; p.s2.review = ''; p.s2.final = ''; refreshBindings(); say('▶ 한큐 ② 1차 검수…'); await runReview();
    if (!p.all.autoApprove) { renderS2(); goto('s2'); PROG.allMsg = '✋ ② 검수 결과를 확인하고 «전체 수정 승인» 버튼을 눌러 주세요 (한큐 일시 중단)'; say('② 검수 결과를 확인하고 승인 버튼을 눌러 주세요. (한큐 일시 중단)'); return; }
    say('▶ 한큐 ② 승인 → 전체 수정…'); await runReviewFix();
    if (p.all.doS3) { say('▶ 한큐 ③ 대본 분해·자막 끊기·장면 설계·프롬프트…'); await pullS3Script(); await runStage3Auto(); }
    if (p.all.doS4) { say('▶ 한큐 ④ 제목·설명·태그…'); pullS4(); srtFrom3(); await runPackage(); }
    PROG.allMsg = '✅ 한큐 완료 (' + mmss(Date.now() - PROG.all0) + ') — 다음: ③ 탭에서 내레이션을 만들고 플레이어를 내려받아요'; say('✅ 한큐 완료 — ③에서 내레이션(ElevenLabs)을 만든 뒤 플레이어 HTML을 내려받고, ④에서 SRT를 다시 만들어 주세요.');
  } catch (e) { PROG.allMsg = '❌ 한큐 중단: ' + e.message; say('❌ 한큐 중단: ' + e.message); log('❌ ' + e.message, 'e'); }
  finally { PROG.allOn = false; Object.keys(PROG.ov).forEach(k => { if (PROG.ov[k] === 'pend') delete PROG.ov[k]; }); progRender(); bs.forEach(b => b && (b.disabled = false)); updateDots(); renderAll(); }
}
$('#s1-all').onclick = runAll; $('#run-go').onclick = runAll;
$('#run-zip').onclick = () => $('#pj-zip').onclick();
$$('[data-mins]').forEach(b => b.onclick = () => { P().s1.minutes = b.dataset.mins; saveSoon(); refreshBindings(); });
$$('[data-go-btn]').forEach(b => b.onclick = () => goto(b.dataset.goBtn));
$('#run-gemcopy').onclick = async () => { updateGem(); if (!P().s1.ytUrl) { $('#run-gemmsg').textContent = '먼저 위에 유튜브 링크를 넣어주세요'; return; } await copyText($('#run-gemout').value); $('#run-gemmsg').textContent = '✓ 복사했어요'; };
function renderRun() {
  const p = P(), box = $('#run-outlist'); if (!box) return; const fin = p.s2.final || p.s1.final;
  const row = (ok, t) => `${ok ? '✅' : '▫️'} ${t}`;
  box.innerHTML = [row(!!fin, `최종 대본 ${fin ? countChars(fin).toLocaleString() + '자' : '(아직)'}`), row(!!p.s3.prompts, '프롬프트(콜라주·이미지·영상)'), row(!!p.s4.pkg, '제목·설명·태그')].join('<br>');
  const m = $('#run-mode'); if (m) m.textContent = S.settings.manual ? '지금은 수동 모드예요(크레딧 0원). Claude 창이 뜨면 새 대화에 복붙 → 답변 붙여넣기 → 적용 하면 다음 단계가 이어져요.' : 'API 모드예요. 복붙 없이 끝까지 자동으로 돌지만 API 크레딧이 들어요.';
}

/* ---------- 프로젝트 ---------- */
function renderProjSel() { const s = $('#projSel'); s.innerHTML = Object.values(S.projects).sort((a, b) => b.created - a.created).map(p => `<option value="${p.id}" ${p.id === S.cur ? 'selected' : ''}>${esc(p.name)}</option>`).join(''); }
async function switchProject(id) { S.cur = id; saveNow(); renderAll(); await loadNarr(); }
$('#projSel').onchange = e => switchProject(e.target.value);
$('#btnNewProj').onclick = async () => { const nm = prompt('새 영상(프로젝트) 이름', '새 영상'); if (!nm) return; const p = newProject(nm); S.projects[p.id] = p; await switchProject(p.id); goto('s1'); };
$('#pj-del').onclick = async () => { if (!confirm(`'${P().name}' 프로젝트를 삭제할까요? (되돌릴 수 없습니다)`)) return; await idbDel('narr:' + S.cur); delete S.projects[S.cur]; if (!Object.keys(S.projects).length) { const p = newProject('첫 영상'); S.projects[p.id] = p; } await switchProject(Object.keys(S.projects)[0]); };
$('#pj-export').onclick = async () => { const p = clone(P()); const narr = await idbGet('narr:' + P().id); download(`${(p.name || 'project').replace(/[\\/:*?"<>|]/g, '_')}.sdh.json`, JSON.stringify({ app: 'science-doc-hub', v: 1, project: p, narr: narr || null }), 'application/json'); };
$('#pj-import').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); if (j.app !== 'science-doc-hub') throw new Error('허브 백업 파일이 아닙니다.'); const p = j.project; p.id = uid(); S.projects[p.id] = p; if (j.narr) await idbSet('narr:' + p.id, j.narr); await switchProject(p.id); log('프로젝트를 불러왔습니다.', 'o'); } catch (er) { alert(er.message); } e.target.value = ''; };
$('#pj-zip').onclick = () => {
  const p = P(), files = []; const nm = (p.name || 'doc').replace(/[\\/:*?"<>|]/g, '_');
  const fin = p.s2.final || p.s1.final; if (fin) files.push({ name: `${nm}_최종대본.txt`, data: scriptWithSources(fin, p.s2.sources || p.s1.sources) });
  if (p.s3.prompts) ['collage', 'image', 'video'].forEach(k => files.push({ name: `${k}_prompts.txt`, data: p.s3.prompts[k] }));
  if (p.s4.pkg) files.push({ name: `${nm}_업로드텍스트.txt`, data: s4Text() }); if (p.s4.srt) files.push({ name: 'subtitles_ko.srt', data: p.s4.srt });
  try { if (p.s3.plan) files.push({ name: `${nm}_player.html`, data: makePlayerHTML(false) }); } catch (e) { }
  if (!files.length) return alert('아직 내려받을 산출물이 없습니다.'); download(`${nm}_산출물.zip`, makeZip(files), 'application/zip');
};
$('#btnLog').onclick = () => $('#logbox').classList.toggle('on');

function renderAll() { renderRun(); progRender(); renderProjSel(); refreshBindings(); renderS1(); renderS2(); renderS3(); renderS4(); updateDots(); }

/* ---------- 시작 ---------- */
(async function init() {
  loadState(); const p = P(); if (!p.s1.cpm) p.s1.cpm = S.settings.cpm;
  if (!S.settings.manual && !S.settings.anthropicKey) { goto('settings'); }
  renderAll(); await loadNarr(); await loadBgm(); try { if (!S.settings.anthropicKey && !localStorage.getItem('sdh.guideSeen')) { goto('guide'); localStorage.setItem('sdh.guideSeen', '1'); } } catch (e) { } $('#s3-bgmvol').value = S.bgm.vol; $('#s3-bgmvolv').textContent = S.bgm.vol; log('허브 준비 완료. ' + (S.settings.manual ? '위 3가지 칸을 채우면 아래 복붙 목록이 완성돼요.' : '설정 탭에서 API 키를 확인하세요.'), 'o');
  window.__hub = { S, P, parseScript, normalizePlan, makePlayerHTML, buildPrompts, countChars, checkSources, qaScript, fitTags, tagLen, makeZip, parseSrt, claude, runStage1, runReview, runReviewFix, runChunks, runPlan, runPackage, runTranslate, runStage3Auto, buildSubCues, srtFrom3, pullS3Script, pullS4, runNarration, runChapters, undoChapters, paragraphsOf, loadNarr, addBgmFiles, loadBgm, renderAll, s3Parsed };
})();
