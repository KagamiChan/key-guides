import { createFileRoute } from '@tanstack/react-router'
import { loadGuide, guideHead } from '@key-guides/web-kit/start'
import { GuidePage } from '@key-guides/guide-ui/app'
import type { ComponentType } from 'react'
import { Slot } from '../slot.tsx'

const content = import.meta.glob<ComponentType>('../content/*.mdx', { eager: true, import: 'default' })
export const Route = createFileRoute('/$')({
  loader: loadGuide,
  head: guideHead,
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return <GuidePage data={data} content={content} tools={<Slot locale={data.locale} />} />
}
