declare global {
  interface Window { __passFiles?:Record<string,string> }
}

/** Portable builds provide a table of local object URLs. The site loads the exact
 * same files relative to its base, including when deployed under a subdirectory. */
export function asset(path:string) {
  const embedded=typeof window!=='undefined'?window.__passFiles?.[path]:undefined
  return embedded ?? (import.meta.env?.BASE_URL??'./')+path
}
