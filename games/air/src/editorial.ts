import type { EditorialBundle } from '@key-guides/model'
import report from '../../../data/steam/AIR/verification.json' with { type: 'json' }
import { air } from './policy.ts'

export type { EditorialBundle }
export type Triple = [zh: string, en: string, ja: string]

type Citation = NonNullable<EditorialBundle['timeline'][number]['source']>
type StaffGroup = NonNullable<EditorialBundle['staffGroups']>[number]
type Features = [text: Triple, voices: Triple, extras: Triple, coverage: Triple]
type Edition = EditorialBundle['editions'][number] & { features: Features }

function same(value: string | number): Triple {
  return [String(value), String(value), String(value)]
}

const sources = {
  key: {
    label: ['Key 版本目录', 'Key edition catalog', 'Key製品情報'],
    url: 'https://key.visualarts.gr.jp/product/air/',
  },
  steam: {
    label: ['Steam 商品页', 'Steam listing', 'Steamストア'],
    url: 'https://store.steampowered.com/app/2983250/AIR/',
  },
  nintendo: {
    label: ['任天堂日本商品页', 'Nintendo Japan', '任天堂の製品情報（日本）'],
    url: 'https://store-jp.nintendo.com/item/software/D70010000040701',
  },
  broadcast: {
    label: ['TBS 播出记录', 'TBS broadcast dates', 'TBS放送記録'],
    url: 'https://www.tbs.co.jp/anime/air/story/story.html',
  },
  specials: {
    label: ['TBS 特别篇公告', 'TBS special announcement', 'TBS特別編のお知らせ'],
    url: 'https://www.tbs.co.jp/anime/air/info/info.html',
  },
  tv: {
    label: ['TBS 制作与配音', 'TBS staff and cast', 'TBSスタッフ・キャスト'],
    url: 'https://www.tbs.co.jp/anime/air/staff/cast.html',
  },
  film: {
    label: ['东映动画电影资料', 'Toei film record', '東映アニメーション作品情報'],
    url: 'https://lineup.toei-anim.co.jp/ja/movie/air/',
  },
  filmStaff: {
    label: ['东映动画制作人员', 'Toei film staff', '東映アニメーション制作陣'],
    url: 'https://lineup.toei-anim.co.jp/ja/movie/air/staff/',
  },
  filmCast: {
    label: ['东映动画电影配音', 'Toei film cast', '東映アニメーション劇場版キャスト'],
    url: 'https://lineup.toei-anim.co.jp/ja/movie/air/character/',
  },
  summer: {
    label: ['Key Sounds Label · KSLA-0002', 'Key Sounds Label · KSLA-0002', 'Key Sounds Label・KSLA-0002'],
    url: 'https://key.soundslabel.com/ksl_html/ksl0002/ksl0002.html',
  },
  soundtrack: {
    label: [
      'Key Sounds Label · KSLA-0004–0005',
      'Key Sounds Label · KSLA-0004–0005',
      'Key Sounds Label・KSLA-0004–0005',
    ],
    url: 'https://key.soundslabel.com/ksl_html/ksl0005/ksl0005.html',
  },
  piano: {
    label: ['Key Sounds Label · KSLA-0010', 'Key Sounds Label · KSLA-0010', 'Key Sounds Label・KSLA-0010'],
    url: 'https://key.soundslabel.com/ksl_html/ksl0010/ksl0010.html',
  },
  vinyl: {
    label: ['Key Sounds Label · AIR', 'Key Sounds Label · AIR', 'Key Sounds Label・AIR'],
    url: 'https://key.soundslabel.com/ksl_html/ksl0022/ksl0022.html',
  },
  anniversary: {
    label: ['Key Sounds Label · KSLA-0239', 'Key Sounds Label · KSLA-0239', 'Key Sounds Label・KSLA-0239'],
    url: 'https://key.soundslabel.com/ksl_html/ksl0239/ksl0239.html',
  },
  archive: {
    label: ['VNDB 发行与署名档案', 'VNDB releases and credits', 'VNDB発売・制作記録'],
    url: 'https://vndb.org/v36',
  },
  dreamcast: {
    label: same('VNDB · Dreamcast · T-20112M'),
    url: 'https://vndb.org/r287',
  },
  handheld: {
    label: same('VNDB · PSP · ULJM-05282'),
    url: 'https://vndb.org/r285',
  },
  update: {
    label: ['VNDB 更新记录', 'VNDB update record', 'VNDB更新記録'],
    url: 'https://vndb.org/r138737',
  },
} satisfies Record<string, Citation>

const releases = {
  first: {
    date: '2000-09-08',
    tag: 'pc',
    source: sources.key,
    title: ['Windows 首发限定版', 'Windows first pressing', 'Windows初回限定版'],
    summary: [
      'Key 的第二部作品在日本发售。初版面向成年玩家，没有角色配音。',
      'Key’s second game debuted in Japan as an adults-only limited edition without character voices.',
      'Keyの第2作が日本で発売されました。初回版は18歳以上向けで、キャラクター音声はありません。',
    ],
  },
  allAges: {
    date: '2001-07-27',
    tag: 'pc',
    source: sources.key,
    title: ['Windows 全年龄版', 'All-ages Windows edition', 'Windows全年齢対象版'],
    summary: [
      'Key 推出全年龄版，与成人版分开列售。',
      'Key gave the all-ages release its own listing alongside the adult edition.',
      '18歳以上向けの版とは別に、全年齢対象版が発売されました。',
    ],
  },
  summer: {
    date: '2001-08-10',
    tag: 'media',
    source: sources.summer,
    title: ['《夏影》人声版', 'Summer Shadows', '「夏影」ボーカル版'],
    summary: [
      'Lia 为游戏配乐《夏影》献唱，单曲还收录了新歌《怀念》。',
      'Lia sang a vocal version of the game’s instrumental alongside a new song, “nostalgia”.',
      'Liaが歌うゲーム音楽「夏影」と書き下ろしの「nostalgia」が収録されました。',
    ],
  },
  dc: {
    date: '2001-09-20',
    tag: 'console',
    source: sources.dreamcast,
    title: ['Dreamcast 版', 'Dreamcast', 'ドリームキャスト版'],
    summary: [
      'NEC Interchannel 为主机版加入角色配音。往人仅在部分场景有语音。',
      'NEC Interchannel brought voices to the console release. Yukito speaks in selected scenes.',
      'NECインターチャネルから音声付きで発売されました。往人の声は一部の場面で聞けます。',
    ],
  },
  ps2: {
    date: '2002-08-08',
    tag: 'console',
    source: { url: sources.archive.url, label: ['VNDB 发行表 · PS2', 'VNDB release list · PS2', 'VNDB発売一覧・PS2'] },
    title: ['PlayStation 2 版', 'PlayStation 2', 'PlayStation 2版'],
    summary: [
      '这一版和 Dreamcast 版都用到了《告别之歌》的梦篇版本。',
      'Like the Dreamcast release, this port used the dream version of “Farewell song”.',
      'ドリームキャスト版と同じく「Farewell song」のdream versionが使われました。',
    ],
  },
  ost: {
    date: '2002-09-27',
    tag: 'media',
    source: sources.soundtrack,
    title: ['《AIR》原声带', 'AIR Original SoundTrack', 'AIR Original SoundTrack'],
    summary: [
      '两张唱片收录 23 首游戏配乐、三首完整人声曲及未使用曲目。',
      'The two discs collect 23 game instrumentals, three full-length vocal tracks and unused music.',
      '2枚組にゲームのBGM全23曲、歌唱曲3曲のフル版、未使用曲などが収録されました。',
    ],
  },
  piano: {
    date: '2003-12-28',
    tag: 'media',
    source: sources.piano,
    title: ['《再度感受》钢琴合辑', 'Re-feel', 'Re-feel'],
    summary: [
      '两部作品共十首实录钢琴曲，《夏影》和《鸟之诗》都在其中。',
      'Ten piano performances pair AIR with Kanon, including “Summer Shadows” and “Birdsong”.',
      '『AIR』と『Kanon』から「夏影」「鳥の詩」など全10曲をピアノの生演奏で収録しています。',
    ],
  },
  tv: {
    date: '2005-01-06',
    tag: 'anime',
    source: sources.broadcast,
    title: ['京都动画电视版', 'Kyoto Animation TV series', '京都アニメーションのテレビ版'],
    summary: [
      '石原立也执导的电视动画开播，正篇于 3 月 24 日播完。',
      'Tatsuya Ishihara’s adaptation began its regular run, which ended on March 24.',
      '石原立也監督によるテレビシリーズが始まり、3月24日に本編の最終話を迎えました。',
    ],
  },
  film: {
    date: '2005-02-05',
    tag: 'anime',
    source: sources.film,
    title: ['东映动画剧场版', 'Toei Animation film', '劇場版 AIR'],
    summary: [
      '出崎统执导的 91 分钟电影上映。片中为往人配音的是绿川光。',
      'Osamu Dezaki’s 91-minute feature opened in Japan with Hikaru Midorikawa as Yukito.',
      '出崎統監督による東映アニメーションの映画が公開されました。上映時間は91分で、往人役は緑川光です。',
    ],
  },
  standard: {
    date: '2005-04-08',
    tag: 'pc',
    source: sources.key,
    title: ['Windows 标准版', 'Windows Standard Edition', 'Windows Standard Edition'],
    summary: [
      '这次再版面向成年玩家，支持 Windows XP。',
      'This adults-only reissue lists Windows XP among its supported systems.',
      '18歳以上向けの再発売で、対応環境にWindows XPが加わりました。',
    ],
  },
  special: {
    date: '2005-08-28',
    tag: 'anime',
    source: sources.broadcast,
    title: ['夏季特别篇', 'Summer specials', 'AIR 夏・特別編'],
    summary: [
      '电视动画另有上下两集特别篇，后篇于 9 月 4 日播出。',
      'The TV adaptation returned for two specials. The second aired on September 4.',
      'テレビ版の特別編が前後編で放送され、後編は9月4日に放送されました。',
    ],
  },
  vinyl: {
    date: '2006-05-03',
    tag: 'media',
    source: sources.vinyl,
    title: ['限定黑胶唱片', 'Collector’s vinyl', 'アナログコレクターズエディション'],
    summary: [
      '这张活动限定的 12 英寸唱片印有樋上至绘制的观铃，A 面收录原曲，B 面收录混音版。',
      'This event-only 12-inch picture disc pairs Itaru Hinoue’s portrait of Misuzu with original recordings on side A and remixes on side B.',
      '樋上いたる描き下ろしの観鈴をあしらったイベント限定の12インチ盤です。A面に原曲、B面にリミックスを収録しています。',
    ],
  },
  psp: {
    date: '2007-11-22',
    tag: 'console',
    source: sources.handheld,
    title: ['PSP 版', 'PlayStation Portable', 'PSP版'],
    summary: [
      '掌机版连往人也有完整配音，还可以把光盘数据转存至记忆棒。',
      'The handheld edition includes full voice acting for Yukito and lets players copy UMD data to a Memory Stick.',
      '往人を含むフルボイスで、UMDのデータをメモリースティックに転送できます。',
    ],
  },
  memorial: {
    date: '2010-05-28',
    tag: 'pc',
    source: sources.key,
    title: ['Windows 纪念版', 'Windows Memorial Edition', 'Windowsメモリアルエディション'],
    summary: [
      '全年龄版支持 Windows 7，角色仍无配音。',
      'The all-ages reissue supports Windows 7 and retains the unvoiced presentation.',
      'Windows 7対応の全年齢対象版です。キャラクター音声はありません。',
    ],
  },
  vita: {
    date: '2016-09-08',
    tag: 'console',
    source: {
      url: sources.archive.url,
      label: ['VNDB 发行表 · PS Vita', 'VNDB release list · PS Vita', 'VNDB発売一覧・PS Vita'],
    },
    title: ['PlayStation Vita 版', 'PlayStation Vita', 'PlayStation Vita版'],
    summary: [
      '番外小说《初空之章》在这一版中成为可以在游戏里阅读的视觉小说。',
      'The side story First Sky Chapter joined the game as a visual novel.',
      '外伝小説「初空の章」がビジュアルノベルになり、ゲームに収録されました。',
    ],
  },
  switch: {
    date: '2021-09-09',
    tag: 'console',
    source: sources.nintendo,
    title: ['Nintendo Switch 日本版', 'Nintendo Switch in Japan', 'Nintendo Switch日本版'],
    summary: [
      '本篇和《初空之章》一同登上 Switch。番外篇的插图由樋上至绘制。',
      'The main game arrived with First Sky Chapter, illustrated by Itaru Hinoue.',
      '本編と「初空の章」が収録されました。外伝のイベント画像も樋上いたるが描いています。',
    ],
  },
  steam: {
    date: '2025-03-05',
    tag: 'steam',
    source: sources.steam,
    title: ['Steam 高清版', 'Steam HD release', 'Steam HD版'],
    summary: [
      'Windows 版首次加入角色配音。可用简中、英文或日文阅读本篇和《初空之章》。',
      'The first voiced Windows release includes First Sky Chapter. Read both stories in Simplified Chinese, English or Japanese.',
      'Windows版で初めてキャラクター音声が付きました。本編と「初空の章」を簡体字中国語、英語、日本語で読めます。',
    ],
  },
  switchText: {
    date: '2025-07-14',
    tag: 'console',
    source: sources.update,
    title: ['Switch 多语言更新', 'Switch language update', 'Switch版の多言語対応'],
    summary: [
      '日本版更新至 2.0.1 或更高版本后，可切换简中和英文，设置与手册也随之切换。',
      'On the Japanese edition, version 2.0.1 or later enables English and Simplified Chinese for the story, settings and manual.',
      '日本版はVer.2.0.1以降で、本文、設定、マニュアルを英語や簡体字中国語に切り替えられます。',
    ],
  },
  anniversary: {
    date: '2025-12-13',
    tag: 'media',
    source: sources.anniversary,
    title: ['25 周年 16 位风格改编专辑', 'AIR 16bit Arrangements', 'AIR 16bit Arrangements'],
    summary: [
      '14 首曲目配上新绘的像素画，再现海边小镇的夏天。',
      'Fourteen arrangements and new pixel art revisit the seaside summer for the game’s 25th anniversary.',
      '発売25周年を記念して、全14曲と描き下ろしのドット絵で夏の物語を振り返るアルバムが発売されました。',
    ],
  },
} satisfies Record<string, EditorialBundle['timeline'][number]>

const staffGroups = [
  {
    id: 'core',
    title: ['游戏主创', 'Game creators', 'ゲーム制作'],
    scope: [
      '这里选录游戏主创，曲目与各版发行信息另列。',
      'Selected game credits. Songs and publishers are listed separately.',
      'ゲームの主な制作陣を紹介します。楽曲と各版の発売元は別項にまとめました。',
    ],
    sources: [sources.nintendo, sources.archive],
    rows: [
      { role: ['企划', 'Planning', '企画'], name: ['麻枝准', 'Jun Maeda', '麻枝 准'] },
      {
        role: ['主要剧本', 'Principal scenario writers', '主なシナリオ'],
        name: [
          '麻枝准、凉元悠一、Takashi Ishikawa',
          'Jun Maeda, Yuichi Suzumoto, Takashi Ishikawa',
          '麻枝 准、涼元悠一、イシカワタカシ',
        ],
      },
      {
        role: ['角色设计与原画', 'Character design and original art', 'キャラクターデザイン・原画'],
        name: ['樋上至', 'Itaru Hinoue', '樋上いたる'],
      },
      {
        role: ['音乐', 'Music', '音楽'],
        name: ['折户伸治与 Key、户越马込', 'Shinji Orito with Key, Magome Togoshi', '折戸伸治 with Key、戸越まごめ'],
      },
      {
        role: ['配乐作曲（选录）', 'Selected score composers', '主な劇伴作曲'],
        name: [
          '麻枝准、折户伸治、户越马込',
          'Jun Maeda, Shinji Orito, Magome Togoshi',
          '麻枝 准、折戸伸治、戸越まごめ',
        ],
      },
      { role: ['电脑绘图（选录）', 'Selected CG artist', 'CG（一部）'], name: ['Na-Ga', 'Na-Ga', 'Na-Ga'] },
      {
        role: ['番外篇《初空之章》', 'First Sky Chapter', '「初空の章」'],
        name: [
          '凉元悠一撰写剧本，樋上至绘制插图。',
          'Scenario by Yuichi Suzumoto. Illustrations by Itaru Hinoue.',
          'シナリオは涼元悠一、イベント画像は樋上いたるが担当しました。',
        ],
      },
    ],
  },
  {
    id: 'cast',
    title: ['游戏日语配音', 'Japanese game cast', 'ゲームの日本語キャスト'],
    scope: [
      '角色与演员的对应关系按 Switch 日本版列出，另附 Steam 演员名单供核对。早期 Windows 版没有角色配音。',
      'Role assignments follow the Japanese Switch listing. The Steam cast list is linked for comparison. Earlier Windows editions had no character voices.',
      '配役は日本のSwitch版に基づき、Steam版の出演者一覧もリンク先でご確認いただけます。従来のWindows版にキャラクター音声はありません。',
    ],
    columns: [
      ['角色', 'Character', '役名'],
      ['配音', 'Voice', '声優'],
    ],
    sources: [sources.nintendo, sources.steam, sources.archive],
    rows: [
      { role: ['国崎往人', 'Yukito Kunisaki', '国崎往人'], name: ['绿川光', 'Hikaru Midorikawa', '緑川光'] },
      { role: ['神尾观铃', 'Misuzu Kamio', '神尾観鈴'], name: ['川上伦子', 'Tomoko Kawakami', '川上とも子'] },
      { role: ['雾岛佳乃', 'Kano Kirishima', '霧島佳乃'], name: ['冈本麻见', 'Asami Okamoto', '岡本麻見'] },
      { role: ['远野美凪', 'Minagi Tohno', '遠野美凪'], name: ['柚木凉香', 'Ryoka Yuzuki', '柚木涼香'] },
      { role: ['神尾晴子', 'Haruko Kamio', '神尾晴子'], name: ['久川绫', 'Aya Hisakawa', '久川綾'] },
      { role: ['雾岛圣', 'Hijiri Kirishima', '霧島聖'], name: ['冬马由美', 'Yumi Touma', '冬馬由美'] },
      { role: ['小满', 'Michiru', 'みちる'], name: ['田村由香里', 'Yukari Tamura', '田村ゆかり'] },
      { role: ['橘敬介', 'Keisuke Tachibana', '橘敬介'], name: ['三木真一郎', 'Shin-ichiro Miki', '三木眞一郎'] },
      { role: ['土豆', 'Potato', 'ポテト'], name: ['今野宏美', 'Hiromi Konno', '今野宏美'] },
      { role: ['柳也', 'Ryuya', '柳也'], name: ['神奈延年', 'Nobutoshi Canna', '神奈延年'] },
      { role: ['神奈备命', 'Kanna', '神奈備命'], name: ['Chinami Nishimura', 'Chinami Nishimura', '西村ちなみ'] },
      { role: ['里叶', 'Uraha', '裏葉'], name: ['井上喜久子', 'Kikuko Inoue', '井上喜久子'] },
    ],
  },
  {
    id: 'songs',
    title: ['游戏主题曲与插曲', 'Game songs', 'ゲームの主題歌・挿入歌'],
    scope: [
      '曲名采用中文译名，原曲可查阅原声带目录。',
      'Song titles are translated for this guide. See the soundtrack for the original titles.',
      'ゲームの主題歌、挿入歌、エンディング曲の制作陣です。',
    ],
    columns: [
      ['曲目', 'Song', '曲名'],
      ['演唱与创作', 'Performers and writers', '歌・制作'],
    ],
    sources: [sources.soundtrack, sources.archive, sources.tv],
    rows: [
      {
        role: ['片头曲《鸟之诗》', 'Opening · Birdsong', '主題歌「鳥の詩」'],
        name: [
          'Lia 演唱，麻枝准作词，折户伸治作曲，高濑一矢编曲',
          'Vocals by Lia, lyrics by Jun Maeda, music by Shinji Orito, arrangement by Kazuya Takase',
          '歌・Lia、作詞・麻枝 准、作曲・折戸伸治、編曲・高瀬一矢',
        ],
      },
      {
        role: ['插曲《青空》', 'Insert song · Blue Sky', '挿入歌「青空」'],
        name: [
          'Lia 演唱，麻枝准作词作曲，折户伸治编曲',
          'Vocals by Lia, words and music by Jun Maeda, arrangement by Shinji Orito',
          '歌・Lia、作詞・作曲・麻枝 准、編曲・折戸伸治',
        ],
      },
      {
        role: ['片尾曲《告别之歌》', 'Ending · Farewell song', 'エンディング「Farewell song」'],
        name: [
          'Lia 演唱，麻枝准作词，户越马込作曲编曲',
          'Vocals by Lia, lyrics by Jun Maeda, music and arrangement by Magome Togoshi',
          '歌・Lia、作詞・麻枝 准、作曲・編曲・戸越まごめ',
        ],
      },
    ],
  },
  {
    id: 'ports',
    title: ['移植与发行', 'Ports and publishing', '移植・発売'],
    scope: ['以下按平台列出发行方。', 'Publishers are listed by platform.', '各機種の発売元を掲載しています。'],
    sources: [sources.steam, sources.nintendo, sources.dreamcast],
    rows: [
      {
        role: ['Steam 开发与发行', 'Steam developer and publisher', 'Steam版'],
        name: [
          'VISUAL ARTS/Key 开发，VISUAL ARTS 发行',
          'Developed by VISUAL ARTS/Key, published by VISUAL ARTS',
          '開発・VISUAL ARTS/Key、発売・VISUAL ARTS',
        ],
      },
      { role: ['Switch 发行', 'Switch publisher', 'Switch版発売'], name: ['PROTOTYPE', 'PROTOTYPE', 'プロトタイプ'] },
      {
        role: ['Dreamcast 发行', 'Dreamcast publisher', 'ドリームキャスト版発売'],
        name: ['NEC Interchannel', 'NEC Interchannel', 'NECインターチャネル'],
      },
    ],
  },
  {
    id: 'localization',
    title: ['各语言版本', 'Language editions', '各言語版'],
    scope: [
      '选录档案中的翻译署名，各版参与人员可能不同。',
      'Selected localization credits from the archive. Teams may differ between releases.',
      '資料に記載された翻訳担当者の一部です。版によって担当者が異なる場合があります。',
    ],
    sources: [sources.archive],
    rows: [
      {
        role: ['英文翻译（档案署名）', 'English translation (archive credit)', '英訳（資料掲載分）'],
        name: ['Active Gaming Media, Inc.', 'Active Gaming Media, Inc.', 'Active Gaming Media, Inc.'],
      },
      {
        role: ['简中翻译（部分署名）', 'Simplified Chinese translation (selected credit)', '簡体字中国語訳（抜粋）'],
        name: ['KANAHATO Co., Ltd.', 'KANAHATO Co., Ltd.', 'KANAHATO Co., Ltd.'],
      },
      {
        role: ['英文本地化（选录）', 'English localization (selected credits)', '英語ローカライズ（抜粋）'],
        name: [
          'Chris Bagwell、Mara Eyers、Phoebe Lam',
          'Chris Bagwell, Mara Eyers, Phoebe Lam',
          'Chris Bagwell、Mara Eyers、Phoebe Lam',
        ],
      },
    ],
  },
  {
    id: 'adaptations',
    title: ['动画改编', 'Screen adaptations', 'アニメ化作品'],
    scope: [
      '电视版与剧场版由不同团队制作，往人的配音也不同。',
      'The TV series and film have different production teams and voices for Yukito.',
      'テレビ版と劇場版では制作陣と往人役が異なります。',
    ],
    sources: [sources.tv, sources.filmStaff, sources.filmCast],
    rows: [
      {
        role: ['京都动画电视版（2005）', 'Kyoto Animation TV series (2005)', 'テレビ版（2005年・京都アニメーション）'],
        name: [
          '导演石原立也，系列构成志茂文彦，往人由小野大辅配音',
          'Directed by Tatsuya Ishihara, series composition by Fumihiko Shimo, Yukito voiced by Daisuke Ono',
          '監督・石原立也、シリーズ構成・志茂文彦、国崎往人役・小野大輔',
        ],
      },
      {
        role: ['东映动画剧场版（2005）', 'Toei Animation film (2005)', '劇場版（2005年・東映アニメーション）'],
        name: [
          '导演出崎统，编剧中村诚，往人由绿川光配音',
          'Directed by Osamu Dezaki, screenplay by Makoto Nakamura, Yukito voiced by Hikaru Midorikawa',
          '監督・出崎統、脚本・中村誠、国崎往人役・緑川光',
        ],
      },
    ],
  },
] satisfies StaffGroup[]

const editionFeatures: Features = [
  ['文字', 'Text', '表示言語'],
  ['日语配音', 'Japanese voices', '日本語音声'],
  ['画面与附加内容', 'Visuals and extras', '画面・追加内容'],
  ['攻略适用范围', 'Guide coverage', '攻略の対応範囲'],
]

const steamEdition: Edition = {
  title: ['Steam 高清版', 'Steam HD edition', 'Steam HD版'],
  summary: [
    '要按攻略核对选项，请选 Windows 的 Steam 版。先看章节和日期，再按屏幕顺序核对。触屏电脑和 Steam Deck 也可使用触控手势。',
    'Choose Steam for Windows to match the guide. Check the chapter and date, then compare answers in screen order. Touch gestures are available on touch PCs and Steam Deck.',
    '攻略と照合するならWindows用のSteam版がおすすめです。章と日付を確かめ、画面に並ぶ順に選択肢を照合してください。タッチ対応PCやSteam Deckではタッチ操作も使えます。',
  ],
  features: [
    [
      '简中、英文、日文，含设置与手册',
      'Simplified Chinese, English and Japanese, including settings and manual',
      '簡体字中国語・英語・日本語（設定とマニュアルを含む）',
    ],
    ['日语全语音', 'Full Japanese voices', '日本語フルボイス'],
    [
      '高清画面，针对 LED 显示器重新调色，含《初空之章》',
      'HD with colors retouched for LED displays, includes First Sky Chapter',
      'HD画質、LED液晶向けの色調整、「初空の章」収録',
    ],
    ['本站核对版本', 'Guide reference edition', '本攻略の検証対象'],
  ],
  links: [
    { kind: 'store', label: ['在 Steam 查看', 'View on Steam', 'Steamで見る'], url: sources.steam.url },
    {
      kind: 'manual',
      label: ['打开手册', 'Open manual', 'マニュアルを開く'],
      url: 'https://store.steampowered.com/manual/2983250/',
    },
  ],
}

const switchEdition: Edition = {
  title: releases.switch.title,
  summary: [
    '日版要用简中或英文，请先更新至 2.0.1 或更高版本。掌机模式可用触屏。桌面或电视模式下，只用右侧 Joy-Con 就能操作。语言切换也适用于设置和电子手册。',
    'Update the Japanese edition to 2.0.1 or later for English or Simplified Chinese. Read by touch in handheld mode or use just the right Joy-Con in tabletop or TV mode. Menus and the manual follow the selected language.',
    '日本版で英語や簡体字中国語を使う場合はVer.2.0.1以降に更新してください。携帯モードではタッチ操作が使えます。テーブルモードとTVモードでは右のJoy-Conだけでも操作できます。設定画面とマニュアルの言語も切り替えられます。',
  ],
  features: [
    [
      '日文，2.0.1 起可选简中和英文',
      'Japanese, plus Simplified Chinese and English from 2.0.1',
      '日本語、Ver.2.0.1以降は簡体字中国語と英語にも対応',
    ],
    ['日语全语音，含往人', 'Full Japanese voices including Yukito', '往人を含む日本語フルボイス'],
    [
      '含全语音《初空之章》和樋上至绘制的插图',
      'Fully voiced First Sky Chapter with illustrations by Itaru Hinoue',
      '樋上いたるのイベント画像と音声付きの「初空の章」',
    ],
    ['主机版未核验', 'Console play outside the audit', '家庭用は検証対象外'],
  ],
  links: [
    {
      kind: 'store',
      label: ['在任天堂 eShop 查看（日本）', 'View on Nintendo eShop (Japan)', 'ニンテンドーeショップ（日本）'],
      url: sources.nintendo.url,
    },
  ],
}

const historical: Triple = ['仅供查阅', 'Historical reference', '資料用']

const firstEdition: Edition = {
  title: releases.first.title,
  summary: [
    '收藏旧盘时请核对封面。2001 年的全年龄版、2005 年的成人标准版和 2010 年的全年龄纪念版（ME）均无角色配音。ME 未收录《初空之章》。DREAM 三条路线全部通关后才会开放 SUMMER，通关 SUMMER 后才会开放 AIR。',
    'Check the box when buying used. The 2001 all-ages release, 2005 adults-only Standard Edition and 2010 all-ages Memorial Edition (ME) lack character voices. ME omits First Sky Chapter. Clear all three DREAM routes to unlock SUMMER, then clear SUMMER to unlock AIR.',
    '中古品はパッケージをご確認ください。2001年の全年齢版、2005年の18歳以上向けStandard Edition、2010年の全年齢版メモリアルエディション（ME）にキャラクター音声はありません。MEには「初空の章」もありません。DREAM編の3ルートすべてをクリアするとSUMMER編が、続いてSUMMER編をクリアするとAIR編が開放されます。',
  ],
  features: [
    ['日文原版', 'Original Japanese', '日本語'],
    ['无角色配音', 'No character voices', 'キャラクター音声なし'],
    ['初回限定版，面向成年玩家', 'Adults-only first pressing', '18歳以上対象の初回限定版'],
    historical,
  ],
  links: [{ kind: 'official', ...releases.first.source }],
}

const pspEdition: Edition = {
  title: releases.psp.title,
  summary: [
    '想听往人的全程配音，又想用旧掌机阅读，可以对照这一版。',
    'This is an earlier handheld option for readers who want to hear Yukito throughout the story.',
    '旧型の携帯機で往人の声を全編にわたって聞きたい方に向いています。',
  ],
  features: [
    ['日文', 'Japanese', '日本語'],
    ['日语全语音，含往人', 'Full Japanese voices including Yukito', '往人を含む日本語フルボイス'],
    ['UMD 数据可转存至记忆棒', 'UMD data transfer to Memory Stick', 'UMDデータのメモリースティック転送'],
    historical,
  ],
  links: [{ kind: 'official', ...releases.psp.source }],
}

const vitaEdition: Edition = {
  title: releases.vita.title,
  summary: [
    '寻找收录番外篇的旧掌机版时，请认准 PS Vita 版。',
    'Look for the Vita release if you want the side story on an earlier handheld.',
    '以前の携帯機で外伝も読みたい場合は、PS Vita版をご確認ください。',
  ],
  features: [
    ['日文', 'Japanese', '日本語'],
    ['日语配音', 'Japanese voices', '日本語音声あり'],
    ['收录视觉小说版《初空之章》', 'First Sky Chapter in visual novel form', 'ビジュアルノベル版「初空の章」収録'],
    historical,
  ],
  links: [{ kind: 'official', ...releases.vita.source }],
}

function dated(edition: Edition, date: string): Edition {
  const [zh, en, ja] = edition.summary
  const released = new Date(date)
  const line = (locale: string) => released.toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'UTC' }) + '\n'
  return { ...edition, summary: [line('zh') + zh, line('en-US') + en, line('ja') + ja] }
}

const legacyFeatures: Features = [
  ['日文', 'Japanese', '日本語'],
  [
    'Windows 无配音，PSP 和 Vita 有配音',
    'Unvoiced on Windows, voiced on PSP and Vita',
    'Windows版は音声なし、PSP版とVita版は音声あり',
  ],
  ['Vita 收录《初空之章》', 'First Sky Chapter on Vita', 'Vita版に「初空の章」を収録'],
  historical,
]

export const buyingGuide = {
  related: ['延伸聆听', 'Related listening', '関連音楽'],
  albums: [releases.ost, releases.piano, releases.anniversary].map(({ title, source }) => ({ title, url: source.url })),
  faq: ['购买前常见问题', 'Before you buy', '購入前によくある質問'],
  questions: [
    {
      heading: ['能切换配音语言吗？', 'Can I change the spoken language?', '音声も切り替えられますか？'],
      body: [
        '切换的是文字、设置和手册。Steam 和 Switch 的语音均为日语。',
        'You can change the text, settings and manual. Voices on Steam and Switch are in Japanese.',
        '切り替わるのは本文、設定、マニュアルです。Steam版とSwitch版の音声は日本語のみです。',
      ],
    },
    {
      heading: ['哪里能读《初空之章》？', 'Where can I read First Sky Chapter?', '「初空の章」はどこで読めますか？'],
      body: [
        'Steam、Switch 和 PS Vita 版都收录了这篇番外。能否进入请看游戏标题画面。',
        'Steam, Switch and PS Vita include it. Check the title screen for access.',
        'Steam版、Switch版、PS Vita版に収録されています。開始できるかはタイトル画面でご確認ください。',
      ],
    },
    {
      heading: ['如何回看选项？', 'How do I revisit a choice?', '選択肢を見直すには？'],
      body: [
        '先另存一档。英文手册第 3 页列出 Q / E 切换至上一个或下一个选项或章节，S 或 F1 快速存档，F2 快速读档，L 按英文、简中、日文循环切换。',
        'Keep a separate save first. Page 3 of the English manual lists Q / E for the previous or next choice or chapter, S or F1 for quicksave, F2 for quickload and L to cycle English, Simplified Chinese and Japanese.',
        '先に別の枠へセーブしてください。英語版マニュアルの3ページによると、QとEで前後の選択肢や章に移動し、SまたはF1でクイックセーブ、F2でクイックロードできます。Lで英語、簡体字中国語、日本語の順に切り替わります。',
      ],
    },
    {
      heading: ['旧版也能照着选吗？', 'Can I follow this guide on another edition?', 'ほかの版でも使えますか？'],
      body: [
        '先核对章节、日期和选项顺序。全年龄纪念版（ME）的蛋糕分支会额外检查第 53 项继承数据（F352），核对过的路线都无需改选。ME 标题脚本（9032）中的解锁条件不能证明 Steam 版如何开放各篇。跨版本存档兼容性和成就仍未核验。',
        'Compare the chapter, date and answer order first. The all-ages Memorial Edition (ME) checks an extra value at the cake scene (carry slot 53, F352). The same choices worked on the paths tested. ME’s title script (9032) cannot confirm how Steam unlocks chapters. Save compatibility and achievements across editions remain unverified.',
        'まず章、日付、選択肢の順を比べてください。全年齢版メモリアルエディション（ME）ではケーキの場面で引き継ぎデータの53番（F352）も確認しますが、照合した経路では同じ選択で進めました。MEのタイトル画面のスクリプト（9032）からはSteam版の各編の開放条件までは分かりません。版をまたぐセーブの互換性や実績は未確認です。',
      ],
    },
  ] satisfies EditorialBundle['intro'],
  reminder: [
    '价格、销售地区和系统要求请以所选地区的商店为准。',
    'Check the store for your region’s price, availability and system requirements.',
    '価格、販売地域、動作環境は各地域のストアでご確認ください。',
  ],
}

// The axiom audit covers AIR and Kanon together. It is separate from the per-game report.
const suiteTheorems = 850

export const editorial: EditorialBundle = {
  intro: [
    {
      heading: ['第一次来到海边小镇', 'A first visit to the seaside town', '初めての海辺の町'],
      body: [
        '建议先读 DREAM 篇的佳乃、美凪、观铃，再读 SUMMER 篇和以鸟的视角展开的 AIR 篇，最后读初空之章。把观铃放在 DREAM 最后，换个视角重访这个夏天时，更容易记起前几天的小事。这个顺序仅供参考，请在游戏标题画面确认哪些章节可以进入。',
        'In DREAM, try Kano, Minagi and then Misuzu. Read SUMMER next, revisit the town through a bird’s eyes in AIR and save First Sky (Hatsuzora) for last. Finishing DREAM with Misuzu keeps the little details fresh when you revisit those days. This is a suggested order. Check the title screen for available chapters.',
        'DREAM編は佳乃、美凪、観鈴の順がおすすめです。続いてSUMMER編、鳥の視点で町を再訪するAIR編と読み、最後に初空の章をお楽しみください。観鈴をDREAM編の最後にすると、同じ日々を別の視点でたどるときに、小さな出来事も思い出しやすくなります。各編を選べるかどうかはタイトル画面でご確認ください。',
      ],
    },
    {
      heading: ['对照选项，记录进度', 'Match a choice and record it', '選択肢を照合して記録する'],
      body: [
        '#7 是攻略里的固定编号，也是 DREAM 的第一处选择。#7.1 指第一项「想想别的办法」。请按日期和选项顺序对照游戏。攻略会根据已知记录判断分支。在「我的攻略」选定目标后，流程图会标出建议路线。保留必选项，按实际选择记录。错过目标时可按提示读档。攻略记录和游戏存档分开保存。',
        'Menu numbers are fixed across chapters. DREAM starts at #7, and #7.1 means its first answer, “Try something else”. Match the date and answer order. The guide checks conditions using known history. Choose a goal in My Guide to highlight a path. Keep required answers and record what you actually chose. If you miss a goal, use the checkpoint to find your game save. The guide keeps a separate log.',
        '番号は全編共通です。DREAM編の最初の選択が#7で、#7.1は一番上の「別の手を考える」を指します。日付と順番をゲームと照らし合わせてください。分岐は分かっている履歴に応じて判定されます。マイガイドで目標を選ぶと図におすすめの道筋が表示されます。必須の選択肢を確認し、実際に選んだ順に記録してください。目標を逃したら案内を参考にゲームのセーブを読み込んでください。攻略の記録は別に保存されます。',
      ],
    },
    {
      heading: ['7月18日、19日 · 钱和作业', 'July 18–19 · Money and homework', '7月18日・19日 お金と宿題'],
      body: [
        '18日如实说明钱的用途（#10.1）。19日若出现暑假作业（#25），选「帮忙」。没遇到这道题就继续。',
        'On the 18th, tell the truth about the money (#10.1). On the 19th, choose “Help out” if the homework question (#25) appears. If you never see it, keep going.',
        '18日はお金の使い道を正直に答えます（#10.1）。19日に夏休みの宿題（#25）の選択が出たら「手伝う」を選んでください。出なければそのまま進めます。',
      ],
    },
    {
      heading: ['7月20日、21日 · 丝带和地图', 'July 20–21 · Bandana and map', '7月20日・21日 バンダナと地図'],
      body: [
        '20日询问丝带，给小狗表演。21日答应买玩偶，让观铃补画地图，再相信她的标注。',
        'On the 20th, ask about the bandana and perform for the dog. On the 21st, promise the toy, let Misuzu add to the map and trust her notes.',
        '20日はバンダナについて尋ね、犬に芸を見せます。21日はぬいぐるみを買ってあげると約束し、観鈴に地図を書き足してもらって、その書き込みを信じてください。',
      ],
    },
    {
      heading: ['7月22日 · 存档 A（桥边）', 'July 22 · Save A at the bridge', '7月22日 セーブA（橋）'],
      body: [
        '在校门口答应观铃。相扑后说有空，给佳乃表演，再和观铃一起回家。晚上散步，在桥边 #67 选择前存档 A。先选 #67.2 过桥。以后读档 A 走观铃线时，选 #67.1 折返，23日选 #87.2 陪她玩捉迷藏。',
        'Agree at the gate, say you’re free after sumo, perform for Kano and walk home with Misuzu. Take an evening walk. Save in slot A before #67 and cross with #67.2. For Misuzu, load A, turn back with #67.1 and play hide-and-seek on the 23rd with #87.2.',
        '校門で観鈴の頼みを聞き、相撲の後で暇だと答え、佳乃に芸を見せてから観鈴と帰ります。夜の散歩で橋の選択（#67）の前にセーブAを作り、#67.2で橋を渡ります。観鈴ルートに進むときはAを読み込み、#67.1で引き返し、23日に#87.2でかくれんぼをしてください。',
      ],
    },
    {
      heading: [
        '7月23日至25日 · 存档 B（人偶）',
        'July 23–25 · Save B before the doll',
        '7月23日～25日 セーブB（人形）',
      ],
      body: [
        '23日留在镇上，24日谢绝诊所的留饭，25日帮忙搬米。保留 A，在 #95 前存档 B。走佳乃线选 #95.2，不交人偶。走美凪线读档 B，选 #95.1 交出人偶。两条线都要在 #98 选第一项「不再提及丝巾的事」。',
        "Stay in town on the 23rd, decline the clinic meal on the 24th and help with the rice on the 25th. Keep A and save in slot B before #95. Keep the doll (#95.2) for Kano. Load B and hand it over (#95.1) for Minagi. On both paths, choose “Don't ask about the bandana” (#98.1).",
        '23日は町に残り、24日は診療所の食事を断り、25日は米袋を運びます。Aを残し、#95の前にセーブBを作ります。佳乃なら人形を渡しません（#95.2）。美凪ならBを読み込んで渡します（#95.1）。どちらも#98.1「バンダナにはもう触れない」を選んでください。',
      ],
    },
    {
      heading: ['19日的故事，20日的小路', 'A story on the 19th, an alley on the 20th', '19日の昔話と20日の小道'],
      body: [
        'DREAM 篇7月19日若遇到 #25 就选「帮忙」。晚上拒演，听晴子讲故事，再用这一轮通关观铃线。鸟篇若沿用这段经历，7月20日散步或等待都能走小路。没听过也能通关鸟篇。记不清就把经历设为未知，先比较两种走法。23日的厨房和卧室还要另查 DREAM 篇打扫时的选择。',
        'On July 19 in DREAM, choose “Help out” if #25 appears. Decline the evening act, listen to Haruko and clear Misuzu on that run. If AIR uses that history, both walking and waiting reveal the alley on July 20. You can finish AIR without it. Unsure? Leave history unknown to compare both plans. The kitchen and bedroom on the 23rd also depend on your DREAM cleaning choices.',
        'DREAM編の7月19日に#25が出たら「手伝う」を選んでください。夜は芸を断って晴子の話を聞き、その周回で観鈴ルートをクリアします。その履歴を引き継ぐと、AIR編の7月20日は散歩しても待っても小道が現れます。話を聞いていなくてもクリアできます。覚えていなければ履歴を「不明」にして両方の手順を比べてください。23日の台所と寝室の場面は、DREAM編の掃除中の選択もご確認ください。',
      ],
    },
    {
      heading: ['三个没有剧情标记的终点', 'Three stops without story markers', '物語の印が付かない三つの中断'],
      body: [
        '佳乃线连续两次推辞诊所的工作会提前结束，第二次改口就能留下。鸟篇一开始站着不动也会结束，要跟上少女。另一处中断可能在纸片后，也可能在回忆时。20日晚调查夜空，22日再选回忆，就能避开这个终点。',
        'Turning down the clinic twice ends Kano’s run early. Take back the refusal the second time. In AIR, follow the girl at the start to avoid stopping on the spot. The other AIR stop can follow the paper scene or the memory choice. Investigate the sky on the 20th and revisit the memory on the 22nd to avoid both paths to it.',
        '佳乃ルートで診療所の仕事を二度断ると、そこで物語が終わります。二度目に冗談だと言えば残れます。AIR編の冒頭では立ち止まらずに少女を追ってください。もう一つの中断は紙切れの場面の後か、回想の選択で起こります。20日の夜に空を確かめ、22日にもう一度思い出すと避けられます。',
      ],
    },
  ],
  timelineScope: [
    '游戏以日本发行日为主，Steam 按商店所列日期。部分移植和更新日期来自 VNDB 档案。',
    'Game dates follow the Japanese release. Steam uses the store date. VNDB documents some port and update dates.',
    'ゲームは原則として日本の発売日、Steamはストアの表示日を掲載しています。一部の移植版と更新の日付はVNDBの記録に基づきます。',
  ],
  timeline: Object.values(releases),
  staff: staffGroups.flatMap((group) => group.rows),
  staffGroups,
  editions: [
    dated(steamEdition, releases.steam.date),
    dated(switchEdition, releases.switch.date),
    dated(firstEdition, releases.first.date),
    dated(pspEdition, releases.psp.date),
    dated(vitaEdition, releases.vita.date),
  ],
  comparisonRows: [
    {
      feature: ['版本', 'Edition', '版'],
      steam: same('Windows (Steam HD)'),
      switch: switchEdition.title,
      legacy: same('Windows / PSP / PS Vita'),
    },
    ...editionFeatures.map((feature, index) => ({
      feature,
      steam: steamEdition.features[index]!,
      switch: switchEdition.features[index]!,
      legacy: legacyFeatures[index]!,
    })),
  ],
  about: {
    sections: [
      {
        heading: ['如何使用本站', 'Using this guide', 'この攻略の使い方'],
        body: [
          '这是一份非官方玩家攻略。我们希望你能先认出眼前的选项，再按需了解选择带来的变化。游玩顺序、条件名称和读档建议由编辑撰写。',
          'This unofficial fan guide helps you recognize the choice on screen before you decide how much of its effect to reveal. The suggested order, condition names and advice on reloading are editorial judgments.',
          '有志による非公式の攻略です。まず目の前の選択肢を確かめ、必要なときだけ結果を読めるようにしています。攻略順、条件の名前、ロードの提案は編集上の判断です。',
        ],
      },
      {
        heading: ['从脚本到流程图', 'From script to chart', 'スクリプトから図へ'],
        body: [
          `我们从 Steam 构建 ${report.build} 的脚本提取分支和选项，按场景、字节位置和原始顺序核对三种语言。编辑整理流程图与说明，构建工具把核对过的资料编译成本站使用的卡片和路线。`,
          `We extract decisions and choices from the script in Steam build ${report.build}. We match the three languages by scene, byte offset and answer order. Editors organize the chart and notes. The site compiler turns the checked catalog into cards and routes.`,
          `Steamビルド${report.build}のスクリプトから分岐と選択肢を取り出し、シーン、バイト位置、選択肢の順で3言語を照合します。図と解説を編集し、確認した資料からサイトのカードと経路を生成します。`,
        ],
      },
      {
        heading: ['三项文字相同，该记哪项？', 'Which identical answer should I record?', '同じ答えが三つ並んだら？'],
        body: [
          '7 月 23 日吸管旁的三个回答在三种语言里都一样。请按实际位置记录。模型中它们会合流，攻略仍为每项保留原位。',
          'On July 23, all three replies by the straw look alike in each language. Record the position you picked. The paths rejoin in the model, and the guide keeps all three positions.',
          '7月23日のストローの場面では、どの言語でも三つの答えが同じ文面です。実際に選んだ位置を記録してください。モデル上で合流しても、攻略では三つの位置を区別します。',
        ],
      },
      {
        heading: ['怎样核对一条路线？', 'How do we check a route?', '経路はどう確認しますか？'],
        body: [
          'Python 列出从指定起点出发的一串回答，这就是一条重放见证。Lean 4 检查器在脚本模型中按顺序重放，核对分支和终点。我们把完整结果与固定报告比较。多条记录可以到达同一终点。',
          'Python supplies a starting state and an ordered list of answers. This example is called a witness. A Lean 4 checker replays it in the script model and checks branches and exits. We compare the complete result with the pinned report. Many examples can reach the same exit.',
          'Pythonで開始状態と回答の列を用意します。これが経路を実際にたどれることを示す例です。Lean 4の検査器でモデル上の分岐と到達先を順に確認し、結果全体を基準レポートと照合します。同じ終点に至る例も複数あります。',
        ],
      },
      {
        heading: [
          '与全年龄纪念版（ME）交叉核验',
          'Cross-check against the all-ages Memorial Edition (ME)',
          '全年齢版メモリアルエディション（ME）との照合',
        ],
        body: [
          '我们用 ME 的 RealLive 脚本独立重放了 Steam 版所有可对照的选择序列。1,047 条记录（AIR 433 条，Kanon 614 条）的菜单顺序、选项顺序和路线终点全部吻合。共核对了 56,560 次菜单访问（含重复），分支走向、AIR 的选择继承和 Kanon 的分数门槛也与攻略相符。此次核验未发现 Steam 攻略错误。ME 未收录《初空之章》，因此另两条记录无法对照。',
          'We independently replayed all 1,047 comparable Steam witnesses against the RealLive scripts from ME (433 for AIR and 614 for Kanon). Every replay matched the menu sequence, answer order and route exit. Across 56,560 menu visits including repeats, the checks also confirmed branch directions, how AIR carries choices forward and where Kanon sets score thresholds. We found no errors in the Steam guides. Two further AIR witnesses start in First Sky Chapter, which ME lacks.',
          'MEのRealLiveスクリプトを使い、Steam版と比較できる回答列を独立に再生しました。全1,047件（『AIR』433件、『Kanon』614件）で、選択画面が現れる順序、選択肢の並び、経路の終点が一致しました。繰り返しを含めて延べ56,560回の選択画面を照合し、分岐先や『AIR』での選択の引き継ぎ、『Kanon』の得点条件も確認しました。今回の照合ではSteam版の攻略に誤りは見つかりませんでした。MEには「初空の章」がないため、同章から始まる残り2件は比較できませんでした。',
        ],
      },
      {
        heading: ['定理说明什么？', 'What does a theorem add?', '定理で何が分かりますか？'],
        body: [
          '重放能举出一条走得通的路。定理则说明，在模型的前提下，某条规则为什么对所有符合条件的情况都成立。例如，若某个回答被判定为到达目标所必需，省去它就无法到达该目标。',
          'A replay shows one way through. A theorem explains why a rule holds for every case that satisfies its assumptions. For instance, if a pick is established as required for a goal, no path to that goal in the model can omit it.',
          '再生例からは一つの通り方が分かります。定理は前提を満たすすべての場合に規則が成り立つことを示します。例えば、目標に必須と判定された回答を省くと、モデル上ではその目標に到達できません。',
        ],
      },
      {
        heading: ['哪些事还要回游戏确认？', 'What should I check in the game?', 'ゲーム内で何を確認しますか？'],
        body: [
          '模型以能进入各篇为前提。观铃通关可提供一份继承记录，7 月 19 日的选择可能影响鸟的视角。标题画面何时开放各篇、实际载入哪份经历，请回游戏确认。SUMMER 篇和《初空之章》没有需要作答的菜单。',
          'The model assumes you can enter each chapter. A Misuzu clear can supply a history, and a July 19 decision can carry into the bird’s story. Check chapter access and which history loads in the game. SUMMER and First Sky Chapter have no answer menus.',
          '各編に入れることを前提にしています。観鈴クリア時の履歴から7月19日の選択が鳥の視点に引き継がれる場合があります。各編の解放状況と実際に読み込まれる履歴はゲーム内でご確認ください。SUMMER編と「初空の章」に選択肢はありません。',
        ],
      },
      {
        heading: ['证据的范围', 'Limits of the evidence', '検証の範囲'],
        body: [
          '脚本解包、提取过程、译文含义以及商业引擎的全部行为都在证明范围之外。脚本标记不能证明账号已获得成就。请在 Steam 核对成就，在游戏中检查图库和音乐。',
          'The proofs leave archive decoding, extraction, translation meaning and full engine behavior open. Script markers cannot confirm an award on your account. Check achievements in Steam and gallery and music progress in the game.',
          'アーカイブの展開や抽出、翻訳の意味、市販エンジンの動作全体は証明の対象外です。スクリプトの印だけでは実績の解除は分かりません。実績はSteamで、画像と音楽の収集状況はゲーム内でご確認ください。',
        ],
      },
      {
        heading: ['验证覆盖范围', 'Replay coverage', '再生例の範囲'],
        body: [
          `在模型允许的起点下，每个可达选项、终点和已观察到的分支走向都至少有一条重放记录。15 个终点中，12 个有标记，3 个会提前中断。脚本里另有一道含两个选项的菜单，从这些起点无法到达。AIR 和 Kanon 的 Steam 验证套件合计审计了 ${suiteTheorems} 条定理，重放次数按作品分别统计。`,
          `Every reachable answer, exit and observed branch outcome has a replay example. Of 15 exits, 12 have markers and three stop early. One further two-answer menu in the script is unreachable from the starting states in the model. The Steam audit covers ${suiteTheorems} theorems across AIR and Kanon. Replay totals are per game.`,
          `想定した開始状態から到達できる各選択肢と終点、確認した各分岐先には、それぞれ再生例があります。15の終点のうち12か所に印があり、3か所は途中で終了します。ほかに二択が1問ありますが、想定した開始状態からは到達できません。Steam版の監査対象は『AIR』と『Kanon』で合計${suiteTheorems}件の定理です。再生例は作品ごとに数えています。`,
        ],
      },
      {
        heading: ['本站来源与游戏版权', 'Origins and game rights', '出典とゲームの権利'],
        body: [
          '验证工具和模型源自 Kagami 的 clannad.moe 项目。游戏原文、图像、音乐、名称和商标的权利归各自权利人所有。',
          'The verification tools and models originated in Kagami’s clannad.moe project. Game text, art, music, names and trademarks remain with their respective owners.',
          '検証ツールとモデルはKagamiのclannad.moeに由来します。ゲーム本文、画像、音楽、名称、商標の権利は各権利者に帰属します。',
        ],
      },
    ],
    verification: [
      { label: ['Steam 应用编号', 'Steam app ID', 'SteamアプリID'], value: same(air.app) },
      { label: ['核验的 Steam 构建', 'Steam build checked', '検証したSteamビルド'], value: same(report.build) },
      {
        label: ['可达菜单', 'Reachable menus', '到達可能な選択画面'],
        value: same(Object.keys(report.optionWitnessIndexes).length),
      },
      { label: ['可达选项', 'Reachable answers', '到達可能な選択肢'], value: same(report.options) },
      { label: ['终点', 'Exits', '終点'], value: same(report.exits) },
      {
        label: ['已重放的选择序列', 'Replayed choice sequences', '再生した回答列'],
        value: same(report.executableWitnesses),
      },
      { label: ['已核对的分支走向', 'Observed branch outcomes', '確認した分岐先'], value: same(report.guardArms) },
      {
        label: ['已编入索引的事件', 'Indexed events', '索引に収録したイベント'],
        value: same(Object.keys(report.eventWitnessIndexes).length),
      },
      {
        label: ['两作共同审计的定理', 'Audited theorems across both games', '2作品を合わせた監査済み定理'],
        value: same(suiteTheorems),
      },
    ],
    licenses: [
      { label: ['本站代码', 'Site code', 'サイトのコード'], value: same('MIT') },
      {
        label: ['原创攻略资料', 'Original guide content', '独自の攻略資料'],
        value: same('CC BY-NC-SA 4.0'),
        url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
      },
    ],
    errata: {
      body: [
        '请写明作品、平台、构建号、语言、章节或日期、选项编号、此前的通关情况，以及预期和实际结果。资料页有误时，请附上页面标题和出处。请勿附上游戏文件、整段剧本、个人存档或账号信息。目前可以复制勘误内容，本站不会自动发送。',
        'Include the game, platform, build, language, chapter or day, choice number, prior clears and expected versus observed result. For editorial errors, give the page title and source. Please leave out game files, transcripts, personal saves and account details. You can copy the details for now. This page sends nothing automatically.',
        '作品名、機種、ビルド、言語、章や日付、選択肢番号、クリア状況、予想と実際の結果をお知らせください。資料の誤りにはページ名と出典を添えてください。ゲームファイル、台本、個人のセーブやアカウント情報は送らないでください。現在は訂正内容をコピーできます。このページから自動送信はしません。',
      ],
      template: [
        `作品　AIR\n构建　${report.build}\n语言　zh\n页面　关于本站与验证方法\n平台\n章节或日期\n选项编号\n通关记录\n预期结果\n实际结果\n出处`,
        `Game — AIR\nBuild — ${report.build}\nLanguage — en\nPage — About this guide and verification\nPlatform\nChapter or day\nChoice number\nPrior clears\nExpected result\nActual result\nSource`,
        `作品名　AIR\nビルド　${report.build}\n言語　ja\nページ　この攻略と検証について\n機種\n章または日付\n選択肢番号\nクリア状況\n予想\n実際の結果\n出典`,
      ],
    },
    sources: [
      {
        label: ['查看工具来源', 'View the original tools', 'ツールの由来を見る'],
        url: 'https://github.com/KagamiChan/clannad.moe/tree/69bb50cf161e6d99b1de66a18550c57407aff74a',
      },
      sources.key,
      sources.steam,
      sources.nintendo,
      sources.archive,
      sources.specials,
    ],
  },
}

export const loadEditorial = () => editorial
