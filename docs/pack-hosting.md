# Hosting the packs, sounds and films

The 31 effects are about 331 MB of files that no diff can show, so they are not in git. The site loads them from a public HTTPS host, an object
storage bucket behind a domain of the studio. Git holds what the page needs to know of them (`showcase/clips.json`, `showcase/packs.json`,
the pictures) and one pointer.

## A release

A release is one directory with everything in it, and it never changes again:

```
https://packs.example.com/wuxia/1.0.0/index.json                 every effect, every file with its size and SHA-256
https://packs.example.com/wuxia/1.0.0/LICENSE.txt
https://packs.example.com/wuxia/1.0.0/ember-palm/ember-palm.vfxb       to the right, and by mirroring to the left
https://packs.example.com/wuxia/1.0.0/ember-palm/ember-palm@45.vfxb    down to the right; also @90, @-45 and @-90
https://packs.example.com/wuxia/1.0.0/ember-palm/ember-palm.mp3
https://packs.example.com/wuxia/1.0.0/ember-palm/ember-palm.mp4        the film of the page
```

`showcase/release.json` says which one is live: `base`, its address, and `index`, the SHA-256 of its `index.json`. That address is the only setting;
the build puts it into the page and into the Content-Security-Policy. A new or changed effect means a new directory with a higher number and a
pull request that changes the pointer. Reverting that pull request goes back, as long as the older directory is still there.

`VFX_PACKS=/some/path npm run build:showcase` builds a page for a trial that loads the same files from another place.

Films for phones are optional. `node scripts/make-light-films.mjs FILMS OUT` makes them (960 x 720, about a quarter of the size). They go to a directory of
their own next to the release, with the same type and cache rules, and `light` in `showcase/release.json` gives its address (`showcase/light.json`
holds their sizes and SHA-256 for the check). Without `light` a phone gets the
films of the release. `VFX_LIGHT` stands in for it in a trial.

## The bucket, once

1. Connect a custom domain to the bucket. An `r2.dev` address is limited in speed and meant for trials only.
2. Let other sites read it, before the first upload. Look at the rules that are there first; a new list replaces the old one.

   ```json
   [{ "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD"], "ExposeHeaders": ["Content-Length"], "MaxAgeSeconds": 86400 }]
   ```

   After a change of these rules, purge the cache of that domain.
3. Optional: a cache rule that makes everything under `/wuxia/` eligible for cache. `.vfxb` is not among the file types Cloudflare caches by itself.

## Making a release

```sh
node scripts/make-release.mjs PACKS FILMS OUT      # lays it out, checks every file, writes index.json and the pointer
npx wrangler@4.177.0 login                         # in the browser; no key is written down. Afterwards: logout
node scripts/put-release.mjs OUT BUCKET            # says what it would upload; add --go to do it
node scripts/check-release.mjs --full              # downloads the release as a visitor would and compares every byte
```

`make-release` refuses a pack that says more than the format needs, a picture or sound that carries notes, a film that a phone would not play, a file over
25 MiB and a licence that is still a draft. `put-release` gives each file its type and
`Cache-Control: public, max-age=31536000, immutable`, never writes over a file, takes up a broken upload again, and sends `index.json` last. Merge the pointer only after
`check-release --full` has passed.
