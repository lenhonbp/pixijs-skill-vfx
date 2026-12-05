# Vạn Kiếm Trảm Ma: Dot studio atlas (staged)

Copied unchanged from `lenhonbp/pixijs-vfx-factory` PR #85 (`feature/van-kiem-tram-ma-spritesheet`, commit `2eedc94`),
`assets/atlas/van-kiem-tram-ma/`. Played by `VanKiemTramMa` (`runtime/src/van-kiem.ts`) together with the climax pack
in `staging/climax-sword-impact`.

| file | bytes | sha256 |
| --- | --- | --- |
| atlas.json | 5262 | b99f3aa93aa236b75e7c0a1ab26fdfec8caa3272a13d1945aa3fb513cef5e0a7 |
| van-kiem-metal-lightning-0.webp | 399012 | 912bb4eb70f60b41b5ab9d959fa3ecbb2c924fca90edfe9e8b7189f943ebaebc |
| van-kiem-ground-marks-0.webp | 722354 | 09adeac16120439524cfe90f7d2960b7b2e29d5a897f0fcfd0c8e5fdd89f2e81 |

Raw Dot inputs (sha256 recorded in `atlas.json` `inputs`): `bagua-gold-magic-circle.png`, `flying-sword-slash-sprites.png`,
`divine-sword-impact-assets.png`.

**Sheet 4** (`lightning-embers-smoke-sheet.png`, media `19729936-fcf2-4538-b541-169f6a50c294`) is listed under `missing`:
it is absent from the Factory branch and from the R2 bucket. The runtime does not need it: lightning accents, embers and
smoke are procedural (Hybrid VFX Architecture Protocol). No asset was re-signed.
