#!/usr/bin/env bash
# Deploy pushed poller changes on the Pi without a manual step. minutesmap-autodeploy.timer runs
# this every minute from the Pi's ~/MinutesMap checkout. When origin/main changes the poller or
# its Pi files, wait for Jobs & Pi tests and, for functions/ changes, Backend & Infra.
# Restart the poller only if it is running, live games or not. Fetch both checks in one
# request while waiting to stay within GitHub's unauthenticated API limit.
set -euo pipefail

REPO="$HOME/MinutesMap"
DEST="$HOME/minutesmap-poller"
SERVICE=minutesmap-poller
CI_RUNS_URL="https://api.github.com/repos/eaganro/MinutesMap/actions/runs"
NOTE_FILE="$DEST/.autodeploy-note"
CI_FAILED_FILE="$DEST/.autodeploy-ci-failed"
DEPLOY_PATHS=(
  functions/nba-game-poller
  pi/run_poller.py
  pi/deploy.sh
  pi/auto_deploy.sh
  pi/minutesmap-poller.service
  pi/minutesmap-autodeploy.service
  pi/minutesmap-autodeploy.timer
)

# Log a waiting reason once per commit instead of every minute.
note() {
  local line="$target $1"
  if [ "$(cat "$NOTE_FILE" 2>/dev/null)" != "$line" ]; then
    echo "$1"
    echo "$line" > "$NOTE_FILE"
  fi
}

git -C "$REPO" fetch -q origin main
target="$(git -C "$REPO" rev-parse origin/main)"
deployed="$(cut -d' ' -f1 "$DEST/DEPLOYED" 2>/dev/null || true)"
[ "$target" = "$deployed" ] && exit 0

if [ -n "$deployed" ] && git -C "$REPO" cat-file -e "${deployed}^{commit}" 2>/dev/null; then
  range="$deployed..$target"
  [ -z "$(git -C "$REPO" diff --name-only "$deployed" "$target" -- "${DEPLOY_PATHS[@]}")" ] && exit 0
else
  range="$target"
fi

ci_commit="$(git -C "$REPO" log -1 --format=%H "$range" -- functions jobs pi .github/workflows/jobs-pi.yml)"
infra_commit="$(git -C "$REPO" log -1 --format=%H "$range" -- functions)"
# Back off on failures, but pick up a successful rerun even without another push.
if [ -f "$CI_FAILED_FILE" ] && [ "$(cat "$CI_FAILED_FILE")" = "$ci_commit" ] &&
   (( $(date +%s) - $(stat -c %Y "$CI_FAILED_FILE") < 600 )); then
  exit 0
fi

# Workflows run on the last commit of a push. For each check, find the newest push
# that includes the relevant changes and is itself part of the fetched target.
ci="$(curl -fsS --max-time 20 "$CI_RUNS_URL?branch=main&event=push&per_page=100" | python3 -c '
import json, subprocess, sys
repo, target, tests, infra = sys.argv[1:]
runs = json.load(sys.stdin)["workflow_runs"]

def ancestor(base, head):
    return subprocess.run(
        ["git", "-C", repo, "merge-base", "--is-ancestor", base, head],
        stderr=subprocess.DEVNULL,
    ).returncode == 0

checks = [("jobs-pi.yml", tests)]
if infra:
    checks.append(("infra.yml", infra))
for workflow, commit in checks:
    run = next((r for r in runs if r["path"] == ".github/workflows/" + workflow
                and ancestor(commit, r["head_sha"]) and ancestor(r["head_sha"], target)), None)
    if not run or run["status"] != "completed":
        print("waiting", workflow)
        break
    if run["conclusion"] != "success":
        print("failed", workflow, run["conclusion"])
        break
else:
    print("success")
' "$REPO" "$target" "$ci_commit" "$infra_commit")" || { note "Could not check CI; will retry."; exit 0; }
case "$ci" in
  success) ;;
  failed*)
    echo "$ci_commit" > "$CI_FAILED_FILE"
    note "CI failed for ${target:0:7} (${ci#failed }). Will recheck in 10 minutes."
    exit 0
    ;;
  *) note "Waiting for CI on ${target:0:7} (${ci#waiting })."; exit 0 ;;
esac

bash "$REPO/pi/deploy.sh" local "$target"
systemctl --user try-restart "$SERVICE"
rm -f "$NOTE_FILE" "$CI_FAILED_FILE"
echo "Auto-deployed $(cut -d' ' -f1 "$DEST/DEPLOYED" | cut -c1-7) and restarted $SERVICE if it was running."
