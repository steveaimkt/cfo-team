#!/usr/bin/env node
// 스킬 규격 검사 · 정본 catalog.json 과 100-skills/**/SKILL.md 를 맞춰 본다
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, '100-skills/catalog.json'), 'utf8'));
const REQ = ['id','name','description','slug','category','tier','triggers','inputs','outputs','requires','chains_to','gate','mutating','writes_to','builder','version','persona','when_to_use','success_metrics'];
const SECTIONS = ['## Contract','## 게이트','## Phases','## Output Format','## Anti-Patterns','## 실습해 보기','## 활용'];
const SCALE = fs.existsSync(path.join(ROOT,'docs/공통규약.md')) && fs.readFileSync(path.join(ROOT,'docs/공통규약.md'),'utf8').includes('§7 회사 규모');
const seen = new Map(); // 반복 줄 · 줄 → 스킬 id 목록
const only = process.argv.find(a => a.startsWith('--cat='))?.slice(6);
const issues = []; const add = (id, sev, msg) => issues.push({ id, sev, msg });
let checked = 0, missing = 0;
for (const r of cat) {
  if (only && r.cat !== only) continue;
  const f = path.join(ROOT, '100-skills', r.cat, 'skills', `${r.id}-${r.slug}`, 'SKILL.md');
  if (!fs.existsSync(f)) { missing++; add(r.id, 'TODO', `아직 없음 ${r.cat}/${r.id}-${r.slug}`); continue; }
  checked++;
  const t = fs.readFileSync(f, 'utf8');
  if (t.includes('—')) add(r.id, 'ERR', '긴 줄표(em-dash)가 있다');
  const m = t.match(/^---\n([\s\S]*?)\n---\n/); if (!m) { add(r.id, 'ERR', 'frontmatter 없음'); continue; }
  const fm = m[1]; const has = k => new RegExp(`^${k}:`, 'm').test(fm); const val = k => (fm.match(new RegExp(`^${k}:\\s*(.*)$`, 'm')) || [])[1]?.trim();
  for (const k of REQ) if (!has(k)) add(r.id, 'ERR', `필드 없음: ${k}`);
  if (val('id') !== `"${r.id}"`) add(r.id, 'ERR', `id 는 "${r.id}" (따옴표 포함)`);
  if (val('slug') !== r.slug) add(r.id, 'ERR', `slug 는 ${r.slug}`);
  if (val('category') !== r.cat) add(r.id, 'ERR', `category 는 ${r.cat}`);
  if (val('gate') !== String(r.gate)) add(r.id, 'ERR', `gate 는 목차대로 ${r.gate}`);
  if (val('mutating') !== String(r.mutating)) add(r.id, 'ERR', `mutating 은 목차대로 ${r.mutating}`);
  if (r.pii && val('pii') !== 'true') add(r.id, 'ERR', 'pii: true 가 있어야 한다');
  const trig = (fm.match(/^triggers:\n((?:\s+- .*\n?)+)/m) || [, ''])[1].split('\n').filter(l => l.trim().startsWith('- '));
  if (trig.length < 3 || trig.length > 6) add(r.id, 'ERR', `triggers 3~6개 (지금 ${trig.length})`);
  const ch = val('chains_to') || ''; if (ch && ch !== '[]' && !/^\[("\d{3}"(,\s*)?)+\]$/.test(ch)) add(r.id, 'ERR', 'chains_to 는 ["001"] 꼴 · 따옴표 필수');
  for (const id of ch.match(/\d{3}/g) || []) if (!cat.find(x => x.id === id)) add(r.id, 'ERR', `chains_to 에 없는 id ${id}`);
  const wt = val('writes_to') || ''; const stem = `outputs/{날짜}/${r.id}-${r.slug}/${r.id}-${r.slug}`;
  if (!wt.includes(stem)) add(r.id, 'ERR', `writes_to 는 ${stem}.확장자`);
  if (!/저장 파일\(/.test(val('outputs') || '')) add(r.id, 'ERR', 'outputs 끝에 「저장 파일(.확장자)」');
  const sf = val('sample_fallback'); if (sf) { const p = sf.split(/\s+#/)[0].trim(); if (!fs.existsSync(path.join(ROOT, p))) add(r.id, 'ERR', `sample_fallback 파일 없음: ${p}`); }
  const body = t.slice(m[0].length);
  for (const s of SECTIONS) if (!body.includes(s)) add(r.id, 'ERR', `본문 섹션 없음: ${s}`);
  if (!body.includes('착지 · 여기로 쓴다')) add(r.id, 'ERR', '착지 블록 없음');
  if (!body.includes(stem)) add(r.id, 'ERR', '착지 블록 경로가 writes_to 와 다르다');
  if (SCALE) {
    const sec = (body.split('## 규모별 적용')[1] || '').split('\n## ')[0];
    if (!body.includes('## 규모별 적용')) add(r.id, 'ERR', '본문 섹션 없음: ## 규모별 적용 (공통규약 §7)');
    else if (!sec.includes('1인 대표') || !sec.includes('5~50인')) add(r.id, 'ERR', '규모별 적용에 「1인 대표」 · 「5~50인」 두 줄이 다 있어야 한다');
  }
  const n = body.split('\n').length; if (n < 60) add(r.id, 'WARN', `본문이 짧다 (${n}줄)`);
  for (const l of new Set(body.split('\n').map(s => s.trim()).filter(s => s.length > 25 && !/^(\||>|```|#|\d+\. \*\*파일로 남긴다)/.test(s) && !s.includes('자문이 아니다') && !s.startsWith('`company/profile.md` §0 회사 규모 유형에 따라'))))
    seen.set(l, [...(seen.get(l) || []), r.id]);
}
const catOf = id => cat.find(x => x.id === id)?.cat;
for (const [l, ids] of seen) if (ids.length >= 6 && new Set(ids.map(catOf)).size > 1) add(ids.join(','), 'WARN', `${ids.length}개 스킬에 똑같은 줄 (채우기 의심): ${l.slice(0, 60)}`);
const err = issues.filter(i => i.sev === 'ERR'), warn = issues.filter(i => i.sev === 'WARN');
for (const i of [...err, ...warn]) console.log(`${i.sev === 'ERR' ? '🔴' : '🟡'} ${i.id} ${i.msg}`);
console.log(`\n검사 ${checked}개 · 아직 없음 ${missing}개 · 🔴 ${err.length} · 🟡 ${warn.length}`);
process.exit(err.length ? 1 : 0);
