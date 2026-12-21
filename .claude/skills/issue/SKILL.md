---
name: issue
description: File one or more GitHub issues on cl-ansy/aceface for an idea, a bug, a chore or a new phase of an open initiative. Checks the code and existing issues, drafts each issue for approval, then creates it with gh. Use when the user says "file an issue", "make an issue for", "add to the backlog", "log this bug", "new phase", or hands over ideas to track. In this repo it replaces ticketize, since AceFace has no Jira.
---

File issues for: $ARGUMENTS

AceFace tracks work in GitHub issues on `cl-ansy/aceface`, and the AceFace project board adds every new issue by itself. Nothing about status goes in the repo.

## Conventions

- **Kinds.** Every issue gets one kind label, the same prefix its branch takes: `feat`, `fix`, `refactor`, `perf`, `chore` or `docs`. Far-off ideas also get `stretch`.
- **Phases.** An initiative is an open issue labelled `initiative`. Its phases are its sub-issues, labelled `phase` plus their kind, and titled `<Initiative> <n>: <topic>`, such as `Rebuild 7: Backend`.
- **Titles.** A plain noun phrase, like `Provable fairness` or `Bigger chips and a fuller purse`. Sentence case, under 60 characters, no trailing period.
- **Bodies.** Prose in the repo's voice, from AGENTS.md: direct, no em dashes, no filler. One paragraph says what it is and why. Design notes follow as bullets. Name files, constants and atoms in code spans, and only ones you've seen in the code. Leave out template headings and acceptance criteria. A phase's plan carries them in its Verify lines, and any other issue is built from its body with `/work <issue link>`, so that body says what done looks like where the title doesn't.
- **Plans.** Only a phase gets a plan in `docs/plans/`, and writing it is separate work. A phase links to its plan only when the plan reaches `main` before the work does. Otherwise the PR that closes the phase names it.
- **gh and the sandbox.** `gh` keeps its token in the system keyring, which the sandbox can't reach, so inside it `gh` answers 401. Run every `gh` command outside the sandbox. Never run `gh auth login`. Outside the sandbox `$TMPDIR` is a different folder, so give `gh` the body files' absolute paths.

## Steps

### 1. Sort the request

Split the request into issues, one per idea. For each one, pick its kind. If it's a phase, find its initiative with `gh issue list --label initiative --state open`, asking which one if the request doesn't say, then list its phases with `gh issue list --label phase --state all --search "<Initiative> in:title"` to get the next number. If the request is too vague to draft a body, ask before going on.

### 2. Check the code and existing issues

- Read the code each issue touches, enough to name files and constants correctly and to tell whether it already exists.
- Search open and closed issues: `gh issue list --state all --search "<two or three key words>" --limit 20`. If one already covers it, say which and whether to comment on it instead.

### 3. Draft

Show every draft at once:

```
<title>
labels: <kind>[, phase][, stretch]
parent: #<n> <initiative>   (phases only)

<body>
```

Then wait for a go. Apply any changes and show the changed drafts again.

### 4. Create

Only after a go. Write each body to its own file under `$TMPDIR`, then:

```sh
gh issue create --repo cl-ansy/aceface --title "<title>" --label <kind> --body-file "$TMPDIR/<file>.md"
```

Add `--label phase --parent <initiative number>` for a phase, and `--label stretch` for a far-off idea. When an issue waits on another, link it with `gh issue edit <n> --repo cl-ansy/aceface --add-blocked-by <m>`.

### 5. Report

Print each issue's number, title and URL.
