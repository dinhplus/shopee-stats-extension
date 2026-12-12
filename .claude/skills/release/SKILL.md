---
name: release
description: Bump the extension version, verify, and package the zip for the Chrome Web Store.
disable-model-invocation: true
argument-hint: "[patch | minor | major | x.y.z]"
---

# Release

Target: `$ARGUMENTS` (default `patch`). Stop and report at the first failing step.

1. **Check the tree.** Run `git status` and `git log --oneline <last release commit>..HEAD`. If there are
   uncommitted changes, ask whether they belong in this release.

2. **Bump the version in all three places.** It drifted before (`package-lock.json` stayed on 2.0.0
   while the others moved to 2.0.1).
   - `npm version <target> --no-git-tag-version` (updates `package.json` + `package-lock.json`)
   - set the same `"version"` in `public/manifest.json`
   - `grep -n '"version"' public/manifest.json package.json && npm pkg get version` and confirm they match

3. **Verify.** `npm run type-check` and `npm test`. If `shopee-stats.js`, `public/content/`,
   `vite.config.ts` or the manifest changed since the last release, run the `extension-reviewer` agent
   on that range.

4. **Web Store checklist** (diff against the last release):
   - `permissions` / `host_permissions` changed → update `PRIVACY_POLICY.md` ("Permissions Used" + date)
   - user-visible features changed → update `STORE_LISTING.md` and `README.md`
   - nothing obfuscated, no remote code, no network requests except to shopee.vn
   - the privacy policy URL in the dashboard (`STORE_LISTING.md` → "Privacy Policy URL") returns 200 **after**
     the release is merged and pushed: `curl -s -o /dev/null -w "%{http_code}" <url>`. The repo's default branch
     is `master`; a `blob/main/...` link is a 404 and can get the update rejected
   - the dashboard's Privacy tab (data usage, single purpose) still matches `PRIVACY_POLICY.md`

5. **Package.** Run `./package-extension.sh`, then `unzip -l shopee-stats-extension.zip`. Expect
   `manifest.json` at the root, plus `content/bridge.js`, `content/content.js`, `content/xlsx-writer.js`, `assets/`, `icons/`
   and `src/pages/popup/index.html`. No source maps, `node_modules`, or `.DS_Store`.

6. **Commit.** Show the diff and ask before committing (`release: vX.Y.Z`). Never push or tag without
   asking. The upload itself is manual: https://chrome.google.com/webstore/devconsole

Report: the new version, test results, checklist items that needed changes, and the zip path and size.
