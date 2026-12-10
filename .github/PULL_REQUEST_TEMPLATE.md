## Summary

<!-- What does this change, and why? Link the issue: "Closes #123" if it fully resolves it, "Refs #123" if it resolves only part of it. -->

## How you checked it

<!-- Commands you ran, and anything you tried by hand. -->

## Checklist

- [ ] `pnpm format:check`, `pnpm check:contracts`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:pack` pass
- [ ] Behaviour changes have a test, and a bug fix has a test that fails without the fix
- [ ] A change to a public operation includes the output of `pnpm generate:contracts`
- [ ] A change that breaks the public API says why, and has the `breaking` label
- [ ] The docs and the README of any package I changed are up to date
- [ ] Nothing in this PR contains a key, token or other secret
