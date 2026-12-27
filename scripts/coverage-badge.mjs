#!/usr/bin/env node

// The coverage badges of the README, from what `make coverage` measured: the
// statements of the server part (a Go cover profile) and the lines of the web
// app (vitest with the v8 provider). One JSON file per badge, for a shields.io
// endpoint badge; CI publishes them on the `coverage-badge` branch
// (.github/workflows/ci.yml).
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const SERVER_PROFILE = 'server/coverage.out';
const WEBAPP_SUMMARY = 'webapp/coverage/coverage-summary.json';

// What a badge says, and its color.
export function badge(label, percent) {
    return {
        schemaVersion: 1,
        label,
        message: `${Math.round(percent)}%`,
        color: percent >= 80 ? 'green' : percent >= 60 ? 'yellow' : 'red',
    };
}

// The statement coverage of a Go cover profile, in percent: the figure
// `go tool cover -func` prints as its total. After the `mode:` line, every
// line is `file:block numberOfStatements count`.
export function goCoverage(profile) {
    let statements = 0;
    let covered = 0;
    for (const line of profile.split('\n')) {
        const fields = line.trim().split(/\s+/);
        if (fields.length !== 3) {
            continue;
        }

        const number = Number(fields[1]);
        statements += number;
        if (Number(fields[2]) > 0) {
            covered += number;
        }
    }

    return statements ? (covered / statements) * 100 : 0;
}

function main() {
    const server = goCoverage(readFileSync(SERVER_PROFILE, 'utf8'));
    const webapp = JSON.parse(readFileSync(WEBAPP_SUMMARY, 'utf8')).total.lines.pct;

    writeFileSync('coverage-server.json', JSON.stringify(badge('server coverage', server)));
    writeFileSync('coverage-webapp.json', JSON.stringify(badge('webapp coverage', webapp)));
    process.stdout.write(`server coverage ${Math.round(server)}% of statements, webapp coverage ${Math.round(webapp)}% of lines: coverage-server.json, coverage-webapp.json\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main();
}
