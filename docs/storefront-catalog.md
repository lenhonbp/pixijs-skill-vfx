# Storefront catalog

The public showcase has two related data sets:

- `showcase/src/instanced-catalog.json`, `showcase/src/next-gen-catalog.json`, and `showcase/src/staged-catalog.json` describe the active playable Free assets, their directions, hosted bundles or staged manifests, and download sizes.
- `showcase/src/catalog-data.json` holds the shared storefront `collections` registry (`free-collection`) and optional future product entries. It is the public data boundary for approved product updates.

The catalog references existing pack IDs. It does not replace the delivery manifests or change the VFX container format.

## Current products

The production catalog lists exactly **10 active Free effects** across three modern pipelines:
- **Instanced LVFX v3 (1):** `cu-kiem` (Cự Kiếm)
- **Next-Gen 4-Phase LVFX (5):** `hoa-long-pha-thien`, `loi-than-giang-the-nextgen`, `bang-phong-kiem-vu`, `kim-chung-tran-ma`, `phong-loi-than-kich`
- **Staged & V23 SkillSpec v2 previews (4):** `van-kiem-tram-ma` (Vạn Kiếm Trảm Ma), `loi-than-giang-the` (Lôi Thần Giáng Thế), `han-bang-kiem-tran`, `xich-viem-doat-menh`

Premium VFX will be developed later. No Premium products, named collections,
trailers, prices or checkout links are currently advertised. The previous Kiếm
Hiệp marketing entries and public media have been removed to reflect this scope.

## Retired legacy VFX (28 items)

The 28 first-generation legacy sprite-sheet `.vfxb` packs (previously listed in `showcase/public/packs/free/index.json` and `showcase/src/catalog-data.json`, and served behind the legacy archive toggle) have been permanently retired from the live showcase and repository in favor of the modern instanced, Next-Gen 4-phase, and V23 SkillSpec v2 pipelines:

1. `kim-sword-rain` — Sword Rain / Vạn Kiếm Quy Tông (kim / aoe)
2. `kim-golden-edge` — Golden Edge / Kim Quang Trảm (kim / attack)
3. `kim-golden-bell` — Golden Bell / Kim Chung Tráo (kim / buff)
4. `moc-vine-bind` — Vine Bind / Triền Đằng Phược (moc / control)
5. `moc-spring-bloom` — Spring Bloom / Xuân Hồi Đại Địa (moc / buff)
6. `moc-toxic-spores` — Toxic Spores / Độc Chướng Vụ (moc / debuff)
7. `thuy-frost-nova` — Frost Nova / Băng Phong Tỏa (thuy / control)
8. `thuy-glacier-path` — Glacier Path / Băng Hà Lộ (thuy / aoe)
9. `hoa-fireball` — Fireball / Hỏa Cầu Thuật (hoa / attack)
10. `hoa-dragon-breath` — Dragon Breath / Long Tức Liệt Diễm (hoa / channel)
11. `hoa-heaven-fire` — Heavenfall Meteor / Thiên Hỏa Lưu Tinh (hoa / aoe)
12. `hoa-fire-dragon-crossing` — Fire Dragon Crossing / Hỏa Long Quá Giang (hoa / aoe)
13. `tho-fissure` — Earth Fissure / Địa Liệt Trảm (tho / control)
14. `tho-stone-skin` — Stone Skin / Thạch Giáp Hộ Thể (tho / buff)
15. `phong-gale-blade` — Gale Blades / Phong Nhận Trảm (phong / attack)
16. `phong-whirlwind` — Whirlwind / Toàn Phong Trảm (phong / aoe)
17. `phong-tornado` — Dragon Cyclone / Long Quyển Phong (phong / control)
18. `phong-tailwind` — Tailwind / Tật Phong Bộ (phong / buff)
19. `lightning-chain` — Chain Lightning / Lôi Đình Liên Kích (loi / attack)
20. `loi-heaven-strike` — Heavenly Thunder / Thiên Lôi Giáng (loi / aoe)
21. `loi-thunder-domain` — Thunder Domain / Lôi Vực (loi / control)
22. `seal-silence` — Silencing Seal / Phong Ấn Thuật (neutral / debuff)
23. `sunder-mark` — Sundering Mark / Phá Giáp Ấn (neutral / debuff)
24. `war-cry` — War Cry / Chiến Hống (neutral / buff)
25. `curse-weaken` — Curse of Frailty / Suy Nhược Chú (neutral / debuff)
26. `moc-combo-bind` — Parasite Vine Bind / Ký Sinh Đằng Phược (moc / control)
27. `moc-combo-spores` — Parasite Spores / Ký Sinh Độc Bào (moc / debuff)
28. `moc-combo-rupture` — Thorn Rupture / Vạn Gai Bạo Phá (moc / attack)

Shared runtime contracts (`@lenhonbp/pixijs-vfx-runtime`, `VfxPlayer`, `InstancedPack`, `FourPhasePlaybackEngine`, and reusable schemas) remain intact for external consumers.

Search accepts English, Vietnamese and Vietnamese without accents. Element
filters help visitors browse the Free collection, and each effect keeps its
existing `#<pack-id>` link. Access tabs are hidden while every product is Free;
the collection selector is hidden when there is only one collection. These
controls remain available for explicit future releases and isolated fixtures.

The view and data model can present these states when future work is approved:

| Product | Action shown |
|---|---|
| Free, `available` | Live PixiJS preview, current-direction desktop/mobile downloads, complete ZIP and integration code |
| Premium, `coming-soon` | Collection details, an optional video preview and a visible Coming soon state |
| Premium, `available` | Product details, an optional video preview and configured itch.io/Gumroad destinations |

Coming-soon records never show a purchase action, even if a store URL has been prepared. No price is displayed by this first catalog version. The linked store is the price and checkout destination for released Premium products.

## Update catalog metadata

The JSON document has `version: 1`, a `collections` array and a `products` array. Collection records provide `id`, `name`, `description`, a six-digit hex `accent` and `symbol`. Product records use the Free or Premium fields below. Only documented fields are accepted. Empty or unknown schema versions, duplicate collection/product IDs, duplicate Free pack references and malformed metadata fail validation.

`showcase/src/catalog.ts` validates the imported document through `validateCatalogData()`, and continues to export `collections` and `productDefinitions` for the view. `resolveCatalog(packs)` combines product descriptions from the catalog data with authoritative Free names, element and category from the delivery index. Catalog data never overrides playback metadata or file sizes. Product updates therefore change data rather than application TypeScript.

### Free products

A Free definition has `id`, `packId`, `collectionId`, `tier: 'free'`, `status: 'available'` and `description`. Active records live in `instanced-catalog.json`, `next-gen-catalog.json`, and `staged-catalog.json`, and reference `free-collection` declared in `catalog-data.json`. Each description is stored with its product record, rather than in a separate source file.

An approved delivery updates the corresponding catalog data record and delivery-index entry together. A release containing one effect must preserve every unrelated product and index entry. Every pack in the Free index must have exactly one catalog reference. Missing references, duplicate references and unknown pack IDs fail validation rather than silently listing an unintended asset. Adding an approved new pack also requires updating the collection's documented membership and existing count checks as part of that release.

The ZIP's existing contents remain desktop/mobile `.vfxb` files, all available baked directions and its integration README. The npm runtime is installed separately. Selecting a direction still updates the individual download links, while the ZIP contains the full set of available directions.

### Premium products

A Premium definition uses the following fields:

| Field | Meaning |
|---|---|
| `id` | Stable, lowercase hyphenated identifier used in the product link |
| `collectionId` | An ID declared in `collections` |
| `tier` | `'premium'` |
| `status` | `'coming-soon'` or `'available'` |
| `name` | `{ en, vi }` with both display names present |
| `description` | Confirmed product description or clearly planned theme |
| `includes` | Confirmed list of what the buyer receives |
| `compatibility` | Confirmed formats, runtime versions or platform support |
| `preview` | Optional `{ type: 'video', src, poster? }` |
| `stores` | Optional list of `{ store: 'itch' \| 'gumroad', url }` |

When Premium work is approved later, add its explicitly approved collection and
product records to `catalog-data.json`. Do not turn an existing Free effect into
a paid product. Set `status: 'available'` only after supplying nonempty `includes`,
nonempty `compatibility` and at least one real store product URL. Keep a single
record for each product ID.

The store URL validator accepts HTTPS product pages on a creator's `*.itch.io` domain or a `/l/<product>` page on `gumroad.com` or a creator's `*.gumroad.com` domain. Credentials, fragments, placeholder destinations and unrelated hosts are rejected. This validates syntax and destination shape, not whether a store product is live. Open the actual destination and confirm the listing, price, license and delivered files before marking the product available.

Video sources may be HTTPS `.mp4`/`.webm` URLs or relative assets beneath `previews/`. A relative source such as `previews/collection-trailer.webm` maps to `showcase/public/previews/collection-trailer.webm`. Posters accept PNG, JPEG, WebP or AVIF. Only add media approved for public viewing. Missing previews display an honest preview-not-yet-available state.

Premium records do not accept `packId`, downloadable pack URLs or additional asset-delivery fields. A public preview is separate from the paid delivery. Put the complete paid package in the store's customer delivery area, not in the public repository, a public build or the Free pack index. Keep proprietary authoring and baking code in the private workspace. This catalog neither implements purchase authentication nor authorizes paid file downloads.

## Seals in product names (proof-first)

A product name may end in a bracketed seal, shown as a badge (`splitSeal` in
`showcase/src/catalog.ts`). A seal claims only what a checked-in measurement shows,
and `showcase/test/seal-evidence.test.mjs` (part of `npm run check:catalog`) fails
the build otherwise:

| Seal text | Needs |
|---|---|
| `A15 Verified` | A telemetry JSON measured on an iPhone 13 mini (A15) in Safari, at `telemetry/a15/<product id>.json`, naming the device, chip and browser and recording a pass. A founder's report alone does not count. |
| `Chromium Zero-GC Verified (A15 Hardware Telemetry Pending)` | The product's own Chromium zero-GC benchmark reads `**Result: PASS**`: `benchmarks/zero-gc-instanced.md` for Cự Kiếm, `benchmarks/zero-gc-van-kiem.md` for Vạn Kiếm Trảm Ma. |
| `A15 Hardware Telemetry Pending` | Nothing; the honest default until one of the above holds. |

Until the A15 JSON exists, every seal says `A15 Hardware Telemetry Pending`. Use the
English seal word for word in both `en` and `vi`. On 2026-12-11 both checked-in
Chromium benchmarks read FAIL (Cự Kiếm 8 of 16 rows at 10 casts, Vạn Kiếm Trảm Ma
0 of 3 rows), so both products carry `A15 Hardware Telemetry Pending` alone. The hub
badge (`hub/src/content.ts`) follows the same rule.

## Checks before push

```sh
npm run check:catalog
npm run check:docs
npm run typecheck
npm run build
npm run check:runtime
```

The focused catalog tests verify the active 10-Free production catalog, schema
validation, duplicate and missing references, search and future release rules.
A data-only fixture update verifies that exported descriptions and collection
names reach the default catalog without editing TypeScript. The browser suite
checks the Free library, eight cast directions, four backgrounds, downloads,
search/filtering, navigation, lifecycle cleanup and responsive browsing. The
production page must not request Premium media or present a purchase action.

An isolated fixture preserves future Premium purchase gating, video controls,
failure messaging and cleanup coverage. Its synthetic listings are not imported
into the production app, and external fixture traffic is intercepted by the test.

Review the desktop and mobile views as well as automated results. Confirm that
the Free stage, background selection, directions, ZIP downloads and integration
code still work. `VFX_CATALOG_SCREENSHOT` and `VFX_CATALOG_MOBILE_SCREENSHOT`
capture the Free library's browsing states, alongside the main showcase captures.
