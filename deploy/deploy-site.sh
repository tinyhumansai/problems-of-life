#!/bin/bash
# Runs on the server as the forced command of the site's deploy key (see deploy/README.md). Reads a tar
# archive of web/dist on stdin, unpacks it into a new release folder and points `current`, which nginx
# serves, at it in one rename. Keeps the last five releases, so a rollback is one `ln -sfn`.
set -euo pipefail
site="${POL_SITE_DIR:-/var/www/problemsoflife.xyz}"
mkdir -p "$site/releases"
# Named by the time to the nanosecond, so they sort in the order they were made.
release="$site/releases/$(date -u +%Y%m%dT%H%M%S.%NZ)"
mkdir "$release"
trap '[ -L "$site/current" ] && [ "$(readlink "$site/current")" = "$release" ] || rm -rf "$release"' EXIT
tar -x --no-same-owner --no-same-permissions -C "$release"
[ -f "$release/index.html" ] && [ -d "$release/assets" ] && [ -f "$release/en/index.html" ] \
  || { echo "not a built Problems of Life site (web/dist)" >&2; exit 1; }
chmod -R a+rX "$release"
ln -sfn "$release" "$site/current.next"
mv -T "$site/current.next" "$site/current"
ls -1d "$site"/releases/*/ | head -n -5 | xargs -r rm -rf
echo "deployed $(basename "$release")"
