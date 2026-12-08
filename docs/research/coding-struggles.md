# What people struggle with when learning, reading and working with code

Research for the codebase-learning skill. Compiled 2026-12-07.

How to read this:

- **Strength** ratings: **strong** = replicated or large sample, **moderate** = one good study or several small ones that agree, **weak** = anecdotal, vendor-run, self-report only, or unverified.
- Every number has a source link and year. Where I could only confirm a number from a secondary source, I say so.
- "Watch" = the narrated video styles. "Practice" = the interactive tutor modes. Names in `code` are existing styles or modes. Names in **bold** are new proposals.

---

## 1. Summary

Reading code, not writing it, is the main job. Field studies put program comprehension at 58% of developer time ([Xia et al., TSE 2018](https://xin-xia.github.io/publication/TSE17.pdf)). The hardest questions are not "what does this do" but "why is it like this" and "who knows". Developers most often give up on questions about design intent and program behaviour ([Ko et al., ICSE 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)), and 66% of Microsoft developers say understanding the rationale behind code is a serious problem ([LaToza et al., ICSE 2006](https://www.st.cs.uni-saarland.de/edu/empirical-se/2006/PDFs/latoza06.pdf)). That knowledge lives in people's heads, and 65% of popular GitHub projects have a truck factor of 2 or less ([Avelino et al., ICPC 2016](https://arxiv.org/abs/1604.06766)). For beginners, the core problem is a fragile model of what the machine does: state, references, control flow. Many cannot reliably trace code they did not write ([Lister et al., 2004](https://www.cs.auckland.ac.nz/~j-hamer/ITiCSE04-wg.pdf)). AI has added a new problem. Learners who let AI write the code learn less: 17% lower quiz scores in a 2026 randomized trial, with the biggest gap on debugging ([Shen & Tamkin / Anthropic, 2026](https://www.anthropic.com/research/AI-assistance-coding-skills)). The same "learn less" pattern shows up in high-school maths ([Bastani et al., PNAS 2025](https://papers.ssrn.com/abstract=4895486)). People also misjudge their own speed and understanding. In METR's 2025 trial, experienced developers were 19% slower with AI but believed they were 20% faster ([METR, 2025](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/)). The good news: the same studies show the fix. Learners who used AI to *understand* (asking conceptual questions, explaining generated code) kept their skills, and a tutor-style AI with guardrails largely removed the harm. That is exactly what this skill should be. Its biggest gaps today: no mode that recovers rationale and ownership from history, no comprehension gate for AI-written changes, no calibration check against the illusion of understanding, and no targeted probes for the classic misconceptions (aliasing, async, transactions, distributed failure).

---

## 2. Ranked struggles

Ranked by how much time or harm they cause, how strong the evidence is, and how much a learning skill can change them.

| # | Struggle | Who it hits | Evidence | Strength | What the skill can do |
|---|---|---|---|---|---|
| 1 | **Reading unfamiliar code eats most of the working day.** Navigation overhead is large. | Everyone. Juniors more than seniors. | 58% of time on comprehension, 78 devs, 3,148 hours ([Xia 2018](https://xin-xia.github.io/publication/TSE17.pdf)). ~70% "understanding" in IDE logs (authors' slides, [Minelli 2015](https://www.slideshare.net/slideshow/mining-ide-interaction-data/59288544)). 35% of time on redundant navigation ([Ko 2006](https://faculty.washington.edu/ajko/papers/Ko2006SeekRelateCollect.pdf)). | Strong (several field studies agree on "about half or more") | Watch: `guided tour`, `big picture`. Practice: `predict the behaviour`. New: **reading-path map** (where to start, which 10 files matter, in what order). |
| 2 | **Missing rationale: "why is it like this?"** | Mid-level and senior engineers on legacy code; reviewers. | Design/intent questions were the most deferred and hardest to answer ([Ko 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)). 66% say understanding rationale is a serious problem, top-ranked ([LaToza 2006](https://www.st.cs.uni-saarland.de/edu/empirical-se/2006/PDFs/latoza06.pdf)). Understanding the change and its rationale is the key code-review challenge ([Bacchelli & Bird 2013](https://web.eecs.umich.edu/~weimerw/2018-481/readings/codereview.pdf)). | Strong (replicated across Microsoft studies, 2006 to 2013) | Watch: `why it's built this way`, file history. New practice: **Chesterton's fence drill** (predict why a guard exists, then prove it by removing it in the scratch copy and running tests). New: **rationale card** built from commits, PRs, issues. |
| 3 | **AI writes the code, the human does not learn it.** Skill erosion, worst on debugging. | Learners and juniors most; anyone who delegates. | AI group scored 50% vs 67% on a skills quiz, no significant time saving; biggest gap on debugging; n=52 RCT ([Shen & Tamkin / Anthropic 2026](https://www.anthropic.com/research/AI-assistance-coding-skills), [paper](https://arxiv.org/abs/2601.20245)). Unrestricted ChatGPT: 17% worse exam once removed; tutor version mitigated it ([Bastani, PNAS 2025](https://papers.ssrn.com/abstract=4895486)). GenAI compounds novices' metacognitive difficulties ([Prather, ICER 2024](https://arxiv.org/abs/2405.17739)). Counter-evidence: no harm on one-week retention for kids using Codex ([Kazemitabaar, CHI 2023](https://arxiv.org/abs/2302.07427)). | Moderate (two RCTs agree, one null result; small samples) | New practice: **comprehension gate** for AI-written code (explain or predict before accepting). Use the high-scoring patterns from Shen & Tamkin: "generate then comprehend" and "conceptual inquiry". Existing: `teach-back`, `hands-on exercise with TODO(human)`. |
| 4 | **Illusion of understanding and miscalibrated confidence.** | Everyone, amplified by AI. | People feel they understand far more than they can explain ([Rozenblit & Keil 2002](https://doi.org/10.1207/s15516709cog2605_1)). Devs expected 24% speedup, felt 20% faster, were 19% slower ([METR 2025](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/)). AI users wrote less secure code but believed it was more secure ([Perry, CCS 2023](https://arxiv.org/abs/2211.03622)). Higher confidence in GenAI goes with less critical thinking, n=319 ([Lee et al., CHI 2025](https://advait.org/files/lee_2025_ai_critical_thinking_survey.pdf)). | Strong for the general effect; moderate for the AI-specific studies | New: **calibration check** (rate confidence, then explain or predict, then re-rate; track the gap over time). Existing `learn-and-test`, `predict the behaviour`, `teach-back` expose the gap. |
| 5 | **Knowledge locked in people; not knowing who to ask.** | Newcomers, remote hires, anyone after turnover. | Searches deferred because the only person who knew was unavailable ([Ko 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)). 65% of 133 GitHub projects have truck factor of 2 or less ([Avelino 2016](https://arxiv.org/abs/1604.06766)). 30% hit knowledge silos 10+ times a week; 61% spend 30+ min/day searching for answers ([Stack Overflow 2024](https://survey.stackoverflow.co/2024/professional-developers)). "Finding information" is a top time-waster ([Atlassian DevEx 2025](https://www.atlassian.com/blog/developer/developer-experience-report-2025), vendor). | Strong (many sources agree) | New: **who-knows map** (ownership and recency from git history, linked to areas of the code). Watch: `big picture` should end with "who to ask about what". |
| 6 | **Fragile model of what the machine does** (state, assignment, references, call stack). | Beginners mostly; also experienced devs in a new paradigm. | Many novices cannot trace short code; 941 students, multi-national ([Lister 2004](https://www.cs.auckland.ac.nz/~j-hamer/ITiCSE04-wg.pdf)). Many students hold non-viable models of reference assignment, and those who don't do better ([Ma et al. 2011](https://strathprints.strath.ac.uk/id/eprint/32926)). Notional machine is a "major challenge" ([Sorva 2013](https://doi.org/10.1145/2483710.2483713)). CS1 failure rate 28% in 2017 ([Bennedsen & Caspersen 2019](https://users-cs.au.dk/mec/publications/journal/60-inroads-failure-rates-12.pdf)), 32.3% in Watson & Li's 2014 review (as reported there). | Strong | Existing: `predict the behaviour`, `worked example`. New: **trace the machine** mode (step through real code, learner draws stack/heap state, tutor checks it). New: **misconception probes** chosen by what concepts the repo actually uses. |
| 7 | **Debugging without a method**: weak hypotheses, unhelpful error messages, hard reproduction. | Beginners strongly; everyone in unfamiliar systems. | Debugging is hard to learn and hard to teach ([McCauley 2008](https://doi.org/10.1080/08993400802114581)). Error messages have long been found unhelpful to novices ([Becker et al., ITiCSE WG 2019](https://iticse19-wg10.github.io)). Bug repro steps and root causes were among the hardest info to find ([Ko 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)). Largest AI-related skill loss was on debugging ([Shen & Tamkin 2026](https://www.anthropic.com/research/AI-assistance-coding-skills)). | Strong | Existing: `bug trace`, `on-call drill`, `what can go wrong`. New: **hypothesis log** inside bug trace (state hypothesis, predict evidence, test, update). New: **read the error** drill on real stack traces from this repo. |
| 8 | **Understanding someone else's change in review**, especially large or AI-written changes. | Reviewers, maintainers, leads. | Change understanding is the core review challenge, mostly unmet by tools ([Bacchelli & Bird 2013](https://web.eecs.umich.edu/~weimerw/2018-481/readings/codereview.pdf)). Engineers struggle to understand code changes; rationale matters most ([Tao et al., FSE 2012](https://www.cse.ust.hk/%7Ehunkim/papers/tao-fse2012.pdf)). DORA 2024 links AI adoption to larger change lists and lower stability ([DORA 2024](https://cloud.google.com/blog/products/devops-sre/announcing-the-2024-dora-report)). 66% are frustrated by AI output that is "almost right" ([Stack Overflow 2025](https://stackoverflow.blog/2025/07/29/developers-remain-willing-but-reluctant-to-use-ai-the-2025-developer-survey-results-are-here/)). | Strong for review difficulty; moderate for the AI-specific part | Existing: PR stack and recent-changes sources with `guided tour`. New: **review drill** (review a real past PR, then compare with what the actual reviewers caught). |
| 9 | **Onboarding friction**: no obvious place to start, stale docs, environment setup, fear of asking. | New hires, OSS newcomers, remote hires. | Five barrier categories incl. "finding a way to start" and documentation problems ([Steinmacher SLR, 2015](https://www.ime.usp.br/~gerosa/papers/IST_SysReview_PrePrint.pdf)). 93% see incomplete or outdated docs as a pervasive problem ([GitHub OSS Survey 2017](https://opensourcesurvey.org/2017/)). New grads' struggles were mostly social and orientation, not coding (8 hires observed, [Begel & Simon 2008](https://www.microsoft.com/en-us/research/?p=154726)). Mentors, prior skills and asking questions shortened ramp-up at Microsoft ([Rastogi et al., ESEM 2015](https://speakerdeck.com/tomzimmermann/ramp-up-journey-of-new-hires-tug-of-war-of-aids-and-impediments)). | Strong for the barrier types; moderate for specifics | Existing: `big picture`, `guided tour`. New: **first-day path** (run it, test it, change one thing, see it in CI). New: **first task picker**. |
| 10 | **Concurrency, async, transactions, distributed failure, error handling.** | Mid-level and senior engineers on real systems. | 92% of catastrophic failures in 198 distributed-system failures came from bad handling of non-fatal errors; 77% reproducible by a unit test ([Yuan, OSDI 2014](https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan)). 22 concurrency attacks in 12 eCommerce apps due to weak isolation and misused transactions ([Warszawski & Bailis, SIGMOD 2017](https://blog.acolyer.org/2017/08/07/acidrain-concurrency-related-attacks-on-database-backed-web-applications/)). ~92% of 105 real concurrency bugs triggered by ordering 4 or fewer memory accesses ([Lu et al., ASPLOS 2008](https://www.cs.columbia.edu/~junfeng/10fa-e6998/papers/concurrency-bugs.pdf)). | Strong for failure data; weak for learner-misconception data on async | Existing: `what can go wrong`, `on-call drill`. New: **failure injection** practice in the scratch repo (kill a dependency, race two requests, see what breaks). |
| 11 | **Legacy and technical debt: fear of changing things.** | Engineers on large or old systems. | Self-reported 23% of working time wasted due to technical debt, n=43 ([Besker et al., JSS 2019](https://research.chalmers.se/publication/511450)). Fear of change itself is mostly described in practitioner books, not measured. | Moderate for time loss; weak for "fear" | Existing: file history, `why it's built this way`. New: **safety-net check** (what tests cover this, what would catch a mistake). Chesterton's fence drill (see #2). |
| 12 | **Tooling mental models**: git, builds, CI, flaky tests. | Beginners (git), newcomers (build/CI), everyone (flakiness). | Git's difficulty comes from its conceptual model ([Perez De Rosso & Jackson, Onward 2013](https://dspace.mit.edu/handle/1721.1/105233)). ~1.5% of Google test runs flaky ([Micco, Google 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)). Environment setup was a time sink for Microsoft new hires ([Rastogi 2015](https://speakerdeck.com/tomzimmermann/ramp-up-journey-of-new-hires-tug-of-war-of-aids-and-impediments), from summary). | Moderate | New: **toolchain tour** watch style (how code gets from laptop to prod in this repo). New: **git state** exercises in the scratch copy. |
| 13 | **Confusing code constructs and poor names.** | Everyone; novices more. | Small "atoms of confusion" cause measurable misreads ([Gopstein, FSE 2017](https://pure.psu.edu/en/publications/understanding-misunderstandings-in-source-code/)); Java replication found 2.7 to 56 times more errors for 7 of 14 atoms ([Langhout & Aniche 2021](https://arxiv.org/abs/2103.05424)). Full-word names gave 19% faster defect finding, 72 devs ([Hofmeister et al., EMSE 2019](https://rd.springer.com/content/pdf/10.1007/s10664-018-9678-6.pdf)). But general readability metrics do not predict understandability ([Scalabrino, TSE 2019](https://www.cs.wm.edu/~denys/pubs/TSE'19-Understandability.pdf)). | Moderate | Existing: `predict the behaviour` should pick confusing lines from the real repo. |
| 14 | **Low confidence and impostor feelings.** | Juniors, under-represented groups, career changers. | 52.7% of 624 software engineers report frequent to intense impostor feelings; higher for women (60.6%) ([Guenes et al., ICSE-SEIS 2024](https://arxiv.org/abs/2312.03966)). | Moderate | Tone and pacing across all modes. Show progress (spaced review history). Normalise struggle with data. |

---

## 3. Detail by area

### 3.1 Program comprehension

**How much time it takes**

- 58% of developer time goes to comprehension. 78 professional developers, 3,148 hours, seven projects. Seniors spend a smaller share than juniors. ([Xia et al., TSE 2018](https://xin-xia.github.io/publication/TSE17.pdf)) **Moderate to strong.**
- About 70% of IDE time was "understanding" in 740 sessions from 18 developers. This figure comes from the authors' slides; I could not find it in the paper text. ([Minelli, Mocci, Lanza, ICPC 2015](https://sonar.ch/documents/328164/files/Mine2015b.pdf), [slides](https://www.slideshare.net/slideshow/mining-ide-interaction-data/59288544)) **Moderate.**
- In a lab study, developers spent 35% of their time on the mechanics of redundant navigation between code fragments. 10 developers, 70 minutes each. ([Ko et al., TSE 2006](https://faculty.washington.edu/ajko/papers/Ko2006SeekRelateCollect.pdf)) **Moderate.**
- Google developers ran 5 code-search sessions and 12 queries per workday on average ([Sadowski, Stolee, Elbaum, FSE 2015](https://research.google/pubs/how-developers-search-for-code-a-case-study/)). Search is mostly about finding examples and understanding how code works. **Moderate.**

**Information needs while reading**

- 17 Microsoft developers observed. 21 information types. Most frequently sought: awareness of artifacts and coworkers. Most often deferred: why code was written a particular way, what a program is supposed to do, and the cause of a program state. Bug repro steps and root causes were "nearly impossible to find". ([Ko, DeLine, Venolia, ICSE 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)) **Strong** (widely replicated in later work).
- Programmers ask 44 kinds of questions during change tasks. They move from "find a focus point" to "expand it" to "understand a subgraph" to "understand groups of subgraphs". Tools support the early questions far better than the later ones. ([Sillito, Murphy, De Volder, TSE 2008](https://open.library.ubc.ca/collections/831/items/1.0052042)) **Strong** (partially replicated, ICPC 2019).
- Top problem for Microsoft developers: understanding the rationale behind code (66%). Developers keep rich mental models in their heads and rarely write them down. ([LaToza, Venolia, DeLine, ICSE 2006](https://www.st.cs.uni-saarland.de/edu/empirical-se/2006/PDFs/latoza06.pdf)) **Strong.**

**What makes code hard to understand**

- Specific small patterns ("atoms of confusion") cause real misreads ([Gopstein, FSE 2017](https://pure.psu.edu/en/publications/understanding-misunderstandings-in-source-code/); [Java replication 2021](https://arxiv.org/abs/2103.05424)). **Moderate.**
- Full-word identifiers beat letters and abbreviations by 19% in defect-finding speed ([Hofmeister et al., EMSE 2019](https://rd.springer.com/content/pdf/10.1007/s10664-018-9678-6.pdf)). **Moderate.**
- Conflict: 121 code metrics (complexity, readability) did not predict how well people understood code ([Scalabrino et al., TSE 2019](https://www.cs.wm.edu/~denys/pubs/TSE'19-Understandability.pdf)). So "hard to understand" is mostly about missing context and concepts, not surface style. **Moderate.**
- Caution: comprehension experiments vary a lot in design, so results are hard to compare ([Wyrich, Bogner, Wagner, ACM CSUR 2023](https://arxiv.org/abs/2206.11102), 95 experiments over 40 years).

**Implication for the skill:** Most time is spent on the later, harder questions (how pieces connect, why). Videos should answer "why" and "how it connects", not just narrate lines. Every tour should name the 3 to 5 questions a reader will have and answer them with evidence from the repo.

### 3.2 Onboarding to an unfamiliar codebase

- OSS newcomer barriers fall into five groups: social interaction, finding a way to start, documentation problems, code issues, and newcomers' own knowledge. 20 empirical studies reviewed. ([Steinmacher et al., IST 2015](https://www.ime.usp.br/~gerosa/papers/IST_SysReview_PrePrint.pdf)) **Strong.**
- 93% of OSS respondents call incomplete or outdated docs a pervasive problem; 60% of contributors rarely or never write docs. 5,500+ respondents. ([GitHub Open Source Survey 2017](https://opensourcesurvey.org/2017/)) **Strong** (large sample, self-report).
- New college grads at Microsoft struggled most with communication, collaboration and orientation, and with knowing when to ask for help, not with programming itself. 8 hires, 85 hours observed. ([Begel & Simon, SIGCSE 2008](https://www.microsoft.com/en-us/research/?p=154726)) **Moderate** (small, deep).
- Mentors, prior knowledge of the needed skills, and asking questions shortened ramp-up across thousands of Microsoft developers. Environment setup was a notable time sink. ([Rastogi et al., ESEM 2015](https://speakerdeck.com/tomzimmermann/ramp-up-journey-of-new-hires-tug-of-war-of-aids-and-impediments); details from summaries, full text not checked) **Moderate.**
- Onboarding tasks and strategies across 32 developers and 15 managers at Microsoft ([Ju et al., ICSE 2021](https://arxiv.org/abs/2103.05055)). Remote onboarding survey of 267 new hires: hard to build relationships and get informal help ([Rodeghero et al., ICSE-SEIP 2021](https://arxiv.org/abs/2011.08130)). **Moderate.**
- Tacit knowledge: 65% of 133 popular GitHub projects have truck factor of 2 or less ([Avelino et al., ICPC 2016](https://arxiv.org/abs/1604.06766)). 30% of developers hit knowledge silos 10+ times a week ([Stack Overflow 2024](https://survey.stackoverflow.co/2024/professional-developers)). **Strong.**
- How long ramp-up takes: no reliable, current, primary figure found. Numbers like "3 to 6 months" circulate but I could not source them. **Unsourced.**

**Implication:** Onboarding is as much about orientation and people as about code. The skill should produce "where to start", "how to run it", and "who knows what", not only code tours.

### 3.3 Mental models and misconceptions

- **Notional machine.** Novices need an explicit model of what the computer does when it runs their code. Sorva argues it should be a stated learning goal. ([Sorva, TOCE 2013](https://doi.org/10.1145/2483710.2483713); origin in [du Boulay 1986](https://doi.org/10.2190/3LFX-9RRF-67T8-UVK9)) **Strong.**
- **Misconception catalogue.** Difficulties are syntactic, conceptual and strategic. Conceptual ones (variables, assignment, references, control flow, objects) are the stubborn ones. ([Qian & Lehman, TOCE 2017](https://core.ac.uk/download/511343454.pdf)) **Strong.**
- **Reading and tracing.** 941 students across countries; most did much worse than expected at reading and tracing short code. Reading skill is a prerequisite for writing. ([Lister et al., ITiCSE WG 2004](https://www.cs.auckland.ac.nz/~j-hamer/ITiCSE04-wg.pdf)) **Strong.** A theory of instruction based on this: teach reading and tracing before writing ([Xie et al., CSE 2019](https://doi.org/10.1080/08993408.2019.1565235)).
- **References and aliasing.** Many students had non-viable models of reference assignment; object reference was the most worrying. Cognitive conflict plus visualisation helped. ([Ma et al., CSE 2011](https://strathprints.strath.ac.uk/id/eprint/32926)) **Moderate.**
- **Recursion.** Classic finding: many novices hold a "loop" or "copies" model instead of a viable one (Kahney 1983; Götschi, Sanders, Galpin, SIGCSE 2003, "Mental models of recursion"). **Moderate.** No current percentage verified.
- **Async / event loop.** I found no strong peer-reviewed study of developer misconceptions about async/await. Practitioner lists exist (forgetting `await`, `await` in `forEach`). **Weak.** Worth probing anyway because the concurrency-bug data below shows ordering is where real bugs live.
- **Concurrency.** 105 real concurrency bugs: about 92% can be triggered by forcing an order among 4 or fewer memory accesses; 34% of non-deadlock bugs involve several variables ([Lu et al., ASPLOS 2008](https://www.cs.columbia.edu/~junfeng/10fa-e6998/papers/concurrency-bugs.pdf)). **Strong.**
- **ORMs and transactions.** Weak isolation and misused transactions led to 22 verified attacks in 12 eCommerce apps used on 2M+ sites ([ACIDRain, SIGMOD 2017](https://blog.acolyer.org/2017/08/07/acidrain-concurrency-related-attacks-on-database-backed-web-applications/)). ORM code hides expensive or wrong database access (Chen et al., ICSE 2014, "Detecting performance anti-patterns for applications developed using object-relational mapping"). **Strong** for the failure data.
- **Distributed systems.** 92% of catastrophic failures in 198 failures from Cassandra, HBase, HDFS, MapReduce and Redis came from wrong handling of non-fatal errors. Many handlers were empty or marked TODO. ([Yuan et al., OSDI 2014](https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan)) **Strong.**
- **Types.** About 15% of 400 public JavaScript bugs would have been caught by Flow or TypeScript ([Gao, Bird, Barr, ICSE 2017](https://discovery-pp.ucl.ac.uk/id/eprint/10064729/1/typestudy.pdf)). Types are partial documentation of intent. **Moderate.**
- **Experts read in "plans" and chunks.** Experts recognise programming plans and get confused when code breaks conventions ([Soloway & Ehrlich, TSE 1984](https://doi.org/10.1109/TSE.1984.5010283)). **Strong** (classic).

**Implication:** Misconceptions are predictable. The tutor can detect which concepts a repo leans on (shared mutable state, async, transactions, retries, distributed calls) and probe those with targeted predict-the-output questions on real code.

### 3.4 Debugging

- Debugging is hard to learn and hard to teach. Novices often lack a systematic process and good hypotheses ([McCauley et al., CSE 2008](https://doi.org/10.1080/08993400802114581)). **Strong.**
- Programming error messages have been studied since the 1960s and are widely found unhelpful to novices ([Becker et al., ITiCSE WG 2019](https://iticse19-wg10.github.io), 300+ references). **Strong.**
- Developers lean on print statements and logs; the IDE debugger is used less than expected. 176 surveyed, 458 instrumented. Authors call for more hands-on debugging training. ([Beller et al., ICSE 2018](https://www.spinellis.gr/pubs/conf/2018-ICSE-debugging-analysis/html/BSSZ18.pdf)) **Moderate.**
- Reproduction and root cause are among the hardest information to obtain ([Ko 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)). **Strong.**
- In the 2026 Anthropic trial, AI users' largest skill gap was on debugging. Learners who let AI debug iteratively scored lowest (about 24%). ([Shen & Tamkin 2026](https://www.anthropic.com/research/AI-assistance-coding-skills)) **Moderate.**
- "Developers spend 35 to 50% of time debugging" is widely quoted but traces back to a 2013 university-commissioned report, not a peer-reviewed study. **Weak / do not use.**

**Implication:** `bug trace` should teach a method, not only find the bug. Make the learner state a hypothesis and the evidence that would confirm or kill it before each step.

### 3.5 Tools and workflow

- Git is hard because of its concepts (staging area, detached HEAD, branches as pointers), not just its commands ([Perez De Rosso & Jackson, Onward 2013](https://dspace.mit.edu/handle/1721.1/105233)). **Moderate.**
- Flaky tests: about 1.5% of all test runs at Google show a flaky result ([Micco, Google Testing Blog 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)). "16% of tests have some flakiness" is cited by others from the same talk; I could not confirm it in the post. **Moderate.**
- Environment setup is a known newcomer time sink ([Rastogi 2015](https://speakerdeck.com/tomzimmermann/ramp-up-journey-of-new-hires-tug-of-war-of-aids-and-impediments); [Steinmacher 2015](https://www.ime.usp.br/~gerosa/papers/IST_SysReview_PrePrint.pdf)). **Moderate.**
- Developers lose 6+ hours a week (90%) and 10+ hours (50%) to non-coding friction; top causes include finding information and context switching ([Atlassian DevEx 2025](https://www.atlassian.com/blog/developer/developer-experience-report-2025), 3,500 respondents, vendor). **Weak to moderate.**

**Implication:** Build, test and CI are part of "understanding the codebase". A newcomer who cannot run the tests cannot do any of the practice modes.

### 3.6 Code review

- Microsoft: reviewers expect to find defects, but reviews mostly deliver knowledge transfer and awareness. Understanding the change is the key challenge and tools mostly don't meet it. ([Bacchelli & Bird, ICSE 2013](https://web.eecs.umich.edu/~weimerw/2018-481/readings/codereview.pdf)) **Strong.**
- Engineers need the rationale of a change most and find it hardest to get. Good check-in descriptions help. ([Tao et al., FSE 2012](https://www.cse.ust.hk/%7Ehunkim/papers/tao-fse2012.pdf)) **Moderate.**
- Google keeps changes small: median about 24 lines changed, median under 4 hours to approval (figures from secondary summaries of [Sadowski et al., ICSE-SEIP 2018](https://research.google/pubs/modern-code-review-a-case-study-at-google/); not checked in full text). **Moderate.**
- About a third of Microsoft review comments were rated not useful in a study of 1.5M comments (figure from a later paper citing [Bosu, Greiler, Bird, MSR 2015](https://www.microsoft.com/en-us/research/?p=168510)). **Moderate.**
- AI and review load: DORA 2024 found AI adoption came with larger change lists and lower delivery stability ([DORA 2024](https://cloud.google.com/blog/products/devops-sre/announcing-the-2024-dora-report)). Claude Code PRs in OSS merged at 83.8% vs 91.0% for human PRs; about half needed human revision first; 567 PRs ([Watanabe et al., 2025, accepted TOSEM](https://arxiv.org/abs/2509.14745)). **Moderate.**

**Implication:** A PR-stack video is already a good fit. The missing piece is practice: reviewing a real change and getting feedback on what you missed.

### 3.7 Legacy code

- Rationale is the main missing piece (see 3.1). The people who knew have often left (truck factor data, 3.2).
- Self-reported 23% of working time is wasted because of technical debt; extra testing is the biggest cost ([Besker, Martini, Bosch, JSS 2019](https://research.chalmers.se/publication/511450)). Small sample (43). **Moderate.**
- "Fear of changing things" and Chesterton's fence (don't remove a fence until you know why it's there) are common practitioner ideas (e.g. Feathers, *Working Effectively with Legacy Code*, 2004). I found no strong measurement of the fear itself. **Weak.** The practical cure in the literature is the same: tests as a safety net and recovered rationale.

**Implication:** For legacy code the skill's highest-value output is (a) "why is this here" with evidence from history, and (b) "what will catch me if I break it". A scratch copy lets learners safely remove a fence and see what breaks, which no doc can do.

### 3.8 AI-assisted coding (2024-2026)

**Adoption and trust**

- 46% don't trust the accuracy of AI output; 66% are frustrated by "almost right" solutions; 45% say debugging AI code takes longer ([Stack Overflow 2025](https://stackoverflow.blog/2025/07/29/developers-remain-willing-but-reluctant-to-use-ai-the-2025-developer-survey-results-are-here/)). **Strong** (large survey, self-report).
- 90% use AI; 30% trust AI-generated code little or not at all ([DORA 2025](https://blog.google/technology/developers/dora-report-2025/), ~5,000 respondents). 2024: 39% little or no trust ([DORA 2024](https://cloud.google.com/blog/products/devops-sre/announcing-the-2024-dora-report)). **Strong.**
- Top developer concerns include inconsistent code quality and harm to their own skills ([JetBrains 2025](https://blog.jetbrains.com/research/2025/10/state-of-developer-ecosystem-2025/), 24,534 devs; no percentage found for the skills item). **Moderate.**

**Productivity: the evidence conflicts**

| Study | Setting | Result | Strength |
|---|---|---|---|
| [Peng et al. 2023](https://arxiv.org/abs/2302.06590) | Lab, one greenfield task (HTTP server in JS) | 55.8% faster with Copilot | Moderate (narrow task) |
| [Cui et al. 2025, Management Science](https://papers.ssrn.com/abstract=4945566) | 3 field experiments, 4,867 devs | 26% more completed tasks; gains mostly for less experienced devs; quality not measured | Strong for output, silent on quality |
| [Paradis et al., Google, ICSE-SEIP 2025](https://arxiv.org/abs/2410.12944) | RCT, 96 Google engineers | About 21% faster (figure per a later Google paper; check original) | Moderate |
| [METR 2025](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/) | RCT, 16 experienced OSS devs, 246 tasks in repos they knew well | 19% *slower*; they believed 20% faster | Moderate (small n, strong design) |
| [METR update, Feb 2026](https://metr.org/blog/2026-02-24-uplift-update/) | Follow-up | Results unreliable due to selection effects (30-50% of devs avoided submitting tasks they didn't want to do without AI). METR thinks devs are likely more sped up now. | Weak (by METR's own account) |
| [DORA 2024](https://cloud.google.com/blog/products/devops-sre/announcing-the-2024-dora-report) vs [DORA 2025](https://blog.google/technology/developers/dora-report-2025/) | Large surveys | 2024: per 25% more AI adoption, throughput -1.5%, stability -7.2%. 2025: AI now correlates with higher throughput, still hurts stability. AI is "an amplifier". | Strong (correlational) |

How to read the conflict: gains are largest on greenfield or well-specified tasks and for less experienced developers. Gains shrink or reverse for experts working in large, familiar, high-standard codebases, where understanding context is the bottleneck. Self-reports overstate speed.

**Learning and skill formation: the evidence mostly agrees**

- Anthropic RCT (2026): 52 mostly junior engineers learning a new async library (Trio). AI group 50% vs 67% on the quiz; no significant time saving; biggest gap on debugging. High scorers used AI for "generation then comprehension" (~86%), "hybrid code-explanation" (~68%) and "conceptual inquiry" (~65%). Low scorers delegated (~39%) or let AI debug iteratively (~24%). Subgroups are tiny (2 to 7 people). ([Anthropic](https://www.anthropic.com/research/AI-assistance-coding-skills), [arXiv 2601.20245](https://arxiv.org/abs/2601.20245)) **Moderate.**
- High-school maths field experiment (~1,000 students): unrestricted ChatGPT led to 17% worse exam results once removed; a tutor version with guardrails largely removed the harm ([Bastani et al., PNAS 2025](https://papers.ssrn.com/abstract=4895486)). **Strong** (large RCT, non-coding domain).
- Novices with GenAI: existing metacognitive problems persist and new ones appear; the gap between strong and weak students widens ([Prather et al., ICER 2024](https://arxiv.org/abs/2405.17739), 21 participants). **Moderate.**
- Conflict: kids aged 10-17 using Codex did not do worse on a one-week retention test (slightly better, not significant), and those with more prior knowledge benefited ([Kazemitabaar et al., CHI 2023](https://arxiv.org/abs/2302.07427), n=69). Note: in that study learners still had to modify code themselves after each generated task. **Moderate.**
- Knowledge workers: higher confidence in GenAI goes with less critical thinking; effort shifts from doing to verifying and "stewarding" ([Lee et al., CHI 2025](https://advait.org/files/lee_2025_ai_critical_thinking_survey.pdf)). **Moderate** (self-report).

Synthesis: AI hurts learning when it replaces the learner's thinking and helps (or is neutral) when the learner still has to explain, modify, or question. This is a design spec for the skill.

**Understanding and trusting AI-written code**

- Copilot users had trouble understanding, editing and debugging generated snippets, which hurt task success; most still preferred it ([Vaithilingam et al., CHI EA 2022](https://par.nsf.gov/biblio/10366304), n=24). **Moderate.**
- AI users wrote less secure code in 4 of 5 tasks and were more likely to believe it was secure. Those who trusted the AI less did better. ([Perry et al., CCS 2023](https://arxiv.org/abs/2211.03622)) **Moderate.**
- Code-quality trend data: copy-pasted lines exceeded moved (refactored) lines for the first time in 2024 ([GitClear 2025](https://www.gitclear.com/ai_assistant_code_quality_2025_research), vendor, not peer reviewed). DORA 2024 instead reported a small rise in self-rated code quality. **Weak; evidence conflicts.**
- "Comprehension debt" (shipping code nobody on the team understands) is a popular 2025 term in blogs. I found no measurement of it. **Weak / unsourced.**

### 3.9 Learning-science factors

- **Cognitive load.** Working memory is small; unfamiliar code overloads it. Worked examples beat unguided problem solving for novices ([Sweller 1988](https://doi.org/10.1207/s15516709cog1202_4)). **Strong.** But the benefit flips for experts (**expertise reversal**, [Kalyuga et al. 2003](https://doi.org/10.1207/S15326985EP3801_4)). The skill must fade scaffolds as the learner improves.
- **Subgoal labels** in worked examples improved programming performance in several studies 2012-2016 (Margulieux, Morrison, Guzdial; [summary](https://link.springer.com/content/pdf/10.1186/s40594-020-00222-7.pdf)). **Moderate.**
- **Parsons problems** (reorder given lines) reach similar learning in less time than writing from scratch (Ericson, Margulieux, Rick, Koli Calling 2017). **Moderate.**
- **Predict before run.** PRIMM (Predict, Run, Investigate, Modify, Make) was positive in a 13-school, ~500-student evaluation (secondary description of [Sentance et al., CSE 2019](https://core.ac.uk/download/201007016.pdf)). **Moderate.**
- **Self-explanation.** Prompting learners to explain gives a medium effect, g = 0.55 across 64 reports ([Bisra et al., EPR 2018](https://doi.org/10.1007/s10648-018-9434-x)). **Strong.** Supports `teach-back`.
- **Retrieval practice.** Practice tests beat restudying ([Adesope et al., RER 2017](https://doi.org/10.3102/0034654316689306); g of about 0.70 per a secondary source). **Strong.** Supports `learn-and-test`.
- **Spacing.** Spaced study beats massed study; the best gap grows with how long you need to remember ([Cepeda et al., Psych Bulletin 2006](https://pubmed.ncbi.nlm.nih.gov/16719566/), 839 assessments). **Strong.** Supports `spaced review`.
- **Illusion of understanding.** People overrate their understanding until asked to explain ([Rozenblit & Keil 2002](https://doi.org/10.1207/s15516709cog2605_1)). **Strong.** This is why passive watching is risky: a smooth video feels like understanding.
- **Transfer.** Knowledge from one codebase transfers poorly unless the general concept is made explicit. Experts transfer because they recognise "plans" ([Soloway & Ehrlich 1984](https://doi.org/10.1109/TSE.1984.5010283)). **Strong** (classic). Videos should name the general pattern ("this is a retry with backoff") as well as the local code.
- **Feedback.** Feedback helps on average, but in over a third of cases in a large meta-analysis it made performance worse, especially when it focused on the person rather than the task ([Kluger & DeNisi 1996](https://doi.org/10.1037/0033-2909.119.2.254)). **Strong.** Tutor feedback should be about the code and the reasoning, never about the learner.
- **Motivation and confidence.** 52.7% of software engineers report frequent to intense impostor feelings, linked to lower perceived productivity ([Guenes et al., ICSE-SEIS 2024](https://arxiv.org/abs/2312.03966)). **Moderate.**

---

## 4. Gaps in our tool

What exists today:

- Watch styles: guided tour, big picture, worked example, Socratic, why-it's-built-this-way, what-can-go-wrong, rebuild-from-scratch, learn-and-test.
- Sources: codebase, PR stack, recent changes, file history, incident.
- Practice modes: Socratic, teach-back, predict-the-behaviour, bug trace, on-call drill, hands-on exercise with TODO(human), spaced review.

These already cover comprehension, worked examples, self-explanation, retrieval, spacing and debugging well. The gaps:

### Gap 1. Rationale and ownership recovery ("why is it like this", "who knows")

Struggles #2, #5, #11. `why-it's-built-this-way` explains design, but nothing produces evidence-backed rationale for a specific line, or tells you who to ask.

Proposals:

- **Rationale card** (watch source + output): for a chosen line, function or file, walk `git log -L` / blame to the commits, PRs, issues and review threads that introduced and changed it. Output: what problem it solved, what was tried before, what it guards against, confidence level, and links. Say plainly when history does not explain it.
- **Chesterton's fence drill** (practice): the tutor picks a guard, special case or odd-looking line. Learner predicts why it exists. Then they remove it in the scratch copy, run the tests or a repro, and see what breaks. If nothing breaks, the drill ends with "this is untested; here is the test you would need before deleting it".
- **Who-knows map** (output of `big picture`): areas of code mapped to recent and deep contributors, with truck-factor warnings.

### Gap 2. A comprehension gate for AI-written code

Struggles #3, #4, #8. The evidence says AI harms learning when it replaces thinking. Nothing in the current tool targets code the learner (or their agent) just generated.

Proposals:

- **Explain-before-accept** mode: after an agent writes a change, the tutor asks the human 2 to 4 targeted questions (what happens on this input, why this branch, what breaks if X fails). The change is "understood" only when the answers are right. This copies the "generation then comprehension" pattern that scored highest in the Anthropic trial.
- **AI change review drill**: present a real AI-written diff with a planted or real "almost right" flaw (off-by-one, missing error path, wrong isolation level). Learner reviews it. Feedback names what they missed.
- **Hands-off levels**: let the user pick how much the agent may write in learning mode (none, hints only, scaffold with TODO(human), full code then quiz). Default to more learner work for beginners.

### Gap 3. Calibration against the illusion of understanding

Struggle #4. Watching a smooth video creates false confidence. The METR and Perry studies show people misjudge themselves even when experienced.

Proposals:

- **Calibration check** after every video and practice session: learner rates confidence (1 to 5), answers 3 predict or explain questions, then sees confidence vs score. Track the gap over time and use it to schedule `spaced review`.
- Make `learn-and-test` the default ending for every watch style, not a separate style.

### Gap 4. Targeted misconception probes and a "trace the machine" mode

Struggles #6, #10. Misconceptions are predictable, and real systems fail on state, ordering, transactions and error handling.

Proposals:

- **Concept scan**: detect which risky concepts the repo uses (shared mutable state, aliasing, async/await, threads, ORM sessions and transactions, retries, distributed calls, caching). Generate short predict-the-output probes on the real code for each.
- **Trace the machine** (practice): step through a real code path; learner writes down call stack, variable values and object references at each step; tutor checks against an actual run (debugger or logging in the scratch copy).
- **Failure injection** (practice, extends `on-call drill`): in the scratch copy, kill a dependency, add latency, race two requests, or make a DB write fail. Learner predicts the outcome, then runs it. Directly targets the Yuan et al. finding that most catastrophic failures sit in error-handling paths.

### Gap 5. Onboarding orientation: start here, run it, ship one thing

Struggles #1, #9, #12. Current styles explain code, but don't get a newcomer to a working loop.

Proposals:

- **First-day path** (watch + practice): how to install, run, test, and deploy this repo; the 10 files to read first and in what order; one tiny real change taken through tests and CI in the scratch copy.
- **Toolchain tour** (watch style): how code goes from editor to production here: build, test layers, CI jobs, flaky-test handling, release.
- **Git state exercises** in the scratch copy for learners who struggle with git's model (branches as pointers, staging, rebase vs merge, recovering "lost" work).
- **First task picker**: suggest small, real, low-risk tasks (good-first-issue style) matched to what the learner has studied.

### Gap 6. Debugging method and error reading

Struggle #7. `bug trace` finds bugs, but the research says the method is what novices lack.

Proposals:

- **Hypothesis log** inside `bug trace` and `on-call drill`: each step must state a hypothesis, the evidence that would confirm or refute it, and the result. The tutor critiques the hypotheses, not just the final answer.
- **Read the error** micro-drill: show a real stack trace or error from this repo (from tests, CI logs or the incident source). Learner identifies the failing frame, the likely cause, and the next check.

### Gap 7. Code review practice

Struggle #8. PR-stack videos help understand a change, but nobody practises reviewing.

Proposal:

- **Review replay**: pick a merged PR with substantive review comments. Learner reviews it cold, then sees what the real reviewers found and what was fixed later (follow-up bug fixes are strong ground truth). Score by overlap and by misses that mattered.

### Gap 8. Adaptivity and tone

Struggles #13, #14 and the expertise-reversal effect.

Proposals:

- **Level detection** from the first few answers, then fade scaffolding (worked example, then completion problems with TODO(human), then open tasks).
- Every video should **name the general pattern** as well as the local code, to help transfer.
- Feedback rules: about the code and reasoning, never the person; normalise struggle (for example, "most people miss this").

### Proposal priority

| Priority | Proposal | Why first |
|---|---|---|
| 1 | Explain-before-accept gate for AI-written code | Newest, fastest-growing problem; the evidence gives a clear design; nobody else does it well. |
| 2 | Rationale card + Chesterton's fence drill | Hits the most-replicated pain ("why"), and the scratch copy makes the drill uniquely possible. |
| 3 | Calibration check at the end of every session | Cheap, applies everywhere, directly counters the illusion of understanding. |
| 4 | Concept scan + trace the machine + failure injection | Covers beginners (state, references) and seniors (async, transactions, error paths) with one mechanism. |
| 5 | First-day path + who-knows map | Turns the skill from "explainer" into "onboarding"; covers setup, orientation and tacit knowledge. |

---

## 5. Sources

Program comprehension and information needs

- Xia, Bao, Lo, Xing, Hassan, Li. Measuring Program Comprehension: A Large-Scale Field Study with Professionals. TSE 2018. https://xin-xia.github.io/publication/TSE17.pdf
- Minelli, Mocci, Lanza. I Know What You Did Last Summer: An Investigation of How Developers Spend Their Time. ICPC 2015. https://sonar.ch/documents/328164/files/Mine2015b.pdf (slides: https://www.slideshare.net/slideshow/mining-ide-interaction-data/59288544)
- Ko, Myers, Coblenz, Aung. An Exploratory Study of How Developers Seek, Relate, and Collect Relevant Information during Software Maintenance Tasks. TSE 2006. https://faculty.washington.edu/ajko/papers/Ko2006SeekRelateCollect.pdf
- Ko, DeLine, Venolia. Information Needs in Collocated Software Development Teams. ICSE 2007. https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf
- LaToza, Venolia, DeLine. Maintaining Mental Models: A Study of Developer Work Habits. ICSE 2006. https://www.st.cs.uni-saarland.de/edu/empirical-se/2006/PDFs/latoza06.pdf
- Sillito, Murphy, De Volder. Asking and Answering Questions during a Programming Change Task. TSE 2008. https://open.library.ubc.ca/collections/831/items/1.0052042
- Sadowski, Stolee, Elbaum. How Developers Search for Code: A Case Study. FSE 2015. https://research.google/pubs/how-developers-search-for-code-a-case-study/
- Gopstein et al. Understanding Misunderstandings in Source Code. FSE 2017. https://pure.psu.edu/en/publications/understanding-misunderstandings-in-source-code/
- Langhout, Aniche. Atoms of Confusion in Java. ICPC 2021. https://arxiv.org/abs/2103.05424
- Hofmeister, Siegmund, Holt. Shorter Identifier Names Take Longer to Comprehend. SANER 2017 / EMSE 2019. https://rd.springer.com/content/pdf/10.1007/s10664-018-9678-6.pdf
- Scalabrino et al. Automatically Assessing Code Understandability. TSE 2019. https://www.cs.wm.edu/~denys/pubs/TSE'19-Understandability.pdf
- Wyrich, Bogner, Wagner. 40 Years of Designing Code Comprehension Experiments. ACM CSUR 2023. https://arxiv.org/abs/2206.11102

Onboarding and tacit knowledge

- Steinmacher, Graciotto Silva, Gerosa, Redmiles. A Systematic Literature Review on the Barriers Faced by Newcomers to OSS Projects. IST 2015. https://www.ime.usp.br/~gerosa/papers/IST_SysReview_PrePrint.pdf
- GitHub Open Source Survey 2017. https://opensourcesurvey.org/2017/
- Begel, Simon. Struggles of New College Graduates in Their First Software Development Job. SIGCSE 2008. https://www.microsoft.com/en-us/research/?p=154726
- Rastogi, Thummalapenta, Zimmermann et al. Ramp-up Journey of New Hires. ESEM 2015. https://speakerdeck.com/tomzimmermann/ramp-up-journey-of-new-hires-tug-of-war-of-aids-and-impediments
- Ju, Sajnani, Kelly, Herzig. A Case Study of Onboarding in Software Teams. ICSE 2021. https://arxiv.org/abs/2103.05055
- Rodeghero, Zimmermann, Houck, Ford. Please Turn Your Cameras On: Remote Onboarding of Software Developers during a Pandemic. ICSE-SEIP 2021. https://arxiv.org/abs/2011.08130
- Avelino, Passos, Hora, Valente. A Novel Approach for Estimating Truck Factors. ICPC 2016. https://arxiv.org/abs/1604.06766
- Stack Overflow Developer Survey 2024. https://survey.stackoverflow.co/2024/professional-developers

Mental models and misconceptions

- du Boulay. Some Difficulties of Learning to Program. JECR 1986. https://doi.org/10.2190/3LFX-9RRF-67T8-UVK9
- Sorva. Notional Machines and Introductory Programming Education. TOCE 2013. https://doi.org/10.1145/2483710.2483713
- Qian, Lehman. Students' Misconceptions and Other Difficulties in Introductory Programming. TOCE 2017. https://core.ac.uk/download/511343454.pdf
- Lister et al. A Multi-National Study of Reading and Tracing Skills in Novice Programmers. ITiCSE WG 2004. https://www.cs.auckland.ac.nz/~j-hamer/ITiCSE04-wg.pdf
- Xie et al. A Theory of Instruction for Introductory Programming Skills. CSE 2019. https://doi.org/10.1080/08993408.2019.1565235
- Ma, Ferguson, Roper, Wood. Investigating and Improving the Models of Programming Concepts Held by Novice Programmers. CSE 2011. https://strathprints.strath.ac.uk/id/eprint/32926
- Bennedsen, Caspersen. Failure Rates in Introductory Programming: 12 Years Later. ACM Inroads 2019. https://users-cs.au.dk/mec/publications/journal/60-inroads-failure-rates-12.pdf
- Soloway, Ehrlich. Empirical Studies of Programming Knowledge. TSE 1984. https://doi.org/10.1109/TSE.1984.5010283
- Lu, Park, Seo, Zhou. Learning from Mistakes: A Comprehensive Study on Real World Concurrency Bug Characteristics. ASPLOS 2008. https://www.cs.columbia.edu/~junfeng/10fa-e6998/papers/concurrency-bugs.pdf
- Warszawski, Bailis. ACIDRain: Concurrency-Related Attacks on Database-Backed Web Applications. SIGMOD 2017. Summary: https://blog.acolyer.org/2017/08/07/acidrain-concurrency-related-attacks-on-database-backed-web-applications/
- Yuan et al. Simple Testing Can Prevent Most Critical Failures. OSDI 2014. https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan
- Gao, Bird, Barr. To Type or Not to Type: Quantifying Detectable Bugs in JavaScript. ICSE 2017. https://discovery-pp.ucl.ac.uk/id/eprint/10064729/1/typestudy.pdf

Debugging and tools

- McCauley et al. Debugging: A Review of the Literature from an Educational Perspective. CSE 2008. https://doi.org/10.1080/08993400802114581
- Becker et al. Compiler Error Messages Considered Unhelpful. ITiCSE WG 2019. https://iticse19-wg10.github.io
- Beller, Spruit, Spinellis, Zaidman. On the Dichotomy of Debugging Behavior Among Programmers. ICSE 2018. https://www.spinellis.gr/pubs/conf/2018-ICSE-debugging-analysis/html/BSSZ18.pdf
- Perez De Rosso, Jackson. What's Wrong with Git? A Conceptual Design Analysis. Onward 2013. https://dspace.mit.edu/handle/1721.1/105233
- Micco. Flaky Tests at Google and How We Mitigate Them. Google Testing Blog 2016. https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html
- Atlassian State of Developer Experience 2025. https://www.atlassian.com/blog/developer/developer-experience-report-2025

Code review and legacy

- Bacchelli, Bird. Expectations, Outcomes, and Challenges of Modern Code Review. ICSE 2013. https://web.eecs.umich.edu/~weimerw/2018-481/readings/codereview.pdf
- Tao, Dang, Xie, Zhang, Kim. How Do Software Engineers Understand Code Changes? FSE 2012. https://www.cse.ust.hk/%7Ehunkim/papers/tao-fse2012.pdf
- Sadowski et al. Modern Code Review: A Case Study at Google. ICSE-SEIP 2018. https://research.google/pubs/modern-code-review-a-case-study-at-google/
- Bosu, Greiler, Bird. Characteristics of Useful Code Reviews: An Empirical Study at Microsoft. MSR 2015. https://www.microsoft.com/en-us/research/?p=168510
- Besker, Martini, Bosch. Software Developer Productivity Loss Due to Technical Debt. JSS 2019. https://research.chalmers.se/publication/511450

AI-assisted coding

- METR. Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity. 2025. https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/ (paper: https://arxiv.org/abs/2507.09089)
- METR. Uplift update. Feb 2026. https://metr.org/blog/2026-02-24-uplift-update/
- Shen, Tamkin (Anthropic). How AI Impacts Skill Formation. 2026. https://www.anthropic.com/research/AI-assistance-coding-skills (paper: https://arxiv.org/abs/2601.20245)
- Bastani et al. Generative AI Without Guardrails Can Harm Learning. PNAS 2025. https://papers.ssrn.com/abstract=4895486
- Prather et al. The Widening Gap: The Benefits and Harms of Generative AI for Novice Programmers. ICER 2024. https://arxiv.org/abs/2405.17739
- Kazemitabaar et al. Studying the Effect of AI Code Generators on Supporting Novice Learners in Introductory Programming. CHI 2023. https://arxiv.org/abs/2302.07427
- Lee, Sarkar et al. The Impact of Generative AI on Critical Thinking. CHI 2025. https://advait.org/files/lee_2025_ai_critical_thinking_survey.pdf
- Peng, Kalliamvakou, Cihon, Demirer. The Impact of AI on Developer Productivity: Evidence from GitHub Copilot. 2023. https://arxiv.org/abs/2302.06590
- Cui, Demirer, Jaffe, Musolff, Peng, Salz. The Effects of Generative AI on High-Skilled Work. Management Science 2025. https://papers.ssrn.com/abstract=4945566
- Paradis et al. How Much Does AI Impact Development Speed? An Enterprise-Based RCT. ICSE-SEIP 2025. https://arxiv.org/abs/2410.12944
- Vaithilingam, Zhang, Glassman. Expectation vs. Experience. CHI EA 2022. https://par.nsf.gov/biblio/10366304
- Perry, Srivastava, Kumar, Boneh. Do Users Write More Insecure Code with AI Assistants? CCS 2023. https://arxiv.org/abs/2211.03622
- Watanabe et al. On the Use of Agentic Coding: An Empirical Study of Pull Requests on GitHub. 2025 (accepted TOSEM). https://arxiv.org/abs/2509.14745
- DORA. Accelerate State of DevOps 2024. https://cloud.google.com/blog/products/devops-sre/announcing-the-2024-dora-report
- DORA. State of AI-assisted Software Development 2025. https://blog.google/technology/developers/dora-report-2025/
- Stack Overflow Developer Survey 2025, AI results. https://stackoverflow.blog/2025/07/29/developers-remain-willing-but-reluctant-to-use-ai-the-2025-developer-survey-results-are-here/
- JetBrains State of Developer Ecosystem 2025. https://blog.jetbrains.com/research/2025/10/state-of-developer-ecosystem-2025/
- GitClear. AI Copilot Code Quality 2025 (vendor). https://www.gitclear.com/ai_assistant_code_quality_2025_research

Learning science

- Sweller. Cognitive Load During Problem Solving. Cognitive Science 1988. https://doi.org/10.1207/s15516709cog1202_4
- Kalyuga, Ayres, Chandler, Sweller. The Expertise Reversal Effect. Educational Psychologist 2003. https://doi.org/10.1207/S15326985EP3801_4
- Margulieux et al. Subgoal labels in programming (review). IJ STEM Ed 2020. https://link.springer.com/content/pdf/10.1186/s40594-020-00222-7.pdf
- Sentance, Waite, Kallia. Teaching Computer Programming with PRIMM. CSE 2019. https://core.ac.uk/download/201007016.pdf
- Bisra et al. Inducing Self-Explanation: A Meta-Analysis. EPR 2018. https://doi.org/10.1007/s10648-018-9434-x
- Adesope, Trevisan, Sundararajan. Rethinking the Use of Tests: A Meta-Analysis of Practice Testing. RER 2017. https://doi.org/10.3102/0034654316689306
- Cepeda et al. Distributed Practice in Verbal Recall Tasks. Psych Bulletin 2006. https://pubmed.ncbi.nlm.nih.gov/16719566/
- Rozenblit, Keil. The Misunderstood Limits of Folk Science: An Illusion of Explanatory Depth. Cognitive Science 2002. https://doi.org/10.1207/s15516709cog2605_1
- Kluger, DeNisi. The Effects of Feedback Interventions on Performance. Psych Bulletin 1996. https://doi.org/10.1037/0033-2909.119.2.254
- Guenes, Tomaz, Kalinowski, Baldassarre, Storey. Impostor Phenomenon in Software Engineers. ICSE-SEIS 2024. https://arxiv.org/abs/2312.03966

Claims checked and dropped or flagged

- "Developers spend 35-50% of their time debugging": traces to a non-peer-reviewed 2013 report. Dropped.
- "Onboarding takes 3-6 months": no primary source found. Dropped.
- "16% of Google tests are flaky": cited by others from Micco's talk; not found in the 2016 post. Flagged.
- Minelli 2015 "70% understanding": from the authors' slides, not confirmed in the paper text. Flagged.
- Google RCT "21% faster" and Sadowski 2018 "median 24 lines": from secondary summaries. Flagged.
- Async/await misconception rates: no peer-reviewed study found. Flagged as weak.
