#!/usr/bin/env node
/**
 * 25-Point AI-App Production Audit Scanner (Static Pre-Flight)
 * Usage: node audit-runner.mjs <target-repo-dir> [--json] [--out report.md]
 *
 * Designed for Lovable / Bolt / Replit / Next.js + Supabase + Stripe + Vercel repos.
 * Zero external dependencies — runs on Node 18+.
 */

import fs from "node:fs";
import path from "node:path";

const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  ".vercel",
  "coverage",
  ".turbo",
]);

const CODE_EXTS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".sql",
  ".json",
  ".env",
  ".html",
  ".toml",
]);

const CLIENT_DIR_HINTS = ["src/", "components/", "pages/", "app/", "client/", "public/"];
const SERVER_PATH_HINTS = [
  "/api/",
  "supabase/functions/",
  "server/",
  "route.ts",
  "route.js",
  "actions.ts",
  "actions.js",
  "webhook",
  "middleware.ts",
  "middleware.js",
];

function walk(dir, rootDir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, rootDir, files);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (
        CODE_EXTS.has(ext) ||
        entry.name.startsWith(".env") ||
        entry.name === ".gitignore" ||
        entry.name === "vercel.json"
      ) {
        files.push({
          full,
          rel: path.relative(rootDir, full).split(path.sep).join("/"),
          name: entry.name,
          ext,
        });
      }
    }
  }
  return files;
}

function isLikelyClientFile(rel) {
  const lower = rel.toLowerCase();
  if (lower.endsWith(".sql") || lower.endsWith(".json") || lower.startsWith(".env")) {
    return false;
  }
  if (SERVER_PATH_HINTS.some((h) => lower.includes(h))) return false;
  return CLIENT_DIR_HINTS.some((h) => lower.startsWith(h) || lower.includes(`/${h}`));
}

function stripComments(content, ext) {
  if (ext === ".sql") {
    return content
      .split("\n")
      .map((line) => line.replace(/--.*$/, ""))
      .join("\n");
  }
  if ([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"].includes(ext)) {
    // Strip block comments preserving line count, then single-line comments (avoiding http://)
    return content
      .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
      .split("\n")
      .map((line) => line.replace(/(^|[^:])\/\/.*$/, "$1"))
      .join("\n");
  }
  return content;
}

function findLineNumbers(content, regex) {
  const lines = content.split("\n");
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    if (regex.test(lines[i])) {
      hits.push({ line: i + 1, text: lines[i].trim().slice(0, 140) });
    }
  }
  return hits;
}

function scanRepo(targetDir) {
  const absDir = path.resolve(targetDir);
  if (!fs.existsSync(absDir)) {
    throw new Error(`Directory not found: ${absDir}`);
  }

  const files = walk(absDir, absDir);
  const findings = [];
  const passed = [];

  const addFinding = ({ id, severity, category, title, file, line, evidence, fix }) => {
    findings.push({ id, severity, category, title, file, line, evidence, fix });
  };

  // --- Check 1 & 2: .env files committed / .gitignore check ---
  const envFiles = files.filter(
    (f) => f.name.startsWith(".env") && !f.name.endsWith(".example") && !f.name.endsWith(".sample")
  );
  const gitignore = files.find((f) => f.rel === ".gitignore");
  const gitignoreText = gitignore ? fs.readFileSync(gitignore.full, "utf8") : "";

  if (envFiles.length > 0) {
    for (const ef of envFiles) {
      addFinding({
        id: "ENV-01",
        severity: "CRITICAL",
        category: "Secrets",
        title: "Live .env file present in repository directory",
        file: ef.rel,
        line: 1,
        evidence: ef.name,
        fix: "Remove .env from git tracking (`git rm --cached`), add `.env*` to .gitignore, and rotate any exposed keys.",
      });
    }
  }
  if (!gitignore || !/^\s*\.env/m.test(gitignoreText)) {
    addFinding({
      id: "ENV-02",
      severity: "HIGH",
      category: "Secrets",
      title: ".gitignore missing .env exclusion",
      file: gitignore ? ".gitignore" : "(missing)",
      line: 1,
      evidence: gitignore ? "No .env pattern found" : ".gitignore file missing",
      fix: "Add `.env`, `.env.local`, and `.env*.local` to `.gitignore`.",
    });
  } else {
    passed.push(".gitignore excludes .env files");
  }

  // Track SQL tables & RLS across all .sql files
  const createdTables = new Map(); // table -> { file, line }
  const rlsEnabledTables = new Set();
  let sawStripeWebhook = false;
  let stripeWebhookVerified = false;
  let sawVercelOrNextHeaders = false;

  const secretPatterns = [
    {
      id: "SEC-01",
      title: "Hardcoded Stripe secret key (`sk_live_` / `sk_test_`)",
      regex: /\bsk_(live|test)_[A-Za-z0-9]{16,}\b/,
      severity: "CRITICAL",
    },
    {
      id: "SEC-02",
      title: "Hardcoded Stripe webhook secret (`whsec_`)",
      regex: /\bwhsec_[A-Za-z0-9]{16,}\b/,
      severity: "CRITICAL",
    },
    {
      id: "SEC-03",
      title: "Hardcoded OpenAI / Anthropic API key",
      regex: /\b(sk-ant-[A-Za-z0-9\-_]{16,}|sk-proj-[A-Za-z0-9\-_]{16,}|sk-[A-Za-z0-9]{32,})\b/,
      severity: "CRITICAL",
    },
    {
      id: "SEC-04",
      title: "Publicly exposed secret env prefix (`VITE_*` / `NEXT_PUBLIC_*` with SECRET/SERVICE_ROLE)",
      regex: /\b(VITE_|NEXT_PUBLIC_)[A-Z0-9_]*(SERVICE_ROLE|SECRET|PRIVATE_KEY|WEBHOOK_SECRET)[A-Z0-9_]*/,
      severity: "CRITICAL",
    },
  ];

  for (const f of files) {
    const rawContent = fs.readFileSync(f.full, "utf8");
    const content = stripComments(rawContent, f.ext);
    const isClient = isLikelyClientFile(f.rel);

    // Secrets scan (skip example env placeholders)
    if (!f.name.endsWith(".example") && !f.name.endsWith(".sample")) {
      for (const pat of secretPatterns) {
        const hits = findLineNumbers(content, pat.regex);
        for (const hit of hits) {
          if (hit.text.includes("your_") || hit.text.includes("REPLACE_ME") || hit.text.includes("xxx")) continue;
          addFinding({
            id: pat.id,
            severity: pat.severity,
            category: "Secrets",
            title: pat.title,
            file: f.rel,
            line: hit.line,
            evidence: hit.text,
            fix: "Move secret to server-only environment variable (no NEXT_PUBLIC_/VITE_ prefix) and rotate the key.",
          });
        }
      }
    }

    // Client-side Supabase service_role or direct AI API call
    if (isClient) {
      const srHits = findLineNumbers(content, /SERVICE_ROLE|service_role/i);
      for (const hit of srHits) {
        addFinding({
          id: "SUPA-01",
          severity: "CRITICAL",
          category: "Supabase",
          title: "Supabase service_role referenced in client-side code",
          file: f.rel,
          line: hit.line,
          evidence: hit.text,
          fix: "Never import or reference service_role in browser code. Use anon key + strict RLS or move privileged work to a server route/Edge Function.",
        });
      }

      const aiBrowserHits = findLineNumbers(
        content,
        /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com/
      );
      for (const hit of aiBrowserHits) {
        addFinding({
          id: "SEC-05",
          severity: "HIGH",
          category: "Secrets",
          title: "Direct AI provider API call detected in client code",
          file: f.rel,
          line: hit.line,
          evidence: hit.text,
          fix: "Proxy AI API requests through a server route/Edge Function with authentication and rate limiting.",
        });
      }

      const xssHits = findLineNumbers(content, /dangerouslySetInnerHTML|innerHTML\s*=/);
      for (const hit of xssHits) {
        addFinding({
          id: "WEB-01",
          severity: "MEDIUM",
          category: "Security",
          title: "Potential XSS sink (`dangerouslySetInnerHTML` / `innerHTML`)",
          file: f.rel,
          line: hit.line,
          evidence: hit.text,
          fix: "Render via React JSX or sanitize with DOMPurify before injecting HTML.",
        });
      }
    }

    // SQL checks (Supabase RLS & permissive policies)
    if (f.ext === ".sql") {
      const lines = content.split("\n");
      lines.forEach((line, idx) => {
        const createMatch = line.match(
          /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?["`]?([a-zA-Z0-9_]+)["`]?/i
        );
        if (createMatch) {
          createdTables.set(createMatch[1].toLowerCase(), { file: f.rel, line: idx + 1 });
        }
        const rlsMatch = line.match(
          /alter\s+table\s+(?:only\s+)?(?:public\.)?["`]?([a-zA-Z0-9_]+)["`]?\s+enable\s+row\s+level\s+security/i
        );
        if (rlsMatch) {
          rlsEnabledTables.add(rlsMatch[1].toLowerCase());
        }
        if (/using\s*\(\s*true\s*\)/i.test(line) || /with\s+check\s*\(\s*true\s*\)/i.test(line)) {
          addFinding({
            id: "SUPA-03",
            severity: "CRITICAL",
            category: "Supabase",
            title: "Overly permissive RLS policy (`USING (true)` / `WITH CHECK (true)`)",
            file: f.rel,
            line: idx + 1,
            evidence: line.trim(),
            fix: "Scope policy to `auth.uid() = user_id` (or explicit org membership check) for private tables.",
          });
        }
      });
    }

    // Server/API checks: Auth body trust, Stripe webhook & price tampering
    if (!isClient && (f.ext === ".ts" || f.ext === ".js" || f.ext === ".mjs")) {
      // Unverified Stripe webhook
      if (/webhook/i.test(f.rel) && /stripe|checkout\.session\.completed/i.test(content)) {
        sawStripeWebhook = true;
        if (/constructEvent\s*\(/.test(content)) {
          stripeWebhookVerified = true;
          if (/req\.json\(\)/.test(content) && !/req\.text\(\)|rawBody|buffer/i.test(content)) {
            addFinding({
              id: "PAY-01",
              severity: "CRITICAL",
              category: "Stripe",
              title: "Stripe webhook parses JSON before signature verification",
              file: f.rel,
              line: 1,
              evidence: "Found req.json() without raw text/buffer body",
              fix: "Read raw body via `await req.text()` (App Router) or raw buffer before calling `stripe.webhooks.constructEvent()`.",
            });
          }
        } else {
          addFinding({
            id: "PAY-02",
            severity: "CRITICAL",
            category: "Stripe",
            title: "Stripe webhook missing signature verification (`constructEvent`)",
            file: f.rel,
            line: 1,
            evidence: "Webhook handler processes Stripe events without calling stripe.webhooks.constructEvent()",
            fix: "Verify the `stripe-signature` header using `stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET)`.",
          });
        }

        if (!/idempoten|processed_events|stripe_events|event\.id|onConflict|upsert/i.test(content)) {
          addFinding({
            id: "PAY-03",
            severity: "HIGH",
            category: "Stripe",
            title: "Stripe webhook lacks visible idempotency guard",
            file: f.rel,
            line: 1,
            evidence: "No event.id deduplication or upsert detected in webhook handler",
            fix: "Persist `event.id` in a `stripe_events` table (unique constraint) before fulfilling credits/subscriptions to prevent duplicate processing.",
          });
        }
      }

      // Client-controlled Stripe price/amount
      if (/checkout\.sessions\.create/.test(content)) {
        const priceTamper = findLineNumbers(
          content,
          /unit_amount\s*:\s*(body|req\.body|data|payload)\.|amount\s*:\s*(body|req\.body|data|payload)\./
        );
        for (const hit of priceTamper) {
          addFinding({
            id: "PAY-04",
            severity: "CRITICAL",
            category: "Stripe",
            title: "Stripe checkout trusts client-supplied price/amount",
            file: f.rel,
            line: hit.line,
            evidence: hit.text,
            fix: "Map a validated `planId` to a server-side Stripe `price_id` constant; never accept raw amounts from the client.",
          });
        }
      }

      // API route trusting body.userId without auth check
      if (
        (f.rel.includes("/api/") || f.rel.includes("server/")) &&
        /(body|req\.body)\.userId|user_id\s*=\s*(body|req\.body)/i.test(content) &&
        !/getUser\(|getSession\(|auth\(\)|verifyJwt|Authorization/i.test(content)
      ) {
        addFinding({
          id: "AUTH-01",
          severity: "CRITICAL",
          category: "Auth",
          title: "Server endpoint trusts client-supplied `userId` without verifying session",
          file: f.rel,
          line: 1,
          evidence: "Reads userId from request body without server-side auth verification",
          fix: "Derive user identity strictly from the verified server session (`supabase.auth.getUser()`), never from request body.",
        });
      }

      // Hardcoded localhost in non-test files
      if (!/test|spec/i.test(f.rel)) {
        const localHits = findLineNumbers(content, /http:\/\/localhost:\d+/);
        for (const hit of localHits) {
          if (/process\.env\./.test(hit.text)) continue;
          addFinding({
            id: "DEPLOY-01",
            severity: "MEDIUM",
            category: "Deploy",
            title: "Hardcoded `localhost` URL without env var override",
            file: f.rel,
            line: hit.line,
            evidence: hit.text,
            fix: "Read base URL from `process.env.NEXT_PUBLIC_APP_URL` / `APP_URL` and fail fast if unset in production.",
          });
        }
      }
    }

    // Security headers check
    if (
      (f.name === "vercel.json" || f.name.startsWith("next.config")) &&
      /X-Content-Type-Options|X-Frame-Options/i.test(content)
    ) {
      sawVercelOrNextHeaders = true;
    }
  }

  // Flag any SQL tables missing RLS
  for (const [table, loc] of createdTables.entries()) {
    if (!rlsEnabledTables.has(table)) {
      addFinding({
        id: "SUPA-02",
        severity: "CRITICAL",
        category: "Supabase",
        title: `Table \`${table}\` created without enabling Row-Level Security (RLS)`,
        file: loc.file,
        line: loc.line,
        evidence: `CREATE TABLE ${table} (no matching ENABLE ROW LEVEL SECURITY)`,
        fix: `Add \`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;\` and explicit per-operation policies.`,
      });
    } else {
      passed.push(`RLS enabled on table \`${table}\``);
    }
  }

  if (sawStripeWebhook && stripeWebhookVerified) {
    passed.push("Stripe webhook calls constructEvent()");
  }
  if (!sawVercelOrNextHeaders) {
    addFinding({
      id: "WEB-02",
      severity: "LOW",
      category: "Deploy",
      title: "Baseline HTTP security headers not configured in vercel.json / next.config",
      file: "(repo root)",
      line: 1,
      evidence: "No X-Content-Type-Options / X-Frame-Options headers detected",
      fix: "Add `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy` headers in `vercel.json` or `next.config`.",
    });
  } else {
    passed.push("Baseline HTTP security headers configured");
  }

  const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const f of findings) counts[f.severity]++;

  return { target: absDir, scannedFiles: files.length, counts, findings, passed };
}

function formatMarkdown(result) {
  const status =
    result.counts.CRITICAL > 0
      ? "NOT READY FOR PRODUCTION (Critical Blockers Found)"
      : result.counts.HIGH > 0
      ? "NEEDS HARDENING BEFORE LAUNCH"
      : "PASSING STATIC PRE-FLIGHT";

  const lines = [
    `# Automated Pre-Flight Audit Report`,
    `- **Target:** \`${path.basename(result.target)}\``,
    `- **Files Scanned:** ${result.scannedFiles}`,
    `- **Status:** **${status}**`,
    `- **Summary:** ${result.counts.CRITICAL} Critical · ${result.counts.HIGH} High · ${result.counts.MEDIUM} Medium · ${result.counts.LOW} Low`,
    ``,
  ];

  if (result.findings.length === 0) {
    lines.push(`## Findings\nNo automated static issues detected.\n`);
  } else {
    lines.push(`## Findings`, ``);
    lines.push(`| Severity | ID | Category | Location | Issue |`);
    lines.push(`|---|---|---|---|---|`);
    for (const f of result.findings) {
      lines.push(`| **${f.severity}** | \`${f.id}\` | ${f.category} | \`${f.file}:${f.line}\` | ${f.title} |`);
    }
    lines.push(``, `### Remediation Details`, ``);
    for (const f of result.findings) {
      lines.push(`- **[${f.severity}] ${f.id} — ${f.title}** (\`${f.file}:${f.line}\`)`);
      lines.push(`  - *Evidence:* \`${f.evidence}\``);
      lines.push(`  - *Fix:* ${f.fix}`);
    }
    lines.push(``);
  }

  if (result.passed.length > 0) {
    lines.push(`## Verified Checks`, ``);
    for (const p of result.passed) lines.push(`- [x] ${p}`);
    lines.push(``);
  }

  return lines.join("\n");
}

// CLI entrypoint
const args = process.argv.slice(2);
if (args.length === 0 || args.includes("--help")) {
  console.log("Usage: node audit-runner.mjs <repo-path> [--json] [--out <file.md>]");
  process.exit(0);
}

const target = args[0];
const asJson = args.includes("--json");
const outIdx = args.indexOf("--out");
const outFile = outIdx !== -1 ? args[outIdx + 1] : null;

const result = scanRepo(target);
const output = asJson ? JSON.stringify(result, null, 2) : formatMarkdown(result);

if (outFile) {
  fs.writeFileSync(outFile, output, "utf8");
  console.log(`Audit report written to ${outFile}`);
} else {
  console.log(output);
}
