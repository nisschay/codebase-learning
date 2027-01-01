// Claude Code run headless: read-only tools, structured output, and the same session resumed for fixes.
// It runs on whatever `claude` is logged in as (a subscription or an API key); the cost it reports is an estimate.
import { spawn } from 'node:child_process';

// `run` lets it also run commands matching those Bash patterns (the run styles: learn-code trace and why), with `env`.
export function runClaude(prompt, { schema, resume, model, budget = '10', cwd, run = [], env = {}, log = () => {} }) {
  const args = ['-p', prompt, '--output-format', 'json', '--json-schema', schema, '--model', model,
    '--tools', run.length ? 'Read,Grep,Glob,Bash' : 'Read,Grep,Glob', '--permission-mode', 'dontAsk',
    '--allowed-tools', ['Read(./**)', 'Grep(./**)', 'Glob(./**)', ...run.map((r) => `Bash(${r})`)].join(','), '--max-budget-usd', String(budget),
    // No MCP servers, settings, hooks or slash commands from the machine: only the code in `cwd`.
    '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands'];
  if (resume) args.push('--resume', resume);
  return new Promise((resolve, reject) => {
    const p = spawn('claude', args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => reject(new Error(`could not start claude (${e.message}); is Claude Code installed and logged in?`)));
    p.on('close', () => {
      let res;
      try { res = JSON.parse(out); } catch { return reject(new Error('claude failed: ' + (err || out).slice(0, 2000))); }
      if (res.is_error || !res.structured_output) return reject(new Error('claude returned nothing usable: ' + JSON.stringify(res).slice(0, 2000)));
      log(`  claude: ${res.num_turns} turns, ${(res.duration_ms / 60e3).toFixed(1)} min, ~$${(res.total_cost_usd || 0).toFixed(2)} (estimate)`);
      resolve(res);
    });
  });
}
