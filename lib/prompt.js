// Dependencies
import Readline from "node:readline";

/**
 * promptIssue
 * Asks for the title, the description and the labels of a new issue, then
 * for a confirmation.
 *
 * @name promptIssue
 * @function
 * @param {Object} options An object containing:
 *
 *  - `input` (Stream): The input stream (default: `process.stdin`).
 *  - `output` (Stream): The output stream (default: `process.stderr`).
 *  - `labels` (Array): The labels of the issue. When given, they are not asked for.
 *
 * @param {Function} callback The callback function, called with `(err, issue)`,
 * where `issue` contains the `title`, `body` and `labels` fields, or is `null`
 * when the creation was not confirmed.
 */
export function promptIssue(options, callback) {
    options = options || {};

    var input = options.input || process.stdin
      , output = options.output || process.stderr
      , rl = Readline.createInterface({ input: input, output: output, terminal: !!input.isTTY })
      , issue = { title: "", body: "", labels: options.labels || [] }
      , bodyLines = []
      , onLine = null
      , done = false
      ;

    function finish(err, result) {
        if (done) { return; }
        done = true;
        rl.close();
        callback(err, result);
    }

    function ask(question, next) {
        onLine = next;
        rl.setPrompt(question);
        rl.prompt();
    }

    function askTitle() {
        ask("Title: ", function (line) {
            issue.title = line.trim();
            if (!issue.title) {
                output.write("The title is required.\n");
                return askTitle();
            }
            output.write("Description (end it with an empty line):\n");
            askBody();
        });
    }

    function askBody() {
        ask("> ", function (line) {
            if (line.trim()) {
                bodyLines.push(line);
                return askBody();
            }
            issue.body = bodyLines.join("\n");
            if (issue.labels.length) { return askConfirmation(); }
            askLabels();
        });
    }

    function askLabels() {
        ask("Labels (comma separated, optional): ", function (line) {
            issue.labels = line.split(",").map(function (l) {
                return l.trim();
            }).filter(Boolean);
            askConfirmation();
        });
    }

    function askConfirmation() {
        ask("Create the issue? [Y/n] ", function (line) {
            finish(null, /^\s*n/i.test(line) ? null : issue);
        });
    }

    rl.on("line", function (line) { onLine(line); });
    rl.on("SIGINT", function () {
        output.write("\n");
        finish(new Error("Cancelled."));
    });
    rl.on("close", function () { finish(new Error("The input ended before the issue was complete.")); });

    askTitle();
}
