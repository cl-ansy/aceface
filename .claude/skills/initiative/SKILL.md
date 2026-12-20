---
name: initiative
description: Start a new initiative on cl-ansy/aceface, a parent GitHub issue with numbered phases as sub-issues, built from open ideas and new issues. Drafts the outcome, the phases and their order for approval, then creates and retitles issues with gh. Use when the user says "new initiative", "start an initiative", "plan the next initiative", or wants to group backlog issues into phases.
---

Start an initiative for: $ARGUMENTS

An initiative is a run of numbered phases toward one outcome, and several can be open at once. It's a GitHub issue labelled `initiative`. Each phase is one of its sub-issues, labelled `phase` plus its kind, and titled `<Initiative> <n>: <topic>`. The AceFace project board groups the phases under their initiative, and its order says which initiative goes first. A dependency, within an initiative or across two, is a GitHub blocked-by link.

`gh` keeps its token in the system keyring, which the sandbox can't reach, so inside it `gh` answers 401. Run every `gh` command outside the sandbox. Never run `gh auth login`. Outside the sandbox `$TMPDIR` is a different folder, so give `gh` the body files' absolute paths.

## Steps

### 1. Check what's open

Run `gh issue list --label initiative --state open`, and read each open initiative's Order section and phases. A new one may depend on them, or touch the same code.

### 2. Gather candidates

- List open ideas with `gh issue list --state open --limit 100 --json number,title,labels`, and leave out initiatives and phases.
- Read the ones that fit the outcome the user gave, and the code they touch, enough to order the work.

### 3. Draft

Show the whole initiative at once, then wait for a go.

- **Title.** The initiative's name, one or two words, such as `Lobby`.
- **Body.**
  - A paragraph on the outcome, and one line saying when it's done.
  - An Order section: which phases run in sequence and which can overlap, with the reason for each dependency. It also names any issue in another initiative that this one waits on or shares code with, and why. Leave priority between initiatives to the board.
- **Phases.** List them in number order. A phase is either an open issue that moves in, given as `#<n>` with its new title, or a new issue drafted the way the `issue` skill drafts one. New issues get a kind label too.
- **Plan names.** Say how each phase's plan will be named, `<initiative>-<n>-<topic>.md` in lowercase kebab case, such as `lobby-1-table-list.md`. The plans get written later, one per phase.

### 4. Create

Only after a go. Write each body to its own file under `$TMPDIR`.

1. Create the parent and note its number:

   ```sh
   gh issue create --repo cl-ansy/aceface --title "<Initiative>" --label initiative --body-file "$TMPDIR/initiative.md"
   ```

2. Move each existing issue in:

   ```sh
   gh issue edit <n> --repo cl-ansy/aceface --title "<Initiative> <k>: <topic>" --add-label phase --parent <parent>
   ```

3. Create each new phase:

   ```sh
   gh issue create --repo cl-ansy/aceface --title "<Initiative> <k>: <topic>" --label phase --label <kind> --parent <parent> --body-file "$TMPDIR/phase-<k>.md"
   ```

4. Link each dependency in the Order section, for the initiative and for its phases:

   ```sh
   gh issue edit <n> --repo cl-ansy/aceface --add-blocked-by <m>
   ```

### 5. Report

Print the initiative's URL and each phase's number and title, in order.
