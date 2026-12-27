import type { GuideNode } from './node-schema.ts'
import { z } from 'zod'
import { visibleLabel, localize, localized, localeSeparator, type LangKey } from './language.ts'

export const id = z.string().min(1)
export const index = z.int().nonnegative()
export const guideRef = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('choice'), id, index }),
  z.strictObject({ kind: z.enum(['menu', 'condition', 'event', 'exit', 'section', 'route']), id }),
])
export type GuideRef = z.infer<typeof guideRef>
export const referencedTemplate = z.strictObject({ text: localized, refs: z.array(guideRef) })
export type ReferencedTemplate = z.infer<typeof referencedTemplate>
export const referenceToken = z.strictObject({
  ref: guideRef,
  section: id,
  label: localized,
  full: localized.optional(),
})
export type ReferenceToken = z.infer<typeof referenceToken>
export const segments = z.array(z.union([id, referenceToken])).min(1)
export type Segment = string | ReferenceToken

export function selectSegmentText(segment: Segment, lang: LangKey, spoilers = false) {
  return typeof segment === 'string' ? segment : visibleLabel(segment, spoilers)[lang]
}

export function qualifyCommentLinks(
  tokens: ReferenceToken[],
  lang: LangKey,
  sectionLabel: (id: string, lang: LangKey) => string,
) {
  return tokens.map((token) => {
    const label = token.label[lang]
    if (!tokens.some((other) => other.section !== token.section && other.label[lang] === label)) return token
    return {
      ...token,
      label: { ...token.label, [lang]: sectionLabel(token.section, lang) + localeSeparator(lang) + label },
    }
  })
}

export function parseSelectTemplate(
  input: ReferencedTemplate,
  resolve: (ref: GuideRef) => ReferenceToken,
  sectionLabel: (id: string, lang: LangKey) => string,
  choices: readonly Record<LangKey, string>[],
) {
  const { refs, text } = referencedTemplate.parse(input)
  const selectRefs = refs.map(resolve)
  let signature: string | undefined
  function parse(lang: LangKey) {
    const links = qualifyCommentLinks(selectRefs, lang, sectionLabel)
    const used: number[] = []
    const result: Segment[] = []
    for (const part of text[lang].split(/(\{(?:0|[1-9]\d*)\})/u)) {
      if (!part) continue
      if (/^\{\d+\}$/u.test(part)) {
        const i = Number(part.slice(1, -1))
        if (!links[i]) throw Error('Placeholder out of range: ' + part)
        used.push(i)
        result.push(links[i])
      } else {
        if (/[{}]|[#＃]\s*\d|之前选择\s*[【[]/u.test(part)) throw Error('Invalid literal or placeholder')
        if (
          /\d{1,2}月\s*\d{1,2}日|\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}\b|\b\d{1,2}\/\d{1,2}\b/iu.test(
            part,
          )
        )
          throw Error('Use a menu reference for gameplay dates')
        const quotes = [...part.matchAll(/["“「『【]([^"”」』】]+)["”」』】]/gu)].map((m) => m[1])
        if (choices.some((label) => part.trim() === label[lang] || quotes.includes(label[lang])))
          throw Error('Copied choice label')
        result.push(part)
      }
    }
    const key = used.sort().join(',')
    if (signature !== undefined && key !== signature) throw Error('Locale placeholder mismatch')
    signature = key
    return result
  }
  const parsed = { zh: parse('zh'), en: parse('en'), ja: parse('ja') }
  if (refs.some((_, i) => !signature?.split(',').includes(String(i)))) throw Error('Unused reference')
  return parsed
}

export function referenceId(ref: GuideRef) {
  return ref.kind === 'choice' ? ref.id + ':' + ref.index : ref.id
}
export function choiceLabel(option: Extract<GuideNode, { kind: 'option' }>, lang: LangKey) {
  return '[' + option.index + '] ' + option.label[lang]
}

export function nodeReference(
  ref: GuideRef,
  nodes: ReadonlyMap<string, GuideNode>,
  owner: (id: string) => string,
): ReferenceToken {
  const id = referenceId(ref)
  const node = nodes.get(id)
  const kind = ref.kind === 'choice' ? 'option' : ref.kind === 'exit' ? 'ending' : ref.kind
  if (!node || kind !== node.kind) throw Error('Dangling reference ' + id)
  const label =
    node.kind === 'option'
      ? localize((lang) => nodes.get(node.menu)!.label[lang] + localeSeparator(lang) + choiceLabel(node, lang))
      : node.label
  return { ref, section: owner(id), label, ...(node.kind === 'ending' ? { full: node.full } : {}) }
}
