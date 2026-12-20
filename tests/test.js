const assert = require('node:assert/strict');
const {
  loadAppFromFile,
  waitForOptimization,
  openCodesDialog,
  submitCodes,
  cancelCodes,
  openResetDialog,
  confirmReset,
} = require('./helpers');

(async () => {
  const dom = await loadAppFromFile();
  const { document, Event, MouseEvent } = dom.window;
  const score = () => document.getElementById('score').textContent;
  const count = () => document.getElementById('count').textContent;
  const click = (id) => document.querySelector(`#categories [data-card-id="${id}"]`).click();
  const pick = (...ids) => ids.forEach(click);
  const selected = (selector = '#categories .pill.is-selected') =>
    [...document.querySelectorAll(selector)].map((pill) => pill.dataset.cardId).sort();

  // Missing m/p opens setup; closing it preserves defaults.
  assert.equal(document.getElementById('settings-dialog').hidden, false, 'setup opens without m/p');
  assert.deepEqual(
    [...document.getElementById('expansions').options].map((option) => option.textContent),
    ['Base game', 'Extra suits', 'Cursed items', 'All expansions']
  );
  assert.equal(document.getElementById('settings').nextElementSibling.id, 'codes');
  document.getElementById('settings-close').click();
  assert.equal(document.getElementById('settings-dialog').hidden, true);

  // Cancelling reset preserves state; confirming clears it.
  pick('FR01', 'FR13', 'FR16');
  assert.equal(score(), '126');
  const resetRoot = await openResetDialog(dom);
  assert.equal(resetRoot.getElementById('title').textContent, 'Reset');
  resetRoot.getElementById('cancel').click();
  await Promise.resolve();
  assert.equal(resetRoot.getElementById('backdrop').hidden, true);
  assert.equal(score(), '126');
  await confirmReset(dom);
  assert.equal(score(), '0');
  assert.equal(count(), '0 / 7');

  // Action controls and per-card points stay hidden until the hand is full.
  pick('FR21', 'FR31', 'FR32', 'FR22', 'FR25', 'FR53');
  assert.equal(document.querySelector('[data-doppel-card="FR53"]'), null);
  assert.equal(document.querySelectorAll('#categories .pill-points').length, 0);
  pick('FR36');
  assert.equal(score(), '…');
  await waitForOptimization(dom);
  assert.equal(count(), '7 / 7');
  assert.equal(document.querySelectorAll('#categories .pill.is-selected .pill-points').length, 7);
  assert.notEqual(
    document.querySelector('#categories .pill.is-selected .pill-points').textContent,
    '…'
  );
  const doppel = document.querySelector('[data-doppel-card="FR53"]');
  assert.equal(doppel.disabled, false);
  assert.notEqual(doppel.value, '', 'auto target selected');

  // Hover details wait for the delay and close on pointerdown.
  await confirmReset(dom);
  const detailPill = document.querySelector('#categories [data-card-id="FR01"]');
  detailPill.dispatchEvent(new MouseEvent('pointerover', { bubbles: true, relatedTarget: document.body }));
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(document.getElementById('card-detail').hidden, true);
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(document.getElementById('card-detail').hidden, false);
  document.body.dispatchEvent(
    new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0 })
  );
  assert.equal(document.getElementById('card-detail').hidden, true);

  // Add dialog handles symbols, duplicates, overflow, invalid input, and cancel.
  let dialogRoot = await openCodesDialog(dom);
  assert.equal(dialogRoot.getElementById('title').textContent, 'Add Cards');
  assert.equal(dialogRoot.getElementById('input').type, 'text');
  dialogRoot.getElementById('cancel').click();
  await Promise.resolve();

  await submitCodes(dom, '1, 13 / 16');
  assert.deepEqual(selected(), ['FR01', 'FR13', 'FR16']);
  assert.equal(count(), '3 / 7');
  await submitCodes(dom, '1 2 2 4');
  assert.deepEqual(selected(), ['FR01', 'FR02', 'FR04', 'FR13', 'FR16']);

  await confirmReset(dom);
  await submitCodes(dom, '1 2 3 4 5 6 7 8 9');
  assert.equal(count(), '7 / 7');
  assert.deepEqual(selected(), ['FR01', 'FR02', 'FR03', 'FR04', 'FR05', 'FR06', 'FR07']);
  await cancelCodes(dom);
  assert.equal(count(), '7 / 7');
  await submitCodes(dom, 'nothing valid');
  assert.equal(count(), '7 / 7');

  // Island targets only currently valid Flood/Flame/Phoenix cards.
  await confirmReset(dom);
  pick('FR09', 'FR49', 'FR01', 'FR19', 'FR43', 'FR46', 'FR44');
  const islandValues = [...document.querySelector('[data-island-card="FR09"]').options].map(
    (option) => option.value
  );
  assert.equal(islandValues.includes('FR19'), true);
  assert.equal(islandValues.includes('FR49'), false);
  assert.equal(islandValues.includes('FR01'), false);
  await waitForOptimization(dom);

  console.log('UI edge cases passed.');
  dom.window.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
