// Minimal typings for web-standard globals available in Node, Deno and
// browsers. The package compiles without the DOM or Node libs on purpose,
// so it can't accidentally depend on either.
declare class TextEncoder {
  encode(input?: string): Uint8Array;
}

// Vitest (Vite) loads fixture files as strings with the `?raw` suffix.
declare module "*?raw" {
  const content: string;
  export default content;
}
