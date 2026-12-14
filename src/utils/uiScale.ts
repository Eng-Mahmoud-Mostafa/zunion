/**
 * Computers show the app scaled down (see the `--ui-scale` rule in styles.css).
 * The browser reports the window and the pointer in screen pixels, so divide
 * them by this before using them as CSS positions inside the page.
 */
export const uiScale = () => Number(getComputedStyle(document.documentElement).getPropertyValue("--ui-scale")) || 1;
