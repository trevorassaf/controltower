---
name: deploy
description: >-
  Deploys the Control Tower Next.js website to the GCP Compute Engine VM
  (controltower-vm) via Docker Compose and verifies the live HTTP response.
  Use this skill when the user asks to deploy, redeploy, ship, or publish
  changes to the Control Tower website.
---

# Deploy Control Tower

Use this runbook to ship updates from the `controltower` repository to the live
GCP Compute Engine VM (`controltower-vm` in project `noted-cortex-235605`, zone
`us-west1-b`).

## Steps

1. **Check local repo state and verify the build**
   - Run `git status -sb` in the repository root.
   - If there are uncommitted changes, confirm with the user whether to commit
     and push them before deploying (the VM pulls from GitHub `origin/main`).
   - Run `npm run lint && npm run build` locally to catch TypeScript, lint, or
     Next.js build errors before deploying.

2. **Push latest commits to GitHub**
   - Ensure the local `main` branch is pushed to `origin/main`:
     ```bash
     git push origin main
     ```

3. **Run the deploy script**
   - Execute [deploy.sh](./scripts/deploy.sh) from the repository root:
     ```bash
     bash .agents/skills/deploy/scripts/deploy.sh
     ```
   - The script automatically:
     - Locates `gcloud` (including `~/.local/share/google-cloud-sdk/bin/gcloud`).
     - Connects to `controltower-vm` over SSH, pulls the latest `main`, and
       rebuilds/restarts the `controltower` container via `docker compose`.
     - Looks up the VM's current external IP (handles ephemeral IP changes).
     - Verifies the live site returns HTTP `200`.

4. **Report the result**
   - Confirm the deployed commit SHA (`git rev-parse --short HEAD`), container
     status, and live URL (`http://<EXTERNAL_IP>`).

## Configuration Overrides

Environment variables supported by [deploy.sh](./scripts/deploy.sh):

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GCP_PROJECT` | `noted-cortex-235605` | GCP project ID |
| `GCP_ZONE` | `us-west1-b` | Compute Engine zone |
| `GCP_VM` | `controltower-vm` | VM instance name |
| `REMOTE_DIR` | `~/controltower` | Repo path on the VM |
| `HEALTH_PATH` | `/` | HTTP path checked after deploy |

## Troubleshooting

- **Inspect container logs on the VM:**
  ```bash
  gcloud compute ssh controltower-vm --project=noted-cortex-235605 --zone=us-west1-b \
    --command="cd ~/controltower && sudo docker compose logs --tail=100"
  ```
- **Check VM status and external IP:**
  ```bash
  gcloud compute instances describe controltower-vm \
    --project=noted-cortex-235605 --zone=us-west1-b \
    --format="value(status,networkInterfaces[0].accessConfigs[0].natIP)"
  ```
- **Check firewall rule:** Ensure `allow-http-https` allows `tcp:80,tcp:443` for
  target tags `http-server,https-server`.
