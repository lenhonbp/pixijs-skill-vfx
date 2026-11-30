# Hosting the Free packs outside git

The Free packs are ~354 MB of binary files. Git is a poor home for them: every re-bake adds
the full size to history. The showcase loads them from a public HTTPS host (for example an
object storage bucket behind a public domain) instead. `index.json` stays in git, so the catalog tests and docs checks
keep working without the binaries.

## Releases and the pointer

Each publication builds a **new, complete, immutable release directory** on the host:

```
https://packs.example.com/free/<release-id>/index.json
https://packs.example.com/free/<release-id>/hoa-fireball.vfxb  ...
```

A release is never modified after it is built. Unchanged files can be copied from the
previous release; new or re-baked files are uploaded. Which release is live is decided by one small
file in git, `showcase/public/packs-release.json`:

```json
{ "version": 1, "base": "https://packs.example.com/free", "release": "2026-11-24-45321324181" }
```

- **Switching** releases = merging the PR that changes this file.
- **Rolling back** = reverting that PR. The previous release directory is still there.
- The showcase reads the pointer at build time (`showcase/vite.config.ts`); `fetch-packs.mjs` reads the
  deployed copy at `<site>/packs-release.json`, falling back to the old `packs/free/` URL when it is absent.
- With no pointer file, packs stay same-origin `packs/free/` (the legacy layout).
  `showcase/public/packs-release.json` is checked in so clean builds point at the
  last applied release; each release rewrites it.
- `VITE_PACKS_URL` overrides the pointer (local tests or an emergency repoint). Precedence:
  `VITE_PACKS_URL`, then the pointer, then same-origin.

Storage grows by about one collection (~350 MB) per release. Delete release directories that are
no longer the live one or a rollback target.

## Checklist (object storage example)

1. Create a bucket and expose it on a public domain (custom domain or the provider's public URL).
2. Add a CORS rule allowing `GET` and `HEAD` from any origin (`*`) — the packs are
   public and games load them cross-origin — exposing `Content-Length`.
3. Publish the first release by uploading a complete release directory, including its `index.json`.
   Later releases copy unchanged files from the previous one.
4. Verify the release before switching the pointer: check every file in `index.json` for existence,
   exact byte size and CORS, and confirm the release's own `index.json` matches the one committed in git.
5. Merge the pointer PR, let the site deploy, open the showcase and play a cast.
6. Only after a release has been live and checked: remove `showcase/public/packs/free/*.vfxb` from
   the tree, keeping `index.json`.

## Known limits

- Per-pack download buttons use `Content-Disposition: attachment`. Verify one download on the live host.
- The smoke tests read packs from `showcase/public/packs/free/`. Restore them locally or in CI with
  `node skills/lenhon-vfx/scripts/fetch-packs.mjs --all --out showcase/public/packs/free`.
- `fetch-packs.mjs` resolves the pointer from the deployed site. Until the pointer is deployed, or if it
  cannot be fetched, it uses the old `packs/free/` URL, which stops working once binaries leave the tree.
