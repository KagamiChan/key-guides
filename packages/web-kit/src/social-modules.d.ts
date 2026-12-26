declare module 'virtual:social-cards' {
  export const brand: string
  const cards: ReadonlyMap<string, import('./card.ts').SocialCard>
  export default cards
}
declare module '*.wasm' {
  const wasm: WebAssembly.Module
  export default wasm
}
declare module 'cloudflare:workers' {
  export const env: import('./worker.ts').AssetEnv
}
