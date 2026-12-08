import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixtureRepo, cli } from './evidence-helpers.mjs';
import { projectPrefix } from '../src/evidence/history.mjs';
import { savedMapCommit } from '../src/evidence/map.mjs';

// Any language: the map reads git, never the code, so a Swift app and a Rust tool look the same to it.
const APP = {
  'README.md': '# App\n',
  'CLAUDE.md': '# Rules\n\nRun ./gradlew test before pushing.\n',
  'docs/adr/0001-mvi.md': '# MVI\n',
  '.claude/skills/release/SKILL.md': '---\nname: release\n---\n',
  'settings.gradle.kts': 'include(":app")\n',
  'build.gradle.kts': '',
  'LICENSE': 'MIT\n',
  '.github/workflows/ci.yml': 'on: [push]\n',
  'app/src/main/App.swift': '@main struct App {}\n',
  'app/src/main/Otp.swift': 'struct Otp {}\n',
  'app/src/main/Login.swift': 'struct Login {}\n',
  'app/src/test/OtpTests.swift': 'final class OtpTests {}\n',
  'tools/gen.rs': 'fn main() {}\n',
  'app/build/generated/Gen.swift': '// generated\n',
  'package-lock.json': '{}\n',
};

test('map lists the guides, the build and CI files, the files that change most, and who knows what', (t) => {
  const r = fixtureRepo([
    { files: APP, author: 'Ada', message: 'start' },
    { files: { 'app/src/main/Otp.swift': 'struct Otp { let code: String }\n' }, author: 'Ada', message: 'otp code' },
    { files: { 'app/src/main/Otp.swift': 'struct Otp { let code: String; let sent: Bool }\n', 'app/build/generated/Gen.swift': '// generated 2\n' }, author: 'Ada', message: 'otp sent' },
    { files: { 'app/src/main/Otp.swift': 'struct Otp { var code: String }\n', 'app/src/main/Login.swift': 'struct Login { }\n' }, author: 'Grace', message: 'otp var' },
    { files: { 'tools/gen.rs': 'fn main() { }\n' }, author: 'Lin', message: 'tool' },
  ]);
  t.after(r.cleanup);
  const { code, out, err } = cli(['map', '--repo', r.dir, '--no-gh'], { cwd: r.dir });
  assert.equal(code, 0, err);
  assert.match(out, new RegExp(`from commit ${r.shas.at(-1)}`));
  assert.match(out, /- 13 files \(and 2 vendored, generated, lock or binary files left out\); by type: \.md 4, \.swift 4, \.kts 2, \.yml 1, \(no extension\) 1, \.rs 1\./);
  assert.match(out, /- 5 commits \(merges left out\) by 3 authors in the year before this commit/);
  const guides = out.split("## The team's own guides")[1].split('## Build and CI files')[0];
  assert.match(guides, /Start here: `README\.md`/);
  assert.match(guides, /Instructions for coding agents: `CLAUDE\.md`/);
  assert.match(guides, /Decision records: `docs\/adr\/0001-mvi\.md`/);
  assert.match(guides, /1 agent skill in `\.claude\/skills\/`: release/);
  const build = out.split('## Build and CI files')[1].split('## Files that change most')[0];
  assert.match(build, /Files at the top: `build\.gradle\.kts`, `settings\.gradle\.kts`\n/);
  assert.doesNotMatch(build.split('\n').find((l) => l.startsWith('- Files at the top')), /LICENSE|package-lock|README/);
  assert.match(build, /Folders at the top, by files: `app\/` \(4\), `\.claude\/` \(1\), `\.github\/` \(1\), `docs\/` \(1\), `tools\/` \(1\)\n/);
  assert.match(build, /CI: `\.github\/workflows\/ci\.yml` \(1 commit in 12 mo\)/);
  const hot = out.split('## Files that change most')[1].split('## Who knows what')[0];
  assert.match(hot.split('\n').find((l) => l.startsWith('| `')), /\| `app\/src\/main\/Otp\.swift` \| 4 \| 2 \| 2026-01-04 Grace \|/);
  assert.doesNotMatch(hot, /Gen\.swift/, 'generated files are left out');
  assert.doesNotMatch(hot, /README|App\.swift/, 'a file changed once is not a hotspot');
  const who = out.split('## Who knows what')[1];
  assert.match(who, /\| `app\/` \| 4 \| 4 \| Ada \(3\), Grace \(1\) \| 2026-01-04 Grace \|/);
  assert.match(who, /`tools\/`: only Lin changed it|`app\/`: Ada made 75%/);
});

test('map in a monorepo: copied-in folders are left out, a container folder is split, a deleted folder is gone', (t) => {
  const vendored = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`.repos/lib/src/f${i}.ts`, `export const x${i} = ${i};\n`]));
  vendored['.repos/lib/.claude/skills/upstream/SKILL.md'] = '---\nname: upstream\n---\n';
  const r = fixtureRepo([
    { files: { 'README.md': '# Mono\n', '.agents/skills/ship/SKILL.md': '---\nname: ship\n---\n', 'apps/web/a.ts': 'a\n', 'apps/web/b.ts': 'b\n', 'apps/server/c.ts': 'c\n', 'apps/server/d.ts': 'd\n', 'old/e.ts': 'e\n' }, author: 'Ada', message: 'start' },
    { files: vendored, author: 'Upstream', message: 'copy the library in for reference' },
    { files: { 'apps/web/a.ts': 'a2\n', 'old/e.ts': null }, author: 'Grace', message: 'web; drop old' },
    { files: { 'apps/server/c.ts': 'c2\n' }, author: 'Ada', message: 'server' },
  ]);
  t.after(r.cleanup);
  const { code, out, err } = cli(['map', '--repo', r.dir, '--no-gh'], { cwd: r.dir });
  assert.equal(code, 0, err);
  assert.match(out, /- 6 files; by type: \.ts 4, \.md 2\./);
  assert.match(out, /Copied in, not written here \(many files, few commits\), and left out of everything below: `\.repos\/` \(1001 files in 1 commit\)\./);
  assert.match(out, /by 2 authors in the year/, 'whoever only copied files in is not counted');
  assert.match(out, /1 agent skill in `\.agents\/skills\/`: ship\n/);
  assert.doesNotMatch(out, /upstream/);
  assert.match(out, /`\.repos\/` \(1001, copied in\)/);
  const who = out.split('## Who knows what')[1];
  assert.match(who, /\| `apps\/web\/` \| 2 \| 2 \| Ada \(1\), Grace \(1\) \|/);
  assert.match(who, /\| `apps\/server\/` \| 2 \| 2 \| Ada \(2\) \|/);
  assert.doesNotMatch(who, /`old\/`|`\.repos\/`|\| `apps\/` \|/);
});

test('map --write saves map.md with the commit it was built from', (t) => {
  const r = fixtureRepo([{ files: { 'main.go': 'package main\n', 'go.mod': 'module x\n' } }]);
  t.after(r.cleanup);
  const { code, out, err } = cli(['map', '--write', '--no-gh'], { cwd: r.dir });
  assert.equal(code, 0, err);
  const saved = fs.readFileSync(path.join(r.dir, '.learn-code', 'map.md'), 'utf8');
  assert.equal(savedMapCommit(saved), r.shas[0]);
  assert.ok(saved.endsWith(out));
  assert.match(out, /Files at the top: `go\.mod`, `main\.go`/);
  assert.doesNotMatch(out, /Folders at the top/);
  assert.match(out, /CI: none found in the repository/);
  assert.match(out, /only Ada committed in the last year/);
});

test('map rejects a ref git would read as an option, and a folder that is not a repo', (t) => {
  const r = fixtureRepo([{ files: { 'a.py': 'x = 1\n' } }]);
  t.after(r.cleanup);
  const bad = cli(['map', '--repo', r.dir, '--ref=--upload-pack=touch x']);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /invalid ref/);
  const notRepo = cli(['map', '--repo', path.dirname(r.dir)]);
  assert.equal(notRepo.code, 2);
  assert.match(notRepo.err, /not inside a git repository/);
});

test('the project prefix descends into the folder holding the code and stops where it fans out', () => {
  const spread = ['a', 'b', 'c'].flatMap((d) => Array.from({ length: 4 }, (_, i) => `backend py/${d}/${i}.py`));
  assert.equal(projectPrefix([...spread, 'README.md']), 'backend py/');
});
