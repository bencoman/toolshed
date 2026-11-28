# domain-infra-setup

A Claude skill that sets up, or audits, the infrastructure behind a project domain. It covers:

- registrar and DNS, including DNSSEC
- mail in and out, with SPF, DKIM and DMARC
- MTA-STS, TLS-RPT and CAA
- website TLS, security headers and security.txt
- a code-hosting org with repos and deploy-on-push
- a daily config snapshot into git, with change alerts

It works with any provider. It starts with:

- a table of the capabilities each service must have
- an intake quiz
- for a domain that already exists, a gap audit, plus rules for not breaking live mail

Each phase gives generic steps first, then the exact settings for the reference stack: Cloudflare (registrar, DNS, Email Routing, Workers), Resend with Gmail "Send mail as", and GitHub. Those settings come from a complete build in November 2026.

Ask Claude to "set up the infrastructure for my domain" or "audit my domain's email and DNS setup", or run `/domain-infra-setup`.

## Install

In the Claude desktop app:

1. Click **+** next to the prompt box, then **Plugins**.
2. Click **Manage plugins**.
3. Click **Add**, then **Add marketplace**.
4. Click **Add from a repository**.
5. Enter `bencoman/toolshed` and click **Sync**.
6. Pick **domain-infra-setup** and click **Add to this computer**.

From a terminal session:

```
/plugin install domain-infra-setup --marketplace bencoman/toolshed
```

## Files

- `skills/domain-infra-setup/SKILL.md`: the procedure.
- `skills/domain-infra-setup/templates/cloudflare-snapshot/`: a tested, copy-in template for the daily Cloudflare configuration backup. It contains the Node script, the GitHub Actions workflow and the Dependabot config, with built-in checks for token expiry, failed sections and public repos.
