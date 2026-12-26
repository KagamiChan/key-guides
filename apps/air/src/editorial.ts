import type { EditorialBundle } from '@key-guides/model'
import type { buyingGuide as guide } from '@key-guides/air'
import raw from '../out/editorial.json?raw'
export const { editorial, buyingGuide }: { editorial: EditorialBundle; buyingGuide: typeof guide } = JSON.parse(raw)
