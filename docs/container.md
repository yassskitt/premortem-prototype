# Running Claude Code in a container

Runs Claude Code in a throwaway Podman container so it can see only the project folder you give it, not the rest of your computer. This adds an isolation layer under the agent rules in [`ai-workflow.md`](ai-workflow.md): the hooks and deny rules limit what Claude does, the container limits what it can reach.

## Prerequisites

- [Podman](https://podman.io/docs/installation) 4.3 or later.
- macOS or Windows only: start Podman's VM once with `podman machine init --now`.

## Run

From the project folder:

```sh
make container-install   # first time: installs dependencies into the container's volumes
make claude              # start Claude Code in the container
```

`make claude` is a shortcut for `./scripts/run-claude.sh`. Anything you pass to the script goes to Claude Code, for example `./scripts/run-claude.sh --continue`. To work on a different project, set `PROJECT_DIR=~/code/other-project`.

The first run builds the image, which takes a minute or two. On first use Claude asks you to log in; the login is kept for next time.

Inside the container, `make check` works the same as on your machine, and the Stop hook runs it the same way.

## What it isolates

- Only the project folder is mounted, read-write at `/workspace`; the rest of your computer isn't visible.
- Secret files in the project folder (`.env` and its variants) are masked with empty files.
- The root filesystem is read-only, and the container runs without Linux capabilities or new privileges.

The exact settings are in `scripts/run-claude.sh` and `Containerfile`.

## Common tasks

Update Claude Code (rebuilds the image):

```sh
podman build --pull --no-cache -t agent-ready-claude .
```

Pin a version:

```sh
podman build --build-arg CLAUDE_CODE_VERSION=2.1.335 -t agent-ready-claude .
```

Reset login and saved settings: `podman volume rm claude-home`.

Reset installed dependencies: `podman volume ls`, remove the two volumes named after your project folder, then run `make container-install` again.

Check the isolation. In a Claude Code session, ask it to run `ls ~` and `cat /workspace/.env`. You should see only the container's home and an empty `.env`.

## Limits

- **Network is not restricted.** Claude can reach the internet from the container. Isolation covers files, not traffic.
- **The project folder is writable.** Claude can change or delete anything in it. Commit before long sessions.
- **Your git credentials aren't available.** `~/.ssh` and your host git config aren't mounted, so push and sign commits from outside the container.
