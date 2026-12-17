# D1: the first manual deploy

This is the step-by-step runbook for putting Realm Weaver on the Oracle VM by hand, before anything is automated (ADR 0014). Doing it by hand first means you'll understand what D3's pipeline and D4's Terraform do later.

**Who does what.** Creating accounts, entering a card and every click in a cloud console are yours. Each step ends with a **check** that proves it worked. Do them in order: later steps assume earlier checks passed. The Linux and networking concepts are explained in [`docs/learning/linux-ssh-networking.md`](../learning/linux-ssh-networking.md), and the compose files in [`docs/learning/docker-compose.md`](../learning/docker-compose.md).

**The names used below.** Change them if you like, but keep them consistent:

| Thing | Name |
|---|---|
| The VM's Tailscale name | `realm-weaver-vm` |
| The admin user (Oracle's default) | `ubuntu` |
| The user that runs the containers | `deploy` |
| Files on the VM | `/srv/realm-weaver/` (`repo/`, `demo/`, `staging/`, `backups/`) |
| Images | `ghcr.io/dsmith515/realm-weaver-api` and `-web` (GHCR names are lowercase) |
| Loopback ports | demo web `8081`, staging web `8082` |

> **Before you start:** reread the [cost guardrails](README.md#cost-guardrails). The Oracle account is on Pay As You Go under quotas (step 2.4); never change the quota policy without the maintainer. If a page asks for anything that costs money, stop and check.

## 1. Cloudflare: take over the domain's DNS
1. Create a free account at `dash.cloudflare.com`. Choose **Add a domain**, enter `realmweavernexus.com`, and pick the **Free** plan.
2. Review the DNS records Cloudflare imported. Delete the registrar's parking records (usually an `A` record on `@` and a `CNAME` on `www`); the tunnel adds the real ones in step 7.
3. At your registrar: if DNSSEC is on, turn it off first. Then replace the nameservers with the two Cloudflare showed you.
4. Under **SSL/TLS → Edge Certificates**, turn on **Always Use HTTPS**.

**Check:** Cloudflare emails you that the domain is active (minutes to a day), and in PowerShell `Resolve-DnsName realmweavernexus.com -Type NS` lists two `*.ns.cloudflare.com` servers.

## 2. Oracle: the account and the VM
1. Recheck the Always Free terms at `oracle.com/cloud/free` (A1 shape size, storage). Note what you found in ADR 0014's context if it differs.
2. Sign up. The card is for identity checks only. **Pick the home region carefully:** it can't be changed, and Always Free A1 instances exist only there. A region near you with a good A1 record is best; if creating the VM later fails with *Out of capacity*, try another availability domain in the same region or try again at a quieter hour.
3. **Billing → Budgets:** create a budget of $1 with an alert to your email at 1%. It's only an alarm (a budget alert is not a spending limit), but it tells you at once if something started costing money.
4. **Quotas: make paid usage impossible to create.** The account is on Pay As You Go (ADR 0014, 2026-12-05 amendment), so this is the real limit; the budget is only the alarm.
   1. **Governance & Administration → Quota policies → Create quota** (or type *Quota policies* in the console search bar). Name `realm-weaver-free-only`, description `Allow only Always Free A1 and storage`, compartment: the **root** (tenancy) compartment.
   2. Paste the statements below. Within a policy, a later statement overrides an earlier one for the same resource, so each `set` reopens just one thing the `zero` above it closed. A1 and block storage quotas count **per availability domain**, and Compute also has a **regional** A1 quota; both must be set, or the regional one stays at zero and every launch fails with *standard-a1-core-regional-count exceeded*. The regional lines cap A1 at 2/12 across the whole region. Block storage has no regional quota, so before the VM exists each AD gets 66 GB (3 × 66 ≤ 200):
      ```
      zero compute-core quotas in tenancy
      set compute-core quota standard-a1-core-count to 2 in tenancy where request.region = 'us-chicago-1'
      set compute-core quota standard-a1-core-regional-count to 2 in tenancy where request.region = 'us-chicago-1'
      zero compute-memory quotas in tenancy
      set compute-memory quota standard-a1-memory-count to 12 in tenancy where request.region = 'us-chicago-1'
      set compute-memory quota standard-a1-memory-regional-count to 12 in tenancy where request.region = 'us-chicago-1'
      zero block-storage quotas in tenancy
      set block-storage quota total-storage-gb to 66 in tenancy where request.region = 'us-chicago-1'
      zero database quotas in tenancy
      zero load-balancer quotas in tenancy
      zero container-engine quotas in tenancy
      zero object-storage quotas in tenancy
      set object-storage quota storage-bytes to 1073741824 in tenancy where request.region = 'us-chicago-1'
      ```
      Every allowance is conditioned on `us-chicago-1`, the home region: Always Free covers only the home region, and a Pay As You Go account can subscribe to others, where the same resources would be billed. Object Storage gets 1 GiB (1073741824 bytes), enough for D4's Terraform state (a few KB) and far below the free allowance; backups go to R2. Block volume backups are zeroed with the rest of `block-storage`.
   3. **Create.** It can take up to 10 minutes to apply.
   4. Leave block storage at 66 GB per availability domain once the VM exists: the boot volume (about 47 GB) fits, and the total can never pass the free 200 GB. Pinning 200 GB to the VM's AD with a `where request.ad = ...` condition was tried for the VM's AD (AD-1), and Oracle rejected both `us-chicago-1-ad-1` and `us-chicago-1-ad-2` as AD names (the full name with its tenancy prefix is untested); revisit only if the VM ever needs a larger volume.
   5. **Billing → Budgets →** your $1 budget **→ Budget alert rules → Create budget alert rule:** *Forecast spend*, *Percentage of budget*, 100, your email. (A forecast needs about three days of usage before it can fire.)

   **Check:** **Governance & Administration → Limits, Quotas and Usage**, service *Compute*, each AD in turn: the A1 core and memory rows show 2 and 12 available, and another shape (for example `Standard.E5` cores) shows 0. Block storage shows 66 GB per AD.
5. **Networking → Virtual cloud networks → Start VCN Wizard → Create VCN with Internet Connectivity.** Name it `realm-weaver-vcn`; keep the defaults.
6. On your PC, make an SSH key for this VM:
   ```powershell
   ssh-keygen -t ed25519 -C "realm-weaver-vm" -f $HOME\.ssh\realm-weaver
   ```
7. **Compute → Instances → Create instance:**
   - Name `realm-weaver-vm`.
   - **Image:** Canonical Ubuntu 24.04. **Shape:** Ampere `VM.Standard.A1.Flex`, with the OCPUs and memory the free allowance allows (2 OCPU and 12 GB at the time of writing). The console marks Always Free shapes with a label; if it doesn't show one, stop.
   - **Networking:** the public subnet of `realm-weaver-vcn`, with a public IPv4 address. It's needed only until Tailscale works (step 4).
   - **SSH keys:** paste the contents of `$HOME\.ssh\realm-weaver.pub`.
   - **Boot volume:** the default size (about 50 GB) is fine; Always Free covers 200 GB in total.
8. Note the instance's public IP address.

**If every availability domain says *Out of capacity*** (common for free A1 in busy regions), let a script retry for you: [`deploy/oracle/create-vm-retry.sh`](../../deploy/oracle/create-vm-retry.sh). Upload it and your **public** key (`realm-weaver.pub`) to **Cloud Shell** (the `>_` icon in the console, where the `oci` CLI is already signed in), run `bash create-vm-retry.sh check` to see what it found, then `bash create-vm-retry.sh`. It tries 2/12 and then 1/6 in each AD every minute, stops at the first success or at any unexpected error, and is safe to rerun after Cloud Shell disconnects (about 20 idle minutes): only one copy runs at a time, and before every attempt it checks whether the VM exists, so it also stops if you create the VM in the console meanwhile. The account is on Pay As You Go, so capacity usually comes sooner; the quotas from step 2.4 keep the script's attempts inside the free allowance.

**Check:** the instance shows *Running*, and the shape shows the *Always Free-eligible* label. A day later, **Billing → Cost Analysis** shows $0.00.

## 3. SSH and Linux basics
1. Log in from your PC:
   ```powershell
   ssh -i $HOME\.ssh\realm-weaver ubuntu@<public-ip>
   ```
2. Update everything and reboot:
   ```bash
   sudo apt update && sudo apt full-upgrade -y && sudo reboot
   ```
3. Give `ubuntu` a password. It's used only by Oracle's serial console (**Instance → Console connection**), your way back in if networking breaks; SSH never accepts passwords.
   ```bash
   sudo passwd ubuntu
   ```
   Keep it in your password manager.
4. Lock SSH to keys only. Ubuntu's cloud image already does most of this; writing it down makes it explicit:
   ```bash
   sudo tee /etc/ssh/sshd_config.d/10-realm-weaver.conf >/dev/null <<'EOF'
   PasswordAuthentication no
   KbdInteractiveAuthentication no
   PermitRootLogin no
   EOF
   sudo sshd -t && sudo systemctl reload ssh
   ```
   `sshd -t` checks the config before the reload, so a typo can't lock you out. Keep this session open and test a new login in a second window before you close it.
5. Create the user that runs the containers. It has no password and no sudo:
   ```bash
   sudo adduser --disabled-password --gecos "" deploy
   ```
6. Install security updates automatically, rebooting at 04:00 UTC when one needs it (the containers restart on their own):
   ```bash
   sudo apt install -y unattended-upgrades
   sudo dpkg-reconfigure -plow unattended-upgrades     # answer Yes
   sudo tee /etc/apt/apt.conf.d/52realm-weaver-reboot >/dev/null <<'EOF'
   Unattended-Upgrade::Automatic-Reboot "true";
   Unattended-Upgrade::Automatic-Reboot-Time "04:00";
   EOF
   ```

**Check:** `ssh -o PasswordAuthentication=yes -o PubkeyAuthentication=no ubuntu@<public-ip>` is refused with `Permission denied (publickey)`, and `sudo unattended-upgrade --dry-run --debug` runs without errors.

## 4. Tailscale: a private way in, then close port 22
1. Install Tailscale on your PC and sign in (the free Personal plan).
2. In the Tailscale admin console, **Access controls**, replace the policy file with this. It lets your own devices reach the VM, and lets Tailscale SSH log you in as `ubuntu` or `deploy` after a periodic browser check. D3 adds `tag:ci` rules for the deploy job.
   ```json
   {
     "tagOwners": {
       "tag:server": ["autogroup:admin"]
     },
     "grants": [
       { "src": ["autogroup:member"], "dst": ["*"], "ip": ["*"] }
     ],
     "ssh": [
       {
         "action": "check",
         "src": ["autogroup:member"],
         "dst": ["tag:server"],
         "users": ["ubuntu", "deploy"]
       }
     ]
   }
   ```
3. On the VM, install Tailscale and join it as a tagged server with Tailscale SSH on. Read the install script first if you like (`curl -fsSL https://tailscale.com/install.sh | less`):
   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up --ssh --advertise-tags=tag:server --hostname=realm-weaver-vm
   ```
   Open the URL it prints and approve the device. Tagged devices don't expire, so the VM stays on the tailnet.
4. From your PC, log in over Tailscale instead of the public IP:
   ```powershell
   ssh ubuntu@realm-weaver-vm
   ssh deploy@realm-weaver-vm
   ```
   Both should work (the first time, a browser tab asks you to confirm: that's the `check` action). **Don't continue until they do.**
5. Close port 22 on the public internet, in both places that open it:
   - **Oracle's security list:** Networking → `realm-weaver-vcn` → Security → the default security list → delete the ingress rule for TCP port 22 from `0.0.0.0/0`. Leave the ICMP rules.
   - **The VM's own firewall.** Oracle's Ubuntu image ships iptables rules that allow 22 and reject everything else. Remove only that rule, live and in the saved file:
     ```bash
     sudo iptables -D INPUT -p tcp -m state --state NEW -m tcp --dport 22 -j ACCEPT
     sudo sed -i '/--dport 22 -j ACCEPT/d' /etc/iptables/rules.v4
     ```
     Don't use `netfilter-persistent save` or `iptables-restore` here: they would save or wipe the rules Docker and Tailscale add at runtime.

**Check:** `ssh ubuntu@realm-weaver-vm` still works, and the public IP no longer answers on port 22:
```powershell
Test-NetConnection <public-ip> -Port 22    # TcpTestSucceeded : False
```
If you can't get in at all, use the serial console from step 3.3.

## 5. Docker
1. Install Docker Engine and the compose plugin from Docker's own repository (the Ubuntu package lags behind):
   ```bash
   sudo install -m 0755 -d /etc/apt/keyrings
   sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
   sudo chmod a+r /etc/apt/keyrings/docker.asc
   echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
     | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
   sudo apt update
   sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   ```
2. Rotate logs by default, as a safety net for any container that doesn't set its own limits:
   ```bash
   sudo tee /etc/docker/daemon.json >/dev/null <<'EOF'
   { "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
   EOF
   sudo systemctl restart docker
   ```
3. Let `deploy` use Docker. Membership of the `docker` group is as powerful as root, which is why `deploy` is a separate user with no password and is reachable only over Tailscale.
   ```bash
   sudo usermod -aG docker deploy
   ```
4. The images must be pullable without a login. On GitHub, open your profile → **Packages** → `realm-weaver-api` → **Package settings** → **Change visibility** → **Public**, and the same for `realm-weaver-web`. They're built from a public repository and hold no secrets.

**Check:** as `deploy`, an arm64 image pulls and runs:
```bash
docker run --rm hello-world
docker buildx imagetools inspect ghcr.io/dsmith515/realm-weaver-api:edge | grep 'linux/arm64'
```
The second command needs a main build from after this PR (images were amd64-only before).

## 6. Compose: the demo and staging projects
1. Make the folders and get the compose files:
   ```bash
   sudo mkdir -p /srv/realm-weaver/{demo,staging,backups}
   sudo chown -R deploy:deploy /srv/realm-weaver
   sudo -iu deploy
   git clone https://github.com/Dsmith515/realm-weaver.git /srv/realm-weaver/repo
   ```
2. Choose the release. Every push to main is tagged `sha-<short commit>`; use the same one for both images and write down their digests:
   ```bash
   docker buildx imagetools inspect ghcr.io/dsmith515/realm-weaver-api:sha-<short> | grep -m1 Digest
   docker buildx imagetools inspect ghcr.io/dsmith515/realm-weaver-web:sha-<short> | grep -m1 Digest
   ```
3. Write the demo's env file. It never goes in Git:
   ```bash
   cp /srv/realm-weaver/repo/deploy/demo.env.example /srv/realm-weaver/demo/demo.env
   chmod 600 /srv/realm-weaver/demo/demo.env
   openssl rand -hex 24          # the password
   nano /srv/realm-weaver/demo/demo.env
   ```
   Also save the password in your password manager.
4. Add two shortcuts for `deploy`, so every compose command names the right file and env file. Without `-f`, Compose looks for a compose file in the current folder and its parents, and in `/srv/realm-weaver/repo/deploy` it would find the repo's development `docker-compose.yml`. Ubuntu's `.bashrc` reads `~/.bash_aliases`:
   ```bash
   cat >> ~/.bash_aliases <<'EOF'
   alias demo='docker compose -f /srv/realm-weaver/repo/deploy/compose.demo.yml --env-file /srv/realm-weaver/demo/demo.env'
   alias staging='docker compose -f /srv/realm-weaver/repo/deploy/compose.staging.yml --env-file /srv/realm-weaver/staging/staging.env'
   EOF
   source ~/.bash_aliases
   ```
   From now on `demo ps` means the whole `docker compose -f … ps` command, from any folder. Aliases work only in your interactive shell; scripts such as the backup job spell commands out in full.
5. Start the demo:
   ```bash
   demo up -d --wait
   ```
6. Write staging's env file the same way (`staging.env.example`, a **different** password) and start it with `staging up -d --wait`.

**Check:**
```bash
demo ps                                  # every service (healthy)
staging ps                               # the same, plus the dashboard (running)
curl -s http://127.0.0.1:8081/health     # Healthy
docker stats --no-stream                 # each container well under its limit
```

## 7. The tunnel and Access
Set up Access **before** the DNS routes, so the apex is never public, even for a minute.
1. **Access first.** In the Cloudflare dashboard, open **Zero Trust**. Pick a team name and the **Free** plan (it may ask for a payment method even at $0; that's your call, and the plan itself costs nothing). Then **Access → Applications → Add an application → Self-hosted**, twice:
   - **Realm Weaver (invite)**: domain `realmweavernexus.com`. A policy *Invited*, action **Allow**, include **Emails**: you and the people you invite.
   - **Realm Weaver staging**: domain `staging.realmweavernexus.com`. A policy *Maintainer*, action **Allow**, include **Emails**: only you.

   The login method is the one-time PIN by email. It isn't always on by default: add it under **Integrations → Identity providers → Add an identity provider → One-time PIN** (older dashboards: **Settings → Authentication → Login methods**), then tick it in each application's **Login methods** (or turn on *Accept all available identity providers*). Without it, the login page offers no way to enter an email. Opening the demo to everyone later means adding a policy to the first application with action **Bypass** and include **Everyone**; no code changes. Deleting that policy closes the demo again. Don't just delete the *Invited* policy: an application with no policy lets nobody in.
2. Install `cloudflared` on the VM from Cloudflare's repository (as `ubuntu`):
   ```bash
   sudo mkdir -p --mode=0755 /usr/share/keyrings
   curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
   echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' \
     | sudo tee /etc/apt/sources.list.d/cloudflared.list >/dev/null
   sudo apt update && sudo apt install -y cloudflared
   ```
3. Create the tunnel. `login` prints a URL: open it on your PC and pick the domain.
   ```bash
   cloudflared tunnel login
   cloudflared tunnel create realm-weaver        # prints the tunnel id
   sudo mkdir -p /etc/cloudflared
   sudo cp ~/.cloudflared/<TUNNEL-ID>.json /etc/cloudflared/
   sudo cp /srv/realm-weaver/repo/deploy/cloudflared/config.yml /etc/cloudflared/config.yml
   sudo sed -i 's/<TUNNEL-ID>/<the id>/g' /etc/cloudflared/config.yml
   cloudflared tunnel --config /etc/cloudflared/config.yml ingress validate
   ```
4. Route the hostnames to the tunnel (this creates the DNS records) and run it as a service:
   ```bash
   cloudflared tunnel route dns realm-weaver realmweavernexus.com
   cloudflared tunnel route dns realm-weaver staging.realmweavernexus.com
   sudo cloudflared service install
   ```
5. `~/.cloudflared/cert.pem` can create and delete tunnels for the whole account. The running tunnel doesn't need it, so move it off the VM (into your password manager) or delete it: `rm ~/.cloudflared/cert.pem`.

**Check:** in a private browser window, `https://realmweavernexus.com` shows the Cloudflare Access login, and after the emailed PIN, the app. From PowerShell, `curl.exe -sI https://realmweavernexus.com` returns a `302` to `*.cloudflareaccess.com`. `staging.` lets in only your email.

## 8. Backups, and a tested restore
> **Since 2026-12-09 only staging is backed up** (ADR 0014 amendment): the demo's data is wiped nightly. On a new VM, enable only `realm-weaver-backup@staging.timer`, and test a restore with a staging dump (make a recognisable realm on staging, back it up, reset staging, then restore). The steps below are as they were run in D1.

Backups go to **Cloudflare R2**, a different provider from the VM, so losing the server's cloud account doesn't also lose its backups. The script speaks the S3 protocol, so any S3-compatible store works the same way; an Oracle pre-authenticated URL is the alternative at the end of this step.

1. **The bucket.** Cloudflare dashboard → **R2 Object Storage → Create bucket**: name `realm-weaver-backups`, location **Automatic**, default storage class **Standard**. Buckets are private unless you add a public domain; don't.
2. **Age out old dumps.** Bucket → **Settings → Object lifecycle rules → Add rule**: name `delete-after-14-days`, applies to **all objects** (no prefix), **delete objects after 14 days**. (Leave the built-in rule for incomplete multipart uploads.)
3. **Protect recent dumps.** Bucket → **Settings → Bucket lock rules → Add rule**: name `keep-7-days`, all objects, **retain for 7 days**. Nothing, not even the VM's own key, can delete or overwrite a dump in its first week. That matters because R2 keys can't be write-only: if the VM were taken over, the attacker still couldn't wipe the last week of backups.
4. **A key for the VM.** **R2 Object Storage → Manage API tokens → Create Account API token**: name `realm-weaver-vm-backups`, permission **Object Read & Write**, **apply to specific buckets only:** `realm-weaver-backups`, TTL **forever** (or a year, with a calendar reminder). Copy three values into your password manager now; the secret is shown only once:
   - **Access Key ID**
   - **Secret Access Key**
   - **the S3 endpoint**, `https://<account-id>.r2.cloudflarestorage.com` (shown on the same page)
5. **Install the backup job** (as `ubuntu`):
   ```bash
   sudo tee /srv/realm-weaver/backup.env >/dev/null <<'EOF'
   S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   S3_BUCKET=realm-weaver-backups
   S3_ACCESS_KEY_ID=<access key id>
   S3_SECRET_ACCESS_KEY=<secret access key>
   S3_REGION=auto
   EOF
   sudo chown root:root /srv/realm-weaver/backup.env && sudo chmod 600 /srv/realm-weaver/backup.env
   sudo install -m 755 /srv/realm-weaver/repo/deploy/backup/realm-weaver-backup.sh /usr/local/bin/
   sudo cp /srv/realm-weaver/repo/deploy/backup/realm-weaver-backup@.service            /srv/realm-weaver/repo/deploy/backup/realm-weaver-backup@.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now realm-weaver-backup@demo.timer realm-weaver-backup@staging.timer
   sudo systemctl start realm-weaver-backup@demo.service       # one run now
   journalctl -u realm-weaver-backup@demo.service -n 20
   ```
   The upload runs the AWS CLI in a container (`amazon/aws-cli`), so nothing else is installed on the VM. Edit the file with `sudo nano` rather than `tee` if you'd rather the keys didn't pass through your shell history.
6. **Restore the demo's backup into staging,** from the bucket, not the local copy, so the whole path is tested (as `ubuntu`, which can read `backup.env`):
   0. **First make the test meaningful:** create a realm or two on the demo with names you'll recognise, then take a fresh backup with `sudo systemctl start realm-weaver-backup@demo.service`. Staging starts with the same seeded content as the demo, so without this a restore that silently did nothing would look identical to one that worked.
   1. Download the newest demo dump:
      ```bash
      sudo bash -c 'set -a; source /srv/realm-weaver/backup.env; set +a
        s3() { docker run --rm -e AWS_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" -e AWS_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY"           -e AWS_DEFAULT_REGION="$S3_REGION" -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required           -e AWS_RESPONSE_CHECKSUM_VALIDATION=when_required amazon/aws-cli:2.43.3 "$@" --endpoint-url "$S3_ENDPOINT"; }
        key=$(s3 s3 ls --recursive "s3://$S3_BUCKET/demo/" | sort | tail -1 | awk "{print \$4}")
        echo "Restoring $key"; s3 s3 cp "s3://$S3_BUCKET/$key" - > /tmp/restore.dump'
      ```
   2. As `deploy` (`sudo -iu deploy`), stop the staging API so nothing writes during the restore, restore, and start it again:
      ```bash
      staging stop api web
      staging exec -T postgres pg_restore -U realmweaver -d realmweaver --clean --if-exists --no-owner < /tmp/restore.dump
      staging start api web
      ```
      `exec -T` runs the command in the `postgres` service without a terminal, so the dump can be fed in with `<`. Then `sudo rm /tmp/restore.dump`.
7. Now and then, copy the latest dumps to your PC: `scp deploy@realm-weaver-vm:/srv/realm-weaver/backups/demo/*.dump .`

**The Oracle alternative.** If R2 isn't available, an Oracle bucket works too: a private bucket, a 14-day lifecycle rule (which needs the IAM policy `Allow service objectstorage-<region-id> to manage object-family in tenancy`), and a **pre-authenticated request** with **Permit object writes** on the bucket. Put its URL in `backup.env` as `BACKUP_URL=<URL ending in /o/>` instead of the `S3_` lines. To restore, create a short-lived read URL on the object in the console and `curl -fo /tmp/restore.dump '<URL>'`.

**Check:** `systemctl list-timers 'realm-weaver-backup@*'` shows both timers; the R2 bucket has a `demo/` object; and staging shows the demo's realms after the restore.

## Done when
These are the [launch checklist](README.md#launch-checklist)'s *before the invite period* items:
- [x] No public ports. From outside, `Test-NetConnection <public-ip> -Port <p>` fails for 22, 80, 443, 5432 and 8081 (also checked: 8082 and 18888).
- [x] Separate database credentials per environment, kept outside the repo.
- [x] Resource limits, reservations (demo), log rotation and health checks on every container.
- [x] Access policies on the apex (allow-list) and on staging.
- [x] A backup restore tested once.

When they're all ticked, record the date, the region and anything that differed from this runbook at the end of this file, and fix the runbook where it was wrong.

### D1 results (2026-12-05)
All five items ticked. Region `us-chicago-1`, VM in AD-1: `VM.Standard.A1.Flex`, 2 OCPU, 12 GB, Ubuntu 24.04.5 (Oracle's image ships the 7.0 HWE kernel). The demo and staging both run release `d566357`.

What differed from the runbook, now fixed above:
- **Free A1 capacity never came,** so the account moved to Pay As You Go under quotas (ADR 0014, 2026-12-05 amendment; step 2.4).
- **A1 has a regional quota as well as the per-AD one** (`standard-a1-*-regional-count`). Without it, the launch was refused, which also showed that quotas apply to the administrator.
- **`where request.ad = 'us-chicago-1-ad-N'` is rejected** as an invalid AD, so block storage stays at 66 GB per AD. `where request.region = 'us-chicago-1'` works.
- **The arm64 check's `grep` never matched** (it had two spaces where `imagetools` pads with four).
- **One-time PIN wasn't enabled** in Zero Trust, so the Access page offered no email login (step 7.1). The demo app allows only the PIN; staging also allows the Cloudflare login.
- **The restore test needs a realm only the demo has,** made before the backup (step 8.6).

## Updating the demo by hand
Since D3 the pipeline deploys staging, and `promote-demo` deploys the demo ([D3 runbook](README.md#d3-continuous-delivery)). If GitHub Actions or Tailscale is unavailable, run the same script on the VM as `deploy`, with a release's full commit and digests (from the pipeline run's *Published images* summary):
```bash
cd /srv/realm-weaver/repo && git fetch && git checkout --detach <commit>
bash deploy/scripts/deploy.sh demo <commit> <api-image@sha256:...> <web-image@sha256:...> deploy/compose.demo.yml
git checkout main
```
It rolls back by itself if the release doesn't come up ready, after `down -v` if a migration ran (the data is disposable: AGENTS.md). Before D3 this was done by editing `demo.env` and running `demo up -d --wait`; the `.github/workflows/deploy.yml` job now does the same steps.

## Teardown
In reverse: `sudo systemctl disable --now cloudflared`, then `cloudflared tunnel login` again (step 7.5 removed the certificate) and `cloudflared tunnel delete realm-weaver`; delete the two Access applications and the DNS records, terminate the instance **and its boot volume**, delete the VCN, delete the R2 bucket and its API token (after the bucket lock's 7 days), and remove the VM from the Tailscale admin console.
