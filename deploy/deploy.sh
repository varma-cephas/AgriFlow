#!/usr/bin/env bash
# Starts (or updates) AgriFlow on the EC2 server. Run as root:
#   bash /opt/agriflow/current/deploy.sh <ecr-image>
# The deploy workflow runs this through SSM after unpacking /deploy from the new image into
# /opt/agriflow/current. To roll back, run the same steps with an older image tag (see README.md).
set -euo pipefail

IMAGE="${1:?usage: deploy.sh <image>}"
ROOT=/opt/agriflow
HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck disable=SC1091
source "$HERE/deploy.conf"

# 1. App settings from Parameter Store + Secrets Manager -> app.env (root only)
python3 "$HERE/render-env.py" "$ROOT/app.env"

# 2. Data Protection keys folder: kept between deploys, readable only by the container user
mkdir -p "$ROOT/keys"
APP_UID="$(docker run --rm --entrypoint id "$IMAGE" -u)"
chown "$APP_UID:$APP_UID" "$ROOT/keys"
chmod 700 "$ROOT/keys"

# 3. Caddy config in its own folder (a folder mount picks up changes; a single-file mount would not)
mkdir -p "$ROOT/caddy"
cp "$HERE/Caddyfile" "$ROOT/caddy/Caddyfile"

# 4. Website files. Copied into the existing folder (Caddy's mount keeps pointing at it),
#    removing files from older releases
mkdir -p "$ROOT/web"
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete "$HERE/web/" "$ROOT/web/"
else
  find "$ROOT/web" -mindepth 1 -delete
  cp -a "$HERE/web/." "$ROOT/web/"
fi

# 5. Values compose needs: which image to run and the domains
printf 'API_IMAGE=%s\nSITE_DOMAIN=%s\nAPI_DOMAIN=%s\n' "$IMAGE" "$SITE_DOMAIN" "$API_DOMAIN" > "$ROOT/compose.env"

compose() { docker compose -p agriflow -f "$HERE/compose.yaml" --env-file "$ROOT/compose.env" "$@"; }

# 6. Start / update the containers, then reload Caddy in case the Caddyfile changed
compose up -d --remove-orphans
compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true

# 7. Wait until the API answers through Caddy over HTTPS (the first run also gets the certificate).
#    Checked on the backup address, which works even before the domain's DNS is set up.
echo "Waiting for https://$API_DOMAIN/health …"
for i in $(seq 1 30); do
  if curl -fsS --max-time 5 --resolve "$API_DOMAIN:443:127.0.0.1" "https://$API_DOMAIN/health" >/dev/null 2>&1; then
    echo "Healthy after $((i * 5)) s."
    if curl -fsS --max-time 10 --resolve "$SITE_DOMAIN:443:127.0.0.1" "https://$SITE_DOMAIN/" >/dev/null 2>&1; then
      echo "Website is up on https://$SITE_DOMAIN"
    else
      echo "WARNING: https://$SITE_DOMAIN did not answer yet (DNS or certificate still pending?)"
    fi
    echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $IMAGE" >> "$ROOT/deployed-images.log"
    # Remove images not used for 3 days (older releases can be pulled again from ECR)
    docker image prune -af --filter "until=72h" >/dev/null || true
    exit 0
  fi
  sleep 5
done

echo "The API did not become healthy. Last API log lines:" >&2
compose logs --tail 50 api >&2 || true
exit 1
