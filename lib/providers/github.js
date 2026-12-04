var util = require("util");

function getIssueApiUrl(son, options) {
    options = options || {};

    var urlFormat = "https://api.github.com/repos/%s/%s/issues?per_page=100&";

    // switch between the open, closed and all issues
    switch (options.status) {
        case "closed":
            urlFormat += "state=closed";
            break;
        case "all":
            urlFormat += "state=all";
            break;
        default:
            urlFormat += "state=open";
    }

    return util.format(urlFormat, son.owner, son.name);
}

/**
 * Returns the url of the next page (from the `Link` header), if any.
 */
function getNextPageUrl(response) {
    var link = response && response.headers && response.headers.link;
    var match = link && /<([^>]+)>;\s*rel="next"/.exec(link);
    return match ? match[1] : null;
}

function convertIssues(issues) {
    // The GitHub issues API returns pull requests too: keep only real issues
    return (issues || []).filter(function (issue) {
        return !issue.pull_request;
    });
}

exports.convertIssues = convertIssues;
exports.getIssueApiUrl = getIssueApiUrl;
exports.getNextPageUrl = getNextPageUrl;
