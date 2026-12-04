// Jira issue reader for the Foreman dashboard's inline viewer. Read only, one issue at a time.
// The site comes from Foreman's profile; the account and API token come from the environment
// (JIRA_EMAIL and JIRA_API_TOKEN, or ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN) and never reach the page.

import { SourceError, limiter, makeGate, request, withRetry } from "./common.mjs";

export const JIRA_KEY = /^[A-Z][A-Z0-9_]{0,30}-\d{1,9}$/;

// Jira Cloud stores rich text as Atlassian Document Format. The page renders text only.
export function adfText(node) {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(adfText).join("");
  const inner = adfText(node.content);
  switch (node.type) {
    case "text": return String(node.text ?? "");
    case "hardBreak": return "\n";
    case "mention": return String(node.attrs?.text ?? "@someone");
    case "emoji": return String(node.attrs?.text ?? node.attrs?.shortName ?? "");
    case "inlineCard": case "blockCard": case "embedCard": return String(node.attrs?.url ?? "");
    case "listItem": return `- ${inner.trim()}\n`;
    case "codeBlock": return `${inner}\n\n`;
    case "rule": return "\n";
    case "paragraph": case "heading": case "blockquote": case "panel": case "table": case "tableRow": return `${inner.trim()}\n\n`;
    case "tableCell": case "tableHeader": return `${inner.trim()} | `;
    default: return inner;
  }
}
const textOf = (value) => (typeof value === "string" ? value : adfText(value)).replace(/\n{3,}/g, "\n\n").trim();

export function jiraClient({ site, env = process.env }) {
  let origin;
  try { origin = new URL(String(site ?? "")).origin; } catch {}
  if (!origin || !/^https:/.test(origin)) throw new SourceError("not-configured", "The Jira tracker needs a site such as https://example.atlassian.net in Foreman's profile");
  const email = env.JIRA_EMAIL || env.ATLASSIAN_EMAIL;
  const token = env.JIRA_API_TOKEN || env.ATLASSIAN_API_TOKEN;
  const gate = makeGate("Jira");
  const limit = limiter(2);
  const jira = (path) => {
    if (!email || !token) throw new SourceError("not-configured", "Set JIRA_EMAIL and JIRA_API_TOKEN where the dashboard starts to read Jira issues here");
    return limit(() => withRetry(() => request(`${origin}${path}`, {
      headers: { authorization: `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`, accept: "application/json" }, gate, name: "Jira", follow: false,
    })));
  };

  async function issue(key) {
    if (!JIRA_KEY.test(String(key))) throw Object.assign(new Error("That is not a Jira issue key."), { status: 404 });
    const fields = "summary,status,issuetype,assignee,reporter,labels,created,description,comment";
    const reply = await jira(`/rest/api/3/issue/${encodeURIComponent(key)}?fields=${fields}`);
    const f = reply?.fields ?? {};
    const comments = f.comment?.comments ?? [];
    return {
      source: "Jira", kind: "work", id: reply?.key ?? key, title: f.summary, url: `${origin}/browse/${encodeURIComponent(reply?.key ?? key)}`,
      state: f.status?.name, type: f.issuetype?.name, author: f.reporter?.displayName, assignees: f.assignee ? [f.assignee.displayName] : [],
      at: f.created, labels: f.labels ?? [],
      body: textOf(f.description),
      comments: comments.map((c) => ({ author: c.author?.displayName, at: c.created, body: textOf(c.body) })),
      commentsCut: (f.comment?.total ?? comments.length) > comments.length,
    };
  }

  return { origin, issue };
}
