#!/bin/sh
# Offline tests use a throwaway Git repo. No push or network requests.
set -eu

hook=$(cd "$(dirname "$0")/.." && pwd)/.githooks/pre-push
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_CONFIG_COUNT
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
git init -q
ssh_url=git@github.com:ekhodzitsky/expim.git
https_url=https://github.com/ekhodzitsky/expim.git
git remote add origin "$ssh_url"

mkdir bin
ln -s "$(command -v git)" bin/git
cat > bin/gh <<'MOCK'
#!/bin/sh
[ "$*" = 'api --hostname github.com repos/ekhodzitsky/expim --jq [.full_name, .private, .visibility, .has_pages]' ] || exit 2
printf '%s\n' "$METADATA"
exit "${GH_EXIT:-0}"
MOCK
chmod +x bin/gh

expect_block() {
  if PATH="$tmp/bin" "$hook" "$1" "$2" 2>error.log; then
    printf 'Expected push to be blocked: %s\n' "$3" >&2
    exit 1
  fi
  grep -q 'push blocked' error.log
}

good='["ekhodzitsky/expim",false,"public",false]'
export METADATA="$good"
PATH="$tmp/bin" "$hook" origin "$ssh_url"

# A private repository with Pages disabled remains an allowed state.
METADATA='["ekhodzitsky/expim",true,"private",false]'
PATH="$tmp/bin" "$hook" origin "$ssh_url"
METADATA="$good"
expect_block mirror "$ssh_url" 'wrong name'
expect_block origin git@github.com:someone/expim.git 'wrong owner'
expect_block origin "$https_url" 'resolved URL mismatch'
git remote set-url --push origin "$https_url"
PATH="$tmp/bin" "$hook" origin "$https_url"
git remote set-url --add --push origin "$ssh_url"
expect_block origin "$https_url" 'multiple destinations'
git config --unset-all remote.origin.pushurl
git config "url.https://example.invalid/.pushInsteadOf" git@github.com:
expect_block origin "$ssh_url" 'rewritten destination'
git config --unset-all "url.https://example.invalid/.pushInsteadOf"

for METADATA in \
  '["another/expim",false,"public",false]' \
  '["ekhodzitsky/expim",true,"public",false]' \
  '["ekhodzitsky/expim",false,"private",false]' \
  '["ekhodzitsky/expim",true,"internal",false]' \
  '["ekhodzitsky/expim",false,"public",true]' \
  '["ekhodzitsky/expim",false,"public",null]' \
  '' 'invalid'; do
  expect_block origin "$ssh_url" "$METADATA"
done
METADATA="$good"
export GH_EXIT=1
expect_block origin "$ssh_url" 'failed API with otherwise valid output'
unset GH_EXIT
rm bin/gh
expect_block origin "$ssh_url" 'missing gh'
printf 'Privacy hook checks passed.\n'
