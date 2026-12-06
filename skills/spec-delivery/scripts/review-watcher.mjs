#!/usr/bin/env node
// Feedback watcher for a Promptlings specification review store.
// Waits on a recursive file-change watch plus a rescan every 5 seconds, prints every record not yet in
// handled.json and exits. It has no time limit: it leaves only when records arrive or the review closes.
// Only one watcher runs per store.
//
// The first wait opens the review (review.json). The review closes only when an approval of the frozen
// revision is recorded, or the coordinator writes closed.json quoting the user's chat request. A wait on a
// closed review exits at once with reason "closed" and leaves it closed; only --reopen, passed when the
// user asks to reopen it, opens it again. While it is open the page shows watching when a wait runs and
// replying otherwise. There is no command that stops, pauses or closes a review.
//
// While the review is open, status, pending, mark and a running wait every 5 seconds restart a page server
// that does not answer, from the server-recipe.json the page server writes when it starts. Nothing restarts
// it once the review has closed.
//
//   node review-watcher.mjs <store> [--channels all|share] [--reopen]  wait, print new records as JSON, exit 0
//   node review-watcher.mjs <store> pending [--deferred]       print unhandled (or deferred) records now, never wait
//   node review-watcher.mjs <store> mark <id...> [--deferred]  record IDs (and your reply IDs) as handled or deferred
//   node review-watcher.mjs <store> status                     report the review, the watcher, the page server and the page's presence state
//   node review-watcher.mjs <store> probe                      prove change notification on each channel
//
// --channels share wakes for share requests, page approvals and notes or answers that mention the review's agent
// (Spec Master unless the page server was started with SPEC_AGENT_NAME).
// A note or answer that mentions only people never wakes the agent: it is deferred for the next incorporation.
//
// Exit codes: 0 records printed, review closed or command done, 1 probe failed, 2 usage or unreadable store,
// 3 another watcher is already running on this store (printed with reason "running").
import { watch } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';

const CHANNELS = ['notes', 'answers', 'share', 'approvals'];
const LEDGER = 'handled.json';
const MARKER = 'watcher.json';
const SERVER = 'server.json';
const RECIPE = 'server-recipe.json';
const REVIEW = 'review.json';
const CLOSED = 'closed.json';
const RESTART_LOCK = 'server-restart.lock';
const DEBOUNCE_MS = 400;
const READ_ATTEMPTS = 6;
const RESCAN_MS = 5000;
// A beat older than this means the watcher is gone even if its process ID was reused.
const STALE_MS = 20000;
// How long a restarted page server gets to answer, and how long another restart's lock is honoured.
const READY_MS = 10000;
const LOCK_MS = 30000;
const AGENT_DEFAULT = 'spec master';

const fail = (message) => {
	process.stderr.write(`review-watcher: ${message}\n`);
	process.exit(2);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const args = process.argv.slice(2);
const store = args.shift();
if (!store || store.startsWith('-')) fail('pass the feedback store path first.');
const root = path.resolve(store);
const commands = new Set(['pending', 'mark', 'status', 'probe']);
if (args[0] && !args[0].startsWith('-') && !commands.has(args[0])) fail(`unknown command ${args[0]}.`);
const command = commands.has(args[0]) ? args.shift() : 'wait';
const flag = (name) => {
	const at = args.indexOf(name);
	if (at < 0) return undefined;
	const [, value] = args.splice(at, 2);
	return value;
};
const channelOption = flag('--channels') ?? 'all';
if (!['all', 'share'].includes(channelOption)) fail('--channels takes all or share.');
// Opens a closed review again; passed only when the user asks in chat to reopen it.
const reopen = args.includes('--reopen');
if (reopen) args.splice(args.indexOf('--reopen'), 1);
const watched = channelOption === 'share' ? ['share', 'approvals'] : CHANNELS;
// Share mode still reads notes and answers, but only those mentioning Spec Master count as new.
const shareOnly = channelOption === 'share';
// The page server records its settings in its recipe: SPEC_AGENT_NAME names the agent this review mentions
// (for example The Nitcracker), and agent replies go to the private owner port, SPEC_SHARE_PORT or SPEC_PORT + 1.
const recipeOnStart = await readFile(path.join(root, RECIPE), 'utf8').then((text) => JSON.parse(text)).catch(() => undefined);
const AGENT_NAME = recipeOnStart?.env?.SPEC_AGENT_NAME?.trim().toLowerCase() || AGENT_DEFAULT;
const recipePort = Number(recipeOnStart?.port ?? recipeOnStart?.env?.SPEC_PORT);
const OWNER_PORT = Number(recipeOnStart?.env?.SPEC_SHARE_PORT) || (recipePort ? recipePort + 1 : null);

const isAlive = (pid) => {
	if (!pid) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return error.code === 'EPERM';
	}
};
const age = (time) => (time ? Date.now() - Date.parse(time) : Infinity);
const after = (time, since) => Number.isFinite(Date.parse(time)) && Date.parse(time) > Date.parse(since);

// The marker is alive while its process runs and its beat is fresh; any other marker belongs to an exited watcher.
const running = (marker) => Boolean(marker) && (marker.state ?? 'watching') === 'watching' && isAlive(marker.pid) && age(marker.beat ?? marker.started) < STALE_MS;

// The review is open from its first wait until an approval of the frozen revision or a close note
// recorded after that wait. serve.mjs applies the same rule for the page.
async function reviewState() {
	const review = await readJson(path.join(root, REVIEW)).catch(() => undefined);
	if (!review?.opened) return { open: false, opened: null, closedBy: null };
	const frozen = await readJson(path.join(root, 'reviewed-version.json')).catch(() => undefined);
	const approvals = await readJson(path.join(root, 'approvals', 'index.json')).catch(() => undefined);
	const approved = (Array.isArray(approvals?.entries) ? approvals.entries : []).some(
		(entry) => frozen?.version && entry?.version === frozen.version && after(entry.time, review.opened),
	);
	const note = await readJson(path.join(root, CLOSED)).catch(() => undefined);
	const closedBy = approved ? 'approval' : after(note?.time, review.opened) ? 'close note' : null;
	return { open: !closedBy, opened: review.opened, closedBy };
}

// The same rule the page server applies for the panel header: away only while no review is open,
// otherwise watching while a wait runs and replying at every other moment, with no time limit.
const presence = (review, marker) => (!review.open ? 'away' : running(marker) ? 'watching' : 'replying');

// The page answers when its version route does. A server that stopped answering is started again
// exactly as it was started, from the recipe it wrote; a lock keeps two restarts from racing.
async function answers(port) {
	try {
		const response = await fetch(`http://127.0.0.1:${port}/_review/version`, { signal: AbortSignal.timeout(1500) });
		return response.ok;
	} catch {
		return false;
	}
}
async function ensureServer() {
	// A closed review keeps the server its coordinator stopped stopped; only an open review restarts it.
	if (!(await reviewState()).open) return { state: 'review not open, not restarted' };
	const info = await readJson(path.join(root, SERVER)).catch(() => undefined);
	const recipe = await readJson(path.join(root, RECIPE)).catch(() => undefined);
	const port = recipe?.port ?? info?.port;
	if (!port) return { state: 'never served' };
	if (await answers(port)) return { state: 'up', port, pid: info?.pid ?? null };
	if (!recipe?.args?.length) return { state: 'down', port, reason: `no ${RECIPE}: the coordinator writes it from its recorded settings` };
	const lock = path.join(root, RESTART_LOCK);
	try {
		await writeFile(lock, new Date().toISOString(), { flag: 'wx' });
	} catch (error) {
		if (error.code !== 'EEXIST') throw error;
		const held = (await readFile(lock, 'utf8').catch(() => '')).trim();
		if (age(held) < LOCK_MS) return { state: 'restarting', port };
		await writeFile(lock, new Date().toISOString());
	}
	try {
		// The server appends its own output to its log, so the restarted process needs no inherited handles.
		const child = spawn(recipe.execPath ?? process.execPath, recipe.args, {
			cwd: recipe.cwd,
			env: { ...process.env, ...recipe.env },
			detached: true,
			stdio: 'ignore',
			windowsHide: true,
		});
		child.on('error', () => {});
		child.unref();
		for (let waited = 0; waited < READY_MS; waited += 500) {
			await sleep(500);
			if (await answers(port)) return { state: 'restarted', port, pid: child.pid };
		}
		return { state: 'down', port, pid: child.pid ?? null, reason: `the restarted server did not answer; see ${recipe.log ?? 'server.log'}` };
	} finally {
		await rm(lock, { force: true });
	}
}
const noteServer = (server) => {
	if (server.state === 'restarted' || server.state === 'down') process.stderr.write(`review-watcher: page server ${server.state} on port ${server.port}${server.reason ? `: ${server.reason}` : ''}\n`);
	return server;
};

// Mentions are the names the page server recorded when the note or answer was saved.
// Notes saved before mentions existed have none and follow the old rule.
const mentionsOf = (item) => (Array.isArray(item?.mentions) ? item.mentions.filter((name) => typeof name === 'string') : []);
const mentionsAgent = (mentions) => mentions.some((name) => name.trim().toLowerCase() === AGENT_NAME);
const mentionFields = (item) => {
	const mentions = mentionsOf(item);
	const agent = mentionsAgent(mentions);
	// A comment that names only people is for them, not for Spec Master.
	return { mentions, mentionsAgent: agent, peopleOnly: mentions.length > 0 && !agent };
};
// Which records wake the agent: everything in all mode; share requests, approvals and Spec Master mentions in share mode.
const wakes = (record) => !shareOnly || record.channel === 'share' || record.channel === 'approvals' || record.mentionsAgent;

async function atomicWrite(file, value) {
	const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
	await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`);
	// On Windows a rename over a file another process is reading fails briefly with a sharing error.
	for (let attempt = 1; ; attempt += 1) {
		try {
			await rename(temporary, file);
			return;
		} catch (error) {
			if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= READ_ATTEMPTS * 2) {
				await rm(temporary, { force: true });
				throw error;
			}
			await sleep(50 * attempt);
		}
	}
}

// Reads JSON, retrying briefly because share requests are written in place and can be caught half written.
async function readJson(file) {
	let lastError;
	for (let attempt = 0; attempt < READ_ATTEMPTS; attempt += 1) {
		try {
			return JSON.parse(await readFile(file, 'utf8'));
		} catch (error) {
			if (error.code === 'ENOENT') return undefined;
			lastError = error;
			await sleep(100 * (attempt + 1));
		}
	}
	throw new Error(`cannot read ${file}: ${lastError.message}`);
}

async function jsonFiles(dir) {
	let entries;
	try {
		entries = await readdir(dir, { withFileTypes: true, recursive: true });
	} catch (error) {
		if (error.code === 'ENOENT') return [];
		throw error;
	}
	return entries
		.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
		.map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));
}

const quoteOf = (note) => {
	const selector = note?.target?.selector;
	if (!selector) return undefined;
	if (selector.exact) return selector.exact;
	if (selector.startSelector?.exact) return `${selector.startSelector.exact} ... ${selector.endSelector?.exact ?? ''}`.trim();
	return undefined;
};

// The page server writes agent-token once, keeps it across restarts and credits a reply to the agent only when it
// carries this header and is sent to the owner port; the public review port refuses it.
async function agentHeaders() {
	try {
		return { 'X-Spec-Agent': (await readFile(path.join(root, 'agent-token'), 'utf8')).trim() };
	} catch (error) {
		if (error.code === 'ENOENT') return {};
		throw error;
	}
}

async function readRecords(channels) {
	const records = [];
	const headers = await agentHeaders();
	if (channels.includes('notes')) {
		for (const file of await jsonFiles(path.join(root, 'notes'))) {
			const doc = await readJson(file);
			const notes = Array.isArray(doc?.annotations) ? doc.annotations : [];
			const byId = new Map(notes.map((note) => [note.id, note]));
			for (const note of notes) {
				// Replies the server authored as the agent never wake it.
				if (!note?.id || note.author?.agent === true) continue;
				const threadRoot = note.replyTo ?? note.id;
				const { mentions, mentionsAgent: agent, peopleOnly } = mentionFields(note);
				records.push({
					channel: 'notes',
					id: note.id,
					page: doc.page,
					threadRoot,
					inReplyTo: note.inReplyTo ?? note.replyTo ?? null,
					quote: quoteOf(byId.get(threadRoot)),
					body: note.body,
					author: note.author?.name ?? note.author?.login,
					created: note.created,
					resolved: Boolean(note.resolved),
					reviewedVersion: note.reviewedVersion,
					mentions,
					mentionsAgent: agent,
					needsReply: !peopleOnly,
					reply: { method: 'POST', port: OWNER_PORT, path: '/_annotations/api', headers, body: { page: doc.page, change: { action: 'reply', replyTo: threadRoot, inReplyTo: note.id, body: '<your reply>' } } },
				});
			}
		}
	}
	if (channels.includes('answers')) {
		const doc = await readJson(path.join(root, 'answers', 'index.json'));
		for (const entry of Array.isArray(doc?.entries) ? doc.entries : []) {
			// The agent's own replies carry clientId 'agent' (see the reply request below) and never wake it.
			if (!entry?.id || entry.clientId === 'agent') continue;
			const isReply = Boolean(entry.inReplyTo);
			const { mentions, mentionsAgent: agent, peopleOnly } = mentionFields(entry);
			records.push({
				channel: 'answers',
				id: entry.id,
				questionId: entry.questionId,
				threadRoot: entry.replyTo ?? entry.id,
				inReplyTo: entry.inReplyTo ?? null,
				picks: entry.picks,
				other: entry.other,
				explanation: entry.explanation,
				author: entry.name,
				created: entry.time,
				reviewedVersion: entry.reviewedVersion,
				mentions,
				mentionsAgent: agent,
				needsReply: !peopleOnly && (isReply || agent || Boolean(entry.other || entry.explanation)),
				reply: { method: 'POST', port: OWNER_PORT, path: '/_review/answers', headers, body: { inReplyTo: entry.id, other: '<your reply>', picks: [], name: '<owner name>', clientId: 'agent' } },
			});
		}
	}
	if (channels.includes('share')) {
		for (const file of await jsonFiles(path.join(root, 'share'))) {
			const name = path.basename(file, '.json');
			if (!name.startsWith('request-')) continue;
			records.push({ channel: 'share', id: name, request: await readJson(file) });
		}
	}
	if (channels.includes('approvals')) {
		const doc = await readJson(path.join(root, 'approvals', 'index.json'));
		for (const entry of Array.isArray(doc?.entries) ? doc.entries : []) {
			if (!entry?.id) continue;
			const label = String(entry.displayRevision ?? 'the revision').replace(/^\p{Lu}/u, (c) => c.toLowerCase());
			records.push({
				channel: 'approvals',
				id: entry.id,
				version: entry.version,
				displayRevision: entry.displayRevision,
				reviewRound: entry.reviewRound,
				time: entry.time,
				author: entry.name,
				source: entry.source,
				needsReply: true,
				reply: {
					method: 'POST',
					port: OWNER_PORT,
					path: '/_review/answers',
					headers,
					body: { questionId: 'discussion', other: `Received your approval of ${label} and passed it to my coordinator.`, picks: [], clientId: 'agent' },
				},
			});
		}
	}
	return records;
}

async function readLedger() {
	const doc = await readJson(path.join(root, LEDGER));
	if (!doc) return undefined;
	return { handled: Array.isArray(doc.handled) ? doc.handled : [], deferred: Array.isArray(doc.deferred) ? doc.deferred : [] };
}

async function unhandled() {
	const records = await readRecords(CHANNELS);
	let ledger = await readLedger();
	if (!ledger) {
		// A store with records but no ledger is a resumed or pre-existing review: defer every record once.
		ledger = { handled: [], deferred: records.map((record) => record.id) };
		await atomicWrite(path.join(root, LEDGER), ledger);
		return { reason: records.length ? 'seeded' : 'none', records };
	}
	const known = new Set([...ledger.handled, ...ledger.deferred]);
	const fresh = records.filter((record) => !known.has(record.id));
	// Comments that mention only people are kept for the next incorporation and never wake the agent.
	const forPeople = fresh.filter((record) => record.channel !== 'share' && record.needsReply === false && record.mentions?.length);
	if (forPeople.length) {
		await atomicWrite(path.join(root, LEDGER), { handled: ledger.handled, deferred: [...ledger.deferred, ...forPeople.map((record) => record.id)] });
	}
	const waking = fresh.filter((record) => !forPeople.includes(record) && wakes(record));
	return { reason: waking.length ? 'new' : 'none', records: waking, ...(forPeople.length ? { deferredForPeople: forPeople.map((record) => record.id) } : {}) };
}

const report = (result) => process.stdout.write(`${JSON.stringify({ store: root, channels: watched, ...result }, null, 2)}\n`);

// Only record files wake the watcher; the ledger, marker, server file, share status and temporary files never do.
function relevant(filename) {
	if (!filename) return true;
	const parts = filename.split(/[\\/]/);
	const name = parts.at(-1);
	if (!CHANNELS.includes(parts[0]) || parts.length < 2) return false;
	if (!name.endsWith('.json')) return false;
	return !(parts[0] === 'share' && name === 'status.json');
}

async function prepare() {
	for (const channel of CHANNELS) await mkdir(path.join(root, channel), { recursive: true });
}

async function wait() {
	await prepare();
	const marker = path.join(root, MARKER);
	const existing = await readJson(marker);
	if (existing?.pid !== process.pid && running(existing)) {
		report({ reason: 'running', records: [], watcher: existing });
		process.exit(3);
	}
	// The first wait opens the review. A wait after an approval or a close note leaves it closed unless the
	// user asked to reopen it (--reopen).
	const before = await reviewState();
	if (before.closedBy && !reopen) {
		report({ reason: 'closed', closedBy: before.closedBy, records: [] });
		process.exit(0);
	}
	if (!before.open) await atomicWrite(path.join(root, REVIEW), { opened: new Date().toISOString() });
	noteServer(await ensureServer());
	let timer;
	let checking = false;
	let again = false;
	let beating = false;
	let done = false;
	const started = new Date().toISOString();
	const stamp = (fields) => atomicWrite(marker, { pid: process.pid, channels: watched, started, ...fields });
	// Every exit while the review is open leaves a replying marker; the page shows replying until the next wait.
	const leave = async (code, closing = false) => {
		done = true;
		try {
			const current = await readJson(marker);
			if (current?.pid === process.pid) {
				if (closing) await rm(marker, { force: true });
				else await stamp({ state: 'replying', since: new Date().toISOString() });
			}
		} catch {}
		process.exit(code);
	};
	const check = async () => {
		if (done) return;
		if (checking) {
			again = true;
			return;
		}
		checking = true;
		try {
			do {
				again = false;
				const result = await unhandled();
				if (result.records.length) {
					report(result);
					await leave(0);
				}
			} while (again);
		} catch (error) {
			process.stderr.write(`review-watcher: ${error.message}\n`);
			await leave(2);
		} finally {
			checking = false;
		}
	};
	// The rescan catches writes the file watch misses, keeps the beat the page reads fresh, restarts a page
	// server that stopped answering and ends the wait once the review is closed.
	const beat = async () => {
		if (done || beating) return;
		beating = true;
		try {
			const current = await readJson(marker).catch(() => undefined);
			if (current?.pid !== process.pid && running(current)) {
				done = true;
				report({ reason: 'running', records: [], watcher: current });
				process.exit(3);
			}
			await stamp({ state: 'watching', beat: new Date().toISOString() });
			await check();
			if (done) return;
			const review = await reviewState();
			if (!review.open) {
				report({ reason: 'closed', closedBy: review.closedBy, records: [] });
				await leave(0, true);
			}
			noteServer(await ensureServer());
		} catch (error) {
			// One failed beat must not end the wait; the next beat tries again.
			process.stderr.write(`review-watcher: beat failed: ${error.message}\n`);
		} finally {
			beating = false;
		}
	};
	// Watch before the first read so a record saved between the two still wakes the check.
	const watcher = watch(root, { recursive: true }, (_event, filename) => {
		if (!relevant(filename && String(filename))) return;
		clearTimeout(timer);
		timer = setTimeout(check, DEBOUNCE_MS);
	});
	watcher.on('error', (error) => {
		process.stderr.write(`review-watcher: watch failed: ${error.message}\n`);
		leave(2);
	});
	for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => leave(130));
	await stamp({ state: 'watching', beat: started });
	setInterval(beat, RESCAN_MS);
	await check();
	if (!done) process.stderr.write(`review-watcher: armed on ${root} (${watched.join(', ')}), pid ${process.pid}\n`);
}

async function mark() {
	const deferred = args.includes('--deferred');
	const ids = args.filter((arg) => arg !== '--deferred');
	if (!ids.length) fail('mark needs at least one record ID.');
	const ledger = (await readLedger()) ?? { handled: [], deferred: [] };
	const handled = new Set(ledger.handled);
	const later = new Set(ledger.deferred);
	for (const id of ids) {
		if (deferred) {
			if (!handled.has(id)) later.add(id);
		} else {
			handled.add(id);
			later.delete(id);
		}
	}
	await atomicWrite(path.join(root, LEDGER), { handled: [...handled], deferred: [...later] });
	process.stdout.write(`review-watcher: marked ${ids.length} ${deferred ? 'deferred' : 'handled'}\n`);
}

async function status() {
	const info = await readJson(path.join(root, MARKER));
	const server = await readJson(path.join(root, SERVER));
	const review = await reviewState();
	process.stdout.write(
		`${JSON.stringify(
			{
				store: root,
				review,
				armed: running(info),
				presence: presence(review, info),
				watcher: info ?? null,
				server: { ...(server ?? {}), ...(await ensureServer()) },
			},
			null,
			2,
		)}\n`,
	);
}

// Copies each real write pattern: notes and answers rename a temporary file, share requests are written in place.
async function probe() {
	await prepare();
	const results = {};
	for (const channel of CHANNELS) {
		const name = `probe-${randomUUID()}.json`;
		const target = path.join(root, channel, name);
		const seen = new Promise((resolve) => {
			const watcher = watch(root, { recursive: true }, (_event, filename) => {
				if (filename && String(filename).endsWith(name)) {
					watcher.close();
					resolve(true);
				}
			});
			setTimeout(() => {
				watcher.close();
				resolve(false);
			}, 5000);
		});
		await sleep(100);
		if (channel === 'share') {
			await writeFile(target, '{}');
		} else {
			const temporary = `${target}.${process.pid}.tmp`;
			await writeFile(temporary, '{}');
			await rename(temporary, target);
		}
		results[channel] = await seen;
		await rm(target, { force: true });
	}
	const ok = Object.values(results).every(Boolean);
	// A fresh store gets an empty ledger now, so feedback left before the first wait is new, not seeded.
	if (ok && !(await readLedger()) && !(await readRecords(CHANNELS)).length) {
		await atomicWrite(path.join(root, LEDGER), { handled: [], deferred: [] });
	}
	process.stdout.write(`${JSON.stringify({ store: root, ok, results }, null, 2)}\n`);
	process.exit(ok ? 0 : 1);
}

if (command === 'pending' || command === 'mark') noteServer(await ensureServer());
if (command === 'wait') await wait();
else if (command === 'pending') {
	await prepare();
	if (args.includes('--deferred')) {
		const ledger = (await readLedger()) ?? { deferred: [] };
		const later = new Set(ledger.deferred);
		report({ reason: 'deferred', records: (await readRecords(CHANNELS)).filter((record) => later.has(record.id)) });
	} else report(await unhandled());
} else if (command === 'mark') await mark();
else if (command === 'status') await status();
else await probe();
