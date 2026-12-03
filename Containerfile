# Claude Code plus the toolchain `make check` needs (Python, Node, make).
# The only host files it can see are the ones scripts/run-claude.sh mounts.
# Trixie (Debian 13) ships Python 3.13, the version CI uses.
FROM node:22-trixie-slim

# Pin a version with: podman build --build-arg CLAUDE_CODE_VERSION=2.1.335 ...
ARG CLAUDE_CODE_VERSION=latest

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates git jq make python3 python3-pip python3-venv ripgrep \
 && rm -rf /var/lib/apt/lists/*

RUN npm install -g "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
 && npm cache clean --force

# Updates happen by rebuilding the image, not from inside a running container.
ENV DISABLE_AUTOUPDATER=1

# The base image already provides a non-root "node" user (uid/gid 1000).
USER node
ENV HOME=/home/node
WORKDIR /workspace

ENTRYPOINT ["claude"]
