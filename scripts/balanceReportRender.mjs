/** Turns the measurements of balanceReportData.mjs into Markdown. */
import { ARENAS } from '../js/data/arenas.js';
import { formatFights } from './balanceLadder.mjs';
import { PART_BUDGETS } from './balanceParts.mjs';
import { damagePerSecond } from './balanceReportData.mjs';
import { familyZ, quantileInterval, shareInterval } from './balanceStats.mjs';

const num = (v, digits = 1) => v.toFixed(digits).replace('.', ',');
const table = (header, rows) => [
    `| ${header.join(' | ')} |`,
    `|${header.map((h, i) => (i === 0 ? '---' : '---:')).join('|')}|`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
].join('\n');

/** Win percentage of n fights with the half width of its interval. */
const rate = (pct, n) => {
    const { low, high } = shareInterval(Math.round(pct / 100 * n), n);
    return `${num(pct)} ±${num((high - low) * 50)}`;
};
const decided = (r) => r.wins + r.losses;
const seconds = (values) => {
    const [p10, p50, p90] = [0.1, 0.5, 0.9].map((q) => quantileInterval(values, q));
    const show = (q) => `${num(q.value, 0)} (${num(q.low, 0)}–${num(q.high, 0)})`;
    return [String(values.length), show(p50), show(p10), show(p90)];
};
const FIXED_LABEL = { null: 'automatisch' };

const share = (r) => `${num(r.mean * 100)} ±${num(r.half * 100)}`;

function confirmationTable({ parts, confirmed }) {
    const first = new Map(parts.map((r) => [r.part.id, r]));
    return table(
        ['Teil', 'Preis', 'erste Messung % (± 95 %, unkorrigiert)', 'erstes Urteil', 'Nachmessung % (± 95 %, unkorrigiert)', 'Kämpfe', 'gesichert'],
        [...confirmed].sort((a, b) => b.mean - a.mean).map((r) => {
            const before = first.get(r.part.id);
            return [
                `${r.part.name} (${r.part.id})`, String(r.part.cost), share(before),
                before.verdict || `nur unkorrigiert ${before.uncorrected}`,
                share(r), String(r.fights), r.verdict || 'nein',
            ];
        }),
    );
}

function partsSection(data) {
    const { parts, confirmed } = data;
    const rows = [...parts].sort((a, b) => a.part.slot.localeCompare(b.part.slot) || b.mean - a.mean);
    return [
        '## 1. Siegquote je Teil bei gleichem Gesamtwert',
        '',
        `Zufällige volle Bots (2 Waffen, Rumpf, Beine, Energie) mit gleichem Gesamtwert (±5 %) in den Preisstufen ${PART_BUDGETS.join(', ')} C, beide Seiten als "Mensch" gespielt, je Paar zweimal mit getauschten Seiten. Ein Teil zählt in den Stufen, in denen es 2,5 bis 40 % des Werts kostet. Energiewaffen nur mit ausreichendem Kern. ± = 95-%-Intervall über die Paare. "stark" / "schwach" nur, wenn das Intervall ganz über 57 % bzw. unter 43 % liegt, und zwar nach Bonferroni-Korrektur für alle ${parts.length} verglichenen Teile (z = ${num(familyZ(parts.length), 2)} statt 1,96). Spalten je Stufe sind Einzelwerte, ihr Intervall ist um etwa die Wurzel aus der Zahl der Stufen breiter: bei 2 bis 5 Stufen Faktor 1,4 bis 2,2, bei einer Stufe 1.`,
        '',
        table(
            ['Teil', 'Slot', 'Preis', 'Siege %', '±', 'Kämpfe', 'Urteil', ...PART_BUDGETS.map(String)],
            rows.map((r) => [
                `${r.part.name} (${r.part.id})`, r.part.slot, String(r.part.cost),
                num(r.mean * 100), num(r.half * 100), String(r.fights), r.verdict || '',
                ...PART_BUDGETS.map((b) => (r.byBudget[b] === undefined ? '–' : num(r.byBudget[b] * 100, 0))),
            ]),
        ),
        '',
        '### Nachmessung der auffälligen Teile',
        '',
        `Alle Teile, deren unkorrigiertes Intervall außerhalb liegt, mit neuen Paaren und Seeds (nicht mit der ersten Messung zusammengelegt). ± ist hier das unkorrigierte 95-%-Intervall. "gesichert": auch die Nachmessung liegt nach Bonferroni-Korrektur für diese ${confirmed.length} Teile außerhalb.`,
        '',
        confirmationTable(data),
    ].join('\n');
}

function durationSection({ fights, bossBuilds, bossFights }) {
    const ladder = ARENAS.flatMap((a) => [false, true].map((isBoss) => {
        const own = fights.filter((f) => f.arenaId === a.id && f.isBoss === isBoss).map((f) => f.durationSec);
        return [`${a.id} ${isBoss ? `Boss ${a.boss.name}` : 'Normalkampf'}`, ...seconds(own)];
    }));
    const fixed = bossBuilds.flatMap((b) => [['passend', b.matching], ['unpassend', b.unsuitable]]
        .map(([kind, r]) => [`Boss ${b.arenaId} ${kind}`, ...seconds(r.durations)]));
    const header = ['Kampf', 'Kämpfe', 'Median s', 'P10 s', 'P90 s'];
    return [
        '## 2. Kampfdauer',
        '',
        'In Klammern das 95-%-Intervall des jeweiligen Quantils.',
        '',
        '### Im Durchlauf (simulierter Spieler kauft und kämpft sich durch die Leiter)',
        '',
        table(header, ladder),
        '',
        `### Boss mit den festen Aufbauten aus \`npm run balance\` (je ${bossFights} Kämpfe)`,
        '',
        table(header, fixed),
    ].join('\n');
}

function wrongWeaponSection({ wrongWeapon }) {
    const n = wrongWeapon[0].targets[0].result.matching;
    const fights = n.wins + n.losses + n.draws;
    const targets = wrongWeapon[0].targets.map((t) => FIXED_LABEL[t.fixedTarget] || t.fixedTarget);
    const rows = wrongWeapon.flatMap((w) => ['matching', 'unsuitable'].map((kind) => [
        `${w.arena.id} ${kind === 'matching' ? 'passend' : 'unpassend'} (${w.builds[kind].label}, ${num(damagePerSecond(w.builds[kind]))} Schaden/s)`,
        ...w.targets.map((t) => rate(t.result[kind].winPct, decided(t.result[kind]))),
    ]));
    const diagnosis = wrongWeapon.flatMap((w) => {
        const r = w.targets[0].result;
        return ['matching', 'unsuitable'].map((kind) => [
            `${w.arena.id} ${kind === 'matching' ? 'passend' : 'unpassend'}`,
            num(r[kind].avgDurationSec),
            Object.entries(r[kind].ends).sort((a, b) => b[1] - a[1])
                .map(([end, count]) => `${end} ${num(count / fights * 100, 0)} %`).join(', '),
            num(r[kind].bossTorsoShare * 100, 0),
            num(r[kind].playerTorsoShare * 100, 0),
        ]);
    });
    return [
        '## 3. Falsche Waffe bei gleicher Schadensrate',
        '',
        `Siege % (±95 %, je Zelle ${fights} Kämpfe). "automatisch" ist die Zielwahl, mit der alle Zielprüfungen messen. Die anderen Spalten: Der Spieler tippt ein Ziel an und bleibt darauf, solange es steht (Dash und Reaktionszeit wie sonst).`,
        '',
        table(['Boss und Aufbau', ...targets], rows),
        '',
        '### Wie die Kämpfe enden (automatische Zielwahl)',
        '',
        'tko = alle Waffen zerstört, torso = Rumpf zerstört. Rumpf-Rest in % am Kampfende.',
        '',
        table(['Boss und Aufbau', 'Ø s', 'Enden', 'Rumpf-Rest Boss', 'Rumpf-Rest Spieler'], diagnosis),
    ].join('\n');
}

function ladderSection({ boss5, ladder, fights }) {
    const perRun = ARENAS.flatMap((a) => [false, true].map((isBoss) => {
        const own = fights.filter((f) => f.arenaId === a.id && f.isBoss === isBoss);
        const won = own.filter((f) => f.won).length;
        return [`${a.id} ${isBoss ? 'Boss' : 'Normalkampf'}`, num(own.length / ladder.totalRuns), rate(won / own.length * 100, own.length)];
    }));
    return [
        '## 4. Weg bis Boss 5',
        '',
        `${boss5.runs} Durchläufe in ${boss5.blockMedians.length} Seed-Blöcken: Median ${formatFights(boss5.median)}, P90 ${formatFights(boss5.p90)}. Median je Block ${boss5.blockMedians.map(formatFights).join(' / ')}, P90 je Block ${boss5.blockP90s.map(formatFights).join(' / ')}. Abgeschlossen ${num(ladder.completedPct)} %, Sackgassen ${ladder.deadEnds}.`,
        '',
        table(['Station', 'Kämpfe je Durchlauf', 'Siege %'], perRun),
    ].join('\n');
}

function knowledgeSection({ knowledge }) {
    const label = { full: 'wie im Spiel', blind: 'ohne Abklingzeiten', nodash: 'dasht nie' };
    const human = { full: 'kennt Gegner-Timer', blind: 'ohne Gegner-Timer' };
    const decidedMain = (k) => k.main.strat1Wins + k.main.strat2Wins;
    const rows = knowledge.map((k) => [
        `KI ${label[k.ai]}, Mensch ${human[k.human]}`,
        rate(k.main.strat1Pct, decidedMain(k)),
        ...k.bosses.map((b) => rate(b.matching.winPct, decided(b.matching))),
        ...k.bosses.map((b) => rate(b.unsuitable.winPct, decided(b.unsuitable))),
    ]);
    return [
        '## 5. Was die Gegner-KI weiß',
        '',
        'Die Arena zeigt vom Gegner HP, Energie und je Waffe, ob sie lädt (mit Restzeit) oder bereit ist (`getEnemyWeaponStatus` in js/ui/arenaViewModel.js). `hasIncomingThreat` in js/services/battleSim.js liest dagegen `enemy.lastAttackMs` und `getEffectiveCooldown` und löst den Dash aus, wenn eine Spielerwaffe in höchstens 250 ms bereit ist. Die Zielwahl (`pickFocusedCategoryTarget`) nutzt nur sichtbare Werte. Der simulierte "Mensch" (scripts/balanceStrategies.mjs) liest dieselben Zeiten der KI. "ohne Abklingzeiten": Jede intakte, bezahlbare Gegnerwaffe gilt als schussbereit, der Dash kommt also nach eigenem Takt. Ein Mensch kann die Zeiten ablesen, schaut dabei aber nicht dauernd hin: Ein realer Spieler liegt zwischen "Mensch kennt Gegner-Timer" (so messen alle Zielprüfungen) und "Mensch ohne Gegner-Timer".',
        '',
        `Siege % des Spielers aus entschiedenen Kämpfen (±95 %; Mensch gegen KI: ${knowledge[0].main.totalFights} Kämpfe, Boss: feste Aufbauten).`,
        '',
        table(['Wissen', 'Mensch vs KI', ...ARENAS.map((a) => `B${a.id} passend`), ...ARENAS.map((a) => `B${a.id} unpassend`)], rows),
    ].join('\n');
}

const pairText = ({ arenaId, equal }) => `B${arenaId} gleiche Schadensrate: passend ${num(equal.matching.winPct)} / unpassend ${num(equal.unsuitable.winPct)}`;
const checkKey = (c) => c.name;

/** Effect of one variant on the targets, compared with the unchanged game. */
export function describeEffect(variant, base) {
    const failed = variant.checks.filter((c) => !c.ok);
    const before = new Map(base.checks.map((c) => [checkKey(c), c.value]));
    const changed = variant.checks.filter((c) => before.get(checkKey(c)) !== c.value);
    return { passed: variant.checks.length - failed.length, total: variant.checks.length, failed, changed, before };
}

function proposalSummary({ proposals }) {
    const base = proposals[0];
    return table(['Vorschlag', 'Wirkung', 'Risiko'], proposals.slice(1).map((v) => {
        const e = describeEffect(v, base);
        const effect = [
            `${e.passed}/${e.total} Ziele`,
            ...(e.failed.length ? [`verletzt: ${e.failed.map((c) => `${c.name} = ${c.value}`).join('; ')}`] : []),
            `Boss-5-Median ${formatFights(v.boss5.median)} (P90 ${formatFights(v.boss5.p90)})`,
            ...v.bosses.map(pairText),
        ].join('<br>');
        return [`**${v.id}** ${v.title}`, effect, v.risk];
    }));
}

/** Win share of each changed part of a proposal, next to the unchanged game. */
export function partShares(variant) {
    const before = new Map(variant.partsBefore.map((row) => [row.part.id, row]));
    return variant.parts.map((row) => {
        const was = before.get(row.part.id);
        return `${row.part.name}: ${share(row)} % (Ist ${was ? `${share(was)} %` : '–'})`;
    });
}

function proposalSection({ proposals }) {
    const base = proposals[0];
    const n = base.bosses[0].fights;
    const blocks = proposals.map((v) => [
        v.id, formatFights(v.boss5.median), formatFights(v.boss5.p90), v.boss5.blockMedians.map(formatFights).join(' / '),
    ]);
    const bosses = proposals.map((v) => [
        v.id,
        ...v.bosses.flatMap((b) => [b.standard, b.equal].flatMap((r) =>
            [rate(r.matching.winPct, decided(r.matching)), rate(r.unsuitable.winPct, decided(r.unsuitable))])),
    ]);
    const details = proposals.slice(1).map((v) => {
        const e = describeEffect(v, base);
        const shares = partShares(v);
        return [
            `<details><summary><b>${v.id}</b> ${v.title}: ${e.passed}/${e.total}, ${e.changed.length} Werte geändert</summary>`,
            '',
            ...(shares.length ? [`Siegquote des geänderten Teils bei gleichem Gesamtwert, Ist mit gleicher Paarzahl und gleichen Preisstufen: ${shares.join(', ')}.`, ''] : []),
            e.changed.length
                ? table(['Ziel', 'Ist', 'mit Vorschlag', 'Ergebnis'], e.changed.map((c) => [c.name, e.before.get(c.name) ?? '–', c.value, c.ok ? 'PASS' : '**FAIL**']))
                : 'Kein Zielwert ändert sich.',
            '',
            '</details>',
        ].join('\n');
    });
    return [
        '## 6. Vorschläge im Durchlauf',
        '',
        'Werte nur in den Mess-Threads überschrieben. "Werte wie in parts.js" (HP vor dem Slot-Multiplikator). Zielnamen mit Messwerten wie in `npm run balance`.',
        '',
        table(['Variante', 'Boss-5-Median', 'P90', 'Median je Seed-Block'], blocks),
        '',
        `Boss 3 und 4, Siege % (±95 %, je ${n} Kämpfe); "Ziel" = Aufbauten aus \`npm run balance\`, "gleich" = gleiche Schadensrate:`,
        '',
        table(['Variante', ...[3, 4].flatMap((b) => ['Ziel passend', 'Ziel unpassend', 'gleich passend', 'gleich unpassend'].map((h) => `B${b} ${h}`))], bosses),
        '',
        ...details,
    ].join('\n');
}

export function summaryLines(data) {
    const named = (verdict) => data.confirmed.filter((p) => p.verdict === verdict)
        .sort((a, b) => Math.abs(b.mean - 0.5) - Math.abs(a.mean - 0.5));
    const list = (rows) => rows.map((r) => `${r.part.name} ${num(r.mean * 100, 0)} %`).join(', ') || 'keines';
    const wrong = (id, target) => data.wrongWeapon[id - 1].targets.find((t) => t.fixedTarget === target).result;
    const [full, blind] = data.knowledge;
    const bossMedians = data.bossBuilds.map((b) => num(quantileInterval(b.matching.durations, 0.5).value, 0));
    return [
        `Gesichert zu stark für den Preis (${named('stark').length} Teile): ${list(named('stark'))}.`,
        `Gesichert zu schwach für den Preis (${named('schwach').length} Teile): ${list(named('schwach'))}.`,
        `Kampfdauer Boss 1 bis 5 (Median, passende Waffe): ${bossMedians.join(' / ')} s.`,
        `Boss 3 mit falscher Waffe: ${num(wrong(3, null).unsuitable.winPct)} % Siege, Boss 4: ${num(wrong(4, null).unsuitable.winPct)} % (Boss 4 mit Ziel L-Arm: ${num(wrong(4, 'L-Arm').unsuitable.winPct)} %, passend dann ${num(wrong(4, 'L-Arm').matching.winPct)} %).`,
        `Bis Boss 5: Median ${formatFights(data.boss5.median)}, P90 ${formatFights(data.boss5.p90)}, je Seed-Block ${data.boss5.blockMedians.map(formatFights).join(' / ')} (Ziel 30 bis 60).`,
        `KI ohne Blick auf Abklingzeiten: Mensch vs KI ${num(full.main.strat1Pct)} % → ${num(blind.main.strat1Pct)} %.`,
    ];
}

function omissionSection({ omission }) {
    return [
        '## Ein Teil weglassen (Arena 2 bis 5, geübt)',
        '',
        'Größter Gewinn an Siegquote in Punkten, wenn dem Aufbau das Teil fehlt.',
        '',
        '| Arena | Paare | Ø Sieg% volle Zufallsaufbauten | R-Arm | Rumpf | Beine | Energie |',
        '|---|---:|---:|---:|---:|---:|---:|',
        ...omission.map((o) => `| ${o.arenaId} | ${o.pairs} | ${num(o.fullPct, 1)} | ${Object.values(o.worst).map((p) => num(p.to - p.from, 1)).join(' | ')} |`),
    ].join('\n');
}

export function renderReport(data) {
    return [
        '# Balance-Bericht',
        '',
        ...summaryLines(data).map((l) => `- ${l}`),
        '',
        ...(data.proposals ? [proposalSummary(data), ''] : []),
        `Erzeugt mit \`npm run balance:report${data.proposals ? ' -- --vorschlaege' : ''}\`${data.scale === 1 ? '' : ` (--scale=${data.scale})`}, ${num(data.elapsedSec, 0)} s mit ${data.workers} Workern. Feste Seeds, gleicher Stand ergibt gleiche Zahlen.`,
        '',
        partsSection(data),
        '',
        durationSection(data),
        '',
        wrongWeaponSection(data),
        '',
        ladderSection(data),
        '',
        knowledgeSection(data),
        '',
        omissionSection(data),
        '',
        data.proposals
            ? proposalSection(data)
            : 'Vorschläge und ihre Wirkung auf alle Ziele (Abschnitt 6) misst erst `npm run balance:report -- --vorschlaege`.',
        '',
    ].join('\n');
}
