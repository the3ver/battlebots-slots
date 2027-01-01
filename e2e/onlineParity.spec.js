import { test, expect } from '@playwright/test';
import { hashText, runFixedFights } from '../tests/helpers/fixedFights.js';

// Läuft in Chromium und Firefox gegen denselben Node-Wert: Alle drei rechnen damit gleich.
test('gleicher Seed und gleiche Eingaben: Browser und Node kommen zum selben Verlauf', async ({ page, browserName }) => {
    const node = JSON.stringify(runFixedFights().states);
    await page.goto('/modelle.html');
    const inBrowser = await page.evaluate(async () => {
        const fights = await import('/tests/helpers/fixedFights.js');
        const states = JSON.stringify(fights.runFixedFights().states);
        return { hash: fights.hashText(states), length: states.length };
    });
    console.log(`${browserName}: ${inBrowser.hash}, Node: ${hashText(node)}`);
    expect(inBrowser).toEqual({ hash: hashText(node), length: node.length });
});
