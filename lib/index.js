// Dependencies
import GitUrlParse from "git-url-parse";
import IsThere from "is-there";
import Gry from "gry";
import Https from "node:https";
import Fs from "node:fs";
import Os from "node:os";
import Path from "node:path";
import * as github from "./providers/github.js";
import * as bitbucket from "./providers/bitbucket.js";

// Supported providers, by host name (without the .com/.org suffix)
const PROVIDERS = { github: github, bitbucket: bitbucket };

// Constants
const GIT_ISSUES_CONFIG_PATH = "/.git-issues.json";
const GITHUB_CONFIG_PATH = Path.join(Os.homedir(), ".github-config.json");
const MAX_PAGES = 10;
const MAX_REDIRECTS = 5;

/*!
 * getJSON
 * Fetches and parses a JSON document, following redirects.
 * Calls back with `(err, response, body)`.
 */
function getJSON(url, options, callback, redirects) {
    redirects = redirects || 0;

    var headers = Object.assign({
            "user-agent": "git-issues NPM Module"
          , "accept": "application/json"
        }, options.headers)
      ;

    if (options.token) {
        headers.authorization = "token " + options.token;
    } else if (options.auth) {
        headers.authorization = "Basic " + Buffer.from(options.auth.username + ":" + options.auth.password).toString("base64");
    }

    var req = Https.get(url, { headers: headers }, function (res) {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume();
            if (redirects >= MAX_REDIRECTS) {
                return callback(new Error("Too many redirects."));
            }
            return getJSON(new URL(res.headers.location, url).toString(), options, callback, redirects + 1);
        }

        var chunks = [];
        res.on("data", function (chunk) { chunks.push(chunk); });
        res.on("end", function () {
            var raw = Buffer.concat(chunks).toString("utf8")
              , body = null
              ;
            try {
                body = raw ? JSON.parse(raw) : null;
            } catch (e) {
                return callback(new Error("Invalid response from " + url + " (HTTP " + res.statusCode + ")."));
            }
            callback(null, res, body);
        });
        res.on("error", callback);
    });

    req.on("error", callback);
}

/*!
 * readGitHubToken
 * Reads the GitHub token from `~/.github-config.json` (`{ "token": "…" }`),
 * if that file exists.
 */
function readGitHubToken() {
    try {
        var config = JSON.parse(Fs.readFileSync(GITHUB_CONFIG_PATH, "utf8"));
        return typeof config.token === "string" && config.token.trim() || null;
    } catch (e) {
        return null;
    }
}

/*!
 * GitIssues
 *
 * @name GitIssues
 * @function
 * @return {GitIssues} The `GitIssues` instance.
 */
function GitIssues() {}

/**
 * fromProvider
 * Fetches the issues from provider.
 *
 * @name fromProvider
 * @function
 * @param {String} providerName The provider name (currently supported `"bitbucket"` and `"github"`).
 * @param {String} user The repository owner.
 * @param {String} repo The repository name.
 * @param {String} status The issue status (`"open"`, `"closed"` or `"all"`).
 * @param {Object} auth The authorization object:
 *
 *  - `username` (String): The provider username.
 *  - `password` (String): The provider password/token.
 *  - `token` (String): A token (GitHub only), used instead of username/password.
 *
 * When no username/password or token is given, the GitHub token from
 * `~/.github-config.json` (`{ "token": "…" }`) is used, if that file exists.
 *
 * @param {Function} callback The callback function, called with `(err, issues, repo)`,
 * where `repo` is an object containing the `provider`, `owner` and `name` fields.
 */
GitIssues.prototype.fromProvider = function (providerName, user, repo, status, auth, callback) {
    providerName = providerName.toLowerCase().replace(/\.(com|org)$/g, "");

    var provider = Object.prototype.hasOwnProperty.call(PROVIDERS, providerName) ? PROVIDERS[providerName] : null;

    if (!provider) {
        return callback("Provider not supported: " + providerName);
    }

    var repoIssueUrl = provider.getIssueApiUrl({
            owner: user
          , name: repo
        }, {
            status: status
        })
      , options = {}
      , conf = {}
      ;

    try {
        conf = JSON.parse(Fs.readFileSync(GIT_ISSUES_CONFIG_PATH, "utf8"));
    } catch (e) {};

    var hasCredentials = auth && auth.username && auth.password
      , token = auth && auth.token
      ;

    // For GitHub, fall back to the token in ~/.github-config.json when no
    // credentials were passed explicitly
    if (providerName === "github" && !hasCredentials && !token) {
        token = readGitHubToken();
    }

    if (token && providerName === "github") {
        options.token = token;
        // Never persist the token in the git-issues config
        auth = null;
    } else {
        auth = conf[providerName] = conf[providerName] || auth;
    }

    if (auth && auth.username && auth.password) {
        options.auth = auth;
    } else if (!options.token) {
        delete conf[providerName];
        delete options.auth
    }

    var son = { owner: user, name: repo }
      , collected = []
      , pages = 0
      ;

    // fetch the issues from the web, following pagination when supported
    function fetchPage(url) {
        getJSON(url, options, function(err, response, issueRespose) {

            if (err) {
                return callback(err);
            }

            if (issueRespose && (issueRespose.message || issueRespose.error)) {
                return callback(new Error(issueRespose.message || issueRespose.error));
            }

            if (!Array.isArray(issueRespose) && issueRespose && !Array.isArray(issueRespose.issues)) {
                return callback(new Error("Cannot fetch the issues. Authentification needed?"));
            }

            // we convert the issues in a common format
            // (I took the GitHub format as example)
            collected = collected.concat(provider.convertIssues(issueRespose, son));

            var next = provider.getNextPageUrl && provider.getNextPageUrl(response);
            if (next && ++pages < MAX_PAGES) {
                return fetchPage(next);
            }

            Fs.writeFile(GIT_ISSUES_CONFIG_PATH, JSON.stringify(conf), function () {
                callback(null, collected, {
                    provider: providerName
                  , owner: user
                  , name: repo
                });
            });
        });
    }

    fetchPage(repoIssueUrl);
};

/**
 * fromPath
 * Fetches the issues by passing the local repository path.
 *
 * @name fromPath
 * @function
 * @param {String} path The path to the local repository.
 * @param {String} status The issue status (`"open"`, `"closed"` or `"all"`).
 * @param {Object} auth The authorization object:
 *
 *  - `username` (String): The provider username.
 *  - `password` (String): The provider password/token.
 *
 * @param {Function} callback The callback function, called with `(err, issues, repo)`.
 */
GitIssues.prototype.fromPath = function (path, status, auth, callback) {

    // Remote urls (https, ssh…) go straight to the provider. Recent
    // versions of git-url-parse throw on local paths instead of
    // returning a "file" protocol.
    var parsedUrl = null;
    if (!IsThere(path)) {
        try {
            parsedUrl = GitUrlParse(path);
        } catch (e) {}
    }
    if (parsedUrl && parsedUrl.protocol !== "file" && parsedUrl.owner && parsedUrl.name) {
        return this.fromProvider(parsedUrl.source, parsedUrl.owner, parsedUrl.name, status, auth, callback);
    }

    if (!IsThere(path)) {
        return callback(new Error("The provided path doesn't exist."));
    }

    var self = this
      , repo = new Gry(path)
      ;

    repo.exec(["config", "--get", "remote.origin.url"], function (err, stdout) {
        if (err) { return callback(new Error("Cannot get the remote repository. Is this a git repository?")); }
        try {
            parsedUrl = GitUrlParse(stdout.trim());
        } catch (e) {
            return callback(new Error("Cannot parse the remote url: " + stdout.trim()));
        }
        self.fromProvider(parsedUrl.source, parsedUrl.owner, parsedUrl.name, status, auth, callback);
    });
};

const gitIssues = new GitIssues();

export const fromProvider = gitIssues.fromProvider.bind(gitIssues);
export const fromPath = gitIssues.fromPath.bind(gitIssues);
export default gitIssues;
