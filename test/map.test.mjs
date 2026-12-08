import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureRepo, cli } from './evidence-helpers.mjs';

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


test('one person under several git names is counted once, by the name on most of their commits', (t) => {
  const r = fixtureRepo([
    { files: { 'pay/charge.sh': 'a\n' }, author: 'khuseel agarwal', email: 'k@work.example' },
    { files: { 'pay/charge.sh': 'b\n' }, author: 'khuseel agarwal', email: 'k@work.example' },
    { files: { 'pay/charge.sh': 'c\n' }, author: 'KhuseelAgarwal', email: 'k@home.example' },
    { files: { 'pay/charge.sh': 'd\n' }, author: 'Khuseel Agrawal', email: 'k@work.example' },
    { files: { 'pay/refund.sh': 'e\n' }, author: 'Grace' },
  ]);
  t.after(r.cleanup);
  const who = cli(['who', 'pay/', '--no-gh'], { cwd: r.dir });
  assert.equal(who.code, 0, who.err);
  assert.match(who.out, /\| khuseel agarwal \| 4 commits here/);
  assert.doesNotMatch(who.out, /KhuseelAgarwal|Agrawal/);
  const map = cli(['map', '--no-gh'], { cwd: r.dir });
  assert.match(map.out, /by 2 authors/);
});
