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

## How it's configured

| Piece | Setting | Why |
| --- | --- | --- |
| Image | `node:22-slim` plus `git`, `jq`, `make`, `python3`, `ripgrep` and Claude Code (`Containerfile`) | Claude plus the toolchain `make check` needs |
| User | Non-root `node` (uid 1000), mapped to your user with `--userns=keep-id:uid=1000,gid=1000` | Files Claude creates in your project belong to you |
| Project folder | Mounted read-write at `/workspace` | The only host folder the container can see |
| Dependencies | `backend/.venv` and `frontend/node_modules` are per-project named volumes | An environment built on your machine doesn't work in the Linux container, and the reverse |
| Secret files | `.env`, `.env.local`, `.env.production` and `.dev.vars` are masked with empty files | Claude can't read secrets sitting in the project folder |
| Home folder | A named volume, `claude-home`, mounted at `/home/node` | Keeps your login and settings without touching your real home folder |
| Filesystem | `--read-only`, with a writable `/tmp` | The container can't modify itself |
| Privileges | `--cap-drop=all` and `--security-opt no-new-privileges` | No extra Linux capabilities |
| Lifetime | `--rm` | The container is deleted when you exit; only the project folder and the volumes persist |
| Updates | Auto-update is off | Update by rebuilding the image |
| Safety check | The script refuses to mount `/` or your home folder | Guards against mounting too much by accident |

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
- **Not tested here.** The container setup was written without access to a container runtime. Build it once and run the isolation check before relying on it.
