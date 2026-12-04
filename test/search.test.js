// Regression tests for #27: search the issues by title or description
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as Format from "../lib/format.js";

const issue = { title: "Crash on start", body: "The app fails when the **config** is missing." };

test("matches the title, case insensitive", () => {
    assert.equal(Format.matchesSearch(issue, "crash"), true);
    assert.equal(Format.matchesSearch(issue, "CRASH ON"), true);
});

test("matches the description", () => {
    assert.equal(Format.matchesSearch(issue, "fails when"), true);
});

test("does not match unrelated text", () => {
    assert.equal(Format.matchesSearch(issue, "pull request"), false);
    assert.equal(Format.matchesSearch({ title: "Foo" }, "bar"), false);
});

test("an empty search matches everything", () => {
    assert.equal(Format.matchesSearch(issue, ""), true);
    assert.equal(Format.matchesSearch({}, "  "), true);
});

test("the CLI documents the --search option", () => {
    const bin = fileURLToPath(new URL("../bin/git-issues.js", import.meta.url));
    const out = spawnSync(process.execPath, [bin, "--help"], { encoding: "utf8" }).stdout;
    assert.match(out, /-q, --search <text>/);
});
