// Terminal formatting helpers shared by the list, details and interactive views.
// Dependency-free on purpose: everything here works on plain strings.

const ANSI_REGEX = /\u001b\[[0-9;?]*[A-Za-z]/g;

/*
 * Color helpers. They are no-ops when colors are disabled, so the
 * renderers can call them unconditionally.
 */
function createStyle(enabled) {
    function wrap(open, close) {
        return function (str) {
            str = String(str);
            return enabled ? "\u001b[" + open + "m" + str + "\u001b[" + close + "m" : str;
        };
    }

    var style = {
        enabled: enabled
      , bold: wrap("1", "22")
      , dim: wrap("2", "22")
      , italic: wrap("3", "23")
      , underline: wrap("4", "24")
      , inverse: wrap("7", "27")
      , strike: wrap("9", "29")
      , red: wrap("31", "39")
      , green: wrap("32", "39")
      , yellow: wrap("33", "39")
      , blue: wrap("34", "39")
      , magenta: wrap("35", "39")
      , cyan: wrap("36", "39")
      , gray: wrap("90", "39")
    };

    // 24-bit color from a hex string such as "d73a4a"
    style.hex = function (hex, str) {
        var rgb = hexToRgb(hex);
        if (!enabled || !rgb) { return String(str); }
        return "\u001b[38;2;" + rgb.join(";") + "m" + str + "\u001b[39m";
    };

    return style;
}

function hexToRgb(hex) {
    var m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}

// Label colors that are too dark (or too light) are hard to read on a
// terminal background; lift very dark ones so they remain visible.
function readableHex(hex) {
    var rgb = hexToRgb(hex);
    if (!rgb) { return null; }
    var luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    if (luminance < 0.35) {
        rgb = rgb.map(function (c) { return Math.round(c + (255 - c) * 0.45); });
    }
    return rgb.map(function (c) { return ("0" + c.toString(16)).slice(-2); }).join("");
}

function stripAnsi(str) {
    return String(str).replace(ANSI_REGEX, "");
}

// Width of a single code point in terminal cells (0, 1 or 2).
function charWidth(cp) {
    if (cp === 0 || cp < 32 || (cp >= 0x7f && cp < 0xa0)) { return 0; }
    // Combining marks, zero width joiner and variation selectors
    if ((cp >= 0x300 && cp <= 0x36f) || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f)) { return 0; }
    if (
        (cp >= 0x1100 && cp <= 0x115f) ||
        (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
        (cp >= 0xac00 && cp <= 0xd7a3) ||
        (cp >= 0xf900 && cp <= 0xfaff) ||
        (cp >= 0xfe30 && cp <= 0xfe4f) ||
        (cp >= 0xff00 && cp <= 0xff60) ||
        (cp >= 0xffe0 && cp <= 0xffe6) ||
        (cp >= 0x1f300 && cp <= 0x1f64f) ||
        (cp >= 0x1f900 && cp <= 0x1f9ff) ||
        (cp >= 0x20000 && cp <= 0x3fffd)
    ) {
        return 2;
    }
    return 1;
}

// Visible width of a string (ANSI codes ignored)
function width(str) {
    var w = 0;
    for (var ch of stripAnsi(str)) {
        w += charWidth(ch.codePointAt(0));
    }
    return w;
}

/*
 * Truncate a string to `max` visible cells, appending an ellipsis when cut.
 * ANSI sequences are preserved (and a reset is appended when cutting).
 */
function truncate(str, max) {
    str = String(str);
    if (width(str) <= max) { return str; }
    if (max <= 0) { return ""; }

    var out = ""
      , w = 0
      , i = 0
      , hadAnsi = false
      ;

    while (i < str.length) {
        if (str[i] === "\u001b") {
            ANSI_REGEX.lastIndex = i;
            var m = ANSI_REGEX.exec(str);
            if (m && m.index === i) {
                out += m[0];
                hadAnsi = true;
                i += m[0].length;
                continue;
            }
        }
        var cp = str.codePointAt(i)
          , ch = String.fromCodePoint(cp)
          , cw = charWidth(cp)
          ;
        if (w + cw > max - 1) { break; }
        out += ch;
        w += cw;
        i += ch.length;
    }
    ANSI_REGEX.lastIndex = 0;

    return out + (hadAnsi ? "\u001b[0m" : "") + "…";
}

// Pad (or truncate) a string to exactly `size` visible cells
function pad(str, size, alignRight) {
    str = truncate(str, size);
    var fill = new Array(Math.max(0, size - width(str)) + 1).join(" ");
    return alignRight ? fill + str : str + fill;
}

/*
 * Word wrap a single line of text to `max` cells. ANSI-aware enough for our
 * own (word-level) styling. Words longer than a line are hard-broken.
 */
function wrapLine(line, max) {
    if (max < 10) { max = 10; }
    if (width(line) <= max) { return [line]; }

    var words = line.split(/(\s+)/)
      , lines = []
      , current = ""
      ;

    words.forEach(function (word) {
        if (!word) { return; }
        if (width(current + word) <= max) {
            current += word;
            return;
        }
        if (/^\s+$/.test(word)) {
            lines.push(current);
            current = "";
            return;
        }
        if (current.trim()) { lines.push(current.replace(/\s+$/, "")); }
        current = "";
        // Hard-break very long words (URLs, hashes…)
        while (width(word) > max) {
            var plain = stripAnsi(word)
              , chunk = ""
              , rest = ""
              , w = 0
              ;
            for (var ch of plain) {
                if (!rest && w + charWidth(ch.codePointAt(0)) <= max) {
                    chunk += ch;
                    w += charWidth(ch.codePointAt(0));
                } else {
                    rest += ch;
                }
            }
            lines.push(chunk);
            word = rest;
        }
        current = word;
    });

    if (current.trim() || !lines.length) { lines.push(current.replace(/\s+$/, "")); }
    return lines;
}

/*
 * Human friendly relative time ("3 days ago", "2 years ago").
 */
function timeAgo(date, now) {
    if (!date) { return ""; }
    var then = new Date(date).getTime();
    if (isNaN(then)) { return ""; }
    var seconds = Math.max(0, Math.round(((now || Date.now()) - then) / 1000))
      , units = [
            ["year", 365 * 24 * 3600]
          , ["month", 30 * 24 * 3600]
          , ["week", 7 * 24 * 3600]
          , ["day", 24 * 3600]
          , ["hour", 3600]
          , ["minute", 60]
        ]
      ;
    for (var i = 0; i < units.length; ++i) {
        var n = Math.floor(seconds / units[i][1]);
        if (n >= 1) {
            return n + " " + units[i][0] + (n > 1 ? "s" : "") + " ago";
        }
    }
    return "just now";
}

// Short variant used in the compact list ("3d", "2y")
function shortAgo(date) {
    var long = timeAgo(date);
    var m = /^(\d+) (\w)/.exec(long);
    if (!m) { return long === "just now" ? "now" : long; }
    // "month" and "minute" both start with "m": disambiguate
    if (/^\d+ month/.test(long)) { return m[1] + "mo"; }
    return m[1] + m[2];
}

function labelNames(issue) {
    return (issue.labels || []).map(function (l) {
        return typeof l === "string" ? l : l && l.name;
    }).filter(Boolean);
}

// Whether the issue title or description contains the search text (case insensitive)
function matchesSearch(issue, text) {
    text = String(text || "").trim().toLowerCase();
    if (!text) { return true; }
    return [issue.title, issue.body].some(function (field) {
        return String(field || "").toLowerCase().indexOf(text) !== -1;
    });
}

function renderLabels(issue, style) {
    return (issue.labels || []).map(function (l) {
        if (typeof l === "string") { l = { name: l }; }
        if (!l || !l.name) { return null; }
        var hex = readableHex(l.color);
        return hex ? style.hex(hex, l.name) : style.yellow(l.name);
    }).filter(Boolean).join(style.dim(", "));
}

function stateText(issue, style) {
    var state = String(issue.state || "").toLowerCase();
    if (state === "open" || state === "new") { return style.green("● open"); }
    if (state === "closed" || state === "resolved") { return style.magenta("✓ closed"); }
    return style.yellow(state || "unknown");
}

function numberText(issue, style) {
    var state = String(issue.state || "").toLowerCase()
      , text = "#" + issue.number
      ;
    return /open|new/.test(state) ? style.green(text) : style.magenta(text);
}

function authorOf(issue) {
    return issue.user && issue.user.login || "";
}

/*
 * Light Markdown → terminal rendering for issue descriptions.
 * Returns an array of already wrapped lines.
 */
function renderBody(body, max, style) {
    var text = String(body || "")
        .replace(/\r\n?/g, "\n")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<\/?(details|summary|br|p|sub|sup|kbd)\s*\/?>/gi, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
      ;

    if (!text) {
        return [style.dim(style.italic("No description provided."))];
    }

    var out = []
      , inCode = false
      ;

    text.split("\n").forEach(function (line) {
        // Fenced code blocks: keep as-is, no wrapping (truncate instead)
        if (/^\s*(```|~~~)/.test(line)) {
            inCode = !inCode;
            out.push(style.dim(inCode ? "┌" + (line.replace(/^\s*(```|~~~)/, " ").trimEnd()) : "└"));
            return;
        }
        if (inCode) {
            out.push(style.dim("│ ") + style.cyan(truncate(line.replace(/\t/g, "    "), max - 2)));
            return;
        }

        var inline = function (s) {
            return s
                .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, function (_, alt) {
                    return style.dim("[image" + (alt ? ": " + alt : "") + "]");
                })
                .replace(/<img[^>]*>/gi, style.dim("[image]"))
                .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, function (_, label, url) {
                    return label === url ? style.underline(url) : style.underline(label) + style.dim(" (" + url + ")");
                })
                .replace(/`([^`]+)`/g, function (_, code) { return style.cyan(code); })
                .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, function (_, a, b) { return style.bold(a || b); })
                .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\w)/g, function (_, pre, s) { return pre + style.italic(s); })
                .replace(/~~([^~]+)~~/g, function (_, s) { return style.strike(s); })
                ;
        };

        var heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
        if (heading) {
            if (out.length && out[out.length - 1] !== "") { out.push(""); }
            wrapLine(heading[2], max).forEach(function (l) {
                out.push(style.bold(heading[1].length <= 2 ? style.underline(l) : l));
            });
            return;
        }

        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
            out.push(style.dim(new Array(Math.min(max, 40) + 1).join("─")));
            return;
        }

        // Block quotes
        var quote = /^\s*>\s?(.*)$/.exec(line);
        if (quote) {
            wrapLine(inline(quote[1]), max - 2).forEach(function (l) {
                out.push(style.dim("│ ") + style.italic(l));
            });
            return;
        }

        // List items (with task list checkboxes) get a hanging indent
        var item = /^(\s*)([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?(.*)$/.exec(line);
        if (item) {
            var indent = item[1].replace(/\t/g, "  ")
              , bullet = /\d/.test(item[2]) ? item[2] : "•"
              ;
            if (item[3]) {
                bullet = /x/i.test(item[3]) ? style.green("☑") : "☐";
            }
            var prefix = indent + bullet + " "
              , hang = new Array(width(prefix) + 1).join(" ")
              ;
            wrapLine(inline(item[4]), max - width(prefix)).forEach(function (l, i) {
                out.push((i ? hang : prefix) + l);
            });
            return;
        }

        // Tables: just keep the row, truncated
        if (/^\s*\|.*\|\s*$/.test(line)) {
            if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) { return; }
            out.push(truncate(inline(line.trim()), max));
            return;
        }

        if (!line.trim()) {
            if (out.length && out[out.length - 1] !== "") { out.push(""); }
            return;
        }

        wrapLine(inline(line.trim()), max).forEach(function (l) { out.push(l); });
    });

    while (out.length && out[out.length - 1] === "") { out.pop(); }
    return out;
}

/*
 * Aligned list of issues, one per line. With `options.table`, the rows are
 * drawn as a bordered table; otherwise as a compact, borderless list.
 */
function renderList(issues, options) {
    options = options || {};
    var style = options.style || createStyle(false)
      , total = options.width || 80
      , table = !!options.table
      , gap = table ? " │ " : "  "
      , border = table ? 4 : 0
      , mixedStates = issues.some(function (i) {
            return String(i.state).toLowerCase() !== String(issues[0].state).toLowerCase();
        })
      ;

    var rows = issues.map(function (issue) {
        return {
            number: numberText(issue, style)
          , title: String(issue.title || "").replace(/\s+/g, " ").trim()
          , labels: renderLabels(issue, style)
          , author: authorOf(issue) ? "@" + authorOf(issue) : ""
          , comments: issue.comments ? String(issue.comments) : ""
          , age: shortAgo(issue.updated_at || issue.created_at)
          , state: stateText(issue, style)
        };
    });

    function colWidth(key, header, cap) {
        var w = width(header);
        rows.forEach(function (r) { w = Math.max(w, width(r[key])); });
        return Math.min(w, cap || Infinity);
    }

    var cols = {
        number: colWidth("number", "ID")
      , labels: colWidth("labels", "LABELS", isFinite(total) ? 28 : Infinity)
      , author: colWidth("author", "AUTHOR", isFinite(total) ? 18 : Infinity)
      , comments: colWidth("comments", "💬")
      , age: colWidth("age", "UPDATED")
      , state: colWidth("state", "STATUS")
    };

    var hasLabels = rows.some(function (r) { return r.labels; })
      , hasAuthors = rows.some(function (r) { return r.author; })
      , hasComments = rows.some(function (r) { return r.comments; })
      , hasAge = rows.some(function (r) { return r.age; })
      , visible = {
            labels: hasLabels
          , author: hasAuthors
          , comments: hasComments
          , age: hasAge
            // Only useful when listing issues of different states (`-s all`)
          , state: mixedStates
        }
      , naturalTitle = colWidth("title", "TITLE")
      , wantedTitle = Math.min(naturalTitle, 45)
      ;

    function fixedWidth() {
        var w = border + cols.number;
        Object.keys(visible).forEach(function (k) {
            if (visible[k]) { w += gap.length + cols[k]; }
        });
        return w + gap.length;
    }

    function titleRoom() {
        return total - fixedWidth();
    }

    // The title is the most important column: give it room by first
    // narrowing the labels, then dropping the less important columns.
    if (titleRoom() < wantedTitle && visible.labels) {
        cols.labels = Math.max(12, cols.labels - (wantedTitle - titleRoom()));
    }
    ["author", "comments", "labels", "age", "state"].forEach(function (k) {
        if (titleRoom() < wantedTitle) { visible[k] = false; }
    });

    var titleWidth = Math.max(10, Math.min(naturalTitle, titleRoom()));

    // Ordered visible columns: [key, width, alignRight]
    var layout = [["number", cols.number, true], ["title", titleWidth, false]];
    if (visible.state) { layout.push(["state", cols.state, false]); }
    if (visible.labels) { layout.push(["labels", cols.labels, false]); }
    if (visible.author) { layout.push(["author", cols.author, false]); }
    if (visible.comments) { layout.push(["comments", cols.comments, true]); }
    if (visible.age) { layout.push(["age", cols.age, true]); }

    function line(cells) {
        var parts = layout.map(function (c) {
            return pad(cells[c[0]], c[1], c[2]);
        });
        if (!table) {
            return parts.join(gap).replace(/\s+$/, "");
        }
        var bar = style.dim("│");
        return bar + " " + parts.join(" " + bar + " ") + " " + bar;
    }

    // Horizontal table border, e.g. ├──┼────┤
    function rule(left, mid, right) {
        return style.dim(left + layout.map(function (c) {
            return new Array(c[1] + 3).join("─");
        }).join(mid) + right);
    }

    var headers = {
            number: "#"
          , title: "TITLE"
          , labels: "LABELS"
          , author: "AUTHOR"
          , comments: "💬"
          , age: "UPDATED"
          , state: "STATUS"
        }
      , out = []
      ;

    if (table) {
        out.push(rule("┌", "┬", "┐"));
        out.push(line(Object.keys(headers).reduce(function (acc, k) {
            acc[k] = style.bold(headers[k]);
            return acc;
        }, {})));
    } else if (options.header !== false) {
        out.push(style.dim(line(headers)));
    }

    rows.forEach(function (r) {
        if (table) { out.push(rule("├", "┼", "┤")); }
        out.push(line({
            number: r.number
          , title: style.bold(r.title)
          , labels: r.labels
          , author: style.dim(r.author)
          , comments: style.dim(r.comments)
          , age: style.dim(r.age)
          , state: r.state
        }));
    });

    if (table) { out.push(rule("└", "┴", "┘")); }

    return out;
}

/*
 * Header block of a single issue (title, state, labels, meta, url).
 */
function renderIssueHeader(issue, options) {
    var style = options.style
      , max = options.width
      , out = []
      , title = numberText(issue, style) + " " + style.bold(String(issue.title || "").trim())
      ;

    wrapLine(title, max).forEach(function (l) { out.push(l); });

    var meta = [stateText(issue, style)];
    if (authorOf(issue)) { meta.push("opened by " + style.bold("@" + authorOf(issue))); }
    if (issue.created_at) { meta.push(timeAgo(issue.created_at)); }
    if (issue.comments) { meta.push(issue.comments + " comment" + (issue.comments > 1 ? "s" : "")); }
    out.push(meta.join(style.dim(" · ")));

    var labels = renderLabels(issue, style);
    if (labels) { out.push(style.dim("Labels: ") + labels); }
    if (issue.assignees && issue.assignees.length) {
        out.push(style.dim("Assignees: ") + issue.assignees.map(function (a) { return "@" + a.login; }).join(", "));
    }
    if (issue.milestone && issue.milestone.title) {
        out.push(style.dim("Milestone: ") + issue.milestone.title);
    }
    if (issue.html_url) { out.push(style.dim(style.underline(issue.html_url))); }

    return out;
}

/*
 * Full rendering of one issue, description included.
 * `options.maxLines` limits the description length (0 = unlimited).
 */
function renderIssue(issue, options) {
    var style = options.style
      , max = options.width
      , indent = options.indent === undefined ? "  " : options.indent
      , out = renderIssueHeader(issue, options)
      , body = renderBody(issue.body, max - indent.length, style)
      ;

    if (options.maxLines && body.length > options.maxLines) {
        var hidden = body.length - options.maxLines;
        body = body.slice(0, options.maxLines);
        body.push(style.dim("… " + hidden + " more line" + (hidden > 1 ? "s" : "")));
    }

    out.push("");
    body.forEach(function (l) { out.push(l ? indent + l : ""); });
    return out;
}

function renderDetails(issues, options) {
    var style = options.style
      , sep = style.dim(new Array(options.width + 1).join("─"))
      , out = []
      ;
    issues.forEach(function (issue, i) {
        if (i) { out.push(""); }
        out.push(sep);
        renderIssue(issue, options).forEach(function (l) { out.push(l); });
    });
    return out;
}

export {
    createStyle
  , stripAnsi
  , width
  , truncate
  , pad
  , wrapLine
  , timeAgo
  , shortAgo
  , labelNames
  , matchesSearch
  , renderLabels
  , renderBody
  , renderList
  , renderIssue
  , renderIssueHeader
  , renderDetails
  , stateText
  , numberText
};
