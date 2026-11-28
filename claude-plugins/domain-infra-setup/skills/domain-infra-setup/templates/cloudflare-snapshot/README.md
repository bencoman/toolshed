# Cloudflare snapshot (template)

A daily, read-only backup of a Cloudflare account's configuration into git. Cloudflare keeps no history of DNS records or zone settings, so this repo's commit log becomes that history, and every change shows as a diff.

These files were taken from a working setup and made generic. Copy them into the root of a **private** infra repo, keeping the paths:

| File | What it does |
|---|---|
| `scripts/snapshot.mjs` | Reads the configuration via the Cloudflare API and writes it to `snapshot/cloudflare/`. Node 20+, no dependencies. |
| `.github/workflows/snapshot.yml` | Runs the script daily and on demand, and commits only when something changed |
| `.github/dependabot.yml` | Opens a pull request when an Action in the workflow has a new version |

## What it captures

**Account level** (`snapshot/cloudflare/account/`):
- registrar flags: auto-renew, lock, privacy, expiry, nameservers, DS records
- Workers and their custom domains
- Email Routing destination addresses
- Web Analytics sites

**Each zone** (`snapshot/cloudflare/<zone>/`):
- DNS records, as JSON and as a BIND zone file (without the SOA record, whose serial Cloudflare bumps by itself)
- zone settings
- DNSSEC
- rules: redirects and other zone rulesets
- Email Routing rules and catch-all

The script strips ids, timestamps and tokens, so a diff only ever shows a real change. Zones are found automatically. A deleted zone's folder is removed, but only after the zone list has been read successfully.

Workers Builds (git deploy) settings can't be read with any account token. The script writes `"builds": "unreadable with this token"` in their place, so record those settings in the repo README by hand.

## Setup

1. **Token.** In Cloudflare, go to Manage account → **Account API tokens** → Create Token. Account tokens survive staff changes.
   - Template: **Read all resources**.
   - Expiry: **1 year**. The default is no expiry.
   - Name: rename it; the default is random.
   - IP filter: none, because GitHub runners have no fixed IPs.

   The confirmation screen shows several values once. Copy only **"Your API Token"**, which starts `cfat_`.
2. **Secret and variable.** In GitHub, open the repo's Settings → Secrets and variables → Actions:
   - Secret `CLOUDFLARE_SNAPSHOT_TOKEN`: the token.
   - Variable `CLOUDFLARE_ACCOUNT_ID`: the account ID, shown on the account home page and in the dashboard URL.
3. **Schedule.** Set the workflow's `cron` (in UTC) to an off-hour minute in your timezone. Runs exactly on the hour can be delayed.
4. **Commit the files.** Some AI connectors can't write to `.github/workflows/`; if so, upload the workflow files through GitHub's web UI.
5. **First run.** Go to Actions → "Cloudflare snapshot" → Run workflow. Run it again, and the second run must say "No configuration changes". If it doesn't, something unstable is being captured: fix it before relying on the diffs.
6. **Notifications.** On GitHub, go to Settings → Notifications → Actions and choose "Only notify for failed workflows". For scheduled runs, GitHub emails the person who last edited the workflow's `cron` line.

## Built-in maintenance checks

A problem marks the run as failed, so GitHub emails the person who looks after the repo. The snapshot is still taken and committed wherever it can be.

| Check | What happens |
|---|---|
| A section can't be read (for example, after an API change) | The other sections are committed; that section's previous files are kept, and the run fails, naming the section |
| Bad or inactive token | The run stops at once with "Cloudflare rejected the token…". Pasting the Account ID instead of the token is the usual cause |
| Token expires within 30 days (`SNAPSHOT_TOKEN_WARN_DAYS`) | The snapshot is taken, then the run fails with the expiry date. Roll the token in Cloudflare (⋯ → Roll) and update the secret |
| Token has no expiry | A note in the log only |
| The repo isn't private | The run fails. GitHub disables scheduled workflows in public repos after 60 days without activity, which would stop the backup silently |
| A newer version of an Action | Dependabot opens a pull request; merge it |

## Change alerts (optional)

GitHub doesn't notify anyone about new commits, so a configuration change shows up only if someone reads the history. Either:
- add a step that opens an issue when the snapshot commits, or
- schedule an assistant review, a little after the snapshot time, that reads the last day's `snapshot:` commits. It should explain them and flag mail or DNS changes, new forwarding addresses, lock or auto-renew turned off, DNSSEC inactive, weakened TLS/HSTS, and renewal dates coming up.

## Run it locally

```
CLOUDFLARE_API_TOKEN=cfat_... CLOUDFLARE_ACCOUNT_ID=... node scripts/snapshot.mjs
```
