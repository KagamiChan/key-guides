import type { Locale } from '@key-guides/ui'
import type { Guide, Menu } from './catalog'
import { scoreBadge } from './nodes'
import { retrySources } from './progress'
import { dateLabel, positions, translate } from './words'

export function exportMarkdown(guide: Guide, locale: Locale) {
  const t = translate(locale)
  const i = positions[locale]
  const { cards, details, editorial } = guide
  const { anchors, events, notes } = details
  const menuNumber = (id: string) => (cards[id] as Menu).number
  const blocks = [
    '# Kanon · ' + t('Steam 全结局攻略', 'Steam walkthrough', 'Steam版 全エンド攻略'),
    '## ' + t('验证摘要', 'Verification summary', '検証の概要'),
    editorial.about.verification.map(({ label, value }) => `- ${label[i]} · ${value[i]}`).join('\n'),
    t(
      '下文包含剧透。各路线按日期合列，一轮游戏只会遇到其中一部分选项。',
      'Spoilers ahead. Each day covers multiple routes. Only some choices appear in a single run.',
      '以下はネタバレを含みます。日付ごとに複数のルートをまとめているため、一度のプレイで表示される選択肢は一部です。',
    ),
  ]
  // The final intro section describes the interactive slot browser.
  for (const { heading, body } of editorial.intro.slice(0, -1)) {
    blocks.push('## ' + heading[i], body[i])
  }
  blocks.push('## ' + t('存档点', 'Save points', 'セーブ地点'))
  for (const point of guide.savePoints) {
    const number = menuNumber(point.menu)
    blocks.push(
      `### ${point.date[i]} · #${number} ${point.title[i]}`,
      point.purpose[i],
      point.branches.map((b) => `- #${number}.${b.pick + 1} **${b.label[i]}** → ${b.leadsTo[i]}`).join('\n'),
    )
  }

  for (const { date, menus } of guide.dates) {
    blocks.push('## ' + dateLabel(Number(date.slice(3)), locale))
    for (const id of menus) {
      const menu = cards[id] as Menu
      const note = notes[id]!
      const prompt = anchors[id]!.prompt[i]
      const route = menu.section.startsWith('jan') ? '' : ' · ' + events.sections[menu.section]!.title[i]
      blocks.push(`### #${menu.number} ${menu.title[locale]}${route}`)
      if (guide.saveMenus.has(id)) blocks.push(t('**选择前存档**', '**Save before choosing**', '**選択前にセーブ**'))
      if (prompt) blocks.push('> ' + prompt)
      const skip = guide.skipById.get(id)
      if (skip) blocks.push(`**${skip.symptom[i]}** ${skip.cause[i]}`)
      blocks.push(note.summary[i])
      blocks.push(
        menu.children
          .map((child, pick) => {
            const option = cards[child]!
            const gain = scoreBadge(option, locale)
            return `${pick + 1}. **${option.title[locale]}** — ${note.options[pick]![i]}${gain ? ' · ' + gain : ''}`
          })
          .join('\n'),
      )
      if (note.outcome) blocks.push(note.outcome[i])
    }
  }

  blocks.push('## ' + t('结局', 'Endings', 'エンディング'))
  for (const id of guide.exits) {
    const terminal = events.terminals[id]!
    blocks.push('### ' + terminal.title[i], terminal.retry[i])
    for (const { menu, cases } of retrySources(guide, id)) {
      blocks.push(`- #${menuNumber(menu)} · ${cases.map((c) => c.hint[i]).join(' ')}`)
    }
  }
  blocks.push('## ' + t('事件', 'Events', 'イベント'))
  for (const event of Object.values(events.events)) {
    blocks.push(`### ${event.title[i]} · #${menuNumber(event.menu)}.${event.pick + 1}`, event.hint[i])
    if (event.outcome) blocks.push(event.outcome[i])
  }
  for (const { label, value, url } of editorial.about.licenses!) {
    if (url) blocks.push(`---\n\n${label[i]} · [${value[i]}](${url})`)
  }
  return blocks.join('\n\n') + '\n'
}
