/** Which element a person means when they point somewhere, in real browsers. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import playwright from 'playwright';
import { buildParts } from '../tools/parts.mjs';

/** The place to point at has an x, what is meant has an m. Both may be the same element. */
const CASES = {
  'small print below a field': '<form><input style="display: block; width: 100%"><small x m>As it stands on the card</small><p>More</p></form>',
  'a word within a sentence': '<p m>Some <b x>bold</b> words</p>',
  'a word in a paragraph beside another': '<div m><span>€</span><span x>18,400</span></div>',
  'a span between divs': '<section><div>One</div><span x m>Two</span><div>Three</div></section>',
  'an icon in a button': '<button m><svg x width="16" height="16"></svg> Save</button>',
  'a picture in a linked card': '<a href="#" style="display: block"><img x m width="300" height="200" alt="Bread"><h3>Bread</h3><p>Good</p></a>',
  'a badge in a cell': '<table><tr><td><span x m style="background: #fdd; padding: 2px 8px">Late</span></td></tr></table>',
  'the text of a cell': '<table><tr><td m><span x>On time</span></td></tr></table>',
  'the empty part of a card': '<div m x style="border: 1px solid; padding: 60px 20px 20px"><p>Text</p></div>',
};

for (const name of (process.env.BROWSERS ?? 'chromium').split(',')) {
  describe(name, () => {
    let browser;
    let page;
    before(async () => {
      browser = await playwright[name].launch();
      page = await browser.newPage();
    });
    after(() => browser?.close());

    for (const [what, html] of Object.entries(CASES)) {
      test(what, async () => {
        await page.setContent(`<!doctype html><main style="width: 700px">${html}</main>`);
        await page.evaluate(await buildParts());
        const found = await page.evaluate(() => window.parts.meant(document.querySelector('[x]')).outerHTML);
        assert.equal(found, await page.evaluate(() => document.querySelector('[m]').outerHTML));
      });
    }
  });
}
