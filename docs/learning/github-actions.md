# GitHub Actions and delivery

D3 turns CI into a delivery pipeline (ADR 0014). This page grows with it:
- **Part 1, the pipeline (this PR):** one workflow, `.github/workflows/pipeline.yml`, that tests a commit, builds its images, scans and tests those exact images, and only then tags them.
- **Part 2, the deploy (next PR):** `deploy-staging`, which puts the tagged digests on the VM over Tailscale and rolls back a deploy that fails its health check. Then your piece, the `promote-demo` job, with a step-by-step guide.

## 1. What problem does it solve?
Before D3 there were three workflows, and nothing linked them:
- **`release.yml` didn't wait for the tests.** It ran on every push to `main` at the same time as `ci.yml` and `e2e.yml`. If a test failed, the images were published anyway, and `edge` pointed at a broken build.
- **The scanned image wasn't the published one.** `release.yml` built an amd64 image, scanned it, then built amd64 and arm64 again and pushed those. The VM runs arm64, which was never scanned. A base image that moved between the two builds would also go unnoticed.
- **The e2e tests used their own images.** `e2e.yml` built the images again from the Dockerfiles, so a green e2e run said nothing for certain about the images in GHCR.
- **Actions were pinned by tag** (`actions/checkout@v7`), and `packages: write` applied to every job of `release.yml`. A tag can be moved to other code: `trivy-action`'s tags were hijacked in March 2026. Code from a moved tag would have run with write access to our packages.

Security review finding RW-08 (#102) put it in one line: publish only the exact images that were tested and scanned.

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

**Pull requests** run the tests, build both images without pushing, scan the amd64 build locally, and run e2e on images built on the runner. They never push or tag. A pull request from a fork gets a read-only token anyway.

**Concurrency.** On a pull request, a newer push cancels the older run. On `main` and tags a run is never cancelled halfway, so a tag is never left half-applied.

## 3. How is it deployed?
It's GitHub's own service: the file in `.github/workflows/` is the deployment. Changes to it run on the pull request that makes them (with no push), and a merge to `main` runs the whole thing.

Until `deploy-staging` arrives, the VM is updated by hand ([runbook](../deploy/d1-first-deploy.md#updating-the-demo-by-hand-until-d3)). Take the digests from the run's **Summary** (the *Published images* table) instead of running `docker buildx imagetools inspect`.

## 4. How do you diagnose it when it fails?
| Symptom | Where to look |
|---|---|
| `images` fails at *Scan amd64* or *Scan arm64* | The Trivy table in the log names the package and the fixed version. Usually the base image needs an update (Dependabot's docker group) or, as on 2026-12-09, a package patched in the Dockerfile. |
| `e2e` fails | Download the `playwright-report` artifact and open `index.html`. The *Container logs* step shows the API's startup (a migration error shows up there). |
| `e2e` can't pull the image | Check that the packages are still public (GitHub profile → Packages → Package settings). |
| `publish` fails with *points at …, not the tested …* | Something else wrote that tag at the same moment. Rerun the job. If it happens again, stop and look: nothing else should push these tags. |
| Nothing runs after a failure | Expected. `needs:` skips every later job, which is what stops an untested image from being tagged. |

**A practised failure** (try it on a throwaway branch and a draft PR): break a frontend test, push, and see `images`, `e2e` and `publish` show as *skipped*. On `main` the same failure would leave `edge` where it was.

## 5. What are the trade-offs?
- **Pipeline order versus speed.** The images wait for the tests, so a run takes longer than when they ran side by side. Building in parallel and tagging later would be faster but more complicated; the order is easier to reason about.
- **One workflow versus `workflow_run`.** `workflow_run` could have chained the old workflows, but on a public repository it runs with the base repository's secrets and can be triggered from forks (ADR 0014).
- **e2e on amd64 only.** GitHub's runners are amd64. arm64 is scanned, and the VM's own health check (Part 2) is its first run. Native arm64 runners (`ubuntu-24.04-arm`, free for public repositories) could run e2e on arm64 too, if an arm64-only bug ever slips through.
- **Untagged digests pile up** in GHCR. They're free for public packages. A cleanup job (GitHub's `delete-package-versions` action, keeping the last N) can come later if the list gets in the way.
- **Pinning costs some reading.** A SHA says nothing on its own, hence the version comment, and Dependabot PRs have to be read rather than merged blindly.
