# Linux, SSH and networking

Introduced in **D1**. The agent's piece is the step-by-step guide, [`docs/deploy/d1-first-deploy.md`](../deploy/d1-first-deploy.md); your piece is following it and setting up the VM by hand. This page explains what the runbook's commands are doing, so that when one fails you know where to look.

## 1. What problem does it solve?
A VM with a public IP is found and probed by scanners within minutes of booting. Most of what's attacked is the obvious: SSH with passwords, and services published on every interface. The demo also has to be reachable by visitors without the VM accepting any connection from them. D1 solves both:
- **Admin access** (you, and later CI) goes over **Tailscale**, a private WireGuard network. The VM's public IP accepts nothing, not even SSH.
- **Visitor traffic** goes over a **Cloudflare Tunnel**: `cloudflared` on the VM makes an *outbound* connection to Cloudflare, and requests come back down it. No inbound port is needed, and Cloudflare Access decides who gets through before a request reaches the VM.

## 2. How is it implemented here?
- **Users and privilege.** `ubuntu` is the admin (it has `sudo`). `deploy` runs the containers: no password, no `sudo`, but in the `docker` group, which is root-equivalent (anyone who can start a container can mount `/`). That's why `deploy` is reachable only over Tailscale.
- **SSH.** Keys only (`PasswordAuthentication no`), no root login. The settings go in a drop-in file under `/etc/ssh/sshd_config.d/` rather than editing the main file, so package upgrades don't conflict with them. `sshd -t` checks the config before a reload; a bad config plus a reload is the classic way to lock yourself out.
- **Two firewalls.** Oracle filters traffic twice: the VCN's **security list** (outside the VM) and **iptables** inside it (Oracle's Ubuntu image ships rules that allow port 22 and reject everything else). Port 22 has to be closed in both. Docker and Tailscale add their own iptables chains at runtime, which is why the runbook deletes one rule rather than saving or restoring the whole table.
- **Tailscale.** Every device gets a stable `100.x.y.z` address and a name (`realm-weaver-vm`). Access is decided centrally by the **policy file** in the admin console: *grants* say who can reach what, and *ssh* rules say who can log in as which user. The VM is **tagged** `tag:server`, which makes it a server owned by the policy rather than by your account (and its key doesn't expire). With `--ssh`, `tailscaled` answers SSH on the tailnet itself, using your Tailscale identity instead of a key file; the `check` action asks you to confirm in a browser now and then.
- **Cloudflare Tunnel and Access.** `/etc/cloudflared/config.yml` (from `deploy/cloudflared/config.yml`) maps each hostname to a loopback port. DNS records for those hostnames are `CNAME`s to the tunnel, created by `cloudflared tunnel route dns`. Access applications sit in front: a visitor must log in with an emailed PIN, and only listed emails pass.
- **Unattended upgrades** install security updates daily and reboot at 04:00 UTC when a kernel needs it. Containers come back on their own (`restart: unless-stopped`, and Docker starts at boot).
- **systemd** runs the long-lived pieces (`docker`, `tailscaled`, `cloudflared`) and the nightly backup, as a **template unit** (`realm-weaver-backup@.service`, where `%i` is the environment) started by a **timer**.

## 3. How is it deployed?
By hand, in D1, from [the runbook](../deploy/d1-first-deploy.md). In D4 the same setup becomes code: Terraform for the network and the VM, and cloud-init for the packages, users and services. The runbook's commands are what cloud-init will run, which is why it's worth doing them by hand once.

## 4. How do you diagnose it when it fails?
| Symptom | Where to look |
|---|---|
| `ssh ubuntu@realm-weaver-vm` hangs | Is the VM online? `tailscale status` on your PC lists it. If it's offline, use Oracle's serial console (**Instance → Console connection**) with the `ubuntu` password, then `sudo systemctl status tailscaled`. |
| SSH says `Permission denied` | Over Tailscale, the policy's `ssh` rules decide; check the user is listed. Over the public IP (before step 4), the key: `ssh -v` shows which keys were offered. |
| A port is open that shouldn't be | From outside: `Test-NetConnection <public-ip> -Port <p>`. On the VM: `sudo ss -tlnp` lists every listening socket. `127.0.0.1:` means loopback only, `0.0.0.0:` or `*:` means every interface. |
| The site shows a Cloudflare 1033 error | The tunnel isn't connected: `sudo systemctl status cloudflared` and `journalctl -u cloudflared -n 50`. |
| The site shows a 502 | The tunnel works, the app doesn't: `curl -s http://127.0.0.1:8081/health` on the VM. |
| The backup didn't run | `systemctl list-timers 'realm-weaver-backup@*'` and `journalctl -u realm-weaver-backup@demo.service`. |

**Practise one:** after step 4, run `sudo ss -tlnp` and explain every line: which program, which address, and whether the internet can reach it (the answer should be no for all of them).

## 5. What are the trade-offs?
- **Tailscale instead of a bastion host or a VPN you run.** No open port and no VPN server to patch, at the cost of depending on Tailscale's coordination service (the connections themselves are peer to peer). The serial console is the fallback when it's down.
- **A Cloudflare Tunnel instead of opening 443 with Caddy and Let's Encrypt.** No open port, free TLS and Access in front, at the cost of Cloudflare seeing the traffic. Caddy is the optional exercise in the launch checklist.
- **By hand instead of cloud-init now.** Slower and not repeatable, but every command is seen once before it's automated in D4.
- **R2 over the S3 API for backups, instead of a bucket at the VM's own provider.** A different provider means losing the Oracle account doesn't lose the backups, and the S3 protocol works with almost any storage service. The cost is that R2 keys can't be write-only, so a 7-day bucket lock stops a compromised VM from deleting recent backups. Oracle's write-only pre-authenticated URL remains a supported alternative.
