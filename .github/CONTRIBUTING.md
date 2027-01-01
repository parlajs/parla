# Contributing

Set up Node.js and pnpm first: <https://marcalexiei.github.io/contribute/setup-pnpm-nvm.html>

```bash
pnpm install && pnpm build:packages
pnpm validate   # every check CI runs; run it before a pull request
```

A change to a published package carries a changeset (`pnpm exec changeset`); its first line is a
conventional commit without a scope.

## Commit rules

<https://marcalexiei.github.io/contribute/commit-rules.html>

## Workflows that commit

The lefthook `pre-commit` hook formats, lints and tests; a committing workflow sets `LEFTHOOK: 0`.

## Releasing

Follow the [staged publishing guide](https://marcalexiei.github.io/contribute/release-npm-staged-publishing.html).
Here the Release Tags workflow also deploys the site.

A docs change between releases: run the Site workflow by hand.

## License

Contributions are under the [MIT License](../LICENSE). Report bugs in
[issues](https://github.com/parlajs/parla/issues/new), but vulnerabilities as the
[security policy](../SECURITY.md) says; ask questions and propose ideas in
[Discussions](https://github.com/parlajs/parla/discussions).
