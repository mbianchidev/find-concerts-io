#!/usr/bin/env bash
# Commits data/concerts.json on a branch, opens a pull request, and merges it.
# Needs GH_TOKEN, GH_REPO, TITLE, TOTAL, RUN_ID, and RUN_URL. Run by publish.yml.
set -euo pipefail

git add data/concerts.json
if git diff --cached --quiet; then
  echo 'The concert list has not changed.'
  exit 0
fi

branch="data/concerts-${RUN_ID}"
git switch --create "$branch"
git commit --no-gpg-sign --message "data: ${TITLE}"
git push origin "$branch"

cleanup() {
  git push origin --delete "$branch" || echo "::warning::Could not delete ${branch}."
}

if ! url=$(gh pr create --base main --head "$branch" --title "$TITLE" \
  --body "${TOTAL} upcoming concerts are listed now. Collected by ${RUN_URL}"); then
  echo '::error::Could not open the pull request. Check that Settings > Actions > General allows GitHub Actions to create pull requests.'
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
