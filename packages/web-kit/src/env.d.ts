declare module '*.css?url' {
  const href: string
  export default href
}
declare module '*.wasm' {
  const wasm: WebAssembly.Module
  export default wasm
}
declare module 'virtual:social-cards' {
  const cards: Map<string, import('./social-card.server.tsx').SocialCard>
  export default cards
}
declare const __GUIDE_VERSION__: string
