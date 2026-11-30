## 1. Package set

- [x] 1.1 Set `semantic-release@25.0.9` in `SEMANTIC_RELEASE_PKGS` and update the comment in `.github/workflows/ci.yaml`
- [x] 1.2 Add the rule for one stable set to `docs/engineering-rules.md` 10.2, and update `docs/tech-stack.md`

## 2. Checks

- [x] 2.1 Run `scripts/release-dry-run.sh` with the new set, locally and with the GitHub variables
- [x] 2.2 Run actionlint, pre-commit on the changed files and `task leakcheck`
- [x] 2.3 Check that the CI of the PR passes
