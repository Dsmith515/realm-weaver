# GitHub Actions and delivery

D3 turns CI into a delivery pipeline (ADR 0014). This page grows with it:
- **Part 1, the pipeline (#124):** one workflow, `.github/workflows/pipeline.yml`, that tests a commit, builds its images, scans and tests those exact images, and only then tags them.
- **Part 2, the deploy:** `deploy-staging`, which puts the tagged digests on the VM over Tailscale and rolls back a deploy that doesn't come up ready.
- **Your piece:** `promote-demo`, which puts staging's release on the demo after your approval ([section 6](#6-your-piece-promote-demo)).

## 1. What problem does it solve?
Before D3 there were three workflows, and nothing linked them:
- **`release.yml` didn't wait for the tests.** It ran on every push to `main` at the same time as `ci.yml` and `e2e.yml`. If a test failed, the images were published anyway, and `edge` pointed at a broken build.
- **The scanned image wasn't the published one.** `release.yml` built an amd64 image, scanned it, then built amd64 and arm64 again and pushed those. The VM runs arm64, which was never scanned. A base image that moved between the two builds would also go unnoticed.
- **The e2e tests used their own images.** `e2e.yml` built the images again from the Dockerfiles, so a green e2e run said nothing for certain about the images in GHCR.
- **Actions were pinned by tag** (`actions/checkout@v7`), and `packages: write` applied to every job of `release.yml`. A tag can be moved to other code: `trivy-action`'s tags were hijacked in March 2026. Code from a moved tag would have run with write access to our packages.

Security review finding RW-08 (#102) put it in one line: publish only the exact images that were tested and scanned.

And after publishing, a person did the deploy ([the D1 runbook](../deploy/d1-first-deploy.md#updating-the-demo-by-hand)): edit the digests by hand, run `up`, watch it, and put the old digests back if it went wrong. That's slow, easy to get subtly wrong (a digest pasted into the wrong line), and the rollback was only as good as the memory of whoever was doing it.

## 2. How is it implemented here?
One workflow, four stages. `needs:` makes each stage wait for the one before it, and a failure stops everything after it.

```
backend ─┐
         ├─> images (api, web) ─> e2e ─> publish
frontend ┘
```

| Job | What it does | Permissions |
|---|---|---|
| `backend`, `frontend` | The tests, lint, the OpenAPI check and the npm audit, as before. | `contents: read` |
| `images` (one leg per image) | Builds the image **once** for amd64 and arm64, pushes it **by digest, with no tag**, and scans both platforms of that digest with Trivy. It records the digest and its future tags in a small artifact, `image-<name>`. | `packages: write` |
| `e2e` | Starts the stack from those digests (`REALMWEAVER_API_IMAGE` and `REALMWEAVER_WEB_IMAGE`, which `docker-compose.yml` already reads) and runs Playwright. | `packages: read` |
| `publish` | Tags each digest (`edge` and `sha-*`, or the version tags), checks that every tag points at the tested digest, and lists the digests in the run summary. | `packages: write` |

**Why push before the tests are over?** The e2e job runs on another machine, so the image has to travel there. GHCR is the simplest way to send it. Pushed by digest with no tag, it can't be pulled by name: `docker pull …:edge` still gets the previous good build. If e2e fails, the digest stays in GHCR untagged and is never deployed. (Some untagged digests already exist: every multi-arch push leaves the per-platform manifests and attestations untagged.)

**Why tagging can't change the image.** A digest is the hash of the image's manifest. `docker buildx imagetools create --tag … <name>@<digest>`, with a single source that's an image index, makes a carbon copy: the same manifest under new names. The publish job checks this anyway, by reading each tag back and comparing digests.

**Pinning by SHA.** Every action is pinned to a full commit, with the version in a comment:
```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
```
A commit can't be moved, a tag can. Dependabot's `github-actions` updates already understand this form: they bump the SHA and the comment together. To find a version's commit yourself: `gh api repos/actions/checkout/commits/v7.0.1 -q .sha`.

**Least privilege.** The workflow's default is `contents: read`. A job that needs more asks for it itself (`permissions:` on the job), so only `images` and `publish` can write packages.

**Pull requests** run the tests, build both images without pushing, scan the amd64 and arm64 builds locally, and run e2e on images built on the runner. They never push or tag. A pull request from a fork gets a read-only token anyway.

**Concurrency.** On a pull request, a newer push cancels the older run. On `main` and tags a run is never cancelled halfway, so a tag is never left half-applied.

### Part 2: the deploy
```
publish ─> deploy-staging ──(uses)──> deploy.yml ──(Tailscale SSH)──> deploy.sh on the VM
promote-demo (yours) ────────(uses)──> deploy.yml
```

**One reusable workflow, two callers.** `.github/workflows/deploy.yml` deploys *a commit and its two digests* to *one environment*. It has `on: workflow_call` (so `pipeline.yml` and `promote-demo.yml` can call it like a function, with `uses:` and `with:`) and `on: workflow_dispatch` (so you can run it from the Actions tab). Writing it once means staging and the demo are deployed by the same steps, so staging really rehearses the demo's deploy.

**GitHub environments decide who may deploy.** The job says `environment: staging` or `environment: demo`. An environment is a named target in the repository's settings with its own rules and variables:
- `staging` accepts runs from `main` only.
- `demo` also needs your approval: the run waits, with a **Review deployments** button, until you approve.
- Each holds `TS_OAUTH_CLIENT_ID` and `TS_AUDIENCE`, read as `vars.…`.

**Getting onto the tailnet without a secret** (workload identity federation, often called OIDC):
1. The job has `id-token: write`, so it can ask GitHub for a signed token. The token says who's asking: `sub: repo:Dsmith515@7904217/realm-weaver@1454394946:environment:staging`. The numbers are the account's and the repository's IDs: this repository uses GitHub's *immutable* subjects, so a repository deleted and recreated under the same name wouldn't match.
2. The Tailscale action sends that token to Tailscale with the client ID.
3. Tailscale checks the signature and the subject against the trust credential you made, then hands back a short-lived key for one **ephemeral** node tagged `tag:ci`. The node disappears soon after the job.

Nothing is stored that could leak. A pull request's job can't get onto the tailnet: it has no `staging` or `demo` environment, so its token's subject matches no credential.

**`tag:ci` can do one thing:** reach port 22 on `tag:server` and log in as `deploy` (the Tailscale policy, with a test that it can't reach the web ports). `tailscale ssh` checks the VM's host key against the one Tailscale's coordination server publishes, so there's no `known_hosts` file to maintain.

**The script travels with the release.** The job checks out the release's own commit, then streams `deploy/scripts/deploy.sh` and that commit's compose file to the VM through SSH's standard input (`tar … | tailscale ssh … 'tar -x …; bash deploy.sh …'`). So the demo always gets the compose file its images were tested with, even when `main` has moved on. The VM keeps a pinned copy of each environment's file (`/srv/realm-weaver/<env>/compose.yml`).

**`deploy.sh`, the rollback.** On the VM, as `deploy`:
1. It checks every argument's shape (a 40-character commit, `…/realm-weaver-api@sha256:` + 64 hex). They end up in commands and files.
2. It takes the environment's lock. The nightly reset takes the same one, so the two never overlap.
3. It saves `compose.yml` and `<env>.env` as `*.previous`, and counts the applied EF migrations across every module's `__ef_migrations_history` table.
4. It installs the new compose file and digests, then runs `up -d --wait` and asks the API for `/health/ready`. That check includes the database, which the compose health check (`/health/live`) doesn't.
5. On success, it writes `deployed.env` (the commit and digests) and exits 0.
6. On failure, it prints `ps` and the API's last log lines, then puts the `*.previous` files back. If the migration count changed, it runs `down -v` first: the old release can't run on a newer schema, and the data is disposable. Then it starts the old release with its own full timeout. It exits 10 (rolled back, and the previous release is ready) or 11 (the rollback failed too). If another deploy or the nightly reset holds the lock for 10 minutes, it exits 12 without changing anything. The codes are unusual on purpose: a drill passes only on 10, so a stray `exit 1` from some other failure can't count as a verified rollback.

**What runs where, readable by anyone.** After a successful deploy, the job moves a GHCR tag named after the environment to the deployed digests: `realm-weaver-api:staging`, `realm-weaver-api:demo`. That's how `promote-demo` finds "the staging digest", and the image's `org.opencontainers.image.revision` label says which commit it was built from.

**Rehearsals are built in.** *drill-fail* on the Deploy workflow deploys normally, then acts as if the readiness check failed, so the rollback runs for real. *drill-failing-test* on the Pipeline workflow fails the backend job on purpose. Both are in the [D3 runbook](../deploy/README.md#the-d3-drills-the-launch-checklists-item).

## 3. How is it deployed?
It's GitHub's own service: the file in `.github/workflows/` is the deployment. Changes to it run on the pull request that makes them (with no push), and a merge to `main` runs the whole thing.

The deploy needs a one-time setup outside the repository: the Tailscale tag, policy and trust credentials, the two GitHub environments, and the pinned compose files on the VM. It's in the [D3 runbook](../deploy/README.md#setting-up-d3). After that, every merge to `main` deploys staging by itself. If GitHub Actions or Tailscale is down, `deploy.sh` runs the same way by hand on the VM ([D1 runbook](../deploy/d1-first-deploy.md#updating-the-demo-by-hand)).

## 4. How do you diagnose it when it fails?
| Symptom | Where to look |
|---|---|
| `images` fails at *Scan amd64* or *Scan arm64* | The Trivy table in the log names the package and the fixed version. Usually the base image needs an update (Dependabot's docker group) or, as on 2026-12-09, a package patched in the Dockerfile. If only arm64 fails, Alpine may have published the fix for amd64 first (2026-12-17): wait for the arm64 package, then re-run the job. CI builds the final stage without its cache (`no-cache-filters`), so a re-run picks up new packages. |
| `e2e` fails | Download the `playwright-report` artifact and open `index.html`. The *Container logs* step shows the API's startup (a migration error shows up there). |
| `e2e` can't pull the image | Check that the packages are still public (GitHub profile → Packages → Package settings). |
| `publish` fails with *points at …, not the tested …* | Something else wrote that tag at the same moment. Rerun the job. If it happens again, stop and look: nothing else should push these tags. |
| Nothing runs after a failure | Expected. `needs:` skips every later job, which is what stops an untested image from being tagged. |
| *Join the tailnet* fails | The environment's two variables are missing or swapped, or the trust credential's subject doesn't match the token's exactly. *token exchange failed with status 403* means the subject: check it includes the IDs (`gh api repos/<owner>/<repo>/actions/oidc/customization/sub`). The Tailscale admin console's **Logs** show refused logins. |
| *Deploy* says "rolled back" (exit 10) | The release didn't come up ready. The log shows `ps` and the API's last 40 lines from before the rollback. The environment runs the previous release, and `deployed.env` still names it. |
| *Deploy* says the rollback failed (exit 11) | The environment is down: the [recovery checklist](../deploy/README.md#recovery-checklist). |
| *Deploy* says another deploy or reset held the lock (exit 12) | Nothing changed. The nightly reset (09:00 UTC) or a deploy by hand was running; run the deploy again once it's done. |
| A deploy waits and never starts | It's waiting for approval (the demo), or for another deploy of the same environment (`concurrency: deploy-<env>`). |

**Practised failures:** the two drills in the [D3 runbook](../deploy/README.md#the-d3-drills-the-launch-checklists-item). The first fails a test and checks that nothing after it runs. The second deploys, fails on purpose and checks that the old release comes back.

## 5. What are the trade-offs?
- **Pipeline order versus speed.** The images wait for the tests, so a run takes longer than when they ran side by side. Building in parallel and tagging later would be faster but more complicated; the order is easier to reason about.
- **One workflow versus `workflow_run`.** `workflow_run` could have chained the old workflows, but on a public repository it runs with the base repository's secrets and can be triggered from forks (ADR 0014).
- **e2e on amd64 only.** GitHub's runners are amd64. arm64 is scanned, and the VM's own health check (Part 2) is its first run. Native arm64 runners (`ubuntu-24.04-arm`, free for public repositories) could run e2e on arm64 too, if an arm64-only bug ever slips through.
- **Untagged digests pile up** in GHCR. They're free for public packages. A cleanup job (GitHub's `delete-package-versions` action, keeping the last N) can come later if the list gets in the way.
- **Pinning costs some reading.** A SHA says nothing on its own, hence the version comment, and Dependabot PRs have to be read rather than merged blindly.
- **SSH from CI versus a pull agent.** The pipeline pushes to the VM over SSH. The alternative is an agent on the VM that pulls new releases (Watchtower, or a timer comparing digests). That needs no inbound access at all, but it reports back poorly and doesn't fit approvals. Tailscale makes the push safe enough: no open port, a tag that reaches only SSH, and no stored secret.
- **`deploy` is root-equivalent** (it's in the `docker` group, D1 runbook step 5). So the protection is in who can become `tag:ci`: only jobs in the `staging` and `demo` environments, which only `main` can use. Anyone who can push to `main` can deploy, which on this repository means the maintainer.
- **Rollback on a migration resets the data.** Fine while staging and the demo are disposable (AGENTS.md). A service with data to keep needs migrations that the old release can still run on ("expand, then contract"), and a rollback that never drops the database.
- **Old images pile up on the VM.** Every deploy pulls new images and keeps the old ones, which the rollback needs. `docker image prune -a` by hand when the disk fills; an automatic clean-up can come with D4.

## 6. Your piece: `promote-demo`
You'll write `.github/workflows/promote-demo.yml`: a workflow you run from the Actions tab that puts **the release staging runs** on the demo, after your approval. It's short, because the deploy itself is `deploy.yml`'s job. What you practise is the part every delivery pipeline has: finding exactly which build to promote, passing it between jobs, and calling a reusable workflow with the least permissions.

**Before you start:**
- The D3 setup and the first deploy to staging are done ([runbook](../deploy/README.md#setting-up-d3)), so `ghcr.io/dsmith515/realm-weaver-api:staging` exists.
- You're on a new branch from `main`.

Read `.github/workflows/deploy.yml` once; you'll call it.

### Step 1: the trigger and the default permissions
Create `.github/workflows/promote-demo.yml`:
```yaml
name: Promote to demo

# Puts the release staging runs (the :staging tags in GHCR) on the demo, after the maintainer's approval
# in the demo environment. Run it from Actions → Promote to demo → Run workflow.
on:
  workflow_dispatch:

permissions:
  contents: read
```
`workflow_dispatch` with no inputs: there's nothing to choose, because the release is whatever staging runs. Taking a digest as an input would let a typo, or an untested build, reach the demo. The default `contents: read` is the least any job gets; a job that needs more asks for it itself.

### Step 2: a job that finds staging's release
Add a `jobs:` section with a first job, `find`. It runs on `ubuntu-latest` with a `timeout-minutes` of 5. It reads the `:staging` tags and outputs three values: `commit`, `api-image` and `web-image`.

What it has to do, in a `run:` step with an `id` (say `release`):
1. Build the image names. GHCR names must be lowercase, like in `pipeline.yml`:
   ```bash
   base="ghcr.io/${OWNER,,}/realm-weaver"   # with env: OWNER: ${{ github.repository_owner }}
   ```
2. Read each tag's digest. The images are public, so no login is needed:
   ```bash
   api_digest="$(docker buildx imagetools inspect "$base-api:staging" --format '{{json .Manifest}}' | jq -r .digest)"
   ```
   Then the same for `web`.
3. Read the commit each image was built from, out of its labels. Use the digest, not the tag, so you read the same image you'll deploy:
   ```bash
   api_commit="$(docker buildx imagetools inspect "$base-api@$api_digest" --format '{{json .Image}}' \
     | jq -r '."linux/arm64".config.Labels."org.opencontainers.image.revision"')"
   ```
4. **Refuse a mismatch.** If the two commits differ (or either is empty or `null`), print `::error::` with both values and `exit 1`. Staging should always run an API and a web image from the same commit; if it doesn't, nothing should be promoted.
5. Write the outputs:
   ```bash
   echo "commit=$api_commit" >> "$GITHUB_OUTPUT"
   echo "api-image=$base-api@$api_digest" >> "$GITHUB_OUTPUT"
   ```
   Then the same for `web-image`.

Then declare the job's `outputs:`, so the next job can read them, for example `commit: ${{ steps.release.outputs.commit }}`.

Two rules from the rest of the repository apply here:
- **No `${{ }}` inside `run:` scripts.** Pass values in through `env:`, as `deploy.yml` does, so a value can never become shell code.
- **Write a summary.** Add a few lines to `$GITHUB_STEP_SUMMARY` (the commit and both images), so the approval screen's run page shows what you're approving.

### Step 3: a job that calls `deploy.yml`
Add a second job, `promote`, which:
- `needs: find`;
- `uses: ./.github/workflows/deploy.yml`;
- passes `with:` `environment: demo`, and `commit`, `api-image` and `web-image` from `needs.find.outputs`.

A job that calls a reusable workflow can't have `runs-on` or `steps`, and **its `permissions:` are the most the called workflow can have.** Give it exactly what `deploy.yml`'s job asks for: `contents: read`, `id-token: write` and `packages: write`. Leave one out and the run fails with an error naming it. That's worth trying once on purpose.

You don't need `concurrency` or an approval step here: `deploy.yml` serialises deploys per environment, and the `demo` environment's required reviewer is the approval.

### Step 4: check it before pushing
- Lint it: `docker run --rm -v "$(pwd -W)":/repo -w /repo rhysd/actionlint:latest` (Git Bash; it should print nothing).
- Every `uses:` of an action is pinned to a commit SHA with the version in a comment. A local `./.github/workflows/...` path needs no pin.

### Step 5: run it
A `workflow_dispatch` workflow appears in the Actions tab only once it's on `main`. So open a PR, let it be reviewed, merge it, then go to **Actions → Promote to demo → Run workflow**.

### Acceptance criteria
- [ ] The run stops at **Waiting for review** on the `demo` environment until you approve it.
- [ ] The `find` job's summary shows staging's commit and both digests, and they match `/srv/realm-weaver/staging/deployed.env`.
- [ ] After approval, *Deploy (demo)* is green, and `/srv/realm-weaver/demo/deployed.env` names the same commit and digests as staging's.
- [ ] `ghcr.io/dsmith515/realm-weaver-api:demo` now has the same digest as `:staging` (`docker buildx imagetools inspect …`).
- [ ] The demo works in the browser: the banner, a new Wanderer and a Quick Weave.
- [ ] Rejecting the review instead leaves the demo untouched.
- [ ] actionlint is clean, there's no `${{ }}` inside a `run:` script, and the workflow's default permissions are `contents: read`.
- [ ] **Stretch:** a promotion that would change nothing (`:demo` already equals `:staging`) stops in `find` with a notice instead of asking for approval.

When you're done, ask Claude for a review. Claude reviews like a senior engineer and leaves the changes to you.
