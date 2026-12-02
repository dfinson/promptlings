#!/usr/bin/env node
// Feedback watcher for a Promptlings specification review store.
// Waits on a recursive file-change watch plus a rescan every 5 seconds, prints every record not yet in
// handled.json and exits. After 10 minutes with nothing new it exits with reason "timeout" so the agent
// starts it again. Only one watcher runs per store.
//
//   node review-watcher.mjs <store> [--channels all|share]     wait, print new records as JSON, exit 0
//   node review-watcher.mjs <store> pending [--deferred]       print unhandled (or deferred) records now, never wait
//   node review-watcher.mjs <store> mark <id...> [--deferred]  record IDs (and your reply IDs) as handled or deferred
//   node review-watcher.mjs <store> status                     report the watcher, the page server and the page's presence state
//   node review-watcher.mjs <store> stop                       stop this store's watcher, so the page shows away
//   node review-watcher.mjs <store> pause                      stop it but show replying for 2 minutes, while a background agent's answer is relayed
//   node review-watcher.mjs <store> probe                      prove change notification on each channel
//
// --channels share wakes for share requests, page approvals and notes or answers that mention Spec Master.
// A note or answer that mentions only people never wakes the agent: it is deferred for the next incorporation.
// --timeout <seconds> changes the 10 minute limit.
//
// Exit codes: 0 records printed, timeout or command done, 1 probe failed, 2 usage or unreadable store,
// 3 another watcher is already running on this store (printed with reason "running").
import { watch } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const CHANNELS = ['notes', 'answers', 'share', 'approvals'];
const LEDGER = 'handled.json';
const MARKER = 'watcher.json';
const SERVER = 'server.json';
const DEBOUNCE_MS = 400;
const READ_ATTEMPTS = 6;
const RESCAN_MS = 5000;
const TIMEOUT_MS = 10 * 60 * 1000;
// A beat older than this means the watcher is gone even if its process ID was reused.
const STALE_MS = 20000;
// How long the page keeps showing watching after a timeout restart, and replying after a wake.
const RESTART_GRACE_MS = 25000;
const REPLYING_MS = 2 * 60 * 1000;
const AGENT_NAME = 'spec master';

const fail = (message) => {
	process.stderr.write(`review-watcher: ${message}\n`);
	process.exit(2);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const args = process.argv.slice(2);
const store = args.shift();
if (!store || store.startsWith('-')) fail('pass the feedback store path first.');
const root = path.resolve(store);
const commands = new Set(['pending', 'mark', 'status', 'stop', 'pause', 'probe']);
const command = commands.has(args[0]) ? args.shift() : 'wait';
const flag = (name) => {
	const at = args.indexOf(name);
	if (at < 0) return undefined;
	const [, value] = args.splice(at, 2);
	return value;
};
const channelOption = flag('--channels') ?? 'all';
if (!['all', 'share'].includes(channelOption)) fail('--channels takes all or share.');
const watched = channelOption === 'share' ? ['share', 'approvals'] : CHANNELS;
// Share mode still reads notes and answers, but only those mentioning Spec Master count as new.
const shareOnly = channelOption === 'share';
const timeoutOption = flag('--timeout');
const timeoutMs = timeoutOption === undefined ? TIMEOUT_MS : Number(timeoutOption) * 1000;
if (!(timeoutMs > 0)) fail('--timeout takes a positive number of seconds.');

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

// The same rule the page server applies for the panel header: watching, replying or away.
function presence(marker) {
	if (!marker) return 'away';
	const state = marker.state ?? 'watching';
	if (state === 'restarting') return age(marker.since) < RESTART_GRACE_MS ? 'watching' : 'away';
	if (state === 'replying') return age(marker.since) < REPLYING_MS ? 'replying' : 'away';
	return isAlive(marker.pid) && age(marker.beat ?? marker.started) < STALE_MS ? 'watching' : 'away';
}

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
	await rename(temporary, file);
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

// The page server writes agent-token once, keeps it across restarts and credits a reply to Spec Master only when it carries this header.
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
					reply: { method: 'POST', path: '/_annotations/api', headers, body: { page: doc.page, change: { action: 'reply', replyTo: threadRoot, inReplyTo: note.id, body: '<your reply>' } } },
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
				reply: { method: 'POST', path: '/_review/answers', headers, body: { inReplyTo: entry.id, other: '<your reply>', picks: [], name: '<owner name>', clientId: 'agent' } },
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
					path: '/_review/answers',
					headers,
					body: { questionId: 'discussion', other: `Received your approval of ${label} and passed it to Factory, which starts delivery.`, picks: [], clientId: 'agent' },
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

// The marker is alive while its process runs and its beat is fresh; replying and restarting markers belong to exited watchers.
const running = (marker) => Boolean(marker) && (marker.state ?? 'watching') === 'watching' && isAlive(marker.pid) && age(marker.beat ?? marker.started) < STALE_MS;

async function wait() {
	await prepare();
	const marker = path.join(root, MARKER);
	const existing = await readJson(marker);
	if (existing?.pid !== process.pid && running(existing)) {
		report({ reason: 'running', records: [], watcher: existing });
		process.exit(3);
	}
	let timer;
	let checking = false;
	let again = false;
	let done = false;
	const started = new Date().toISOString();
	const stamp = (fields) => atomicWrite(marker, { pid: process.pid, channels: watched, started, ...fields });
	// Exits that leave the marker tell the page what happened: replying after records, restarting after a timeout.
	const leave = async (code, fields) => {
		done = true;
		try {
			const current = await readJson(marker);
			if (current?.pid === process.pid) {
				if (fields) await stamp({ ...fields, since: new Date().toISOString() });
				else await rm(marker, { force: true });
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
					await leave(0, { state: 'replying' });
				}
			} while (again);
		} catch (error) {
			process.stderr.write(`review-watcher: ${error.message}\n`);
			await leave(2);
		} finally {
			checking = false;
		}
	};
	// The rescan catches writes the file watch misses and keeps the beat the page reads fresh.
	const beat = async () => {
		if (done) return;
		const current = await readJson(marker).catch(() => undefined);
		if (current?.pid !== process.pid) {
			// Someone ran stop, or another watcher took the store: this one has no job left.
			done = true;
			if (current && running(current)) {
				report({ reason: 'running', records: [], watcher: current });
				process.exit(3);
			}
			report({ reason: 'stopped', records: [] });
			process.exit(0);
		}
		await stamp({ state: 'watching', beat: new Date().toISOString() });
		await check();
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
	setTimeout(() => {
		if (done) return;
		report({ reason: 'timeout', records: [] });
		leave(0, { state: 'restarting' });
	}, timeoutMs);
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
	process.stdout.write(
		`${JSON.stringify(
			{
				store: root,
				armed: running(info),
				presence: presence(info),
				watcher: info ?? null,
				server: server ? { ...server, alive: isAlive(server.pid) } : null,
			},
			null,
			2,
		)}\n`,
	);
}

// Ends watching on purpose, for example when Spec Master ends its turn, so the page shows away at once.
// pause ends it the same way but leaves a replying marker, which shows away on its own after REPLYING_MS.
async function stop(pausing = false) {
	const marker = path.join(root, MARKER);
	const info = await readJson(marker);
	let stopped = false;
	if (info?.pid && info.pid !== process.pid && isAlive(info.pid)) {
		try {
			process.kill(info.pid);
			stopped = true;
		} catch {}
	}
	if (pausing) {
		// On POSIX the dying watcher's signal handler removes a marker that still names it, so write only after it exits.
		for (let waited = 0; stopped && isAlive(info.pid) && waited < 2000; waited += 50) await sleep(50);
		await atomicWrite(marker, { pid: process.pid, channels: info?.channels ?? watched, state: 'replying', since: new Date().toISOString() });
	} else await rm(marker, { force: true });
	const stored = await readJson(marker).catch(() => undefined);
	process.stdout.write(`${JSON.stringify({ store: root, stopped, watcher: info ?? null, presence: presence(stored) }, null, 2)}\n`);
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
else if (command === 'stop') await stop();
else if (command === 'pause') await stop(true);
else await probe();
