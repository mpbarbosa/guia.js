/// <reference types="vite/client" />

/** Short git SHA the bundle was built from (Vite `define`; absent under Jest). */
declare const __GIT_COMMIT__: string;
/** ISO-8601 UTC timestamp of the build (Vite `define`; absent under Jest). */
declare const __BUILD_TIME__: string;

declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, any>;
  export default component;
}
