#!/usr/bin/env bash
# Signs in to a container registry (default ghcr.io) for the image builds, trying again when the sign-in fails: ghcr.io
# answered "503 Service Unavailable" for a moment and failed a main build (D-377). Only the sign-in is retried, at most
# three times; the builds, pushes and tests after it are not.
#   REGISTRY_USER=... REGISTRY_TOKEN=... scripts/ci/registry-login.sh [registry]
set -euo pipefail
: "${REGISTRY_USER:?REGISTRY_USER is not set}" "${REGISTRY_TOKEN:?REGISTRY_TOKEN is not set}"
registry=${1:-ghcr.io}
for i in 1 2 3; do
  if printf '%s' "$REGISTRY_TOKEN" | docker login "$registry" -u "$REGISTRY_USER" --password-stdin; then exit 0; fi
  if [ "$i" -lt 3 ]; then
    echo "::warning::signing in to $registry failed (attempt $i of 3)"
    sleep $((i * 15))
  fi
done
echo "::error::could not sign in to $registry after 3 attempts"
exit 1
