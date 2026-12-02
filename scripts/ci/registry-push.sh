#!/usr/bin/env bash
# Pushes one image tag to the registry, trying again when the push fails: ghcr.io answered a layer upload with
# "unknown blob" and failed a production deploy (D-377). Only the push is retried, at most three times (15 and 30 s
# apart); the build, the deploy and the smoke test around it are not. A push of the same tag again is safe: the
# registry keeps the layers it already has.
#   scripts/ci/registry-push.sh <image:tag>
set -euo pipefail
image=${1:?usage: registry-push.sh <image:tag>}
for i in 1 2 3; do
  if docker push "$image"; then exit 0; fi
  if [ "$i" -lt 3 ]; then
    echo "::warning::pushing $image failed (attempt $i of 3)"
    sleep $((i * 15))
  fi
done
echo "::error::could not push $image after 3 attempts"
exit 1
