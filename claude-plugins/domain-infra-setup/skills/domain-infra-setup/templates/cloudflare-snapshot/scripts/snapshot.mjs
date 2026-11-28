#!/usr/bin/env node
// Cloudflare configuration snapshot (read-only).
//
// Reads the account's Cloudflare configuration through the API and writes it,
// normalised, to snapshot/cloudflare/. Volatile fields (ids, timestamps,
// tokens, the DNS SOA serial) are stripped so that a diff only ever shows a
// real configuration change. Key and list order is left as the API returns it
// (add sorting for a list only if it turns out to reorder between runs).
//
// Usage:
//   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/snapshot.mjs
//
// The token only needs read access (the "Read all resources" template is
// fine). Nothing in this script writes to Cloudflare. No dependencies: Node 20+.
//
// Exit code is 1 if any section failed; files for the sections that worked
// are still written, and files for failed sections are left as they were.
//
// Health check: if the token expires within SNAPSHOT_TOKEN_WARN_DAYS (default
// 30), the snapshot is still taken, the problem is printed as a warning, and,
// under GitHub Actions, passed to the workflow as the step output "health" so
// the run can be marked failed (and GitHub emails a failure notice) while the
// token still works.

import { mkdir, writeFile, rm, appendFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Core: environment-agnostic. collect(api, accountId) returns
// { files: { "relative/path": "content" }, errors: [ "..." ] }.
// api.json(path) resolves to the full API envelope; api.text(path) to a string.
// ---------------------------------------------------------------------------

const json = (v) => JSON.stringify(v, null, 2) + "\n";

const pick = (o, keys) =>
  Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));

const omit = (o, keys) =>
  Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => !keys.includes(k)));

export async function collect(api, A) {
  const files = {};
  const errors = [];

  const result = async (path) => {
    const r = await api.json(path);
    if (!r.success) throw new Error(`${path}: ${JSON.stringify(r.errors)}`);
    return r.result;
  };
  // Paginated list endpoints (page/per_page style).
  const all = async (path) => {
    const out = [];
    for (let page = 1; ; page++) {
      const sep = path.includes("?") ? "&" : "?";
      const r = await api.json(`${path}${sep}page=${page}&per_page=50`);
      if (!r.success) throw new Error(`${path}: ${JSON.stringify(r.errors)}`);
      out.push(...(r.result ?? []));
      const info = r.result_info;
      if (!info || !info.total_pages || page >= info.total_pages) break;
    }
    return out;
  };
  const section = async (file, fn) => {
    try {
      files[file] = await fn();
    } catch (e) {
      errors.push(`${file}: ${e.message}`);
    }
  };

  // ---- Account ------------------------------------------------------------

  await section("account/registrar.json", async () =>
    json(
      (await result(`/accounts/${A}/registrar/domains`))
        .map((d) =>
          pick(d, ["name", "current_registrar", "auto_renew", "locked", "privacy",
                   "expires_at", "name_servers", "ds_records"]),
        ),
    ),
  );

  await section("account/workers.json", async () => {
    const scripts = await result(`/accounts/${A}/workers/scripts`);
    const out = [];
    for (const s of scripts) {
      const w = pick(s, ["id", "has_assets", "compatibility_date", "handlers", "logpush", "usage_model"]);
      w.name = w.id; delete w.id;
      w.workers_dev = await result(`/accounts/${A}/workers/scripts/${s.id}/subdomain`);
      // Workers Builds (git) configuration. Optional: not every token can read it.
      try {
        const t = await result(`/accounts/${A}/builds/workers/${s.tag}/triggers`);
        w.builds = t.map((x) => ({
          ...pick(x, ["build_command", "deploy_command", "root_directory", "branch_includes",
                      "branch_excludes", "path_includes", "path_excludes", "build_caching_enabled"]),
          repo: `${x.repo_connection?.provider_account_name}/${x.repo_connection?.repo_name}`,
        }));
      } catch {
        w.builds = "unreadable with this token";
      }
      out.push(w);
    }
    const domains = (await result(`/accounts/${A}/workers/domains`))
      .map((d) => pick(d, ["hostname", "service", "environment", "enabled", "previews_enabled"]));
    return json({ scripts: out, custom_domains: domains });
  });

  await section("account/email-destinations.json", async () =>
    json(
      (await all(`/accounts/${A}/email/routing/addresses`))
        .map((d) => pick(d, ["email", "verified"])),
    ),
  );

  await section("account/web-analytics.json", async () =>
    json(
      (await result(`/accounts/${A}/rum/site_info/list`))
        .map((s) => ({
          zone_name: s.ruleset?.zone_name,
          enabled: s.ruleset?.enabled,
          lite: s.ruleset?.lite,
          auto_install: s.auto_install,
        })),
    ),
  );

  // ---- Zones --------------------------------------------------------------

  const zones = await all(`/zones?account.id=${A}`).catch((e) => {
    errors.push(`zones: ${e.message}`);
    return [];
  });

  for (const z of zones) {
    const Z = z.id;
    const dir = z.name;

    files[`${dir}/zone.json`] = json({
      ...pick(z, ["name", "status", "paused", "type", "name_servers"]),
      plan: z.plan?.name,
    });

    await section(`${dir}/dns.json`, async () =>
      json(
        (await all(`/zones/${Z}/dns_records`))
          .map((r) =>
            omit(r, ["id", "zone_id", "zone_name", "created_on", "modified_on", "meta",
                     "proxiable", "comment_modified_on", "tags_modified_on"]),
          ),
      ),
    );

    // BIND export: human-readable. Drop the ';;' header (it carries an export
    // timestamp) and the SOA record (Cloudflare bumps its serial by itself, and
    // generates the SOA on import anyway).
    await section(`${dir}/dns.zone`, async () =>
      (await api.text(`/zones/${Z}/dns_records/export`))
        .split("\n")
        .filter((l) => !l.startsWith(";;") && !/\sIN\s+SOA\s/.test(l))
        .join("\n")
        .replace(/^\n+/, "")
        .replace(/\n*$/, "\n"),
    );

    await section(`${dir}/settings.json`, async () =>
      json(Object.fromEntries((await result(`/zones/${Z}/settings`)).map((s) => [s.id, s.value]))),
    );

    await section(`${dir}/dnssec.json`, async () =>
      json(omit(await result(`/zones/${Z}/dnssec`), ["modified_on"])),
    );

    await section(`${dir}/rules.json`, async () => {
      const list = (await result(`/zones/${Z}/rulesets`)).filter((r) => r.kind === "zone");
      const out = [];
      for (const r of list) {
        const full = await result(`/zones/${Z}/rulesets/${r.id}`);
        out.push({
          ...pick(full, ["name", "phase", "kind", "description"]),
          rules: (full.rules ?? []).map((x) =>
            pick(x, ["description", "expression", "action", "action_parameters", "enabled"]),
          ),
        });
      }
      return json(out);
    });

    await section(`${dir}/email-routing.json`, async () => {
      const settings = await result(`/zones/${Z}/email/routing`);
      // The catch-all also appears in the rules list; keep it only under catch_all.
      const rules = (await all(`/zones/${Z}/email/routing/rules`))
        .filter((r) => !(r.matchers ?? []).some((m) => m.type === "all"))
        .map((r) => pick(r, ["name", "enabled", "priority", "matchers", "actions"]));
      const catchAll = pick(await result(`/zones/${Z}/email/routing/rules/catch_all`),
                            ["enabled", "matchers", "actions"]);
      return json({ ...pick(settings, ["enabled", "status"]), rules, catch_all: catchAll });
    });
  }

  return { files, errors };
}

// Token health. tok is the `result` of a tokens/verify call. Returns a list of
// problems (empty when healthy) and a list of informational notes.
export function tokenHealth(tok, now = Date.now(), warnDays = 30) {
  const problems = [];
  const notes = [];
  if (!tok?.expires_on) {
    notes.push("The token has no expiry date. That works, but a 1-year expiry is safer; " +
               "this check will then warn before it lapses.");
    return { problems, notes };
  }
  const expires = new Date(tok.expires_on);
  const days = Math.floor((expires.getTime() - now) / 86_400_000);
  const when = expires.toISOString().slice(0, 10);
  if (days <= warnDays) {
    problems.push(`The Cloudflare snapshot token expires on ${when} (${days} days). ` +
                  "Roll it (or create a new one) in Cloudflare, then update the " +
                  "CLOUDFLARE_SNAPSHOT_TOKEN secret.");
  } else {
    notes.push(`Token expires on ${when} (${days} days).`);
  }
  return { problems, notes };
}

// ---------------------------------------------------------------------------
// Node entry point.
// ---------------------------------------------------------------------------

async function main() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) {
    console.error("Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.");
    process.exit(2);
  }
  const base = "https://api.cloudflare.com/client/v4";
  const headers = { Authorization: `Bearer ${token}` };
  const api = {
    json: async (p) => (await fetch(base + p, { headers })).json(),
    text: async (p) => {
      const r = await fetch(base + p, { headers });
      if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
      return r.text();
    },
  };

  // Check the token first, so a bad secret gives one clear error.
  // Account-owned tokens verify under the account; user tokens under /user.
  const verify = async (p) => (await api.json(p)).result;
  let tok = await verify(`/accounts/${account}/tokens/verify`);
  if (tok?.status !== "active") tok = await verify("/user/tokens/verify");
  if (tok?.status !== "active") {
    console.error("Cloudflare rejected the token: check the CLOUDFLARE_SNAPSHOT_TOKEN secret " +
                  "(it must be the API token value, starting cfat_), and that it is active.");
    process.exit(1);
  }
  const warnDays = Number(process.env.SNAPSHOT_TOKEN_WARN_DAYS || 30);
  const health = tokenHealth(tok, Date.now(), warnDays);
  for (const n of health.notes) console.log(n);
  for (const p of health.problems) console.log(`::warning::${p}`);
  if (health.problems.length && process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT,
                     `health<<__HEALTH__\n${health.problems.join("\n")}\n__HEALTH__\n`);
  }

  const { files, errors } = await collect(api, account);

  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "snapshot", "cloudflare");
  // A zone that no longer exists should disappear from the snapshot, so clear
  // zone folders first, but only if the zone list itself was read successfully.
  if (!errors.some((e) => e.startsWith("zones:"))) {
    const { readdir } = await import("node:fs/promises");
    for (const d of await readdir(root).catch(() => [])) {
      if (d !== "account" && !Object.keys(files).some((f) => f.startsWith(d + "/"))) {
        await rm(join(root, d), { recursive: true, force: true });
      }
    }
  }
  for (const [rel, content] of Object.entries(files)) {
    const path = join(root, rel);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  console.log(`Wrote ${Object.keys(files).length} files to snapshot/cloudflare/`);
  if (errors.length) {
    console.error("Some sections failed (previous files kept):\n  " + errors.join("\n  "));
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
