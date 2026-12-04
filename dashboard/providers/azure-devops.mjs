// Azure Boards reader for the Foreman dashboard: the team's current sprint, the ranked backlog, items
// waiting for acceptance, iterations and team members. Read only. The token comes from `az` and is
// kept in memory for 30 minutes.

import { SourceError, chunk, firstLine, limiter, makeGate, request, run, unique, withRetry } from "./common.mjs";

export const ADO_RESOURCE = "499b84ac-1321-427f-aa17-267ca6975798";
const q = (value) => `'${String(value).replace(/'/g, "''")}'`;
const inList = (list) => list.map(q).join(", ");

// Azure Boards stores rich text as HTML. The page renders text only, so markup never reaches it.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
export function htmlText(html) {
  return String(html ?? "")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/(p|div|li|h\d|tr)\s*>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (all, code) => {
      if (code[0] === "#") {
        const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isInteger(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "\ufffd";
      }
      return ENTITIES[code.toLowerCase()] ?? all;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// The dashboard's columns, from a state's own category first and its name second, so a process with
// custom states still lands somewhere sensible. A profile can map any state by name.
export function columnFor(state, category, overrides = {}) {
  if (overrides[state]) return overrides[state];
  if (/block|dependen|on hold|imped/i.test(state)) return "blocked";
  if (/uat|accept|ready for (live|release|prod)|sign.?off|verify/i.test(state)) return "accepting";
  if (/test|qa|review|resolved/i.test(state)) return "testing";
  if (category === "Completed" || /done|closed|released|live/i.test(state)) return "done";
  if (category === "InProgress" || category === "Resolved" || /progress|active|doing|develop/i.test(state)) return "doing";
  return "todo";
}

export function adoClient({ org, project, team, areaPath, tenant, repository, resource = ADO_RESOURCE, types = [], activeStates = [], backlogStates = [], backlogSize = 40, columns = {} }) {
  if (!org || !project) throw new SourceError("not-configured", "Azure Boards needs an organization and a project");
  const base = String(org).replace(/\/+$/, "");
  const gate = makeGate("Azure DevOps");
  const limit = limiter(4);
  let token = null;
  let tokenAt = 0;
  let inflight = null;
  let meta = null;

  function getToken() {
    if (token && Date.now() - tokenAt < 30 * 60_000) return Promise.resolve(token);
    const args = ["account", "get-access-token", "--resource", resource, "--query", "accessToken", "-o", "tsv"];
    if (tenant) args.push("--tenant", tenant);
    inflight ??= run("az", args, { timeout: 90_000 })
      .then((value) => {
        if (!value) throw new SourceError("auth-expired", "az returned no token. Run az login.");
        token = value;
        tokenAt = Date.now();
        return value;
      })
      .catch((error) => {
        if (error instanceof SourceError) throw error;
        throw new SourceError("auth-expired", `Azure sign-in failed: ${firstLine(error.message)}. Run az login${tenant ? ` --tenant ${tenant}` : ""}.`);
      })
      .finally(() => { inflight = null; });
    return inflight;
  }

  const forget = () => { token = null; };
  // Azure DevOps answers an expired token with a redirect to its sign-in page, so redirects are failures.
  const ado = (path, options = {}) => limit(() => withRetry(async () => {
    const bearer = await getToken();
    return request(`${base}${path}`, { ...options, headers: { authorization: `Bearer ${bearer}`, accept: "application/json" }, gate, name: "Azure DevOps", onAuth: forget, follow: false });
  }));

  const projectPath = `/${encodeURIComponent(project)}`;
  const teamPath = team ? `${projectPath}/${encodeURIComponent(team)}` : projectPath;
  const itemUrl = (id) => `${base}/${encodeURIComponent(project)}/_workitems/edit/${id}`;
  const wiql = async (query, top = 200) => {
    const reply = await ado(`${projectPath}/_apis/wit/wiql?$top=${top}&api-version=7.1`, { method: "POST", body: { query } });
    return (reply?.workItems ?? []).map((item) => item.id);
  };

  async function loadMeta() {
    if (meta) return meta;
    const reply = await ado(`${projectPath}/_apis/wit/workitemtypes?api-version=7.1`);
    const out = { types: {}, states: {} };
    for (const type of reply?.value ?? []) {
      if (type.isDisabled) continue;
      out.types[type.name] = type.color ? `#${type.color}` : undefined;
      out.states[type.name] = Object.fromEntries((type.states ?? []).map((state) => [state.name, { color: state.color ? `#${state.color}` : undefined, category: state.category }]));
    }
    meta = out;
    return out;
  }

  async function batch(ids, extra = { $expand: "Relations" }) {
    const out = [];
    for (const group of chunk(unique(ids), 200)) {
      const reply = await ado(`/_apis/wit/workitemsbatch?api-version=7.1`, { method: "POST", body: { ids: group, errorPolicy: "Omit", ...extra } });
      out.push(...(reply?.value ?? []).filter(Boolean));
    }
    return out;
  }

  function prLinks(relations) {
    const out = [];
    for (const relation of relations ?? []) {
      const name = relation.attributes?.name ?? "";
      const url = String(relation.url ?? "");
      if (name === "GitHub Pull Request") {
        const match = url.match(/%2f(\d+)$/i);
        if (match) out.push({ provider: "github", number: match[1] });
      } else if (name === "Pull Request" || /vstfs:\/\/\/Git\/PullRequestId/i.test(url)) {
        const match = decodeURIComponent(url).match(/\/(\d+)$/);
        if (match) out.push({ provider: "azure-devops", number: match[1] });
      }
    }
    return out;
  }

  function shape(item, typesMeta) {
    const fields = item.fields ?? {};
    const assignee = fields["System.AssignedTo"];
    const state = fields["System.State"];
    const type = fields["System.WorkItemType"];
    const stateMeta = typesMeta.states[type]?.[state];
    return {
      source: "azure-devops",
      id: String(item.id),
      url: itemUrl(item.id),
      ref: `AB#${item.id}`,
      title: fields["System.Title"],
      type,
      typeColor: typesMeta.types[type],
      state,
      stateColor: stateMeta?.color,
      category: stateMeta?.category,
      column: columnFor(state, stateMeta?.category, columns),
      assignee: assignee ? { name: assignee.displayName, id: String(assignee.uniqueName ?? "").toLowerCase() } : null,
      iteration: fields["System.IterationPath"],
      rank: fields["Microsoft.VSTS.Common.BacklogPriority"] ?? fields["Microsoft.VSTS.Common.StackRank"] ?? undefined,
      priority: fields["Microsoft.VSTS.Common.Priority"] ?? undefined,
      effort: fields["Microsoft.VSTS.Scheduling.Effort"] ?? fields["Microsoft.VSTS.Scheduling.StoryPoints"] ?? undefined,
      tags: fields["System.Tags"] ? String(fields["System.Tags"]).split(";").map((tag) => tag.trim()).filter(Boolean) : [],
      changedAt: fields["System.ChangedDate"],
      stateChangedAt: fields["Microsoft.VSTS.Common.StateChangeDate"] ?? undefined,
      parent: fields["System.Parent"] ? String(fields["System.Parent"]) : undefined,
      links: prLinks(item.relations),
      read: new Date().toISOString(),
    };
  }

  const typeClause = () => (types.length ? ` AND [System.WorkItemType] IN (${inList(types)})` : "");
  const areaClause = () => (areaPath ? ` AND [System.AreaPath] UNDER ${q(areaPath)}` : "");

  // One read of everything the page shows: sprint, the next sprint, ranked backlog, items waiting for
  // acceptance from older sprints, what I'm assigned, and any items lanes or pull requests point at.
  async function load({ me, extraIds = [] } = {}) {
    const [typesMeta, iterationsReply] = await Promise.all([
      loadMeta(),
      team ? ado(`${teamPath}/_apis/work/teamsettings/iterations?api-version=7.1`) : Promise.resolve({ value: [] }),
    ]);
    const iterations = iterationsReply?.value ?? [];
    const current = iterations.find((entry) => entry.attributes?.timeFrame === "current") ?? null;
    const next = iterations.find((entry) => entry.attributes?.timeFrame === "future") ?? null;
    const scope = `[System.TeamProject] = @project${typeClause()}${areaClause()}`;
    const waitingStates = unique([...activeStates.filter((state) => columnFor(state, undefined, columns) === "accepting")]);
    const [sprintIds, backlogIds, waitingIds, mineIds] = await Promise.all([
      current ? wiql(`SELECT [System.Id] FROM workitems WHERE ${scope} AND [System.IterationPath] = ${q(current.path)} AND [System.State] <> 'Removed'`) : [],
      backlogStates.length || current
        ? wiql(`SELECT [System.Id] FROM workitems WHERE ${scope}${backlogStates.length ? ` AND [System.State] IN (${inList(backlogStates)})` : " AND [System.StateCategory] = 'Proposed'"}${current ? ` AND [System.IterationPath] <> ${q(current.path)}` : ""} ORDER BY [Microsoft.VSTS.Common.BacklogPriority]`, backlogSize).catch(() => [])
        : [],
      waitingStates.length ? wiql(`SELECT [System.Id] FROM workitems WHERE ${scope} AND [System.State] IN (${inList(waitingStates)}) ORDER BY [System.ChangedDate] DESC`, 200) : [],
      wiql(`SELECT [System.Id] FROM workitems WHERE [System.TeamProject] = @project AND [System.AssignedTo] = @me AND [System.State] NOT IN ('Removed', 'Closed', 'Done') ORDER BY [System.ChangedDate] DESC`, 60).catch(() => []),
    ]);
    const ids = unique([...sprintIds, ...backlogIds, ...waitingIds, ...mineIds, ...extraIds.map(Number).filter(Number.isInteger)]);
    const items = (await batch(ids)).map((item) => shape(item, typesMeta));
    const parentIds = unique(items.map((item) => item.parent).filter((id) => id && !items.some((item) => item.id === id)));
    const parents = {};
    for (const parent of await batch(parentIds.map(Number), { fields: ["System.Title", "System.WorkItemType"] })) {
      parents[String(parent.id)] = { id: String(parent.id), title: parent.fields?.["System.Title"], type: parent.fields?.["System.WorkItemType"], url: itemUrl(parent.id) };
    }
    const sprintSet = new Set(sprintIds.map(String));
    const backlogRank = new Map(backlogIds.map((id, index) => [String(id), index + 1]));
    const mineSet = new Set(mineIds.map(String));
    for (const item of items) {
      item.inSprint = sprintSet.has(item.id);
      item.backlogRank = backlogRank.get(item.id);
      item.mine = mineSet.has(item.id) || Boolean(me && item.assignee?.id && item.assignee.id === String(me).toLowerCase());
      if (item.parent && parents[item.parent]) item.parentTitle = parents[item.parent].title;
    }
    const iteration = (entry) => entry && { source: "azure-devops", id: entry.id, name: entry.name, path: entry.path, start: entry.attributes?.startDate, end: entry.attributes?.finishDate, timeFrame: entry.attributes?.timeFrame };
    const encodedTeam = encodeURIComponent(team ?? "");
    return {
      workItems: items,
      iteration: iteration(current),
      nextIteration: iteration(next),
      iterations: iterations.map(iteration),
      links: team ? {
        board: `${base}/${encodeURIComponent(project)}/_boards/board/t/${encodedTeam}`,
        backlog: `${base}/${encodeURIComponent(project)}/_backlogs/backlog/${encodedTeam}`,
        sprint: `${base}/${encodeURIComponent(project)}/_sprints/taskboard/${encodedTeam}/`,
      } : { board: `${base}/${encodeURIComponent(project)}/_boards` },
      meta: typesMeta,
    };
  }

  async function members() {
    if (!team) return [];
    const reply = await ado(`/_apis/projects/${encodeURIComponent(project)}/teams/${encodeURIComponent(team)}/members?$top=200&api-version=7.1`);
    return (reply?.value ?? [])
      .map((entry) => entry.identity ?? entry)
      .filter((identity) => identity && !identity.isContainer)
      .map((identity) => ({ name: identity.displayName, email: String(identity.uniqueName ?? "").toLowerCase(), id: identity.id, image: identity.imageUrl }));
  }

  async function me() {
    const reply = await ado(`/_apis/connectionData?api-version=7.1-preview`).catch(() => null);
    const user = reply?.authenticatedUser;
    return user ? { name: user.providerDisplayName, email: String(user.properties?.Account?.$value ?? "").toLowerCase() } : null;
  }

  // One work item with its description, acceptance criteria and discussion, for the page's inline viewer.
  async function item(id) {
    const [reply, comments] = await Promise.all([
      ado(`/_apis/wit/workitems/${id}?$expand=Relations&api-version=7.1`),
      ado(`${projectPath}/_apis/wit/workItems/${id}/comments?$top=100&api-version=7.1-preview.4`).catch(() => null),
    ]);
    const fields = reply?.fields ?? {};
    return {
      source: "Azure DevOps", kind: "work", id: String(id), title: fields["System.Title"], url: itemUrl(id), state: fields["System.State"], type: fields["System.WorkItemType"],
      author: fields["System.CreatedBy"]?.displayName, assignees: fields["System.AssignedTo"] ? [fields["System.AssignedTo"].displayName] : [],
      at: fields["System.CreatedDate"], iteration: fields["System.IterationPath"],
      labels: fields["System.Tags"] ? String(fields["System.Tags"]).split(";").map((tag) => tag.trim()).filter(Boolean) : [],
      body: htmlText(fields["System.Description"] ?? fields["Microsoft.VSTS.TCM.ReproSteps"]),
      criteria: htmlText(fields["Microsoft.VSTS.Common.AcceptanceCriteria"]),
      comments: (comments?.comments ?? []).map((c) => ({ author: c.createdBy?.displayName, at: c.createdDate, body: htmlText(c.text) })),
      commentsCut: (comments?.totalCount ?? 0) > (comments?.comments ?? []).length,
    };
  }

  // Azure Repos and Pipelines reads for the inline viewer, in the same shapes the GitHub reader returns.
  const repoPath = () => {
    if (!repository) throw new SourceError("not-configured", "This Azure DevOps connection names no repository");
    return `${projectPath}/_apis/git/repositories/${encodeURIComponent(repository)}`;
  };
  const web = (path) => `${base}/${encodeURIComponent(project)}${path}`;
  // A version as Azure Repos writes it in links: GB for a branch, GC for a commit, GT for a tag.
  function version(ref) {
    const text = String(ref ?? "");
    const prefix = text.slice(0, 2).toUpperCase();
    if (prefix === "GB" || prefix === "GC" || prefix === "GT") return { version: text.slice(2), type: { GB: "branch", GC: "commit", GT: "tag" }[prefix], raw: text };
    return /^[0-9a-f]{40}$/i.test(text) ? { version: text, type: "commit", raw: `GC${text}` } : { version: text, type: "branch", raw: `GB${text}` };
  }
  const branch = (ref) => String(ref ?? "").replace(/^refs\/heads\//, "");
  const VOTES = { 10: "approved", 5: "approved with suggestions", "-5": "waiting for author", "-10": "rejected" };

  async function pullDetail(number) {
    const path = repoPath();
    const [pr, threads, iterations] = await Promise.all([
      ado(`${path}/pullrequests/${number}?api-version=7.1`),
      ado(`${path}/pullRequests/${number}/threads?api-version=7.1`).catch(() => null),
      ado(`${path}/pullRequests/${number}/iterations?api-version=7.1`).catch(() => null),
    ]);
    const last = (iterations?.value ?? []).map((entry) => entry.id).filter(Number.isInteger).sort((a, b) => b - a)[0];
    const changes = last ? await ado(`${path}/pullRequests/${number}/iterations/${last}/changes?$top=300&api-version=7.1`).catch(() => null) : null;
    const head = pr.lastMergeSourceCommit?.commitId;
    const comments = [];
    const notes = [];
    for (const thread of threads?.value ?? []) {
      if (thread.isDeleted) continue;
      const file = thread.threadContext?.filePath ? String(thread.threadContext.filePath).replace(/^\/+/, "") : undefined;
      const line = thread.threadContext?.rightFileStart?.line ?? thread.threadContext?.leftFileStart?.line;
      for (const c of thread.comments ?? []) {
        if (c.isDeleted || c.commentType === "system" || !String(c.content ?? "").trim()) continue;
        (file ? notes : comments).push({ author: c.author?.displayName, at: c.publishedDate, body: String(c.content), path: file, line, id: `${thread.id}.${c.id}` });
      }
    }
    const files = (changes?.changeEntries ?? []).filter((entry) => entry.item?.path && !entry.item.isFolder).map((entry) => {
      const file = String(entry.item.path).replace(/^\/+/, "");
      return { path: file, status: String(entry.changeType ?? "edit").split(",")[0].trim(), read: !/delete/i.test(String(entry.changeType)) && head ? { kind: "file", id: `GC${head}`, path: file } : undefined };
    });
    return {
      source: "Azure DevOps", kind: "pr", number, title: pr.title, url: web(`/_git/${encodeURIComponent(repository)}/pullrequest/${number}`),
      state: pr.status === "completed" ? "merged" : pr.status === "abandoned" ? "closed" : "open", draft: Boolean(pr.isDraft),
      author: pr.createdBy?.displayName, head: branch(pr.sourceRefName), base: branch(pr.targetRefName), sha: head, body: String(pr.description ?? ""), at: pr.creationDate,
      changedFiles: files.length, files, filesCut: Boolean(changes?.nextTop), noDiff: true,
      reviews: (pr.reviewers ?? []).filter((r) => VOTES[r.vote]).map((r) => ({ author: r.displayName, state: VOTES[r.vote] })),
      comments, notes,
    };
  }

  async function runDetail(id) {
    const [build, timeline] = await Promise.all([
      ado(`${projectPath}/_apis/build/builds/${id}?api-version=7.1`),
      ado(`${projectPath}/_apis/build/builds/${id}/timeline?api-version=7.1`).catch(() => null),
    ]);
    const records = (timeline?.records ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const stateOf = (record) => record.result ?? record.state;
    return {
      source: "Azure DevOps", kind: "run", id, title: `${build.definition?.name ?? "Build"} ${build.buildNumber ?? id}`, name: build.definition?.name,
      url: build._links?.web?.href ?? web(`/_build/results?buildId=${id}`), state: build.result ?? build.status,
      branch: branch(build.sourceBranch), sha: build.sourceVersion, at: build.startTime ?? build.queueTime, event: build.reason,
      jobs: records.filter((record) => record.type === "Job").map((job) => ({
        id: job.log?.id ? `${id}-${job.log.id}` : null, name: job.name, state: stateOf(job), url: web(`/_build/results?buildId=${id}&view=logs&j=${job.id}`),
        steps: records.filter((record) => record.type === "Task" && record.parentId === job.id).map((step) => ({ name: step.name, state: stateOf(step) })),
      })),
    };
  }

  // A job's log, read as text. Azure DevOps keeps one log per timeline record, so the id is build-log.
  async function jobLog(id) {
    const [buildId, logId] = String(id).split("-").map(Number);
    if (!Number.isInteger(buildId) || !Number.isInteger(logId)) throw Object.assign(new Error("That is not an Azure Pipelines log."), { status: 404 });
    const [timeline, text] = await Promise.all([
      ado(`${projectPath}/_apis/build/builds/${buildId}/timeline?api-version=7.1`).catch(() => null),
      limit(() => withRetry(async () => {
        const bearer = await getToken();
        try {
          const response = await fetch(`${base}${projectPath}/_apis/build/builds/${buildId}/logs/${logId}?api-version=7.1`,
            { headers: { authorization: `Bearer ${bearer}`, accept: "text/plain" }, redirect: "manual", signal: AbortSignal.timeout(45_000) });
          if (response.status === 401 || response.status === 203 || (response.status >= 300 && response.status < 400)) { forget(); throw new SourceError("auth-expired", "Azure DevOps rejected the sign-in"); }
          return response.ok ? await response.text() : `Azure DevOps answered ${response.status} for this log.`;
        } catch (error) {
          if (error instanceof SourceError) throw error;
          return `The log did not load: ${firstLine(error?.message)}`;
        }
      })),
    ]);
    const records = timeline?.records ?? [];
    const job = records.find((record) => record.log?.id === logId) ?? {};
    const lines = text.split(/\r?\n/).map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, ""));
    return {
      source: "Azure DevOps", kind: "job", id, title: job.name ?? `Log ${logId}`, url: web(`/_build/results?buildId=${buildId}&view=logs${job.id ? `&j=${job.id}` : ""}`),
      state: job.result ?? job.state, run: buildId,
      steps: records.filter((record) => record.type === "Task" && record.parentId === job.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((step) => ({ name: step.name, state: step.result ?? step.state })),
      log: lines.slice(-400).join("\n"), cut: Math.max(0, lines.length - 400),
    };
  }

  async function fileAt(ref, path) {
    const v = version(ref);
    const reply = await ado(`${repoPath()}/items?path=${encodeURIComponent(`/${path}`)}&versionDescriptor.version=${encodeURIComponent(v.version)}&versionDescriptor.versionType=${v.type}&includeContent=true&api-version=7.1`);
    if (reply?.isFolder || reply?.gitObjectType === "tree") throw Object.assign(new Error("That path is not a file."), { status: 404 });
    const text = String(reply?.content ?? "");
    return {
      source: "Azure DevOps", kind: "file", id: v.version, path, title: path, url: web(`/_git/${encodeURIComponent(repository)}?path=${encodeURIComponent(`/${path}`)}&version=${encodeURIComponent(v.raw)}`),
      text: text.slice(0, 200_000), cut: text.length > 200_000,
    };
  }

  return { load, members, me, getToken, item, base, project, pullDetail, runDetail, jobLog, fileAt };
}
