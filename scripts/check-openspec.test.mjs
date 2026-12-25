// Run with `node --test "scripts/*.test.mjs"` (also part of `make test`).
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

import {changedFiles, decide, parseLabels, splitPaths} from './check-openspec.mjs';

test('what the plugin does is its code, without the tests', () => {
    const {product} = splitPaths([
        'server/http.go',
        'server/http_test.go',
        'webapp/src/api.ts',
        'webapp/src/api.test.ts',
        'webapp/src/components/ThreadComposerLock.test.tsx',
        'plugin.json',
        'README.md',
        'scripts/check-openspec.mjs',
        'webapp/scripts/sync-manifest.mjs',
        'go.mod',
    ]);

    assert.deepEqual(product, ['server/http.go', 'webapp/src/api.ts', 'plugin.json']);
});

test('an OpenSpec change is one in progress, an archived one, or a specification', () => {
    const {spec} = splitPaths([
        'openspec/changes/fix-this/proposal.md',
        'openspec/changes/archive/2026-01-01-fix-this/tasks.md',
        'openspec/specs/thread-lock/spec.md',
        'openspec/changes/archive/.gitkeep',
        'openspec/specs/.gitkeep',
        'openspec/config.yaml',
    ]);

    assert.deepEqual(spec, [
        'openspec/changes/fix-this/proposal.md',
        'openspec/changes/archive/2026-01-01-fix-this/tasks.md',
        'openspec/specs/thread-lock/spec.md',
    ]);
});

test('a change to what the plugin does needs an OpenSpec change', () => {
    assert.equal(decide(['webapp/src/api.ts'], []).ok, false);
    assert.equal(decide(['plugin.json'], ['openspec/changes/x/proposal.md']).ok, true);
    assert.equal(decide(['server/http.go'], ['openspec/specs/thread-lock/spec.md']).ok, true);
});

test('documentation, tests, tooling and the specifications alone need none', () => {
    assert.equal(decide([], []).ok, true);
    assert.equal(decide([], ['openspec/changes/x/design.md']).ok, true);
});

test('the label no-spec waives the gate', () => {
    assert.equal(decide(['server/http.go'], [], ['no-spec']).ok, true);
    assert.equal(decide(['server/http.go'], [], ['dependencies']).ok, false);
});

test('labels come as a comma-separated line, whatever the case', () => {
    assert.deepEqual(parseLabels('Dependencies, No-Spec ,'), ['dependencies', 'no-spec']);
    assert.deepEqual(parseLabels(''), []);
    assert.deepEqual(parseLabels(undefined), []);
});

test('a branch is compared with its base, a rename counting as a deletion', () => {
    const dir = mkdtempSync(join(tmpdir(), 'close-thread-gate-'));
    const git = (...args) => execFileSync('git', args, {cwd: dir, encoding: 'utf8'});

    try {
        git('init', '-q', '-b', 'main');
        git('config', 'user.email', 'test@example.com');
        git('config', 'user.name', 'Test');
        writeFileSync(join(dir, 'plugin.json'), '{}');
        git('add', '.');
        git('commit', '-q', '-m', 'first');

        git('checkout', '-q', '-b', 'feature');
        git('mv', 'plugin.json', 'manifest.json');
        writeFileSync(join(dir, 'README.md'), '');
        git('add', '-A');
        git('commit', '-q', '-m', 'moved');

        assert.deepEqual(changedFiles('main', dir), ['README.md', 'manifest.json', 'plugin.json']);
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
});
