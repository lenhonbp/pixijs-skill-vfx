// The words on the profile, in English (/) and Vietnamese (/vi/). Both pages are built from this one file, so they always
// carry the same sections, links and numbers. Site copy uses no semicolons: write two sentences, or a colon.
// Numbers come in through `Facts` (src/facts.ts), never typed here. Lab results and device results are worded apart: a lab
// figure names its browser, a device figure names its device, and what is not yet measured says so.
import type { Facts } from './facts.ts';

export type Lang = 'en' | 'vi';
/** The section anchors, in page order. */
export const sections = ['studio', 'work', 'pipeline', 'standards', 'infrastructure', 'roadmap', 'about', 'contact'] as const;
export type Section = (typeof sections)[number];

const num = (lang: Lang, n: number, digits = 0) =>
  n.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const day = (lang: Lang, iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return lang === 'vi' ? `${d}/${m}/${y}` : new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const list = (lang: Lang, items: (string | number)[]) =>
  items.length < 2 ? String(items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${lang === 'vi' ? 'và' : 'and'} ${items.at(-1)}`;

/** How a status reads: `live`, `dev`, `next` and `device` carry a coloured dot, `private` a lock. `lab` marks a lab measurement,
 * `device` a gate passed on a physical phone. */
export type BadgeKind = 'live' | 'dev' | 'free' | 'mit' | 'private' | 'next' | 'planned' | 'lab' | 'device';
export interface Badge { kind: BadgeKind; label: string }
export interface Fact { value: string; label: string }
export interface Project {
  name: string; host: string; badges: Badge[]; body: string; facts: Fact[]; licence: string; image: { alt: string }; links: [string, string][];
  /** VFX: the engineering target, and where the measurement so far stands. */
  target?: { label: string; note: string };
  /** VFX: a recorded clip in place of the still, with the badge its records support (it links to the evidence in Standards). */
  preview?: { label: string; badge: string; title: string; note: string; pause: string; play: string };
}
export interface Point { title: string; body: string }
export interface SplitRow { name: string; meta: string; badge: Badge; href?: string }
export interface Measure { value: string; unit: string; label: string; summary: string; rows: [string, string][]; source: string; sourceHref?: string }
/** A member of the studio: an AI agent, or the human architect who signs off. */
export interface Agent { name: string; role: string; body: string; human?: boolean }
/** A repository. Only a public one carries a link. */
export interface Repo { name: string; badge: Badge; meta: string; body: string; href?: string }
/** One gate of the production line, with the codes its tool prints when the gate fails. */
export interface Gate { name: string; label: string; body: string; checks: string[] }
/** An engineering standard with its status: shipped, measured in the lab, or a device test still in progress. */
export interface Standard { title: string; badge: Badge; body: string; rows: [string, string][]; source: string }

export interface Copy {
  /** The founder's name as this language writes it. */
  name: string;
  locale: string; title: string; description: string; ogAlt: string; skip: string; menu: string; home: string; primaryNav: string; footerNav: string;
  other: { label: string; name: string };
  nav: Record<Section, string>;
  hero: {
    pill: string; role: string; title: [string, string]; lede: string; primary: string; stats: Fact[]; note: string;
    split: { title: string; free: string; private: string; rows: SplitRow[]; privateRows: SplitRow[] };
  };
  studio: { kicker: string; title: string; intro: string; agents: Agent[]; flow: string[]; rule: string };
  work: { kicker: string; title: string; intro: string; productsGroup: string; reposGroup: string; props: Project; vfx: Project; repos: Repo[]; reposNote: string;
    /** The call to action for grant reviewers, written around the contact address: text before it and text after it. */
    access: [string, string] };
  pipeline: { kicker: string; title: string; intro: string; gate: string; gates: Gate[]; note: string };
  standards: { kicker: string; title: string; intro: string; measures: Measure[]; items: Standard[]; callout: { title: string; body: string } };
  infrastructure: { kicker: string; title: string; intro: string; needs: Point[]; deliverables: { title: string; items: string[] } };
  roadmap: { kicker: string; title: string; note: string; next: string; planned: string; items: Point[] };
  about: { kicker: string; paragraphs: string[]; tools: string };
  contact: { kicker: string; title: string; body: string; copy: string; copied: string; copyLabel: string; mail: string; github: string };
  footer: { tagline: string };
}

/** The founder's name as each language writes it, and in Western order (given name first) for structured data. */
export const names: Record<Lang, string> = { en: 'Le Nhon', vi: 'Lê Nhơn' };
export const westernName = 'Nhon Le';
export const studioName = 'Le Nhon Studio';

export function copy(lang: Lang, f: Facts, links: { props: string; vfx: string; repo: string; npm: string; licence: string; runner?: string }): Copy {
  const n = (x: number, digits = 0) => num(lang, x, digits);
  const gc = f.gc, vram = f.vram, p = f.props, dev = f.factory.device, audio = f.factory.audio, hit = f.factory.hitStop;
  const mib = n(vram.budgetBytes / 1024 / 1024);
  const bytes = n(vram.budgetBytes);
  const samples = `${n(p.models)}+`;
  const worst = n(gc.worst, 3), best = n(gc.best, 3), gate = n(gc.gate, 1);
  const pitch = n(Math.atan(1 / Math.SQRT2) * 180 / Math.PI, 3);
  const loud = { min: n(Math.min(...audio.lufs), 2), max: n(Math.max(...audio.lufs), 2) };
  const peak = { min: n(Math.min(...audio.truePeakDbtp), 2), max: n(Math.max(...audio.truePeakDbtp), 2) };
  const first = dev.firstRun, latest = dev.latestRun;
  const spikes = list(lang, first.spikesMs.map(ms => n(ms)));
  const skills = list(lang, latest.skills[lang]);
  const os = dev.os ?? (lang === 'vi' ? 'iOS, chưa ghi lại phiên bản' : 'iOS, version not recorded');
  // The VFX card's clip and badge. facts() has checked that the clip is the store's preview and that the skill passed on the device.
  // Zero-GC joins the badge only while the clip's own code path passes its gate (benchmarks/zero-gc-van-kiem.md).
  // "<chip> Verified" only with the run's telemetry JSON (facts.ts); "Chromium Zero-GC Verified" only while that run passes.
  const pv = f.preview, pg = pv.gc, hs = n(pv.hitStopMs), pvBadge = pv.badge.deviceVerified
    ? `⭐ ${pv.badge.chip} Verified · ${n(pv.badge.fps)} FPS${pg.pass ? ' · Zero-GC' : ''}`
    : `⭐ ${pg.pass ? `Chromium Zero-GC Verified (${pv.badge.chip} Hardware Telemetry Pending)` : `${pv.badge.chip} Hardware Telemetry Pending`}`;
  const deviceBadge = pv.badge.deviceVerified ? (lang === 'vi' ? 'Đạt trên máy thật' : 'Passed on device') : `${pv.badge.chip} Hardware Telemetry Pending`;
  // The Showcase Runner is the store opened on the skill's own page, or HUB_SHOWCASE_RUNNER when that names another direct address.
  const runner: [string, string][] = [[lang === 'vi' ? 'Mở Showcase Runner' : 'Launch Showcase Runner', links.runner ? `${links.runner}?skill=${pv.skill}` : `${links.vfx}${pv.skill}/${pv.aim ? `?aim=${pv.aim}` : ''}`]];
  const name = names[lang];
  // The one wording of the Iso Props numbers: "45 packs, 308+ samples across 7 collections". The sample count is a floor (the catalogue grows).
  const propsLine = lang === 'vi' ? `${n(p.packs)} pack, ${samples} mẫu trong ${n(p.collections)} bộ sưu tập` : `${n(p.packs)} packs, ${samples} samples across ${n(p.collections)} collections`;
  const repoNames = { open: 'pixijs-skill-vfx', factory: 'pixijs-vfx-factory', baker: 'iso-prop-tile-baker (Isobaker)' };

  if (lang === 'vi') return {
    locale: 'vi_VN',
    name,
    title: `${name} · Nhà sáng lập kỹ thuật, ${studioName}`,
    description: `${name}, nhà sáng lập kỹ thuật của ${studioName}. Asset isometric miễn phí (${propsLine}) và ${n(f.vfx.effects)} hiệu ứng thời gian thực MIT cho web mở và điện thoại, do AI agent làm ra qua năm cổng kiểm tra tự động.`,
    ogAlt: `${name}, ${studioName}: Iso Props và VFX Store`,
    skip: 'Đến nội dung', menu: 'Mở menu', home: 'Trang chủ lenhon.dev', primaryNav: 'Điều hướng chính', footerNav: 'Chân trang',
    other: { label: 'English', name: 'Read in English' },
    nav: { studio: 'Studio', work: 'Dự án', pipeline: 'Quy trình', standards: 'Tiêu chuẩn', infrastructure: 'Hạ tầng', roadmap: 'Lộ trình', about: 'Giới thiệu', contact: 'Liên hệ' },
    hero: {
      pill: 'Đang tìm tài trợ và đối tác',
      role: `Nhà sáng lập kỹ thuật và kiến trúc sư trưởng, ${studioName}`,
      title: ['Asset isometric và VFX thời gian thực', 'cho web mở và điện thoại.'],
      lede: `${studioName} làm asset, runtime và dây chuyền sản xuất cho game 2.5D trên trình duyệt. AI agent làm phần sản xuất. Một bản chỉ được phát hành khi qua cả năm cổng kiểm tra tự động và được tôi duyệt. Mọi thứ đã phát hành đều miễn phí cho người làm game, và runtime là mã nguồn mở theo giấy phép MIT.`,
      primary: 'Xem dự án',
      stats: [
        { value: `${worst} B`, label: `cấp phát tệ nhất của runtime mỗi khung hình khi phát gói .vfxb trong lab V8, ngưỡng ${gate} B` },
        { value: `${mib} MiB`, label: 'trần bộ nhớ giải nén cho mỗi bản bake mới' },
        { value: n(p.packs), label: `pack, ${samples} mẫu trong ${n(p.collections)} bộ sưu tập` },
        { value: n(f.vfx.effects), label: 'hiệu ứng MIT cho PixiJS 7 và 8' },
      ],
      note: `Số đo lab lấy từ ${gc.browser} headless với SwiftShader WebGL. Trên ${dev.device} thật bằng ${dev.browser}, ${skills} đã qua cổng nhịp khung hình ${n(dev.runSeconds)} giây ngày ${day(lang, latest.date)}. Số pack và hiệu ứng đọc từ danh mục đang phát hành khi build.`,
      split: {
        title: 'Cái gì miễn phí, cái gì nội bộ',
        free: 'Miễn phí cho người làm game',
        private: 'Công cụ nội bộ',
        rows: [
          { name: 'Iso Props', meta: `${n(p.packs)} pack · ${samples} mẫu`, badge: { kind: 'free', label: 'Miễn phí' }, href: links.props },
          { name: 'Hiệu ứng VFX', meta: `${n(f.vfx.effects)} hiệu ứng · 8 hướng`, badge: { kind: 'mit', label: 'MIT' }, href: links.vfx },
          { name: 'Runtime VFX', meta: 'npm · PixiJS 7 và 8', badge: { kind: 'mit', label: 'MIT' }, href: links.npm },
        ],
        privateRows: [
          { name: 'Isobaker', meta: '8 hướng × 4 lớp', badge: { kind: 'private', label: 'Riêng tư' } },
          { name: 'VFX Factory', meta: 'công thức · kiểm thử', badge: { kind: 'private', label: 'Riêng tư' } },
        ],
      },
    },
    studio: {
      kicker: 'Studio', title: 'Kiến trúc studio tự vận hành',
      intro: 'Không có khâu sản xuất thủ công. AI agent viết code và làm asset. Kiến trúc sư là con người nắm kiến trúc, ngân sách hiệu năng và quyết định cuối cùng. Mỗi agent làm việc trong một hợp đồng rõ ràng, và mọi đầu ra phải qua các cổng kiểm tra mới được phát hành.',
      agents: [
        { name: 'Devin', role: 'Kỹ sư phần mềm AI', body: 'Kỹ thuật phần mềm: runtime WebGL và PixiJS, toán và logic zero-GC, test và pipeline CI/CD.' },
        { name: 'Dot', role: 'Tổng hợp hình ảnh AI', body: 'Asset hình ảnh: tổng hợp ảnh, bake Blender Cycles headless, cắt alpha và đóng gói texture.' },
        { name, role: 'Kiến trúc sư và người gác cổng', body: 'Đặt kiến trúc kỹ thuật và tiêu chuẩn hiệu năng, xem xét bằng chứng ở từng cổng và quyết định cái gì được phát hành.', human: true },
      ],
      flow: ['Agent sản xuất', 'Cổng tự động kiểm tra', 'Kiến trúc sư duyệt', 'Phát hành'],
      rule: 'Không agent nào tự phát hành được. Một bản phát hành cần mọi cổng tự động đều đạt và được kiến trúc sư duyệt.',
    },
    work: {
      kicker: 'Dự án', title: 'Thư viện miễn phí, runtime mở, công cụ sản xuất riêng',
      intro: 'Hai thư viện công khai đưa sản phẩm đến người làm game. Bộ công cụ sản xuất phía sau được giữ riêng.',
      productsGroup: 'Sản phẩm đang chạy', reposGroup: 'Repository',
      props: {
        name: 'Iso Props', host: 'props.lenhon.dev', badges: [{ kind: 'live', label: 'Đang hoạt động' }, { kind: 'free', label: 'Miễn phí' }],
        body: `${propsLine}. Prop và công trình isometric cho game 2.5D, phần lớn lấy cảm hứng từ Việt Nam: phố buôn cổ, bến sông, đình chùa và môn phái võ hiệp. Mỗi mẫu được bake theo tám hướng nhìn và phát hành dưới dạng atlas WebP kèm JSON, dùng được với PixiJS hay engine khác. Studio trên trình duyệt cho phép xếp bản đồ từ các pack.`,
        facts: [{ value: n(p.packs), label: 'pack' }, { value: samples, label: 'mẫu' }, { value: n(p.collections), label: 'bộ sưu tập' }],
        licence: 'Isobaker Asset License v1.0. Miễn phí cho game cá nhân và thương mại, không bắt buộc ghi công. Không phải mã nguồn mở: không được bán lại hay chia sẻ lại file asset.',
        image: { alt: 'Một góc phố cổ isometric trong Iso Props: nhà mái ngói, sân trong và vườn cây trên nền lát đá' },
        links: [['Mở props.lenhon.dev', links.props], ['Giấy phép', links.licence]],
      },
      vfx: {
        name: 'VFX Store và runtime', host: 'vfx.lenhon.dev', badges: [{ kind: 'dev', label: 'Đang phát triển' }, { kind: 'free', label: 'Miễn phí' }, { kind: 'mit', label: 'MIT' }],
        body: 'Hiệu ứng kỹ năng cho game hành động 2.5D, từ quả cầu lửa đến sét đánh, chạy bằng một runtime nhỏ cho PixiJS. Mỗi hiệu ứng có thể thử theo tám hướng ngay trên trình duyệt trước khi tải về.',
        facts: [{ value: n(f.vfx.effects), label: 'hiệu ứng' }, { value: '8', label: 'hướng mỗi hiệu ứng' }, { value: '7 + 8', label: 'phiên bản PixiJS' }],
        target: { label: 'Mục tiêu: chạy zero-GC trên PixiJS 7 và 8', note: `Gói .vfxb hiện tệ nhất ${worst} B mỗi khung hình trên ${gc.browser} headless. ${pg.pass ? `Bản xem trước ${pv.name.vi} cũng dưới ngưỡng.` : `Bản xem trước ${pv.name.vi} trong clip chưa đạt.`} Xem phần Tiêu chuẩn.` },
        licence: 'MIT cho hiệu ứng và runtime. Hình nhân vật trong trang trình diễn không thuộc phạm vi MIT.',
        image: { alt: 'Hiệu ứng rồng lửa trong VFX Store, chụp từ bản xem trước PixiJS trực tiếp' },
        preview: {
          title: pv.name.vi, badge: pvBadge,
          label: `${pv.name.vi}: bát quái xoay và khí tụ quanh người thi triển, vòng phi kiếm bay rồi lao xuống kéo theo dải sáng, cự kiếm từ mây giông giáng xuống mục tiêu và khựng lại ${hs} ms lúc va chạm, sóng nền đánh bật hai bên`,
          note: `Ghi lại từ bản xem trước trên vfx.lenhon.dev, chạy bằng runtime MIT, hit-stop ${hs} ms lúc va chạm. Bản xem trước, chưa có bản tải về.`,
          pause: 'Tạm dừng clip', play: 'Phát clip',
        },
        links: [...runner, ['Mở vfx.lenhon.dev', links.vfx], ['GitHub', links.repo], ['npm', links.npm]],
      },
      repos: [
        { name: repoNames.open, badge: { kind: 'mit', label: 'Công khai · MIT' }, meta: 'TypeScript · PixiJS 7 và 8', body: 'Runtime VFX mở (npm @lenhonbp/pixijs-vfx-runtime), trang trình diễn VFX Store, benchmark zero-GC và một skill cho trợ lý lập trình AI. Trang này cũng được build từ đây.', href: links.repo },
        { name: repoNames.factory, badge: { kind: 'private', label: 'Riêng tư' }, meta: 'TypeScript · Web Audio · WebGL2 và WebGPU', body: 'Bộ công cụ sản xuất đứng sau các hiệu ứng: công thức skill, trình bake atlas offline, căn thời gian âm thanh và bộ kiểm thử trên thiết bị.' },
        { name: repoNames.baker, badge: { kind: 'private', label: 'Riêng tư' }, meta: 'Python · Blender Cycles · TypeScript', body: 'Tự động hóa Blender headless cho prop: 8 hướng nhìn isometric, mỗi hướng 4 lớp (albedo, bóng, normal, độ sâu), đóng gói atlas và các cổng kiểm tra trong phần Quy trình.' },
      ],
      reposNote: 'Repository riêng tư chỉ được nêu tên, không có link.',
      access: ['Hội đồng xét duyệt có thể yêu cầu cấp quyền đọc mã nguồn qua ', ''],
    },
    pipeline: {
      kicker: 'Quy trình', title: 'Dây chuyền sản xuất năm cổng', gate: 'Cổng',
      intro: `Mỗi asset đi qua năm cổng kiểm tra tự động. Một lỗi sẽ dừng dây chuyền và báo mã lỗi, nên không gì hỏng đến được bản phát hành. Có hai track sản xuất. Track A (Prop isometric / Isobaker) gồm cổng 01 đến 04, chạy cho mỗi lần bake prop. Track B (Runtime VFX kỹ năng thời gian thực) gồm cổng 04 và 05, chạy cho mỗi pack VFX. Cổng 04 là cổng chung: atlas của cả prop và VFX phải dưới ${mib} MiB.`,
      gates: [
        { name: 'Tiếp nhận', label: '[Track Props / Isobaker] Hợp đồng asset', body: 'Đặc tả có kiểm tra schema cho mỗi asset: ID, diện tích chiếm theo ô thế giới, điểm neo mặt đất và socket. Trường lạ và ID trùng bị từ chối.', checks: ['ASSET_SCHEMA', 'FOOTPRINT', 'SOCKET_OFFSETS'] },
        { name: 'Kiểm tra trước', label: '[Track Props / Isobaker] Blender headless, chỉ đọc', body: 'Trước khi render: độ lệch mặt phẳng chân (ΔZ), lưới chìm dưới đất quá phần váy móng, chân đỡ lơ lửng, khoảng trống cổng và bậc lệch ở mối nối giữa các module.', checks: ['feet-plane-offset', 'mesh-below-ground', 'seam-height-step'] },
        { name: 'Toàn vẹn bản bake', label: '[Track Props / Isobaker] 8 hướng × 4 lớp', body: `Albedo, bóng, normal và độ sâu được render bằng Blender Cycles cho cả 8 hướng, trên camera chuẩn: góc nghiêng ${pitch}° (atan 1/√2), góc xoay 45°. Thiếu lớp, lớp rỗng, lớp tràn biên hay sai góc nghiêng đều bị đánh trượt.`, checks: ['PASS_MISSING', 'PASS_EMPTY', 'TILE_SCALE'] },
        { name: 'Đóng gói và bộ nhớ', label: `[Cổng chung: Props & VFX Atlas < ${mib} MiB] Dưới ${mib} MiB giải nén`, body: `Các lớp được đóng gói thành trang atlas WebP. Kích thước giải nén là rộng × cao × 4 byte, cộng mọi trang và lớp RGBA8. Bản bake mới chạm hoặc vượt ${mib} MiB (${bytes} B) bị đánh trượt. Ngoại lệ duy nhất là ${n(vram.exceptions)} bản bake đã phát hành trước đó, được ghim theo tên.`, checks: ['VRAM_BUDGET', 'BYTE_BUDGET', 'PAGE_DIMENSIONS'] },
        { name: 'Kiểm tra runtime', label: `[Track VFX / Runtime Engine: Zero-GC < ${gate} B/frame, A15 audio sync ${n(dev.audioOffsetMs, 2)} ms] Zero-GC, dưới ${gate} B mỗi khung hình`, body: `Mỗi pack VFX được chạy dưới V8 sampling heap profiler: ${n(gc.rows)} lần đo, mỗi lần ${n(gc.frames)} khung hình. Lần nào chạm hoặc vượt ${gate} B mỗi khung hình thì bản phát hành bị chặn.`, checks: ['bench:zero-gc', 'positive control'] },
      ],
      note: 'Mã lỗi là mã mà công cụ in ra khi một bước kiểm tra trượt.',
    },
    standards: {
      kicker: 'Tiêu chuẩn', title: 'Tiêu chuẩn kỹ thuật, kèm bằng chứng',
      intro: 'Kết quả lab và kết quả trên thiết bị được tách riêng. Số lab đo trên Chromium headless và ghi rõ như vậy. Số trên thiết bị đo trên điện thoại thật, có ghi tên máy.',
      measures: [
        {
          value: worst, unit: 'B / khung hình', label: 'Zero-GC: cấp phát bộ nhớ của runtime khi phát gói .vfxb',
          summary: `Lần đo tệ nhất trong ${n(gc.rows)} lần, dưới ngưỡng ${gate} B mỗi khung hình. Cả ${n(gc.rows)} lần đều đạt.`,
          rows: [
            ['Môi trường', `${gc.browser} headless, SwiftShader WebGL (lab)`],
            ['Phần mềm', `Runtime ${gc.runtime}, PixiJS ${gc.pixi}`],
            ['Khối lượng', gc.effects > 1 ? `${n(gc.runs)} lượt, mỗi lượt ${n(gc.effects)} hiệu ứng trên tổng ${n(gc.packs)} hướng, ${list(lang, gc.casts)} lần cast cùng lúc` : `${n(gc.runs)} lượt, mỗi lượt một hiệu ứng theo ${n(gc.packs)} hướng, ${list(lang, gc.casts)} lần cast cùng lúc`],
            ['Phương pháp', `${n(gc.frames)} khung hình mỗi lần đo ở 60 FPS sau khi khởi động, V8 sampling heap profiler, chỉ tính mã của runtime`],
            ['Khoảng đo', `${best} đến ${worst} B mỗi khung hình, ${n(gc.zeroRows)} trên ${n(gc.rows)} lần đo ở mức 0`],
            ['Kỹ thuật', 'Bộ đệm typed-array cấp phát sẵn để tái dùng, cùng pool cho bản ghi phát, sprite và filter'],
            ['Thành phần', `Đồng hồ hit-stop: ${n(hit.bytesPerFrame)} B mỗi khung hình, đo trong Node với --expose-gc`],
            [pv.name.vi, `Mã của bản xem trước trên store (VanKiemTramMa), ${list(lang, pg.casts)} lần cast cùng lúc, ${n(pg.frames)} khung hình: ${pg.pass ? `tệ nhất ${n(pg.worst, 3)} B mỗi khung hình, đạt ngưỡng` : `${n(pg.best, 3)} đến ${n(pg.worst, 3)} B mỗi khung hình, vượt ngưỡng ${gate} B, chưa zero-GC`} (${pg.source}, ${day(lang, pg.date)})`],
            ['Ngày đo', day(lang, gc.date)],
          ],
          source: 'benchmarks/zero-gc.md', sourceHref: `${links.repo}/blob/main/benchmarks/zero-gc.md`,
        },
        {
          value: mib, unit: 'MiB / bản bake', label: 'Ngân sách bộ nhớ giải nén cho atlas',
          summary: `Lần kiểm tra gần nhất: ${n(vram.under)} trên ${n(vram.checked)} atlas nằm dưới ngân sách, ${n(vram.exceptions)} bản bake trước đó là ngoại lệ đã ghi nhận.`,
          rows: [
            ['Công thức', 'Rộng × cao × 4 byte, cộng mọi trang và lớp RGBA8'],
            ['Quy tắc', `Bản bake mới phải dưới ${bytes} B trước khi phát hành`],
            ['Lý do', `Chọn cho điện thoại như ${dev.device}`],
            ['Ngày kiểm tra', day(lang, vram.date)],
          ],
          source: 'Kiểm tra khi phát hành trong Isobaker (riêng tư)',
        },
      ],
      items: [
        {
          title: 'Nhịp khung hình trên điện thoại thật', badge: { kind: 'device', label: deviceBadge },
          body: `Cổng Studio Seal: chạy ${n(dev.runSeconds)} giây trên ${dev.device} thật bằng ${dev.browser}, âm thanh làm đồng hồ chính, không có khoảng khung hình nào từ ${n(dev.spikeGateMs)} ms trở lên, và độ lệch hình-tiếng dưới ${n(dev.driftGateMs)} ms. ${skills} qua cổng ngày ${day(lang, latest.date)}. Lần chạy đầu ngày ${day(lang, first.date)} chưa đạt vì còn vài khoảng trễ đơn lẻ ${spikes} ms, và mỗi bản sửa được phát lại trên thời gian đo từ máy trước khi chạy lại trên điện thoại.`,
          rows: [['Thiết bị', `${dev.device}, ${dev.browser}`], ['Hệ điều hành', os], ['Đạt', `${skills}, ${day(lang, latest.date)}`], ['Tốc độ khung hình', `Giữ ${n(latest.fps)} FPS, không khung nào từ ${n(dev.spikeGateMs)} ms trở lên`], ['Lần chạy đầu', `${day(lang, first.date)}, chưa đạt`], ['Bằng chứng', 'Báo cáo của nhà sáng lập. File JSON của lần chạy chưa được công bố.']],
          source: 'VFX Factory (riêng tư)',
        },
        {
          title: 'Đồng bộ âm thanh và độ lớn', badge: { kind: 'lab', label: 'Đã đo' },
          body: `Âm thanh và hình được lên lịch theo đồng hồ Web Audio (thời gian AudioContext) với ${n(audio.preRollMs)} ms chạy trước. Hình được đưa sớm hơn theo độ trễ đo trên lần chạy A15 đầu tiên (trung vị ${n(dev.audioOffsetMs, 2)} ms). ${audio.asset} được phát hành ở ${n(audio.targetLufs)} LUFS, đỉnh thật (true peak) không quá ${peak.max} dBTP ở cả ${n(audio.formats.length)} định dạng, dưới ngưỡng ${n(audio.peakGateDbtp)} dBTP.`,
          rows: [['Độ lớn', `${loud.min} đến ${loud.max} LUFS`], ['Đỉnh thật', `${peak.min} đến ${peak.max} dBTP`], ['Định dạng', list(lang, audio.formats)]],
          source: 'VFX Factory (riêng tư)',
        },
        {
          title: 'Kiến trúc VFX lai', badge: { kind: 'live', label: 'Đã phát hành' },
          body: 'Procedural ở chỗ chuyển động cần phản ứng, bake sẵn ở chỗ cần chi tiết. Dải flowmap chạy trên GPU với lưới rope (triangle strip) vẽ vệt chuyển động nhanh từ một texture nhỏ, còn runtime thêm hit-stop, giật camera và chớp mục tiêu lúc va chạm. Atlas sprite bake sẵn đảm nhận các khung chi tiết: va chạm và cao trào.',
          rows: [['Procedural', 'Dải flowmap, hit-stop, giật camera'], ['Bake sẵn', 'Atlas sprite theo 8 hướng'], ['Trình render', 'Dải flowmap trên Pixi 8 WebGL, sprite thay thế trên Pixi 7 và WebGPU']],
          source: 'pixijs-skill-vfx (MIT)',
        },
      ],
      callout: { title: 'Chưa đo', body: 'Cổng trên thiết bị cho các hiệu ứng còn lại, cấp phát bộ nhớ trên WebKit (Safari không mở sampling heap profiler cho tự động hóa), bộ nhớ GPU, độ trễ hiển thị và một máy Android tầm trung. Các mục này nằm trong lộ trình, và trang này không khẳng định chúng.' },
    },
    infrastructure: {
      kicker: 'Hạ tầng', title: 'Hạ tầng, điện toán đám mây và hợp tác hệ sinh thái',
      intro: 'Dây chuyền sản xuất đang chạy. Để phục vụ cộng đồng ở quy mô lớn, nó cần năng lực GPU, và web mở đang chuyển sang WebGPU.',
      needs: [
        { title: 'GPU cho khâu bake', body: 'Mỗi prop được render headless bằng Blender Cycles: 8 hướng × 4 lớp, 32 lần render mỗi asset, hiện chạy trên CPU. Với GPU của Google Cloud (Cloud Run có GPU, hoặc Compute Engine với T4, L4 hay A100), mỗi lần bake chạy như một job container không trạng thái. Khi đó cả bộ sưu tập được bake song song, và hàng nghìn asset có thể bake lại khi một quy tắc chất liệu thay đổi. Cùng năng lực đó chạy khâu tổng hợp hình ảnh bằng AI.' },
        { title: 'WebGPU trên Chromium', body: 'Runtime hiện render qua PixiJS trên WebGL. Pixi 8 đã chạy được trên WebGPU, nơi dải flowmap dùng sprite thay thế, và bộ kit trong factory đã có backend WebGPU. Bước tiếp: chuyển shader dải flowmap và dissolve sang WGSL, rồi chạy cổng zero-GC và cổng nhịp khung hình trên WebGPU trong Chromium, cả desktop lẫn Android.' },
        { title: 'Tác động cộng đồng', body: 'Mọi thứ đã phát hành đều miễn phí cho người làm game độc lập: asset theo Isobaker Asset License, runtime theo MIT. Nhiều pack lấy cảm hứng từ phố thị, đời sống sông nước và truyện võ hiệp Việt Nam, có tên tiếng Việt và tiếng Anh, để người làm game trong nước xây dựng trên chính văn hóa của mình.' },
      ],
      deliverables: {
        title: 'Một gói tài trợ điện toán sẽ tạo ra gì',
        items: [
          'Tốc độ bake và chi phí mỗi asset trên từng loại GPU, công bố kèm phương pháp',
          'Bake lại song song mọi bộ sưu tập đã phát hành theo các cổng hiện tại',
          'Nhánh runtime WebGPU, với kết quả zero-GC và trên thiết bị báo cáo theo cùng cách như trang này',
          'Thêm bộ sưu tập miễn phí mới, theo cùng giấy phép',
        ],
      },
    },
    roadmap: {
      kicker: 'Lộ trình', title: 'Việc tiếp theo', next: 'Tiếp theo', planned: 'Dự kiến',
      note: 'Đây là kế hoạch, chưa phải cam kết. Thứ tự và thời gian tùy vào nguồn hỗ trợ.',
      items: [
        { title: 'Cổng thiết bị cho mọi hiệu ứng', body: `Chạy cổng ${n(dev.runSeconds)} giây trên ${dev.device} cho các hiệu ứng còn lại, rồi trên một máy Android tầm trung, và công bố file chạy kèm thiết bị, hệ điều hành và cách đo.` },
        { title: 'Bake bằng GPU trên Google Cloud', body: 'Đưa khâu bake Cycles vào container trên máy GPU và đo tốc độ cùng chi phí mỗi asset.' },
        { title: 'Nhánh runtime WebGPU', body: 'Chuyển shader dải flowmap và dissolve sang WGSL, giữ nguyên cổng zero-GC.' },
        { title: 'Mở rộng thư viện prop', body: 'Thêm bối cảnh và đồ vật đời thường Việt Nam, kèm hướng dẫn chất liệu bằng văn bản để mọi pack giữ cùng chất lượng.' },
        { title: 'Tài liệu công khai', body: 'Một trang tài liệu chung cho định dạng pack, runtime và cách dùng asset trong PixiJS và engine khác.' },
      ],
    },
    about: {
      kicker: 'Giới thiệu',
      paragraphs: [
        `Tôi lập ${studioName} để xây hạ tầng game 2.5D cho web mở. Tôi là kiến trúc sư kỹ thuật của studio: thiết kế hệ thống, đặt ngân sách hiệu năng và vận hành các cổng kiểm tra. AI agent viết code và làm asset, và không gì được phát hành nếu chưa qua các cổng và chưa được tôi duyệt.`,
        'Tôi ưu tiên web và điện thoại, và công bố con số kèm cách đo. Trang này tách kết quả lab khỏi kết quả trên thiết bị, và tách cái đã đo khỏi cái đang lên kế hoạch.',
      ],
      tools: 'Công nghệ',
    },
    contact: {
      kicker: 'Liên hệ', title: `Hợp tác cùng ${studioName}`,
      body: 'Tôi đang tìm tài trợ, đối tác hạ tầng đám mây và cộng sự để mở rộng dây chuyền sản xuất và giữ các thư viện miễn phí. Studio cũng nhận làm pack asset riêng và xây quy trình cho game 2.5D. Hội đồng xét duyệt có thể yêu cầu quyền đọc các repository riêng tư qua địa chỉ này.',
      copy: 'Sao chép', copied: 'Đã sao chép', copyLabel: 'Sao chép địa chỉ email', mail: 'Gửi email', github: 'Mã nguồn công khai',
    },
    footer: { tagline: `${studioName} · Hạ tầng game 2.5D cho web mở.` },
  };

  return {
    locale: 'en_US',
    name,
    title: `${name} · Technical Founder, ${studioName}`,
    description: `${name}, technical founder of ${studioName}. Free isometric art (${propsLine}) and ${n(f.vfx.effects)} MIT real-time effects for the open web and mobile, made by AI agents behind five automated gates.`,
    ogAlt: `${name}, ${studioName}: Iso Props and the VFX Store`,
    skip: 'Skip to content', menu: 'Open menu', home: 'lenhon.dev home', primaryNav: 'Primary', footerNav: 'Footer',
    other: { label: 'Tiếng Việt', name: 'Đọc bằng tiếng Việt' },
    nav: { studio: 'Studio', work: 'Projects', pipeline: 'Pipeline', standards: 'Standards', infrastructure: 'Infrastructure', roadmap: 'Roadmap', about: 'About', contact: 'Contact' },
    hero: {
      pill: 'Open to grants and partnerships',
      role: `Technical Founder & Lead Architect, ${studioName}`,
      title: ['Isometric art and real-time VFX', 'for the open web and mobile.'],
      lede: `${studioName} builds the assets, the runtime and the production line for 2.5D games in the browser. AI agents do the production work. A release ships only when five automated gates pass and I sign off. Everything released so far is free for game developers, and the runtime is open source under MIT.`,
      primary: 'See the work',
      stats: [
        { value: `${worst} B`, label: `worst runtime allocation per frame playing .vfxb packs in the V8 lab, gate ${gate} B` },
        { value: `${mib} MiB`, label: 'decoded-memory ceiling for every new bake' },
        { value: n(p.packs), label: `packs, ${samples} samples across ${n(p.collections)} collections` },
        { value: n(f.vfx.effects), label: 'MIT effects for PixiJS 7 and 8' },
      ],
      note: `Lab figures come from headless ${gc.browser} with SwiftShader WebGL. On a physical ${dev.device} in ${dev.browser}, ${skills} passed the ${n(dev.runSeconds)} s frame-pacing gate on ${day(lang, latest.date)}. Pack and effect counts are read from the live catalogues at build time.`,
      split: {
        title: "What's free, what's in-house",
        free: 'Free for game developers',
        private: 'Private tooling',
        rows: [
          { name: 'Iso Props', meta: `${n(p.packs)} packs · ${samples} samples`, badge: { kind: 'free', label: 'Free' }, href: links.props },
          { name: 'VFX effects', meta: `${n(f.vfx.effects)} effects · 8 directions`, badge: { kind: 'mit', label: 'MIT' }, href: links.vfx },
          { name: 'VFX runtime', meta: 'npm · PixiJS 7 and 8', badge: { kind: 'mit', label: 'MIT' }, href: links.npm },
        ],
        privateRows: [
          { name: 'Isobaker', meta: '8 views × 4 passes', badge: { kind: 'private', label: 'Private' } },
          { name: 'VFX Factory', meta: 'recipes · test kit', badge: { kind: 'private', label: 'Private' } },
        ],
      },
    },
    studio: {
      kicker: 'Studio', title: 'Autonomous studio architecture',
      intro: 'Zero manual production work. AI agents write the code and produce the assets. A human architect owns the architecture, the performance budgets and the final call. Each agent works to a written contract, and every output has to clear the gates before it can ship.',
      agents: [
        { name: 'Devin', role: 'AI software engineer', body: 'Software engineering: the WebGL and PixiJS runtime, zero-GC math and logic, tests and the CI/CD pipeline.' },
        { name: 'Dot', role: 'AI visual synthesis', body: 'Visual assets: image synthesis, headless Blender Cycles baking, alpha clipping and texture packing.' },
        { name, role: 'Human architect and gatekeeper', body: 'Sets the technical architecture and the performance standards, reviews the evidence at each stage gate and decides what ships.', human: true },
      ],
      flow: ['Agents produce', 'Automated gates verify', 'Architect signs off', 'Release'],
      rule: "No agent can release on its own. A release needs every automated gate to pass and the architect's sign-off.",
    },
    work: {
      kicker: 'Projects', title: 'Free libraries, an open runtime, private production tools',
      intro: 'Two public libraries carry the work to game developers. The production tools behind them stay private.',
      productsGroup: 'Live products', reposGroup: 'Repositories',
      props: {
        name: 'Iso Props', host: 'props.lenhon.dev', badges: [{ kind: 'live', label: 'Live' }, { kind: 'free', label: 'Free' }],
        body: `${propsLine}. Isometric props and buildings for 2.5D games, much of it drawn from Vietnamese settings: old trading streets, river docks, temples and martial-arts sects. Every sample is baked in eight view directions and ships as WebP atlases with JSON, ready for PixiJS or any other engine. A browser Studio lays out maps from the packs.`,
        facts: [{ value: n(p.packs), label: 'packs' }, { value: samples, label: 'samples' }, { value: n(p.collections), label: 'collections' }],
        licence: 'Isobaker Asset License v1.0. Free for personal and commercial games, no credit required. Not open source: the files may not be resold or re-shared as assets.',
        image: { alt: 'An isometric old-town street from Iso Props: tiled houses, a courtyard and a garden on a stone-paved square' },
        links: [['Visit props.lenhon.dev', links.props], ['Licence', links.licence]],
      },
      vfx: {
        name: 'VFX Store and runtime', host: 'vfx.lenhon.dev', badges: [{ kind: 'dev', label: 'In active development' }, { kind: 'free', label: 'Free' }, { kind: 'mit', label: 'MIT' }],
        body: 'Skill effects for 2.5D action games, from fireballs to lightning strikes, played by a small runtime for PixiJS. Every effect can be cast in eight directions in the browser before it is downloaded.',
        facts: [{ value: n(f.vfx.effects), label: 'effects' }, { value: '8', label: 'directions each' }, { value: '7 + 8', label: 'PixiJS versions' }],
        target: { label: 'Target: zero-GC execution on PixiJS 7 and 8', note: `.vfxb packs so far ${worst} B per frame at worst in headless ${gc.browser}. ${pg.pass ? `The ${pv.name.en} preview is under the gate too.` : `The ${pv.name.en} preview in the clip is not there yet.`} See Standards.` },
        licence: 'MIT for the effects and the runtime. The character artwork in the showcase is not part of the MIT grant.',
        image: { alt: 'A fire dragon effect from the VFX Store, captured from the live PixiJS preview' },
        preview: {
          title: `${pv.name.en} (${pv.name.vi})`, badge: pvBadge,
          label: `${pv.name.en}: a Bagua seal turns and qi gathers over the caster, a ring of flying swords circles and dives trailing ribbons of light, a giant sword falls from a storm cloud onto the target and holds ${hs} ms on impact, and the ground wave throws the bodies beside it`,
          note: `Recorded from the live preview on vfx.lenhon.dev, played by the MIT runtime, with a ${hs} ms hit-stop on impact. A preview, not a download yet.`,
          pause: 'Pause the clip', play: 'Play the clip',
        },
        links: [...runner, ['Visit vfx.lenhon.dev', links.vfx], ['GitHub', links.repo], ['npm', links.npm]],
      },
      repos: [
        { name: repoNames.open, badge: { kind: 'mit', label: 'Public · MIT' }, meta: 'TypeScript · PixiJS 7 and 8', body: 'The open VFX runtime (npm @lenhonbp/pixijs-vfx-runtime), the VFX Store showcase, the zero-GC benchmarks and an agent skill for AI coding assistants. This page is built from it too.', href: links.repo },
        { name: repoNames.factory, badge: { kind: 'private', label: 'Private' }, meta: 'TypeScript · Web Audio · WebGL2 and WebGPU', body: 'The production kit behind the effects: skill recipes, the offline atlas baker, audio cue timing and the device test harnesses.' },
        { name: repoNames.baker, badge: { kind: 'private', label: 'Private' }, meta: 'Python · Blender Cycles · TypeScript', body: 'Headless Blender automation for props: 8 isometric view directions, 4 passes each (albedo, shadow, normal, depth), atlas packing and the gates under Pipeline.' },
      ],
      reposNote: 'Private repositories are named here, not linked.',
      access: ['Evaluation committees may request read-only access to private production repositories by contacting ', ''],
    },
    pipeline: {
      kicker: 'Pipeline', title: 'Five-stage-gate production line', gate: 'Gate',
      intro: `Every asset moves through five automated gates. A failed check stops the line and prints its error code, so nothing broken reaches a release. There are two production tracks. Track A (Isometric Props / Isobaker) is Gates 01 to 04, run on every prop bake. Track B (Real-time Skill VFX Runtime) is Gates 04 and 05, run on every VFX pack. Gate 04 is shared: prop and VFX atlases alike must stay under ${mib} MiB.`,
      gates: [
        { name: 'Intake', label: '[Track Props / Isobaker] Asset contract', body: 'A schema-checked spec for each asset: its ID, footprint in world tiles, ground anchor and sockets. Unknown fields and duplicate IDs are rejected.', checks: ['ASSET_SCHEMA', 'FOOTPRINT', 'SOCKET_OFFSETS'] },
        { name: 'Preflight', label: '[Track Props / Isobaker] Headless Blender, read-only', body: 'Before any render: feet-plane offset (ΔZ), mesh below ground beyond the footing skirt, floating supports, gate clearance and seam steps between modules.', checks: ['feet-plane-offset', 'mesh-below-ground', 'seam-height-step'] },
        { name: 'Bake integrity', label: '[Track Props / Isobaker] 8 directions × 4 passes', body: `Albedo, shadow, normal and depth rendered in Blender Cycles for all 8 directions on the canonical camera: ${pitch}° pitch (atan 1/√2), 45° yaw. A missing, empty or out-of-bounds pass, or a wrong pitch, fails.`, checks: ['PASS_MISSING', 'PASS_EMPTY', 'TILE_SCALE'] },
        { name: 'Packing and memory', label: `[Shared: Props & VFX Atlas < ${mib} MiB] Under ${mib} MiB decoded`, body: `Passes are packed into WebP atlas pages. Decoded size is width × height × 4 bytes over every RGBA8 page and pass. A new bake at or over ${mib} MiB (${bytes} B) fails. The only exceptions are ${n(vram.exceptions)} earlier released bakes, pinned by name.`, checks: ['VRAM_BUDGET', 'BYTE_BUDGET', 'PAGE_DIMENSIONS'] },
        { name: 'Runtime harness', label: `[Track VFX / Runtime Engine: Zero-GC < ${gate} B/frame, A15 audio sync ${n(dev.audioOffsetMs, 2)} ms] Zero-GC, under ${gate} B per frame`, body: `Each VFX pack plays under V8's sampling heap profiler: ${n(gc.rows)} rows of ${n(gc.frames)} measured frames. Any row at or over ${gate} B per frame blocks the release.`, checks: ['bench:zero-gc', 'positive control'] },
      ],
      note: 'The codes are the ones the tools print when a check fails.',
    },
    standards: {
      kicker: 'Standards', title: 'Engineering standards, with the evidence',
      intro: 'Lab results and device results are kept apart. Lab numbers come from headless Chromium and say so. Device numbers come from a physical phone, with the device named.',
      measures: [
        {
          value: worst, unit: 'B / frame', label: 'Zero-GC: runtime allocation while .vfxb packs play',
          summary: `Worst of ${n(gc.rows)} rows, under the ${gate} B per frame gate. All ${n(gc.rows)} rows pass.`,
          rows: [
            ['Environment', `Headless ${gc.browser}, SwiftShader WebGL (lab)`],
            ['Stack', `Runtime ${gc.runtime}, PixiJS ${gc.pixi}`],
            ['Workload', gc.effects > 1 ? `${n(gc.runs)} runs, each playing ${n(gc.effects)} effects across ${n(gc.packs)} directions in total, with ${list(lang, gc.casts)} casts at once` : `${n(gc.runs)} runs, each playing one effect in ${n(gc.packs)} directions with ${list(lang, gc.casts)} casts at once`],
            ['Method', `${n(gc.frames)} frames per row at 60 FPS after warm-up, V8's sampling heap profiler, counting only the runtime's own code`],
            ['Range', `${best} to ${worst} B per frame, ${n(gc.zeroRows)} of ${n(gc.rows)} rows at zero`],
            ['Technique', 'Preallocated typed-array scratch buffers, reused every frame, and pools for playback records, sprites and filters'],
            ['Subsystem', `Hit-stop clock: ${n(hit.bytesPerFrame)} B per frame, measured in Node with --expose-gc`],
            [pv.name.en, `The store preview's code (VanKiemTramMa), ${list(lang, pg.casts)} casts at once, ${n(pg.frames)} frames: ${pg.pass ? `worst ${n(pg.worst, 3)} B per frame, under the gate` : `${n(pg.best, 3)} to ${n(pg.worst, 3)} B per frame, over the ${gate} B gate, not zero-GC yet`} (${pg.source}, ${day(lang, pg.date)})`],
            ['Date', day(lang, gc.date)],
          ],
          source: 'benchmarks/zero-gc.md', sourceHref: `${links.repo}/blob/main/benchmarks/zero-gc.md`,
        },
        {
          value: mib, unit: 'MiB / bake', label: 'Decoded-memory budget for atlases',
          summary: `At the last check, ${n(vram.under)} of ${n(vram.checked)} atlases were under it and ${n(vram.exceptions)} earlier bakes are recorded exceptions.`,
          rows: [
            ['Formula', 'Width × height × 4 bytes, summed over every RGBA8 page and pass'],
            ['Rule', `A new bake must stay under ${bytes} B before it is released`],
            ['Why', `Chosen for phones like the ${dev.device}`],
            ['Checked', day(lang, vram.date)],
          ],
          source: 'Release check in Isobaker (private)',
        },
      ],
      items: [
        {
          title: 'Frame pacing on a real phone', badge: { kind: 'device', label: deviceBadge },
          body: `Studio Seal gate: a ${n(dev.runSeconds)} s audio-master run on a physical ${dev.device} in ${dev.browser} with no frame interval of ${n(dev.spikeGateMs)} ms or more, and audio-visual drift under ${n(dev.driftGateMs)} ms. ${skills} passed on ${day(lang, latest.date)}. The first run, on ${day(lang, first.date)}, failed on isolated ${spikes} ms gaps, and each fix was replayed against the recorded device timings before the next run on the phone.`,
          rows: [['Device', `${dev.device}, ${dev.browser}`], ['OS', os], ['Passed', `${skills}, ${day(lang, latest.date)}`], ['Frame rate', `${n(latest.fps)} FPS held, no frame at or over ${n(dev.spikeGateMs)} ms`], ['First run', `${day(lang, first.date)}, failed`], ['Evidence', "Founder's report. The run's JSON file is not published yet."]],
          source: 'VFX Factory (private)',
        },
        {
          title: 'Audio sync and loudness', badge: { kind: 'lab', label: 'Measured' },
          body: `Sound and visuals are scheduled on the Web Audio clock (AudioContext time) with a ${n(audio.preRollMs)} ms pre-roll. Visuals are brought forward by the latency measured on the first A15 run (${n(dev.audioOffsetMs, 2)} ms median). ${audio.asset} ships at ${n(audio.targetLufs)} LUFS with true peak at or below ${peak.max} dBTP in all ${n(audio.formats.length)} formats, under the ${n(audio.peakGateDbtp)} dBTP gate.`,
          rows: [['Loudness', `${loud.min} to ${loud.max} LUFS`], ['True peak', `${peak.min} to ${peak.max} dBTP`], ['Formats', list(lang, audio.formats)]],
          source: 'VFX Factory (private)',
        },
        {
          title: 'Hybrid VFX architecture', badge: { kind: 'live', label: 'Shipped' },
          body: 'Procedural where motion has to react, baked where detail matters. GPU flowmap ribbons on rope meshes (triangle strips) draw fast trails from one small texture, and the runtime adds hit-stop, camera impulse and target flash on impact. Baked sprite atlases carry the detailed frames: impacts and climaxes.',
          rows: [['Procedural', 'Flowmap ribbons, hit-stop, camera impulse'], ['Baked', 'Sprite atlases in 8 directions'], ['Renderer', 'Ribbons on Pixi 8 WebGL, sprite fallback on Pixi 7 and WebGPU']],
          source: 'pixijs-skill-vfx (MIT)',
        },
      ],
      callout: { title: 'Not measured yet', body: 'The device gate for the other effects, allocation on WebKit (Safari exposes no sampling heap profiler to automation), GPU memory, display latency and a mid-range Android phone. These are on the roadmap, and nothing on this page claims them.' },
    },
    infrastructure: {
      kicker: 'Infrastructure', title: 'Infrastructure, cloud compute and ecosystem collaboration',
      intro: 'The production line runs today. Serving the community at scale needs GPU compute, and the open web is moving to WebGPU.',
      needs: [
        { title: 'GPU compute for the bake', body: 'Every prop is rendered headless in Blender Cycles: 8 directions × 4 passes, 32 renders per asset, on CPU today. On Google Cloud GPUs (Cloud Run with GPUs, or Compute Engine with T4, L4 or A100), each bake runs as a stateless container job. Whole collections then bake in parallel, and thousands of assets can be re-baked when a material rule changes. The same capacity runs the AI image-synthesis stage.' },
        { title: 'WebGPU on Chromium', body: 'The runtime renders through PixiJS on WebGL today. Pixi 8 already runs on WebGPU, where the flowmap ribbons fall back to sprites, and the factory kit has a WebGPU backend. Next: port the ribbon and dissolve shaders to WGSL, then run the zero-GC and frame-pacing gates on WebGPU in Chromium, desktop and Android.' },
        { title: 'Community impact', body: 'Everything released so far is free for independent game developers: the art under the Isobaker Asset License, the runtime under MIT. Many packs draw on Vietnamese towns, river life and martial-arts stories, named in Vietnamese and English, so local game makers can build on their own culture.' },
      ],
      deliverables: {
        title: 'What a compute grant would produce',
        items: [
          'Bake throughput and cost per asset for each GPU type, published with the method',
          'A parallel re-bake of every released collection under the current gates',
          'The WebGPU runtime path, with zero-GC and device results reported the same way as on this page',
          'New free collections, under the same licences',
        ],
      },
    },
    roadmap: {
      kicker: 'Roadmap', title: 'What comes next', next: 'Next', planned: 'Planned',
      note: 'A plan, not a promise. Order and timing depend on support.',
      items: [
        { title: 'Device gate for every effect', body: `Run the ${n(dev.runSeconds)} s gate on the ${dev.device} for the remaining effects, then on a mid-range Android phone, and publish the run files with the device, OS and method.` },
        { title: 'GPU bake on Google Cloud', body: 'Move the Cycles bake into containers on GPU instances, and measure throughput and cost per asset.' },
        { title: 'WebGPU runtime path', body: 'WGSL ports of the ribbon and dissolve shaders, held to the same zero-GC gate.' },
        { title: 'Grow the prop library', body: 'More Vietnamese settings and everyday objects, with written material guidelines so every pack keeps the same finish.' },
        { title: 'Public documentation', body: 'One documentation site for the pack formats, the runtime and how to use the assets in PixiJS and other engines.' },
      ],
    },
    about: {
      kicker: 'About',
      paragraphs: [
        `I founded ${studioName} to build 2.5D game infrastructure for the open web. I am its technical architect: I design the systems, set the performance budgets and run the gates. AI agents write the code and produce the assets, and nothing ships without passing the gates and my review.`,
        'I build for the web and phones first, and I publish numbers with their method. This page keeps lab results apart from device results, and what is measured apart from what is planned.',
      ],
      tools: 'Stack',
    },
    contact: {
      kicker: 'Contact', title: `Partner with ${studioName}`,
      body: "I'm looking for grants, cloud compute partners and collaborators to scale the production line and keep the libraries free. The studio also takes on custom asset packs and pipeline work for 2.5D games. Evaluation committees can request read-only access to the private repositories at this address.",
      copy: 'Copy', copied: 'Copied', copyLabel: 'Copy the email address', mail: 'Send an email', github: 'Public source',
    },
    footer: { tagline: `${studioName} · 2.5D game infrastructure for the open web.` },
  };
}

export const tools = ['Blender Cycles (headless)', 'PixiJS 7 + 8', 'TypeScript', 'WebGL · WebGPU', 'Web Audio API', 'V8 heap profiler', 'Node.js', 'Playwright', 'GitHub Actions', 'Cloudflare Pages + R2'];
