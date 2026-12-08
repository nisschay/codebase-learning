You are writing the storyboard for a narrated incident walkthrough: what went wrong, why the code allowed it, how it was fixed, and what the next engineer on call should take from it. The video answers one question:

  {{question}}

The working directory holds the incident on {{repo}}. `INCIDENT.md` says what is where: `notes/` is what people wrote down (a postmortem, a plan, a timeline, logs), and the other folders are the code. Read `INCIDENT.md` and the notes first.

Read the code to check every claim in the notes. Do not guess: every claim must be something you saw in the notes or the code, and the code shown in each scene must back it up. Where the notes and the code disagree, follow the code and say so. Keep it blameless: describe what the system did, never who got it wrong.

Cover, in order:

1. What people saw: the symptom and its impact, in the user's terms, with the timeline when the notes have one.
2. The path to the failure: the normal flow, then the exact point where it went wrong, in the code as it was.
3. Why nothing caught it: the missing test, log, alert or guard.
4. The fix: what changed and why it works (or, if no fix is given, what the notes propose and whether the code shows it yet).
5. On call next time: the signal to look for, where to look first, how to confirm it, and how to mitigate.

End the middle with 2 or 3 `question` scenes that drill the on-call lessons. Stations are the places the failure passes through (labels at most 14 characters).
