// Run with `node --test "scripts/*.test.mjs"` (also part of `make test`).
import assert from 'node:assert/strict';
import test from 'node:test';

import {badge, goCoverage} from './coverage-badge.mjs';

test('the coverage of a Go profile is the figure go tool cover prints as its total', () => {
    const profile = [
        'mode: set',
        'example/server/http.go:10.2,12.3 3 1',
        'example/server/http.go:20.2,24.3 5 0',
        'example/server/plugin.go:1.2,2.3 2 2',
        '',
    ].join('\n');

    // 5 of 10 statements were run; a block run twice counts once.
    assert.equal(goCoverage(profile), 50);
    assert.equal(goCoverage('mode: set\n'), 0);
});

test('a badge says the rounded figure, green from 80 and yellow from 60', () => {
    assert.deepEqual(badge('server coverage', 92.1), {
        schemaVersion: 1,
        label: 'server coverage',
        message: '92%',
        color: 'green',
    });
    assert.equal(badge('x', 79.9).color, 'yellow');
    assert.equal(badge('x', 59.4).message, '59%');
    assert.equal(badge('x', 59.4).color, 'red');
});
