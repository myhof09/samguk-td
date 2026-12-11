// The music files (vite.config.ts musicFiles): track id -> its URL (same site, or the web site for the 앱인토스 build).
declare module 'virtual:music' {
  export const MUSIC_URL: Record<string, string>;
}
