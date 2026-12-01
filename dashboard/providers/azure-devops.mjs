// Azure Boards reader for the Foreman dashboard: the team's current sprint, the ranked backlog, items
// waiting for acceptance, iterations and team members. Read only. The token comes from `az` and is
// kept in memory for 30 minutes.

import { SourceError, chunk, firstLine, limiter, makeGate, request, run, unique, withRetry } from "./common.mjs";

export const ADO_RESOURCE = "499b84ac-1321-427f-aa17-267ca6975798";
const q = (value) => `'${String(value).replace(/'/g, "''")}'`;
const inList = (list) => list.map(q).join(", ");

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

export function adoClient({ org, project, team, areaPath, tenant, resource = ADO_RESOURCE, types = [], activeStates = [], backlogStates = [], backlogSize = 40, columns = {} }) {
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

  return { load, members, me, getToken };
}
