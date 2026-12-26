#!/usr/bin/env bash
# Commits one data file on a branch, opens a pull request, and merges it.
# Needs GH_REPO, FILE, BRANCH, TITLE, BODY, and a gh login or GH_TOKEN.
# Run by publish.yml and mac-collection.sh.
set -euo pipefail

git add "$FILE"
if git diff --cached --quiet; then
  echo "${FILE} has not changed."
  exit 0
fi

git switch --create "$BRANCH"
git commit --no-gpg-sign --message "data: ${TITLE}"
git push origin "$BRANCH"

cleanup() {
  git push origin --delete "$BRANCH" || echo "::warning::Could not delete ${BRANCH}."
}

if ! url=$(gh pr create --base main --head "$BRANCH" --title "$TITLE" --body "$BODY"); then
  echo '::error::Could not open the pull request. In GitHub Actions, check that Settings > Actions > General allows GitHub Actions to create pull requests.'
  cleanup
  exit 1
fi

# GitHub needs a moment to work out whether a new pull request can be merged.
for attempt in 1 2 3 4 5; do
  if gh pr merge "$url" --merge --match-head-commit "$(git rev-parse HEAD)"; then
    cleanup
    echo "Merged ${url}"
    exit 0
  fi
  echo "Merge attempt ${attempt} of 5 failed."
  sleep "$((attempt * 5))"
done

echo "::error::Could not merge ${url}. It is still open."
exit 1
