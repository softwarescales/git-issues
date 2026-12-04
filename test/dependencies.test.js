// Regression tests for #29: the deprecated `request` package must not be used.
import { test } from "node:test";
import assert from "node:assert/strict";
import Fs from "node:fs";

const read = (path) => Fs.readFileSync(new URL(path, import.meta.url), "utf8");
const Package = JSON.parse(read("../package.json"));

test("package.json does not depend on the deprecated request package", () => {
    const deps = Object.assign({}, Package.dependencies, Package.devDependencies);
    assert.equal(deps.request, undefined);
});

test("package-lock.json does not install request", () => {
    const lock = JSON.parse(read("../package-lock.json"));
    assert.equal(lock.packages["node_modules/request"], undefined);
});

test("the library does not import request", () => {
    const source = read("../lib/index.js");
    assert.doesNotMatch(source, /from\s+["']request["']|require\(\s*["']request["']\s*\)/);
});
