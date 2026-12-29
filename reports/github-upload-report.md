# GitHub Upload Report

- Target repository: `jablenuraus1-netizen/horalo-clone` (private)
- Branch: `main`
- Status in sandbox VM: **Inaccessible** — outbound internet access and `gh` CLI authentication are disabled in the sandbox environment.
- Ready-to-push steps on your Windows machine:
  1. Unzip the delivered archive and `cd horalo-clone`
  2. `git init -b main`
  3. `git add .` (`.gitignore` excludes `node_modules`, `.env`, `*.db`, `logs`, `*.zip`)
  4. `git commit -m "Initial Horalo clone (Stovra PRO, no-auth, node:sqlite)"`
  5. `gh repo create jablenuraus1-netizen/horalo-clone --private --source=. --remote=origin --push`
