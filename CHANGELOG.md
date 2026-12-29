# Changelog

All notable changes to this project are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.2.0] - 2026-12-29

### Changed

- The default version of Octoform is `1.4.0`, which can declare the Dependabot runner and the AI
  scans. It was `1.3.1`.

## [1.1.2] - 2026-12-28

### Security

- The default version of Octoform is `1.3.1`, which has a security fix. It was `1.3.0`. A
  workflow that sets `version` has to change it.

## [1.1.1] - 2026-12-26

### Changed

- The name in `action.yml` is `Octoform Policy Check`. GitHub Marketplace does not
  accept `Octoform`, because an organization has that name. The reference in
  `uses:` does not change.

## [1.1.0] - 2026-12-25

### Changed

- The default version of Octoform is `1.3.0`. It was `1.0.1`.

## [1.0.0] - 2026-12-25

The first version.

### Added

- Run `plan`, `audit` or `config validate` of Octoform, read only.
- Report in the job summary and in one pull request comment.
- Check of the registry signatures of the installed packages, and of the
  provenance of Octoform.
