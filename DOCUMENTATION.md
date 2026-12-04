## Documentation

You can see below the API reference of this module. It is an ES module:

```js
import { fromPath } from "git-issues";

fromPath("https://github.com/softwarescales/git-issues", "open", {}, (err, issues, repo) => {
    // …
});
```

For GitHub, when no `username`/`password` or `token` is passed, the token from `~/.github-config.json` (`{ "token": "…" }`) is used, if that file exists.

### `fromProvider(providerName, user, repo, status, auth, callback)`
Fetches the issues from provider.

#### Params
- **String** `providerName`: The provider name (currently supported `"bitbucket"` and `"github"`).
- **String** `user`: The repository owner.
- **String** `repo`: The repository name.
- **String** `status`: The issue status (`"open"` (default), `"closed"` or `"all"`).
- **Object** `auth`: The authorization object:
 - `username` (String): The provider username.
 - `password` (String): The provider password/token.
 - `token` (String): A token (GitHub only), used instead of username/password.
- **Function** `callback`: The callback function, called with `(err, issues, repo)`, where `repo` contains the `provider`, `owner` and `name` fields.

### `fromPath(path, status, auth, callback)`
Fetches the issues by passing the local repository path.

#### Params
- **String** `path`: The path to the local repository.
- **String** `status`: The issue status (`"open"` (default), `"closed"` or `"all"`).
- **Object** `auth`: The authorization object:
 - `username` (String): The provider username.
 - `password` (String): The provider password/token.
 - `token` (String): A token (GitHub only), used instead of username/password.
- **Function** `callback`: The callback function, called with `(err, issues, repo)`, where `repo` contains the `provider`, `owner` and `name` fields.

