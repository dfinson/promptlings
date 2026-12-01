#!/usr/bin/env node
// Event-driven feedback watcher for a Promptlings specification review store.
// Waits on one recursive file-change watch, prints every record not yet in handled.json and exits.
//
//   node review-watcher.mjs <store> [--channels all|share]     wait, print new records as JSON, exit 0
//   node review-watcher.mjs <store> pending [--deferred]       print unhandled (or deferred) records now, never wait
//   node review-watcher.mjs <store> mark <id...> [--deferred]  record IDs (and your reply IDs) as handled or deferred
//   node review-watcher.mjs <store> status                     report whether a watcher is armed on this store
//   node review-watcher.mjs <store> probe                      prove change notification on each channel
//
// Exit codes: 0 records printed or command done, 1 probe failed, 2 usage or unreadable store.
import { watch } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const CHANNELS = ['notes', 'answers', 'share'];
const LEDGER = 'handled.json';
const MARKER = 'watcher.json';
const DEBOUNCE_MS = 400;
const READ_ATTEMPTS = 6;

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
const command = commands.has(args[0]) ? args.shift() : 'wait';
const flag = (name) => {
	const at = args.indexOf(name);
	if (at < 0) return undefined;
	const [, value] = args.splice(at, 2);
	return value;
};
const channelOption = flag('--channels') ?? 'all';
if (!['all', 'share'].includes(channelOption)) fail('--channels takes all or share.');
const watched = channelOption === 'share' ? ['share'] : CHANNELS;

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

async function readRecords(channels) {
	const records = [];
	if (channels.includes('notes')) {
		for (const file of await jsonFiles(path.join(root, 'notes'))) {
			const doc = await readJson(file);
			const notes = Array.isArray(doc?.annotations) ? doc.annotations : [];
			const byId = new Map(notes.map((note) => [note.id, note]));
			for (const note of notes) {
				if (!note?.id) continue;
				const threadRoot = note.replyTo ?? note.id;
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
					reply: { method: 'POST', path: '/_annotations/api', body: { page: doc.page, change: { action: 'reply', replyTo: threadRoot, inReplyTo: note.id, body: '<your reply>' } } },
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
				needsReply: isReply || Boolean(entry.other || entry.explanation),
				reply: { method: 'POST', path: '/_review/answers', body: { inReplyTo: entry.id, other: '<your reply>', picks: [], name: '<owner name>', clientId: 'agent' } },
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
	return records;
}

async function readLedger() {
	const doc = await readJson(path.join(root, LEDGER));
	if (!doc) return undefined;
	return { handled: Array.isArray(doc.handled) ? doc.handled : [], deferred: Array.isArray(doc.deferred) ? doc.deferred : [] };
}

async function unhandled(channels) {
	const records = await readRecords(channels);
	let ledger = await readLedger();
	if (!ledger) {
		// A store with records but no ledger is a resumed or pre-existing review: defer every channel's records once.
		const all = channels.length === CHANNELS.length ? records : await readRecords(CHANNELS);
		ledger = { handled: [], deferred: all.map((record) => record.id) };
		await atomicWrite(path.join(root, LEDGER), ledger);
		return { reason: all.length ? 'seeded' : 'none', records: all };
	}
	const known = new Set([...ledger.handled, ...ledger.deferred]);
	const fresh = records.filter((record) => !known.has(record.id));
	return { reason: fresh.length ? 'new' : 'none', records: fresh };
}

const report = (result) => process.stdout.write(`${JSON.stringify({ store: root, channels: watched, ...result }, null, 2)}\n`);

// Only record files wake the watcher; the ledger, marker, share status and temporary files never do.
function relevant(filename, channels) {
	if (!filename) return true;
	const parts = filename.split(/[\\/]/);
	const name = parts.at(-1);
	if (!channels.includes(parts[0]) || parts.length < 2) return false;
	if (!name.endsWith('.json')) return false;
	return !(parts[0] === 'share' && name === 'status.json');
}

async function prepare() {
	for (const channel of CHANNELS) await mkdir(path.join(root, channel), { recursive: true });
}

async function wait() {
	await prepare();
	let timer;
	let checking = false;
	let again = false;
	const marker = path.join(root, MARKER);
	const finish = async (code) => {
		try {
			if ((await readJson(marker))?.pid === process.pid) await rm(marker, { force: true });
		} catch {}
		process.exit(code);
	};
	const check = async () => {
		if (checking) {
			again = true;
			return;
		}
		checking = true;
		try {
			do {
				again = false;
				const result = await unhandled(watched);
				if (result.records.length) {
					report(result);
					await finish(0);
				}
			} while (again);
		} catch (error) {
			process.stderr.write(`review-watcher: ${error.message}\n`);
			await finish(2);
		} finally {
			checking = false;
		}
	};
	// Watch before the first read so a record saved between the two still wakes the check.
	const watcher = watch(root, { recursive: true }, (_event, filename) => {
		if (!relevant(filename && String(filename), watched)) return;
		clearTimeout(timer);
		timer = setTimeout(check, DEBOUNCE_MS);
	});
	watcher.on('error', (error) => {
		process.stderr.write(`review-watcher: watch failed: ${error.message}\n`);
		finish(2);
	});
	for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => finish(130));
	await atomicWrite(marker, { pid: process.pid, channels: watched, started: new Date().toISOString() });
	await check();
	process.stderr.write(`review-watcher: armed on ${root} (${watched.join(', ')}), pid ${process.pid}\n`);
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
	let alive = false;
	if (info?.pid) {
		try {
			process.kill(info.pid, 0);
			alive = true;
		} catch (error) {
			alive = error.code === 'EPERM';
		}
	}
	process.stdout.write(`${JSON.stringify({ store: root, armed: alive, watcher: info ?? null }, null, 2)}\n`);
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
		report({ reason: 'deferred', records: (await readRecords(watched)).filter((record) => later.has(record.id)) });
	} else report(await unhandled(watched));
} else if (command === 'mark') await mark();
else if (command === 'status') await status();
else await probe();
