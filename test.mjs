// Self-check for the relay's status + message inbox logic: node test.mjs
import assert from 'node:assert/strict';
import { Hub } from './worker.js';

const hub = new Hub({}, { PAGE_KEY: 'pk' });
hub.origin = 'https://relay.test';
const fakeWs = () => ({ out: [], send(s) { this.out.push(JSON.parse(s)); } });
const dev = { id: 'd1', name: 'phone', ws: fakeWs(), info: {}, href: '', logs: [], inbox: [], logSeq: 0, connectedAt: Date.now(), lastSeen: Date.now(), closedAt: 0 };
hub.devices.set('d1', dev);
const last = () => dev.ws.out.filter(m => m.type !== 'acts').at(-1);
const acts = () => dev.ws.out.filter(m => m.type === 'acts').at(-1).acts;

// status is broadcast, stored, and re-sent when a tab says hello
let r = await hub.call('status', { text: 'Loading', step: 1, steps: 3 });
assert.match(r.content[0].text, /shown on 1/);
assert.deepEqual([last().type, last().status.text, last().status.steps, last().status.keep_open], ['status', 'Loading', 3, true]);
hub.onMsg(dev, JSON.stringify({ type: 'hello', name: 'phone' }));
assert.equal(last().status.text, 'Loading');
await hub.call('status', { clear: true });
assert.equal(hub.status, null);

// a message is queued, then rides along with the next tool call exactly once
hub.onMsg(dev, JSON.stringify({ type: 'msg', id: 'm1', text: 'hey stop that' }));
assert.equal(last().type, 'queued'); assert.equal(last().id, 'm1');
hub.onMsg(dev, JSON.stringify({ type: 'msg', id: 'm2', text: '' }));   // empty is dropped
assert.equal(dev.inbox.length, 1);
r = await hub.call('list_devices', {});
assert.match(r.content[0].text, /MESSAGE FROM THE PERSON[\s\S]*hey stop that/);
assert.equal(r.content.length, 2);
assert.deepEqual(last(), { type: 'delivered', ids: ['m1'] });
r = await hub.call('list_devices', {});
assert.equal(r.content.length, 1);

// even an error result carries it
hub.onMsg(dev, JSON.stringify({ type: 'msg', id: 'm3', text: 'yes', via: 'say' }));
r = await hub.call('nope', {});
assert.equal(r.isError, true);
assert.match(r.content[0].text, /reply to your say card\) yes/);
// a resend after reconnect doesn't duplicate
hub.onMsg(dev, JSON.stringify({ type: 'msg', id: 'm4', text: 'again' }));
hub.onMsg(dev, JSON.stringify({ type: 'msg', id: 'm4', text: 'again' }));
r = await hub.call('list_devices', {});
assert.equal(r.content[0].text.match(/again/g).length, 1);
// the phone link comes from the server, and an empty relay points at it
r = await hub.call('page_url', {});
assert.equal(r.content[0].text, 'https://relay.test/p/pk');
hub.devices.clear();
r = await hub.call('snapshot', {});
assert.match(r.content[0].text, /https:\/\/relay\.test\/p\/pk/);
// every tool call shows on the phone: running, then done; a repeated poll is one line with a count
hub.devices.set('d1', dev);
hub.acts = [];
let seen;
dev.ws.send = function (x) { const m = JSON.parse(x); this.out.push(m); if (m.type === 'acts' && !seen) seen = structuredClone(m.acts.at(-1)); };
await hub.call('get_logs', {});
assert.deepEqual([seen.what, seen.state], ['reading logs', 'running']);
assert.equal(acts().at(-1).state, 'ok');
await hub.call('get_logs', {});
assert.equal(acts().length, 1); assert.equal(acts()[0].n, 2);
await hub.call('say', { text: 'hi there' });
assert.deepEqual([acts().at(-1).what, acts().at(-1).detail], ['messaging you', 'hi there']);
await hub.call('type', { text: 'secret', selector: '#pw' });
assert.equal(acts().at(-1).detail, '#pw');   // what's typed never shows
dev.ws = null;
await hub.call('run_js', { code: 'return 1' });
assert.equal(hub.acts.at(-1).state, 'error');
console.log('ok');
