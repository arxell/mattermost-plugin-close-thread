// Run with `node --test "scripts/*.test.mjs"` (also part of `make test`).
//
// The documentation in step with what it describes. A number or a name written
// down by hand goes stale in silence: the README's table of capabilities names
// the specifications there are, e2e/README.md counts the checks the two
// scripts make, and AGENTS.md names the checks main requires among the jobs
// of the workflows.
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

// "**`plugin-ci` and `openspec` are required to merge into `main`.**" in
// AGENTS.md: the jobs the branch protection waits for.
const REQUIRED_CHECKS = /\*\*((?:`[^`]+`(?:, | and )?)+) are required to merge into `main`\.\*\*/;

const requiredChecks = (markdown) => [...(markdown.match(REQUIRED_CHECKS) || ['', ''])[1].matchAll(/`([^`]+)`/g)].map(([, name]) => name);

// The jobs of every workflow: the keys under `jobs:`, up to the next top-level
// key. The name a check carries is its job's.
const jobsOfTheWorkflows = () => readdirSync(join(ROOT, '.github/workflows'))
    .filter((name) => name.endsWith('.yml'))
    .flatMap((name) => {
        const afterJobs = read(join('.github/workflows', name)).split(/^jobs:$/m)[1] || '';
        const block = afterJobs.split(/^\S/m)[0];
        return [...block.matchAll(/^ {2}([\w-]+):$/gm)].map(([, job]) => job);
    });

test('the README names every specification there is, and no other', () => {
    assert.deepEqual(capabilitiesNamed(read('README.md')), specifications());
});

test('e2e/README.md counts the checks the two scripts make', () => {
    const documented = Object.fromEntries(
        [...read('e2e/README.md').matchAll(CHECKS_COUNT)].map(([, script, count]) => [script, Number(count)]),
    );

    assert.deepEqual(documented, {['api-check.py']: checksMade('api-check.py'), ['ui-check.mjs']: checksMade('ui-check.mjs')});
});

test('AGENTS.md names, among the jobs of the workflows, the checks main requires to merge', () => {
    const required = requiredChecks(read('AGENTS.md'));

    assert.ok(required.length > 0, 'AGENTS.md says which checks are required to merge into main');
    for (const name of required) {
        assert.ok(jobsOfTheWorkflows().includes(name), `${name} is required to merge, and is a job of no workflow`);
    }
});
