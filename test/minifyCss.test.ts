import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error - plain .mjs build helper, no type declarations
import { minifyCss } from '../scripts/minify-css.mjs';

// The build helper the css() plugin in rollup.config.js runs over
// toasts.css/toasts-layout.css before inlining them (#164).
describe('minifyCss', () => {
    it('strips comments and collapses whitespace', () => {
        expect(minifyCss('/* a */\n.a {\n    color: red;\n    /* b */\n}\n\n.b > .c, .d { x: 1; }'))
            .toBe('.a{color:red}.b>.c,.d{x:1}');
    });

    it('keeps whitespace that is significant', () => {
        expect(minifyCss('.a :hover { width: calc(100% - 2px); }')).toBe('.a :hover{width:calc(100% - 2px)}');
        expect(minifyCss('.a { margin: 0 auto; }')).toBe('.a{margin:0 auto}');
    });

    for (const file of ['toasts.css', 'toasts-layout.css']) {
        it(`${file}: no comments left, rule count unchanged, noticeably smaller`, () => {
            const src = readFileSync(resolve(__dirname, '../src', file), 'utf-8');
            const out = minifyCss(src);
            const withoutComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
            expect(out).not.toContain('/*');
            expect(out.split('{').length).toBe(withoutComments.split('{').length);
            expect(out.split('}').length).toBe(withoutComments.split('}').length);
            expect(out.length).toBeLessThan(src.length * 0.7);
        });
    }
});
