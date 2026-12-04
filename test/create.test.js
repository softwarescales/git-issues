// Regression tests for #25: create issues from the command line
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Https from "node:https";
import Fs from "node:fs";
import Os from "node:os";
import Path from "node:path";
import { PassThrough } from "node:stream";
import { promptIssue } from "../lib/prompt.js";

// Use an empty home directory, so no real ~/.github-config.json is picked up
const home = Fs.mkdtempSync(Path.join(Os.tmpdir(), "git-issues-test-"));
process.env.HOME = home;
process.env.USERPROFILE = home;

const GitIssues = await import("../lib/index.js");

const originalRequest = Https.request;
const URL_ = "https://api.github.com/repos/foo/bar/issues";
let requests, reply;

// Fake `https.request`: records the request and answers with `reply`
function fakeRequest(url, options, callback) {
    const req = new EventEmitter();
    const sent = { url: String(url), method: options.method, headers: options.headers, body: "" };
    requests.push(sent);
    req.end = (data) => {
        sent.body = data ? String(data) : "";
        process.nextTick(() => {
            const res = new EventEmitter();
            res.statusCode = reply.status;
            res.headers = {};
            callback(res);
            res.emit("data", Buffer.from(JSON.stringify(reply.body)));
            res.emit("end");
        });
    };
    return req;
}

beforeEach(() => {
    requests = [];
    reply = { status: 201, body: { number: 42, html_url: "https://github.com/foo/bar/issues/42" } };
    Https.request = fakeRequest;
});

after(() => {
    Https.request = originalRequest;
    Fs.rmSync(home, { recursive: true, force: true });
});

const create = (...args) => new Promise((resolve) => {
    GitIssues.createIssue(...args, (err, issue, repo) => resolve({ err, issue, repo }));
});

test("creates a GitHub issue with title, body and labels", async () => {
    const { err, issue, repo } = await create("github.com", "foo", "bar", {
        title: " Crash ", body: "Steps", labels: ["bug"]
    }, { token: "secret" });
    assert.equal(err, null);
    assert.equal(issue.number, 42);
    assert.deepEqual(repo, { provider: "github", owner: "foo", name: "bar" });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, URL_);
    assert.equal(requests[0].method, "POST");
    assert.equal(requests[0].headers.authorization, "token secret");
    assert.deepEqual(JSON.parse(requests[0].body), { title: "Crash", body: "Steps", labels: ["bug"] });
});

test("uses basic auth with username and password", async () => {
    await create("github", "foo", "bar", { title: "T" }, { username: "u", password: "p" });
    assert.equal(requests[0].headers.authorization, "Basic " + Buffer.from("u:p").toString("base64"));
    assert.deepEqual(JSON.parse(requests[0].body), { title: "T" });
});

test("uses the token from ~/.github-config.json", async () => {
    Fs.writeFileSync(Path.join(home, ".github-config.json"), JSON.stringify({ token: "abc" }));
    try {
        await create("github", "foo", "bar", { title: "T" }, {});
        assert.equal(requests[0].headers.authorization, "token abc");
    } finally {
        Fs.rmSync(Path.join(home, ".github-config.json"));
    }
});

test("requires authentication", async () => {
    const { err } = await create("github", "foo", "bar", { title: "T" }, {});
    assert.match(err.message, /Authentication is needed/);
    assert.equal(requests.length, 0);
});

test("requires a title", async () => {
    const { err } = await create("github", "foo", "bar", { title: "  " }, { token: "x" });
    assert.match(err.message, /title is required/);
    assert.equal(requests.length, 0);
});

test("reports API errors", async () => {
    reply = { status: 401, body: { message: "Bad credentials" } };
    const { err } = await create("github", "foo", "bar", { title: "T" }, { token: "x" });
    assert.equal(err.message, "Bad credentials");
});

test("rejects providers that do not support creating issues", async () => {
    const { err } = await create("bitbucket.org", "foo", "bar", { title: "T" }, { token: "x" });
    assert.match(err.message, /not supported/);
    assert.equal(requests.length, 0);
});

test("createIssueFromPath accepts a remote url", async () => {
    const { err, issue } = await new Promise((resolve) => {
        GitIssues.createIssueFromPath("https://github.com/foo/bar.git", { title: "T" }, { token: "x" }, (err, issue) => resolve({ err, issue }));
    });
    assert.equal(err, null);
    assert.equal(issue.number, 42);
    assert.equal(requests[0].url, URL_);
});

// Interactive creation: the title, description and labels are asked for

const prompt = (answers, options) => new Promise((resolve) => {
    const input = new PassThrough()
      , output = new PassThrough()
      ;
    let written = "";
    output.on("data", (c) => { written += c; });
    promptIssue(Object.assign({ input, output }, options), (err, issue) => resolve({ err, issue, written }));
    input.end(answers);
});

test("asks for the title, the description and the labels", async () => {
    const { err, issue, written } = await prompt("Crash\nLine 1\nLine 2\n\nbug, ui\ny\n");
    assert.equal(err, null);
    assert.deepEqual(issue, { title: "Crash", body: "Line 1\nLine 2", labels: ["bug", "ui"] });
    assert.match(written, /Title: /);
    assert.match(written, /Description/);
    assert.match(written, /Labels/);
    assert.match(written, /Create the issue\? \[Y\/n\]/);
});

test("asks again for an empty title, and accepts an empty description", async () => {
    const { err, issue, written } = await prompt("\nCrash\n\n\n\n");
    assert.equal(err, null);
    assert.deepEqual(issue, { title: "Crash", body: "", labels: [] });
    assert.match(written, /title is required/);
});

test("does not ask for the labels when they are given", async () => {
    const { issue, written } = await prompt("Crash\n\ny\n", { labels: ["bug"] });
    assert.deepEqual(issue, { title: "Crash", body: "", labels: ["bug"] });
    assert.doesNotMatch(written, /Labels/);
});

test("gives no issue when the creation is not confirmed", async () => {
    const { err, issue } = await prompt("Crash\n\n\nn\n");
    assert.equal(err, null);
    assert.equal(issue, null);
});

test("fails when the input ends too early", async () => {
    const { err } = await prompt("Crash\n");
    assert.match(err.message, /input ended/);
});

const bin = fileURLToPath(new URL("../bin/git-issues.js", import.meta.url));
const fake = fileURLToPath(new URL("./fixtures/fake-https.js", import.meta.url));

const run = (args, stdin) => spawnSync(process.execPath, ["--import", fake, bin, "-r", "https://github.com/foo/bar", ...args], {
    input: stdin
  , encoding: "utf8"
  , env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home })
});

test("the CLI documents the --create flag", () => {
    const out = spawnSync(process.execPath, [bin, "--help"], { encoding: "utf8" }).stdout;
    assert.match(out, /-C, --create  /);
});

test("the CLI creates the issue from the answers", () => {
    Fs.writeFileSync(Path.join(home, ".github-config.json"), JSON.stringify({ token: "abc" }));
    try {
        const res = run(["-C", "-l", "bug"], "Crash\nSteps\n\ny\n");
        assert.equal(res.status, 0, res.stderr);
        assert.ok(res.stderr.includes('POST ' + URL_ + ' {"title":"Crash","body":"Steps","labels":["bug"]}'), res.stderr);
        assert.match(res.stdout + res.stderr, /Created the issue #42/);
    } finally {
        Fs.rmSync(Path.join(home, ".github-config.json"));
    }
});

test("the CLI does not create the issue when it is not confirmed", () => {
    const res = run(["-C"], "Crash\n\n\nn\n");
    assert.equal(res.status, 0, res.stderr);
    assert.doesNotMatch(res.stderr, /POST/);
    assert.match(res.stdout + res.stderr, /not created/);
});
