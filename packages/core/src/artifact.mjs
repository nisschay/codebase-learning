// Publish generated lessons using GitHub's official preview extension.
// Keep source analysis in the skill and upload protocol details in gh-pr-artifact.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { UsageError } from './errors.mjs';

export function artifactCommand(argv) {
  const { values: v } = parseArgs({ args: argv, options: {
    pr: { type: 'string' }, file: { type: 'string' }, commit: { type: 'string' },
    name: { type: 'string' }, attach: { type: 'string', multiple: true },
    publish: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (v.help) return console.log('usage: learn-code artifact --pr <GitHub PR URL> --file <lesson.html|report.md> --commit <full SHA> [--name <name>] [--attach <image|video>] [--publish]\nPrepares an upload by default. --publish creates or updates your named artifact. Requires authenticated gh and github/gh-pr-artifact, plus GitHub Pull Request Artifacts preview access.');
  if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/[1-9][0-9]*\/?$/.test(v.pr || '')) throw new UsageError('--pr needs a github.com pull request URL.');
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(v.commit || '')) throw new UsageError('--commit needs the full lowercase SHA of the code the evidence describes.');
  const file = path.resolve(v.file || '');
  if (!v.file || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new UsageError('--file needs an existing Markdown or HTML document.');
  const ext = path.extname(file).toLowerCase();
  if (!['.md', '.html', '.htm'].includes(ext)) throw new UsageError('Use Markdown or self-contained HTML.');
  const body = fs.readFileSync(file);
  if (!body.length || !body.toString('utf8').trim() || body.includes(0) || !Buffer.from(body.toString('utf8')).equals(body)) throw new UsageError('The document must be nonblank UTF-8 text.');
  const name = v.name || 'learn-code-' + (ext === '.md' ? 'walkthrough' : 'lesson');
  if (!/^[\p{L}\p{N}](?:[\p{L}\p{N}\p{M} ._-]*[\p{L}\p{N}])?$/u.test(name) || /^[0-9]+$/.test(name)) throw new UsageError('Use an artifact name beginning and ending in a letter or number, with letters, numbers, spaces, dots, underscores or hyphens inside. Avoid a digits-only name.');
  const attachments = v.attach || [];
  if (ext !== '.md' && attachments.length) throw new UsageError('Attachments require a Markdown report. HTML lessons must be self-contained.');
  if (attachments.length > 50) throw new UsageError('At most 50 attachments are supported.');
  const args = ['pr-artifact', 'publish', v.pr, '--name', name, '--commit', v.commit, '--type', ext === '.md' ? 'generic' : 'embedded_html', '--body-file', file];
  for (const entry of attachments) {
    if (entry.includes('#')) throw new UsageError('Attachment filenames cannot contain # because the GitHub extension uses it for alt text.');
    const attachment = path.resolve(entry);
    const video = ['.mp4', '.mov', '.webm'].includes(path.extname(attachment).toLowerCase());
    const image = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'].includes(path.extname(attachment).toLowerCase());
    const stat = fs.statSync(attachment, { throwIfNoEntry: false });
    if ((!video && !image) || !stat?.isFile() || stat.size > (video ? 100 : 10) * 1024 * 1024) throw new UsageError('Attachments must be images up to 10 MB or videos up to 100 MB. GitHub may apply a lower plan limit.');
    args.push('--attach', attachment);
  }
  if (!v.publish) return console.log(JSON.stringify({ status: 'prepared', executable: 'gh', args, note: 'Inspect the document and attachments, then repeat with --publish. The supplied commit is used even if the PR head changes. Publishing the same name updates your artifact.' }, null, 2));
  const result = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 16 << 20 });
  if (result.error || result.status !== 0) throw new UsageError('Artifact publication failed or is incomplete. A report may have been saved before an attachment failed. Authenticate gh, enable Pull Request Artifacts in GitHub Feature preview, and install github/gh-pr-artifact with gh extension install.\n' + ([result.error?.message, result.stdout, result.stderr].filter(Boolean).join('\n')).trim());
  console.log(result.stdout.trim() || 'Published ' + name + ' on ' + v.pr + ' for ' + v.commit);
}
