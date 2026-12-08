// GitHub reader for the Foreman dashboard: pull requests, recent merges, Actions or Deployments
// based environments and issues. Read only. The token is chosen per repository from the gh sign-ins
// (or GH_TOKEN) and kept in memory.

import { Flaky, SourceError, chunk, daysAgo, firstLine, limiter, makeGate, nodes, request, run, unique, withRetry } from "./common.mjs";

export const BOT = /devin|copilot|\[bot\]|github-actions|dependabot|renovate/i;

const PR_FIELDS = `number title url state isDraft createdAt updatedAt mergedAt closedAt baseRefName headRefName
  mergeable mergeStateStatus reviewDecision additions deletions changedFiles
  autoMergeRequest { enabledAt }
  author { login ... on User { name } }
  mergeCommit { oid }
  reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login name } ... on Team { slug } } } }
  latestOpinionatedReviews(first: 15) { nodes { state submittedAt commit { oid } author { login } } }
  latestReviews(first: 20) { nodes { state submittedAt commit { oid } author { login } } }
  reviewThreads(first: 60) { nodes { isResolved isOutdated path
    first: comments(first: 1) { nodes { author { login } createdAt } }
    last: comments(last: 1) { nodes { author { login } createdAt } } } }
  commits(last: 1) { nodes { commit { oid committedDate
    statusCheckRollup { state contexts(first: 60) { nodes { __typename
      ... on CheckRun { name status conclusion detailsUrl }
      ... on StatusContext { context state targetUrl } } } } } } }
  closingIssuesReferences(first: 5) { nodes { number } }`;

const MERGED_FIELDS = `number title url createdAt mergedAt baseRefName headRefName author { login ... on User { name } } mergeCommit { oid }
  closingIssuesReferences(first: 5) { nodes { number } }`;

function tokenEnv() {
  const env = { ...process.env };
  delete env.GH_TOKEN;
  delete env.GITHUB_TOKEN;
  delete env.GH_ENTERPRISE_TOKEN;
  return env;
}

export function summariseChecks(contexts) {
  let passed = 0;
  let failed = 0;
  let pending = 0;
  const failing = [];
  const running = [];
  for (const context of contexts) {
    if (context.__typename === "CheckRun") {
      if (context.status !== "COMPLETED") { pending += 1; running.push(context.name); }
      else if (["SUCCESS", "NEUTRAL", "SKIPPED"].includes(context.conclusion)) passed += 1;
      else { failed += 1; failing.push({ name: context.name, url: context.detailsUrl ?? undefined }); }
    } else if (context.__typename === "StatusContext") {
      if (["PENDING", "EXPECTED"].includes(context.state)) { pending += 1; running.push(context.context); }
      else if (context.state === "SUCCESS") passed += 1;
      else { failed += 1; failing.push({ name: context.context, url: context.targetUrl ?? undefined }); }
    }
  }
  const state = failed ? "failing" : pending ? "running" : passed ? "passing" : "none";
  // The stop gate matches a lane's relevant checks by name, so every failing and running name is kept, not only the first few.
  return { passed, failed, pending, state, failing, running };
}

// One pull request in the dashboard's change request shape, with the review stage worked out the way
// a reviewer would: draft, changes asked, waiting for approvals, blocked by CI or threads, or ready.
export function shapePr(pr, { me, required, main, source = "github" }) {
  const author = pr.author?.login ?? "ghost";
  const reviews = nodes(pr.latestOpinionatedReviews).filter((review) => review.author && review.author.login !== author);
  const approvers = unique(reviews.filter((review) => review.state === "APPROVED").map((review) => review.author.login));
  const changers = unique(reviews.filter((review) => review.state === "CHANGES_REQUESTED").map((review) => review.author.login));
  const requested = unique(nodes(pr.reviewRequests).map((entry) => entry.requestedReviewer?.login ?? (entry.requestedReviewer?.slug ? `@${entry.requestedReviewer.slug}` : null)));
  const open = nodes(pr.reviewThreads).filter((thread) => !thread.isResolved);
  const waiting = open.filter((thread) => nodes(thread.last)[0]?.author?.login !== author).length;
  const lastCommentAt = nodes(pr.reviewThreads).map((thread) => nodes(thread.last)[0]?.createdAt).filter(Boolean).sort().pop();
  const commit = nodes(pr.commits)[0]?.commit;
  const checks = summariseChecks(nodes(commit?.statusCheckRollup?.contexts));
  const conflicts = pr.mergeable === "CONFLICTING";
  const stacked = Boolean(main && pr.baseRefName && pr.baseRefName !== main);
  const state = pr.state === "MERGED" ? "merged" : pr.state === "CLOSED" ? "closed" : "open";
  const blockers = [];
  if (checks.state === "failing") blockers.push(`CI failing (${checks.failed})`);
  if (checks.state === "none") blockers.push("No CI");
  if (conflicts) blockers.push("Conflicts");
  if (open.length) blockers.push(`${open.length} open thread${open.length === 1 ? "" : "s"}`);
  if (stacked) blockers.push(`Stacked on ${pr.baseRefName}`);
  if (pr.mergeStateStatus === "BEHIND") blockers.push("Behind base");
  const need = Math.max(0, required ?? 1);
  const stage = state !== "open" ? state
    : pr.isDraft ? "draft"
      : changers.length ? "changes"
        : approvers.length < need ? "review"
          : blockers.length ? "blocked" : "ready";
  const mine = Boolean(me && author.toLowerCase() === me.toLowerCase());
  const lastPushAt = commit?.committedDate ?? undefined;
  // A review was left on the current head when its commit is the head. Commit dates cannot tell: a
  // commit made before a review can be pushed after it. Unknown either side counts as on the head.
  const onHead = (review) => !commit?.oid || !review.commit?.oid || review.commit.oid === commit.oid;
  const recheckBy = unique(reviews.filter((review) => review.state === "CHANGES_REQUESTED" && !onHead(review)).map((review) => review.author.login));
  // Per reviewer, what nudges need: their verdict and when, the threads they opened that are still
  // open, which of those the author has not answered yet, and whether the author pushed since.
  const reviewers = {};
  const person = (login) => (reviewers[login] ??= { state: undefined, at: undefined, open: 0, unanswered: 0, files: [], unansweredFiles: [] });
  for (const review of reviews) {
    const entry = person(review.author.login);
    entry.state = review.state === "APPROVED" ? "approved" : review.state === "CHANGES_REQUESTED" ? "changes" : "commented";
  }
  const reviewedAt = {};
  for (const review of [...nodes(pr.latestReviews), ...reviews]) {
    const login = review.author?.login;
    if (!login || login === author || BOT.test(login) || !review.submittedAt) continue;
    if (reviewedAt[login] && reviewedAt[login].submittedAt >= review.submittedAt) continue;
    reviewedAt[login] = review;
    const entry = person(login);
    entry.state ??= "commented";
    entry.at = review.submittedAt;
    entry.onHead = onHead(review);
  }
  for (const thread of open) {
    const first = nodes(thread.first)[0];
    const opener = first?.author?.login;
    if (!opener || opener === author) continue;
    const entry = person(opener);
    entry.open += 1;
    if (first.createdAt && (!entry.at || first.createdAt > entry.at)) entry.at = first.createdAt;
    if (thread.path && !entry.files.includes(thread.path)) entry.files.push(thread.path);
    if (nodes(thread.last)[0]?.author?.login !== author) {
      entry.unanswered += 1;
      if (thread.path && !entry.unansweredFiles.includes(thread.path)) entry.unansweredFiles.push(thread.path);
    }
  }
  for (const entry of Object.values(reviewers)) {
    entry.pushedSince = entry.onHead !== undefined ? !entry.onHead : Boolean(entry.at && lastPushAt && lastPushAt > entry.at);
    delete entry.onHead;
  }
  return {
    source,
    id: String(pr.number),
    number: pr.number,
    url: pr.url,
    ref: `#${pr.number}`,
    nativeTerm: "pull request",
    title: pr.title,
    author,
    authorName: pr.author?.name || undefined,
    bot: BOT.test(author),
    mine,
    reviewRequested: Boolean(me && requested.some((login) => login.toLowerCase() === me.toLowerCase())),
    requested,
    approvers,
    changers,
    recheckBy,
    recheck: changers.length > 0 && changers.every((login) => recheckBy.includes(login)),
    draft: Boolean(pr.isDraft),
    state,
    stage,
    blockers,
    head: pr.headRefName,
    base: pr.baseRefName,
    sha: commit?.oid,
    checks,
    approvals: { have: approvers.length, need },
    changesRequested: changers.length > 0,
    threads: { unresolved: open.length, waitingOnAuthor: waiting },
    conflicts,
    stacked,
    mergeState: pr.mergeStateStatus ?? undefined,
    size: { additions: pr.additions ?? 0, deletions: pr.deletions ?? 0, files: pr.changedFiles ?? 0 },
    createdAt: pr.createdAt,
    updatedAt: pr.updatedAt,
    mergedAt: pr.mergedAt ?? undefined,
    mergeCommit: pr.mergeCommit?.oid ?? undefined,
    lastPushAt,
    lastCommentAt,
    reviewers,
    autoMerge: Boolean(pr.autoMergeRequest),
    issues: nodes(pr.closingIssuesReferences).map((issue) => String(issue.number)),
    read: new Date().toISOString(),
  };
}

export function githubClient({ host = "github.com", owner, name }) {
  const api = host === "github.com" ? "https://api.github.com" : `https://${host}/api/v3`;
  const graphqlUrl = host === "github.com" ? "https://api.github.com/graphql" : `https://${host}/api/graphql`;
  const label = host === "github.com" ? "GitHub" : `GitHub (${host})`;
  const gate = makeGate(label);
  const limit = limiter(4);
  let chosen = null;
  const headers = (token) => ({ authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "cohortex-foreman-dashboard", "x-github-api-version": "2022-11-28" });

  async function candidates() {
    const list = [];
    for (const variable of host === "github.com" ? ["GH_TOKEN", "GITHUB_TOKEN"] : ["GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"]) {
      if (process.env[variable]) list.push({ token: process.env[variable], label: variable });
    }
    let accounts = [];
    try {
      const status = JSON.parse(await run("gh", ["auth", "status", "--hostname", host, "--json", "hosts"], { env: tokenEnv() }));
      accounts = (status.hosts?.[host] ?? []).filter((account) => account.state === "success").sort((a, b) => Number(b.active) - Number(a.active));
    } catch {}
    for (const account of accounts) {
      try {
        const token = await run("gh", ["auth", "token", "--hostname", host, "--user", account.login], { env: tokenEnv() });
        if (token) list.push({ token, label: account.login });
      } catch {}
    }
    return list;
  }

  // The first sign-in that can read this repository wins, so a personal GH_TOKEN does not hide a
  // work account that has access. The choice is rechecked every 30 minutes or after a 401.
  async function pick() {
    if (chosen && Date.now() - chosen.at < 30 * 60_000) return chosen;
    const list = await candidates();
    if (!list.length) throw new SourceError("auth-expired", `No GitHub sign-in for ${host}. Run gh auth login --hostname ${host}.`);
    for (const candidate of list) {
      try {
        await request(`${api}/repos/${owner}/${name}`, { headers: headers(candidate.token), gate, name: label });
        const user = await request(`${api}/user`, { headers: headers(candidate.token), gate, name: label }).catch(() => null);
        chosen = { token: candidate.token, login: user?.login ?? candidate.label, name: user?.name ?? undefined, at: Date.now() };
        return chosen;
      } catch (error) {
        if (error instanceof SourceError && error.state === "rate-limited") throw error;
      }
    }
    throw new SourceError("auth-expired", `None of the GitHub sign-ins (${list.map((entry) => entry.label).join(", ")}) can read ${owner}/${name}.`);
  }

  const forget = () => { chosen = null; };

  const rest = (path, { allow404 = false } = {}) => limit(() => withRetry(async () => {
    const { token } = await pick();
    try {
      return await request(path.startsWith("https://") ? path : `${api}${path}`, { headers: headers(token), gate, name: label, onAuth: forget });
    } catch (error) {
      if (allow404 && error.status === 404) return null;
      throw error;
    }
  }));

  const graphql = (query, variables = {}) => limit(() => withRetry(async () => {
    const { token } = await pick();
    const reply = await request(graphqlUrl, { method: "POST", headers: headers(token), body: { query, variables }, gate, name: label, onAuth: forget, timeout: 45_000 });
    const errors = Array.isArray(reply?.errors) ? reply.errors : [];
    if (errors.some((error) => error.type === "RATE_LIMITED" || /rate limit/i.test(error.message ?? ""))) gate.pause();
    if (errors.some((error) => /timeout|something went wrong|loading/i.test(error.message ?? ""))) throw new Flaky(`${label} timed out on a query`);
    if (!reply?.data) throw new Error(`${label}: ${firstLine(errors[0]?.message ?? "no data")}`);
    return reply.data;
  }));

  const repoPath = `/repos/${owner}/${name}`;
  const searchRepo = `repo:${owner}/${name}`;

  async function viewer() {
    const { login, name: displayName } = await pick();
    return { login, name: displayName };
  }

  async function repoInfo() {
    const data = await graphql(`query($o:String!,$n:String!){ repository(owner:$o,name:$n){ defaultBranchRef { name target { oid }
      branchProtectionRule { requiredApprovingReviewCount } } } }`, { o: owner, n: name });
    const ref = data.repository?.defaultBranchRef;
    return { main: ref?.name, mainHead: ref?.target?.oid, requiredApprovals: ref?.branchProtectionRule?.requiredApprovingReviewCount ?? undefined };
  }

  async function branchHead(branch) {
    const data = await rest(`${repoPath}/branches/${encodeURIComponent(branch)}`, { allow404: true });
    return data?.commit?.sha;
  }

  async function searchNumbers(query, first = 100) {
    const data = await graphql(`query($q:String!,$f:Int!){ search(query:$q,type:ISSUE,first:$f){ nodes { ... on PullRequest { number } } } }`, { q: query, f: first });
    return nodes(data.search).map((node) => node.number).filter(Number.isInteger);
  }

  async function prsByNumber(numbers) {
    const out = [];
    for (const group of chunk(unique(numbers), 6)) {
      const body = group.map((number) => `p${number}: pullRequest(number: ${number}) { ${PR_FIELDS} }`).join("\n");
      const data = await graphql(`query($o:String!,$n:String!){ repository(owner:$o,name:$n){ ${body} } }`, { o: owner, n: name });
      for (const number of group) if (data.repository?.[`p${number}`]) out.push(data.repository[`p${number}`]);
    }
    return out;
  }

  async function prsByBranch(branches) {
    const out = new Map();
    for (const group of chunk(unique(branches), 5)) {
      const body = group.map((branch, index) => `b${index}: pullRequests(headRefName: ${JSON.stringify(branch)}, first: 2, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { ${PR_FIELDS} } }`).join("\n");
      const data = await graphql(`query($o:String!,$n:String!){ repository(owner:$o,name:$n){ ${body} } }`, { o: owner, n: name });
      group.forEach((branch, index) => out.set(branch, nodes(data.repository?.[`b${index}`])));
    }
    return out;
  }

  // Search queries stay under GitHub's 256 character limit, so a big team is split across several.
  function peopleQueries(prefix, logins) {
    const queries = [];
    let current = [];
    for (const login of logins) {
      const next = [...current, `author:${login}`];
      if (`${prefix} ${next.join(" ")}`.length > 250 && current.length) {
        queries.push(`${prefix} ${current.join(" ")}`);
        current = [`author:${login}`];
      } else {
        current = next;
      }
    }
    if (current.length) queries.push(`${prefix} ${current.join(" ")}`);
    return queries;
  }

  async function openChangeRequests({ me, team = [], branches = [], numbers = [], required, main }) {
    const prefix = `${searchRepo} is:pr is:open archived:false`;
    const queries = team.length
      ? [...peopleQueries(prefix, unique([me, ...team])), `${prefix} review-requested:${me}`]
      : [`${prefix} sort:updated-desc`, `${prefix} author:${me}`, `${prefix} review-requested:${me}`];
    const found = (await Promise.all(queries.map((query) => searchNumbers(query)))).flat();
    const byBranch = branches.length ? await prsByBranch(branches) : new Map();
    const fromBranches = [...byBranch.values()].flat();
    const loaded = await prsByNumber([...found, ...numbers].filter((number) => !fromBranches.some((pr) => pr.number === number)));
    const all = new Map();
    for (const pr of [...loaded, ...fromBranches]) all.set(pr.number, shapePr(pr, { me, required, main }));
    const branchMap = {};
    for (const [branch, list] of byBranch) branchMap[branch] = list.map((pr) => String(pr.number));
    return { changeRequests: [...all.values()], branchMap };
  }

  async function mergedChangeRequests({ me, team = [], main, days = 21 }) {
    const prefix = `${searchRepo} is:pr is:merged base:${main} merged:>=${daysAgo(days)}`;
    const queries = team.length ? peopleQueries(prefix, unique([me, ...team])) : [`${prefix} sort:updated-desc`];
    const results = await Promise.all(queries.map((query) => graphql(`query($q:String!){ search(query:$q,type:ISSUE,first:100){ nodes { ... on PullRequest { ${MERGED_FIELDS} } } } }`, { q: query })));
    const all = new Map();
    for (const pr of results.flatMap((data) => nodes(data.search))) {
      if (!pr.number) continue;
      all.set(pr.number, {
        source: "github", id: String(pr.number), number: pr.number, url: pr.url, ref: `#${pr.number}`, title: pr.title,
        author: pr.author?.login ?? "ghost", authorName: pr.author?.name || undefined,
        mine: Boolean(me && pr.author?.login?.toLowerCase() === me.toLowerCase()),
        head: pr.headRefName, base: pr.baseRefName, createdAt: pr.createdAt, mergedAt: pr.mergedAt, mergeCommit: pr.mergeCommit?.oid,
        issues: nodes(pr.closingIssuesReferences).map((issue) => String(issue.number)), state: "merged",
      });
    }
    return [...all.values()].sort((a, b) => String(b.mergedAt).localeCompare(String(a.mergedAt)));
  }

  // Where an environment is, from the workflows that deploy it. With a job name, only a run whose
  // matching job succeeded counts (a production workflow can run without reaching the apply step).
  async function workflowEnvironment(environment) {
    const runs = [];
    for (const workflow of environment.workflows ?? []) {
      const branch = environment.branch ? `&branch=${encodeURIComponent(environment.branch)}` : "";
      const data = await rest(`${repoPath}/actions/workflows/${encodeURIComponent(workflow)}/runs?per_page=15${branch}`, { allow404: true });
      for (const entry of data?.workflow_runs ?? []) runs.push({ ...entry, workflow });
    }
    runs.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const running = runs.find((entry) => entry.status !== "completed");
    const latest = runs.find((entry) => entry.status === "completed");
    let deployed = null;
    if (environment.job) {
      for (const entry of runs.filter((item) => item.status === "completed" && ["success", "failure"].includes(item.conclusion)).slice(0, 8)) {
        const jobs = await rest(`${repoPath}/actions/runs/${entry.id}/jobs?per_page=100`, { allow404: true });
        const job = (jobs?.jobs ?? []).find((item) => String(item.name).startsWith(environment.job) && item.conclusion === "success");
        if (job && (!deployed || String(job.completed_at) > deployed.at)) deployed = { sha: entry.head_sha, at: job.completed_at, url: job.html_url };
      }
    } else {
      const success = runs.find((entry) => entry.conclusion === "success");
      if (success) deployed = { sha: success.head_sha, at: success.updated_at, url: success.html_url };
    }
    return {
      environment: environment.name,
      head: deployed?.sha,
      at: deployed?.at,
      url: deployed?.url ?? latest?.html_url,
      state: running ? "running" : latest ? (latest.conclusion === "success" ? "succeeded" : latest.conclusion ?? "unknown") : "unknown",
      latest: latest ? { state: latest.conclusion, at: latest.updated_at, url: latest.html_url, sha: latest.head_sha } : undefined,
      running: running ? { at: running.created_at, url: running.html_url, sha: running.head_sha } : undefined,
      site: environment.url,
    };
  }

  // Without configured workflows, GitHub's own deployments name the environments.
  async function deploymentEnvironments() {
    const list = (await rest(`${repoPath}/deployments?per_page=60`, { allow404: true })) ?? [];
    const latest = new Map();
    for (const deployment of list) if (!latest.has(deployment.environment)) latest.set(deployment.environment, deployment);
    const out = [];
    for (const deployment of [...latest.values()].slice(0, 6)) {
      const statuses = (await rest(`${repoPath}/deployments/${deployment.id}/statuses?per_page=1`, { allow404: true })) ?? [];
      const status = statuses[0];
      out.push({
        environment: deployment.environment,
        head: deployment.sha,
        at: status?.created_at ?? deployment.created_at,
        url: status?.log_url || status?.target_url || undefined,
        site: status?.environment_url || undefined,
        state: status?.state === "success" ? "succeeded" : status?.state ?? "unknown",
      });
    }
    return out;
  }

  // Commits on the target branch that a deploy at `sha` does not include, up to 1000. `complete` is false
  // when there were more, so nothing is called deployed by mistake.
  const pendingCache = new Map();
  async function commitsNotIn(sha, target) {
    const key = `${sha}:${target}`;
    if (pendingCache.has(key)) return pendingCache.get(key);
    const shas = [];
    let ahead = 0;
    for (let page = 1; page <= 10; page += 1) {
      const compare = await rest(`${repoPath}/compare/${sha}...${target}?per_page=100&page=${page}`, { allow404: true });
      if (!compare) return null;
      ahead = compare.ahead_by ?? 0;
      for (const commit of compare.commits ?? []) shas.push(commit.sha);
      if (shas.length >= ahead || (compare.commits ?? []).length < 100) break;
    }
    const result = { pending: shas, behind: ahead, complete: shas.length >= ahead };
    if (pendingCache.size >= 8) pendingCache.delete(pendingCache.keys().next().value);
    pendingCache.set(key, result);
    return result;
  }

  // Every environment is compared with the integration branch head (`compareWith`, else the main
  // branch), whichever branch it was deployed from, so the page can say which merged changes are not
  // on it yet and which the running deploy will bring.
  async function environments({ environments: configured = [], main, mainHead }) {
    const list = configured.length ? await Promise.all(configured.map((environment) => workflowEnvironment(environment))) : await deploymentEnvironments();
    const heads = new Map();
    const headOf = (branch) => {
      if (!branch || (branch === main && mainHead)) return Promise.resolve(mainHead);
      if (!heads.has(branch)) heads.set(branch, branchHead(branch).catch(() => undefined));
      return heads.get(branch);
    };
    for (const environment of list) {
      const from = configured.find((entry) => entry.name === environment.environment)?.compareWith ?? main;
      const target = await headOf(from);
      environment.from = from;
      environment.target = target;
      if (!environment.head || !target) {
        environment.complete = false;
        environment.pending = [];
      } else {
        const result = await commitsNotIn(environment.head, target);
        environment.behind = result?.behind;
        environment.complete = Boolean(result?.complete);
        environment.pending = result?.pending ?? [];
      }
      if (environment.running?.sha && target && environment.running.sha !== environment.head) {
        const result = await commitsNotIn(environment.running.sha, target).catch(() => null);
        if (result?.complete) environment.running.pending = result.pending;
      }
    }
    return list.map((environment) => ({ source: "github", id: environment.environment, ...environment, read: new Date().toISOString() }));
  }

  // Pull requests by number in any state, for numbers a lane or work item names.
  async function changeRequestsByNumber({ numbers = [], me, required, main }) {
    return (await prsByNumber(numbers.map(Number).filter(Number.isInteger))).map((pr) => shapePr(pr, { me, required, main }));
  }

  async function issues({ me, numbers = [] }) {
    const prefix = `${searchRepo} is:issue`;
    const data = await graphql(`query($q:String!){ search(query:$q,type:ISSUE,first:60){ nodes { ... on Issue { number } } } }`, { q: `${prefix} is:open assignee:${me}` });
    const wanted = unique([...nodes(data.search).map((node) => node.number), ...numbers.map(Number).filter(Number.isInteger)]);
    const out = [];
    for (const group of chunk(wanted, 20)) {
      const body = group.map((number) => `i${number}: issue(number: ${number}) { number title url state stateReason updatedAt issueType { name } parent { number title }
        assignees(first: 3) { nodes { login name } } labels(first: 10) { nodes { name } } milestone { title dueOn } }`).join("\n");
      const reply = await graphql(`query($o:String!,$n:String!){ repository(owner:$o,name:$n){ ${body} } }`, { o: owner, n: name });
      for (const number of group) if (reply.repository?.[`i${number}`]) out.push(reply.repository[`i${number}`]);
    }
    return out;
  }

  // Inline reads for the page's viewer, so a pull request, issue, run or job log reads inside the dashboard.
  const who = (user) => user?.login ?? "ghost";
  const comment = (c) => ({ author: who(c.user), at: c.created_at, body: String(c.body ?? ""), path: c.path, line: c.line ?? c.original_line ?? undefined, reply: c.in_reply_to_id ?? undefined, id: c.id });

  async function pullDetail(number) {
    const [pr, files, comments, reviews, notes] = await Promise.all([
      rest(`${repoPath}/pulls/${number}`),
      rest(`${repoPath}/pulls/${number}/files?per_page=100`, { allow404: true }),
      rest(`${repoPath}/issues/${number}/comments?per_page=100`, { allow404: true }),
      rest(`${repoPath}/pulls/${number}/reviews?per_page=100`, { allow404: true }),
      rest(`${repoPath}/pulls/${number}/comments?per_page=100`, { allow404: true }),
    ]);
    return {
      kind: "pr", number, title: pr.title, url: pr.html_url, state: pr.merged_at ? "merged" : pr.state, draft: pr.draft, author: who(pr.user),
      head: pr.head?.ref, base: pr.base?.ref, sha: pr.head?.sha, body: String(pr.body ?? ""), at: pr.created_at,
      additions: pr.additions, deletions: pr.deletions, changedFiles: pr.changed_files,
      filesCut: (files ?? []).length < (pr.changed_files ?? 0), commentsCut: (comments ?? []).length >= 100 || (pr.comments ?? 0) > (comments ?? []).length,
      notesCut: (notes ?? []).length >= 100 || (pr.review_comments ?? 0) > (notes ?? []).length, reviewsCut: (reviews ?? []).length >= 100,
      files: (files ?? []).map((f) => ({ path: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: f.patch ? String(f.patch).slice(0, 60_000) : undefined })),
      comments: (comments ?? []).map(comment),
      reviews: (reviews ?? []).filter((r) => r.body || r.state !== "COMMENTED").map((r) => ({ author: who(r.user), state: r.state, at: r.submitted_at, body: String(r.body ?? "") })),
      notes: (notes ?? []).map(comment),
    };
  }

  async function issueDetail(number) {
    const [issue, comments] = await Promise.all([rest(`${repoPath}/issues/${number}`), rest(`${repoPath}/issues/${number}/comments?per_page=100`, { allow404: true })]);
    return {
      kind: "issue", number, title: issue.title, url: issue.html_url, state: issue.state, author: who(issue.user), at: issue.created_at,
      labels: (issue.labels ?? []).map((l) => (typeof l === "string" ? l : l.name)), assignees: (issue.assignees ?? []).map(who),
      body: String(issue.body ?? ""), comments: (comments ?? []).map(comment), commentsCut: (issue.comments ?? 0) > (comments ?? []).length,
    };
  }

  async function runDetail(id) {
    const [workflowRun, jobs] = await Promise.all([rest(`${repoPath}/actions/runs/${id}`), rest(`${repoPath}/actions/runs/${id}/jobs?per_page=100`, { allow404: true })]);
    return {
      kind: "run", id, title: workflowRun.display_title || workflowRun.name, name: workflowRun.name, url: workflowRun.html_url, state: workflowRun.conclusion ?? workflowRun.status,
      branch: workflowRun.head_branch, sha: workflowRun.head_sha, at: workflowRun.created_at, event: workflowRun.event,
      jobs: (jobs?.jobs ?? []).map((job) => ({ id: job.id, name: job.name, state: job.conclusion ?? job.status, url: job.html_url,
        steps: (job.steps ?? []).map((step) => ({ name: step.name, state: step.conclusion ?? step.status })) })),
    };
  }

  // The last lines of a job's log, which is where a failure explains itself.
  async function jobLog(id) {
    const job = await rest(`${repoPath}/actions/jobs/${id}`);
    const { token } = await pick();
    let text = "";
    try {
      // The log endpoint redirects to a signed storage address, which gets no GitHub token.
      let response = await fetch(`${api}${repoPath}/actions/jobs/${id}/logs`, { headers: headers(token), redirect: "manual", signal: AbortSignal.timeout(45_000) });
      const next = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
      if (next && /^https:/i.test(next)) response = await fetch(next, { signal: AbortSignal.timeout(45_000) });
      text = response.ok ? await response.text() : `GitHub answered ${response.status} for this log.`;
    } catch (error) {
      text = `The log did not load: ${firstLine(error?.message)}`;
    }
    const lines = text.split(/\r?\n/).map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, ""));
    return {
      kind: "job", id, title: job.name, url: job.html_url, state: job.conclusion ?? job.status, run: job.run_id,
      steps: (job.steps ?? []).map((step) => ({ name: step.name, state: step.conclusion ?? step.status })),
      log: lines.slice(-400).join("\n"), cut: Math.max(0, lines.length - 400),
    };
  }

  // One file at a revision, as a check annotation points at it.
  async function fileAt(ref, path) {
    const file = await rest(`${repoPath}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`);
    if (Array.isArray(file) || file?.type !== "file") throw Object.assign(new Error("That path is not a file."), { status: 404 });
    const text = file.encoding === "base64" ? Buffer.from(String(file.content ?? ""), "base64").toString("utf8") : "";
    return { kind: "file", id: ref, path, title: path, url: file.html_url, size: file.size, text: text.slice(0, 200_000), cut: text.length > 200_000 || (!text && file.size > 0) };
  }

  return { host, owner, name, viewer, repoInfo, branchHead, openChangeRequests, mergedChangeRequests, changeRequestsByNumber, environments, issues, pullDetail, issueDetail, runDetail, jobLog, fileAt, rest, graphql };
}
