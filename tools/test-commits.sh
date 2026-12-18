#!/bin/sh
set -eu
hook=$(cd "$(dirname "$0")/.." && pwd)/.githooks/commit-msg
msg=$(mktemp)
trap 'rm -f "$msg"' EXIT
for valid in 'fix: preserve the draft' 'feat(db)!: require identity' 'docs(ui): уточнить период'; do
  printf '%s\n\nBody\n' "$valid" > "$msg"
  "$hook" "$msg"
done
for bad in 'missing type' 'feat: ' 'fix(db):oops' 'fix(): missing scope' 'docs:  '; do
  printf '%s\n' "$bad" > "$msg"
  if "$hook" "$msg" 2>/dev/null; then
    printf 'Accepted invalid subject: %s\n' "$bad" >&2
    exit 1
  fi
done
printf 'Commit hook checks passed.\n'
