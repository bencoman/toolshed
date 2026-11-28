---
name: domain-infra-setup
description: Set up or audit the infrastructure behind a project domain (registrar, DNS, email in and out, SPF/DKIM/DMARC, MTA-STS, website hardening, code hosting, config backup) for a new or existing domain, on any provider, with Cloudflare specifics.
---

# Domain infrastructure setup

A provider-neutral procedure for giving a project domain solid basics: secure accounts, working mail in both directions with full authentication, a hardened website, deploys from git, and a config backup. The method comes from a complete build in late 2026 on a **reference stack** (Cloudflare + Resend + Gmail + GitHub); its proven settings appear under **Cloudflare specifics** and **Reference** subsections. Every other provider choice is open: evaluate it against the capability list in Part A.

Works for a **new domain** (build from scratch) or an **existing one** (audit, then fill the gaps without breaking what already works).

## How to work

- **Ask before building.** Run Part B (intake) and Part C (gap audit) first. Change nothing until the user has seen the gap table and agreed the plan.
- **The user handles secrets and popups.** The user types every password, 2FA code, API key and card number, and clicks popup or confirmation links (browser automation can't open user-gesture popups). You read screens, fill non-secret fields and ask before each change. Never view, repeat or store a secret. If one appears on screen while you're looking, have the user rotate it.
- **Read back after every save.** In the reference build, two saves were silently lost: a skipped re-authentication prompt, and a tab switch before Save. Reload the page and confirm before calling a step done.
- **Say who created each record**: the user, you, or the provider automatically. Mail, hosting and CAA features often add records of their own.
- **Verify from outside.** Browsers and laptops cache DNS failures. Check new records with a public resolver (e.g. Google's DNS lookup page) or a phone on mobile data.
- **UIs move.** If a click path doesn't match, read the screen and adapt; don't insist on the written path.
- **Lead with the action.** Give exact click paths and one line of *why*, and push back on choices that weaken security, such as SMS 2FA or turning off DMARC to "make mail work".

---

## Part A. Capabilities needed, and the reference choices

Present this table to the user first. For each row, ask what they already use or want. Then evaluate any alternative they name against the **must-haves**, using a quick search for current features and pricing. Don't rely on memory for prices.

| Role | Must-have capabilities | Reference choice | Alternatives to weigh |
|---|---|---|---|
| **Registrar** | Non-SMS 2FA; registrar lock; auto-renew; WHOIS privacy; DNSSEC (DS) support; transparent renewal price | Cloudflare Registrar (at cost; forces Cloudflare DNS) | Porkbun, Namecheap (check the renewal jump), country-code registrars for ccTLDs; keeping the current registrar is often fine |
| **DNS host** | DNSSEC; all record types including CAA, TXT and null MX; zone export/import; an API (for backups); fast propagation | Cloudflare DNS (free) | Registrar's DNS, AWS Route 53, deSEC, DNSimple |
| **Inbound mail** | Mail for chosen addresses reaches a real inbox; per-address rules; catch-all off; preserves deliverability (SRS/ARC when forwarding) | Cloudflare Email Routing (forward to Gmail) | ImprovMX, Forward Email; or full mailboxes: Google Workspace, Microsoft 365, Fastmail, Zoho |
| **Outbound sending** | DKIM signing with **your** domain; custom Return-Path/bounce domain (SPF alignment); SMTP credentials scoped to the domain; logs; no forced tracking | Resend (SMTP into Gmail "Send mail as") | Postmark, Amazon SES, SMTP2GO, Mailgun; a full-mailbox provider sends natively |
| **DMARC reporting** | Collects aggregate (rua) reports and shows them readably | Cloudflare DMARC Management | Postmark DMARC, dmarcian, Valimail, or a mailbox plus a filter |
| **Web hosting / edge** | Custom domain + automatic TLS; **custom response headers** (CSP, HSTS); redirects; minimum-TLS control; deploy from git; no public preview URLs that bypass settings | Cloudflare Workers static assets (+ Redirect Rules, edge TLS/HSTS) | Netlify, Vercel, Cloudflare Pages; GitHub Pages can't set custom headers |
| **Code hosting / CI** | Org account; enforced secure 2FA; private repos; CI with scheduled jobs and secrets; verified domain | GitHub (Free org, Actions) | GitLab, Codeberg/Forgejo |
| **Analytics** (optional) | Cookieless (no consent banner); works under a strict CSP | Cloudflare Web Analytics | Plausible, GoatCounter |
| **Config backup** | Read-only API token; scheduled export into git; alerts on change | Script + scheduled CI job + read-only token | Provider-native exports; infra-as-code (Terraform, OctoDNS) once more than one admin |

Evaluation rules:
- **Fewer vendors is better** at the start: one account to secure, one bill, one audit log. But keep the registrar separate if the DNS host would lock the domain in and the user values portability.
- **Data residency**: if the project will hold sensitive customer data, note where each provider stores mail and logs, and keep a residency-compliant alternative in reserve.
- **A full mailbox provider changes the plan**: Google Workspace or Microsoft 365 covers inbound, outbound and DKIM, so skip Phases 4 and 6's reference subsections and use that provider's own DKIM setup instead.
- Record the chosen stack in one table; every later phase refers to it.

## Part B. Intake quiz

Ask everything in one batch, as a multiple-choice tool where one is available. Default what the user doesn't care about, and say what you defaulted.

1. **New or existing domain?** If existing: which registrar, which DNS host (check the nameservers), and roughly how old the domain is.
2. **Existing services on the domain**: mail (mailbox provider? forwarding?), anything that sends as the domain (newsletter tool, invoicing, website contact form, CRM), the website host, and any subdomains in use.
3. **Accounts**: who owns each account (person or company)? Is it shared? Is there 2FA? Is there a second admin?
4. **Registrant**: should the domain belong to a person or a legal entity? It must never belong to an employer by accident. Use a personal email and card for a personal project, and leave the Organisation field blank unless an entity should legally hold it.
5. **Email needs**: receive only, or send too? Which addresses? Default: `hello@`, `postmaster@` (RFC 5321), `abuse@` (RFC 2142), `security@` (for security.txt), plus personal addresses. Which inbox should they land in?
6. **Website**: none, a holding page, or a real site? An empty domain looks like spam to filters and to people, so default to a holding page.
7. **Defensive TLDs** (e.g. .com/.net alongside .org): buy and redirect, or skip?
8. **Audience constraints**: corporate users behind TLS-inspection proxies (which argues for a TLS 1.2 floor rather than 1.3-only), or data-residency requirements?
9. **Privacy**: should the project be publicly linked to the founder's name? Shared hosting subdomains (such as workers.dev) and WHOIS can reveal it.

## Part C. Gap audit (existing domain)

Look before changing anything. Use public DNS lookups, the user's dashboards (read-only), and internet.nl (mail and website tests). Fill this table and show it to the user:

| Area | What to check | Status: OK / partial / missing / conflict |
|---|---|---|
| Accounts | 2FA on the registrar, DNS, mail, hosting and code accounts; non-SMS; recovery codes stored; second admin | |
| Registration | Lock on, auto-renew on, WHOIS privacy, registrant accurate (and the right owner), expiry date, payment card valid | |
| DNSSEC | DS at the registry plus a signed zone (both, or neither) | |
| MX / inbound | Points at the intended service; test mail arrives | |
| SPF | **Exactly one** `v=spf1` record; includes every legitimate sender; under 10 DNS lookups; ends `~all` or `-all` | |
| DKIM | A selector for every sending service, signing as **this** domain | |
| DMARC | `_dmarc` present; policy; rua reporting; alignment of every sender | |
| MTA-STS / TLS-RPT | `_mta-sts` TXT + policy file at `https://mta-sts.<domain>/.well-known/mta-sts.txt`; `_smtp._tls` TXT | |
| CAA | Restricts issuance to the CAs actually in use; iodef contact | |
| Website TLS | HTTPS everywhere, HTTP→HTTPS redirect, minimum TLS version, HSTS | |
| Headers | CSP, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy | |
| security.txt | `/.well-known/security.txt` present and not expired | |
| Deploys | Site deploys from git, not hand-uploaded; preview/default hosting URLs off | |
| Backup | Any history of DNS and settings; who would notice a change | |

Then plan. List the gaps in order of risk, and flag anything **that could break live mail or the live site**. Get agreement, then run only the phases that are needed.

**Don't-break rules for live domains:**
- **DMARC on a domain that already sends mail:** never jump to reject. Go `p=none` with rua → read 1–2 weeks of reports → fix SPF/DKIM alignment for every legitimate sender → `p=quarantine` → `p=reject`. (Straight to reject is only safe for a domain with no senders.)
- **SPF:** merge into one record; never add a second `v=spf1` TXT.
- **Moving DNS hosts:** export the full zone; recreate *every* record (mail records especially) at the new host; lower TTLs a day ahead; with DNSSEC on, remove the DS record at the registrar and wait for it to expire before changing nameservers, then re-enable DNSSEC at the new host.
- **Moving registrars** is rarely needed. Some TLDs have transfer locks or paperwork (for example, 60 days after registration or transfer), so don't move for its own sake.
- **MTA-STS on an existing mail setup:** start in `mode: testing` and read TLS-RPT reports before `enforce`, and make sure the policy's `mx:` lines match every live MX host.

---

## Phase 1. Account security (every provider)

**Generic**
- Turn on 2FA with an authenticator app (TOTP) or a passkey/security key on the registrar, DNS, mail, sending, hosting and code accounts. **No SMS** (SIM-swap risk). Never make a hardware key the only method.
- The user stores recovery codes offline (password manager or paper), not in the email inbox the account recovers to.
- **Single-sign-on accounts may have no password**, and some providers require one before 2FA can be enabled. Fix: the provider's "forgot password" flow sets one.
- After enabling, sign out and back in through each login route (password and SSO) to confirm 2FA is actually asked. If SSO skips it, harden the SSO identity (Google/Microsoft) instead.
- Plan a second admin or owner for each critical account. A single-owner account often recovers only through support.

**Cloudflare specifics**
- 2FA starts **off**. Profile (person icon) → Access Management → Authentication → Two-Factor Authentication → Mobile App Authentication. Skip email 2FA if the login email is the same account. Recovery codes are single-use; Regenerate invalidates the old set.
- Google-SSO accounts have no Cloudflare password: log out → "Forgot your email or password?" → reset → then set up 2FA.

## Phase 2. Registration

**Generic: new domain**
- Buy the primary name first, then the defensive TLDs, on the same day so expiries align. Choose a 1-year term with auto-renew (multi-year rarely saves money; lapses are the real risk). Registrant: the agreed owner, with real details (ICANN requires accuracy; privacy redacts them publicly).
- Afterwards, on **each** domain: lock on, auto-renew on, WHOIS privacy on, and verify the registrant email if a verification email arrives (unverified domains can be suspended after about 15 days).
- Diary: check the payment card a month before expiry, and route billing mail to an inbox someone reads.

**Generic: existing domain.** Audit the same items. Fix in place; don't transfer unless the audit found a real reason.

**Cloudflare specifics**
- Domain Registration → Register Domains: **one domain per checkout** (use a cart if one appears). Settings are **per domain** (Domains → Registrations → domain → Settings): auto-renew, transfer lock (on by default), WHOIS redaction (on by default), Enable DNSSEC.
- No ICANN email arrives when the account email is already verified. Confirm instead that there's no "verification pending" banner and that Profile shows Verified.
- Lock-in: Cloudflare Registrar requires Cloudflare nameservers, and there's no transfer-out for 60 days.
- If a settings page fails to load by direct URL, go back and click the tab.

## Phase 3. DNS host and DNSSEC

**Generic**
- Confirm which service is authoritative (NS records). If moving, follow the don't-break rules in Part C.
- Enable DNSSEC: the DNS host signs the zone, and the registrar publishes the DS record. If registrar and DNS host are the same company, this is usually one click. Otherwise copy the DS record across by hand.
- Check the next day that DNSSEC shows Active (and validates on an external checker).

**Cloudflare specifics**
- Account vs domain menus differ. Workers & Pages and Email Service live at account level (Account home → Build → Compute); DNS/Email/Rules/SSL/TLS/Speed live under Domains → `<domain>`. "Can't find Workers" usually means the user is in the domain menu.
- With Cloudflare as registrar too, DNSSEC is one click and the DS record publishes itself; expect Pending for up to a day.
- The free plan allows 200 records per zone, subdomain NS delegation and CNAME flattening at the apex. Secondary DNS is Enterprise only.

## Phase 4. Inbound mail

**Generic**
- Create one rule or mailbox per address (from the intake list), always including `postmaster@`. Leave the **catch-all off**: guessed addresses attract spam.
- Read the proposed MX/SPF/DKIM records back before activating.
- Test from an outside account to each address, and check the provider's activity log.

**Cloudflare specifics (Email Routing)**
- `<domain>` → Email → Email Routing → Onboard Domain. Records: 3× MX `route1/2/3.mx.cloudflare.net`, DKIM TXT `cf2024-1._domainkey`, SPF `v=spf1 include:_spf.mx.cloudflare.net ~all`. Activate; the records become **Locked** (this is intended).
- Destination addresses: add the inbox. It auto-verifies when it is the Cloudflare login email; otherwise a link is clicked.
- Routing rules → **Create routing rule** (the button, not the list's search box) → custom address → Action **Send to an email**. The destination dropdown appears only after the action is picked.

## Phase 5. DMARC

**Generic**
- **New domain with no senders:** publish `v=DMARC1; p=reject; rua=mailto:<reporting address>` straight away. Inbound forwarding is unaffected, reject bounces explain failures, and quarantine only hides spoofs in spam. Test new senders by reading headers, not by loosening the policy.
- **Domain with existing senders:** use the staged path in Part C.
- Subdomains inherit the policy unless `sp=` says otherwise.

**Cloudflare specifics**
- `<domain>` → Email → DMARC Management → Enable proposes `p=none` with a Cloudflare rua address. Click **Add** (this gets the rua right), then DNS → Records → edit `_dmarc` and change only `p=`. Read it back.
- The "subdomains not supported" note there is about the report dashboard, not the policy.

## Phase 6. Outbound sending

**Generic**
- Send through a service that DKIM-signs as **this domain**. A free webmail SMTP fails DMARC because it signs as its own domain, and ISP relays usually don't sign at all.
- Use a custom Return-Path/bounce subdomain (e.g. `send.<domain>`) so its SPF doesn't collide with the root SPF used for inbound.
- Add the sending service's records as plain DNS records (never proxied or CDN-fronted). Wait for the service to show **Verified**, not just "DNS found".
- Create a send-only API/SMTP key scoped to the domain. The user puts it straight into a password manager.
- Turn open/click tracking **off** unless it's needed: rewritten links look like phishing.
- **Test properly:** a real send *from the alias* to mail-tester.com (expect 10/10; about 9.5 while the domain is under a week old), then "Show original"/headers on a message *sent from* the alias. You're looking for `DKIM: PASS` with `d=<domain>` and `DMARC: PASS`. Inbound messages and self-addressed mail prove nothing about sending. Avoid cold outreach for 1–2 weeks on a new domain.

**Reference: Resend + Gmail "Send mail as"**
- Resend: Domains → Add domain. Region: closest (fixed per domain; it doesn't affect deliverability). Return-Path: default `send`. Tracking off. Its UI **truncates DNS values**, so read the full values before copying. Records: TXT `resend._domainkey`, CNAME `send` → `send.forge.rmta.net`, CNAME `rsend` → region-specific (e.g. `rsend-apne1.forge.rmta.net`). Skip its receiving MX if inbound is elsewhere. API key: **Sending access**, domain-scoped; one key covers every `@<domain>` address.
- Gmail → Settings → Accounts and Import → Send mail as → **Add another email address** (the user clicks, because it opens a popup). Keep "Treat as an alias" ticked. **Overwrite Gmail's SMTP pre-fill**: it guesses the inbound MX, which won't accept logins. Use `smtp.resend.com`, port **465**, username `resend`, password = API key, **SSL**. The port and security setting must match (465 = SSL, 587 = TLS); a mismatch times out. Confirm via the email that arrives through inbound routing. Gmail's "test worked" only checks the SMTP login.
- In mail-tester, `FREEMAIL_FROM` means the From dropdown wasn't switched, `EMPTY_MESSAGE` means the body was empty, and `FROM_FMBLA_NEWDOM` clears once the domain is 7 days old.

**Cloudflare specifics:** set the sending records to **DNS only (grey cloud)**, and ignore the "Proxying is required" banner.

## Phase 7. Code hosting organisation

**Generic**
- The owner's personal account first: a non-SMS 2FA method, recovery codes stored, SMS removed.
- Create the org (free tier is fine) with a project contact address (`hello@`), not a personal one. Enforce 2FA for all members, secure methods only.
- Verify the domain on the org, and keep the TXT record permanently, because removing it drops the badge.
- Add a second owner within weeks.

**Reference: GitHub**
- Personal: Settings → Password and authentication. Set the preferred method to **Authenticator app**; preferring Passkeys triggers a "passkeys should be used primarily for standalone…" warning, so keep the passkey for passwordless sign-in. Delete SMS.
- **+** → New organization → Free → belongs to personal account (switchable later). Settings → Authentication security → **Require two-factor authentication** + **Only allow secure two-factor methods** → Save → **complete the re-auth prompt**, or the save is silently lost.
- Verified and approved domains → TXT `_gh-<org>-o.<domain>` → Verify. Upload a non-default avatar.

## Phase 8. Repositories and deploy pipeline

**Generic**
- Two private repos: **website** and **infra** (policy files, scripts, backups, README of as-built settings). Set them up *before* building the site; hand uploads to a dashboard become orphans later.
- **One deployable unit per reason to change.** For example, the site (changes often) and the MTA-STS policy (changes yearly) get separate deployments, so a site redeploy can never drop the mail policy, and forks of the site can't publish your mail policy or security contact.
- Deploy on push to main, scoped by path (a change to one folder shouldn't redeploy everything). Turn off public preview or default-subdomain URLs: they bypass HSTS, the TLS floor and redirects, and can reveal the account owner.
- Keep the deploy configuration in the repo; the config overrides dashboard toggles. Protect policy-file line endings with `.gitattributes`. Dry-run before the first push.
- The hosting provider's auto-created deploy token is often broad. Record it in the infra README, and narrow it before anyone else gets push access.

**Reference: GitHub + an AI connector**
- An AI GitHub App may lack repository-administration permission, so creating repos through its API returns 403. Create repos in the web UI (the user signs in; the assistant can drive the page), and install the App on **selected repositories** only.
- Connectors may be unable to write `.github/workflows/`. Upload workflow files through the GitHub web UI.

**Cloudflare specifics (Workers static assets + Workers Builds)**
- `wrangler.jsonc`: custom domains in `routes`, `"workers_dev": false`, `"preview_urls": false`. Dry-run with `npx wrangler deploy --dry-run`.
- Worker → Settings → **Builds** (lower on the page; there's no "Connect" button) → **GitHub** (a popup the user clicks) → install "Cloudflare Workers and Pages" on **Only select repositories**. Branch `main`, root `/` or `/deploy/<worker>`, build command empty, deploy `npx wrangler deploy`, preview builds off. **Watch paths match from the repo root** (`deploy/mta-sts/*`, not `*`).
- The dashboard's Worker code editor may refuse automated typing. Deploy from git (or wrangler) instead.
- The auto-created Workers Builds token can write to all Workers, Email Routing and SSL, with no expiry.

## Phase 9. Website and hardening

**Generic**
- A holding page at minimum: name, one-line description, code-org link, contact address. `www` redirects to the apex (or the reverse) with a 301. HTTP redirects to HTTPS.
- **Minimum TLS 1.2** (1.3-only can silently fail behind corporate TLS-inspection proxies). Revisit 1.3 once real visitor data exists. HSTS: `max-age=31536000; includeSubDomains`, **no preload** until everything is settled.
- Response headers: a strict CSP (move inline CSS/JS into files), `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
- `/.well-known/security.txt` (RFC 9116): `Contact: mailto:security@<domain>`, `Expires:` one year out (diary the renewal), `Preferred-Languages`, `Policy:` URL.
- Analytics, if wanted: cookieless, and add its script and beacon origins to the CSP.

**Cloudflare specifics**
- Attaching a Worker custom domain auto-creates a locked DNS record of type "Worker". For `www`, add a proxied record plus a Redirect Rule. Turn on Always Use HTTPS. Allow about 15 minutes for certificates. SSL/TLS → Edge Certificates: Minimum TLS 1.2, HSTS. Headers go in a `public/_headers` file.
- Minimum TLS is per zone, or per hostname on the paid Advanced Certificate Manager; never per path.
- Web Analytics: domain → **Speed → Real user monitoring**. The CSP needs `script-src https://static.cloudflareinsights.com` and `connect-src 'self'` (the beacon posts to `/cdn-cgi/rum` on your own domain). Check that `beacon.min.js` returns 200 and `/cdn-cgi/rum` returns 204.
- On the free plan, internet.nl's cipher and SHA-1 checks stay red at a TLS 1.2 floor (about 95%).

## Phase 10. Mail transport hardening: MTA-STS, TLS-RPT, CAA

**Generic**
- MTA-STS policy, served over HTTPS at `https://mta-sts.<domain>/.well-known/mta-sts.txt` as `text/plain`:
  ```
  version: STSv1
  mode: enforce        # or testing on an existing live domain
  mx: <each inbound MX host, or a one-label wildcard>
  max_age: 86400       # raise to 1209600 after a clean month
  ```
  Plus TXT `_mta-sts` = `v=STSv1; id=<YYYYMMDD>`. Change the `id` whenever the policy changes. A new domain can start in `enforce` (senders queue for days before bouncing, so the risk is low); live domains start in `testing`.
- TLS-RPT: TXT `_smtp._tls` = `v=TLSRPTv1; rua=mailto:tlsrpt@<domain>`. Route `tlsrpt@` to an inbox, with a filter that skips the inbox and applies a label.
- CAA: `0 issue "<the CA your host uses>"` and `0 iodef "mailto:security@<domain>"`. Check which CAs the host actually uses first, because a wrong CAA blocks certificate renewal.

**Cloudflare specifics**
- With Email Routing, the policy line is `mx: *.mx.cloudflare.net`.
- Serve the policy from its own static Worker with the `mta-sts.<domain>` custom domain (from the infra repo).
- CAA: adding `0 issue "letsencrypt.org"` (dashboard tag "Only allow specific hostnames") makes Cloudflare auto-publish hidden entries for its other CAs. The orange icon is only a notice. Deleting your CAA records also removes Cloudflare's.
- internet.nl's mail test tops out at about 97% on Email Routing: the remaining fails are Cloudflare MX ciphers, outside your control. DANE passes via Cloudflare's TLSA records. internet.nl doesn't test MTA-STS.

## Phase 11. Defensive domains

**Generic**
- Redirect every path with a 301 to `https://<primary>`, preserving path and query.
- Lock down mail: null MX (`MX 0 .`), `v=spf1 -all`, `_dmarc` `v=DMARC1; p=reject;`.
- DNSSEC on. A typo catch-all is an optional later change.
- Check on a phone over mobile data: `<defensive>/hello` lands on `https://<primary>/hello`.

**Cloudflare specifics**
- Create the Redirect Rule **first**: match all, 301, dynamic `concat("https://<primary>", http.request.uri.path)`, preserve query string.
- Then DNS → Import a zone file (Import takes only a file), ticking "Proxy imported DNS records":
  ```
  @      A    192.0.2.1    ; RFC 5737 dummy origin, never contacted
  www    A    192.0.2.1
  @      MX   0 .
  @      TXT  "v=spf1 -all"
  _dmarc TXT  "v=DMARC1; p=reject;"
  ```
  A proxied dummy without a matching rule shows 52x errors. Public lookups should return Cloudflare IPs, not 192.0.2.1.

## Phase 12. Config backup and change alerts

**Generic**
- Many DNS and edge providers keep **no history** of records or settings. A read-only daily export into git gives both history and diffs. Prefer this to infra-as-code while there is a single admin and changes are rare (a bad apply can wipe records, and code fights provider-managed records). Revisit before a second admin arrives.
- In the infra repo: `deploy/<unit>/` (git → provider, edit here) and `snapshot/<provider>/` (provider → git, generated, never edit), plus `scripts/` and the CI workflow.
- Export DNS as a zone file (drop the SOA line if the provider bumps its serial daily), plus zone settings, DNSSEC, redirects, mail routing, hosting routes and registrar flags. Strip ids and timestamps, and leave out secrets and contact details. Check the token first and fail clearly. Mark anything the token can't read, and document it in the README.
- Token: account-scoped (survives staff changes), **read-only**, 1-year expiry, stored as a CI secret. Paste only the token value; other IDs shown alongside it look similar.
- Workflow: daily at an off-hour minute, plus on demand; commit only on change; it must never trigger deploys. Run it twice: the second run must report no changes.
- **Build the upkeep into the job, not into someone's memory.** Each of these should mark the run failed, so the failure email is the alert:
  - a section can't be read (e.g. an API change): commit the rest, fail, and name the section;
  - the token expires within 30 days: take the snapshot, then fail with the expiry date;
  - the repo isn't private: GitHub disables scheduled workflows in public repos after 60 days without activity, which would stop the backup silently.
- Keep the CI actions current automatically (e.g. Dependabot for GitHub Actions), so deprecation warnings arrive as pull requests to merge.
- Failure emails: for scheduled runs, GitHub emails whoever last edited the `cron` line, so that should be the person responsible. Their notification setting must allow failed-workflow emails; that's an account setting, not something the repo can enforce.
- Change alerts: code hosts don't notify on commits. Add either a CI step that opens an issue on change, or a scheduled assistant review that explains the day's snapshot commits and flags mail/DNS changes, new forwarding addresses, lock or auto-renew off, DNSSEC inactive, weakened TLS/HSTS and approaching renewals.

**Cloudflare specifics: use the bundled template**
- `templates/cloudflare-snapshot/` in this skill's folder is a working, tested implementation. It contains `scripts/snapshot.mjs`, `.github/workflows/snapshot.yml`, `.github/dependabot.yml` and a README with setup steps. Copy the files into the root of the infra repo, keeping their paths. All of the checks above are built in. Zones are discovered from the token, so nothing is edited per domain. Read its README for the full setup.
- Token: Manage account → **Account API tokens** → Create Token → template **Read all resources** → 1 year (the default is no expiry) → rename it (the default name is random) → no IP filter (CI runners have no fixed IPs). Only **"Your API Token" (`cfat_…`)** goes into the secret `CLOUDFLARE_SNAPSHOT_TOKEN`. The account ID goes in the repo **variable** `CLOUDFLARE_ACCOUNT_ID`. If a run fails with "Cloudflare rejected the token" and the log shows the account ID masked as `***`, the Account ID was pasted into the secret. Fix: Roll the token and update the secret.
- No account-token permission can read Workers Builds settings (the snapshot marks them unreadable), so record those in the README by hand.

## Phase 13. Final verification and handover

| Check | Expect |
|---|---|
| mail-tester from each sending address | 10/10 (≥9.5 in the first week) |
| Headers on a sent message | DKIM pass `d=<domain>`, DMARC pass |
| internet.nl mail | DNSSEC, DMARC, SPF, DKIM, MTA-STS/TLS-RPT records present (score depends on the provider's MX) |
| internet.nl website | HTTPS, HSTS, headers and security.txt green; note any red items the provider controls |
| DNSSEC on every zone | Active / validating |
| MTA-STS policy URL | `text/plain`, correct lines |
| Phone on mobile data | apex, www and every defensive domain land on `https://<primary>` |
| Snapshot runs #1 and #2 | Second run: no changes |
| Code org | Domain verified, 2FA enforced, secure methods only, second owner |

Hand over:
1. Write the as-built settings into the infra README, the only record of what the snapshot can't read.
2. Give the user a dated diary list:
   - next day: DNSSEC Active, SSO 2FA test
   - +1 month: MTA-STS max_age raise if TLS-RPT is clean; DMARC stage-up for live domains
   - +11 months: security.txt renewal, payment-card check before auto-renew (the snapshot job warns about its own token's expiry)
   - before anyone else gets access: narrow deploy tokens, scope app installs to selected repos, consider infra-as-code
