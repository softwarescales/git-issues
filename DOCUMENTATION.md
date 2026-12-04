## Documentation

You can see below the API reference of this module.

### `fromProvider(providerName, user, repo, status, auth, callback)`
Fetches the issues from provider.

#### Params
- **String** `providerName`: The provider name (currently supported `"bitbucket"` and `"github"`).
- **String** `user`: The repository owner.
- **String** `repo`: The repository name.
- **String** `status`: The issue status (`"open"`, `"closed"` or `"all"`).
- **Object** `auth`: The authorization object:
 - `username` (String): The provider username.
 - `password` (String): The provider password/token.
 - `token` (String): A token (GitHub only), used instead of username/password.

When no username/password or token is given, the GitHub token from
`~/.github-config.json` (`{ "token": "…" }`) is used, if that file exists.
- **Function** `callback`: The callback function, called with `(err, issues, repo)`, where `repo` is an object containing the `provider`, `owner` and `name` fields.

### `fromPath(path, status, auth, callback)`
Fetches the issues by passing the local repository path.

#### Params
- **String** `path`: The path to the local repository.
- **String** `status`: The issue status (`"open"`, `"closed"` or `"all"`).
- **Object** `auth`: The authorization object:
 - `username` (String): The provider username.
 - `password` (String): The provider password/token.
- **Function** `callback`: The callback function, called with `(err, issues, repo)`.

### `createIssue(providerName, user, repo, issue, auth, callback)`
Creates a new issue (currently supported only for GitHub).

#### Params
- **String** `providerName`: The provider name (`"github"`).
- **String** `user`: The repository owner.
- **String** `repo`: The repository name.
- **Object** `issue`: The issue to create: `title` (String, required), `body` (String) and `labels` (Array of Strings).
- **Object** `auth`: The authorization object (`username` and `password`, or `token`). When missing, the GitHub token from `~/.github-config.json` is used.
- **Function** `callback`: The callback function, called with `(err, issue, repo)`, where `issue` is the created issue.

### `createIssueFromPath(path, issue, auth, callback)`
Creates a new issue in the repository at the given local path (or url).

#### Params
- **String** `path`: The path to the local repository (or its url).
- **Object** `issue`: The issue to create (see `createIssue`).
- **Object** `auth`: The authorization object (see `createIssue`).
- **Function** `callback`: The callback function, called with `(err, issue, repo)`.

