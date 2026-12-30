import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Liefert jedes `uses:`, das nicht auf einen Commit-SHA zeigt. Lokale Actions (./) sind ausgenommen.
const unpinned = (yaml) => [...yaml.matchAll(/^[ \t-]*["']?uses["']?[ \t]*:[ \t]*["']?([^\s"'#]+)/gm)]
    .map(m => m[1])
    .filter(ref => !ref.startsWith('./') && !/@[0-9a-f]{40}$/.test(ref));

const dir = fileURLToPath(new URL('../.github/workflows', import.meta.url));

describe('CI workflows', () => {
    it('reports tags, branches and short SHAs but accepts full SHAs and local actions', () => {
        const yaml = [
            '      - uses: actions/checkout@v7',
            '        uses: "actions/setup-node@main"',
            '    uses: owner/repo/.github/workflows/x.yml@3d3c42e',
            '      - uses: actions/cache@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
            '      - uses: ./.github/actions/local',
        ].join('\n');
        expect(unpinned(yaml)).toEqual(['actions/checkout@v7', 'actions/setup-node@main', 'owner/repo/.github/workflows/x.yml@3d3c42e']);
    });

    it('pins every action in .github/workflows to a commit SHA', () => {
        const files = existsSync(dir) ? readdirSync(dir).filter(f => /\.ya?ml$/.test(f)) : [];
        const found = files.flatMap(f => unpinned(readFileSync(join(dir, f), 'utf8')).map(ref => `${f}: ${ref}`));
        expect(found).toEqual([]);
    });
});
