// Preloaded (`node --import`) by the CLI tests, to fake the GitHub API
// without any network.
import Https from "node:https";
import { EventEmitter } from "node:events";

// POST requests (creating issues) print the sent body and answer with issue #42
Https.request = function (url, options, callback) {
    const req = new EventEmitter();
    req.end = (data) => {
        process.stderr.write("POST " + url + " " + data + "\n");
        process.nextTick(() => {
            const res = new EventEmitter();
            res.statusCode = 201;
            res.headers = {};
            callback(res);
            res.emit("data", Buffer.from(JSON.stringify({ number: 42, html_url: "https://github.com/foo/bar/issues/42" })));
            res.emit("end");
        });
    };
    return req;
};
