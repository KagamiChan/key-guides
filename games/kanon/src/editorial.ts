import { readFileSync } from 'node:fs'
import { catalogSchema, type EditorialBundle, type localized } from '@key-guides/model'
import { kanon } from './policy.ts'

export type KanonText = Parameters<typeof localized>[0]

// Outside the save forks the roadmap takes the first answer, except at these menus.
export const secondAnswers = {
  start: [6, 10, 12, 17, 22, 26],
  school: [39, 44, 65, 70, 81, 84, 99, 110],
  home: [34, 45, 58, 59, 65, 71, 81, 131, 155, 156],
}

function section(heading: KanonText, body: KanonText) {
  return { heading, body }
}

function same(value: string): KanonText {
  return [value, value, value]
}

type Milestone = EditorialBundle['timeline'][number]
type Source = NonNullable<Milestone['source']>

const sources = {
  key: {
    label: ['Key 版本目录', 'Key edition catalog', 'Key製品情報'],
    url: 'https://key.visualarts.gr.jp/product/kanon/',
  },
  steam: {
    label: ['Steam 商品页', 'Steam listing', 'Steamストア'],
    url: 'https://store.steampowered.com/app/2850310/Kanon/',
  },
  manual: {
    label: ['Kanon 操作手册', 'Kanon controls manual', 'Kanon操作マニュアル'],
    url: 'https://store.steampowered.com/manual/2850310',
  },
  nintendoJP: {
    label: ['任天堂日本商品页', 'Nintendo Japan', '任天堂の製品情報（日本）'],
    url: 'https://store-jp.nintendo.com/item/software/D70010000059851',
  },
  nintendoUS: {
    label: ['任天堂美国商品页', 'Nintendo US', '任天堂の製品情報（米国）'],
    url: 'https://www.nintendo.com/us/store/products/kanon-switch/',
  },
  toei: {
    label: ['东映动画播出记录', 'Toei broadcast record', '東映アニメーション放送記録'],
    url: 'https://lineup.toei-anim.co.jp/en/tv/kanon/',
  },
  toeiStaff: {
    label: ['东映动画制作人员', 'Toei series staff', '東映アニメーション制作陣'],
    url: 'https://lineup.toei-anim.co.jp/ja/tv/kanon/staff/',
  },
  toeiCast: {
    label: ['东映动画配音', 'Toei series cast', '東映アニメーション版キャスト'],
    url: 'https://lineup.toei-anim.co.jp/ja/tv/kanon/character/',
  },
  tbs: {
    label: ['TBS 播出记录', 'TBS broadcast dates', 'TBS放送記録'],
    url: 'https://www.tbs.co.jp/anime/kanon/03story/story.html',
  },
  tbsStaff: {
    label: ['TBS 制作与配音', 'TBS staff and cast', 'TBSスタッフ・キャスト'],
    url: 'https://www.tbs.co.jp/anime/kanon/02stca/stca.html',
  },
  soundtrack: {
    label: ['Key Sounds Label · KSLA-0006', 'Key Sounds Label · KSLA-0006', 'Key Sounds Label・KSLA-0006'],
    url: 'https://key.soundslabel.com/ksl_html/ksl0006/ksl0006.html',
  },
  piano: {
    label: ['Key Sounds Label · KSLA-0010', 'Key Sounds Label · KSLA-0010', 'Key Sounds Label・KSLA-0010'],
    url: 'https://key.soundslabel.com/ksl_html/ksl0010/ksl0010.html',
  },
  recollections: {
    label: ['Key Sounds Label · KSLA-0003', 'Key Sounds Label · KSLA-0003', 'Key Sounds Label・KSLA-0003'],
    url: 'https://key.soundslabel.com/ksl_html/ksl0003/ksl0003.html',
  },
  anniversary: {
    label: ['Key Sounds Label · KSLA-0221', 'Key Sounds Label · KSLA-0221', 'Key Sounds Label・KSLA-0221'],
    url: 'https://key.soundslabel.com/ksl_html/ksl0221/ksl0221.html',
  },
  vndb: {
    label: ['VNDB 发行与署名档案', 'VNDB releases and credits', 'VNDB発売・制作記録'],
    url: 'https://vndb.org/v33',
  },
  dreamcast: {
    label: ['VNDB 主机版档案', 'VNDB console record', 'VNDB移植版記録'],
    url: 'https://vndb.org/r270',
  },
  update: {
    label: ['VNDB 更新记录', 'VNDB update record', 'VNDB更新記録'],
    url: 'https://vndb.org/r123866',
  },
  commons: {
    label: ['知识共享', 'Creative Commons', 'クリエイティブ・コモンズ'],
    url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  },
} satisfies Record<string, Source>

function release(date: string, tag: Milestone['tag'], source: Source, title: KanonText, summary: KanonText) {
  return { date, tag, title, summary, source }
}

const releases = {
  first: release(
    '1999-06-04',
    'pc',
    sources.key,
    ['Windows 初版', 'Original Windows release', 'Windows初版'],
    [
      'Key 的出道作在日本发行。初版面向成年玩家，没有角色配音。',
      'Key’s debut appeared in Japan as an adults-only game without character voices.',
      'Keyのデビュー作が日本で発売されました。初版は18歳以上向けで、キャラクター音声はありません。',
    ],
  ),
  allAges: release(
    '2000-01-07',
    'pc',
    sources.key,
    ['Windows 全年龄版', 'All-ages Windows edition', 'Windows全年齢対象版'],
    [
      '首个全年龄版支持 Windows 95 和 98，当时还没有角色语音。',
      'The first all-ages release ran on Windows 95 and 98 and still had no character voices.',
      '最初の全年齢対象版はWindows 95と98に対応しています。まだキャラクター音声はありません。',
    ],
  ),
  dc: release(
    '2000-09-14',
    'console',
    sources.dreamcast,
    ['Dreamcast 版', 'Dreamcast', 'ドリームキャスト版'],
    [
      'NEC Interchannel 推出有配音的主机版，美坂栞由小西宽子配音。',
      'NEC Interchannel brought character voices to the console edition, with Hiroko Konishi as Shiori Misaka.',
      'NECインターチャネルから音声付きで発売されました。美坂栞役は小西寛子です。',
    ],
  ),
  toei: release(
    '2002-01-31',
    'anime',
    sources.toei,
    ['东映动画电视版', 'Toei Animation TV series', '東映アニメーションのテレビ版'],
    [
      '首部电视动画共 13 集，私市淳为祐一配音。',
      'The first adaptation ran for 13 episodes, with Atsushi Kisaichi as Yuichi.',
      '最初のテレビアニメは全13話です。祐一役は私市淳が担当しました。',
    ],
  ),
  ps2: release(
    '2002-02-28',
    'console',
    sources.vndb,
    ['PlayStation 2 版', 'PlayStation 2', 'PlayStation 2版'],
    [
      '栞的配音沿用 Dreamcast 版的演员，和同年播出的电视动画不同。',
      'Shiori kept her Dreamcast voice in the game. The TV series that year cast a different actor.',
      '栞役はドリームキャスト版と同じです。同年のテレビアニメとは担当声優が異なります。',
    ],
  ),
  ost: release(
    '2002-10-25',
    'media',
    sources.soundtrack,
    ['《Kanon》原声带', 'Kanon Original SoundTrack', 'Kanon Original SoundTrack'],
    [
      '收录 22 首游戏配乐，以及《最后的遗憾》和《风所抵达的地方》的完整版。',
      'The album pairs 22 game instrumentals with full versions of Last regrets and Where the Wind Comes to Rest.',
      'ゲームのBGM全22曲と「Last regrets」「風の辿り着く場所」のフル版が収録されました。',
    ],
  ),
  arrangements: release(
    '2002-11-29',
    'media',
    sources.recollections,
    ['《回忆》改编精选', 'recollections', 'recollections'],
    [
      '重制的旧曲之外，还有 Lia 演唱的《最后的遗憾》原声改编版。',
      'Remastered arrangements share the album with Lia’s acoustic take on Last regrets.',
      '旧作のリマスター音源に加え、Liaが歌う「Last regrets」のアコースティック版も収録されています。',
    ],
  ),
  piano: release(
    '2003-12-28',
    'media',
    sources.piano,
    ['《再度感受》钢琴合辑', 'Re-feel', 'Re-feel'],
    [
      '十首实录钢琴曲选自《Kanon》和《AIR》，第一首是《约定》。',
      'Promise opens a collection of ten piano performances drawn from Kanon and AIR.',
      '『Kanon』と『AIR』の曲をピアノの生演奏で収録した全10曲のアルバムです。1曲目は「約束」です。',
    ],
  ),
  standard: release(
    '2004-11-26',
    'pc',
    sources.key,
    ['Windows 成人标准版', 'Windows Standard Edition for adults', 'Windows Standard Edition（18歳以上対象）'],
    [
      '这一版面向成年玩家，支持 Windows XP。',
      'Key released the adults-only edition with support for Windows XP.',
      'Windows XPに対応した18歳以上向けの版が発売されました。',
    ],
  ),
  standardAll: release(
    '2005-01-28',
    'pc',
    sources.key,
    ['Windows 全年龄标准版', 'All-ages Standard Edition', '全年齢版のStandard Edition'],
    [
      '同名标准版还有全年龄版本，购买旧盘时可按日期区分。',
      'The same edition name also appears on the all-ages release. Check the date when comparing discs.',
      '同じ名称の全年齢対象版も発売されました。中古のディスクは発売日で見分けられます。',
    ],
  ),
  kyo: release(
    '2006-10-05',
    'anime',
    sources.tbs,
    ['京都动画电视版', 'Kyoto Animation TV series', '京都アニメーションのテレビ版'],
    [
      '石原立也执导的新版共 24 集，播至 2007 年 3 月 15 日。祐一由杉田智和配音。',
      'Tatsuya Ishihara’s 24-episode adaptation ran through March 15, 2007. Tomokazu Sugita voiced Yuichi.',
      '石原立也監督の新作は2007年3月15日まで全24話が放送されました。祐一役は杉田智和です。',
    ],
  ),
  psp: release(
    '2007-02-15',
    'console',
    sources.vndb,
    ['PSP 版', 'PlayStation Portable', 'PSP版'],
    [
      '佐藤朱为栞配音，祐一也在部分场景开口说话。',
      'Akemi Sato voices Shiori in this edition, and Yuichi is voiced in selected scenes.',
      '栞役は佐藤朱です。祐一にも一部の場面で音声が付きました。',
    ],
  ),
  memorial: release(
    '2010-04-30',
    'pc',
    sources.key,
    ['Windows 纪念版', 'Windows Memorial Edition', 'Windowsメモリアルエディション'],
    [
      '全年龄纪念版支持 Windows 7，仍无角色配音。',
      'This all-ages reissue supports Windows 7 and retains the unvoiced presentation.',
      'Windows 7対応の全年齢対象版です。キャラクター音声はありません。',
    ],
  ),
  switch: release(
    '2023-04-20',
    'console',
    sources.nintendoJP,
    ['Nintendo Switch 日本版', 'Nintendo Switch in Japan', 'Nintendo Switch日本版'],
    [
      '高清插图按 Switch 屏幕重新调色。祐一只在部分场景有配音。',
      'The HD artwork was recolored for the Switch display. Yuichi speaks in selected scenes.',
      'HD画質のCGを本体の発色に合わせて調整しています。祐一の音声は一部の場面に限られます。',
    ],
  ),
  steam: release(
    '2024-06-19',
    'steam',
    sources.steam,
    ['Steam 高清版', 'Steam HD release', 'Steam HD版'],
    [
      'Windows 版首次加入角色配音，祐一仅部分场景有语音。正文和手册均可切换简中、英文、日文。',
      'Windows gained Japanese voices, with Yuichi voiced in selected scenes. Both text and manual switch between Simplified Chinese, English and Japanese.',
      'Windows版で初めてキャラクター音声が付きました。祐一は一部のみです。本文とマニュアルを簡体字中国語、英語、日本語に切り替えられます。',
    ],
  ),
  switchText: release(
    '2024-12-05',
    'console',
    sources.update,
    ['Switch 多语言更新', 'Switch language update', 'Switch版の多言語対応'],
    [
      '日本版从 2.0.0 起可将正文、设置与手册切换为简中或英文。',
      'Version 2.0.0 added English and Simplified Chinese to the Japanese edition’s story, settings and manual.',
      '日本版はVer.2.0.0以降で、本文、設定、マニュアルを英語や簡体字中国語に切り替えられます。',
    ],
  ),
  anniversary: release(
    '2024-12-14',
    'media',
    sources.anniversary,
    ['25 周年 16 位风格改编专辑', 'Kanon 16bit Arrangements', 'Kanon 16bit Arrangements'],
    [
      '十二首改编曲配上新绘的像素画，最后一首是《风所抵达的地方》。',
      'New pixel art accompanies twelve anniversary arrangements, closing with Where the Wind Comes to Rest.',
      '発売25周年に合わせて描き下ろしのドット絵と全12曲を収録しています。最後の曲は「風の辿り着く場所」です。',
    ],
  ),
  switchUs: release(
    '2025-02-14',
    'console',
    sources.nintendoUS,
    ['Switch 美国版', 'US Switch release', 'Switch米国版'],
    [
      '美国商店列出三种文字，并注明部分表达与日本版不同。',
      'The US listing includes all three text languages and flags differences in wording or presentation from the Japanese edition.',
      '米国のストアでは3言語の表示に対応し、日本版と一部の表現が異なると案内しています。',
    ],
  ),
}

function credit(role: KanonText, name: KanonText) {
  return { role, name }
}

const staffGroups: NonNullable<EditorialBundle['staffGroups']> = [
  {
    id: 'core',
    title: ['游戏主创', 'Game creators', 'ゲーム制作'],
    scope: [
      '游戏原作的主要制作人员，部分职务据发行档案补充。',
      'Selected game credits, with additional roles from the release archive.',
      'ゲームの主な制作陣です。一部の担当は発売記録をもとに補っています。',
    ],
    sources: [sources.nintendoJP, sources.nintendoUS, sources.vndb],
    rows: [
      credit(['企划', 'Planning', '企画'], ['久弥直树', 'Naoki Hisaya', '久弥直樹']),
      credit(['剧本', 'Scenario', '脚本'], ['久弥直树、麻枝准', 'Naoki Hisaya, Jun Maeda', '久弥直樹、麻枝 准']),
      credit(
        ['角色设计与原画', 'Character design and original art', 'キャラクターデザイン・原画'],
        ['樋上至', 'Itaru Hinoue', '樋上いたる'],
      ),
      credit(
        ['音乐', 'Music', '音楽'],
        ['折户伸治与 Key、OdiakeS', 'Shinji Orito with Key, OdiakeS', '折戸伸治 with Key、OdiakeS'],
      ),
      credit(
        ['配乐作曲（选录）', 'Selected score composers', '主な劇伴作曲'],
        ['折户伸治、麻枝准、OdiakeS', 'Shinji Orito, Jun Maeda, OdiakeS', '折戸伸治、麻枝 准、OdiakeS'],
      ),
      credit(['电脑绘图（选录）', 'Selected CG artist', 'CG（一部）'], ['樋上至', 'Itaru Hinoue', '樋上いたる']),
      credit(['场景背景', 'Event backgrounds', 'イベント背景'], same('EIJI')),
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
    sources: [sources.nintendoJP, sources.nintendoUS, sources.steam, sources.vndb],
    rows: [
      credit(['月宫亚由', 'Ayu Tsukimiya', '月宮あゆ'], ['堀江由衣', 'Yui Horie', '堀江由衣']),
      credit(['水濑名雪', 'Nayuki Minase', '水瀬名雪'], ['国府田麻理子', 'Mariko Kouda', '國府田マリ子']),
      credit(['泽渡真琴', 'Makoto Sawatari', '沢渡真琴'], ['饭冢雅弓', 'Mayumi Iizuka', '飯塚雅弓']),
      credit(['美坂栞', 'Shiori Misaka', '美坂栞'], ['佐藤朱', 'Akemi Sato', '佐藤朱']),
      credit(['川澄舞', 'Mai Kawasumi', '川澄舞'], ['田村由香里', 'Yukari Tamura', '田村ゆかり']),
      credit(['仓田佐祐理', 'Sayuri Kurata', '倉田佐祐理'], ['川上伦子', 'Tomoko Kawakami', '川上とも子']),
      credit(['美坂香里', 'Kaori Misaka', '美坂香里'], ['川澄绫子', 'Ayako Kawasumi', '川澄綾子']),
      credit(['水濑秋子', 'Akiko Minase', '水瀬秋子'], ['皆口裕子', 'Yuko Minaguchi', '皆口裕子']),
      credit(['天野美汐', 'Mishio Amano', '天野美汐'], ['坂本真绫', 'Maaya Sakamoto', '坂本真綾']),
      credit(['北川润', 'Jun Kitagawa', '北川潤'], ['关智一', 'Tomokazu Seki', '関智一']),
      credit(['久濑', 'Kuze', '久瀬'], ['神谷浩史', 'Hiroshi Kamiya', '神谷浩史']),
      credit(
        ['相泽祐一（仅部分场景）', 'Yuichi Aizawa (selected scenes)', '相沢祐一（一部の場面のみ）'],
        ['杉田智和', 'Tomokazu Sugita', '杉田智和'],
      ),
    ],
  },
  {
    id: 'songs',
    title: ['游戏主题曲与插曲', 'Game songs', 'ゲームの主題歌・挿入歌'],
    scope: [
      '以下为彩菜演唱的游戏原曲。Lia 演唱的是另行收录的改编版。',
      'Ayana sings the original game themes. Lia’s recording on recollections is an arrangement.',
      'ゲームの原曲は彩菜が歌っています。『recollections』に収録されたLiaの歌唱はアレンジ版です。',
    ],
    columns: [
      ['曲目', 'Song', '曲名'],
      ['演唱与创作', 'Performers and writers', '歌・制作'],
    ],
    sources: [sources.soundtrack, sources.recollections, sources.vndb, sources.tbsStaff],
    rows: [
      credit(
        ['片头曲《最后的遗憾》（Last regrets）', 'Opening · Last regrets', '主題歌「Last regrets」'],
        [
          '彩菜演唱，麻枝准作词作曲，高濑一矢编曲',
          'Vocals by Ayana, words and music by Jun Maeda, arrangement by Kazuya Takase',
          '歌・彩菜、作詞・作曲・麻枝 准、編曲・高瀬一矢',
        ],
      ),
      credit(
        [
          '片尾曲《风所抵达的地方》（風の辿り着く場所）',
          'Ending · Where the Wind Comes to Rest (風の辿り着く場所)',
          'エンディング「風の辿り着く場所」',
        ],
        [
          '彩菜演唱，麻枝准作词，折户伸治作曲，高濑一矢编曲',
          'Vocals by Ayana, lyrics by Jun Maeda, music by Shinji Orito, arrangement by Kazuya Takase',
          '歌・彩菜、作詞・麻枝 准、作曲・折戸伸治、編曲・高瀬一矢',
        ],
      ),
    ],
  },
  {
    id: 'adaptations',
    title: ['动画改编', 'Screen adaptations', 'アニメ化作品'],
    scope: [
      '两部电视动画的制作与配音分别列出。',
      'The two TV adaptations have separate production and voice credits.',
      'テレビアニメ2作品の制作陣と配役を分けて紹介します。',
    ],
    columns: [
      ['作品', 'Series', '作品'],
      ['制作与配音', 'Staff and cast', 'スタッフ・キャスト'],
    ],
    sources: [sources.toeiStaff, sources.toeiCast, sources.tbsStaff],
    rows: [
      credit(
        ['东映动画电视版（2002）', 'Toei Animation TV series (2002)', 'テレビ版（2002年・東映アニメーション）'],
        [
          '总导演伊藤尚往，祐一由私市淳配音，栞由佐藤朱配音',
          'Chief director Naoyuki Ito, Yuichi voiced by Atsushi Kisaichi, Shiori by Akemi Sato',
          'チーフディレクター・伊藤尚往、相沢祐一役・私市淳、美坂栞役・佐藤朱',
        ],
      ),
      credit(
        [
          '京都动画电视版（2006–2007）',
          'Kyoto Animation TV series (2006–07)',
          'テレビ版（2006～2007年・京都アニメーション）',
        ],
        [
          '导演石原立也，系列构成及编剧志茂文彦，祐一由杉田智和配音',
          'Directed by Tatsuya Ishihara, series composition and script by Fumihiko Shimo, Yuichi voiced by Tomokazu Sugita',
          '監督・石原立也、シリーズ構成・脚本・志茂文彦、相沢祐一役・杉田智和',
        ],
      ),
    ],
  },
  {
    id: 'ports',
    title: ['移植与发行', 'Ports and publishing', '移植・発売'],
    scope: [
      '各平台的发行方按版本列出。',
      'Publishing credits are specific to each platform.',
      '機種ごとに発売元を掲載しています。',
    ],
    sources: [sources.steam, sources.nintendoJP, sources.dreamcast],
    rows: [
      credit(
        ['Steam 开发与发行', 'Steam developer and publisher', 'Steam版'],
        [
          'VISUAL ARTS/Key 开发，VISUAL ARTS 发行',
          'Developed by VISUAL ARTS/Key, published by VISUAL ARTS',
          '開発・VISUAL ARTS/Key、発売・VISUAL ARTS',
        ],
      ),
      credit(['Switch 发行', 'Switch publisher', 'Switch版発売'], ['PROTOTYPE', 'PROTOTYPE', 'プロトタイプ']),
      credit(
        ['Dreamcast 发行', 'Dreamcast publisher', 'ドリームキャスト版発売'],
        ['NEC Interchannel', 'NEC Interchannel', 'NECインターチャネル'],
      ),
    ],
  },
  {
    id: 'localization',
    title: ['语言版本', 'Language editions', '各言語版'],
    scope: [
      '译制署名节选自档案，未区分具体构建。',
      'Selected translation credits from the archive apply to language editions. Individual builds are unspecified.',
      '資料から各言語版の翻訳担当を抜粋しています。個別のビルドとの対応は未確認です。',
    ],
    sources: [sources.vndb],
    rows: [
      credit(
        ['英文翻译（档案署名）', 'English translation (archive credit)', '英訳（資料掲載分）'],
        same('Active Gaming Media, Inc.'),
      ),
      credit(
        ['简中翻译（部分署名）', 'Simplified Chinese translation (selected credit)', '簡体字中国語訳（抜粋）'],
        same('KANAHATO Co., Ltd.'),
      ),
      credit(
        ['英文本地化（选录）', 'English localization (selected credits)', '英語ローカライズ（抜粋）'],
        [
          'Andy Klim、Jenn Forsyth、Natalie Hurst、Phuah Hwee Mian',
          'Andy Klim, Jenn Forsyth, Natalie Hurst, Phuah Hwee Mian',
          'Andy Klim、Jenn Forsyth、Natalie Hurst、Phuah Hwee Mian',
        ],
      ),
    ],
  },
]

const comparisonRows: NonNullable<EditorialBundle['comparisonRows']> = [
  {
    feature: ['文字', 'Text', '表示言語'],
    steam: [
      '简中、英文、日文，含设置与手册',
      'Simplified Chinese, English and Japanese, including settings and manual',
      '簡体字中国語・英語・日本語（設定とマニュアルを含む）',
    ],
    switch: [
      '日本版自带日文，使用简中或英文需更新至 2.0.0 或更高版本',
      'On the Japanese release, update to 2.0.0 or later to use Simplified Chinese or English alongside Japanese.',
      '日本版で日本語に加えて簡体字中国語や英語を使うには、Ver.2.0.0以降に更新してください。',
    ],
    legacy: ['日文（日本发行版）', 'Japanese in the original Japanese releases', '日本発売版は日本語'],
  },
  {
    feature: ['日语配音', 'Japanese voices', '日本語音声'],
    steam: [
      '日语全语音，祐一仅部分场景',
      'Full Japanese voices, with Yuichi voiced only in selected scenes',
      '日本語フルボイス、祐一のみ一部',
    ],
    switch: [
      '日语全语音，祐一仅部分场景',
      'Full Japanese voices, with Yuichi voiced only in selected scenes',
      '日本語フルボイス、祐一のみ一部',
    ],
    legacy: [
      'Windows 无配音，Dreamcast 和 PSP 有部分配音',
      'Unvoiced on Windows, partial voices on Dreamcast and PSP',
      'Windows版は音声なし、ドリームキャスト版とPSP版は一部音声あり',
    ],
  },
  {
    feature: ['画面与附加内容', 'Visuals and extras', '画面・追加内容'],
    steam: [
      '高清画面，针对 LED 显示器重新调色',
      'HD with colors retouched for LED displays',
      'HD画質、LED液晶向けの色調整',
    ],
    switch: ['高清插图为 Switch 屏幕重新调色', 'HD artwork recolored for Switch', 'HD画質、Switch向けの色調整'],
    legacy: [
      '初版为成人版，主机版中栞的配音因版本而异',
      'Adults-only Windows debut. Shiori’s voice varies by port.',
      'Windows初版は18歳以上対象です。移植版では栞の声優が異なります。',
    ],
  },
  {
    feature: ['攻略适用范围', 'Guide coverage', '攻略の対応範囲'],
    steam: ['本站核对版本', 'Guide reference edition', '本攻略の検証対象'],
    switch: ['主机版未核验', 'Console play outside the audit', '家庭用は検証対象外'],
    legacy: ['仅供查阅', 'Historical reference', '資料用'],
  },
]

function dated(label: KanonText, date: string): KanonText {
  return [`${label[0]} · ${date}`, `${label[1]} · ${date}`, `${label[2]}・${date}`]
}

const editions: EditorialBundle['editions'] = [
  {
    title: ['Steam 高清版', 'Steam HD edition', 'Steam HD版'],
    summary: [
      `发行日 ${releases.steam.date}。想对照选项和成就，请选 Windows 的 Steam 版。先看章节和日期，再按屏幕上的顺序核对选项。触屏电脑和 Steam Deck 也可使用触控手势。`,
      `Released ${releases.steam.date}. Choose Steam for Windows to follow the choices and achievements. Match the chapter and date, then check answers in screen order. Touch gestures are available on touch PCs and Steam Deck.`,
      `${releases.steam.date}発売。選択肢と実績を照合するならWindows用のSteam版がおすすめです。章と日付を確かめ、画面に並ぶ順に選択肢を照合してください。タッチ対応PCやSteam Deckではタッチ操作も使えます。`,
    ],
    features: comparisonRows.map((row) => row.steam),
    links: [
      { kind: 'store', label: ['在 Steam 查看', 'View on Steam', 'Steamで見る'], url: sources.steam.url },
      {
        kind: 'manual',
        label: ['打开官方操作手册', 'Open official controls manual', '公式操作マニュアルを開く'],
        url: sources.manual.url,
      },
    ],
  },
  {
    title: same('Nintendo Switch'),
    summary: [
      `日本 ${releases.switch.date}，美国 ${releases.switchUs.date}。掌机模式可用触屏。桌面或电视模式下，只用右侧 Joy-Con 就能操作。语言切换也适用于设置和电子手册。美国商店注明部分表达与日本版有别。`,
      `Japan · ${releases.switch.date} / US · ${releases.switchUs.date}. Read by touch in handheld mode or use just the right Joy-Con in tabletop or TV mode. Menus and the manual follow the selected language. Nintendo flags some differences in presentation between the US and Japanese editions.`,
      `日本 ${releases.switch.date}、米国 ${releases.switchUs.date} 発売。携帯モードではタッチ操作が使えます。テーブルモードとTVモードでは右のJoy-Conだけでも操作できます。設定画面とマニュアルの言語も切り替えられます。米国のストアには、日本版と一部の表現が異なるとの記載があります。`,
    ],
    features: comparisonRows.map((row) => row.switch),
    links: [
      {
        kind: 'store',
        url: sources.nintendoJP.url,
        label: ['在任天堂 eShop 查看（日本）', 'View on Nintendo eShop (Japan)', 'ニンテンドーeショップで見る（日本）'],
      },
      {
        kind: 'store',
        url: sources.nintendoUS.url,
        label: ['在任天堂 eShop 查看（美国）', 'View on Nintendo eShop (US)', 'ニンテンドーeショップで見る（米国）'],
      },
    ],
  },
  {
    title: ['早期 Windows 版', 'Earlier Windows editions', '従来のWindows版'],
    summary: [
      '2000 年有全年龄版。标准版分 2004 年成人版和 2005 年全年龄版。2010 年的全年龄纪念版（ME）和这些旧版均无角色配音。想让 1 月 15 日味噌汤事件的反击次数保持为零，13 日遇到烟花时，ME 必须选第二项，Steam 版任选。',
      'The all-ages release arrived in 2000. Standard Edition appeared for adults in 2004 and for all ages in 2005. Like these releases, the 2010 all-ages Memorial Edition (ME) lacks character voices. To keep the retaliation count at zero for the January 15 miso soup scene, choose the second fireworks reply on January 13 in ME. Either works on Steam.',
      '2000年に全年齢版が発売されました。Standard Editionには2004年の18歳以上向けと2005年の全年齢向けがあります。2010年の全年齢版メモリアルエディション（ME）を含め、いずれもキャラクター音声はありません。MEで1月15日のみそ汁騒動まで仕返しを0回に抑えるには、13日の花火で必ず2番目を選んでください。Steam版ではどちらでも構いません。',
    ],
    features: [
      ['日文原版', 'Original Japanese', '日本語'],
      ['无角色配音', 'No character voices', 'キャラクター音声なし'],
      ['1999 年成人版', '1999 adults-only edition', '1999年の18歳以上対象版'],
      ['仅供查阅', 'Historical reference', '資料用'],
    ],
    links: [
      {
        kind: 'official',
        url: releases.first.source.url,
        label: dated(
          ['查看官方版本资料 · 初版', 'View official edition details · First release', '公式の製品情報を見る・初版'],
          releases.first.date,
        ),
      },
    ],
  },
  {
    title: releases.dc.title,
    summary: [
      '想比较栞在早期主机版和新版中的声音，可以从这里开始。',
      'Start here to compare Shiori’s early console voice with the modern cast.',
      '旧作と現在の栞の声を聴き比べたい方には、この版が参考になります。',
    ],
    features: [
      ['日文', 'Japanese', '日本語'],
      ['部分日语配音', 'Partial Japanese voices', '一部に日本語音声あり'],
      ['全年龄版，栞由小西宽子配音', 'All-ages edition with Hiroko Konishi as Shiori', '全年齢版、栞役は小西寛子'],
      ['仅供查阅', 'Historical reference', '資料用'],
    ],
    links: [
      {
        url: releases.dc.source.url,
        label: dated(['查看发行档案', 'View release archive', '発売記録を見る'], releases.dc.date),
      },
    ],
  },
  {
    title: releases.psp.title,
    summary: [
      '想在旧掌机上听到新版中为栞配音的演员，可选这一版。',
      'On this earlier handheld, Shiori has the same voice actor as in the modern editions.',
      '現行版と同じ声優が栞を演じる携帯機版です。',
    ],
    features: [
      ['日文', 'Japanese', '日本語'],
      ['祐一仅部分场景有日语配音', 'Yuichi voiced in Japanese in selected scenes', '祐一の日本語音声は一部のみ'],
      ['栞由佐藤朱配音', 'Akemi Sato as Shiori', '栞役は佐藤朱'],
      ['仅供查阅', 'Historical reference', '資料用'],
    ],
    links: [
      {
        url: releases.psp.source.url,
        label: dated(['查看发行档案', 'View release archive', '発売記録を見る'], releases.psp.date),
      },
    ],
  },
]

export const buyingNotes = {
  listening: [releases.ost, releases.piano, releases.anniversary].map(({ title, source }) => ({ title, source })),
  questions: [
    section(
      ['能切换配音语言吗？', 'Can I change the spoken language?', '音声も切り替えられますか？'],
      [
        '切换的是文字、设置和手册。Steam 和 Switch 的语音均为日语。',
        'You can change the text, settings and manual. Voices on Steam and Switch are in Japanese.',
        '切り替わるのは本文、設定、マニュアルです。Steam版とSwitch版の音声は日本語のみです。',
      ],
    ),
    section(
      ['哪一版的祐一全程有配音？', 'Is Yuichi voiced throughout?', '祐一は全編で話しますか？'],
      [
        'Steam 和 Switch 都只为祐一的部分场景配音。早期 Windows 版没有角色配音。',
        'Both Steam and Switch voice him only in certain scenes. The earlier Windows releases have no character voices.',
        'Steam版もSwitch版も祐一の音声は一部だけです。以前のWindows版にはキャラクター音声がありません。',
      ],
    ),
    section(
      ['在哪里查按键？', 'Where are the controls?', '操作方法はどこで確認できますか？'],
      [
        '打开 Steam 版官方操作手册。游戏内的电子手册可随显示语言切换。',
        'Open the official Steam controls manual. The in-game manual follows your display language.',
        'Steam版の公式操作マニュアルをご覧ください。ゲーム内の電子マニュアルは表示言語に合わせて切り替わります。',
      ],
    ),
    section(
      ['旧版也能照着选吗？', 'Can I follow this guide on another edition?', 'ほかの版でも使えますか？'],
      [
        '先核对章节、日期和选项顺序。1 月 13 日的烟花分支在 Steam 脚本中没有累加反击次数的指令（ADD），所以任选。全年龄纪念版（ME）把第一项算作一次反击，要保持零次请选第二项（索引 1）。跨版本存档兼容性和成就仍未核验。',
        'Compare the chapter, date and answer order first. Either fireworks reply works on January 13 on Steam because the script has no instruction (ADD) to increment the retaliation count here. The all-ages Memorial Edition (ME) counts the first reply, so pick the second (index 1) to stay at zero. Save compatibility and achievements across editions remain unverified.',
        'まず章、日付、選択肢の順を比べてください。1月13日の花火はSteam版ではどちらでも構いません。この分岐には仕返しの回数を加算する命令（ADD）がありません。全年齢版メモリアルエディション（ME）では1番目を選ぶと1回に数えるので、0回に保つには2番目（インデックス1）を選んでください。版をまたぐセーブの互換性や実績は未確認です。',
      ],
    ),
  ],
  reminder: [
    '价格、销售地区和系统要求请以所选地区的商店为准。',
    'Check the store for your region’s price, availability and system requirements.',
    '価格、販売地域、動作環境は各地域のストアでご確認ください。',
  ],
}

const report = catalogSchema.shape.verification.parse(
  JSON.parse(readFileSync(new URL('../../../data/steam/Kanon/verification.json', import.meta.url), 'utf8')),
)
if (report.game !== kanon.game || report.build !== kanon.build) throw new Error('Unexpected Kanon verification report')

function count(label: KanonText, value: number) {
  return {
    label,
    value: [value.toLocaleString('zh'), value.toLocaleString('en'), value.toLocaleString('ja')] as KanonText,
  }
}

export const editorial = {
  intro: [
    section(
      ['回到雪城', 'Back in the snow', '雪の街へ'],
      [
        '七年后，祐一又回到这座雪城。初读时不妨按自己的心意选，先把1月11日晚取笔记本前的存档留下。想和栞多聊几句，白天听名雪的劝，别走小路，也别等香里。',
        'Yuichi returns to a snowy town after seven years. Follow your instincts on a first read, but keep a save before the notebook decision on January 11. For a conversation with Shiori, heed Nayuki earlier that day, avoid the shortcut and leave without Kaori.',
        '祐一は七年ぶりに雪の街へ戻ってきました。初めは気の向くままに読み、1月11日の夜、ノートの選択の前にセーブを一つ残しておきましょう。栞と話したい方は、その日の昼間に名雪の忠告を聞いて近道を避け、香里を待たずに帰ってください。',
      ],
    ),
    section(
      ['推荐阅读顺序', 'A suggested reading order', 'おすすめの順番'],
      [
        '真琴 → 栞 → 舞 → 佐祐理 → 名雪 → 亚由。先从水濑家的恶作剧和中庭的约会读起，接着趁还记得舞的故事去看佐祐理。把名雪的日常和亚由的约定留到最后。这是阅读建议，亚由第一轮就能攻略。',
        'Makoto → Shiori → Mai → Sayuri → Nayuki → Ayu. Begin with the pranks at the Minase house and the courtyard meetings. Read Sayuri while Mai’s story is fresh, then return to everyday life with Nayuki and the promise with Ayu. This order is optional. Ayu is available on a first run.',
        '真琴 → 栞 → 舞 → 佐祐理 → 名雪 → あゆ。水瀬家のいたずらと中庭の待ち合わせから始め、舞の物語の余韻が残るうちに佐祐理の物語を読むのがおすすめです。最後に名雪との日常とあゆとの約束に戻りましょう。順番は自由で、あゆは初回から攻略できます。',
      ],
    ),
    section(
      ['两次通关会改变什么', 'What carries into another run?', '次の周回で変わること'],
      [
        '舞的好结局和名雪结局各自留下独立的通关记录。攻略假设新游戏会保留这两项记录。若记录生效，舞线1月25日 #117 左右任选，26日可在 #118 问佐祐理为何还用敬语，听她讲起往事。名雪通关后，17日 #84 留下观察真琴，次日早餐多出 #85。真琴线本身没有通关要求。请用新游戏分别确认，读取通关前旧档的行为尚未验证。',
        'Mai’s Good Ending and Nayuki’s ending record independent clears. The guide assumes they carry into a new game. With a Mai clear, either direction at #117 on January 25 leads to #118 on the 26th. Ask why Sayuri still speaks so formally to hear her story. With a Nayuki clear, watch Makoto at #84 on the 17th for an extra breakfast choice at #85 the next day. Makoto’s route needs neither clear. Check each change in a new game. Loading a pre-clear save remains unverified.',
        '舞のグッドエンドと名雪のエンドでは、それぞれ独立したクリア記録が残ります。この攻略では、最初から始めると記録が引き継がれると仮定しています。舞の記録が有効なら、1月25日の #117 は左右どちらでも、26日の #118 で佐祐理に敬語を使う理由を尋ねると、昔の話を聞けます。名雪の記録が有効なら、17日の #84 で真琴を見守ると翌朝 #85 が増えます。真琴ルート自体にはどちらの記録も不要です。最初から始めてそれぞれ確認してください。クリア前のセーブをロードした場合の動作は未確認です。',
      ],
    ),
    section(
      ['亚由的两道分数线', 'Ayu’s two thresholds', 'あゆの二つの得点条件'],
      [
        '新开局按0分计算，只加实际选过的分数。雪中 #59 选第二项。16日若没走到 #77 或 #80，至少15分才会在17日见到亚由。走亚由线时，若遇到 #67 或 #77，选第二项。周日前至少攒到17分，周日选 #81.2 或 #82.1 再得2分，两者不能兼得。19日须有至少19分，先答应购物，再赞成借宿。',
        'Count from zero in a new game and add only points you earned. Take #59.2 in the snow. Unless you reached #77 or #80 on the 16th, you need 15 points to meet Ayu on the 17th. For her route, take the second answer at #67 or #77 if offered. Have at least 17 points before Sunday, then take #81.2 or #82.1 for two points once. On the 19th you need at least 19 points. Accept the shopping trip and support the stay.',
        '最初から始める場合は0点として、実際に選んだ分だけを足します。雪の日は #59.2 を選びます。16日に #77 も #80 も出なかった場合、17日にあゆと会うには15点以上が必要です。あゆルートを目指すなら #67 や #77 が出た時は二番目を選んでください。土曜の夜までに17点以上確保し、日曜は #81.2 か #82.1 で一度だけ2点を加えます。19日は合計19点以上で買い物に応じ、泊まりに賛成しましょう。',
      ],
    ),
    section(
      ['全结局路线图', 'All-endings roadmap', 'セーブを分けて全エンドへ'],
      [
        '固定通关记录，存档位充足且读档不计成本时，覆盖本轮全部可达结局的最少选择次数依次为初次174、仅名雪175、仅舞176、两人都通关177。每到一个存档点，选之前另存，走完一边再回来。没有舞的通关记录时共10个结局，有则11个。改变通关记录后从新游戏重新规划。',
        'With fixed clear history, enough slots and free reloads, the fewest answers to cover every available ending are 174 fresh, 175 with Nayuki, 176 with Mai and 177 with both. Save in a separate slot before each fork and finish one side before reloading. There are ten endings without a Mai clear and eleven with it. Replan from a new game when your history changes.',
        'クリア状況を固定し、セーブ枠が十分にあり、ロードの手間を数えない場合、到達できる全エンドを見るための最少選択数は初回174回、名雪のみ175回、舞のみ176回、両方177回です。各分岐の前に別の枠にセーブし、片方を読み終えてから戻りましょう。舞が未クリアなら10種類、クリア済みなら11種類です。クリア状況が変わったら最初から計画し直してください。',
      ],
    ),
    section(
      ['用最少的选择看完结局', 'The shortest way to see every ending', '最少手順のたどり方'],
      [
        `书签标出10个全结局存档点。未通关舞的好结局时跳过 #118，只需存9处。每处读档走完两边。章节里其他存档建议仅供比较不同场景。其余遇到的题默认选第一项，以下编号改选第二项。共通开头 #${secondAnswers.start.join('、')}。#31 回校后改选 #${secondAnswers.school.join('、')}。#31 留家后改选 #${secondAnswers.home.join('、')}。没出现的题直接跳过。`,
        `Bookmarks mark ten forks. Without Mai’s good ending, skip #118 and save at the other nine. Play both sides of each available fork. Other saves in chapter tips are optional for comparing scenes. Elsewhere pick the first answer except at these numbers, where you pick the second. Start with #${secondAnswers.start.join(', ')}. After returning to school at #31 use #${secondAnswers.school.join(', ')}. After staying home at #31 use #${secondAnswers.home.join(', ')}. Ignore numbers you never see.`,
        `しおりの付いた10か所でセーブし、それぞれ両方の分岐を読みましょう。舞のグッドエンドを見ていない場合は #118 を除く9か所です。章内のほかのセーブは場面を見比べたい時だけで構いません。分岐以外では原則として一番目を選び、次の番号だけ二番目を選びます。序盤は #${secondAnswers.start.join('、')} です。#31 で学校に戻る場合は #${secondAnswers.school.join('、')}、家に残る場合は #${secondAnswers.home.join('、')} です。出ない番号は飛ばしてください。`,
      ],
    ),
    section(
      ['我的攻略与只读存档', 'My Guide and the read-only slot browser', 'マイガイドと読み取り専用のセーブ一覧'],
      [
        '在「我的攻略」里填写本轮开始时的通关情况，不确定就保留未知。选好目标，按实际顺序记录回答。读档后把记录退回对应位置。在「我的进度」的存档浏览器中打开编号 .info 查看保存时间和标题推测的故事日期，按日期核对候选场景。.dat 检查不能定位到具体选择。浏览器不会改写存档或自动勾选成就。',
        'In My Guide, set the clears you had at the start of this run. Leave uncertain ones unknown. Choose a goal and record answers in play order. After a reload, rewind the log to match. Under My progress, open a numbered .info file locally to see the save time and a story date inferred from its title. Browse that day to check candidate scenes. A .dat check cannot pinpoint a choice. The browser never writes saves or marks achievements.',
        '「マイガイド」で周回開始時のクリア状況を設定します。分からない項目は不明のままで構いません。目標を選び、答えた順に記録してください。ロードしたら記録もその時点まで戻しましょう。「進行状況」で番号付きの .info ファイルを開くと、保存時刻とタイトルから推定した物語の日付を確認できます。その日の候補を見比べてください。.dat の検査だけでは選択位置は分かりません。セーブの書き換えや実績の自動登録は行いません。',
      ],
    ),
  ],
  timelineScope: [
    '游戏以日本发行日为主。Steam 按商店所列日期，美国版另行标注。',
    'Game dates follow the Japanese release unless marked US. Steam dates follow the store listing.',
    'ゲームは原則として日本の発売日を掲載しています。Steamはストアの表示日を使い、米国版は別に示しています。',
  ],
  timeline: Object.values(releases),
  staff: staffGroups.flatMap((group) => group.rows),
  staffGroups,
  editions,
  comparisonRows,
  about: {
    sections: [
      section(
        ['这份攻略适合谁？', 'Who is this guide for?', 'この攻略の使い方'],
        [
          '这是一份非官方玩家攻略。我们希望你能先认出眼前的选项，再按需了解选择带来的变化。游玩顺序、条件名称和读档建议由编辑撰写。',
          'This unofficial fan guide helps you recognize the choice on screen before you decide how much of its effect to reveal. The suggested order, condition names and advice on reloading are editorial judgments.',
          '有志による非公式の攻略です。まず目の前の選択肢を確かめ、必要なときだけ結果を読めるようにしています。攻略順、条件の名前、ロードの提案は編集上の判断です。',
        ],
      ),
      section(
        ['从脚本到流程图', 'From script to chart', 'スクリプトから図へ'],
        [
          `我们从 Steam 构建 ${report.build} 的脚本提取分支和选项，按场景、字节位置和原始顺序核对三种语言。编辑整理流程图与说明，构建工具把核对过的资料编译成本站使用的卡片和路线。`,
          `We extract decisions and choices from the script in Steam build ${report.build}. We match the three languages by scene, byte offset and answer order. Editors organize the chart and notes. The site compiler turns the checked catalog into cards and routes.`,
          `Steamビルド${report.build}のスクリプトから分岐と選択肢を取り出し、シーン、バイト位置、選択肢の順で3言語を照合します。図と解説を編集し、確認した資料からサイトのカードと経路を生成します。`,
        ],
      ),
      section(
        ['攻略如何预测结局', 'Which ending the guide predicts', '攻略が予測するエンド'],
        [
          '同一个回答之后能走到哪里，还取决于本轮开始时名雪和舞的通关记录，以及沿途累计的分数。不确定的记录请保留为未知。首次游玩可达 10 个终点，已有舞的通关记录时可达 11 个。',
          'What remains possible depends on your answers, running score and whether you had cleared Nayuki and Mai before this run. Leave uncertain clears unknown. A fresh start offers 10 exits. A prior Mai clear makes 11 possible.',
          '今回の選択と累計点に加え、周回開始時に名雪と舞をクリアしていたかで到達先が変わります。不確かな記録は不明のままにしてください。初回の到達先は10種類で、舞のクリア後は11種類です。',
        ],
      ),
      section(
        ['怎样核对一条路线？', 'How do we check a route?', '経路はどう確認しますか？'],
        [
          'Python 列出从指定起点出发的一串回答，这就是一条重放见证。Lean 4 检查器在脚本模型中按顺序重放，核对分支和终点。我们把完整结果与固定报告比较。多条记录可以到达同一终点。',
          'Python supplies a starting state and an ordered list of answers. This example is called a witness. A Lean 4 checker replays it in the script model and checks branches and exits. We compare the complete result with the pinned report. Many examples can reach the same exit.',
          'Pythonで開始状態と回答の列を用意します。これが経路を実際にたどれることを示す例です。Lean 4の検査器でモデル上の分岐と到達先を順に確認し、結果全体を基準レポートと照合します。同じ終点に至る例も複数あります。',
        ],
      ),
      section(
        [
          '与全年龄纪念版（ME）交叉核验',
          'Cross-check against the all-ages Memorial Edition (ME)',
          '全年齢版メモリアルエディション（ME）との照合',
        ],
        [
          '我们用 ME 的 RealLive 脚本独立重放了 Steam 版所有可对照的选择序列。1,047 条记录（AIR 433 条，Kanon 614 条）的菜单顺序、选项顺序和路线终点全部吻合。共核对了 56,560 次菜单访问（含重复），分支走向、AIR 的选择继承和 Kanon 的分数门槛也与攻略相符。此次核验未发现 Steam 攻略错误。两版对烟花选项的计数不同，只影响 1 月 15 日的反应，路线终点不变。',
          'We independently replayed all 1,047 comparable Steam witnesses against the RealLive scripts from ME (433 for AIR and 614 for Kanon). Every replay matched the menu sequence, answer order and route exit. Across 56,560 menu visits including repeats, the checks also confirmed branch directions, how AIR carries choices forward and where Kanon sets score thresholds. We found no errors in the Steam guides. The editions count the fireworks reply differently, changing the January 15 reaction without changing the ending.',
          'MEのRealLiveスクリプトを使い、Steam版と比較できる回答列を独立に再生しました。全1,047件（『AIR』433件、『Kanon』614件）で、選択画面が現れる順序、選択肢の並び、経路の終点が一致しました。繰り返しを含めて延べ56,560回の選択画面を照合し、分岐先や『AIR』での選択の引き継ぎ、『Kanon』の得点条件も確認しました。今回の照合ではSteam版の攻略に誤りは見つかりませんでした。花火の選択の数え方は版によって異なりますが、変わるのは1月15日の反応だけで、エンドは同じです。',
        ],
      ),
      section(
        ['定理说明什么？', 'What does a theorem add?', '定理で何が分かりますか？'],
        [
          '重放能举出一条走得通的路。定理则说明，在模型的前提下，某条规则为什么对所有符合条件的情况都成立。例如，若某个回答被判定为到达目标所必需，省去它就无法到达该目标。',
          'A replay shows one way through. A theorem explains why a rule holds for every case that satisfies its assumptions. For instance, if a pick is established as required for a goal, no path to that goal in the model can omit it.',
          '再生例からは一つの通り方が分かります。定理は前提を満たすすべての場合に規則が成り立つことを示します。例えば、目標に必須と判定された回答を省くと、モデル上ではその目標に到達できません。',
        ],
      ),
      section(
        ['读档后以哪份记录为准？', 'Which history applies after a reload?', 'ロード後はどの履歴が有効ですか？'],
        [
          '模型假设重新开始时保留通关记录。旧存档无法说明现在生效的是哪份记录。「我的进度」只读查看存档信息，不能据此定位到确切选项。全结局存档方案的最少次数另行计算，单目标定理不保证多目标方案最优。',
          'The model assumes clears persist on restart. An old slot cannot establish which clears are active. My progress reads save metadata without writing to the file and cannot identify an exact choice. The minimum for the all-endings save plan is calculated separately. Single-goal proofs do not establish that minimum.',
          '最初から始めてもクリア記録が残ると仮定しています。古いセーブだけでは有効な記録を特定できません。「進行状況」では保存情報を読み取り専用で表示し、選択位置までは特定できません。全エンド用の最少手順は別計算で、単一目標の定理はその最適性を保証しません。',
        ],
      ),
      section(
        ['证据的范围', 'Limits of the evidence', '検証の範囲'],
        [
          '脚本解包、提取过程、译文含义以及商业引擎的全部行为都在证明范围之外。脚本标记不能证明账号已获得成就。请在 Steam 核对成就，在游戏中检查图库和音乐。',
          'The proofs leave archive decoding, extraction, translation meaning and full engine behavior open. Script markers cannot confirm an award on your account. Check achievements in Steam and gallery and music progress in the game.',
          'アーカイブの展開や抽出、翻訳の意味、市販エンジンの動作全体は証明の対象外です。スクリプトの印だけでは実績の解除は分かりません。実績はSteamで、画像と音楽の収集状況はゲーム内でご確認ください。',
        ],
      ),
      section(
        ['来源与授权', 'Origins and licenses', '出典とライセンス'],
        [
          '验证工具和模型源自 Kagami 的 clannad.moe 项目。本站代码采用 MIT 许可证，项目原创的攻略资料采用知识共享署名—非商业性使用—相同方式共享 4.0 国际许可协议。游戏原文、图像、音乐、名称和商标的权利归各自权利人所有。',
          'The verification tools and models originated in Kagami’s clannad.moe project. The code is licensed under MIT. Original guide catalog content is licensed under Creative Commons Attribution–NonCommercial–ShareAlike 4.0 International. Game text, art, music, names and trademarks remain with their respective owners.',
          '検証ツールとモデルはKagamiのclannad.moeに由来します。コードにはMITライセンス、独自に作成した攻略資料にはクリエイティブ・コモンズ 表示・非営利・継承 4.0 国際を適用しています。ゲーム本文、画像、音楽、名称、商標の権利は各権利者に帰属します。',
        ],
      ),
      section(
        ['统计范围', 'What the totals cover', '集計の範囲'],
        [
          '汇总包含名雪和舞四种通关记录组合。保留分数后有 15,516 个状态，多个状态可对应同一个选项画面。在模型允许的起点下，每个可达选项、终点和已观察到的分支走向都至少有一条重放记录。定理数是两作共用的合计，与单作的重放次数分开计算。',
          'Totals span four combinations of Nayuki and Mai clears. Tracking the score gives 15,516 states. Several states can share a choice screen. From the admitted starts, every reachable answer, exit and observed branch outcome has a replay example. The theorem count covers both games together. Replay totals are per game.',
          '集計は名雪と舞のクリア状況4通りを含みます。得点を区別すると15,516状態になり、同じ選択画面に複数の状態が対応することがあります。想定した開始状態から到達できる各選択肢と終点、確認した各分岐先には、それぞれ再生例があります。定理数は2作品の合計です。再生例は作品ごとに数えています。',
        ],
      ),
    ],
    verification: [
      { label: ['Steam 应用编号', 'Steam app ID', 'SteamアプリID'], value: same(String(kanon.app)) },
      { label: ['核验的 Steam 构建', 'Steam build checked', '検証したSteamビルド'], value: same(String(report.build)) },
      count(['可达菜单', 'Reachable menus', '到達可能な選択画面'], Object.keys(report.optionWitnessIndexes).length),
      count(['可达选项', 'Reachable answers', '到達可能な選択肢'], report.options),
      count(['终点', 'Exits', '終点'], report.exits),
      count(['已重放的选择序列', 'Replayed choice sequences', '再生した回答列'], report.executableWitnesses),
      count(['已核对的分支走向', 'Observed branch outcomes', '確認した分岐先'], report.guardArms),
      count(
        ['已编入索引的事件', 'Indexed events', '索引に収録したイベント'],
        Object.keys(report.eventWitnessIndexes).length,
      ),
      // Shared SteamAxioms audit for both games, separate from the per-game replay report.
      count(['两作共同审计的定理', 'Audited theorems across both games', '2作品を合わせた監査済み定理'], 850),
    ],
    licenses: [
      { label: ['本站代码', 'Guide code', 'サイトのコード'], value: same('MIT') },
      {
        label: ['原创攻略资料', 'Original guide content', '独自の攻略資料'],
        value: same('CC BY-NC-SA 4.0'),
        url: sources.commons.url,
      },
    ],
    errata: {
      body: [
        '请写明作品、平台、构建号、语言、章节或日期、选项编号、此前的通关情况，以及预期和实际结果。资料页有误时，请附上页面标题和出处。请勿附上游戏文件、整段剧本、个人存档或账号信息。\n目前可以复制勘误内容，本站不会自动发送。',
        'Include the game, platform, build, language, chapter or day, choice number, prior clears and expected versus observed result. For editorial errors, give the page title and source. Please leave out game files, transcripts, personal saves and account details.\nYou can copy the details for now. This page sends nothing automatically.',
        '作品名、機種、ビルド、言語、章や日付、選択肢番号、クリア状況、予想と実際の結果をお知らせください。資料の誤りにはページ名と出典を添えてください。ゲームファイル、台本、個人のセーブやアカウント情報は送らないでください。\n現在は訂正内容をコピーできます。このページから自動送信はしません。',
      ],
      template: [
        `作品：Kanon\n构建：${report.build}\n语言：zh\n页面：#/zh/about\n平台：\n章节或日期：\n选项编号：\n通关记录：\n预期结果：\n实际结果：\n出处：`,
        `Game: Kanon\nBuild: ${report.build}\nLanguage: en\nPage: #/en/about\nPlatform:\nChapter or day:\nChoice number:\nPrior clears:\nExpected result:\nActual result:\nSource:`,
        `作品名：Kanon\nビルド：${report.build}\n言語：ja\nページ：#/ja/about\n機種：\n章または日付：\n選択肢番号：\nクリア状況：\n予想：\n実際の結果：\n出典：`,
      ],
    },
    sources: [
      sources.key,
      sources.steam,
      sources.nintendoJP,
      sources.nintendoUS,
      sources.vndb,
      sources.toei,
      sources.tbs,
      sources.soundtrack,
    ],
  },
} satisfies EditorialBundle
