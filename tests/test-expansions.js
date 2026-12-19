const assert = require('node:assert/strict');
const { loadAppFromFile, waitForOptimization, submitCodes, confirmReset } = require('./helpers');

(async () => {
  const dom = await loadAppFromFile();
  const { document, Event } = dom.window;
  const score = () => document.getElementById('score').textContent;
  const count = () => document.getElementById('count').textContent;
  const setExpansion = (value) => {
    const select = document.getElementById('expansions');
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const mainButton = (id) => document.querySelector(`#categories [data-card-id="${id}"]`);
  const itemButton = (id) => document.querySelector(`#cursed-categories [data-card-id="${id}"]`);
  const discardButton = (id) => document.querySelector(`#discard-categories [data-card-id="${id}"]`);
  const clickMain = (id) => mainButton(id).click();
  const clickCursed = (id) => itemButton(id).click();
  const clickDiscard = (id) => discardButton(id).click();
  const selectedMain = () =>
    [...document.querySelectorAll('#categories .pill.is-selected')].map((pill) => pill.dataset.cardId).sort();
  const selectedItems = () =>
    [...document.querySelectorAll('#cursed-categories .pill.is-selected')].map((pill) => pill.dataset.cardId).sort();

  document.getElementById('settings-close').click();

  // Both expansions swap replacements and add the eighth slot.
  setExpansion('both');
  assert.equal(document.querySelectorAll('#categories .pill').length, 70);
  assert.equal(document.querySelectorAll('#cursed-categories .pill').length, 24);
  assert.ok(document.querySelector('#categories [data-card-id="CH16"]'));
  assert.equal(document.querySelector('#categories [data-card-id="FR03"]'), null);
  assert.ok(document.querySelector('#cursed-categories [data-card-id="CH24"]'));
  assert.equal(document.getElementById('cursed-panel').hidden, false);
  assert.equal(document.getElementById('discard-panel').hidden, true);
  assert.equal(count(), '0 / 8');

  // Out-of-mode and replaced physical codes are ignored; replacements migrate.
  setExpansion('core');
  await confirmReset(dom);
  await submitCodes(dom, '1, 64, 91');
  assert.equal(document.getElementById('expansions').value, 'core');
  assert.deepEqual(selectedMain(), ['FR01']);
  assert.equal(count(), '1 / 7');

  setExpansion('suits');
  await confirmReset(dom);
  await submitCodes(dom, '3, 6, 57');
  assert.deepEqual(selectedMain(), ['CH16', 'CH17']);

  setExpansion('items');
  await confirmReset(dom);
  await submitCodes(dom, '91, 57');
  assert.equal(document.getElementById('expansions').value, 'items');
  assert.deepEqual(selectedItems(), ['CH24']);
  assert.equal(selectedMain().length, 0);

  // Portal opens slot 9; removing it trims the last-added regular card.
  setExpansion('both');
  await confirmReset(dom);
  ['FR01', 'FR02', 'FR04', 'FR05', 'FR07', 'FR09', 'FR10', 'FR11'].forEach(clickMain);
  clickCursed('CH46');
  clickMain('FR12');
  assert.equal(count(), '9 / 9');
  clickCursed('CH46');
  assert.equal(count(), '8 / 8');
  assert.equal(mainButton('FR12').classList.contains('is-selected'), false);

  // Extra-card sources stack to the hard cap of 9; Portal cannot exceed it.
  await confirmReset(dom);
  ['CH20', 'CH06', 'CH09'].forEach(clickMain);
  assert.equal(count(), '3 / 9');
  const normalIds = [...document.querySelectorAll('#categories .pill')]
    .map((button) => button.dataset.cardId)
    .filter((id) => !['CH20', 'CH06', 'CH09'].includes(id));
  normalIds.slice(0, 6).forEach(clickMain);
  assert.equal(count(), '9 / 9');
  assert.equal(mainButton(normalIds[6]).getAttribute('aria-disabled'), 'true');
  clickCursed('CH46');
  assert.equal(count(), '9 / 9');

  // Discard area is hidden without a reader, capped at 30, and reopens after removal.
  setExpansion('suits');
  await confirmReset(dom);
  assert.equal(document.getElementById('discard-panel').hidden, true);
  clickMain('CH11');
  assert.equal(document.getElementById('discard-panel').hidden, false);
  const discardIds = [...document.querySelectorAll('#discard-categories .pill')]
    .map((pill) => pill.dataset.cardId)
    .filter((id) => id !== 'CH11');
  discardIds.slice(0, 30).forEach(clickDiscard);
  assert.equal(document.getElementById('discard-count').textContent, '30');
  assert.equal(discardButton(discardIds[30]).getAttribute('aria-disabled'), 'true');
  clickDiscard(discardIds[0]);
  assert.equal(discardButton(discardIds[30]).getAttribute('aria-disabled'), 'false');

  // Mode changes migrate replacements, trim invalid cards, and clear stale discard.
  setExpansion('core');
  await confirmReset(dom);
  clickMain('FR01');
  clickMain('FR06');
  clickMain('FR03');
  setExpansion('suits');
  assert.equal(count(), '3 / 8');
  assert.deepEqual(selectedMain(), ['CH16', 'CH17', 'FR01']);
  clickMain('CH02');
  setExpansion('core');
  assert.deepEqual(selectedMain(), ['FR01', 'FR03', 'FR06']);

  setExpansion('items');
  await confirmReset(dom);
  clickMain('FR01');
  clickCursed('CH30');
  setExpansion('suits');
  assert.equal(selectedItems().length, 0);
  assert.deepEqual(selectedMain(), ['FR01']);

  setExpansion('suits');
  await confirmReset(dom);
  clickMain('CH11');
  clickDiscard('FR01');
  setExpansion('items');
  assert.equal(selectedMain().length, 0);
  assert.equal(document.querySelectorAll('#discard-categories .pill.is-discarded').length, 0);
  assert.equal(document.getElementById('discard-panel').hidden, true);

  // Reset clears hand/items/discard but preserves mode and player count.
  setExpansion('both');
  await confirmReset(dom);
  clickMain('CH06');
  const resetPlayers = document.querySelector('[data-player-count]');
  resetPlayers.value = '4';
  resetPlayers.dispatchEvent(new Event('change', { bubbles: true }));
  clickMain('CH11');
  clickDiscard('FR01');
  clickCursed('CH24');
  await confirmReset(dom);
  assert.equal(document.getElementById('expansions').value, 'both');
  assert.equal(dom.window.playerCount, 4);
  assert.equal(document.querySelectorAll('#categories .pill').length, 70);
  assert.equal(document.getElementById('cursed-panel').hidden, false);
  assert.equal(document.getElementById('discard-panel').hidden, true);
  assert.equal(selectedMain().length, 0);
  assert.equal(selectedItems().length, 0);
  assert.equal(document.querySelectorAll('#discard-categories .pill.is-discarded').length, 0);
  assert.equal(document.getElementById('cursed-count').textContent, '0');
  assert.equal(count(), '0 / 8');
  assert.equal(score(), '0');

  console.log('Expansion edge cases passed.');
  dom.window.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
