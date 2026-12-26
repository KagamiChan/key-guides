import { test, expect, vi } from 'vitest'
import { createPublicationLoader, type PublicationReader } from '@key-guides/web-kit/publication'

test('resolves only declared sections and loads optional artifacts independently on demand', async () => {
  const files: Record<string, unknown> = {
    'manifest.json': { sections: [{ id: 'first' }] },
    'sections/first.json': { cards: {}, diagram: {} },
    'planner.json': { rows: [] },
    'guidebook.json': { references: [] },
    'search.json': [],
  }
  const read = vi.fn(async (path: string) => files[path])
  const loader = createPublicationLoader(read as PublicationReader)
  expect(read).not.toHaveBeenCalled()
  await Promise.all([loader.manifest(), loader.section('first'), loader.section('first')])
  await expect(loader.section('../planner')).rejects.toThrow('Unknown section')
  expect(read.mock.calls.flat()).toEqual(['manifest.json', 'sections/first.json'])
  read.mockRejectedValueOnce(Error('offline'))
  await expect(loader.search()).rejects.toThrow('offline')
  expect(await loader.search()).toEqual([])
  expect(await loader.guidebook()).toEqual(files['guidebook.json'])
  expect(await loader.planner()).toEqual(files['planner.json'])
  expect(read.mock.calls.flat().slice(2)).toEqual(['search.json', 'search.json', 'guidebook.json', 'planner.json'])
})
