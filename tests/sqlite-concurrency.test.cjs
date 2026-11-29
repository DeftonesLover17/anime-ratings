const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); } catch {}

test('D1 schema and conditional writes work against real SQLite', { skip: !DatabaseSync }, async () => {
    const database = new DatabaseSync(':memory:');
    const db = {
        prepare(sql) {
            let args = [];
            return {
                bind(...values) { args = values; return this; },
                async run() { const result = database.prepare(sql).run(...args); return { success: true, meta: { changes: result.changes } }; },
                async first() { return database.prepare(sql).get(...args) || null; },
                async all() { return { results: database.prepare(sql).all(...args) }; }
            };
        }
    };
    const api = require('./helpers/cloudflare.cjs').loadCloudflare();
    const env = { ANIVOID_DB: db };
    try {
        const initial = await api.readState(env);
        initial.registeredUsers.push({ username: 'Ana', friends: [], friendRequests: [] });
        initial.animes.push({ id: 'a1', title: 'Anime', ratings: { ana: { overall: 8 } }, comments: [] });
        await api.writeState(env, initial);
        const first = await api.readState(env);
        const second = await api.readState(env);
        first.animes[0].ratings.ana.overall = 9;
        second.animes[0].ratings.ana.overall = 6;
        await api.writeState(env, first);
        await assert.rejects(api.writeState(env, second), { code: 'STATE_CONFLICT' });
        const saved = await api.readState(env);
        assert.equal(saved.revision, 2);
        assert.equal(saved.animes[0].ratings.ana.overall, 9);
        assert.equal(saved.registeredUsers[0].username, 'Ana');
    } finally { database.close(); }
});

test('concurrent cold-start requests do not share cross-request storage promises and batch DDL on D1', { skip: !DatabaseSync }, async () => {
    const database = new DatabaseSync(':memory:');
    let createCalls = 0;
    let batchCalls = 0;
    let pausedFirstInit = false;
    let releaseFirstInit;
    const firstInitBlocked = new Promise(resolve => { releaseFirstInit = resolve; });

    const db = {
        prepare(sql) {
            let args = [];
            return {
                sql,
                args,
                bind(...values) { args = values; this.args = values; return this; },
                async run() {
                    if (sql.startsWith('CREATE ')) {
                        createCalls++;
                        if (!pausedFirstInit) {
                            pausedFirstInit = true;
                            await firstInitBlocked;
                        }
                    }
                    const result = database.prepare(sql).run(...args);
                    return { success: true, meta: { changes: result.changes } };
                },
                async first() { return database.prepare(sql).get(...args) || null; },
                async all() { return { results: database.prepare(sql).all(...args) }; }
            };
        }
    };

    const api = require('./helpers/cloudflare.cjs').loadCloudflare();
    const env = { ANIVOID_DB: db };
    try {
        // Request 1 pauses mid-initialization. Request 2 must NOT await Request 1's
        // Promise (which would fail under Cloudflare's handle_cross_request_promise_resolution).
        const req1 = api.onRequest({ env, request: new Request('https://anime-ratings.pages.dev/api/health') });
        await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(pausedFirstInit, true);

        const res2 = await api.onRequest({ env, request: new Request('https://anime-ratings.pages.dev/api/health') });
        assert.equal(res2.status, 200);
        assert.deepEqual(await res2.json(), { ok: true, storage: 'cloudflare-d1' });

        releaseFirstInit();
        const res1 = await req1;
        assert.equal(res1.status, 200);

        // Once initialized, subsequent requests must skip DDL completely.
        const createsBeforeWarm = createCalls;
        const res3 = await api.onRequest({ env, request: new Request('https://anime-ratings.pages.dev/api/health') });
        assert.equal(res3.status, 200);
        assert.equal(createCalls, createsBeforeWarm);

        // When D1 batch() is present, cold-start initialization uses a single batch round-trip.
        const batchDatabase = new DatabaseSync(':memory:');
        const batchDb = {
            prepare(sql) {
                let args = [];
                return {
                    sql,
                    bind(...values) { args = values; return this; },
                    getArgs() { return args; },
                    async run() { const result = batchDatabase.prepare(sql).run(...args); return { success: true, meta: { changes: result.changes } }; },
                    async first() { return batchDatabase.prepare(sql).get(...args) || null; },
                    async all() { return { results: batchDatabase.prepare(sql).all(...args) }; }
                };
            },
            async batch(statements) {
                batchCalls++;
                const results = [];
                for (const stmt of statements) results.push(await stmt.run());
                return results;
            }
        };
        try {
            const batchEnv = { ANIVOID_DB: batchDb };
            const firstBatchRes = await api.onRequest({ env: batchEnv, request: new Request('https://anime-ratings.pages.dev/api/health') });
            assert.equal(firstBatchRes.status, 200);
            assert.equal(batchCalls, 1);

            const secondBatchRes = await api.onRequest({ env: batchEnv, request: new Request('https://anime-ratings.pages.dev/api/health') });
            assert.equal(secondBatchRes.status, 200);
            assert.equal(batchCalls, 1);
        } finally { batchDatabase.close(); }
    } finally { database.close(); }
});
