// The headless Chromium for the browser tests, from playwright-core.
// playwright-core looks in the platform's default cache (on Linux under
// XDG_CACHE_HOME or ~/.cache, on macOS under ~/Library/Caches), or in
// PLAYWRIGHT_BROWSERS_PATH when it is set, for CI or a shared cache.
export const { chromium } = await import('playwright-core');
