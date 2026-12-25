#!/usr/bin/env node

// The gate of a pull request: a change to what the plugin does has to come
// with an OpenSpec change (CONTRIBUTING.md, "Specification (OpenSpec)").
//
//   BASE_REF=origin/main PR_LABELS=dependencies,no-spec node scripts/check-openspec.mjs
//
// Compares the branch with BASE_REF (a pull request with its base) and
// refuses it when it changes the plugin's code without touching
// openspec/changes/ or openspec/specs/. A pull request labeled `no-spec`
// passes whatever it changes: the label says it changes no behavior.
//
// That the specifications validate is the CLI's own check, run next to this
// one by `make check-spec`.
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export const NO_SPEC_LABEL = 'no-spec';

// What the plugin does is decided by its code. Tests, tooling, the servers
// for local checks and documentation decide nothing.
const PRODUCT = [
    /^server\/[^/]+\.go$/,
    /^webapp\/src\//,
    /^plugin\.json$/,
];
const NOT_PRODUCT = [
    /\.test\.tsx?$/,
    /_test\.go$/,
];

// An OpenSpec change: one in progress, one finished and archived, or a
// specification itself.
const SPEC = [
    /^openspec\/changes\/.+/,
    /^openspec\/specs\/.+/,
];
const NOT_SPEC = [/\.gitkeep$/];

const under = (file, patterns) => patterns.some((pattern) => pattern.test(file));

export function splitPaths(files) {
    const isProduct = (file) => under(file, PRODUCT) && !under(file, NOT_PRODUCT);
    const isSpec = (file) => under(file, SPEC) && !under(file, NOT_SPEC);

    return {
        product: files.filter(isProduct),
        spec: files.filter(isSpec),
    };
}

export function parseLabels(text = '') {
    return text.split(',').map((label) => label.trim().toLowerCase()).filter(Boolean);
}

export function decide(product, spec, labels = []) {
    if (labels.includes(NO_SPEC_LABEL)) {
        return {ok: true, why: `labeled ${NO_SPEC_LABEL}`};
    }

    if (product.length > 0 && spec.length === 0) {
        return {ok: false, why: 'changes what the plugin does and carries no OpenSpec change'};
    }

    return {ok: true, why: product.length === 0 ? 'changes nothing of what the plugin does' : 'comes with an OpenSpec change'};
}

// The files the branch changed since it left `baseRef`. Renames count as a
// deletion and an addition, so that code moved out of the plugin is seen.
export function changedFiles(baseRef, cwd) {
    const out = execFileSync('git', ['diff', '--name-only', '--no-renames', `${baseRef}...HEAD`], {cwd, encoding: 'utf8'});

    return out.split('\n').map((file) => file.trim()).filter(Boolean);
}

function main() {
    const baseRef = process.env.BASE_REF || 'origin/main';
    const labels = parseLabels(process.env.PR_LABELS || '');

    let files;
    try {
        files = changedFiles(baseRef);
    } catch (error) {
        console.error(`openspec gate: cannot compare with ${baseRef} — ${error.message.split('\n')[0]}`);
        console.error('  fetch it first (git fetch origin), or name the base with BASE_REF');
        process.exitCode = 1;
        return;
    }

    const {product, spec} = splitPaths(files);
    const verdict = decide(product, spec, labels);

    console.log(`openspec gate: ${files.length} files changed against ${baseRef}: ${product.length} of what the plugin does, ${spec.length} of OpenSpec; labels: ${labels.join(', ') || 'none'}`);
    product.forEach((file) => console.log(`  does:  ${file}`));
    spec.forEach((file) => console.log(`  spec:  ${file}`));

    if (verdict.ok) {
        console.log(`openspec gate: ok, ${verdict.why}`);
        return;
    }

    console.error(`openspec gate: REFUSED, the pull request ${verdict.why}.`);
    console.error('  Add a change with `npx -y @fission-ai/openspec@latest new change <name>` under openspec/changes/,');
    console.error('  or update openspec/specs/ — or label the pull request `no-spec` when it changes no behavior');
    console.error('  (a refactor, a test, a fix that brings the code in line with the specification).');
    process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main();
}
