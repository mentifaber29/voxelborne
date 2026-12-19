#!/usr/bin/env bash
# cloud1: sets a fresh Ubuntu VM up as the image of the run VMs (npm run cloud -- image runs it there, as root).
#
# What the image holds: Docker with compose, Node 22, the user `runner` (who runs the Minecraft server's
# container and the agent), the server's image pulled, and one install of the project's packages so that
# a run's `npm ci` finds them. What it never holds: a key, a `.env`, a world. The code of a run comes
# from the bucket at the run's start (cloud/vm/start.sh), so the image is made again only when one of
# the things above changes.
#
# Arguments: the code archive (a `git archive` of the checkout, .tar.gz) to install the packages from.
set -euo pipefail

CODE_ARCHIVE="${1:?the code archive (.tar.gz)}"
NODE_MAJOR=22
SERVER_IMAGE="itzg/minecraft-server:java21"
RUN_HOME=/home/runner

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends docker.io docker-compose-v2 jq zstd xz-utils curl ca-certificates openssl

# Node from nodejs.org, checked against the release's own list of sums.
arch="$(uname -m)"
case "$arch" in
  x86_64) node_arch=x64 ;;
  aarch64) node_arch=arm64 ;;
  *) echo "no Node build known for $arch" >&2; exit 1 ;;
esac
tmp="$(mktemp -d)"
curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
node_file="$(grep -oE "node-v${NODE_MAJOR}\.[0-9]+\.[0-9]+-linux-${node_arch}\.tar\.xz" "$tmp/SHASUMS256.txt" | head -1)"
[ -n "$node_file" ] || { echo "no Node ${NODE_MAJOR} archive for linux-${node_arch} in the release's list" >&2; exit 1; }
curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/${node_file}" -o "$tmp/${node_file}"
(cd "$tmp" && grep " ${node_file}\$" SHASUMS256.txt | sha256sum -c -)
tar -xJf "$tmp/${node_file}" -C /usr/local --strip-components=1
rm -rf "$tmp"
node --version
npm --version

# Google's CLI is on Ubuntu's images of Compute Engine already (a snap); the runs copy to the bucket with it.
export PATH="$PATH:/snap/bin"
command -v gcloud >/dev/null || { echo "gcloud is not on this image" >&2; exit 1; }

# `runner` is user 1000, the user the server's container writes its data as (itzg/minecraft-server's
# default). The eval moves the world and the recordings out of that data and deletes the rest, which only
# the files' owner may do. On Docker Desktop every file is the PC's user's; on Linux the numbers must match.
# Ubuntu's image has its own user at 1000: it gets another number.
RUN_UID=1000
holder="$(getent passwd "$RUN_UID" | cut -d: -f1 || true)"
if [ -n "$holder" ] && [ "$holder" != runner ]; then
  usermod -u 1999 "$holder"
fi
group_holder="$(getent group "$RUN_UID" | cut -d: -f1 || true)"
if [ -n "$group_holder" ] && [ "$group_holder" != runner ]; then
  groupmod -g 1999 "$group_holder"
fi
getent group runner >/dev/null || groupadd --gid "$RUN_UID" runner
id runner >/dev/null 2>&1 || useradd --uid "$RUN_UID" --gid "$RUN_UID" --create-home --shell /bin/bash runner
[ "$(id -u runner)" = "$RUN_UID" ] || { echo "runner is not user $RUN_UID" >&2; exit 1; }
usermod -aG docker runner
install -d -m 700 -o runner -g runner /etc/voxelborne

# A run's VM lives for hours and is made from a fresh image: Ubuntu's own updates would only take cores from the run.
systemctl disable --now unattended-upgrades.service apt-daily.timer apt-daily-upgrade.timer >/dev/null 2>&1 || true

systemctl enable --now docker
docker pull "$SERVER_IMAGE"

# The project's packages, once: a run whose package-lock.json is the same skips its install.
install -d -o runner -g runner "$RUN_HOME/voxelborne"
install -m 644 -o runner -g runner "$CODE_ARCHIVE" "$RUN_HOME/code.tar.gz"
sudo -u runner -H bash -c "
  set -euo pipefail
  cd $RUN_HOME/voxelborne
  tar -xzf $RUN_HOME/code.tar.gz
  npm ci --no-audit --no-fund
  sha256sum package-lock.json | cut -d' ' -f1 > $RUN_HOME/packages.lock-sha
  rm -f $RUN_HOME/code.tar.gz
"
rm -f "$CODE_ARCHIVE"

# Nothing of this setup stays that a run should not start with.
apt-get clean
rm -rf /var/lib/apt/lists/*
journalctl --rotate >/dev/null 2>&1 || true
journalctl --vacuum-time=1s >/dev/null 2>&1 || true
echo "image setup done: $(node --version), $(docker --version), $(docker compose version --short)"
