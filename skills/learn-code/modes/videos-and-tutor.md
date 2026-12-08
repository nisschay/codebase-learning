# Videos, reading pages and the long-form tutor

The `learn-code` command line makes narrated explainer videos from the real code (Claude reads the code and writes a storyboard; a local voice reads it; every code range is checked against the commit), reading pages (the real code with every line translated beside it, checks along the way and who to ask about each stretch), and starts a drilled tutoring session in a scratch copy. Check it is installed with `learn-code doctor`. If it is not, say the videos and the tutor need the `learn-code` tool (see its README to install it), and carry on teaching in conversation with the main skill.

Offer a video when the learner wants an overview to watch, to share with a team, or to revisit later. Offer a reading page when they would rather read at their own pace, are new to the language, or want to practise reading code: it has a "try it first" switch that covers the notes until they have translated each row themselves. Offer the tutor for a long, levelled session (skill map, strict levels, saved state). All three take minutes to make: tell the learner the command and let them run it in their own terminal, since it asks questions interactively.

    learn-code --repo . --question "How does a chat message get from the API to the model and back?"
    learn-code --repo . --pr 643                 # a pull request and its stack
    learn-code --repo . --changes 7d             # what landed this week
    learn-code --repo . --history src/billing    # how a part got this way
    learn-code --repo . --incident notes.md --fix 651
    learn-code --repo . --mode read --question "How does a retry decide to stop?"   # a reading page
    learn-code --repo . --mode practice --practice oncall --question "..."

`learn-code --help` lists the styles (tour, big picture, worked example, why it is built this way, what can go wrong, and more), depths and audiences.

After a video or a reading page, run the calibration check from the main skill on what it covered; watching alone overstates understanding.
