# Backlog plan: track work in GitHub issues

## Goal

Status leaves the repo. The roadmap's initiatives and phases and the backlog's ideas become GitHub issues on `cl-ansy/aceface`, with a project board over them, and a merged PR closes its issue. Nothing in the repo records what's done any more, so no commit exists only to tick a box. Two repo skills create issues and initiatives the same way every time. Plans, `rules.md` and the scenarios stay in `docs/`, since tests and builds read them.

Claims are marked **checked** (with what was read or run) or **unchecked**. Checks ran on 2026-12-19 against `main` at `d1555b2`.

## Where things stand

- `docs/ROADMAP.md` (96 lines) holds the Rebuild initiative: an Order section, phases 0 to 10 with a box each, and four Across phases boxes. Phases 7, 9 and 10 are open. `docs/BACKLOG.md` (53 lines) holds 14 open ideas, a Stretch section with four boxes for a walkable casino floor, and one Done item, the seat camera (**checked**).
- 48 of the repo's 354 commits touch those two files (**checked**, `git log`).
- The open plans tell the build to check their roadmap box: `phase-7-backend.md` line 267, `phase-9-table.md` line 118 and `phase-10-brand.md` line 133 (**checked**, grep). `rules.md` line 33 cites `docs/ROADMAP.md` for who shuffles. The README's Roadmap section links both files. The finished plans cite the roadmap too, as history (**checked**, grep).
- AGENTS.md's Project paragraph calls `docs/ROADMAP.md` the plan of record and spells out the checkbox rules (**checked**).
- `.claude/` holds no tracked files (**checked**, `git ls-files`). Claude Code loads project skills only from `.claude/skills/`, and no setting adds another folder (**checked**, the Claude Code skills docs). The sandbox refuses writes to `.claude/skills` in the main checkout, but not in a worktree under `~/Code/dump/worktrees/` (**checked**).
- `gh` 2.97 is installed, and `gh issue create` and `gh issue edit` both take `--parent` for a sub-issue (**checked**, `--help`). Inside the sandbox `gh` answers 401, since its token lives in the system keyring the sandbox can't reach (**checked**). Run it outside the sandbox. Never run `gh auth login`.
- PRs #1 to #9 hold the numbers so far, so the first issue is #10 (**unchecked**, issues and PRs share numbering).

## Design

### Issues

- **Initiative:** a parent issue labelled `initiative`, titled with the initiative's name (`Rebuild`). Its body holds the outcome, what "done" means, and the Order section: which phases run in sequence and which can overlap.
- **Phase:** a sub-issue of its initiative, labelled `phase`, titled `<Initiative> <n>: <topic>` (`Rebuild 7: Backend`). Its body is the roadmap section's overview and a link to its plan.
- **Idea, bug or chore:** a top-level issue labelled with its kind, the same prefixes plans and branches use: `feat`, `fix`, `refactor`, `perf`, `chore` or `docs`. Far-off ideas also get `stretch`.
- Bodies are prose in the repo's voice (AGENTS.md), with design notes as bullets. There are no template headings and no acceptance criteria, because the plan's Verify lines cover those.
- When a plan lands for an issue, the issue body gets its link (`gh issue edit`). The plan's PR body says `Closes #N`, so merging it closes the issue and the board moves the card.
- When an initiative's last sub-issue closes, close the initiative.

### The board

The board is a GitHub Project named AceFace, owned by `cl-ansy` and linked to the repo. It has the default Status field (Todo, In progress, Done) and two views:

- Roadmap: a table grouped by parent issue, showing open issues.
- Board: columns by Status.

Workflows auto-add the repo's issues and set Status: Todo when added or reopened, In progress when a PR is linked, and Done when closed or merged. Agents never touch the board, so `gh` doesn't need the `project` scope.

### Skills

Both skills live in `.claude/skills/`. Both run `gh` outside the sandbox, show a draft, and create nothing until the owner says go.

- **`issue`**: one or several ideas, bugs or chores, or a new phase for the open initiative.
  1. Pick the kind label. A phase finds its parent with `gh issue list --label initiative --state open` and takes the next number.
  2. Read the code the issue touches, enough to name files and constants correctly. Search for duplicates with `gh issue list --state all --search "<words>" --limit 20` and name any close match.
  3. Draft each issue's title, body, labels and parent. Titles are plain noun phrases like the backlog's, under 60 characters, sentence case. Given several ideas at once, draft them all and ask once.
  4. After a go, write each body to `$TMPDIR` and run `gh issue create --repo cl-ansy/aceface --title "..." --label <kind> --body-file <file>`. A phase adds `--label phase --parent <initiative number>`.
  5. Print each issue's URL.
- **`initiative`**: a new initiative, built from open ideas.
  1. Refuse to start a second one while an issue labelled `initiative` is open, unless the owner says so.
  2. From the outcome the owner gives, propose numbered phases. A phase can be an open issue that moves in or a new one. Also propose the Order section.
  3. Draft the parent's title and body and each phase's new title, then ask once.
  4. After a go, create the parent. For each phase that is an open issue, retitle it `<Initiative> <n>: <topic>`, add `phase` while keeping its kind label, and attach it as a sub-issue. Create the new phases through the same commands `issue` uses.
  5. Say how the phases' plans will be named: `<initiative>-<n>-<topic>.md`, in lowercase kebab case (`lobby-1-table-list.md`).

The descriptions name the trigger phrases ("file an issue", "add to the backlog", "new initiative") and say these skills replace the global `ticketize` here, since this repo has no Jira.

## Before the build

**You:** create the board and link it. On github.com, open Projects → New project → Start from scratch → Table and name it `AceFace`. Rename View 1 to `Roadmap`, group it by Parent issue and filter `is:open`. Add a `Board` view with Board layout by Status. In Workflows, turn on Auto-add to project for `cl-ansy/aceface` with `is:issue`. Set Item added to project and Item reopened to Todo, Pull request linked to issue to In progress, and Item closed and Pull request merged to Done. Turn on Auto-add sub-issues to project if it's listed. Then open the repo's Projects tab and pick Link a project → AceFace.

## Commits

### Commit 1: Issue skills

- `.claude/skills/issue/SKILL.md` and `.claude/skills/initiative/SKILL.md`, as Design says, each with `name` and `description` frontmatter. Each skill states the sandbox and keyring gotcha once and the conventions it needs (labels, title forms, `--parent`), so it works without AGENTS.md open.
- Verify: in a new session started in the worktree, `/issue` and `/initiative` are listed. `/issue a test idea` stops at its draft and creates nothing.

### Commit 2: Move the roadmap and backlog into issues

1. Labels: create `initiative`, `phase`, `feat`, `fix`, `refactor`, `perf`, `chore`, `docs` and `stretch` with `gh label create`, and delete GitHub's default labels. Kinds match the plan prefixes, so `bug` and `enhancement` would only be a second vocabulary.
2. Draft every issue below into `$TMPDIR/issues/`, one file each with title, labels, parent and body. Show the owner the list and wait for a go. Then create them in the order listed, so the parent exists before its phases.
   - `Rebuild`, labelled `initiative`. The body has the roadmap's Rebuild outcome and the Order section verbatim. Finished phases go in a short list, each phase's name linked to its plan: phases 0 to 6 and 8.
   - `Rebuild 7: Backend`, `Rebuild 9: A table built in code` and `Rebuild 10: Brand and online UI`, labelled `phase`, sub-issues of Rebuild. Each body is its roadmap section verbatim, ending with a link to its plan.
   - `Mobile performance budget` (`perf`) and `Observability` (`chore`), sub-issues of Rebuild, from Across phases. The rest of Across phases doesn't carry over.
   - One `feat` issue per open Ideas entry in `BACKLOG.md`, 14 in all, each with the entry's text and sub-bullets verbatim.
   - `Walkable casino floor`, labelled `feat` and `stretch`, with the Stretch section's four boxes as bullets.
   - The seat camera is done, and its plan and PR #9 keep it, so it gets no issue.
3. Docs:
   - Delete `docs/ROADMAP.md` and `docs/BACKLOG.md`.
   - Rewrite AGENTS.md's Project paragraph. Work is tracked in issues on the AceFace board, laid out as the Issues design says. The two skills create issues and initiatives. Rebuild (#N) is the active initiative. Plans in `docs/plans/` keep their structure, naming and **You:** rules, and an issue links to its plan. A plan's PR closes its issue. Status lives on the board, never in a file. Keep the rest of the paragraph about commit sections, PR sections and Verify lines.
   - README: the Roadmap section links the issues filtered by `label:initiative` and the board.
   - `rules.md` line 33: cite phase 4's plan instead of the roadmap.
   - Plans for phases 7, 9 and 10: replace the line that checks the roadmap box with "the PR closes #N". Leave the finished plans as they are, since they record what happened.

- Verify: `gh issue list --state open --limit 100` shows 21 issues: 1 initiative, 3 phases, 2 Rebuild chores and 15 ideas. `gh api repos/cl-ansy/aceface/issues/<rebuild>/sub_issues --jq length` prints 5. `grep -rn "ROADMAP\|BACKLOG" AGENTS.md README.md docs/rules.md docs/plans/phase-7-backend.md docs/plans/phase-9-table.md docs/plans/phase-10-brand.md` finds nothing. `pnpm verify` passes.

## Decisions

- **Parent issues, not milestones, for initiatives.** Sub-issues show progress on the parent, group on the board, and can carry a body with the Order section. A milestone is a flat bucket with a date.
- **Labels match plan prefixes.** `feat` names the issue, the plan (`feat-<topic>.md`) and the branch (`feat/<topic>`), so there's one vocabulary.
- **Finished phases get no issues.** Their plans and merged PRs already record them, and eight closed issues would be busywork to create. The Rebuild issue lists them.
- **Plans stay files.** Agents build from them with `/work`, and a plan is reviewed in the same PR as its code. Only status moves out.
- **The board's defaults.** Todo, In progress and Done, moved by workflows. A Planned column would need someone to move it by hand, and the plan link in the body already says whether an issue has a plan.
- **Auto-add instead of `gh project`.** Agents never need the `project` scope or project field ids, so the skills stay short.
- **Skills in `.claude/skills/`.** Claude Code reads no other folder, and the owner chose that over a `.agents/skills/` folder with a symlink to it.

## Out of scope

- Teaching the global `/work` skill to take an issue number. It still takes the plan path, which the issue links.
- Closed issues for finished phases or the seat camera.
- Issue templates and forms. The skills are how issues get written.
- Changing the finished plans' mentions of the roadmap.

## Risks

- **Global `ticketize` triggers on "create an issue for".** The repo skill's description claims those phrases for this repo. If `ticketize` still wins, it fails on the missing Jira project, and the owner can name `/issue`.
- **A bad import.** If an issue comes out wrong, edit it with `gh issue edit`. Deleting an issue needs the owner, since `gh issue delete` is permanent.
