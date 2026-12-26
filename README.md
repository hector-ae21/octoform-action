# Octoform Action

The GitHub Action of [Octoform](https://github.com/hector-ae21/octoform), a
command line tool that compares GitHub accounts with a YAML policy.

The action runs one read-only command and reports the result in the job summary
and, on pull requests, in one comment that it keeps up to date.

| `command`  | What it runs      | Needs a token |
| ---------- | ----------------- | ------------- |
| `plan`     | `plan` (default)  | Yes           |
| `audit`    | `audit`           | Yes           |
| `validate` | `config validate` | No            |

The action never applies changes. Run `apply` in a protected workflow, as the
[documentation](https://hector-ae21.github.io/octoform-docs/latest/) describes.

## Validate the policy on pull requests

No token for Octoform is needed. The default workflow token only writes the
comment.

```yaml
name: Validate policy

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: hector-ae21/octoform-action@v1
        with:
          command: validate
```

## Plan with a GitHub App token

`plan` reads the accounts of your policy. Give it a short-lived token of a GitHub
App that has read access to what the policy covers.

```yaml
name: Plan

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write

jobs:
  plan:
    # Pull requests from forks get no secrets.
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        id: app
        with:
          client-id: ${{ vars.OCTOFORM_CLIENT_ID }}
          private-key: ${{ secrets.OCTOFORM_PRIVATE_KEY }}
          owner: ${{ github.repository_owner }}
      - uses: hector-ae21/octoform-action@v1
        with:
          token: ${{ steps.app.outputs.token }}
```

A token of `actions/create-github-app-token` covers one installation. For a
policy with several accounts, run one job per account and set `owner`.

## Which version of Octoform it runs

Each release of the action has its own default version of Octoform, so the
default changes when you update the action. Set `version` to choose another one.
Octoform 1.0.0 is the oldest supported version.

## The pull request comment

Each combination of command, configuration file, `owner`, `repo` and `type` has
its own comment. Jobs of a matrix that differ in one of them do not overwrite
each other.

## Permissions of the workflow

| Permission             | Why                                                  |
| ---------------------- | ---------------------------------------------------- |
| `contents: read`       | Check out the configuration.                         |
| `pull-requests: write` | Write the comment. Not needed with `comment: false`. |

These are permissions of the workflow token. What `plan` and `audit` can read
depends on the token in the `token` input.

## Inputs

| Input               | Default               | Description                                                            |
| ------------------- | --------------------- | ---------------------------------------------------------------------- |
| `command`           | `plan`                | `plan`, `audit` or `validate`.                                         |
| `config`            | `octoform.yml`        | Configuration file, relative to the working directory.                 |
| `version`           | `1.3.0`               | Exact `MAJOR.MINOR.PATCH` version of `@hector21/octoform`.             |
| `token`             |                       | Token for `plan` and `audit`. Octoform gets it only as `GITHUB_TOKEN`. |
| `owner`             |                       | Limit `plan` or `audit` to these owners, one per line.                 |
| `repo`              |                       | Limit `plan` or `audit` to one repository (`name` or `owner/name`).    |
| `type`              |                       | Limit `plan` to repositories of one type.                              |
| `out`               |                       | Path where `plan` saves the plan file.                                 |
| `comment`           | `true`                | Keep one comment up to date on pull requests.                          |
| `comment-token`     | `${{ github.token }}` | Token that writes the comment.                                         |
| `fail-on`           | `error`               | `error`, `blocked` or `changes`. See below.                            |
| `working-directory` | `.`                   | Folder in which Octoform runs.                                         |
| `verify`            | `true`                | Check the registry signatures and provenance of what is installed.     |

An input that the command does not use is an error.

`fail-on` decides which exit statuses of Octoform fail the step:

| Exit status                          | `error` | `blocked` | `changes` |
| ------------------------------------ | ------- | --------- | --------- |
| 0 success                            | passes  | passes    | passes    |
| 1 pending changes or findings        | passes  | passes    | fails     |
| 4 blocked or not readable            | passes  | fails     | fails     |
| 2 usage, 3 authentication, 5 failure | fails   | fails     | fails     |

A blocked run can also have pending changes.

## Outputs

| Output      | Description                                                          |
| ----------- | -------------------------------------------------------------------- |
| `exit-code` | Exit status of Octoform.                                             |
| `changes`   | Number of pending changes, or of findings for `audit`.               |
| `blocked`   | Number of blocked changes, or of owners not fully checked for audit. |
| `errors`    | Number of errors.                                                    |
| `result`    | Path of a file with the JSON result.                                 |
| `plan`      | Path of the saved plan, when `out` is given and the plan was saved.  |

## Security notes

- The report shows repository names and settings. Anyone who can read the pull
  request or the run can see them. Think about this before you use `plan` or
  `audit` in a public repository, and set `comment: false` if needed.
- A pull request can change the configuration that `plan` reads. Give the token
  read access only.
- Do not use this action with `pull_request_target`.
- On pull requests from forks the token cannot write. The action then logs a
  notice and does not fail.
- The package is installed with an exact version from the public npm registry,
  with install scripts turned off. `npm audit signatures` then checks registry
  signatures and attestations. The action also fails when the registry lists no
  provenance attestation for the version of Octoform. `verify: false` turns both
  checks off.
- The runner needs npm on its `PATH`.
- A saved plan file describes your repositories. Handle it as private data.
- Pin the action to a full commit SHA if you need an immutable reference.

## More

Read the [Octoform documentation](https://hector-ae21.github.io/octoform-docs/latest/)
for the configuration format.

## Support

If this project is useful to you, you can support its maintenance on [Ko-fi](https://ko-fi.com/hectorae21).

## License

[MIT](LICENSE)
