// Run with `node --test "scripts/*.test.mjs"` (also part of `make test`).
//
// The documentation in step with what it describes. A number written down by
// hand goes stale in silence: the README's table of capabilities names the
// specifications there are, and e2e/README.md counts the checks the two
// scripts make.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

// A row of the README's table of capabilities: | `thread-lock` | …
const CAPABILITY_ROW = /^\| `([a-z0-9-]+)` \|/gm;

const capabilitiesNamed = (markdown) => [...markdown.matchAll(CAPABILITY_ROW)].map(([, name]) => name).sort();

const specifications = () => readdirSync(join(ROOT, 'openspec/specs')).filter((name) => !name.startsWith('.')).sort();

// "e2e/api-check.py   # through the REST API: 64 checks"
const CHECKS_COUNT = /e2e\/(api-check\.py|ui-check\.mjs)[^\n]*?: (\d+) checks/g;

const checksMade = (script) => [...read(join('e2e', script)).matchAll(/^\s*check\(/gm)].length;

test('the README names every specification there is, and no other', () => {
    assert.deepEqual(capabilitiesNamed(read('README.md')), specifications());
});

test('e2e/README.md counts the checks the two scripts make', () => {
    const documented = Object.fromEntries(
        [...read('e2e/README.md').matchAll(CHECKS_COUNT)].map(([, script, count]) => [script, Number(count)]),
    );

    assert.deepEqual(documented, {['api-check.py']: checksMade('api-check.py'), ['ui-check.mjs']: checksMade('ui-check.mjs')});
});
