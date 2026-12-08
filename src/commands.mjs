// Every `learn-code <command>`, loaded only when it runs. `feedback` takes its command names from here too.
const lazy = (file, fn) => async (argv) => (await import(file))[fn](argv);

export const COMMANDS = {
  learn: lazy('./learn.mjs', 'learn'),
  render: lazy('./rerender.mjs', 'rerender'),
  install: lazy('./install.mjs', 'install'),
  doctor: lazy('./doctor.mjs', 'doctor'),
  map: lazy('./evidence/map.mjs', 'mapCommand'),
  why: lazy('./evidence/why.mjs', 'whyCommand'),
  progress: lazy('./evidence/progress.mjs', 'progressCommand'),
  trace: lazy('./evidence/trace.mjs', 'traceCommand'),
  who: lazy('./evidence/who.mjs', 'whoCommand'),
  drill: lazy('./evidence/drill.mjs', 'drillCommand'),
  areas: lazy('./evidence/areas.mjs', 'areasCommand'),
  feedback: lazy('./feedback.mjs', 'feedbackCommand'),
};
