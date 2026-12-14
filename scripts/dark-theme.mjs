// Builds the dark theme from the light stylesheet, so new styles get a dark
// version without anyone writing it twice. Every colour declaration is repeated
// (changed or not) under the dark attribute, which keeps the cascade order.
const DARK = ':root[data-theme="dark"]';
const TEXT_VARS = /var\(--(navy|navy-deep|ink|dark)(\s*,[^()]*)?\)/g;
const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|\b(white|black)\b(?!-)/g;

function parse(token) {
  if (token === "white") return [255, 255, 255, 1];
  if (token === "black") return [0, 0, 0, 1];
  if (token[0] === "#") {
    let h = token.slice(1);
    if (h.length < 6) h = [...h].map((c) => c + c).join("");
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const parts = token.slice(token.indexOf("(") + 1, -1).split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const alpha = parts[3] === undefined ? 1 : parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
  const out = [...parts.slice(0, 3).map(Number), alpha];
  return out.every(Number.isFinite) ? out : null;
}

function shade(token, role) {
  const rgb = parse(token);
  if (!rgb) return token;
  const [r, g, b, a] = rgb;
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255;
  const chroma = max - min, l = (max + min) / 2;
  const s = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (chroma) {
    const [x, y, z] = [r / 255, g / 255, b / 255];
    h = max === x ? ((y - z) / chroma) % 6 : max === y ? (z - x) / chroma + 2 : (x - y) / chroma + 4;
    h = (h * 60 + 360) % 360;
  }
  const neutral = chroma < 0.08;
  const navy = h >= 200 && h <= 245 && l < 0.35;
  const hsl = (hue, sat, light) => `hsl(${Math.round(hue)} ${Math.round(sat * 100)}% ${Math.round(light * 100)}% / ${a})`;

  if (role === "text") {
    if (neutral || navy) return l < 0.6 ? hsl(218, 0.2, 0.92 - l * 0.45) : token;
    return l < 0.55 ? hsl(h, s * 0.85, 0.7) : token;
  }
  // Faint white washes belong to dark surfaces already (menu hover and the like).
  if (a < 0.5) return token;
  if (role === "border") {
    if (l < 0.6) return token;
    return neutral ? hsl(218, 0.2, 0.28) : hsl(h, 0.4, 0.32);
  }
  if (l >= 0.85) {
    if (!neutral) return hsl(h, 0.4, 0.18);
    // White panels stay a step above the page behind them.
    return hsl(218, 0.24, l >= 0.995 ? 0.13 : l >= 0.965 ? 0.095 : 0.13 + (1 - l) * 0.9);
  }
  return neutral && l > 0.6 ? hsl(218, 0.18, 0.3) : token;
}

function darkDeclaration(decl) {
  const prop = decl.prop.toLowerCase();
  const paint = (value, role) => {
    const source = role === "text" ? value.replace(TEXT_VARS, "#dbe4f5") : value;
    return source.replace(COLOR, (token) => shade(token, role));
  };
  if (["color", "-webkit-text-fill-color", "caret-color", "fill", "stroke"].includes(prop)) {
    return decl.clone({ value: paint(decl.value, "text") });
  }
  if (prop === "background-color" || prop === "background-image") return decl.clone({ value: paint(decl.value, "bg") });
  if (prop === "background") {
    if (decl.value.includes("gradient(")) return decl.clone({ prop: "background-image", value: paint(decl.value, "bg") });
    if (decl.value.includes("url(")) return null;
    const found = decl.value.match(/var\([^()]*(\([^()]*\))?[^()]*\)|#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|\b(white|black|transparent|none|inherit)\b/);
    if (!found) return null;
    return decl.clone({ prop: "background-color", value: found[0] === "none" ? "transparent" : paint(found[0], "bg") });
  }
  if (/^(border|outline)(-(top|right|bottom|left|inline|block|inline-start|inline-end))?(-color)?$/.test(prop)) {
    if (prop.endsWith("-color")) return decl.clone({ value: paint(decl.value, "border") });
    const found = decl.value.match(/var\(--[^()]*\)|#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|\b(white|black|transparent)\b/);
    return found ? decl.clone({ prop: `${prop}-color`, value: paint(found[0], "border") }) : null;
  }
  return null;
}

const darkSelector = (selector) =>
  selector.startsWith(":root") ? DARK + DARK.slice(":root".length) + selector.slice(":root".length)
  : /^html(?![\w-])/.test(selector) ? DARK + selector.slice("html".length)
  : `${DARK} ${selector}`;

function darkNodes(container, postcss) {
  const out = [];
  for (const node of container.nodes ?? []) {
    if (node.type === "rule") {
      const decls = node.nodes.filter((child) => child.type === "decl").map(darkDeclaration).filter(Boolean);
      if (decls.length) out.push(postcss.rule({ selectors: node.selectors.map(darkSelector), nodes: decls }));
    } else if (node.type === "atrule" && ["media", "supports"].includes(node.name) && !/\bprint\b/.test(node.params)) {
      const inner = darkNodes(node, postcss);
      if (inner.length) out.push(postcss.atRule({ name: node.name, params: node.params, nodes: inner }));
    }
  }
  return out;
}

// Variables and browser controls. `:where` keeps these below every class rule.
const BASE = `
${DARK} { color-scheme: dark; --bg: #0f141d; --panel: #1a212e; --line: #2c3546; --muted: #9aa4b5; color: #e5e7eb; }
${DARK} :where(input, select, textarea) { background-color: #141b27; color: #e5e7eb; }
${DARK} .nf-radio-mark { border-color: #8b95a8 !important; }
`;

export default function darkTheme() {
  return {
    postcssPlugin: "zunion-dark-theme",
    OnceExit(root, { postcss }) {
      if (!root.source?.input.file?.replace(/\\/g, "/").endsWith("/src/styles.css")) return;
      // Printing from the app stays on white paper, so all of this is screen only.
      const screen = postcss.atRule({ name: "media", params: "screen", nodes: [] });
      const dark = darkNodes(root, postcss);
      screen.append(...postcss.parse(BASE).nodes, ...dark);
      root.append(screen);
    },
  };
}
darkTheme.postcss = true;
