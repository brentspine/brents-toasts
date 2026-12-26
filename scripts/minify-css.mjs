// Minifies the bundled CSS before it's inlined into the JS bundle as a string
// (see the css() plugin in rollup.config.js and its mirror in vitest.config.ts).
// terser can't touch the inside of a string literal, so without this every
// build - minified ones included - ships toasts.css's full source comments
// (#164). Deliberately conservative: only strips comments and whitespace that
// can't be significant. Whitespace before `:` (`.a :hover` is a descendant
// selector) and around `+`/`-` (required inside `calc()`) is left alone.
// toasts.css/toasts-layout.css contain no string literals with meaningful
// whitespace, which this doesn't try to preserve.
export function minifyCss(css) {
    return css
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, ' ')
        .replace(/\s*([{};,>])\s*/g, '$1')
        .replace(/:\s+/g, ':')
        .replace(/;}/g, '}')
        .trim();
}
