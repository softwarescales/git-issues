// Interactive, full-screen issue browser (no extra dependencies).
//
//   List view:   ↑/↓ j/k move · enter/→ open · / search · o open in browser · q quit
//   Issue view:  ↑/↓ j/k scroll · space/b page · n/p next/prev issue · o browser · ←/esc/q back

var Readline = require("readline")
  , ChildProcess = require("child_process")
  , Format = require("./format")
  ;

function openInBrowser(url) {
    if (!url) { return false; }
    var cmd, args;
    if (process.platform === "darwin") {
        cmd = "open"; args = [url];
    } else if (process.platform === "win32") {
        cmd = "cmd"; args = ["/c", "start", "", url];
    } else {
        cmd = "xdg-open"; args = [url];
    }
    try {
        var child = ChildProcess.spawn(cmd, args, { stdio: "ignore", detached: true });
        child.on("error", function () {});
        child.unref();
        return true;
    } catch (e) {
        return false;
    }
}

function matches(issue, query) {
    if (!query) { return true; }
    var haystack = [
        "#" + issue.number
      , issue.title
      , issue.body
      , Format.labelNames(issue).join(" ")
      , issue.user && issue.user.login
    ].join("\n").toLowerCase();
    return query.toLowerCase().split(/\s+/).filter(Boolean).every(function (word) {
        return haystack.indexOf(word) !== -1;
    });
}

/**
 * Starts the interactive browser.
 *
 * @param {Array} issues The issues to browse.
 * @param {Object} options `title` (header text) and `style` (from Format.createStyle).
 * @param {Function} done Called when the user quits.
 */
module.exports = function browse(issues, options, done) {
    options = options || {};
    done = done || function () {};

    var out = process.stdout
      , input = process.stdin
      , style = options.style || Format.createStyle(true)
      , state = {
            view: "list"     // "list" | "issue"
          , query: ""
          , searching: false
          , filtered: issues.slice()
          , selected: 0
          , listTop: 0
          , scroll: 0
          , issueLines: []
          , message: ""
        }
      ;

    function size() {
        return { cols: out.columns || 80, rows: out.rows || 24 };
    }

    function applyFilter() {
        var current = state.filtered[state.selected];
        state.filtered = issues.filter(function (i) { return matches(i, state.query); });
        var idx = state.filtered.indexOf(current);
        state.selected = idx === -1 ? 0 : idx;
        state.listTop = 0;
    }

    function currentIssue() {
        return state.filtered[state.selected];
    }

    function buildIssueLines() {
        var issue = currentIssue();
        state.issueLines = issue ? Format.renderIssue(issue, {
            style: style
          , width: Math.max(20, size().cols - 2)
          , indent: ""
        }) : [];
    }

    function statusBar(text) {
        var cols = size().cols;
        return style.inverse(Format.pad(" " + text, cols));
    }

    function renderList() {
        var s = size()
          , bodyHeight = Math.max(1, s.rows - 3)
          , lines = []
          , count = state.filtered.length
          , headerText = (options.title ? options.title + " · " : "") +
                count + (count === issues.length ? "" : "/" + issues.length) +
                " issue" + (issues.length === 1 ? "" : "s") +
                (state.query ? " matching \"" + state.query + "\"" : "")
          ;

        lines.push(style.bold(Format.truncate(" " + headerText, s.cols)));

        if (!count) {
            lines.push("");
            lines.push(style.dim("  No issues match your search. Press esc to clear it."));
        } else {
            var rows = Format.renderList(state.filtered, {
                style: style
              , width: s.cols - 2
            });
            var header = rows.shift();
            lines.push("  " + header);
            bodyHeight -= 1;

            // Keep the selection in view
            if (state.selected < state.listTop) { state.listTop = state.selected; }
            if (state.selected >= state.listTop + bodyHeight) { state.listTop = state.selected - bodyHeight + 1; }

            rows.slice(state.listTop, state.listTop + bodyHeight).forEach(function (row, i) {
                var idx = state.listTop + i;
                if (idx === state.selected) {
                    var plain = Format.stripAnsi(row);
                    lines.push(style.inverse(Format.pad("› " + plain, s.cols)));
                } else {
                    lines.push("  " + row);
                }
            });
        }

        while (lines.length < s.rows - 1) { lines.push(""); }

        var footer;
        if (state.searching) {
            footer = statusBar("/" + state.query + "▏  enter: done · esc: clear");
        } else if (state.message) {
            footer = statusBar(state.message);
        } else {
            footer = statusBar(
                (count ? (state.selected + 1) + "/" + count + "  " : "") +
                "↑↓ move · enter view · / search · o open in browser · q quit"
            );
        }
        lines.push(footer);
        return lines;
    }

    function renderIssue() {
        var s = size()
          , height = Math.max(1, s.rows - 1)
          , maxScroll = Math.max(0, state.issueLines.length - height)
          ;
        state.scroll = Math.min(Math.max(0, state.scroll), maxScroll);

        var lines = state.issueLines.slice(state.scroll, state.scroll + height).map(function (l) {
            return " " + Format.truncate(l, s.cols - 1);
        });
        while (lines.length < height) { lines.push(style.dim("~")); }

        var pct = maxScroll ? Math.round(state.scroll / maxScroll * 100) + "%" : "all";
        lines.push(statusBar(state.message ||
            (state.selected + 1) + "/" + state.filtered.length + "  " + pct +
            "  ↑↓ scroll · space/b page · n/p next/prev · o open in browser · ← back"
        ));
        return lines;
    }

    function draw() {
        var lines = state.view === "list" ? renderList() : renderIssue();
        out.write("\u001b[H" + lines.map(function (l) { return l + "\u001b[K"; }).join("\r\n") + "\u001b[J");
    }

    function flash(msg) {
        state.message = msg;
        draw();
        setTimeout(function () {
            if (state.message === msg) {
                state.message = "";
                draw();
            }
        }, 1500);
    }

    function openSelected() {
        var issue = currentIssue();
        if (!issue) { return; }
        flash(openInBrowser(issue.html_url) ? "Opening " + issue.html_url : "Cannot open the browser");
    }

    function cleanup() {
        input.removeListener("keypress", onKey);
        out.removeListener("resize", onResize);
        if (input.isTTY) { input.setRawMode(false); }
        input.pause();
        // show cursor, leave alternate screen
        out.write("\u001b[?25h\u001b[?1049l");
    }

    function quit() {
        cleanup();
        done();
    }

    function showIssue() {
        if (!currentIssue()) { return; }
        state.view = "issue";
        state.scroll = 0;
        buildIssueLines();
    }

    function onListKey(str, key) {
        var count = state.filtered.length
          , page = Math.max(1, size().rows - 4)
          ;

        if (state.searching) {
            if (key.name === "return" || key.name === "enter") {
                state.searching = false;
            } else if (key.name === "escape") {
                state.searching = false;
                state.query = "";
                applyFilter();
            } else if (key.name === "backspace") {
                state.query = state.query.slice(0, -1);
                applyFilter();
            } else if (key.name === "up" || key.name === "down") {
                state.searching = false;
                return onListKey(str, key);
            } else if (str && !key.ctrl && !key.meta && str >= " ") {
                state.query += str;
                applyFilter();
            }
            return;
        }

        switch (key.name) {
            case "q":
                return quit();
            case "escape":
                if (state.query) {
                    state.query = "";
                    applyFilter();
                    return;
                }
                return quit();
            case "up":
            case "k":
                state.selected = Math.max(0, state.selected - 1);
                return;
            case "down":
            case "j":
                state.selected = Math.min(count - 1, state.selected + 1);
                return;
            case "pageup":
                state.selected = Math.max(0, state.selected - page);
                return;
            case "pagedown":
            case "space":
                state.selected = Math.min(count - 1, state.selected + page);
                return;
            case "home":
                state.selected = 0;
                return;
            case "end":
                state.selected = count - 1;
                return;
            case "g":
                state.selected = key.shift ? count - 1 : 0;
                return;
            case "return":
            case "enter":
            case "right":
            case "l":
                return showIssue();
            case "o":
                return openSelected();
        }

        if (str === "/") {
            state.searching = true;
        }
        state.selected = Math.max(0, Math.min(state.selected, count - 1));
    }

    function onIssueKey(str, key) {
        var page = Math.max(1, size().rows - 2);

        switch (key.name) {
            case "q":
            case "escape":
            case "left":
            case "h":
            case "backspace":
                state.view = "list";
                return;
            case "up":
            case "k":
                state.scroll -= 1;
                return;
            case "down":
            case "j":
            case "return":
            case "enter":
                state.scroll += 1;
                return;
            case "space":
            case "pagedown":
            case "f":
                state.scroll += page;
                return;
            case "b":
            case "pageup":
                state.scroll -= page;
                return;
            case "home":
                state.scroll = 0;
                return;
            case "end":
                state.scroll = Infinity;
                return;
            case "g":
                state.scroll = key.shift ? Infinity : 0;
                return;
            case "n":
                if (state.selected < state.filtered.length - 1) {
                    state.selected += 1;
                    showIssue();
                }
                return;
            case "p":
                if (state.selected > 0) {
                    state.selected -= 1;
                    showIssue();
                }
                return;
            case "o":
                return openSelected();
        }
    }

    function onKey(str, key) {
        key = key || {};
        if (key.ctrl && key.name === "c") { return quit(); }

        state.message = "";
        if (state.view === "list") {
            onListKey(str, key);
        } else {
            onIssueKey(str, key);
        }

        // quit() detached the listeners: do not draw again
        if (input.listenerCount("keypress") && input.listeners("keypress").indexOf(onKey) !== -1) {
            draw();
        }
    }

    function onResize() {
        if (state.view === "issue") { buildIssueLines(); }
        draw();
    }

    Readline.emitKeypressEvents(input);
    if (input.isTTY) { input.setRawMode(true); }
    input.resume();
    input.on("keypress", onKey);
    out.on("resize", onResize);

    // enter alternate screen, hide cursor
    out.write("\u001b[?1049h\u001b[?25l");
    draw();
};

module.exports.openInBrowser = openInBrowser;
