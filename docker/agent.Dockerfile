# syntax=docker/dockerfile:1
# The agent's image (guide/safety.md): Node, the dependencies, the agent's code and the dashboard's
# page. No secret is in it: .env never reaches the build (.dockerignore) and is mounted when a
# container starts (compose.agent.yaml). Built from the repository's root:
#   docker compose -f compose.agent.yaml build      (or: npm run box:up)
ARG NODE_VERSION=26

# --- The dashboard's page (pipeline/ui), built once and copied below ---
FROM node:${NODE_VERSION}-bookworm-slim AS ui
WORKDIR /repo/pipeline/ui
COPY pipeline/ui/package.json pipeline/ui/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY pipeline/ui/ ./
# The page bundles a few of the agent's own files (the overlay's reducer, the run statistics, the
# control service's types). Only these directories, so that a change elsewhere in src/ keeps this
# stage's cache; a new import from another directory fails the build here and is added here.
COPY src/overlay /repo/src/overlay
COPY src/stats /repo/src/stats
COPY src/control /repo/src/control
# The Control page's server cards (the UI rework, 2026-11-27): their texts and types from the supervisor.
COPY src/supervisor /repo/src/supervisor
RUN npm run build

# --- The agent ---
FROM node:${NODE_VERSION}-bookworm-slim
# ps: a server lock tells a reused process id from its holder by the start time (src/server/lock.ts).
# tini: the container's first process, see ENTRYPOINT below.
RUN apt-get update \
  && apt-get install -y --no-install-recommends procps tini \
  && rm -rf /var/lib/apt/lists/*
# The root file system is read-only when a container runs: npm keeps its cache and logs in /tmp.
ENV NPM_CONFIG_CACHE=/tmp/npm \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false
WORKDIR /app
COPY package.json package-lock.json ./
# With the development dependencies: the agent runs from its TypeScript through tsx, as on the PC.
RUN npm ci --no-audit --no-fund && npm cache clean --force
# Where the volumes are mounted, owned by the user the agent runs as.
RUN mkdir -p runs structures /data/memory /data/ledger /run/box/control /home/node/.cache/voxelborne \
  && chown -R node:node runs /data /run/box /home/node/.cache
COPY tsconfig.json compose.agent.yaml .dockerignore llm-providers.example.json ./
COPY docker ./docker
COPY pipeline/.env.example ./pipeline/.env.example
COPY packs ./packs
COPY profiles ./profiles
COPY tools ./tools
COPY src ./src
COPY --from=ui /repo/pipeline/src/settlement_planner/service/static ./pipeline/src/settlement_planner/service/static
# The commit the code came from, for the run statistics (src/stats/version.ts): "<commit>|<date>|<subject>",
# as `git archive` writes it into a snapshot. Empty keeps the file as it is (a snapshot's is filled in already).
ARG CODE_VERSION=
RUN if [ -n "$CODE_VERSION" ]; then printf '%s\n' "$CODE_VERSION" > src/stats/archived-version.txt; fi
USER node
# A signal to the container (docker stop, sent as Ctrl-C: compose.agent.yaml) goes to the command's whole
# process group (-g), as a terminal's Ctrl-C does: `npm run` starts the agent through a shell that passes
# no signal on, and the agent would be killed after the grace period with its server lock left behind.
# -s: it also collects what a command leaves behind where it is not the box's first process (Docker's own
# --init is not added to a container that joins another's process namespace).
ENTRYPOINT ["/usr/bin/tini", "-g", "-s", "--"]
CMD ["npm", "run", "agent"]
