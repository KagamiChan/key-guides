export function prefersMarkdown(acceptHeader: string | null): boolean {
  const qualities = new Map<string, number>()
  // A quoted media parameter can contain commas and semicolons.
  const ranges = acceptHeader?.replace(/"(?:[^"\\]|\\.)*"/g, '""').split(',') ?? []
  for (const range of ranges) {
    const type = range.split(';', 1)[0].trim().toLowerCase()
    if (type !== 'text/markdown' && type !== 'text/html' && type !== 'text/*' && type !== '*/*') continue
    const weight = /;\s*q\s*=([^;]*)/i.exec(range)?.[1].trim()
    const quality = weight && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(weight) ? Math.max(0, Math.min(1, Number(weight))) : 1
    qualities.set(type, Math.max(qualities.get(type) ?? 0, quality))
  }
  const markdown = qualities.get('text/markdown') ?? 0
  const html = qualities.get('text/html') ?? qualities.get('text/*') ?? qualities.get('*/*') ?? 0
  return markdown > 0 && markdown >= html
}
