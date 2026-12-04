// Preloaded (`node --import`) by the CLI tests: answers every GET with no
// issues and prints the authorization header to stderr, without any network.
import Https from "node:https";
import { EventEmitter } from "node:events";

Https.get = function (url, options, callback) {
    const req = new EventEmitter();
    process.stderr.write("AUTHORIZATION=" + (options.headers.authorization || "") + "\n");
    process.nextTick(() => {
        const res = new EventEmitter();
        res.statusCode = 200;
        res.headers = {};
        callback(res);
        res.emit("data", Buffer.from("[]"));
        res.emit("end");
    });
    return req;
};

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
