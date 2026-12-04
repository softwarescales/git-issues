
# `$ git-issues`

 [![Version](https://img.shields.io/npm/v/git-issues.svg)](https://www.npmjs.com/package/git-issues) [![Downloads](https://img.shields.io/npm/dt/git-issues.svg)](https://www.npmjs.com/package/git-issues)

> Git issues extension to list issues of a Git project

## :cloud: Installation

You can install the package globally and use it as command line tool (Node.js 18.3 or newer is required):


```sh
$ npm i -g git-issues
```


Then, run `git-issues --help` and see what the CLI tool can do.


```
$ git-issues --help
Usage: git-issues [options]

Options:
  -u, --user <username>      The provider username.
  -p, --password <password>  The provider password or token. When it is omitted
                             with --user (or -p has no value), it is asked for.
  -r, --repo <path>          The path (or url) to the repository.
  -s, --status <status>      The status of the issues: open (default), closed or
                             all.
  -l, --label <label>        The label(s) to search for (comma separated).
  -q, --search <text>        Show only the issues whose title or description
                             contains this text.
  -C, --create               Create a new issue: its title, description and
                             labels (unless --label is given) are asked for.
  -d, --details              Show the description of each issue, not only the
                             title.
  -n, --lines <count>        With --details, show at most this many description
                             lines per issue.
  -c, --compact              Show a compact, borderless list instead of the
                             table.
  -i, --interactive          Browse the issues interactively.
  --no-color                 Disable colors.
  -h, --help                 Displays this help.
  -v, --version              Displays version information.

Examples:
  git-issues # No authentification for public repositories
  git-issues -u your-username -p 'your-password'
  git-issues -u your-username -p # Ask for the password
  git-issues -r ../another-repository
  git-issues -s 'closed'
  git-issues -l enhancement,bug
  git-issues -q 'crash on start' # Search the issue titles and descriptions
  git-issues -C # Create an issue
  git-issues -d # Show the issue descriptions too
  git-issues -d -n 10 # Show the first 10 lines of every description
  git-issues -c # Compact list instead of the table
  git-issues -i # Browse the issues interactively

Documentation can be found at https://github.com/SoftwareScales/git-issues
```

### Authentication

Public repositories work without authentication, but GitHub only allows 60 anonymous requests per hour. To avoid that limit (and to see private repositories), put a [GitHub personal access token](https://github.com/settings/tokens) in `~/.github-config.json`:

```json
{ "token": "your-github-token" }
```

It is used automatically for GitHub repositories, unless you pass `-u`/`-p`. Since the file holds a secret, make it readable only by you: `chmod 600 ~/.github-config.json`.

### Output modes

 - **Table** (default): a bordered table with one row per issue: number, title, labels (in their own colors), author, comment count and last update, plus a status column when the issues have different states (`-s all`). Columns are dropped on narrow terminals so the title stays readable; when the output is piped, nothing is truncated and colors are off.
 - **Compact** (`-c`): the same columns as an aligned list without borders.
 - **Details** (`-d`): every issue with its state, author, labels, assignees, link and its description, rendered from Markdown for the terminal. Use `-n <count>` to cap the description length.
 - **Interactive** (`-i`): a full-screen browser.

| Keys (list view) | Action |
|---|---|
| `↑`/`↓`, `j`/`k`, `PgUp`/`PgDn`, `g`/`G` | Move the selection |
| `Enter`, `→` | Read the selected issue |
| `/` | Search (number, title, description, labels, author) — `Esc` clears it |
| `o` | Open the issue in the browser |
| `q`, `Ctrl+C` | Quit |

| Keys (issue view) | Action |
|---|---|
| `↑`/`↓`, `j`/`k`, `Space`/`b`, `g`/`G` | Scroll |
| `n`/`p` | Next / previous issue |
| `o` | Open the issue in the browser |
| `←`, `Esc`, `q` | Back to the list |

Pull requests are not listed (the GitHub API returns them among the issues) and all the pages of results are fetched (up to 1000 issues).

## :memo: Documentation

For full API reference, see the [DOCUMENTATION.md][docs] file.

## :yum: How to contribute
Have an idea? Found a bug? See [how to contribute][contributing].

## :dizzy: Where is this library used?
If you are using this library in one of your projects, add it in this list. :sparkles:


 - [`git-egylet`](https://github.com/kzhunbp/git-egylet#readme) (by kzhunbp)—Use git more easier

## :scroll: License

[MIT][license] © [Gabriel Petrovay][website]

[license]: http://showalicense.com/?fullname=Gabriel%20Petrovay%20%3Cgabipetrovay%40gmail.com%3E&year=2013#license-mit
[website]:
[contributing]: /CONTRIBUTING.md
[docs]: /DOCUMENTATION.md
