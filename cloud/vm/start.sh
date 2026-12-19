#!/usr/bin/env bash
# cloud1: starts a run on its VM. `npm run cloud -- run` copies this file and the owner's key file to the
# VM and runs it there as root; nothing else is done over that connection, so the run does not hang on it.
#
# - The key file (/tmp/voxelborne-run.env, copied from the owner's PC) goes to /etc/voxelborne/run.env,
#   readable by `runner` only. It is never in the image, the bucket or the instance's metadata.
# - The job (what to run, where its data goes) is read from the instance's metadata: it holds no secret.
# - The code is the archive the job names, fetched from the bucket.
# - The run itself is cloud/vm/run.sh of that code, as a unit of systemd: it is stopped before the
#   network and Docker are when the VM shuts down, so it can still copy to the bucket then.
set -euo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:/snap/bin"

KEY_IN="${1:-/tmp/voxelborne-run.env}"
RUN_HOME=/home/runner
META="http://metadata.google.internal/computeMetadata/v1"

[ -f "$KEY_IN" ] || { echo "the key file is not here: $KEY_IN" >&2; exit 1; }
if systemctl is-active --quiet voxelborne-run; then
  echo "a run is going on this VM already (voxelborne-run)" >&2
  exit 1
fi

# Nothing but the run on this VM: Ubuntu's own updates would take cores from a measured run, or restart Docker under it.
systemctl stop unattended-upgrades.service apt-daily.timer apt-daily-upgrade.timer apt-daily.service apt-daily-upgrade.service >/dev/null 2>&1 || true

install -d -m 700 -o runner -g runner /etc/voxelborne
install -m 600 -o runner -g runner "$KEY_IN" /etc/voxelborne/run.env
rm -f "$KEY_IN"

curl -fsS -H "Metadata-Flavor: Google" "$META/instance/attributes/voxelborne-job" -o /etc/voxelborne/job.json
chown runner:runner /etc/voxelborne/job.json
chmod 600 /etc/voxelborne/job.json
code="$(jq -er .code /etc/voxelborne/job.json)"

sudo -u runner -H env PATH="$PATH" bash -c "
  set -euo pipefail
  gcloud storage cp --quiet '$code' $RUN_HOME/code.tar.gz
  mkdir -p $RUN_HOME/voxelborne
  tar -xzf $RUN_HOME/code.tar.gz -C $RUN_HOME/voxelborne
  rm -f $RUN_HOME/code.tar.gz
"

systemd-run --quiet --unit=voxelborne-run --description="Voxelborne run" \
  --uid=runner --gid=runner \
  --property=After=network-online.target --property=Wants=network-online.target --property=After=docker.service \
  --property=KillMode=mixed --property=TimeoutStopSec=170 \
  --property=WorkingDirectory="$RUN_HOME/voxelborne" \
  --setenv=HOME="$RUN_HOME" --setenv=PATH="$PATH" \
  /bin/bash "$RUN_HOME/voxelborne/cloud/vm/run.sh"

echo "the run is started (journalctl -u voxelborne-run -f)"
