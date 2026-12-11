const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { Highlighter } = require("../dist/cjs/core/Highlighter");
const { Python } = require("../dist/cjs/languages/Python");

const themeDirectory = path.join(__dirname, "../src/themes");
const backgrounds = {
  dark: "#11151b",
  light: "#edf0f4",
};
const referenceMidnight = {
  keyword: "#c792ea",
  function: "#dcdcaa",
  string: "#ce9178",
  number: "#b5cea8",
  variable: "#9cdcfe",
  type: "#4ec9b0",
  comment: "#7f9b85",
  operator: "#d4d4d4",
};
const requiredClasses = [
  "keyword", "function", "string", "number", "variable", "property",
  "type", "comment", "operator", "bracket",
];

function colorsFor(css, theme) {
  const colors = new Map();
  const selector = new RegExp(
    `\\.nsh-theme-${theme} \\.nsh-([a-z-]+)\\s*\\{\\s*color:\\s*(#[0-9a-fA-F]{3,8})`,
    "g",
  );
  for (const match of css.matchAll(selector)) {
    assert.equal(colors.has(match[1]), false, `${theme} repeats .nsh-${match[1]}`);
    colors.set(match[1], match[2].toLowerCase());
  }
  return colors;
}

function defaultForegroundFor(css, theme) {
  const selector = new RegExp(
    `\\.nsh-theme-${theme}\\.nsh-highlighter\\s*\\{\\s*color:\\s*(#[0-9a-fA-F]{3,8})`,
  );
  return selector.exec(css)?.[1].toLowerCase();
}

function luminance(hex) {
  const value = hex.slice(1);
  const channels = value.length === 3
    ? [...value].map((channel) => parseInt(channel + channel, 16) / 255)
    : value.match(/.{2}/g).map((channel) => parseInt(channel, 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(left, right) {
  const a = luminance(left);
  const b = luminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test("every built-in theme styles all token classes used by language rules", () => {
  const sourceFiles = fs
    .readdirSync(path.join(__dirname, "../src/languages"))
    .filter((file) => file.endsWith(".ts"));
  const directClasses = new Set();
  for (const file of sourceFiles) {
    const source = fs.readFileSync(path.join(__dirname, "../src/languages", file), "utf8");
    for (const match of source.matchAll(/className:\s*"nsh-([a-z-]+)"/g)) {
      directClasses.add(match[1]);
    }
  }

  for (const theme of ["dark", "light"]) {
    const css = fs.readFileSync(path.join(themeDirectory, `${theme}.css`), "utf8");
    const colors = colorsFor(css, theme);
    for (const className of [...requiredClasses, ...directClasses]) {
      assert.ok(colors.has(className), `${theme} is missing .nsh-${className}`);
    }
    for (const color of colors.values()) {
      assert.match(color, /^#[0-9a-f]{6}$/i, `${theme} has invalid color ${color}`);
    }
  }
});

test("dark theme matches the current NCE Midnight syntax palette", () => {
  const css = fs.readFileSync(path.join(themeDirectory, "dark.css"), "utf8");
  const colors = colorsFor(css, "dark");
  for (const [category, expected] of Object.entries(referenceMidnight)) {
    assert.equal(colors.get(category), expected, category);
  }
});

test("theme foregrounds meet 4.5:1 contrast against current NCE surfaces", () => {
  for (const theme of ["dark", "light"]) {
    const css = fs.readFileSync(path.join(themeDirectory, `${theme}.css`), "utf8");
    const colors = colorsFor(css, theme);
    const defaultForeground = defaultForegroundFor(css, theme);
    assert.ok(defaultForeground, `${theme} is missing the default foreground`);
    assert.match(defaultForeground, /^#[0-9a-f]{6}$/i);
    assert.ok(
      contrastRatio(defaultForeground, backgrounds[theme]) >= 4.5,
      `${theme} default foreground has insufficient contrast`,
    );
    for (const category of requiredClasses) {
      const ratio = contrastRatio(colors.get(category), backgrounds[theme]);
      assert.ok(ratio >= 4.5, `${theme} .nsh-${category} contrast is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("invalid theme names fall back to dark", () => {
  const highlighter = new Highlighter(new Python(), { theme: "missing theme" });
  assert.match(highlighter.highlight("def f(): pass").html, /nsh-theme-dark/);

  highlighter.setTheme("invalid/name");
  assert.match(highlighter.highlight("def f(): pass").html, /nsh-theme-dark/);
});

test("Python semantic token classes remain stable across built-in themes", () => {
  const highlighter = new Highlighter(new Python(), { includeClasses: true });
  const code = "def f(value: list[User]) -> None: pass";
  const dark = highlighter.highlight(code).tokens;
  highlighter.setTheme("light");
  const light = highlighter.highlight(code).tokens;

  assert.deepEqual(
    light.map((token) => [token.value, token.type, token.className]),
    dark.map((token) => [token.value, token.type, token.className]),
  );
});
