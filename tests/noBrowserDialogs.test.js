import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function stripComments(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

export function findBrowserDialogCalls(source) {
    const cleaned = stripComments(source);
    const matches = [];
    const regex = /\b(?:window\.)?(alert|confirm|prompt)\s*\(/g;
    let match;
    while ((match = regex.exec(cleaned)) !== null) {
        const line = cleaned.slice(0, match.index).split('\n').length;
        matches.push({ fn: match[1], line });
    }
    return matches;
}

function collectJsFiles(dir) {
    const results = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...collectJsFiles(fullPath));
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            results.push(fullPath);
        }
    }
    return results;
}

describe('No browser alert()/confirm()/prompt() dialogs', () => {
    it('detects alert(), confirm(), window.confirm() and prompt(), while ignoring comments', () => {
        const sample = [
            '// alert("commented out")',
            '/* confirm("block comment") */',
            '<!-- alert("html comment") -->',
            'if (confirm("sure?")) {',
            '    alert("done");',
            '    window.prompt("name?");',
            '}',
        ].join('\n');

        expect(findBrowserDialogCalls(sample).map((m) => m.fn)).toEqual(['confirm', 'alert', 'prompt']);
    });

    it('contains zero alert(), confirm(), or prompt() calls in index.html and js/', () => {
        const files = [join(ROOT, 'index.html'), ...collectJsFiles(join(ROOT, 'js'))];
        const violations = [];

        for (const file of files) {
            const content = readFileSync(file, 'utf8');
            const found = findBrowserDialogCalls(content);
            for (const hit of found) {
                const rel = file.slice(ROOT.length + 1);
                violations.push(`${rel}:${hit.line} (${hit.fn}() verboten)`);
            }
        }

        expect(violations).toEqual([]);
    });
});
