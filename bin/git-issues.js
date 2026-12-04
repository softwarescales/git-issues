#!/usr/bin/env node

// Dependencies
import GitIssues from "../lib/index.js";
import * as Format from "../lib/format.js";
import Interactive from "../lib/interactive.js";
import PromptPassword, { promptIssue as PromptIssue } from "../lib/prompt.js";
import { parseArgs as ParseArgs } from "node:util";
import Fs from "node:fs";
import Logger from "bug-killer";

const Package = JSON.parse(Fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));

// Exit quietly when the output is closed early (e.g. `git-issues | head`)
process.stdout.on("error", function (err) {
    if (err.code === "EPIPE") { process.exit(0); }
    throw err;
});

// Logger defaults
Logger.config.displayDate = false;
Logger.config.logLevel = 4;

// Command line options: [long name, short alias, value name (none for flags), description]
const OPTIONS = [
    ["user", "u", "username", "The provider username."]
  , ["password", "p", "password", "The provider password or token. When it is omitted with --user (or -p has no value), it is asked for."]
  , ["repo", "r", "path", "The path (or url) to the repository."]
  , ["status", "s", "status", "The status of the issues: open (default), closed or all."]
  , ["label", "l", "label", "The label(s) to search for (comma separated)."]
  , ["search", "q", "text", "Show only the issues whose title or description contains this text."]
  , ["create", "C", null, "Create a new issue: its title, description and labels (unless --label is given) are asked for."]
  , ["details", "d", null, "Show the description of each issue, not only the title."]
  , ["lines", "n", "count", "With --details, show at most this many description lines per issue."]
  , ["compact", "c", null, "Show a compact, borderless list instead of the table."]
  , ["interactive", "i", null, "Browse the issues interactively."]
  , ["no-color", null, null, "Disable colors."]
  , ["help", "h", null, "Displays this help."]
  , ["version", "v", null, "Displays version information."]
];

const EXAMPLES = [
    "git-issues # No authentification for public repositories"
  , "git-issues -u your-username -p 'your-password'"
  , "git-issues -u your-username -p # Ask for the password"
  , "git-issues -r ../another-repository"
  , "git-issues -s 'closed'"
  , "git-issues -l enhancement,bug"
  , "git-issues -q 'crash on start' # Search the issue titles and descriptions"
  , "git-issues -C # Create an issue"
  , "git-issues -d # Show the issue descriptions too"
  , "git-issues -d -n 10 # Show the first 10 lines of every description"
  , "git-issues -c # Compact list instead of the table"
  , "git-issues -i # Browse the issues interactively"
];

function helpText() {
    var names = OPTIONS.map(function (o) {
            return (o[1] ? "-" + o[1] + ", " : "") + "--" + o[0] + (o[2] ? " <" + o[2] + ">" : "");
        })
      , nameWidth = Math.max.apply(null, names.map(function (n) { return n.length; })) + 2
      , descWidth = Math.max(30, Math.min(process.stdout.columns || 80, 100) - nameWidth - 2)
      , lines = ["Usage: " + Package.name + " [options]", "", "Options:"]
      ;

    OPTIONS.forEach(function (o, i) {
        Format.wrapLine(o[3], descWidth).forEach(function (l, j) {
            lines.push("  " + (j ? "" : names[i]).padEnd(nameWidth) + l);
        });
    });

    lines.push("", "Examples:");
    EXAMPLES.forEach(function (e) { lines.push("  " + e); });
    lines.push("", "Documentation can be found at https://github.com/SoftwareScales/git-issues");
    return lines.join("\n");
}

// A -p/--password without a value means: ask for the password
var askPassword = false
  , args = process.argv.slice(2).filter(function (arg, i, all) {
        var bare = (arg === "-p" || arg === "--password") && (i === all.length - 1 || /^-/.test(all[i + 1]));
        if (bare) { askPassword = true; }
        return !bare;
    })
  ;

var parsed = null;
try {
    parsed = ParseArgs({
        args: args
      ,
        options: OPTIONS.reduce(function (acc, o) {
            acc[o[0]] = { type: o[2] ? "string" : "boolean" };
            if (o[1]) { acc[o[0]].short = o[1]; }
            return acc;
        }, {})
      , allowPositionals: false
      , strict: true
    }).values;
} catch (err) {
    Logger.log(err.message + "\nRun `" + Package.name + " --help` to see the available options.", "error");
    process.exit(1);
}

if (parsed.help) {
    console.log(helpText());
    process.exit(0);
}

if (parsed.version) {
    console.log("Git Issues v" + Package.version);
    process.exit(0);
}

// Same shape as the former option objects: `value` and `is_provided`
function option(name, def) {
    var provided = parsed[name] !== undefined;
    return { value: provided ? parsed[name] : def, is_provided: provided };
}

var usernameOption = option("user")
  , passwordOption = option("password")
  , repoOption = option("repo", process.cwd())
  , statusOption = option("status")
  , labelOption = option("label")
  , searchOption = option("search")
  , createOption = option("create")
  , detailsOption = option("details")
  , linesOption = option("lines")
  , compactOption = option("compact")
  , interactiveOption = option("interactive")
  , noColorOption = option("no-color")
  ;

var isTTY = !!process.stdout.isTTY
  , useColor = isTTY && !noColorOption.is_provided && !process.env.NO_COLOR
  , style = Format.createStyle(useColor)
    // When piped, do not truncate the list rows
  , termWidth = isTTY ? (process.stdout.columns || 80) : Infinity
  , maxLines = parseInt(linesOption.value, 10) || 0
  ;

if (linesOption.is_provided && (isNaN(parseInt(linesOption.value, 10)) || linesOption.value < 0)) {
    Logger.log("The --lines value must be a positive number.", "error");
    process.exit(1);
}

if (interactiveOption.is_provided && !(isTTY && process.stdin.isTTY)) {
    Logger.log("Interactive mode needs a terminal (stdin and stdout must be a TTY).", "error");
    process.exit(1);
}

if (!passwordOption.is_provided && (askPassword || usernameOption.is_provided)) {
    passwordOption.value = await new Promise(function (resolve) {
        PromptPassword("Password" + (usernameOption.value ? " for " + usernameOption.value : "") + ": ", {}, function (err, password) {
            if (err) {
                Logger.log(err.message, "error");
                process.exit(1);
            }
            resolve(password);
        });
    });
}

var newIssue = null;
if (createOption.is_provided) {
    newIssue = await new Promise(function (resolve) {
        PromptIssue({
            labels: (labelOption.value || "").split(",").map(function (l) {
                return l.trim();
            }).filter(Boolean)
        }, function (err, issue) {
            if (err) {
                Logger.log(err.message, "error");
                process.exit(1);
            }
            if (!issue) {
                Logger.log("The issue was not created.", "info");
                process.exit(0);
            }
            resolve(issue);
        });
    });
}

if (createOption.is_provided) {
    GitIssues.createIssueFromPath(repoOption.value, newIssue, {
        username: usernameOption.value
      , password: passwordOption.value
    }, function (err, issue) {
        if (err) {
            Logger.log(err, "error");
            process.exit(1);
        }
        Logger.log("Created the issue #" + issue.number + ": " + issue.html_url, "info");
        process.exit(0);
    });
} else GitIssues.fromPath(repoOption.value, statusOption.value, {
    username: usernameOption.value
  , password: passwordOption.value
}, function (err, issues, repo) {
    if (err) {
        Logger.log(err, "error");
        process.exit(1);
    }

    issues = (issues || []).slice().sort(function (a, b) {
        return b.number - a.number;
    });

    if (labelOption.value) {
        var wanted = labelOption.value.split(",").map(function (l) {
            return l.trim().toLowerCase();
        }).filter(Boolean);
        issues = issues.filter(function (issue) {
            return Format.labelNames(issue).some(function (name) {
                return wanted.indexOf(name.toLowerCase()) !== -1;
            });
        });
    }

    if (searchOption.value) {
        issues = issues.filter(function (issue) {
            return Format.matchesSearch(issue, searchOption.value);
        });
    }

    var status = statusOption.value || "open"
      , repoName = repo ? repo.owner + "/" + repo.name : ""
      ;

    if (!issues.length) {
        Logger.log("No " + (status === "all" ? "" : status + " ") + "issues" +
            (labelOption.value ? " with the label(s) " + labelOption.value : "") +
            (searchOption.value ? " matching \"" + searchOption.value + "\"" : "") +
            (repoName ? " in " + repoName : " in this repository") + ".", "info");
        process.exit(0);
    }

    var summary = issues.length + " " + (status === "all" ? "" : status + " ") +
        "issue" + (issues.length === 1 ? "" : "s");

    if (interactiveOption.is_provided) {
        return Interactive(issues, {
            title: (repoName ? repoName + " · " : "") + (status === "all" ? "all" : status)
          , style: style
        }, function () {
            process.exit(0);
        });
    }

    var lines = [];
    if (isTTY) {
        lines.push("");
        lines.push(style.bold(repoName) + (repoName ? style.dim(" · ") : "") + style.dim(summary));
        lines.push("");
    }

    if (detailsOption.is_provided) {
        lines = lines.concat(Format.renderDetails(issues, {
            style: style
          , width: isTTY ? termWidth : 100
          , maxLines: maxLines
        }));
    } else {
        lines = lines.concat(Format.renderList(issues, {
            style: style
          , width: termWidth
          , table: !compactOption.is_provided
          , header: isTTY
        }));
    }

    process.stdout.write(lines.join("\n") + "\n" + (isTTY ? "\n" : ""));
});
