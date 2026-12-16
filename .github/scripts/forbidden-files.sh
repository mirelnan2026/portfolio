#!/usr/bin/env bash
# Files that must never reach the repository, which is public: private instructions, secrets, the private content
# denylist, the generators' private inputs and any PDF but the CV without the phone number (CLAUDE.md, "Always").
# .gitignore keeps them out of `git add`, but not out of `git add -f`; this check runs before a commit, before a push
# and in CI. Reads paths, one per line, on stdin; prints the forbidden ones and fails if there is any.
set -euo pipefail

forbidden='(^|/)CLAUDE\.local\.md$|(^|/)\.private-terms\.local$|(^|/)\.env$|(^|/)\.env[^/]*\.local$|(^|/)\.claude/settings\.local\.json$|(^|/)\.vercel/|^packages/cv-data/scripts/input/|\.pdf$'
# The exceptions .gitignore makes too: the placeholder that keeps the inputs' folder, and the site's own CV.
allowed='^packages/cv-data/scripts/input/\.gitkeep$|^apps/web/public/mirel-nan-cv\.pdf$'

found="$(grep -E "$forbidden" | grep -v -E "$allowed" || true)"
if [ -n "$found" ]; then
  while IFS= read -r file; do
    if [ -n "${GITHUB_ACTIONS:-}" ]; then
      echo "::error file=$file::This file must never be in the repository."
    else
      echo "Never commit or push: $file" >&2
    fi
  done <<< "$found"
  exit 1
fi
