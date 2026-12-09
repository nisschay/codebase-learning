# What people struggle with when learning, reading and working with code

Research for the codebase-learning skill. Compiled 2026-12-07.

How to read this:

- **Strength** ratings: **strong** = replicated or large sample, **moderate** = one good study or several small ones that agree, **weak** = anecdotal, vendor-run, self-report only, or unverified.
- Every number has a source link and year. Where a number could only be confirmed from a secondary source, it says so.
- The last column says where the skill answers each struggle today.

---

## 1. Summary

Reading code, not writing it, is the main job. Field studies put program comprehension at 58% of developer time ([Xia et al., TSE 2018](https://xin-xia.github.io/publication/TSE17.pdf)). The hardest questions are not "what does this do" but "why is it like this" and "who knows". Developers most often give up on questions about design intent and program behaviour ([Ko et al., ICSE 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)), and 66% of Microsoft developers say understanding the rationale behind code is a serious problem ([LaToza et al., ICSE 2006](https://www.st.cs.uni-saarland.de/edu/empirical-se/2006/PDFs/latoza06.pdf)). That knowledge lives in people's heads, and 65% of popular GitHub projects have a truck factor of 2 or less ([Avelino et al., ICPC 2016](https://arxiv.org/abs/1604.06766)). For beginners, the core problem is a fragile model of what the machine does: state, references, control flow. Many cannot reliably trace code they did not write ([Lister et al., 2004](https://www.cs.auckland.ac.nz/~j-hamer/ITiCSE04-wg.pdf)). AI has added a new problem. Learners who let AI write the code learn less: 17% lower quiz scores in a 2026 randomized trial, with the biggest gap on debugging ([Shen & Tamkin / Anthropic, 2026](https://www.anthropic.com/research/AI-assistance-coding-skills)). The same "learn less" pattern shows up in high-school maths ([Bastani et al., PNAS 2025](https://papers.ssrn.com/abstract=4895486)). People also misjudge their own speed and understanding. In METR's 2025 trial, experienced developers were 19% slower with AI but believed they were 20% faster ([METR, 2025](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/)). The good news: the same studies show the fix. Learners who used AI to *understand* (asking conceptual questions, explaining generated code) kept their skills, and a tutor-style AI with guardrails largely removed the harm. That is what the skill is built to be: the learner predicts and explains, the agent checks against real runs, and every session ends by comparing confidence with score.

---

## 2. Ranked struggles

Ranked by how much time or harm they cause, how strong the evidence is, and how much a learning skill can change them.

| # | Struggle | Who it hits | Evidence | Strength | Where the skill answers it |
|---|---|---|---|---|---|
| 1 | **Reading unfamiliar code eats most of the working day.** Navigation overhead is large. | Everyone. Juniors more than seniors. | 58% of time on comprehension, 78 devs, 3,148 hours ([Xia 2018](https://xin-xia.github.io/publication/TSE17.pdf)). ~70% "understanding" in IDE logs (authors' slides, [Minelli 2015](https://www.slideshare.net/slideshow/mining-ide-interaction-data/59288544)). 35% of time on redundant navigation ([Ko 2006](https://faculty.washington.edu/ajko/papers/Ko2006SeekRelateCollect.pdf)). | Strong (several field studies agree on "about half or more") | The loop: ask first, then read the real code with `path:line` receipts; [first day](../../packages/core/skills/learn-code/modes/first-day.md) gives a reading path and the areas map. |
| 2 | **Missing rationale: "why is it like this?"** | Mid-level and senior engineers on legacy code; reviewers. | Design/intent questions were the most deferred and hardest to answer ([Ko 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)). 66% say understanding rationale is a serious problem, top-ranked ([LaToza 2006](https://www.st.cs.uni-saarland.de/edu/empirical-se/2006/PDFs/latoza06.pdf)). Understanding the change and its rationale is the key code-review challenge ([Bacchelli & Bird 2013](https://web.eecs.umich.edu/~weimerw/2018-481/readings/codereview.pdf)). | Strong (replicated across Microsoft studies, 2006 to 2013) | [Why is it like this](../../packages/core/skills/learn-code/modes/why-is-it-like-this.md): `learn-code why`, rationale cards, and Chesterton's fence with `trace --edit --baseline`. |
| 3 | **AI writes the code, the human does not learn it.** Skill erosion, worst on debugging. | Learners and juniors most; anyone who delegates. | AI group scored 50% vs 67% on a skills quiz, no significant time saving; biggest gap on debugging; n=52 RCT ([Shen & Tamkin / Anthropic 2026](https://www.anthropic.com/research/AI-assistance-coding-skills), [paper](https://arxiv.org/abs/2601.20245)). Unrestricted ChatGPT: 17% worse exam once removed; tutor version mitigated it ([Bastani, PNAS 2025](https://papers.ssrn.com/abstract=4895486)). GenAI compounds novices' metacognitive difficulties ([Prather, ICER 2024](https://arxiv.org/abs/2405.17739)). Counter-evidence: no harm on one-week retention for kids using Codex ([Kazemitabaar, CHI 2023](https://arxiv.org/abs/2302.07427)). | Moderate (two RCTs agree, one null result; small samples) | [Explain before accepting](../../packages/core/skills/learn-code/modes/explain-before-accepting.md): the learner predicts and explains each risky place in a change before accepting it. |
| 4 | **Illusion of understanding and miscalibrated confidence.** | Everyone, amplified by AI. | People feel they understand far more than they can explain ([Rozenblit & Keil 2002](https://doi.org/10.1207/s15516709cog2605_1)). Devs expected 24% speedup, felt 20% faster, were 19% slower ([METR 2025](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/)). AI users wrote less secure code but believed it was more secure ([Perry, CCS 2023](https://arxiv.org/abs/2211.03622)). Higher confidence in GenAI goes with less critical thinking, n=319 ([Lee et al., CHI 2025](https://advait.org/files/lee_2025_ai_critical_thinking_survey.pdf)). | Strong for the general effect; moderate for the AI-specific studies | The calibration check that closes every session (`learn-code progress`), and asking for a prediction before explaining. |
| 5 | **Knowledge locked in people; not knowing who to ask.** | Newcomers, remote hires, anyone after turnover. | Searches deferred because the only person who knew was unavailable ([Ko 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)). 65% of 133 GitHub projects have truck factor of 2 or less ([Avelino 2016](https://arxiv.org/abs/1604.06766)). 30% hit knowledge silos 10+ times a week; 61% spend 30+ min/day searching for answers ([Stack Overflow 2024](https://survey.stackoverflow.co/2024/professional-developers)). "Finding information" is a top time-waster ([Atlassian DevEx 2025](https://www.atlassian.com/blog/developer/developer-experience-report-2025), vendor). | Strong (many sources agree) | `learn-code who` and the owners in `learn-code map`; [first day](../../packages/core/skills/learn-code/modes/first-day.md) names who to ask about two areas. |
| 6 | **Fragile model of what the machine does** (state, assignment, references, call stack). | Beginners mostly; also experienced devs in a new paradigm. | Many novices cannot trace short code; 941 students, multi-national ([Lister 2004](https://www.cs.auckland.ac.nz/~j-hamer/ITiCSE04-wg.pdf)). Many students hold non-viable models of reference assignment, and those who don't do better ([Ma et al. 2011](https://strathprints.strath.ac.uk/id/eprint/32926)). Notional machine is a "major challenge" ([Sorva 2013](https://doi.org/10.1145/2483710.2483713)). CS1 failure rate 28% in 2017 ([Bennedsen & Caspersen 2019](https://users-cs.au.dk/mec/publications/journal/60-inroads-failure-rates-12.pdf)), 32.3% in Watson & Li's 2014 review (as reported there). | Strong | [Trace the machine](../../packages/core/skills/learn-code/modes/trace-the-machine.md): the learner writes down the state at each stop, checked against `learn-code trace` probes. |
| 7 | **Debugging without a method**: weak hypotheses, unhelpful error messages, hard reproduction. | Beginners strongly; everyone in unfamiliar systems. | Debugging is hard to learn and hard to teach ([McCauley 2008](https://doi.org/10.1080/08993400802114581)). Error messages have long been found unhelpful to novices ([Becker et al., ITiCSE WG 2019](https://iticse19-wg10.github.io)). Bug repro steps and root causes were among the hardest info to find ([Ko 2007](https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf)). Largest AI-related skill loss was on debugging ([Shen & Tamkin 2026](https://www.anthropic.com/research/AI-assistance-coding-skills)). | Strong | [Debugging](../../packages/core/skills/learn-code/modes/debugging.md) (the hypothesis log, reading real errors) and [break it](../../packages/core/skills/learn-code/modes/break-it.md) (a planted bug to find). |
| 8 | **Understanding someone else's change in review**, especially large or AI-written changes. | Reviewers, maintainers, leads. | Change understanding is the core review challenge, mostly unmet by tools ([Bacchelli & Bird 2013](https://web.eecs.umich.edu/~weimerw/2018-481/readings/codereview.pdf)). Engineers struggle to understand code changes; rationale matters most ([Tao et al., FSE 2012](https://www.cse.ust.hk/%7Ehunkim/papers/tao-fse2012.pdf)). DORA 2024 links AI adoption to larger change lists and lower stability ([DORA 2024](https://cloud.google.com/blog/products/devops-sre/announcing-the-2024-dora-report)). 66% are frustrated by AI output that is "almost right" ([Stack Overflow 2025](https://stackoverflow.blog/2025/07/29/developers-remain-willing-but-reluctant-to-use-ai-the-2025-developer-survey-results-are-here/)). | Strong for review difficulty; moderate for the AI-specific part | [Review a change](../../packages/core/skills/learn-code/modes/review-a-change.md), including review replay against what the real reviewers caught. |
| 9 | **Onboarding friction**: no obvious place to start, stale docs, environment setup, fear of asking. | New hires, OSS newcomers, remote hires. | Five barrier categories incl. "finding a way to start" and documentation problems ([Steinmacher SLR, 2015](https://www.ime.usp.br/~gerosa/papers/IST_SysReview_PrePrint.pdf)). 93% see incomplete or outdated docs as a pervasive problem ([GitHub OSS Survey 2017](https://opensourcesurvey.org/2017/)). New grads' struggles were mostly social and orientation, not coding (8 hires observed, [Begel & Simon 2008](https://www.microsoft.com/en-us/research/?p=154726)). Mentors, prior skills and asking questions shortened ramp-up at Microsoft ([Rastogi et al., ESEM 2015](https://speakerdeck.com/tomzimmermann/ramp-up-journey-of-new-hires-tug-of-war-of-aids-and-impediments)). | Strong for the barrier types; moderate for specifics | [First day](../../packages/core/skills/learn-code/modes/first-day.md): run it, test it, ship one small change, know who to ask. |
| 10 | **Concurrency, async, transactions, distributed failure, error handling.** | Mid-level and senior engineers on real systems. | 92% of catastrophic failures in 198 distributed-system failures came from bad handling of non-fatal errors; 77% reproducible by a unit test ([Yuan, OSDI 2014](https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan)). 22 concurrency attacks in 12 eCommerce apps due to weak isolation and misused transactions ([Warszawski & Bailis, SIGMOD 2017](https://blog.acolyer.org/2017/08/07/acidrain-concurrency-related-attacks-on-database-backed-web-applications/)). ~92% of 105 real concurrency bugs triggered by ordering 4 or fewer memory accesses ([Lu et al., ASPLOS 2008](https://www.cs.columbia.edu/~junfeng/10fa-e6998/papers/concurrency-bugs.pdf)). | Strong for failure data; weak for learner-misconception data on async | Failure injection in [trace the machine](../../packages/core/skills/learn-code/modes/trace-the-machine.md) and the on-call drill in [debugging](../../packages/core/skills/learn-code/modes/debugging.md). |
| 11 | **Legacy and technical debt: fear of changing things.** | Engineers on large or old systems. | Self-reported 23% of working time wasted due to technical debt, n=43 ([Besker et al., JSS 2019](https://research.chalmers.se/publication/511450)). Fear of change itself is mostly described in practitioner books, not measured. | Moderate for time loss; weak for "fear" | Chesterton's fence: which tests fail without the lines, and the history of why they are there. |
| 12 | **Tooling mental models**: git, builds, CI, flaky tests. | Beginners (git), newcomers (build/CI), everyone (flakiness). | Git's difficulty comes from its conceptual model ([Perez De Rosso & Jackson, Onward 2013](https://dspace.mit.edu/handle/1721.1/105233)). ~1.5% of Google test runs flaky ([Micco, Google 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)). Environment setup was a time sink for Microsoft new hires ([Rastogi 2015](https://speakerdeck.com/tomzimmermann/ramp-up-journey-of-new-hires-tug-of-war-of-aids-and-impediments), from summary). | Moderate | [First day](../../packages/core/skills/learn-code/modes/first-day.md): the real commands from the build and CI files, run by the learner. |
| 13 | **Confusing code constructs and poor names.** | Everyone; novices more. | Small "atoms of confusion" cause measurable misreads ([Gopstein, FSE 2017](https://pure.psu.edu/en/publications/understanding-misunderstandings-in-source-code/)); Java replication found 2.7 to 56 times more errors for 7 of 14 atoms ([Langhout & Aniche 2021](https://arxiv.org/abs/2103.05424)). Full-word names gave 19% faster defect finding, 72 devs ([Hofmeister et al., EMSE 2019](https://rd.springer.com/content/pdf/10.1007/s10664-018-9678-6.pdf)). But general readability metrics do not predict understandability ([Scalabrino, TSE 2019](https://www.cs.wm.edu/~denys/pubs/TSE'19-Understandability.pdf)). | Moderate | The loop's predict questions, picked on confusing lines in the real repo. |
| 14 | **Low confidence and impostor feelings.** | Juniors, under-represented groups, career changers. | 52.7% of 624 software engineers report frequent to intense impostor feelings; higher for women (60.6%) ([Guenes et al., ICSE-SEIS 2024](https://arxiv.org/abs/2312.03966)). | Moderate | Feedback about the code and the reasoning, never the person; levels that move with the answers. |

---

## 3. Sources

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
