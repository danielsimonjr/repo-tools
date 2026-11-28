/** Types the `.wasm` imports of Bun's file loader; no import names this file, so tsconfig's `include` reads it. */
declare module "*.wasm" {
  const path: string;
  export default path;
}
