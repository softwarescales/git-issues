var util = require("util");

function getIssueApiUrl(son, options) {
    options = options || {};

    var urlFormat = "https://bitbucket.org/api/1.0/repositories/%s/%s/issues?limit=50";

    // switch between the open, closed and all issues
    switch (options.status) {
        case "closed":
            urlFormat += "&status=resolved";
            break;
        case "all":
            break;
        default:
            urlFormat += "&status=new";
    }

    return util.format(urlFormat, son.owner, son.name);
}

// Bitbucket has no labels: expose kind/priority/component as labels instead
function labelsFor(issue) {
    var meta = issue.metadata || {};
    return [meta.kind, issue.priority, meta.component].filter(Boolean).map(function (name) {
        return { name: name };
    });
}

/**
 * Converts the Bitbucket issues into the common (GitHub-like) format.
 */
function convertIssues(issues, son) {
    return ((issues && issues.issues) || []).map(function (issue) {
        var reporter = issue.reported_by || {};
        return {
            number: issue.local_id
          , title: issue.title
          , state: issue.status
          , body: issue.content || ""
          , labels: labelsFor(issue)
          , user: { login: reporter.username || reporter.display_name || "" }
          , comments: issue.comment_count || 0
          , created_at: issue.utc_created_on || issue.created_on
          , updated_at: issue.utc_last_updated || issue.last_updated
          , html_url: son ? util.format("https://bitbucket.org/%s/%s/issues/%s", son.owner, son.name, issue.local_id) : undefined
        };
    });
}

exports.convertIssues = convertIssues;
exports.getIssueApiUrl = getIssueApiUrl;
