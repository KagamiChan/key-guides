import { messages, type Locale } from '@key-guides/ui'

// Editorial cues, separate from verbatim prompts. Each group shares a label or a carried scene.
export const menuCues: Record<number, readonly [string, string, string]> = {}
function cue(numbers: number[], text: readonly [string, string, string]) {
  for (const n of numbers) menuCues[n] = text
}
cue(
  [8, 10, 16],
  [
    '留意饭团、钱和晴子的盘问。相同的回答出现在不同的对话里。',
    'Watch for the rice ball, the money and Haruko’s questions. Similar replies belong to different conversations.',
    'おにぎり、お金、晴子の質問に注目。同じ返事でも会話の相手や話題が違う。',
  ],
)
cue(
  [12, 13, 14],
  [
    '等晚饭时有两种电话恶作剧。对照另一个选项，分清拉面店和同学的号码。',
    'Compare the two phone pranks before dinner. Check the other answer for the ramen shop or a classmate.',
    '夕食を待つ間の電話のいたずらは二種類。もう一方の選択肢でラーメン屋か同級生かを見分けよう。',
  ],
)
cue(
  [41, 42],
  [
    '先谈诊所的场地费，再听晴子介绍工作。留意两次推辞的对象。',
    'Compare the offers. The clinic discusses a fee first, then Haruko mentions a job.',
    '診療所の会場費の後に晴子の仕事の話が続く。何を断るのかに注目。',
  ],
)
cue(
  [43, 44],
  [
    '想探索灌木边的小路，可以对照 DREAM 7月19日的 #28。这里会因继承记录而异。',
    'Curious about the alley? Compare #28 on July 19 in DREAM. The inherited run can change this stretch.',
    '小道を探すならDREAM編の7月19日（#28）と見比べよう。引き継いだ履歴でここが変わる。',
  ],
)
cue(
  [45, 46],
  [
    '同样可以逃跑。看另外两项，分清初次交锋和最后一招。',
    'Both menus offer a retreat. Compare the other moves to distinguish the opening exchange from the finishing move.',
    'どちらにも「逃げ出す」がある。他の技を見比べて初手と決め技を見分けよう。',
  ],
)
cue(
  [64, 66],
  [
    '散步和睡觉的选项相同。回想白天的约定或刚才的星空话题。',
    'The walk and bedtime choices match. Compare the evening after the promise with the one after the talk about stars.',
    '散歩と就寝の選択肢は同じ。約束した夜と星の話をした夜の違いを楽しもう。',
  ],
)
cue(
  [73, 83],
  [
    '两张地图的目的地相同。留意有没有午饭的约定。',
    'The maps offer the same stops. Check whether Yukito has lunch plans to tell the outings apart.',
    '地図の行き先は同じ。昼食の約束の有無で二つの外出を見分けよう。',
  ],
)
cue(
  [78, 79],
  [
    '两处都能返回。留意往人是在堤坝上，还是已经到了公交站。',
    'Yukito can turn back twice. Look for the riverbank first and the bus stop second.',
    '引き返せる場所は二つ。土手とバス停で往人の迷い方を見比べよう。',
  ],
)
cue(
  [81],
  [
    '三项文字完全相同。按从上到下的位置记录，留意吸管的小插曲。',
    'All three answers read alike. Match by position from the top and watch the straw.',
    '三つとも同じ文面。上からの順番で記録し、ストローに注目しよう。',
  ],
)
cue(
  [85, 86],
  [
    '两处选项相同。对照7月20日 #37，看看这次是再试还是初试。',
    'The answers match. Compare #37 on July 20 to see if this is a retry or a first attempt.',
    '選択肢は同じ。7月20日の#37と見比べて、再挑戦か初挑戦かを確かめよう。',
  ],
)
cue(
  [75, 76, 89],
  [
    '想从两个视角看看打扫时的家，可以对照 DREAM #75 和鸟篇 #89。',
    'Compare DREAM #75 with AIR #89 to see the household at cleaning time from both perspectives.',
    'DREAM編の#75とAIR編の#89で掃除中の家を二つの視点から見比べよう。',
  ],
)
cue(
  [90],
  [
    '前一句随 #89 的选择变化。对照「直走」和「向右走」，再看看屋里有什么。',
    'The lead-in varies with #89. Look for straight or right to explore the house.',
    '直前の文は#89で変わる。直進と右折の組み合わせを目印に家の中を探検しよう。',
  ],
)
cue(
  [91],
  [
    '在走廊右转进观铃的卧室，左转到屋外。想比较厨房和卧室，就在 #90 存档。',
    'Turn right in the hall for Misuzu’s bedroom or left to go outside. Save at #90 to compare the kitchen and bedroom.',
    '廊下を右に曲がると観鈴の部屋、左に曲がると外へ。台所と観鈴の部屋を比べるなら#90でセーブしよう。',
  ],
)
cue(
  [120, 121, 122, 123],
  [
    '第一次有三个地点，第二次只剩两个。对照少了哪个地点，试试不同的寻找顺序。',
    'Three stops appear first, then two. Check which one is missing to compare search orders.',
    '最初は三か所、次は二か所。消えた行き先を手がかりに捜す順番を変えてみよう。',
  ],
)

const labels = {
  home: ['章节目录', 'Chapters', '章一覧'],
  menu: ['导航', 'Menu', 'メニュー'],
  planner: ['攻略', 'Guide', '攻略'],
  intro: ['入门', 'Intro', '入門'],
  achievements: ['成就', 'Achievements', '実績'],
  timeline: ['时间线', 'Timeline', '年表'],
  staff: ['制作人员', 'Staff', 'スタッフ'],
  buy: ['购买', 'Buy', '購入'],
  about: ['关于', 'About', 'このサイト'],
  title: ['Steam 版全流程攻略', 'Steam walkthrough', 'Steam 版 攻略ガイド'],
  order: ['佳乃 → 美凪 → 观铃', 'Kano → Minagi → Misuzu', '佳乃 → 美凪 → 観鈴'],
  welcome: [
    '初次游玩推荐这个顺序，读鸟篇时更容易想起观铃线的细节。也可以自由选择。',
    'Try this order to keep Misuzu’s story fresh for AIR, or start with anyone you like.',
    '初めてならこの順がおすすめです。AIR編で観鈴との出来事を思い出しやすくなります。順番は自由です。',
  ],
  saveNote: [
    '7月22日桥边 #67 前存档 A，方便回头换线。',
    'On July 22, save in slot A before #67 at the bridge to revisit the fork.',
    '7月22日の橋（#67）の前にセーブAを残すと、別のルートに戻れます。',
  ],
  resume: ['继续阅读', 'Resume reading', '続きから読む'],
  inView: ['当前可见', 'In view', '表示中'],
  priorStory: ['7月19日听了晴子的故事？', 'Heard Haruko on July 19?', '7月19日、晴子の話を聞いた？'],
  matchMenu: ['请核对游戏中的选项', 'Match the menu in your game', 'ゲームの選択肢を確認してください'],
  start: ['开始 DREAM', 'Start DREAM', 'DREAM を始める'],
  main: ['本篇', 'Main story', '本編'],
  extra: ['番外篇', 'Side story', '番外編'],
  sky: ['初空之章', 'First Sky', '初空の章'],
  skyEnding: ['初空之章结束', 'End of First Sky', '初空の章終了'],
  skyTitle: ['初空之章', 'First Sky (Hatsuzora)', '初空の章'],
  skyIntro: [
    '里叶遇见了不愿见人的神奈。留意朗读和屋顶上的场景。',
    'Uraha meets Kanna, who wants to be left alone. Watch for the reading and the scene on the roof.',
    '誰にも会いたがらない神奈と裏葉が出会う。朗読と屋根の上の場面に注目。',
  ],
  summerIntro: [
    '柳也奉命护卫神奈。从两人相遇读到与里叶三人同行。',
    'Ryuya receives orders to guard Kanna. Follow their first meeting and their journey with Uraha.',
    '神奈の護衛を命じられた柳也。二人の出会いから裏葉を交えた旅へ進む。',
  ],
  skyAccess: [
    '请先在标题画面确认能否进入初空之章。',
    'Check the title screen to see whether First Sky is available.',
    'タイトル画面で初空の章を選べるか確認してください。',
  ],
  replaySky: [
    '读完初空之章后，请在 Steam 核对成就，再手动勾选。',
    'Read to the end of First Sky, then check Steam before ticking the achievement.',
    '初空の章を最後まで読み、Steamで実績を確認してからチェックしてください。',
  ],
  replaySummer: [
    '读完 SUMMER 后核对 Steam 成就。标题画面出现 AIR 后即可继续。',
    'Finish SUMMER and check the achievement in Steam. Continue with AIR when it appears on the title screen.',
    'SUMMERを最後まで読み、Steamで実績を確認してください。タイトル画面でAIRが選べるようになったら次へ進めます。',
  ],
  endingDetails: ['查看结局详情', 'View ending details', 'エンディングの詳細'],
  bird: ['鸟的视角', 'A bird’s perspective', '鳥の視点'],
  summer: ['柳也与神奈的旅程', 'Ryuya and Kanna’s journey', '柳也と神奈の旅'],
  extraText: ['独立短篇', 'A separate short story', '独立した短編'],
  people: ['观铃 · 佳乃 · 美凪', 'Misuzu · Kano · Minagi', '観鈴・佳乃・美凪'],
  menus: ['处选择', 'choice menus', 'か所の選択肢'],
  linear: ['无选项', 'No choices', '選択肢なし'],
  access: [
    '请在游戏标题画面确认可进入的章节。',
    'Check the title screen for available chapters.',
    'プレイできる章はタイトル画面で確認してください。',
  ],
  listen: [
    '鸟篇沿用的那轮 DREAM 中，7月19日听了晴子的故事吗？这决定了7月20日是否出现小路。不确定就选「未知」。',
    'In the DREAM run used by AIR, did you hear Haruko’s story on July 19? This determines whether the alley appears on July 20. Choose Unknown if unsure.',
    'AIR編に引き継いだDREAM編で、7月19日に晴子の話を聞きましたか？ 7月20日に小道が出るかどうかが決まります。覚えていなければ「不明」を選んでください。',
  ],
  listened: ['7月19日听了故事', 'July 19 · Listened', '7月19日・話を聞いた'],
  declined: ['7月19日没听故事', 'July 19 · Didn’t listen', '7月19日・話を聞かなかった'],
  recommended: ['建议选择', 'Recommended', 'おすすめ'],
  preview: ['条件预览', 'Conditional preview', '条件付きプレビュー'],
  needsStory: [
    '需要沿用7月19日听过晴子故事的 DREAM 记录。',
    'AIR must inherit a DREAM run where you heard Haruko’s story on July 19.',
    '7月19日に晴子の話を聞いたDREAM編の履歴が必要です。',
  ],
  repairStory: [
    '若拒绝过作业请求，回到 #25 选帮忙。选 #27.2、#28.1，通关观铃线，再让鸟篇沿用该记录。',
    'If you refused homework help, go back and help at #25. Choose #27.2 and #28.1, clear Misuzu and start AIR with that history.',
    '宿題を断った場合は#25に戻って手伝います。#27.2、#28.1を選び、観鈴ルートをクリアしてその履歴をAIR編に引き継いでください。',
  ],
  unfinished: ['未达成', 'Unfinished', '未達成'],
  allChapters: ['全部章节', 'All chapters', 'すべての章'],
  allKinds: ['全部类型', 'All types', 'すべての種類'],
  kind: ['目标类型', 'Goal type', '目標の種類'],
  jumpMenu: ['跳转到选择', 'Jump to menu', '選択肢へ移動'],
  fork: ['查看分支', 'View fork', '分岐を見る'],
  map: ['小地图', 'Minimap', 'ミニマップ'],
  results: ['搜索结果', 'Results', '検索結果'],
  examples: [
    '试试 #81.2、SUMMER 或 初空，或直接打开章节。',
    'Try #81.2, SUMMER or Hatsuzora, or open a chapter.',
    '#81.2、SUMMER、初空などで検索するか、章を選んでください。',
  ],
  hide: [
    '开启剧透以查看结果和重试提示。',
    'Show spoilers to see outcomes and retry advice.',
    '結果とやり直しのヒントはネタバレ表示で確認できます。',
  ],
  exit: ['结局', 'Ending', '結末'],
  chooseGoal: ['请选择结局或事件', 'Choose an ending or event', '結末かイベントを選ぶ'],
  assuming: ['假设', 'Assuming', '仮定'],
  either: ['两种经历的下一步相同', 'Same next answer for both histories', 'どちらの履歴でも次の選択は同じ'],
  toEvent: ['距离事件', 'To the event', 'イベントまで'],
  reached: ['事件已触发', 'Event reached', 'イベント到達'],
  afterEvent: [
    '请先在游戏中确认，再手动勾选目标或选择下一个目标。',
    'Check in the game, then mark the goal or choose another.',
    'ゲームで確認して達成にチェックするか、次の目標を選ぼう。',
  ],
  optionalExit: [
    '可选的后续走法（可能提前结束）',
    'Optional path to an ending (may stop early)',
    '結末までの一例（途中で終了する場合あり）',
  ],
  keepClear: [
    '想通关请选 #47.1。选 #47.2 会在次日的纸片事件后提前结束。',
    'Choose #47.1 to keep the ending within reach. #47.2 ends the run after the next day’s paper scene.',
    'クリアを目指すなら#47.1を選んでください。#47.2では翌日の紙切れの場面の後に中断します。',
  ],
  saveBeforeSky: ['今晚选择前建议先存档。', 'Save before tonight’s choice.', '今夜の選択前にセーブしておきましょう。'],
  stale: [
    '另一页已更新本章，未保存这次选择。请核对最新记录。',
    'Another tab changed this chapter. Review the updated log and try again.',
    '別のタブでこの章が更新されました。最新の記録を確認してやり直してください。',
  ],
  openChapter: ['打开章节', 'Open chapter', '章を開く'],
  hideAdvice: ['收起跳过原因', 'Hide skip explanation', 'スキップの理由を隠す'],
  recipes: ['展开路线提示（含剧透）', 'Show route tips (spoilers)', '攻略のヒントを表示（ネタバレあり）'],
  evidence: ['查看验证报告', 'View verification report', '検証レポートを見る'],
  source: ['脚本出处', 'Script source', 'スクリプトの出典'],
  trigger: ['触发选项', 'Triggering answer', 'きっかけの選択肢'],
  goalDetails: ['目标详情与达成确认', 'Goal details and completion', '目標の詳細と達成確認'],
  and: ['且', 'and', 'かつ'],
  or: ['或', 'or', 'または'],
  not: ['不满足', 'Not', '非該当'],
  lose: ['无法再进入', 'Closes route', '到達不可'],
  riskOf: ['可能错过', 'May close route', '到達できない可能性'],
  replace: ['可替换', 'Replaceable', '変更可'],
  choices: ['次选择', 'answers', '回の選択'],
  explain: [
    '替换选项后，后续步骤可能变化。',
    'Other answers can change the steps that follow.',
    '変更すると、その後の手順も変わることがあります。',
  ],
  progress: ['我的进度', 'My progress', '進行状況'],
  confirm: ['记录实际选择', 'Record your answer', '実際の選択を記録'],
  marked: ['我已达成此目标', 'I reached this goal', 'この目標を達成した'],
  local: [
    '仅保存在此浏览器，浏览攻略不会自动记录进度。',
    'Saved in this browser. Browsing never marks progress.',
    'このブラウザにのみ保存。閲覧だけでは記録されません。',
  ],
  unavailable: ['当前经历下无法达成。', 'Unavailable with this history.', 'この履歴では到達できません。'],
  conflict: [
    '此选择与当前经历不符。',
    'This answer conflicts with your history.',
    'この選択は記録した履歴と一致しません。',
  ],
  undo: ['撤回上一步', 'Undo last answer', '直前の記録を戻す'],
  rewind: ['回到此处重选', 'Choose again here', 'ここから選び直す'],
  discard: ['撤回', 'Remove', '取り消す回答'],
  clear: ['清空本章记录', 'Clear chapter log', '章の記録を消去'],
  logOnly: [
    '仅修改攻略记录。达成标记和游戏存档保持不变。',
    'Only the guide log changes. Completed goals and game saves are untouched.',
    '攻略の記録のみ変更します。達成記録とセーブデータはそのままです。',
  ],
  check: ['确认撤回？', 'Remove these answers?', '回答を取り消しますか？'],
  prior: ['DREAM 前提', 'DREAM prerequisites', 'DREAM の前提'],
  from: ['起点', 'Start from', '開始地点'],
  transfer: [
    '请在标题画面确认 AIR 可用后单独进入。',
    'Enter AIR separately when available on the title screen.',
    'タイトル画面で AIR 編が選べるときに別途開始してください。',
  ],
  storage: [
    '无法保存进度。当前记录仅在本页有效。',
    'Storage unavailable. Changes last until reload.',
    '保存できません。再読み込みで変更が失われます。',
  ],
  invalid: [
    '本地进度与本版本不符。继续记录会覆盖原数据。',
    'Incompatible saved progress. Your next edit will replace it.',
    '保存データは非対応です。次の変更で上書きします。',
  ],
  searchHint: ['输入选项、日期或编号，如 #81', 'Choice, date or number, e.g. #81', '選択肢・日付・番号（例 #81）'],
  locate: ['定位', 'Locate', '位置を表示'],
  section: ['章节段落', 'Section', 'セクション'],
  conditionHint: [
    '攻略会根据已知记录判断分支。若取决于未知的继承经历，请先比较两种走法。',
    'The guide checks known choices. If the branch depends on unknown DREAM history, compare both paths.',
    '記録した選択に応じて判定します。引き継いだ履歴が不明な場合は、両方の進み方を比べてください。',
  ],
  target: ['设为攻略目标', 'Plan for this goal', 'この目標で計画する'],
  recorded: ['已记录', 'Recorded', '記録済み'],
  undone: ['已撤回', 'Undid', '取り消し'],
  matchedRoute: ['匹配路线', 'Matched route', 'ルート一致'],
  completion: ['达成记录', 'Goals reached', '達成記録'],
} as const

export function translate(locale: Locale) {
  const column = { zh: 0, en: 1, ja: 2 }[locale]
  const text = (triple: readonly (string | null)[]) => triple[column] ?? ''
  const app = Object.fromEntries(Object.entries(labels).map(([key, value]) => [key, text(value)])) as Record<
    keyof typeof labels,
    string
  >
  const answers = (n: number) => `${n}\u00a0${locale === 'en' && n === 1 ? 'answer' : app.choices}`
  return { ...messages[locale], ...app, text, locale, answers }
}
export type Copy = ReturnType<typeof translate>
