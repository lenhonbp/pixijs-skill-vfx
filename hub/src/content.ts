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

export interface Fact { value: string; label: string }
export interface Project { name: string; host?: string; badges: string[]; body: string; facts: Fact[]; licence?: string; image?: { alt: string }; links: [string, string][] }
export interface Point { title: string; body: string }
export interface Measure { value: string; unit: string; label: string; detail: string; source: string; sourceHref?: string }

export interface Copy {
  locale: string; title: string; description: string; ogAlt: string; skip: string; menu: string; home: string; other: { label: string; name: string };
  nav: Record<'work' | 'impact' | 'evidence' | 'roadmap' | 'about' | 'contact', string>;
  hero: { kicker: string; title: string; lede: string; primary: string; facts: Fact[]; factsNote: string };
  work: { kicker: string; title: string; intro: string; props: Project; vfx: Project; baker: Project };
  impact: { kicker: string; title: string; points: Point[] };
  evidence: { kicker: string; title: string; intro: string; measures: Measure[]; gates: string };
  roadmap: { kicker: string; title: string; note: string; status: string; items: Point[] };
  about: { kicker: string; paragraphs: string[]; tools: string };
  contact: { kicker: string; title: string; body: string; copy: string; copied: string; github: string };
  footer: { replay: string };
}

export function copy(lang: Lang, f: Facts, links: { props: string; vfx: string; repo: string; npm: string; licence: string }): Copy {
  const n = (x: number, digits = 0) => num(lang, x, digits);
  const gc = f.gc, vram = f.vram;
  const mib = vram.budgetBytes / 1024 / 1024;
  if (lang === 'vi') return {
    locale: 'vi_VN',
    title: 'Le Nhon · Technical Artist và kỹ sư đồ họa',
    description: `Le Nhon làm đồ họa game 2.5D cho web và điện thoại: ${n(f.props.packs)} pack prop isometric miễn phí, ${n(f.vfx.effects)} hiệu ứng PixiJS theo giấy phép MIT, và bộ công cụ để bake, kiểm tra và phát hành chúng.`,
    ogAlt: 'Le Nhon, Technical Artist và kỹ sư đồ họa: Iso Props và VFX Store',
    skip: 'Đến nội dung', menu: 'Mở menu', home: 'Trang chủ lenhon.dev',
    other: { label: 'English', name: 'Read in English' },
    nav: { work: 'Dự án', impact: 'Tác động', evidence: 'Số liệu', roadmap: 'Lộ trình', about: 'Giới thiệu', contact: 'Liên hệ' },
    hero: {
      kicker: 'Technical Artist và kỹ sư đồ họa',
      title: 'Đồ họa game 2.5D và bộ công cụ để phát hành, cho game web và điện thoại',
      lede: 'Tôi là Le Nhon. Tôi làm asset game isometric và hiệu ứng hình ảnh từ đầu đến cuối: dựng hình và bake trong Blender, đóng gói và kiểm tra bằng công cụ tự viết, rồi phát hành miễn phí cho những nhóm làm game trên trình duyệt và điện thoại.',
      primary: 'Xem các dự án',
      facts: [
        { value: n(f.props.packs), label: `pack prop miễn phí, ${n(f.props.models)} mẫu` },
        { value: n(f.vfx.effects), label: 'hiệu ứng theo giấy phép MIT' },
        { value: `< ${n(gc.gate, 1)} B`, label: 'cấp phát bộ nhớ của runtime mỗi khung hình' },
      ],
      factsNote: `Số pack và hiệu ứng lấy từ danh mục đang phát hành. Số đo bộ nhớ: ${gc.browser} headless, xem phần Số liệu.`,
    },
    work: {
      kicker: 'Dự án', title: 'Hai thư viện công khai, một quy trình riêng',
      intro: 'Cả hai thư viện đều đang hoạt động và được dùng miễn phí trong game thương mại. Chúng dùng chung công cụ và cùng một chuẩn kiểm tra.',
      props: {
        name: 'Iso Props', host: 'props.lenhon.dev', badges: ['Đang hoạt động', 'Miễn phí'],
        body: 'Thư viện prop và công trình isometric cho game 2.5D, phần lớn lấy cảm hứng từ bối cảnh Việt Nam: phố buôn cổ, bến sông, đình chùa và môn phái võ hiệp. Mỗi mẫu được bake từ Blender theo tám hướng nhìn và phát hành dưới dạng atlas WebP kèm JSON, dùng được với PixiJS hay engine khác. Studio trên trình duyệt cho phép xếp bản đồ từ các pack rồi xuất ra.',
        facts: [{ value: n(f.props.packs), label: 'pack' }, { value: n(f.props.models), label: 'mẫu' }, { value: n(f.props.collections), label: 'bộ sưu tập' }],
        licence: 'Isobaker Asset License v1.0. Miễn phí cho game cá nhân và thương mại, không bắt buộc ghi công. Không phải mã nguồn mở: không được bán lại hay chia sẻ lại file asset.',
        image: { alt: 'Một góc phố cổ isometric trong Iso Props: nhà mái ngói, sân trong và vườn cây trên nền lát đá' },
        links: [['Mở props.lenhon.dev', links.props], ['Đọc giấy phép', links.licence]],
      },
      vfx: {
        name: 'VFX Store', host: 'vfx.lenhon.dev', badges: ['Đang hoạt động', 'Miễn phí', 'MIT'],
        body: 'Hiệu ứng kỹ năng cho game hành động 2.5D, từ quả cầu lửa đến sét đánh, được bake thành atlas sprite và chạy bằng một runtime nhỏ cho PixiJS 7 và 8. Mỗi hiệu ứng có thể thử theo tám hướng ngay trên trình duyệt trước khi tải về.',
        facts: [{ value: n(f.vfx.effects), label: 'hiệu ứng' }, { value: '8', label: 'hướng mỗi hiệu ứng' }, { value: '7 + 8', label: 'phiên bản PixiJS' }],
        licence: 'MIT cho hiệu ứng và runtime. Hình nhân vật trong trang trình diễn không thuộc phạm vi MIT.',
        image: { alt: 'Hiệu ứng rồng lửa trong VFX Store, chụp từ bản xem trước PixiJS trực tiếp' },
        links: [['Mở vfx.lenhon.dev', links.vfx], ['Mã nguồn trên GitHub', links.repo], ['Runtime trên npm', links.npm]],
      },
      baker: {
        name: 'Isobaker', badges: ['Riêng tư'],
        body: 'Quy trình đứng sau Iso Props. Nó render cảnh Blender bằng một camera isometric cố định theo tám hướng nhìn, xuất các lớp albedo, bóng đổ, normal và độ sâu cho từng hướng, đóng gói thành atlas và kiểm tra mỗi bản bake mới theo ngân sách bộ nhớ trước khi phát hành. Mã nguồn hiện để riêng tư.',
        facts: [{ value: '8', label: 'hướng nhìn' }, { value: '4', label: 'lớp mỗi hướng' }, { value: `${n(mib)} MiB`, label: 'ngân sách mỗi bản bake' }],
        links: [],
      },
    },
    impact: {
      kicker: 'Tác động', title: 'Vì sao công việc này có ý nghĩa',
      points: [
        { title: 'Giảm chi phí để bắt đầu làm game', body: 'Asset miễn phí, sẵn sàng dùng thật giúp sinh viên và studio nhỏ phát hành game trên trình duyệt hay điện thoại mà không phải mua hay tự vẽ từng asset.' },
        { title: 'Làm cho điện thoại', body: `Atlas mới phải nằm trong ngân sách ${n(mib)} MiB bộ nhớ giải nén, chọn cho những máy như iPhone 13 mini, còn runtime hiệu ứng được kiểm tra để gần như không cấp phát bộ nhớ khi chạy. Cả hai được kiểm tra trên trình duyệt trước khi game đến điện thoại.` },
        { title: 'Bối cảnh Việt Nam', body: 'Nhiều pack lấy cảm hứng từ phố thị, đời sống sông nước và truyện võ hiệp Việt Nam, có tên tiếng Việt và tiếng Anh, giúp người làm game Việt có bối cảnh từ chính văn hóa của mình.' },
        { title: 'Mở ở nơi có ích', body: 'Hiệu ứng và runtime theo giấy phép MIT, có tài liệu định dạng pack và một skill cho trợ lý lập trình AI, để người khác đọc, dùng lại và phát triển tiếp.' },
      ],
    },
    evidence: {
      kicker: 'Số liệu', title: 'Có số, có cách đo',
      intro: 'Mỗi con số ở đây đều ghi rõ cách đo. Chưa có số nào đo trên điện thoại thật: đó là việc đầu tiên trong lộ trình.',
      measures: [
        {
          value: `< ${n(gc.gate, 1)} B`, unit: 'mỗi khung hình', label: 'Cấp phát bộ nhớ của runtime khi hiệu ứng chạy',
          detail: `Lần đo cao nhất trong ${n(gc.rows)} lần: ${n(gc.worst, 3)} B mỗi khung hình. ${n(gc.runs)} lượt, mỗi lượt chạy một hiệu ứng theo ${n(gc.packs)} hướng với ${list(lang, gc.casts)} lần cast cùng lúc. Mỗi lần đo ${n(gc.frames)} khung hình ở 60 FPS sau khi khởi động, bằng V8 sampling heap profiler, chỉ tính mã của runtime. ${gc.browser} headless, SwiftShader WebGL, runtime ${gc.runtime}, ngày ${day(lang, gc.date)}.`,
          source: 'benchmarks/zero-gc.md', sourceHref: `${links.repo}/blob/main/benchmarks/zero-gc.md`,
        },
        {
          value: `${n(mib)} MiB`, unit: 'mỗi bản bake', label: 'Ngân sách bộ nhớ giải nén cho atlas prop',
          detail: `Rộng × cao × 4 byte, cộng mọi trang và lớp RGBA8, tính từ atlas phát hành ở mỗi lần phát hành. Bản bake mới phải nằm dưới mức này. Lần kiểm tra ngày ${day(lang, vram.date)}: ${n(vram.under)} trên ${n(vram.checked)} atlas nằm dưới, ${n(vram.exceptions)} bản bake trước đó là ngoại lệ đã ghi nhận.`,
          source: 'Kiểm tra khi phát hành trong Isobaker (riêng tư)',
        },
      ],
      gates: 'Mỗi lần đẩy mã đều chạy bộ test, và mỗi lần phát hành Iso Props đều chạy bước kiểm tra bộ nhớ. Mỗi trang được build rồi mở trong trình duyệt trước khi lên production.',
    },
    roadmap: {
      kicker: 'Lộ trình', title: 'Việc tiếp theo', status: 'Dự kiến',
      note: 'Đây là kế hoạch, chưa phải cam kết. Thứ tự và thời gian tùy vào nguồn hỗ trợ.',
      items: [
        { title: 'Đo trên điện thoại thật', body: 'Chạy hiệu ứng và cảnh prop trên iPhone 13 mini (A15) và một máy Android tầm trung, rồi công bố thời gian khung hình và bộ nhớ kèm thiết bị, hệ điều hành và cách đo.' },
        { title: 'Mở rộng thư viện prop', body: 'Thêm bối cảnh và đồ vật đời thường Việt Nam, kèm hướng dẫn chất liệu bằng văn bản để mọi pack giữ cùng chất lượng.' },
        { title: 'Tài liệu công khai', body: 'Một trang tài liệu chung cho định dạng pack, runtime và cách dùng asset trong PixiJS và engine khác.' },
        { title: 'Bộ sưu tập trả phí', body: 'Sau này có thêm bộ hiệu ứng trả phí để thư viện miễn phí tiếp tục phát triển. Những gì đang miễn phí giữ nguyên giấy phép.' },
      ],
    },
    about: {
      kicker: 'Giới thiệu',
      paragraphs: [
        'Tôi là technical artist và kỹ sư đồ họa. Tôi làm trọn con đường của một asset game: dựng hình và ánh sáng trong Blender, bake và đóng gói, viết runtime bằng TypeScript và PixiJS, kiểm tra tự động, và cả trang web phát hành nó.',
        'Tôi ưu tiên web và điện thoại. Tôi chọn công bố một con số nhỏ hơn kèm cách đo, hơn là một con số lớn không ai kiểm lại được.',
      ],
      tools: 'Công cụ',
    },
    contact: {
      kicker: 'Hỗ trợ và liên hệ', title: 'Hợp tác hoặc hỗ trợ các thư viện',
      body: 'Tôi đang tìm tài trợ, đối tác và cộng sự để giữ hai thư viện miễn phí và tiếp tục mở rộng chúng. Tôi cũng nhận làm pack asset riêng và xây quy trình cho game 2.5D.',
      copy: 'Sao chép', copied: 'Đã sao chép', github: 'Mã nguồn công khai',
    },
    footer: { replay: 'Xem lại lời chào' },
  };
  return {
    locale: 'en_US',
    title: 'Le Nhon · Technical Artist & Graphics Engineer',
    description: `Le Nhon makes 2.5D game art for web and mobile: ${n(f.props.packs)} free isometric prop packs, ${n(f.vfx.effects)} MIT-licensed PixiJS effects, and the tools that bake, test and ship them.`,
    ogAlt: 'Le Nhon, Technical Artist & Graphics Engineer: Iso Props and the VFX Store',
    skip: 'Skip to content', menu: 'Open menu', home: 'lenhon.dev home',
    other: { label: 'Tiếng Việt', name: 'Đọc bằng tiếng Việt' },
    nav: { work: 'Projects', impact: 'Impact', evidence: 'Evidence', roadmap: 'Roadmap', about: 'About', contact: 'Contact' },
    hero: {
      kicker: 'Technical Artist & Graphics Engineer',
      title: '2.5D game art, and the tools that ship it, for web and mobile games',
      lede: "I'm Le Nhon. I make isometric game assets and visual effects from start to finish: modelling and baking in Blender, packing and testing with my own tools, and publishing them free for teams that build browser and mobile games.",
      primary: 'See the projects',
      facts: [
        { value: n(f.props.packs), label: `free prop packs, ${n(f.props.models)} models` },
        { value: n(f.vfx.effects), label: 'MIT-licensed effects' },
        { value: `< ${n(gc.gate, 1)} B`, label: 'runtime allocation per frame' },
      ],
      factsNote: `Pack and effect counts come from the live catalogues. Allocation measured in headless ${gc.browser}, see Evidence.`,
    },
    work: {
      kicker: 'Projects', title: 'Two public libraries, one private pipeline',
      intro: 'Both libraries are live and free to use in commercial games. They are built with the same tools and held to the same checks.',
      props: {
        name: 'Iso Props', host: 'props.lenhon.dev', badges: ['Live', 'Free'],
        body: 'A library of isometric props and buildings for 2.5D games, much of it drawn from Vietnamese settings: old trading streets, river docks, temples and martial-arts sects. Each model is baked from Blender in eight view directions and ships as WebP atlases with JSON, ready for PixiJS or any other engine. A browser Studio lets anyone lay out a map from the packs and export it.',
        facts: [{ value: n(f.props.packs), label: 'packs' }, { value: n(f.props.models), label: 'models' }, { value: n(f.props.collections), label: 'collections' }],
        licence: 'Isobaker Asset License v1.0. Free for personal and commercial games, no credit required. Not open source: the files may not be resold or re-shared as assets.',
        image: { alt: 'An isometric old-town street from Iso Props: tiled houses, a courtyard and a garden on a stone-paved square' },
        links: [['Visit props.lenhon.dev', links.props], ['Read the licence', links.licence]],
      },
      vfx: {
        name: 'VFX Store', host: 'vfx.lenhon.dev', badges: ['Live', 'Free', 'MIT'],
        body: 'Skill effects for 2.5D action games, from fireballs to lightning strikes, baked to sprite atlases and played by a small runtime for PixiJS 7 and 8. Every effect can be cast in eight directions in the browser before it is downloaded.',
        facts: [{ value: n(f.vfx.effects), label: 'effects' }, { value: '8', label: 'directions each' }, { value: '7 + 8', label: 'PixiJS versions' }],
        licence: 'MIT for the effects and the runtime. The character artwork in the showcase is not part of the MIT grant.',
        image: { alt: 'A fire dragon effect from the VFX Store, captured from the live PixiJS preview' },
        links: [['Visit vfx.lenhon.dev', links.vfx], ['Source on GitHub', links.repo], ['Runtime on npm', links.npm]],
      },
      baker: {
        name: 'Isobaker', badges: ['Private'],
        body: 'The pipeline behind Iso Props. It renders Blender scenes on a fixed isometric camera in eight view directions, writes albedo, shadow, normal and depth passes for each, packs them into atlases and checks every new bake against a memory budget before release. The source is private for now.',
        facts: [{ value: '8', label: 'view directions' }, { value: '4', label: 'passes per view' }, { value: `${n(mib)} MiB`, label: 'budget per bake' }],
        links: [],
      },
    },
    impact: {
      kicker: 'Impact', title: 'Why this work matters',
      points: [
        { title: 'A lower cost to start a game', body: 'Free, production-ready art lets students and small studios ship a browser or mobile game without buying or drawing every asset.' },
        { title: 'Made for phones', body: `New atlases must fit a ${n(mib)} MiB decoded-memory budget chosen for phones like the iPhone 13 mini, and the effects runtime is tested to allocate almost nothing while it plays. Both are checked in the browser before a game reaches a phone.` },
        { title: 'Vietnamese settings', body: 'Many packs draw on Vietnamese towns, river life and martial-arts stories, named in Vietnamese and English, giving Vietnamese game makers settings from their own culture.' },
        { title: 'Open where it helps', body: 'The effects and their runtime are MIT, with a documented pack format and an agent skill for AI coding assistants, so others can read, reuse and build on them.' },
      ],
    },
    evidence: {
      kicker: 'Evidence', title: 'Measured, with the method',
      intro: 'Every number here says how it was measured. None of them is a phone measurement yet: that is the first item on the roadmap.',
      measures: [
        {
          value: `< ${n(gc.gate, 1)} B`, unit: 'per frame', label: 'Runtime allocation while effects play',
          detail: `Highest of ${n(gc.rows)} rows: ${n(gc.worst, 3)} B per frame. ${n(gc.runs)} runs, each playing one effect in ${n(gc.packs)} directions with ${list(lang, gc.casts)} casts at once. Each row measures ${n(gc.frames)} frames at 60 FPS after warm-up with V8's sampling heap profiler, counting only the runtime's own code. Headless ${gc.browser}, SwiftShader WebGL, runtime ${gc.runtime}, ${day(lang, gc.date)}.`,
          source: 'benchmarks/zero-gc.md', sourceHref: `${links.repo}/blob/main/benchmarks/zero-gc.md`,
        },
        {
          value: `${n(mib)} MiB`, unit: 'per bake', label: 'Decoded-memory budget for prop atlases',
          detail: `Width × height × 4 bytes, summed over every RGBA8 page and pass, computed from the shipped atlases on each release. New bakes must stay under it. At the check on ${day(lang, vram.date)}, ${n(vram.under)} of ${n(vram.checked)} atlases were under it and ${n(vram.exceptions)} earlier bakes are recorded exceptions.`,
          source: 'Release check in Isobaker (private)',
        },
      ],
      gates: 'Every push runs the test suite, and every Iso Props release runs the memory check. Each site is built and opened in a browser before it goes live.',
    },
    roadmap: {
      kicker: 'Roadmap', title: 'What comes next', status: 'Planned',
      note: 'A plan, not a promise. Order and timing depend on support.',
      items: [
        { title: 'Measure on real phones', body: 'Run the effects and prop scenes on an iPhone 13 mini (A15) and a mid-range Android phone, and publish frame time and memory with the device, OS and method.' },
        { title: 'Grow the prop library', body: 'More Vietnamese settings and everyday objects, with written material guidelines so every pack keeps the same finish.' },
        { title: 'Public documentation', body: 'One documentation site for the pack formats, the runtime and how to use the assets in PixiJS and other engines.' },
        { title: 'Premium collections', body: 'Paid effect collections later, so the free libraries can keep growing. What is free today keeps its licence.' },
      ],
    },
    about: {
      kicker: 'About',
      paragraphs: [
        "I'm a technical artist and graphics engineer. I work across the whole path of a game asset: modelling and lighting in Blender, baking and packing, runtime code in TypeScript and PixiJS, automated checks, and the websites that deliver it.",
        'I build for the web and for phones first. I would rather publish a smaller number with its method than a bigger one nobody can check.',
      ],
      tools: 'Tools',
    },
    contact: {
      kicker: 'Support & contact', title: 'Work with me, or support the libraries',
      body: "I'm looking for grants, partners and collaborators to keep both libraries free and to grow them. I also take on custom asset packs and pipeline work for 2.5D games.",
      copy: 'Copy', copied: 'Copied', github: 'Public source',
    },
    footer: { replay: 'Replay the hello' },
  };
}

export const tools = ['Blender', 'PixiJS 7 + 8', 'TypeScript', 'Node.js', 'WebP atlases', 'Playwright', 'GitHub Actions', 'Cloudflare Pages + R2'];
