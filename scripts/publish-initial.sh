#!/usr/bin/env bash
# The first publish of every @sigport package to npm, by hand, from a clean main.
#
#   ./scripts/publish-initial.sh            # check everything, pack each package, publish nothing
#   ./scripts/publish-initial.sh --publish  # log in if needed, then publish what isn't on npm yet
#   ONLY="apps core" ./scripts/publish-initial.sh --publish   # just these (folder names under packages/)
#
# npm asks for your 2FA as each package publishes. A package already on npm at its
# version is skipped, so a run cut short can simply be run again. Once they're all up,
# set up trusted publishing (OIDC) for each one; the script prints the links.
set -euo pipefail
cd "$(dirname "$0")/.."

publish=false
[[ "${1:-}" == "--publish" ]] && publish=true

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
fail() { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

# Dependencies before dependents: apps → core → elements → the bindings; the Snap stands alone.
PACKAGES=(apps core elements react vue svelte solid snap)
if [[ -n "${ONLY:-}" ]]; then
  read -r -a only <<<"$ONLY"
  for dir in "${only[@]}"; do [[ -d "packages/$dir" ]] || fail "ONLY names packages/$dir, which doesn't exist."; done
  PACKAGES=("${only[@]}")
fi
REGISTRY=https://registry.npmjs.org/


say "Checking the tree"
branch=${BRANCH:-main}  # BRANCH=<name> only to try the dry run from another branch
[[ "$(git branch --show-current)" == "$branch" ]] || fail "Switch to $branch first."
[[ -z "$(git status --porcelain)" ]] || fail "The tree has uncommitted changes."
git fetch -q origin "$branch"
[[ "$(git rev-parse HEAD)" == "$(git rev-parse "origin/$branch")" ]] || fail "$branch differs from origin/$branch; pull or push first."

say "Installing, building and testing"
pnpm install --frozen-lockfile
pnpm build
git diff --exit-code packages/snap/snap.manifest.json >/dev/null || fail "The Snap's manifest shasum changed on build; commit it first."
pnpm --filter @sigport/snap check
pnpm typecheck
pnpm test

# What each package would publish, and whether npm already has it.
declare -a todo=()
say "Packing"
for dir in "${PACKAGES[@]}"; do
  name=$(node -p "require('./packages/$dir/package.json').name")
  version=$(node -p "require('./packages/$dir/package.json').version")
  if npm view "$name@$version" version --registry "$REGISTRY" >/dev/null 2>&1; then
    echo "  $name@$version is already on npm; skipping"
    continue
  fi
  # pnpm rewrites workspace: ranges to real versions; check that none survive into the tarball.
  tarball=$(cd "packages/$dir" && pnpm pack --pack-destination "$(mktemp -d)" | tail -1)
  if tar -xOf "$tarball" package/package.json | grep -q '"workspace:'; then
    fail "$name: the packed package.json still has a workspace: range."
  fi
  echo "  $name@$version: $(tar -tzf "$tarball" | wc -l | tr -d ' ') files"
  todo+=("$dir")
done

if [[ ${#todo[@]} -eq 0 ]]; then
  say "Everything is already on npm."
elif [[ "$publish" != true ]]; then
  say "Dry run: would publish ${#todo[@]} package(s): ${todo[*]}. Run again with --publish."
  exit 0
else
  say "Logging in to npm"
  if ! npm whoami --registry "$REGISTRY" >/dev/null 2>&1; then
    npm login --registry "$REGISTRY"
  fi
  echo "  logged in as $(npm whoami --registry "$REGISTRY")"

  for dir in "${todo[@]}"; do
    name=$(node -p "require('./packages/$dir/package.json').name")
    say "Publishing $name (npm will ask for your 2FA)"
    # pnpm publish, not npm publish: pnpm rewrites the workspace: ranges.
    (cd "packages/$dir" && pnpm publish --access public --registry "$REGISTRY")
  done
fi

say "On npm now"
for dir in "${PACKAGES[@]}"; do
  name=$(node -p "require('./packages/$dir/package.json').name")
  echo "  $name@$(npm view "$name" version --registry "$REGISTRY" 2>/dev/null || echo '(missing)')"
done

say "Next: trusted publishing (OIDC) for each package"
echo "  Repository sigport/sigport. Name the workflow file that will publish (for example release.yml)."
for dir in "${PACKAGES[@]}"; do
  name=$(node -p "require('./packages/$dir/package.json').name")
  echo "  https://www.npmjs.com/package/$name/access"
done
echo
echo "  The Snap's checksum in packages/snap/allowlist must match what npm serves:"
echo "  npm pack @sigport/snap@$(node -p "require('./packages/snap/package.json').version") and compare its snap.manifest.json shasum."
