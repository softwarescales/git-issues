// Regression tests for #18: ask for the password when it is not passed
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Fs from "node:fs";
import Os from "node:os";
import Path from "node:path";
import PromptPassword from "../lib/prompt.js";

const bin = fileURLToPath(new URL("../bin/git-issues.js", import.meta.url));
const fake = fileURLToPath(new URL("./fixtures/fake-https.js", import.meta.url));
const home = Fs.mkdtempSync(Path.join(Os.tmpdir(), "git-issues-test-"));

after(() => Fs.rmSync(home, { recursive: true, force: true }));

const prompt = (text) => new Promise((resolve) => {
    const input = new PassThrough()
      , output = new PassThrough()
      ;
    let written = "";
    output.on("data", (c) => { written += c; });
    PromptPassword("Password: ", { input, output }, (err, password) => resolve({ err, password, written }));
    if (text === null) { input.end(); } else { input.write(text); }
});

test("reads the password from the input", async () => {
    const { err, password, written } = await prompt("s3cret\n");
    assert.equal(err, null);
    assert.equal(password, "s3cret");
    assert.equal(written, "Password: ");
});

test("fails when the input ends without a password", async () => {
    const { err } = await prompt(null);
    assert.match(err.message, /No password/);
});

const run = (args, stdin) => spawnSync(process.execPath, ["--import", fake, bin, "-r", "https://github.com/foo/bar", ...args], {
    input: stdin
  , encoding: "utf8"
  , env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home })
});

const basic = (user, pass) => "AUTHORIZATION=Basic " + Buffer.from(user + ":" + pass).toString("base64");

test("the CLI asks for the password when only the username is given", () => {
    const res = run(["-u", "me"], "s3cret\n");
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stderr, /Password for me: /);
    assert.ok(res.stderr.includes(basic("me", "s3cret")), res.stderr);
});

test("the CLI asks for the password when -p has no value", () => {
    const res = run(["-u", "me", "-p"], "s3cret\n");
    assert.equal(res.status, 0, res.stderr);
    assert.ok(res.stderr.includes(basic("me", "s3cret")), res.stderr);
});

test("the CLI does not ask when the password is given", () => {
    const res = run(["-u", "me", "-p", "pw"], "");
    assert.equal(res.status, 0, res.stderr);
    assert.doesNotMatch(res.stderr, /Password/);
    assert.ok(res.stderr.includes(basic("me", "pw")), res.stderr);
});
