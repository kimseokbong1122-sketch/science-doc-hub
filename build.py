#!/usr/bin/env python3
"""허브 빌드: src/*  +  업로드된 스킬 2개 원문  →  index.html (단일 파일)"""
import json, re, glob, sys, os
ROOT = os.path.dirname(os.path.abspath(__file__))
SK = glob.glob(os.path.join(ROOT, 'skills', 'revision.md'))
SV = glob.glob(os.path.join(ROOT, 'skills', 'review.md'))
if not SK or not SV: sys.exit('스킬 파일을 찾을 수 없습니다')
def body(p):
    t = open(p, encoding='utf-8').read()
    if t.startswith('---'):
        t = t.split('---', 2)[2]
    return t.strip()
def js(o):  # 스크립트 안에 안전하게 넣기
    return json.dumps(o, ensure_ascii=False).replace('</', '<\\/').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
rd = lambda n: open(os.path.join(ROOT, 'src', n), encoding='utf-8').read()
skills = {'revision': body(SK[0]), 'review': body(SV[0])}
player = rd('player.html')
lib = rd('lib.js').replace('__SKILLS_JSON__', js(skills)).replace('__PLAYER_JSON__', js(player))
code = '\n'.join([lib, rd('stages12.js'), rd('stage3.js'), rd('stage4.js'), rd('runlist.js'), rd('ui.js')])
import datetime
html = rd('hub.html').replace('__BUILD__', datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%m/%d %H:%M')).replace('/*__CSS__*/', rd('hub.css')).replace('/*__JS__*/', re.sub(r'</(script)', r'<\\/\1', code, flags=re.I))
out = os.path.join(ROOT, 'index.html')
open(out, 'w', encoding='utf-8').write(html)
print('OK', out, f'{len(html)/1024:.0f} KB')
