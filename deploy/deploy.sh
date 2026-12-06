#!/bin/bash
# Build Platform 3 here and install or update it on a Raspberry Pi. Needs Podman on both. Run on your computer:
#   ./deploy/deploy.sh
# Where to deploy comes from PI_HOST (user@host), set in your shell or in the git-ignored deploy.local.env.
# Never copies your .env: the Pi has its own, in ~/platform3/.env.
set -euo pipefail
cd "$(dirname "$0")/.."
# A PI_HOST already set in the shell wins over the file.
shell_pi_host="${PI_HOST:-}"
if [ -f deploy.local.env ]; then source ./deploy.local.env; fi
target="${shell_pi_host:-${PI_HOST:-}}"
if [ -z "$target" ]; then
  echo "PI_HOST is not set: put PI_HOST=<user>@<host> in deploy.local.env (see README)." >&2
  exit 1
fi

if [ ! -f config.local.js ]; then
  echo "config.local.js is missing: create it first (see README)." >&2
  exit 1
fi

ssh "$target" 'mkdir -p ~/platform3 ~/.config/systemd/user'
if ssh "$target" '[ ! -f ~/platform3/.env ]'; then
  ssh "$target" 'umask 077 && cat > ~/platform3/.env' < .env.example
  echo "Created ~/platform3/.env on the Pi. Add your API key there, then run this script again."
  exit 0
fi

# Build here, then send the finished image over SSH. The Pi only runs it.
podman build --platform linux/arm64 -t localhost/platform3 .
echo "Sending the image to the Pi..."
podman save localhost/platform3 | gzip | ssh "$target" podman load
scp -q deploy/platform3.service "$target:.config/systemd/user/"

ssh "$target" bash <<'REMOTE'
set -euo pipefail
systemctl --user daemon-reload
systemctl --user enable platform3
systemctl --user restart platform3

# Started isn't the same as working: wait until the page answers.
for _ in {1..20}; do
  if podman exec platform3 wget -qO /dev/null http://127.0.0.1:8787/ </dev/null 2>/dev/null; then
    echo "Platform 3 is running on http://$(hostname -I | cut -d' ' -f1):8787"
    exit 0
  fi
  sleep 1
done
echo "Platform 3 didn't start. Recent logs:" >&2
journalctl --user -u platform3 -n 30 --no-pager >&2
exit 1
REMOTE
