// The words on the profile, in English (/) and Vietnamese (/vi/). Both pages are built from this one file, so they always
// carry the same sections, links and numbers. Site copy uses no semicolons: write two sentences, or a colon.
// Numbers come in through `Facts` (src/facts.ts), never typed here.
import type { Facts } from './facts.ts';

export type Lang = 'en' | 'vi';

const num = (lang: Lang, n: number, digits = 0) =>
  n.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const day = (lang: Lang, iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return lang === 'vi' ? `${d}/${m}/${y}` : new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const list = (lang: Lang, items: (string | number)[]) =>
  items.length < 2 ? String(items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${lang === 'vi' ? 'và' : 'and'} ${items.at(-1)}`;

/** How a status reads: `live`, `dev` and `next` carry a coloured dot, `private` a lock. */
export type BadgeKind = 'live' | 'dev' | 'free' | 'mit' | 'private' | 'next' | 'planned';
export interface Badge { kind: BadgeKind; label: string }
export interface Fact { value: string; label: string }
export interface Project {
  name: string; host?: string; badges: Badge[]; body: string; facts: Fact[]; licence?: string; image?: { alt: string }; links: [string, string][];
  /** VFX: the engineering target, and where the measurement so far stands. */
  target?: { label: string; note: string };
  /** Isobaker: the stages of the bake, in order. */
  steps?: string[];
}
export interface Point { title: string; body: string }
export interface SplitRow { name: string; meta: string; badge: Badge; href?: string }
export interface Measure { value: string; unit: string; label: string; summary: string; rows: [string, string][]; source: string; sourceHref?: string }

export interface Copy {
  /** The maker's name as this language writes it: Lê Nhơn in Vietnamese, Le Nhon in English. */
  name: string;
  locale: string; title: string; description: string; ogAlt: string; skip: string; menu: string; home: string; primaryNav: string; footerNav: string;
  other: { label: string; name: string };
  nav: Record<'work' | 'impact' | 'evidence' | 'roadmap' | 'about' | 'contact', string>;
  hero: {
    pill: string; title: [string, string]; lede: string; primary: string; stats: Fact[]; note: string;
    split: { title: string; free: string; private: string; rows: SplitRow[]; privateRows: SplitRow[] };
  };
  work: { kicker: string; title: string; intro: string; freeGroup: string; privateGroup: string; props: Project; vfx: Project; baker: Project };
  impact: { kicker: string; title: string; points: Point[] };
  evidence: { kicker: string; title: string; intro: string; measures: Measure[]; callout: { title: string; body: string }; gates: string };
  roadmap: { kicker: string; title: string; note: string; next: string; planned: string; items: Point[] };
  about: { kicker: string; paragraphs: string[]; tools: string };
  contact: { kicker: string; title: string; body: string; copy: string; copied: string; copyLabel: string; mail: string; github: string };
  footer: { tagline: string };
}

export function copy(lang: Lang, f: Facts, links: { props: string; vfx: string; repo: string; npm: string; licence: string }): Copy {
  const n = (x: number, digits = 0) => num(lang, x, digits);
  const gc = f.gc, vram = f.vram, p = f.props;
  const mib = vram.budgetBytes / 1024 / 1024;
  const samples = `${n(p.models)}+`;
  const worst = n(gc.worst, 3);
  // The one wording of the Iso Props numbers: "45 packs, 308+ samples across 7 collections". The sample count is a floor (the catalogue grows).
  const propsLine = lang === 'vi' ? `${n(p.packs)} pack, ${samples} mẫu trong ${n(p.collections)} bộ sưu tập` : `${n(p.packs)} packs, ${samples} samples across ${n(p.collections)} collections`;
  if (lang === 'vi') return {
    locale: 'vi_VN',
    name: 'Lê Nhơn',
    title: 'Lê Nhơn · Đồ họa game 2.5D và công cụ',
    description: `Lê Nhơn làm đồ họa game 2.5D cho web và điện thoại cùng các công cụ AI. Asset isometric miễn phí (${propsLine}), ${n(f.vfx.effects)} hiệu ứng PixiJS theo giấy phép MIT, và quy trình nội bộ để bake và kiểm tra chúng.`,
    ogAlt: 'Lê Nhơn: Iso Props và VFX Store, đồ họa game 2.5D miễn phí',
    skip: 'Đến nội dung', menu: 'Mở menu', home: 'Trang chủ lenhon.dev', primaryNav: 'Điều hướng chính', footerNav: 'Chân trang',
    other: { label: 'English', name: 'Read in English' },
    nav: { work: 'Dự án', impact: 'Tác động', evidence: 'Benchmark', roadmap: 'Lộ trình', about: 'Giới thiệu', contact: 'Liên hệ' },
    hero: {
      pill: 'Đang tìm tài trợ và đối tác',
      title: ['Đồ họa game 2.5D,', 'và bộ công cụ để phát hành.'],
      lede: 'Tôi là Lê Nhơn. Tôi làm asset isometric và hiệu ứng thời gian thực cho game web và điện thoại, cùng quy trình bake, đóng gói và kiểm tra chúng. Tôi làm cùng các công cụ AI và tự duyệt từng bản phát hành. Asset và runtime đều miễn phí cho cộng đồng làm game.',
      primary: 'Xem dự án',
      stats: [
        { value: n(p.packs), label: `pack, ${samples} mẫu trong ${n(p.collections)} bộ sưu tập` },
        { value: n(f.vfx.effects), label: 'hiệu ứng MIT cho PixiJS 7 và 8' },
        { value: `${worst} B`, label: 'cấp phát mỗi khung hình, đo trong phòng lab' },
        { value: `${n(mib)} MiB`, label: 'ngân sách bộ nhớ giải nén mỗi bản bake' },
      ],
      note: `Số pack và hiệu ứng đọc từ danh mục đang phát hành khi build. Số cấp phát đo trên ${gc.browser} headless với SwiftShader WebGL, chưa phải trên điện thoại thật. Kiểm thử trên thiết bị thật nằm trong lộ trình.`,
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
          { name: 'Isobaker', meta: '8 hướng × 4 lớp · cổng bộ nhớ', badge: { kind: 'private', label: 'Riêng tư' } },
        ],
      },
    },
    work: {
      kicker: 'Dự án', title: 'Hai thư viện miễn phí, một quy trình riêng',
      intro: 'Asset và runtime miễn phí cho cộng đồng làm game, kể cả game thương mại. Isobaker, quy trình nội bộ của studio dùng để bake chúng, được giữ riêng.',
      freeGroup: 'Miễn phí cho người làm game', privateGroup: 'Công cụ nội bộ',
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
        body: 'Hiệu ứng kỹ năng cho game hành động 2.5D, từ quả cầu lửa đến sét đánh, được bake thành atlas sprite và chạy bằng một runtime nhỏ cho PixiJS. Mỗi hiệu ứng có thể thử theo tám hướng ngay trên trình duyệt trước khi tải về.',
        facts: [{ value: n(f.vfx.effects), label: 'hiệu ứng' }, { value: '8', label: 'hướng mỗi hiệu ứng' }, { value: '7 + 8', label: 'phiên bản PixiJS' }],
        target: { label: 'Mục tiêu: chạy zero-GC trên PixiJS 7 và 8', note: `Hiện đo được ${worst} B mỗi khung hình trên ${gc.browser} headless. Xem phần Benchmark.` },
        licence: 'MIT cho hiệu ứng và runtime. Hình nhân vật trong trang trình diễn không thuộc phạm vi MIT.',
        image: { alt: 'Hiệu ứng rồng lửa trong VFX Store, chụp từ bản xem trước PixiJS trực tiếp' },
        links: [['Mở vfx.lenhon.dev', links.vfx], ['GitHub', links.repo], ['npm', links.npm]],
      },
      baker: {
        name: 'Isobaker', badges: [{ kind: 'private', label: 'Công cụ nội bộ' }],
        body: 'Quy trình nội bộ độc quyền của studio, đứng sau Iso Props. Nó render cảnh Blender bằng một camera isometric cố định theo tám hướng nhìn, xuất các lớp albedo, bóng đổ, normal và độ sâu cho từng hướng, đóng gói thành atlas và kiểm tra mỗi bản bake theo ngân sách bộ nhớ trước khi phát hành. Mã nguồn không công khai.',
        steps: ['Cảnh Blender', '8 hướng nhìn', 'Albedo, bóng, normal, độ sâu', 'Đóng gói atlas', `Cổng ${n(mib)} MiB`],
        facts: [{ value: '8', label: 'hướng nhìn' }, { value: '4', label: 'lớp mỗi hướng' }, { value: `${n(mib)} MiB`, label: 'ngân sách mỗi bản bake' }],
        links: [],
      },
    },
    impact: {
      kicker: 'Tác động', title: 'Vì sao công việc này có ý nghĩa',
      points: [
        { title: 'Giảm chi phí để bắt đầu làm game', body: 'Asset miễn phí, sẵn sàng dùng thật giúp sinh viên và studio nhỏ phát hành game trên trình duyệt hay điện thoại mà không phải mua hay tự vẽ từng asset.' },
        { title: 'Làm cho điện thoại', body: `Atlas mới phải nằm trong ngân sách ${n(mib)} MiB bộ nhớ giải nén, chọn cho những máy như iPhone 13 mini, còn runtime hiệu ứng nhắm tới việc gần như không cấp phát bộ nhớ khi chạy.` },
        { title: 'Bối cảnh Việt Nam', body: 'Nhiều pack lấy cảm hứng từ phố thị, đời sống sông nước và truyện võ hiệp Việt Nam, có tên tiếng Việt và tiếng Anh, giúp người làm game Việt có bối cảnh từ chính văn hóa của mình.' },
        { title: 'Mở ở nơi có ích', body: 'Hiệu ứng và runtime theo giấy phép MIT, có tài liệu định dạng pack và một skill cho trợ lý lập trình AI, để người khác đọc, dùng lại và phát triển tiếp.' },
      ],
    },
    evidence: {
      kicker: 'Benchmark', title: 'Có số, có cách đo',
      intro: 'Mỗi con số đều ghi rõ môi trường và phương pháp. Đây là số đo trong phòng lab, chưa phải trên điện thoại thật.',
      measures: [
        {
          value: worst, unit: 'B / khung hình', label: 'Cấp phát bộ nhớ của runtime khi hiệu ứng chạy',
          summary: `Lần đo cao nhất trong ${n(gc.rows)} lần, dưới ngưỡng ${n(gc.gate, 1)} B mỗi khung hình. Cả ${n(gc.rows)} lần đều đạt.`,
          rows: [
            ['Môi trường', `${gc.browser} headless, SwiftShader WebGL`],
            ['Phần mềm', `Runtime ${gc.runtime}, PixiJS ${gc.pixi}`],
            ['Khối lượng', `${n(gc.runs)} lượt, mỗi lượt một hiệu ứng theo ${n(gc.packs)} hướng, ${list(lang, gc.casts)} lần cast cùng lúc`],
            ['Phương pháp', `${n(gc.frames)} khung hình mỗi lần đo ở 60 FPS sau khi khởi động, V8 sampling heap profiler, chỉ tính mã của runtime`],
            ['Ngày đo', day(lang, gc.date)],
          ],
          source: 'benchmarks/zero-gc.md', sourceHref: `${links.repo}/blob/main/benchmarks/zero-gc.md`,
        },
        {
          value: n(mib), unit: 'MiB / bản bake', label: 'Ngân sách bộ nhớ giải nén cho atlas prop',
          summary: `Lần kiểm tra gần nhất: ${n(vram.under)} trên ${n(vram.checked)} atlas nằm dưới ngân sách, ${n(vram.exceptions)} bản bake trước đó là ngoại lệ đã ghi nhận.`,
          rows: [
            ['Công thức', 'Rộng × cao × 4 byte, cộng mọi trang và lớp RGBA8'],
            ['Quy tắc', 'Bản bake mới phải nằm dưới ngân sách trước khi phát hành'],
            ['Dữ liệu', 'Atlas đã phát hành, tính lại ở mỗi lần phát hành'],
            ['Ngày kiểm tra', day(lang, vram.date)],
          ],
          source: 'Kiểm tra khi phát hành trong Isobaker (riêng tư)',
        },
      ],
      callout: { title: 'Kiểm thử trên thiết bị thật là bước tiếp theo', body: 'Chưa có số nào đo trên điện thoại thật. Chạy trên iPhone 13 mini (A15) và một máy Android tầm trung là việc đầu tiên trong lộ trình.' },
      gates: 'Mỗi lần đẩy mã đều chạy bộ test, và mỗi lần phát hành Iso Props đều chạy bước kiểm tra bộ nhớ. Mỗi trang được build rồi mở trong trình duyệt trước khi lên production.',
    },
    roadmap: {
      kicker: 'Lộ trình', title: 'Việc tiếp theo', next: 'Tiếp theo', planned: 'Dự kiến',
      note: 'Đây là kế hoạch, chưa phải cam kết. Thứ tự và thời gian tùy vào nguồn hỗ trợ.',
      items: [
        { title: 'Kiểm thử trên thiết bị thật', body: 'Chạy hiệu ứng và cảnh prop trên iPhone 13 mini (A15) và một máy Android tầm trung, rồi công bố thời gian khung hình và bộ nhớ kèm thiết bị, hệ điều hành và cách đo.' },
        { title: 'Mở rộng thư viện prop', body: 'Thêm bối cảnh và đồ vật đời thường Việt Nam, kèm hướng dẫn chất liệu bằng văn bản để mọi pack giữ cùng chất lượng.' },
        { title: 'Tài liệu công khai', body: 'Một trang tài liệu chung cho định dạng pack, runtime và cách dùng asset trong PixiJS và engine khác.' },
        { title: 'Bộ sưu tập trả phí', body: 'Sau này có thêm bộ hiệu ứng trả phí để thư viện miễn phí tiếp tục phát triển. Những gì đang miễn phí giữ nguyên giấy phép.' },
      ],
    },
    about: {
      kicker: 'Giới thiệu',
      paragraphs: [
        'Tôi làm độc lập, và tôi làm cùng AI. Các công cụ AI đảm nhận nhiều phần viết code và sản xuất. Tôi đặt hướng đi và tiêu chuẩn chất lượng, xem lại kết quả và quyết định cái gì được phát hành, trên cả con đường của một asset game: cảnh Blender, bake và đóng gói, runtime TypeScript và PixiJS, kiểm tra tự động, và các trang web phát hành nó.',
        'Tôi ưu tiên web và điện thoại. Tôi chọn công bố một con số nhỏ hơn kèm cách đo, hơn là một con số lớn không ai kiểm lại được. Nói rõ sản phẩm được làm ra thế nào, kể cả phần dùng AI, cũng theo nguyên tắc đó.',
      ],
      tools: 'Công cụ',
    },
    contact: {
      kicker: 'Liên hệ', title: 'Hợp tác hoặc hỗ trợ các thư viện',
      body: 'Tôi đang tìm tài trợ, đối tác và cộng sự để giữ hai thư viện miễn phí và tiếp tục mở rộng chúng. Tôi cũng nhận làm pack asset riêng và xây quy trình cho game 2.5D.',
      copy: 'Sao chép', copied: 'Đã sao chép', copyLabel: 'Sao chép địa chỉ email', mail: 'Gửi email', github: 'Mã nguồn công khai',
    },
    footer: { tagline: 'Đồ họa game 2.5D cho web và điện thoại.' },
  };
  return {
    locale: 'en_US',
    name: 'Le Nhon',
    title: 'Le Nhon · 2.5D game art and tools',
    description: `Le Nhon makes 2.5D game art for web and mobile, working with AI tools. Free isometric art (${propsLine}), ${n(f.vfx.effects)} MIT-licensed PixiJS effects, and the in-house pipeline that bakes and tests them.`,
    ogAlt: 'Le Nhon: Iso Props and the VFX Store, free 2.5D game art',
    skip: 'Skip to content', menu: 'Open menu', home: 'lenhon.dev home', primaryNav: 'Primary', footerNav: 'Footer',
    other: { label: 'Tiếng Việt', name: 'Đọc bằng tiếng Việt' },
    nav: { work: 'Projects', impact: 'Impact', evidence: 'Benchmarks', roadmap: 'Roadmap', about: 'About', contact: 'Contact' },
    hero: {
      pill: 'Open to grants and partnerships',
      title: ['2.5D game art,', 'and the tools that ship it.'],
      lede: "I'm Le Nhon. I make isometric assets and real-time effects for web and mobile games, and the pipeline that bakes, packs and tests them. I build with AI tools and review every release myself. The assets and the runtime are free for the game dev community.",
      primary: 'See the work',
      stats: [
        { value: n(p.packs), label: `packs, ${samples} samples across ${n(p.collections)} collections` },
        { value: n(f.vfx.effects), label: 'MIT effects for PixiJS 7 and 8' },
        { value: `${worst} B`, label: 'allocated per frame, lab measurement' },
        { value: `${n(mib)} MiB`, label: 'decoded-memory budget per bake' },
      ],
      note: `Pack and effect counts are read from the live catalogues at build time. The allocation figure was measured in headless ${gc.browser} with SwiftShader WebGL, not on a real phone. Real-device testing is on the roadmap.`,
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
          { name: 'Isobaker', meta: '8 views × 4 passes · memory gate', badge: { kind: 'private', label: 'Private' } },
        ],
      },
    },
    work: {
      kicker: 'Projects', title: 'Two free libraries, one private pipeline',
      intro: "The assets and the runtime are free for the game dev community, commercial games included. Isobaker, the studio's in-house pipeline that bakes them, stays private.",
      freeGroup: 'Free for game developers', privateGroup: 'Private tooling',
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
        body: 'Skill effects for 2.5D action games, from fireballs to lightning strikes, baked to sprite atlases and played by a small runtime for PixiJS. Every effect can be cast in eight directions in the browser before it is downloaded.',
        facts: [{ value: n(f.vfx.effects), label: 'effects' }, { value: '8', label: 'directions each' }, { value: '7 + 8', label: 'PixiJS versions' }],
        target: { label: 'Target: zero-GC execution on PixiJS 7 and 8', note: `So far ${worst} B per frame in headless ${gc.browser}. See Benchmarks.` },
        licence: 'MIT for the effects and the runtime. The character artwork in the showcase is not part of the MIT grant.',
        image: { alt: 'A fire dragon effect from the VFX Store, captured from the live PixiJS preview' },
        links: [['Visit vfx.lenhon.dev', links.vfx], ['GitHub', links.repo], ['npm', links.npm]],
      },
      baker: {
        name: 'Isobaker', badges: [{ kind: 'private', label: 'Private tooling' }],
        body: "The studio's proprietary, in-house pipeline behind Iso Props. It renders Blender scenes on a fixed isometric camera in eight view directions, writes albedo, shadow, normal and depth passes for each, packs them into atlases and checks every bake against a memory budget before release. The source is not public.",
        steps: ['Blender scene', '8 view directions', 'Albedo, shadow, normal, depth', 'Atlas packing', `${n(mib)} MiB gate`],
        facts: [{ value: '8', label: 'view directions' }, { value: '4', label: 'passes per view' }, { value: `${n(mib)} MiB`, label: 'budget per bake' }],
        links: [],
      },
    },
    impact: {
      kicker: 'Impact', title: 'Why this work matters',
      points: [
        { title: 'A lower cost to start a game', body: 'Free, production-ready art lets students and small studios ship a browser or mobile game without buying or drawing every asset.' },
        { title: 'Made for phones', body: `New atlases must fit a ${n(mib)} MiB decoded-memory budget chosen for phones like the iPhone 13 mini, and the effects runtime targets allocating almost nothing while it plays.` },
        { title: 'Vietnamese settings', body: 'Many packs draw on Vietnamese towns, river life and martial-arts stories, named in Vietnamese and English, giving Vietnamese game makers settings from their own culture.' },
        { title: 'Open where it helps', body: 'The effects and their runtime are MIT, with a documented pack format and an agent skill for AI coding assistants, so others can read, reuse and build on them.' },
      ],
    },
    evidence: {
      kicker: 'Benchmarks', title: 'Measured, with the method',
      intro: 'Every number states its environment and method. These are lab measurements, not phone measurements.',
      measures: [
        {
          value: worst, unit: 'B / frame', label: 'Runtime allocation while effects play',
          summary: `Highest of ${n(gc.rows)} rows, under the ${n(gc.gate, 1)} B per frame gate. All ${n(gc.rows)} rows pass.`,
          rows: [
            ['Environment', `Headless ${gc.browser}, SwiftShader WebGL`],
            ['Stack', `Runtime ${gc.runtime}, PixiJS ${gc.pixi}`],
            ['Workload', `${n(gc.runs)} runs, each playing one effect in ${n(gc.packs)} directions with ${list(lang, gc.casts)} casts at once`],
            ['Method', `${n(gc.frames)} frames per row at 60 FPS after warm-up, V8's sampling heap profiler, counting only the runtime's own code`],
            ['Date', day(lang, gc.date)],
          ],
          source: 'benchmarks/zero-gc.md', sourceHref: `${links.repo}/blob/main/benchmarks/zero-gc.md`,
        },
        {
          value: n(mib), unit: 'MiB / bake', label: 'Decoded-memory budget for prop atlases',
          summary: `At the last check, ${n(vram.under)} of ${n(vram.checked)} atlases were under it and ${n(vram.exceptions)} earlier bakes are recorded exceptions.`,
          rows: [
            ['Formula', 'Width × height × 4 bytes, summed over every RGBA8 page and pass'],
            ['Rule', 'A new bake must stay under the budget before it is released'],
            ['Data', 'The shipped atlases, recomputed on every release'],
            ['Checked', day(lang, vram.date)],
          ],
          source: 'Release check in Isobaker (private)',
        },
      ],
      callout: { title: 'Real-device testing is next', body: 'None of these numbers comes from a real phone yet. Runs on an iPhone 13 mini (A15) and a mid-range Android phone are the first item on the roadmap.' },
      gates: 'Every push runs the test suite, and every Iso Props release runs the memory check. Each site is built and opened in a browser before it goes live.',
    },
    roadmap: {
      kicker: 'Roadmap', title: 'What comes next', next: 'Next', planned: 'Planned',
      note: 'A plan, not a promise. Order and timing depend on support.',
      items: [
        { title: 'Real-device testing', body: 'Run the effects and prop scenes on an iPhone 13 mini (A15) and a mid-range Android phone, and publish frame time and memory with the device, OS and method.' },
        { title: 'Grow the prop library', body: 'More Vietnamese settings and everyday objects, with written material guidelines so every pack keeps the same finish.' },
        { title: 'Public documentation', body: 'One documentation site for the pack formats, the runtime and how to use the assets in PixiJS and other engines.' },
        { title: 'Premium collections', body: 'Paid effect collections later, so the free libraries can keep growing. What is free today keeps its licence.' },
      ],
    },
    about: {
      kicker: 'About',
      paragraphs: [
        "I work independently, and I build with AI. AI tools do much of the coding and production. I set the direction and the quality bar, review the results and decide what ships, across the whole path of a game asset: Blender scenes, baking and packing, runtime code in TypeScript and PixiJS, automated checks, and the websites that deliver it.",
        'I build for the web and for phones first. I would rather publish a smaller number with its method than a bigger one nobody can check. Saying how the work is made, AI included, follows the same rule.',
      ],
      tools: 'Tools',
    },
    contact: {
      kicker: 'Contact', title: 'Work with me, or support the libraries',
      body: "I'm looking for grants, partners and collaborators to keep both libraries free and to grow them. I also take on custom asset packs and pipeline work for 2.5D games.",
      copy: 'Copy', copied: 'Copied', copyLabel: 'Copy the email address', mail: 'Send an email', github: 'Public source',
    },
    footer: { tagline: '2.5D game art for web and mobile.' },
  };
}

export const tools = ['Blender', 'PixiJS 7 + 8', 'TypeScript', 'Node.js', 'WebP atlases', 'Playwright', 'GitHub Actions', 'Cloudflare Pages + R2'];
