# 과학다큐 (science-doc-hub)

과학다큐 — ① 저작권 수정 → ② 최종 검수 → ③ 영상 제작(HTML) → ④ 제목·설명·태그를 한 화면에서.

- 사용: GitHub Pages 주소를 열고 설정 탭에 본인 API 키(Anthropic, ElevenLabs)를 입력합니다.
- 키·프로젝트·배경음악은 사용하는 브라우저(IndexedDB/localStorage)에만 저장되며 서버로 올라가지 않습니다.
- 기기 간 이동: 프로젝트 탭의 JSON 내보내기/가져오기.
- 빌드: `python3 build.py` → `index.html` (소스: `src/`, 스킬 원문: `skills/`)
- 테스트: `node test/run.js` (Playwright, 가짜 API 서버)
