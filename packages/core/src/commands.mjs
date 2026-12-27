// Every `learn-code <command>`, loaded only when it runs. `feedback` takes its command names from here too.
const lazy = (file, fn) => async (argv) => (await import(file))[fn](argv);

export const COMMANDS = {
  contribute: lazy('./evidence/contribute.mjs', 'contributeCommand'),
  curriculum: lazy('./evidence/curriculum.mjs', 'curriculumCommand'),
  artifact: lazy('./artifact.mjs', 'artifactCommand'),
  review: lazy('./evidence/review.mjs', 'reviewCommand'),
  practice: lazy('./evidence/practice.mjs', 'practiceCommand'),
  walkthrough: lazy('./evidence/walkthrough.mjs', 'walkthroughCommand'),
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
