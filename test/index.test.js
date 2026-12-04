// Tests for fetching issues with the built-in https module (replacing request, #29)
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import Https from "node:https";
import Fs from "node:fs";
import Os from "node:os";
import Path from "node:path";

// Use an empty home directory, so no real ~/.github-config.json is picked up
const home = Fs.mkdtempSync(Path.join(Os.tmpdir(), "git-issues-test-"));
process.env.HOME = home;
process.env.USERPROFILE = home;

const { fromProvider, fromPath } = await import("../lib/index.js");

const originalGet = Https.get;
let routes, requests;

// Fake `https.get`: `routes[url]` is `{ status, headers, body }` or an Error
function fakeGet(url, options, callback) {
    const req = new EventEmitter();
    requests.push({ url: String(url), headers: options.headers });
    const route = routes[String(url)];
    process.nextTick(() => {
        if (!route) { return req.emit("error", new Error("Unexpected url: " + url)); }
        if (route instanceof Error) { return req.emit("error", route); }
        const res = new EventEmitter();
        res.statusCode = route.status || 200;
        res.headers = route.headers || {};
        res.resume = () => {};
        callback(res);
        const body = typeof route.body === "string" ? route.body : JSON.stringify(route.body);
        if (body !== undefined) { res.emit("data", Buffer.from(body)); }
        res.emit("end");
    });
    return req;
}

beforeEach(() => {
    routes = {};
    requests = [];
    Https.get = fakeGet;
});

after(() => {
    Https.get = originalGet;
    Fs.rmSync(home, { recursive: true, force: true });
});

const GH = "https://api.github.com/repos/foo/bar/issues?per_page=100&state=";

const fetch = (...args) => new Promise((resolve) => {
    fromProvider(...args, (err, issues, repo) => resolve({ err, issues, repo }));
});

test("fetches GitHub issues over https and filters out pull requests", async () => {
    routes[GH + "open"] = { body: [{ number: 1, title: "Bug" }, { number: 2, pull_request: {} }] };
    const { err, issues, repo } = await fetch("github.com", "foo", "bar", "open", null);
    assert.equal(err, null);
    assert.deepEqual(issues, [{ number: 1, title: "Bug" }]);
    assert.deepEqual(repo, { provider: "github", owner: "foo", name: "bar" });
    assert.equal(requests[0].headers["user-agent"], "git-issues NPM Module");
    assert.equal(requests[0].headers.authorization, undefined);
});

test("uses the requested status", async () => {
    routes[GH + "closed"] = { body: [] };
    const { err, issues } = await fetch("github", "foo", "bar", "closed", null);
    assert.equal(err, null);
    assert.deepEqual(issues, []);
});

test("sends the token as authorization header", async () => {
    routes[GH + "open"] = { body: [] };
    await fetch("github", "foo", "bar", "open", { token: "secret" });
    assert.equal(requests[0].headers.authorization, "token secret");
});

test("uses the token from ~/.github-config.json when no credentials are given", async () => {
    Fs.writeFileSync(Path.join(home, ".github-config.json"), JSON.stringify({ token: " abc " }));
    try {
        routes[GH + "open"] = { body: [] };
        await fetch("github", "foo", "bar", "open", null);
        assert.equal(requests[0].headers.authorization, "token abc");
    } finally {
        Fs.rmSync(Path.join(home, ".github-config.json"));
    }
});

test("follows redirects, like request did", async () => {
    routes[GH + "open"] = { status: 301, headers: { location: "/moved" } };
    routes["https://api.github.com/moved"] = { body: [{ number: 3 }] };
    const { err, issues } = await fetch("github", "foo", "bar", "open", null);
    assert.equal(err, null);
    assert.deepEqual(issues, [{ number: 3 }]);
});

test("fails after too many redirects", async () => {
    routes[GH + "open"] = { status: 302, headers: { location: GH + "open" } };
    const { err } = await fetch("github", "foo", "bar", "open", null);
    assert.match(err.message, /Too many redirects/);
});

test("follows the pagination Link header", async () => {
    const page2 = GH + "open&page=2";
    routes[GH + "open"] = { body: [{ number: 1 }], headers: { link: `<${page2}>; rel="next"` } };
    routes[page2] = { body: [{ number: 2 }] };
    const { err, issues } = await fetch("github", "foo", "bar", "open", null);
    assert.equal(err, null);
    assert.deepEqual(issues.map((i) => i.number), [1, 2]);
});

test("reports API error messages", async () => {
    routes[GH + "open"] = { status: 404, body: { message: "Not Found" } };
    const { err } = await fetch("github", "foo", "bar", "open", null);
    assert.equal(err.message, "Not Found");
});

test("reports invalid JSON responses", async () => {
    routes[GH + "open"] = { status: 500, body: "<html>oops</html>" };
    const { err } = await fetch("github", "foo", "bar", "open", null);
    assert.match(err.message, /Invalid response .*HTTP 500/);
});

test("reports unexpected response shapes", async () => {
    routes[GH + "open"] = { body: { foo: 1 } };
    const { err } = await fetch("github", "foo", "bar", "open", null);
    assert.match(err.message, /Cannot fetch the issues/);
});

test("reports network errors", async () => {
    routes[GH + "open"] = new Error("ECONNRESET");
    const { err } = await fetch("github", "foo", "bar", "open", null);
    assert.equal(err.message, "ECONNRESET");
});

test("rejects unsupported providers without any request", async () => {
    const { err } = await fetch("gitlab.com", "foo", "bar", "open", null);
    assert.equal(err, "Provider not supported: gitlab");
    assert.equal(requests.length, 0);
});

test("fetches and converts Bitbucket issues", async () => {
    routes["https://bitbucket.org/api/1.0/repositories/foo/bar/issues?limit=50&status=new"] = {
        body: { issues: [{ local_id: 7, title: "T", status: "new", reported_by: { username: "u" } }] }
    };
    const { err, issues } = await fetch("bitbucket.org", "foo", "bar", "open", null);
    assert.equal(err, null);
    assert.equal(issues[0].number, 7);
    assert.equal(issues[0].user.login, "u");
    assert.equal(issues[0].html_url, "https://bitbucket.org/foo/bar/issues/7");
});

test("fromPath accepts a remote url", async () => {
    routes[GH + "open"] = { body: [{ number: 5 }] };
    const { err, issues } = await new Promise((resolve) => {
        fromPath("https://github.com/foo/bar.git", "open", null, (err, issues) => resolve({ err, issues }));
    });
    assert.equal(err, null);
    assert.deepEqual(issues, [{ number: 5 }]);
});

test("fromPath fails for a missing local path", async () => {
    const err = await new Promise((resolve) => fromPath(Path.join(home, "missing"), "open", null, resolve));
    assert.match(err.message, /doesn't exist/);
});
