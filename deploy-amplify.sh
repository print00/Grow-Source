#!/bin/bash
# Run from the repository root. Only committed frontend and migration files go into the upload.
set -euo pipefail
environment=${1:-preview}
case "$environment" in
  preview) ;;
  production)
    read -r -p 'Publish HEAD to grow-source production? Type production to continue. ' confirmation
    [[ "$confirmation" == production ]] || exit 1 ;;
  *) echo 'Expected preview or production' >&2; exit 1 ;;
esac
if [[ -n "$(git status --porcelain -- frontend migrations)" ]]; then
  echo "Commit frontend changes before deploying." >&2
  exit 1
fi
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
git archive HEAD frontend migrations | tar -xf - -C "$stage"
(
  cd "$stage"
  # The migration runner reads the archive root. Next.js builds in frontend/.
  cp frontend/amplify.jsonc .
  aws amplifygen3 deploy --region us-east-2 --filter frontend --app grow-source --env "$environment"
)
