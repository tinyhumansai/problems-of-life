#!/usr/bin/env bash
# Says which CI jobs a change needs, from the files it touches.
#
#   changes.sh <base> <head>     prints one `job=true` or `job=false` line per job
#   changes.sh --all             prints `job=true` for every job
#
# The `changes` job in .github/workflows/test.yml runs this and the other jobs read its output.
# A job whose files did not change is skipped, and GitHub counts a skipped job as passed.
#
# To add a job: add its name to JOBS and its path pattern to `pattern()`. Patterns are extended
# regular expressions matched against repository paths. When in doubt about what a job reads,
# list too much: a missed path means a broken change can merge without its checks.
set -euo pipefail

JOBS=(nginx site judge toolkit sandbox contracts)

# The files each job reads. The workflow file and this script count for every job (see below).
pattern() {
  case "$1" in
    # The site image: its Dockerfile, nginx config and the site and data it copies in.
    nginx) echo '^Dockerfile$|^deploy/|^web/|^data/clean/' ;;
    # The site's tests and build read web/ and the copy, data and skills it checks.
    site) echo '^web/|^data/|^docs/|^skills/' ;;
    # The judges and `pol`, with the answer protocol their tests follow.
    # The harness has its tests in this job, and it reads the two formalization guides.
    judge) echo '^verifier/|^cli/|^data/|^harness/|^docs/(answer-protocol|formalizations|comment-a-formalization)\.md$' ;;
    # The toolkit package bundles skills, docs, data and some verifier files, and the plugin manifests.
    toolkit) echo '^cli/|^skills/|^docs/|^data/|^verifier/|^server\.json$|^\.[a-z]+-plugin/|^\.agents/' ;;
    # The sandbox runner and what it runs.
    sandbox) echo '^verifier/' ;;
    # The Solana programs and their tests, proofs and pinned dumps.
    contracts) echo '^contracts/' ;;
  esac
}

all() {
  for job in "${JOBS[@]}"; do echo "$job=true"; done
}

if [ "${1:-}" = "--all" ]; then
  all
  exit 0
fi

base="${1:?base commit}"
head="${2:?head commit}"

# Without a usable base (a new branch, a force push) we cannot tell what changed: run everything.
if [[ "$base" =~ ^0+$ ]] || ! files=$(git diff --name-only "$base" "$head" 2>/dev/null); then
  echo "no usable base: running every job" >&2
  all
  exit 0
fi

echo "changed files:" >&2
printf '  %s\n' $files >&2

# A change to the workflow or to this script can break any job: run them all.
if grep -Eq '^\.github/(workflows/test\.yml|scripts/)' <<<"$files"; then
  all
  exit 0
fi

for job in "${JOBS[@]}"; do
  if grep -Eq "$(pattern "$job")" <<<"$files"; then
    echo "$job=true"
  else
    echo "$job=false"
  fi
done
