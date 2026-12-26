// Every word of the site, in English and Vietnamese, from one function, so that the two pages always carry the same parts and links.
import type { Facts } from './facts.ts';

export type Lang = 'en' | 'vi';

export function copy(lang: Lang, f: Facts) {
  const t = (en: string, vi: string) => (lang === 'vi' ? vi : en);
  const n = (v: number) => v.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US');
  const fixed = f.vfx.effects - f.vfx.turned;
  return {
    title: t('Le Nhon Studio: VFX and props for 2.5D games', 'Le Nhon Studio: VFX và props cho game 2.5D'),
    description: t(
      `${n(f.vfx.effects)} wuxia skill effects and ${n(f.props.items)} isometric props for 2.5D games in the browser. Effects strike in eight directions, props come in eight views. Free for commercial games.`,
      `${n(f.vfx.effects)} hiệu ứng skill võ hiệp và ${n(f.props.items)} món props isometric cho game 2.5D trên trình duyệt. Hiệu ứng đánh được tám hướng, mỗi món props có tám góc nhìn. Dùng miễn phí trong game thương mại.`),
    skip: t('Skip to content', 'Tới nội dung chính'),
    nav: {
      label: t('Sections', 'Các phần'),
      items: [['vfx', 'VFX'], ['props', 'Props'], ['use', t('In your game', 'Đưa vào game')], ['licences', t('Licences', 'Giấy phép')], ['contact', t('Contact', 'Liên hệ')]] as [string, string][],
      other: t('Tiếng Việt', 'English'),
    },
    hero: {
      title: t('Skill effects and isometric props for 2.5D games', 'Hiệu ứng skill và props isometric cho game 2.5D'),
      lede: t(
        'Le Nhon Studio makes wuxia combat effects and old-world scenery for games that run in the browser. Both libraries are free to use, commercial games included.',
        'Le Nhon Studio làm hiệu ứng chiến đấu võ hiệp và bối cảnh cổ trang cho game chạy trên trình duyệt. Cả hai thư viện đều dùng miễn phí, kể cả trong game thương mại.'),
      vfx: t('Watch the effects', 'Xem hiệu ứng'),
      props: t('Browse the props', 'Xem props'),
      five: {
        title: t('Five showpieces', 'Năm chiêu hoành tráng'),
        text: t('Our own films, here to be watched. They are not in the free library.', 'Chỉ trình diễn bằng phim, không nằm trong thư viện miễn phí.'),
        list: [
          ['phoenix-nirvana', t('Phoenix Nirvana', 'Phượng Hoàng Niết Bàn'), t('It seizes its target, hurls it down and rises again from the ashes.', 'Chộp mục tiêu, quật xuống sân rồi tái sinh từ tro.')],
          ['azure-dragon', t('Azure Dragon Breaks the Sea', 'Thương Long Phá Hải'), t('The terrace turns to sea and the dragon comes up out of it.', 'Sân đá hoá thành biển, rồng xanh từ dưới nước lao lên.')],
          ['sealing-tower', t('Demon-Sealing Tower', 'Trấn Ma Tháp'), t('A tower builds itself storey by storey, then seals what stands inside.', 'Tháp dựng lên từng tầng rồi trấn xuống kẻ bên trong.')],
          ['life-death-board', t('Board of Life and Death', 'Sinh Tử Kỳ Cục'), t('Stones as big as millstones close in until there is no way out.', 'Quân cờ to như cối đá vây lại tới khi hết đường thoát.')],
          ['loom-umbrella', t('Heaven Loom Umbrella', 'Thiên Cơ Tán'), t('It rains needles, folds into a lance and drives into the floor.', 'Tán dù rải mưa kim, khép lại thành thương rồi cắm xuống sân.')],
        ] as [string, string, string][],
      },
      pause: t('Pause the film', 'Dừng phim'), play: t('Play the film', 'Phát phim'),
      sound: t('Play sound', 'Bật tiếng'), mute: t('Mute', 'Tắt tiếng'), full: t('Full screen', 'Toàn màn hình'),
    },
    vfx: {
      title: t(`${n(f.vfx.effects)} effects, each with its own way of striking`, `${n(f.vfx.effects)} hiệu ứng, mỗi chiêu một cách ra đòn`),
      lede: t(
        `They run from a ${n(f.vfx.shortest)}-second jab to a ${n(f.vfx.longest)}-second combo with four hits. Open one to watch it at 60 frames a second, with sound.`,
        `Từ đòn nhanh ${n(f.vfx.shortest)} giây tới combo bốn đòn dài ${n(f.vfx.longest)} giây. Mở một chiêu để xem ở 60 khung hình mỗi giây, có tiếng.`),
      all: t('All effects', 'Tất cả hiệu ứng'),
      strike: {
        title: t('A blow has a before and an after', 'Một đòn có trước và có sau'),
        text: t('Drag through White Tiger Rends the Earth. The approach gives a player time to read the attack, the hit lands on one exact frame, and the ground keeps the mark once the tiger is gone.',
          'Kéo để xem từng khoảnh khắc của Bạch Hổ Liệt Địa. Đoạn áp sát cho người chơi kịp đọc đòn, cú vồ trúng đúng một khung hình, và mặt đất còn giữ vết khi hổ đã tan.'),
        slider: t('Moment of the strike', 'Thời điểm của đòn'),
        alt: t('A white tiger leaps at an armoured figure on a stone floor', 'Bạch hổ vồ vào một tướng mặc giáp trên sân đá'),
        phases: [[0, t('Approach', 'Áp sát')], [1.9, t('Leap', 'Vồ')], [2.3, t('Hit', 'Trúng đòn')], [2.6, t('Shockwave', 'Sóng xung kích')], [3.4, t('Mark on the ground', 'Vết trên đất')]] as [number, string][],
        unit: t('s', 'giây'),
      },
      layers: {
        title: t('The effect closes around the character', 'Hiệu ứng bao quanh nhân vật'),
        text: t('A pack keeps the floor, the far side, the near side and the light apart. The game puts its own character between them, so petals pass behind the shoulders and in front of the feet. Switch the layers off to see how White Lotus is put together.',
          'Mỗi gói tách riêng mặt đất, phía sau, phía trước và ánh sáng. Game đặt nhân vật của mình vào giữa, nên cánh sen đi sau vai và trước chân. Tắt từng lớp để thấy Bạch Liên được ghép ra sao.'),
        alt: t('A white lotus of light closes around an armoured figure', 'Đóa sen trắng khép quanh một tướng mặc giáp'),
        legend: t('Layers', 'Các lớp'),
        names: [['ground', t('Floor', 'Mặt đất')], ['back', t('Behind', 'Phía sau')], ['guard', t('Character', 'Nhân vật')], ['front', t('In front', 'Phía trước')], ['light', t('Light', 'Ánh sáng')]] as [string, string][],
      },
      ways: {
        title: t('It strikes the way the player aims', 'Đánh theo hướng người chơi chọn'),
        text: t(`${n(f.vfx.turned)} effects are made direction by direction, on the floor and in the air: five directions in files, three as their mirror image. The other ${n(fixed)} rise around the target and look the same from every side.`,
          `${n(f.vfx.turned)} chiêu được dựng riêng theo từng hướng, cả trên mặt đất lẫn trên không: năm hướng có file riêng, ba hướng là ảnh soi gương. ${n(fixed)} chiêu còn lại mọc lên quanh mục tiêu nên hướng nào cũng giống nhau.`),
        alt: t('Phoenix Descent in eight directions around a compass: in each picture the phoenix flies at the target from the opposite side', 'Phượng Hoàng Giáng Hoả ở tám hướng xếp quanh la bàn: mỗi ảnh phượng hoàng lao vào mục tiêu từ phía đối diện'),
      },
    },
    props: {
      title: t(`${n(f.props.items)} props and buildings for old towns, rivers and palaces`, `${n(f.props.items)} món props và công trình cho phố cổ, sông nước, cung điện`),
      lede: t(`${n(f.props.packs)} packs, several of them based on Vietnamese places such as old Hoi An and the hill villages. You can lay out a map with them in the browser before you download anything.`,
        `${n(f.props.packs)} pack, có những pack lấy bối cảnh Việt Nam như Hội An xưa và làng đồi. Bạn có thể ghép thử bản đồ ngay trên trình duyệt trước khi tải.`),
      browse: t('Browse the library', 'Mở thư viện'), studio: t('Lay out a map', 'Ghép thử bản đồ'),
      alt: t('An isometric palace city: golden roofs, red walls, a moat with white bridges', 'Hoàng thành isometric: mái vàng, tường đỏ, hào nước và cầu trắng'),
      line: {
        title: t('From a palace hall to a tea stool, at one scale', 'Từ chính điện tới ghế trà, cùng một tỉ lệ'),
        text: t('All twelve are made for the same tile, so they keep these proportions in a game.', 'Cả mười hai món dựng cho cùng một cỡ ô, nên vào game vẫn giữ đúng tỉ lệ này.'),
        alt: t('Twelve props in a row by size: a palace hall, a tea house, a watermill, a flame tree, a moon gate, a tea cart, a go table, a drum, a stone lantern, a water jar, a bonsai and a tea stool',
          'Mười hai món xếp theo cỡ: chính điện, nhà trà, nhà cối nước, cây phượng, cổng trăng, xe trà, bàn cờ vây, trống, đèn đá, chum nước, bonsai và ghế trà'),
      },
      hall: {
        title: t('Turn it, light it, lift the roof', 'Xoay, rọi đèn, nhấc mái'),
        text: t('Every item comes in eight views, and every view in four pictures: colour, shadow, surface and depth. With those a game can move a lantern past a wall, sort who stands in front of what, and open a roof when somebody walks in.',
          'Mỗi món có tám góc nhìn, mỗi góc có bốn ảnh: màu, bóng, bề mặt và chiều sâu. Nhờ đó game có thể đưa đèn lồng đi ngang bức tường, xếp đúng ai đứng trước ai đứng sau, và mở mái khi có người bước vào.'),
        hint: t('Move over the building to carry the light.', 'Rê trên tòa nhà để đưa đèn đi.'),
        turn: t('View', 'Góc nhìn'), roof: t('Roof', 'Mái'), show: t('Picture', 'Ảnh'),
        modes: [['lit', t('Lit', 'Có đèn')], ['colour', t('Colour', 'Màu')], ['surface', t('Surface', 'Bề mặt')], ['depth', t('Depth', 'Chiều sâu')]] as [string, string][],
        alt: t('Guild Hall, a two-storey building with a blue tiled roof', 'Hội quán, nhà hai tầng mái ngói xanh'),
        credit: t('Guild Hall, from the Hoi An Quarter pack', 'Hội quán, trong pack Phố Hội'),
        prev: t('Turn left', 'Xoay trái'), next: t('Turn right', 'Xoay phải'),
      },
    },
    use: {
      title: t('Into your game', 'Đưa vào game của bạn'),
      lede: t('An open-source player for PixiJS 7 and 8 loads an effect and plays it from one point on the floor to another.', 'Một bộ phát mã nguồn mở cho PixiJS 7 và 8 tải hiệu ứng rồi phát từ điểm này tới điểm kia trên mặt sàn.'),
      code: t('Playing an effect', 'Phát một hiệu ứng'),
      copy: t('Copy', 'Chép'), copied: t('Copied', 'Đã chép'),
      github: t('Source on GitHub', 'Mã nguồn trên GitHub'), npm: t('Package on npm', 'Gói trên npm'),
      facts: [
        [t('Effect packs', 'Gói hiệu ứng'), t('One .vfxb file per direction: WebP sheets, 60 frames a second, and the moment each hit lands. Made for a floor seen from 30 degrees, a tile of 64 by 32.', 'Mỗi hướng một file .vfxb: ảnh WebP, 60 khung hình mỗi giây và thời điểm từng đòn trúng. Dựng cho mặt sàn nhìn từ 30 độ, ô 64 x 32.')],
        [t('Prop packs', 'Gói props'), t('WebP atlases with JSON, for PixiJS or any engine that reads sprite sheets. True isometric view at 35.264 degrees, with ground points, collision shapes and lamp positions.', 'Atlas WebP kèm JSON, dùng với PixiJS hoặc engine nào đọc được sprite sheet. Góc isometric chuẩn 35,264 độ, có điểm chân, vùng va chạm và vị trí đèn.')],
        [t('Memory', 'Bộ nhớ'), t('Sprites and play records stay in pools and are used again, so repeated casts leave little work for the garbage collector.', 'Sprite và bản ghi lượt phát nằm trong pool để dùng lại, nên khi đánh liên tục, bộ dọn rác ít phải làm việc hơn.')],
      ] as [string, string][],
      note: t('The two libraries are made for different camera angles, so check the tile shape before you put them in one scene.', 'Hai thư viện dựng cho hai góc máy khác nhau, nên hãy xem hình dạng ô trước khi đặt chung một cảnh.'),
    },
    licences: {
      title: t('Free, with three short sets of terms', 'Miễn phí, với ba bộ điều khoản ngắn'),
      head: [t('What', 'Phần'), t('Commercial games', 'Game thương mại'), t('Credit', 'Ghi công'), t('Not allowed', 'Không được')],
      rows: [
        { name: t('Effect packs', 'Gói hiệu ứng'), link: 'pack', cells: [t('Free', 'Miễn phí'), t('Required: “VFX: Le Nhon Studio, https://vfx.lenhon.dev”', 'Bắt buộc: “VFX: Le Nhon Studio, https://vfx.lenhon.dev”'), t('Selling or passing on the packs by themselves', 'Bán lại hoặc phát tán riêng các gói')] },
        { name: 'Props', link: 'props', cells: [t('Free', 'Miễn phí'), t('Welcome, not required', 'Không bắt buộc'), t('Selling or sharing the files by themselves', 'Bán lại hoặc chia sẻ riêng các file')] },
        { name: t('Player code', 'Mã bộ phát'), link: 'mit', cells: [t('Free, open source (MIT)', 'Miễn phí, mã nguồn mở (MIT)'), t('Keep the licence notice', 'Giữ thông báo giấy phép'), t('Nothing further', 'Không có gì thêm')] },
      ],
      read: t('Read the licence', 'Đọc giấy phép'),
      note: t('The five showpieces at the top of this page are films only. They have no download and none of these licences covers them. The same goes for the films on the VFX site.',
        'Năm chiêu hoành tráng ở đầu trang chỉ có phim, không có bản tải và không thuộc giấy phép nào ở đây. Phim trên trang VFX cũng vậy.'),
    },
    contact: {
      title: t('Making a 2.5D game?', 'Bạn đang làm game 2.5D?'),
      text: t('Write to us about custom effects, a set of props or a licence question.', 'Viết cho chúng tôi về hiệu ứng riêng, bộ props riêng hoặc câu hỏi về giấy phép.'),
      copy: t('Copy the address', 'Chép địa chỉ'), copied: t('Copied', 'Đã chép'),
      founder: t('Le Nhon Studio was founded by Le Nhon.', 'Le Nhon Studio do Lê Nhơn sáng lập.'),
    },
    footer: t('Films, pictures and artwork © 2026 Le Nhon Studio.', 'Phim, hình ảnh và mỹ thuật © 2026 Le Nhon Studio.'),
  };
}
export type Copy = ReturnType<typeof copy>;
