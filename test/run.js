// 허브 통합 테스트: 가짜 Claude/ElevenLabs 서버로 한큐 전체 + 플레이어 렌더/녹화 검증
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const OUT = require('path').join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const HUB = 'file://' + require('path').resolve(__dirname, '..', 'index.html');

// 테스트용 효과음(wav) base64
execSync(`ffmpeg -y -loglevel error -f lavfi -i "sine=frequency=330:duration=9" -ar 44100 -ac 1 ${OUT}/tone.mp3`);
const toneB64 = fs.readFileSync(`${OUT}/tone.mp3`).toString('base64');

const initScript = ({ toneB64 }) => {
  window.__reqs = []; const realFetch = window.fetch.bind(window); let fbFail = 0;
  const sse = (blocks, stop = 'end_turn') => {
    const ev = [];
    ev.push({ type: 'message_start', message: { id: 'm', usage: { input_tokens: 1200, output_tokens: 1 } } });
    blocks.forEach((b, i) => {
      if (b.type === 'text') { ev.push({ type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } }); for (let k = 0; k < b.text.length; k += 400) ev.push({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: b.text.slice(k, k + 400) } }); }
      else if (b.type === 'server_tool_use') { ev.push({ type: 'content_block_start', index: i, content_block: { type: 'server_tool_use', id: 'x' + i, name: 'web_search', input: {} } }); ev.push({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: '{"query":"test"}' } }); }
      else if (b.type === 'web_search_tool_result') ev.push({ type: 'content_block_start', index: i, content_block: b });
      ev.push({ type: 'content_block_stop', index: i });
    });
    ev.push({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 3400 } }); ev.push({ type: 'message_stop' });
    return new Response(ev.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  const withSearch = text => [{ type: 'server_tool_use' }, { type: 'web_search_tool_result', tool_use_id: 'x0', content: [{ type: 'web_search_result', url: 'https://www.nature.com/articles/real-1', title: 'Real' }] }, { type: 'text', text }];
  const mkScript = (n, tag) => { // 대략 n자 한국어 대본(문단 3개 + 챕터줄)
    const base = ['북극곰은 지구에서 가장 큰 육상 포식자입니다.', '이 동물은 얼음 위에서 물범을 사냥하며 살아갑니다.', '연구팀은 1,044마리의 개체를 추적했다고 보고했습니다.', '바다얼음이 줄어들면 사냥 기회도 함께 줄어듭니다.', '그래서 여름철에는 먹이를 거의 먹지 못하는 시기가 길어집니다.', '체온을 지키는 두꺼운 지방층은 이 시기에 에너지 저장고가 됩니다.', '과학자들은 이 변화를 위성 자료와 현장 조사로 확인했습니다.', '결국 얼음의 면적이 곰의 생존 시간을 정한다고 볼 수 있습니다.'];
    let s = [], len = 0, i = 0; while (len < n) { const t = base[i % base.length] + (i >= base.length ? ' ' + Math.floor(i / base.length) + '번째 보충 설명입니다.' : ''); s.push(t); len += t.length; i++; }
    const per = Math.ceil(s.length / 3); const paras = []; for (let k = 0; k < 3; k++) paras.push(s.slice(k * per, (k + 1) * per).join(' '));
    const cnt = () => (paras.join('')).length; let diff = n - cnt();
    if (diff > 0) paras[2] += ' ' + '가'.repeat(Math.max(0, diff - 1)) + '.'; else if (diff < 0) paras[2] = paras[2].slice(0, paras[2].length + diff - 1) + '.';
    return '#1. 얼음 위의 사냥꾼\n' + paras[0] + '\n\n#2. 녹아내리는 사냥터\n' + paras[1] + '\n\n' + paras[2];
  };
  window.__mkScript = mkScript;
  window.fetch = async (url, init) => {
    url = String(url);
    if (url.includes('elevenlabs.io')) {
      const body = JSON.parse(init.body); const T = body.text.length; const dur = 9;
      window.__reqs.push({ url, kind: 'el', chars: T });
      return new Response(JSON.stringify({ audio_base64: toneB64, alignment: { characters: [...body.text], character_start_times_seconds: [...body.text].map((_, i) => i / T * dur), character_end_times_seconds: [...body.text].map((_, i) => (i + 1) / T * dur) } }), { status: 200 });
    }
    if (!url.includes('api.anthropic.com')) return realFetch(url, init);
    const body = JSON.parse(init.body); const sys = typeof body.system === 'string' ? body.system : ''; const msgs = body.messages; const last = msgs[msgs.length - 1].content; const first = typeof msgs[0].content === 'string' ? msgs[0].content : '';
    window.__reqs.push({ url, kind: 'claude', model: body.model, hasFb: !!body.fallbacks, tools: (body.tools || []).map(t => t.type), thinking: body.thinking, effort: body.output_config && body.output_config.effort, key: init.headers['x-api-key'], dangerous: init.headers['anthropic-dangerous-direct-browser-access'], beta: init.headers['anthropic-beta'], nmsg: msgs.length, sysHead: sys.slice(0, 40), lastHead: String(last).slice(0, 40) });
    if (body.fallbacks && fbFail++ < 1) return new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'fallbacks: unknown field (mock)' } }), { status: 400 });
    const U = typeof last === 'string' ? last : '';
    if (sys.includes('분량 그대로, 오프닝 제외')) { // 챕터 나누기
      const N = +sys.match(/오프닝 제외 (\d+)개/)[1]; const K = +U.match(/paragraphs="(\d+)"/)?.[1] || +(first.match(/paragraphs="(\d+)"/) || [])[1];
      window.__chCalls = (window.__chCalls || 0) + 1; const n = window.__chCalls === 1 ? N - 1 : N; // 첫 응답은 일부러 틀리게(재시도 검증)
      const ch = []; for (let i = 0; i < n; i++) ch.push({ start: 2 + Math.floor(i * (K - 1) / N), title: i === 0 ? '5년을 굶고도 버텼다' : `#${i + 1}. ${i + 1}번째 이야기의 제목입니다.` });
      return sse([{ type: 'text', text: '```json\n' + JSON.stringify({ chapters: ch }) + '\n```' }]);
    }
    // 길이 보정 요청
    if (U.includes('앱이 코드로 센 현재 본문')) { const tag = sys.includes('<<<ANALYSIS>>>') ? 'S1' : 'S2'; const n = +U.match(/목표는 ([\d,]+)자/)[1].replace(/,/g, ''); return sse([{ type: 'text', text: '<<<FINAL_SCRIPT>>>\n' + mkScript(n, tag) }]); }
    if (sys.includes('방송 자막 편집자')) { // 자막 끊기
      const lines = U.split('\n').filter(l => /^S\d+:/.test(l)); const out = lines.map((l, k) => { const m = l.match(/^S(\d+):\s*(.*)$/); const t = m[2]; if (k === 2) return `S${m[1]}: 일부러 | 틀린 | 글자`; const sp = t.split(' '); const h = Math.ceil(sp.length / 2); return `S${m[1]}: ${sp.slice(0, h).join(' ').replace(/[.,]/g, '')} | ${sp.slice(h).join(' ').replace(/[.,]/g, '')}`; }); return sse([{ type: 'text', text: out.join('\n') }]);
    }
    if (sys.includes('영상 연출가')) { // 장면 설계
      const sents = [...U.matchAll(/\[S(\d+)\] (.+)/g)].map(m => ({ i: +m[1], t: m[2] })); const N = sents.length; const w = i => sents[i - 1].t.split(' ')[0]; const w2 = i => sents[i - 1].t.split(' ')[1];
      const sc = []; let i = 1, k = 0;
      while (i <= N) { const to = Math.min(N, i + 1); const kind = k % 5; let s;
        if (kind === 0) s = { from: i, to, layer: { kind: 'image', n: 1, cam: 'zoom-in' }, stickers: [{ n: 1, at: w(i), x: 0.78, y: 0.5, w: 0.22, rot: -3 }, { n: 9, at: w(i), x: 0.2, y: 0.5, w: 0.2 }], els: [{ t: 'label', text: '얼음 위 포식자', at: w2(i), x: 0.3, y: 0.2, w: 0.3, rot: -2 }] };
        else if (kind === 1) s = { from: i, to, layer: { kind: '2d', tone: 3 }, els: [{ t: 'title', text: '사냥의 조건', at: w(i), x: 0.5, y: 0.2, w: 0.7 }, { t: 'counter', to: 1044, from: 0, unit: '마리', label: '추적한 개체 수', at: w2(i), x: 0.3, y: 0.5, w: 0.34 }, { t: 'bars', items: [{ name: '봄', v: 80 }, { name: '여름', v: 20 }], unit: '%', at: w2(i), x: 0.7, y: 0.5, w: 0.4, h: 0.4 }] };
        else if (kind === 2) s = { from: i, to, layer: { kind: 'video', n: 1 }, els: [] };
        else if (kind === 3) s = { from: i, to, layer: { kind: 'image', n: 2, cam: 'pan-left' }, stickers: [], els: [{ t: 'card', title: '메모', body: '바다얼음이 줄면 사냥 기회도 줄어듭니다', at: w(i), x: 0.5, y: 0.6, w: 0.5 }] };
        else s = { from: i, to, layer: { kind: '2d', tone: 6 }, els: [{ t: 'region', label: '사냥터', at: w(i), x: 0.35, y: 0.45, rx: 0.16, ry: 0.18, seed: 4 }, { t: 'route', points: [{ x: 0.2, y: 0.7, label: '출발' }, { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.3, label: '도착' }], at: w2(i) }, { t: 'flow', steps: ['얼음', '물범', '사냥'], dir: 'row', at: w2(i), x: 0.5, y: 0.2, w: 0.6 }, { t: 'timeline', points: [{ label: '봄' }, { label: '여름', sub: '금식' }], at: w(i), x: 0.5, y: 0.65, w: 0.5 }, { t: 'arrow', x: 0.3, y: 0.3, x2: 0.45, y2: 0.4, label: '이동', at: w2(i) }] };
        sc.push(s); i = to + 1; k++; }
      sc[1].els[0].at = '없는단어'; // at 검증 테스트
      const j = { concept: '차가운 청회색 한지 위의 만화풍 다큐', identity: { paper: '#e9dcc0', ink: '#1a1a1a', accent: '#c8451d', accent2: '#f0c030', dark: '#15110e' }, assets: { images: [{ n: 1, variant: 'comic', prompt: 'A polar bear on pack ice at dusk, wide shot' }, { n: 2, variant: 'bw', prompt: 'Portrait of a 1950s arctic researcher' }, { n: 3, variant: 'comic', prompt: '한글이 섞인 프롬프트' }], videos: [{ n: 1, prompt: 'A polar bear walks across ice, slow dolly shot' }], collages: [{ n: 1, name: '북극곰', prompt: 'A polar bear standing, full body' }, { n: 2, name: '물범', prompt: 'A seal' }] }, scenes: sc };
      return sse([{ type: 'text', text: '```json\n' + JSON.stringify(j) + '\n```' }]);
    }
    if (sys.includes('Translate the Korean YouTube video title')) return sse([{ type: 'text', text: JSON.stringify({ en: 'Polar Bears: ' + 'x'.repeat(10), ru: 'Y'.repeat(130), es: 'Osos', vi: 'Gau', de: 'Eisbaeren', ja: 'シロクマ' }) }]);
    if (sys.includes('Shorten this')) return sse([{ type: 'text', text: 'Короткий заголовок' }]);
    if (sys.includes('professional subtitle translator')) { const arr = JSON.parse(U); const lang = (sys.match(/into (\w+)/) || [])[1]; return sse([{ type: 'text', text: JSON.stringify(arr.map(t => `[${lang}] ${t}`)) }]); }
    if (sys.includes('검색 태그를 추가합니다')) return sse([{ type: 'text', text: JSON.stringify(['북극곰생태', '해빙감소', '북극탐사', '야생동물다큐', '포식자사냥', '기후변화북극']) }]);
    if (sys.includes('한국어 TTS가')) return sse([{ type: 'text', text: JSON.stringify({ 3: '연구팀은 천사십사 마리의 개체를 추적했다고 보고했습니다.' }) }]);
    if (U.includes('<SRT_CUES>')) { // 패키지
      const tags = []; for (let k = 0; k < 120; k++) tags.push('북극곰태그' + k);
      const j = { pattern: '구체적 생물명 + 반전', titles: [{ text: '북극곰은 왜 굶는가 과학자들이 밝힌 얼음의 비밀', recommended: true, hasScientist: true, why: 'a' }, { text: '북극 최강 포식자가 무너지는 이유', recommended: false, why: 'b' }, { text: '녹는 얼음 위에서 벌어지는 생존 게임', recommended: false, why: 'c' }], description: { p1: '도입', p2: '원리', p3: '핵심', p4: '마무리', source_note: '공식 자료를 참고했습니다.' }, hashtags: Array.from({ length: 16 }, (_, k) => '#북극곰' + k), tags, chapters: [{ cue: 3, title: '도입' }, { cue: 1, title: '시작' }, { cue: 8, title: '사냥' }, { cue: 14, title: '변화' }, { cue: 20, title: '결론' }] };
      return sse([{ type: 'text', text: '```json\n' + JSON.stringify(j) + '\n```' }]);
    }
    if (sys.includes('<<<ANALYSIS>>>')) { // ① 수정
      const n = +sys.match(/목표 글자 수: ([\d,]+)자/)[1].replace(/,/g, ''); const text = '<<<ANALYSIS>>>\n## 1. 원본 핵심 분석\n| 항목 | 내용 |\n|---|---|\n| 주제 | 북극곰 |\n\n<<<FINAL_SCRIPT>>>\n' + mkScript(Math.round(n * 0.8), 'S1') + '\n\n<<<VERIFY>>>\n사실 확인 완료\n\n<<<SOURCES>>>\n- 개체 수 확인 — https://www.nature.com/articles/real-1\n- 가짜 링크 — https://example.org/fake';
      return sse(withSearch(text));
    }
    if (sys.includes('1차 검수 결과는 이미 제공') || msgs.length === 3) { const n = +U.match(/입력 대본 ([\d,]+)자/)[1].replace(/,/g, ''); return sse(withSearch('<<<FINAL_SCRIPT>>>\n' + mkScript(n, 'S2') + '\n\n<<<CHANGES>>>\n- 수치 수정\n\n<<<SOURCES>>>\n- 사실 확인 — https://www.nature.com/articles/real-1')); }
    if (U.startsWith('<SCRIPT>')) return sse(withSearch('## 1. 전체 평가\n좋습니다.\n\n전체 검수가 완료되었습니다. 지적한 문제점과 팩트 오류를 반영해 대본 전체를 수정해 드릴까요?'));
    return sse([{ type: 'text', text: '(mock: 알 수 없는 요청) ' + sys.slice(0, 50) }]);
  };
  window.confirm = () => true; window.alert = m => { (window.__alerts = window.__alerts || []).push(m); }; window.prompt = () => '테스트 영상';
};

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push('PAGEERR ' + e.message)); page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await page.addInitScript(initScript, { toneB64 });
  await page.goto(HUB); await page.waitForTimeout(500);
  const ok = (c, m) => console.log((c ? '  PASS ' : '  FAIL ') + m); let failed = 0; const A = (c, m) => { ok(c, m); if (!c) failed++; };

  // 설정
  await page.evaluate(() => { const S = window.__hub.S; S.settings.anthropicKey = 'sk-ant-test'; S.settings.manual = false; S.settings.elKey = 'el-test'; });
  await page.click('#nav [data-go="s1"]');
  const orig = '00:01 북극곰은 큰 동물이다\n00:05 얼음 위에서 물범을 잡는다\n'.repeat(5);
  await page.evaluate(({ orig }) => { const p = window.__hub.P(); p.s1.orig = orig; p.s1.draft = window.__mkScript(330); p.s1.minutes = ''; window.__hub.renderAll(); }, { orig });

  // 분량 미선택 시 거부
  await page.click('#s1-run'); await page.waitForTimeout(300);
  A((await page.textContent('#s1-live')).includes('영상 분량'), '분량 미선택이면 실행 거부');

  // 복붙 목록
  await page.click('#nav [data-go="run"]');
  const rlA = await page.evaluate(() => { const p = window.__hub.P(); window.__rlSave = { o: p.s1.orig, d: p.s1.draft, m: p.s1.minutes, c: p.s1.cpm, y: p.s1.ytUrl }; p.s1.ytUrl = 'https://youtu.be/MAyr4Lcf3sc'; p.s1.minutes = 20; p.s1.cpm = 350; p.s1.orig = '원본-마커-ABC'; p.s1.draft = '제미나이-마커-XYZ'; p.run = { res: {}, done: {} }; window.__hub.renderAll(); return document.querySelector('#rl-t-p1').value; });
  A(rlA.includes('watch?v=MAyr4Lcf3sc') && rlA.includes('7,000자') && rlA.includes('원본-마커-ABC') && rlA.includes('제미나이-마커-XYZ'), '복붙 목록: 1단계 프롬프트에 링크·분량·원본·1차 대본 자동 반영');
  await page.fill('#p-run textarea[data-bind="p.run.res.s1"]', '가'.repeat(7000) + '\n\n출처\n1. 어쩌구');
  const rlc1 = await page.textContent('#rl-c-s1'); const p2a = await page.inputValue('#rl-t-p2a');
  A(/7,000자/.test(rlc1) && /✓/.test(rlc1) && p2a.includes('가가가가'), '복붙 목록: 1단계 글자 수 점검 + 결과가 2단계 프롬프트에 자동 반영');
  await page.fill('#p-run textarea[data-bind="p.run.res.s2a"]', '나'.repeat(7010) + '\n\n출처\n1. 어쩌구');
  await page.fill('#p-run textarea[data-bind="p.run.res.s2b"]', '나'.repeat(1000) + '\n#1. 하나\n' + '나'.repeat(1500) + '\n#2. 둘\n' + '나'.repeat(1500) + '\n#3. 셋\n' + '나'.repeat(1000) + '\n#4. 넷\n' + '나'.repeat(1010) + '\n#5. 다섯\n' + '나'.repeat(1000) + '\n\n출처\n1. 어쩌구');
  const rlc2b = await page.textContent('#rl-c-s2b'); const p31 = await page.inputValue('#rl-t-p31');
  A(/챕터 5개/.test(rlc2b) && /본문 글자 수 그대로/.test(rlc2b) && p31.includes('#3. 셋'), '복붙 목록: 챕터 5개·본문 글자 수 동일 점검, 3단계 프롬프트에 최종 대본 반영');
  await page.fill('#p-run textarea[data-bind="p.run.res.s4"]', '제목\n태그,' + Array.from({ length: 70 }, (_, i) => '키' + i).join(',') + '\n#a1 #a2 #a3 #a4 #a5 #a6 #a7 #a8 #a9 #a10 #a11 #a12 #a13 #a14');
  const rlc4 = await page.textContent('#rl-c-s4'); A(/해시태그 14개/.test(rlc4) && /태그 7\d개/.test(rlc4), '복붙 목록: 해시태그·태그 글자 수 점검');
  await page.evaluate(() => { window.__opened = []; window.open = u => { window.__opened.push(u); return {}; }; });
  await page.click('[data-rlopen="p4"]'); await page.waitForTimeout(150);
  const rlOpen = await page.evaluate(() => window.__opened[0] || ''); A(/^https:\/\/claude\.ai\/new/.test(rlOpen), '복붙 목록: 복사하고 claude.ai 새 대화 열기');
  await page.evaluate(() => { const p = window.__hub.P(); p.run = { res: {}, done: {} }; const sv = window.__rlSave; p.s1.orig = sv.o; p.s1.draft = sv.d; p.s1.minutes = sv.m; p.s1.cpm = sv.c; p.s1.ytUrl = sv.y; window.__hub.renderAll(); });
  await page.click('#nav [data-go="s1"]');
  // 한큐
  await page.fill('#p-s1 input[data-bind="p.s1.minutes"]', '1'); await page.evaluate(() => { const p = window.__hub.P(); p.s1.cpm = 350; p.all = { autoApprove: true, doS3: true, doS4: true }; p.s2.chN = 0; window.__hub.renderAll(); });
  await page.click('#nav [data-go="run"]'); await page.evaluate(() => { document.querySelector('#run-auto').open = true; }); await page.click('#run-go'); await page.waitForFunction(() => /한큐 완료|한큐 중단/.test(document.querySelector('#all-status').textContent), null, { timeout: 60000 });
  console.log('status:', await page.textContent('#all-status'));
  const st = await page.evaluate(() => { const p = window.__hub.P(); return { s1: p.s1.stats, s1len: window.__hub.countChars(p.s1.final), s2: p.s2.stats, s2len: window.__hub.countChars(p.s2.final), seen: p.s1.seen, plan: !!p.s3.plan, sc: p.s3.plan && p.s3.plan.scenes.length, warns: p.s3.plan && p.s3.plan.warns, prompts: p.s3.prompts, tags: p.s4.tags, tl: window.__hub.tagLen(p.s4.tags.split(',')), desc: p.s4.desc, pkg: p.s4.pkg, chunks: p.s3.chunks, srt: p.s4.srt }; });
  A(/한큐 완료/.test(await page.textContent('#all-status')), '한큐 ①→④ 완료');
  A(Math.abs(st.s1len - 350) <= 350 * 0.03, `① 글자 수 보정 루프 → ${st.s1len}자 (목표 350 ±3%)`);
  A(Math.abs(st.s2len - st.s2.base) <= st.s2.base * 0.03, `② 최종 ${st.s2len}자 (입력 ${st.s2.base} ±3%)`);
  const reqs = await page.evaluate(() => window.__reqs);
  const c1 = reqs.filter(r => r.kind === 'claude');
  A(c1[0].hasFb === true && c1[1].hasFb === false, 'fallbacks 400 → 자동으로 제외하고 재시도');
  A(c1.every(r => r.key === 'sk-ant-test' && r.dangerous === 'true'), 'x-api-key / 브라우저 직접호출 헤더');
  A(c1.every(r => r.thinking && r.thinking.type === 'adaptive'), 'thinking adaptive');
  A(c1.some(r => r.tools.includes('web_search_20260318')), '웹 검색 도구(web_search_20260318) 사용');
  A(c1.filter(r => r.sysHead.startsWith('# 과학 다큐')||true).length > 5, `Claude 호출 ${c1.length}회`);
  A((st.seen || []).some(u => u.includes('nature.com')), '검색 결과 URL 수집');
  const srcHtml = await page.innerHTML('#s1-sources'); A(srcHtml.includes('검색으로 확인됨') && srcHtml.includes('검색 결과에 없던 링크'), '출처 링크 검증(실제 링크 ✓ / 가짜 링크 ⚠)');
  A(st.plan && st.sc > 3, `장면 설계 ${st.sc}개`);
  A(st.warns.some(w => w.includes('없는 콜라주9')) && st.warns.some(w => w.includes('없는단어')), '설계 검증: 없는 콜라주 제거 · 없는 at 처리');
  A(st.prompts.image.includes('[이미지1]') && st.prompts.image.includes('[이미지2]') && st.prompts.collage.startsWith('[콜라주1]\n') && st.prompts.video.startsWith('[영상1]\n'), '프롬프트 TXT 형식 ([이미지N] 한 줄 + 한 문단)');
  A(st.prompts.image.split('[이미지2]')[1].includes('black-and-white archival'), '흑백 카드 꼬리말 적용');
  A(Object.keys(st.chunks).length >= 8 && st.chunks[3].join('').replace(/\s/g, '') !== '일부러틀린글자', '자막 끊기 + 불일치 문장 자동분할 폴백');
  A(st.tl <= 500 && st.tl > 440, `검색 태그 ${st.tags.split(',').length}개 · ${st.tl}자 (≤500)`);
  A((st.desc.match(/#북극곰/g) || []).length === 14 && st.desc.trim().endsWith('#북극곰13'), '설명 맨 아래 해시태그 14개');
  A(/00:00 시작/.test(st.desc), '챕터 타임라인 첫 항목 00:00');
  A(st.pkg.titles.filter(t => t.hasScientist).length === 1, "제목 3개 중 '과학자' 포함 1개");
  console.log('--- 설명란 ---\n' + st.desc.slice(0, 700));

  // 내레이션
  await page.click('#nav [data-go="s3"]'); await page.click('#s3-numsuggest'); await page.waitForTimeout(1200);
  A((await page.evaluate(() => window.__hub.P().s3.ttsMap[3] || '')).includes('천사십사'), '숫자 읽기 제안');
  await page.click('#s3-narr'); await page.waitForFunction(() => document.querySelector('#s3-narrinfo').textContent.includes('내레이션') && document.querySelector('#s3-narrinfo .good'), null, { timeout: 30000 });
  const nr = await page.evaluate(() => { const n = window.__hub.S.narr; return { chunks: n.chunks.length, src: n.timing.source, total: n.timing.total, st0: n.timing.start.slice(0, 3), el: window.__reqs.filter(r => r.kind === 'el').map(r => r.chars) }; });
  A(nr.src === 'alignment' && nr.chunks >= 1, `내레이션 ${nr.chunks}조각 · 정렬 타이밍 · 총 ${nr.total.toFixed(1)}초 · 요청 글자 ${nr.el}`);
  A(nr.el.every(c => c <= 4500), '내레이션 덩어리 4,500자 이하(문단 경계)');

  // SRT & 번역
  await page.click('#nav [data-go="s4"]'); await page.click('#s4-srtfrom3'); const srt = await page.evaluate(() => window.__hub.P().s4.srt);
  const cues = await page.evaluate(srt => window.__hub.parseSrt(srt), srt); A(cues.length > 10 && cues[0].a >= 2 - 0.01, `SRT ${cues.length}개 · 첫 자막 ${cues[0].a.toFixed(2)}초 (챕터 카드 2초 반영)`);
  await page.evaluate(() => { document.querySelectorAll('#s4-langs input').forEach((x, i) => x.checked = i < 3); });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#s4-trans')]); const zp = path.join(OUT, 'multi.zip'); await dl.saveAs(zp);
  const lst = execSync(`python3 -c "import zipfile;z=zipfile.ZipFile('${zp}');print(z.testzip());[print(n,len(z.read(n))) for n in z.namelist()];print(z.read('titles.txt').decode()[:400]);import re;a=z.read('subtitles_ko.srt').decode();b=z.read('subtitles_en.srt').decode();ts=lambda s:re.findall(r'\\\\d\\\\d:\\\\d\\\\d:\\\\d\\\\d,\\\\d{3} --> [\\\\d:,]+',s);print('TS_SAME',ts(a)==ts(b),len(ts(a)))"`).toString(); console.log(lst);
  A(lst.includes('TS_SAME True') && lst.includes('subtitles_ru.srt') && lst.includes('None'), '다국어 zip 유효 · 타임스탬프 동일');
  A(lst.includes('Короткий заголовок'), '100자 초과 제목 자동 단축');

  const pr0 = await page.evaluate(() => ({ done: document.querySelectorAll('#prog .pchip.done').length, err: document.querySelectorAll('#prog .pchip.err').length, line: document.querySelector('#prog .pline').textContent }));
  console.log('progress', JSON.stringify(pr0)); A(pr0.done >= 6 && pr0.err === 0 && /한큐 완료/.test(pr0.line), '진행 현황: 한큐 후 6~7단계 ✅, 완료 문구 표시');
  // 수동 모드: API를 부르지 않고 복사·붙여넣기 창으로 응답을 받는다
  const nreq = await page.evaluate(() => window.__reqs.length);
  const man = await (async () => {
    await page.evaluate(() => { window.__hub.S.settings.manual = true; window.__manP = window.__hub.claude({ stage: 's4', system: 'SYS-지시', messages: [{ role: 'user', content: 'USER-내용' }], search: true }).then(r => window.__manR = r.text, e => window.__manE = e.message); });
    await page.waitForSelector('#man-modal'); const progWait = await page.evaluate(() => ({ line: !!document.querySelector('#prog .pline.wait'), chips: document.querySelectorAll('#man-prog .pchip').length, txt: document.querySelector('#prog .pline').textContent.slice(0, 60) })); const prompt = await page.inputValue('#man-prompt'); const okDisabled = await page.isDisabled('#man-ok');
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return {}; }; try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__clip = t; }, readText: async () => '<<<FINAL_SCRIPT>>>\n클립보드 답변' }, configurable: true }); } catch (e) {} });
    await page.click('#man-open'); await page.waitForTimeout(200);
    const openInfo = await page.evaluate(() => ({ url: window.__opened[0], clip: (window.__clip || '').length, info: document.querySelector('#man-info').textContent }));
    await page.click('#man-paste'); await page.waitForTimeout(200);
    const pasted = await page.inputValue('#man-ans'); const okEn = !(await page.isDisabled('#man-ok'));
    await page.click('#man-ok'); await page.waitForTimeout(200);
    const r1 = await page.evaluate(() => window.__manR);
    // 자동 열기: 사용자 활성 상태이면 창이 뜨자마자 복사+새 탭
    await page.evaluate(() => { window.__opened.length = 0; try { Object.defineProperty(navigator, 'userActivation', { value: { isActive: true }, configurable: true }); } catch (e) { } window.__manP = window.__hub.claude({ stage: 's1', skippable: true, system: 'S3', messages: [{ role: 'user', content: 'U4' }] }).catch(e => window.__manE = (e.manualSkip ? 'SKIP:' : '') + e.message); });
    await page.waitForSelector('#man-modal'); await page.waitForTimeout(300);
    const autoOpen = await page.evaluate(() => window.__opened.slice()); await page.click('#man-skip'); await page.waitForTimeout(100);
    await page.evaluate(() => { try { Object.defineProperty(navigator, 'userActivation', { value: { isActive: false }, configurable: true }); } catch (e) { } });
    await page.evaluate(() => { window.__manP = window.__hub.claude({ stage: 's1', skippable: true, system: 'S2', messages: [{ role: 'user', content: 'U2' }, { role: 'assistant', content: 'A2' }, { role: 'user', content: 'U3' }] }).catch(e => window.__manE = (e.manualSkip ? 'SKIP:' : '') + e.message); });
    await page.waitForSelector('#man-modal'); const p2 = await page.inputValue('#man-prompt'); await page.click('#man-skip'); await page.waitForTimeout(200);
    const e2 = await page.evaluate(() => window.__manE);
    // 실제 단계(챕터 나누기)를 수동으로
    await page.evaluate(() => { const p = window.__hub.P(); window.__keepFinal = p.s2.final; const paras = []; for (let i = 1; i <= 8; i++) paras.push('문단 ' + i + ' 입니다. 북극곰은 얼음 위에서 사냥합니다.'); p.s2.final = paras.join('\n\n'); p.s2.chN = 2; window.__chP = window.__hub.runChapters().then(() => window.__chDone = true, e => window.__chErr = e.message); });
    await page.waitForSelector('#man-modal'); await page.fill('#man-ans', '```json\n{"chapters":[{"start":3,"title":"처음 이야기"},{"start":6,"title":"두번째 이야기"}]}\n```'); await page.click('#man-ok'); await page.waitForTimeout(400);
    const ch2 = await page.evaluate(() => { const p = window.__hub.P(); const f = p.s2.final; const o = { done: window.__chDone, err: window.__chErr, heads: f.split('\n').filter(l => /^#\d/.test(l)) }; p.s2.final = window.__keepFinal; p.s2.chN = 0; window.__hub.S.settings.manual = false; return o; });
    return { autoOpen, openInfo, pasted, okEn, pw: progWait, after: await page.evaluate(() => !document.querySelector('#prog .pline.wait')), prompt, okDisabled, r1, p2, e2, ch2, calls: (await page.evaluate(() => window.__reqs.length)) - nreq };
  })();
  A(man.prompt.includes('SYS-지시') && man.prompt.includes('USER-내용') && man.prompt.includes('웹 검색'), '수동 모드: 프롬프트(지시문+요청+검색 안내) 생성');
  A(man.okDisabled && man.r1.includes('클립보드 답변'), '수동 모드: 붙여넣기 전엔 적용 비활성, 적용하면 응답으로 사용');
  A(/^https:\/\/claude\.ai\/new/.test(man.openInfo.url || '') && man.openInfo.clip > 20 && man.okEn && man.pasted.includes('클립보드 답변'), '수동 모드: 한 번에 복사+claude.ai 새 대화 열기, 답변 붙여넣기 버튼');
  A(man.autoOpen.length === 1 && /^https:\/\/claude\.ai\/new/.test(man.autoOpen[0]), '수동 모드: 다음 창이 뜨면 새 대화 자동 열기');
  A(man.p2.includes('[Claude의 이전 답변]') && man.e2.startsWith('SKIP:'), '수동 모드: 다중 대화 프롬프트 + 보정 건너뛰기');
  A(man.ch2.done && man.ch2.heads.length === 2 && man.ch2.heads[0] === '#1. 처음 이야기', '수동 모드로 챕터 나누기 완료');
  A(man.pw && man.pw.line && man.pw.chips === 7 && man.after, '진행 현황: 수동 모드 대기 시 ✋ 안내 + 팝업 안에도 표시 + 적용 후 해제');
  A(man.calls === 0, '수동 모드에서 API 호출 0건');

  // 모델·노력 수준 설정
  const ms = await page.evaluate(async () => {
    const h = window.__hub, st = h.S.settings, last = () => window.__reqs[window.__reqs.length - 1], out = {};
    out.def = { model: st.model, effort: st.effort }; out.firstReq = window.__reqs.filter(r => r.kind === 'claude').slice(0, 3).map(r => r.model + '/' + r.effort);
    const call = async stage => { try { await h.claude({ stage, system: 'x', messages: [{ role: 'user', content: 'hi' }], search: false }); } catch (e) { } return last(); };
    let r = await call('s4'); out.noOverride = r.model + '/' + r.effort;
    st.stageCfg = { s4: { model: 'claude-opus-5-5', effort: 'max' }, s3: { effort: 'low' } };
    r = await call('s4'); out.s4 = r.model + '/' + r.effort; r = await call('s3'); out.s3 = r.model + '/' + r.effort; r = await call('s1'); out.s1 = r.model + '/' + r.effort;
    st.stageCfg = {}; return out;
  });
  console.log('model cfg', JSON.stringify(ms));
  A(ms.def.model === 'claude-sonnet-5-5' && ms.def.effort === 'high', '기본값 Sonnet 5.5 · 노력 높음(high)');
  A(ms.firstReq.every(x => x.startsWith('claude-sonnet-5-5/')), '실제 요청도 Sonnet 5.5로 전송');
  A(ms.noOverride === 'claude-sonnet-5-5/high' && ms.s4 === 'claude-opus-5-5/max' && ms.s3 === 'claude-sonnet-5-5/low' && ms.s1 === 'claude-sonnet-5-5/high', '단계별 모델·노력 수준 설정이 적용됨');

  // ② 챕터 나누기 (분량 그대로 · 오프닝 제외 5개)
  const ch = await page.evaluate(async () => {
    const h = window.__hub, p = h.P(), keep = p.s2.final; const paras = []; for (let i = 1; i <= 12; i++) paras.push(`이것은 ${i}번째 문단입니다. ` + '북극곰은 얼음 위에서 사냥합니다. '.repeat(3 + (i % 4)).trim());
    p.s2.final = '#1. 예전 제목\n' + paras.join('\n\n'); p.s2.chN = 5; const nb = h.countChars(paras.join(''));
    await h.runChapters(); const f = p.s2.final; const heads = f.split('\n').filter(l => /^#\d+\./.test(l));
    const out = { calls: window.__chCalls, heads, na: h.countChars(f), nb, firstLine: f.split('\n')[0], info: !!p.s2.chInfo, panel: document.querySelector('#s2-chinfo').textContent.length > 20 };
    h.undoChapters(); out.undone = !/^#\d+\./m.test(p.s2.final) && h.countChars(p.s2.final) === nb; p.s2.final = keep; p.s2.chN = 0; return out;
  });
  console.log('chapters', JSON.stringify(ch));
  A(ch.heads.length === 5 && ch.heads.every((l, i) => l.startsWith(`#${i + 1}. `)), '챕터 5개 제목 줄 생성(#1.~#5.)');
  A(ch.na === ch.nb, `분량 그대로 ${ch.nb}자 → ${ch.na}자`);
  A(!ch.firstLine.startsWith('#'), '오프닝은 제목 없이 시작'); A(ch.heads[0] === '#1. 5년을 굶고도 버텼다' && ch.heads[1] === '#2. 2번째 이야기의 제목입니다', '제목 앞 번호·# 정리, 숫자로 시작하는 제목은 보존');
  A(ch.calls === 2, '규칙 어긋난 첫 응답 → 자동 재시도');
  A(ch.undone && ch.panel, '챕터 해제 · 결과 패널');

  // 플레이어 다운로드
  await page.click('#nav [data-go="s3"]');
  const mp3s = [1, 2].map(k => { const f = path.join(OUT, `bgm${k}.mp3`); execSync(`ffmpeg -y -v error -f lavfi -i sine=frequency=${220 * k}:duration=20 -b:a 128k ${f}`); return f; });
  await page.setInputFiles('#s3-bgmfile', mp3s); await page.waitForTimeout(1500);
  A(await page.evaluate(() => window.__hub.S.bgm.tracks.length) === mp3s.length, `BGM ${mp3s.length}곡 등록(IndexedDB)`);
  const [pdl] = await Promise.all([page.waitForEvent('download'), page.click('#s3-mkplayer')]); const pp = path.join(OUT, 'player.html'); await pdl.saveAs(pp);
  console.log('player size', (fs.statSync(pp).size / 1024).toFixed(0), 'KB');
  await page.screenshot({ path: path.join(OUT, 'hub_s3.png'), fullPage: false });
  A(errs.filter(e => !e.includes('fonts.googleapis')).length === 0, '허브 콘솔 오류 없음 ' + JSON.stringify(errs.slice(0, 3)));

  // ===== 플레이어 =====
  const pg = await ctx.newPage(); const perrs = []; pg.on('pageerror', e => perrs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !m.text().includes('ERR_') && !m.text().includes('fonts')) perrs.push(m.text()); });
  await pg.goto('file://' + pp); await pg.waitForTimeout(800);
  const mk = async (type, n, color) => pg.evaluate(async ({ type, n, color }) => {
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d');
    if (type === 'collage') { x.clearRect(0, 0, 1280, 720); x.fillStyle = color; x.beginPath(); x.ellipse(640, 360, 300, 200, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillRect(560, 300, 60, 60); }
    else { const g = x.createLinearGradient(0, 0, 1280, 720); g.addColorStop(0, color); g.addColorStop(1, '#223'); x.fillStyle = g; x.fillRect(0, 0, 1280, 720); x.fillStyle = 'rgba(255,255,255,.8)'; x.font = '90px sans-serif'; x.fillText(type + n, 80, 200); x.fillRect(200 + n * 60, 300, 400, 200); }
    const b = await new Promise(r => c.toBlob(r, 'image/png')); return window.__player.attach(type, n, new File([b], `${type}${n}.png`, { type: 'image/png' }));
  }, { type, n, color });
  await mk('image', 1, '#2a6f8f'); await mk('image', 2, '#777'); await mk('collage', 1, '#e8d8c0'); await pg.waitForTimeout(400);
  const info = await pg.evaluate(() => ({ M: window.__player.Mtotal, scenes: window.__player.scenes.length, subs: window.__player.SUBS.length, t: document.querySelector('#info').textContent }));
  console.log('player', JSON.stringify(info));
  const shots = [['ch1', 0.8], ['s1', 4.5], ['s2', 9], ['s3', 13], ['s4', 17.5], ['s5', 22]];
  for (const [nm, t] of shots) { await pg.evaluate(t => window.__player.seekM(t), t); await pg.waitForTimeout(450); await pg.locator('#cv').screenshot({ path: path.join(OUT, `p_${nm}.png`) }); }
  A(perrs.length === 0, '플레이어 오류 없음 ' + JSON.stringify(perrs.slice(0, 3)));

  // 녹화 (짧게: 마지막 6초 구간만 확인하기 위해 처음부터 끝까지 실제 길이로)
  await pg.evaluate(() => { document.querySelector('#hideTags').checked = true; });
  const total = info.M; console.log('녹화 시작, 총', total.toFixed(1), '초');
  const [rdl] = await Promise.all([pg.waitForEvent('download', { timeout: (total + 40) * 1000 }), pg.click('#bRec')]); const wp = path.join(OUT, 'rec.webm'); await rdl.saveAs(wp);
  const probe = execSync(`ffprobe -v error -show_entries format=duration:stream=codec_name,width,height -of default=nw=1 ${wp}`).toString().replace(/\n/g, ' ');
  console.log('ffprobe:', probe); const dur = +(probe.match(/duration=([\d.]+)/) || [])[1];
  A(dur > total - 2 && dur < total + 3, `webm 길이 ${dur}s (목표 ${total.toFixed(1)}s) — Duration 메타 포함`);
  A(probe.includes('width=1920') && probe.includes('opus'), 'webm 1920×1080 + 오디오');
  A((fs.readFileSync(pp, 'utf8').match(/id="bgmdata">\{/) || []).length === 1, '플레이어에 BGM 포함');
  const vd = t => { try { return execSync(`ffmpeg -v info -ss ${t[0]} -t ${t[1]} -i ${wp} -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume"`).toString().replace(/\n/g, ' '); } catch (e) { return String(e.stdout); } };
  console.log('start 1-3s:', vd([1, 2]), '\nend:', vd([Math.max(0, total - 3), 1.5]));
  const mx = +(vd([1, 2]).match(/max_volume: (-?[\d.]+)/) || [])[1]; A(mx > -50, `녹화 음성에 소리 있음(max ${mx} dB)`);
  console.log(failed ? `\n실패 ${failed}건` : '\n전부 통과');
  await browser.close(); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(2); });
