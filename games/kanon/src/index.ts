import { loadPublication, readCatalog } from '@key-guides/compiler'
import { editorial } from './editorial.ts'
import { kanon } from './policy.ts'

export * from './editorial.ts'
export * from './policy.ts'
export const loadEditorial = () => editorial

// Chinese recovery copy is keyed by physical menu and zero-based answer.
const commonEndingOptions: [string, number, string][] = [
  ['seen180+141946', 1, '推掉邀约，课堂插曲后走向共通坏结局。'],
  ['seen198+151766', 1, '否认特别的感情，走向共通坏结局。'],
  ['seen288+64960', 0, '独自查看。若曾催促舞，接下来怎么阻止她都进共通坏结局。'],
  ['seen288+64960', 1, '先问舞，避开这组通向共通坏结局的条件。'],
  ['seen288+128970', 0, '扑向舞。若18日催她加油、28日又独自查看异响，仍会进入共通坏结局。'],
  ['seen288+128970', 1, '只靠喊声制止她，进入共通坏结局。'],
  ['seen401+39282', 1, '自称顺利，跳过今晚的邀请和明晚的复习选择，生日话题后进共通坏结局。'],
  ['seen401+40910', 0, '谢绝后明晚也不能选一起学习，聊过生日后转入共通坏结局。'],
  ['seen401+94478', 1, '独自背书，生日话题后进共通坏结局。'],
  ['seen401+140088', 1, '独自埋头背书，进入共通坏结局。'],
  ['seen420+107992', 1, '只说在意，转入共通坏结局。'],
  ['seen420+166492', 0, '跟名雪去食堂，跳过明天的选择，周一的话题后进共通坏结局。'],
  ['seen420+187914', 0, '改去食堂，周一的话题后进共通坏结局。'],
  ['seen420+285014', 1, '祐一沉默着，没能点头。栞明白了，转身离开，进入共通坏结局。'],
]

export function loadKanon() {
  const catalog = readCatalog(kanon)
  catalog.events.sections.common!.title = ['共通坏结局 · 结局回溯', 'Common · Ending recovery', '共通エンドのやり直し']
  catalog.events.terminals['seen259+8348']!.title[0] = '共通坏结局'
  for (const [menu, pick, text] of commonEndingOptions) catalog.notes[menu]!.options[pick]![0] = text
  const bundle = loadPublication(kanon, catalog)
  const dates = kanon.calendar.map((date) => ({
    date,
    menus: Object.values(bundle.cards)
      .filter((card) => card.semanticKind === 'choice-menu' && card.date === date)
      .map((card) => card.id),
  }))
  return { ...bundle, dates }
}
