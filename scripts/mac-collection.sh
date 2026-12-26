#!/usr/bin/env bash
# Collects gigs on a Mac once a day, for the venues that refuse GitHub's servers.
#   mac-collection.sh install [database]   set up the daily job, or update it
#   mac-collection.sh start                run it now, in the background
#   mac-collection.sh status               show the schedule and the last run
#   mac-collection.sh uninstall            stop it; keeps the collected gigs
# See docs/development.md.
set -euo pipefail

LABEL=it.synctune.find-concerts.collect
export GH_REPO=synctune-music/find-concerts-io
BASE="$HOME/Library/Application Support/find-concerts"
LOGS="$HOME/Library/Logs/find-concerts"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO="$BASE/repo"
DATABASE="$BASE/gigs.sqlite"
JOB="gui/$(id -u)/$LABEL"
FILE=data/local-gigs.json

fail() {
  echo "Error: $*" >&2
  exit 1
}

install_job() {
  local seed=${1:-} hour=${COLLECT_HOUR:-10} tool path='' name email
  [[ $(uname) == Darwin ]] || fail 'this job needs macOS.'
  [[ $hour =~ ^([0-9]|1[0-9]|2[0-3])$ ]] || fail 'COLLECT_HOUR must be 0 to 23.'
  for tool in git gh node npm; do
    command -v "$tool" >/dev/null || fail "$tool is not installed."
    path+="$(dirname "$(command -v "$tool")"):"
  done
  gh auth status --hostname github.com >/dev/null 2>&1 ||
    fail 'gh is not signed in. Run "gh auth login" first.'
  name=$(git config user.name || true)
  email=$(git config user.email || true)
  [[ -n $name && -n $email ]] ||
    fail 'git has no user.name and user.email for the commits.'

  mkdir -p "$BASE" "$LOGS" "$(dirname "$PLIST")"
  if [[ ! -d $REPO/.git ]]; then
    # The longer match wins over a global rule that turns HTTPS into SSH.
    git -c "url.https://github.com/$GH_REPO.insteadOf=https://github.com/$GH_REPO" \
      clone --quiet "https://github.com/$GH_REPO.git" "$REPO"
  fi
  # This copy signs in through gh, so no key or prompt is needed at night.
  git -C "$REPO" config "url.https://github.com/$GH_REPO.insteadOf" "https://github.com/$GH_REPO"
  git -C "$REPO" config --replace-all credential.helper ''
  git -C "$REPO" config --add credential.helper '!gh auth git-credential'
  git -C "$REPO" config user.name "$name"
  git -C "$REPO" config user.email "$email"
  if [[ -n $seed && ! -f $DATABASE ]]; then
    [[ -f $seed ]] || fail "$seed does not exist."
    sqlite3 "$seed" ".backup '$DATABASE'"
  fi

  cat >"$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string><string>-i</string>
    <string>/bin/bash</string><string>$REPO/scripts/mac-collection.sh</string><string>run</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>${path}/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>$hour</integer><key>Minute</key><integer>0</integer></dict>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$LOGS/launchd.log</string>
  <key>StandardErrorPath</key><string>$LOGS/launchd.log</string>
</dict>
</plist>
XML
  plutil -lint -s "$PLIST"
  launchctl bootout "$JOB" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "Installed. It runs every day at $hour:00, or when the Mac wakes up after that."
}

wait_for_network() {
  for _ in {1..20}; do
    curl --silent --head --max-time 10 --output /dev/null https://github.com && return
    sleep 30
  done
  fail 'GitHub could not be reached for ten minutes.'
}

# Brings the copy up to date, then continues with the new version of this file.
run_job() {
  mkdir -p "$LOGS"
  find "$LOGS" -name 'collect-*.log' -mtime +14 -delete
  exec >"$LOGS/collect-$(date +%Y-%m-%d-%H%M%S).log" 2>&1
  trap 'echo "Exit code $? at $(date)"' EXIT
  echo "Started $(date)"
  wait_for_network
  cd "$REPO"
  git fetch --quiet origin main
  git switch --quiet --force --detach FETCH_HEAD
  bash scripts/mac-collection.sh collect
}

collect() {
  cd "$REPO"
  local tools changed total
  tools="$(node --version) $(shasum package-lock.json)"
  if [[ ! -d node_modules || $(cat "$BASE/installed" 2>/dev/null) != "$tools" ]]; then
    npm ci --no-audit --no-fund
    echo "$tools" >"$BASE/installed"
  fi

  DATABASE_PATH="$DATABASE" npm run --silent scrape -- --force >"$BASE/last-scrape.json" ||
    echo 'Some sources failed. Their earlier gigs were kept; see the messages above.'
  DATABASE_PATH="$DATABASE" npm run --silent export:local

  # Every collection renews the timestamps, which alone is no news.
  changed=$(LC_ALL=C comm -13 <(git show "HEAD:$FILE" | plain) <(plain <"$FILE") | wc -l | tr -d ' ')
  if [[ $changed == 0 ]]; then
    echo 'Nothing new was found.'
    git restore "$FILE"
    return
  fi
  total=$(grep -c '^{' "$FILE")
  FILE="$FILE" \
    BRANCH="data/mac-$(date +%Y-%m-%d-%H%M%S)" \
    TITLE='Refresh gigs collected on the Mac' \
    BODY="$changed new or changed gigs, $total upcoming ones in all. Collected by the daily job on a Mac." \
    ./scripts/merge-data.sh
  # A data-only merge starts no refresh, and the timer can be hours late.
  gh workflow run publish.yml --ref main
}

plain() {
  sed -E 's/"fetched_at":"[^"]*"//; s/,$//' | LC_ALL=C sort
}

status() {
  local last
  launchctl print "$JOB" 2>/dev/null | grep -E '^\s+(state|runs|last exit code|"Hour")' ||
    echo 'The daily job is not installed.'
  last=$(find "$LOGS" -name 'collect-*.log' 2>/dev/null | sort | tail -1)
  if [[ -n $last ]]; then
    echo "Last log: $last"
    tail -5 "$last"
  else
    echo 'It has not run yet.'
  fi
}

uninstall() {
  launchctl bootout "$JOB" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Stopped. The gigs and band lookups are still in $BASE."
}

case ${1:-} in
  install) install_job "${2:-}" ;;
  start) launchctl kickstart "$JOB" ;;
  run) run_job ;;
  collect) collect ;;
  status) status ;;
  uninstall) uninstall ;;
  *) fail 'use install, start, status, or uninstall.' ;;
esac
exit
