import { UsageError } from '../errors.mjs';
import { topics } from './curriculum.mjs';

export function assess(data, principle, options, today, commit) {
  const task = options.task?.trim().replace(/\s+/g, ' ');
  const { outcome } = options;
  if (!topics.has(principle)) throw new UsageError('Choose a principle from learn-code curriculum.');
  if (!task || task.length > 160 || !['missed', 'assisted', 'independent'].includes(outcome))
    throw new UsageError('Use --task "<short behavior, up to 160 characters>" --outcome missed|assisted|independent.');
  const date = options.date ?? today;
  const previous = data.attempts?.findLast(a => a.principle === principle);
  const day = new Date(date + 'T00:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date ||
      date > today || (previous && date < previous.date))
    throw new UsageError('Use a valid YYYY-MM-DD on or after the last attempt for this topic and no later than today (UTC).');
  (data.attempts ??= []).push({ principle, task, outcome, date, commit });
}

function groups(data) {
  const byTopic = new Map();
  for (const a of data.attempts || []) {
    if (!byTopic.has(a.principle)) byTopic.set(a.principle, []);
    byTopic.get(a.principle).push(a);
  }
  return [...byTopic.values()];
}

export function diagnosis(data) {
  const lines = ['## Reported practice'];
  if (!data.attempts?.length) lines.push('No assessed attempts. Ask for one prediction and the reason behind it.');
  for (const history of groups(data)) {
    const last = history.at(-1);
    const counts = ['missed', 'assisted', 'independent'].map(o => history.filter(a => a.outcome === o).length + ' ' + o);
    const distinct = new Set(history.map(a => a.task.toLowerCase())).size;
    lines.push(`- ${last.principle} | ${history.length} attempt${history.length === 1 ? '' : 's'} | ${counts.join(', ')} | ${distinct} distinct task labels`,
      `  Latest ${last.date} at ${last.commit.slice(0, 10)} | ${last.task} (${last.outcome})`);
  }
  return lines.join('\n');
}

function guidance(history, topic) {
  const last = history.at(-1);
  if (!last) return 'Predict one observable result and explain the reason. Wait for the learner before giving help.' +
    (topic ? '\nStarting question - ' + topic.predict : '');
  if (last.outcome === 'missed') return 'After a prediction, walk through a worked example. Change one input and let the learner try again.\nExperiment - ' + topic.check;
  if (last.outcome === 'assisted') return 'Ask for a prediction and a test. Give one hint only on request.\nAdapt to another input - ' + topic.predict;
  const tasks = new Set();
  for (let i = history.length - 1; i >= 0 && history[i].outcome === 'independent'; i--) {
    tasks.add(history[i].task.toLowerCase());
  }
  return tasks.size >= 2
    ? 'Offer an independent contribution. Choose an open problem in this repository. Give the symptom and acceptance criteria. Leave diagnosis and implementation to the learner.'
    : 'Try a different caller with no initial hints. Ask for a counterexample and a test.\nPossible task - ' + topic.next;
}

function schedule(history) {
  const seen = new Set();
  let interval = 0, due;
  for (const { task, date, outcome } of history) {
    const repeated = seen.has(task.toLowerCase());
    seen.add(task.toLowerCase());
    if (outcome !== 'independent') interval = outcome === 'missed' ? 1 : 3;
    else if (due && date < due) continue;
    else if (interval < 7) interval = 7;
    else if (!repeated) interval = interval === 7 ? 14 : 30;
    const day = new Date(date + 'T00:00:00Z');
    day.setUTCDate(day.getUTCDate() + interval);
    due = day.toISOString().slice(0, 10);
  }
  return { principle: history[0].principle, due };
}

function queue(data) {
  return groups(data).map(schedule).sort((a, b) => a.due.localeCompare(b.due));
}

const timing = (due, today) => (due <= today ? 'due ' : 'scheduled ') + due + ' (UTC)';

export function reviews(data, today) {
  return queue(data).map(({ principle, due }) => `- ${principle} | ${timing(due, today)}`);
}

export function recommend(data, principle, commit, today) {
  if (principle !== undefined && !topics.has(principle)) throw new UsageError('Choose a principle from learn-code curriculum.');
  const upcoming = queue(data);
  const first = upcoming[0];
  if (!principle && first && first.due > today) {
    const tried = new Set(upcoming.map(item => item.principle));
    const next = [...topics.keys()].find(id => !tried.has(id));
    return 'Nothing is due. Next review - ' + first.principle + ' on ' + first.due + ' (UTC).' +
      (next ? '\nOptional new topic - learn-code curriculum ' + next : '');
  }
  const selected = principle ?? first?.principle;
  const history = (data.attempts || []).filter(a => a.principle === selected);
  const last = history.at(-1);
  const due = upcoming.find(item => item.principle === selected)?.due;
  return [selected && 'Practice - ' + topics.get(selected).title,
    last && 'Review ' + timing(due, today),
    last && 'Last report - ' + last.outcome + ' on ' + last.date,
    last && last.commit !== commit && 'Revision changed. Recheck the behavior and tests before reusing this example.',
    due && due <= today ? 'Ask for one prediction from memory on a new input. Wait before offering hints.' : guidance(history, topics.get(selected))].filter(Boolean).join('\n');
}
