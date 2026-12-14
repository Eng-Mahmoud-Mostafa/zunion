// CSS zoom does not shrink vh and vw, so a full-height menu would only reach
// half the screen. Dividing them by the scale keeps them relative to the window.
export default function screenUnits() {
  return {
    postcssPlugin: "zunion-screen-units",
    Declaration(decl) {
      if (decl.value.includes("--ui-scale") || !/\d(d|s|l)?v[hw]\b/.test(decl.value)) return;
      decl.value = decl.value.replace(/(-?\d*\.?\d+)((?:d|s|l)?v[hw])\b/g, "calc($1$2 / var(--ui-scale, 1))");
    },
  };
}
screenUnits.postcss = true;
