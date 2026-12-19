const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const { APP_ROOT, loadAppFromFile, dispatch, waitForOptimization, confirmReset } = require('./helpers');

const ENGINE_FILES = ['deck.js', 'discard.js', 'hand.js'];
const engineDir = path.join(APP_ROOT, 'engine');

function loadOracle() {
  const context = {
    console,
    jQuery: { i18n: { prop: (key) => key } },
    cursedHoardSuits: false,
    playerCount: 4,
  };
  vm.createContext(context);
  for (const file of ENGINE_FILES) {
    vm.runInContext(fs.readFileSync(`${engineDir}/${file}`, 'utf8'), context, { filename: file });
  }
  context.CardInHand = vm.runInContext('CardInHand', context);
  return context;
}

const mainSteps = (ids) => ids.map((id) => ({ kind: 'main', id }));
const SCENARIOS = [
  { name: 'empty core hand', mode: 'core', steps: [], playerCount: 2 },
  {
    name: 'full suits hand with max players and discards',
    mode: 'suits',
    steps: [
      ...mainSteps(['CH11', 'FR02', 'FR04', 'FR05', 'FR07', 'FR10', 'FR11', 'FR12']),
      { kind: 'discard', id: 'FR13' },
      { kind: 'discard', id: 'FR16' },
    ],
    playerCount: 6,
  },
  {
    name: 'items-only hand',
    mode: 'items',
    steps: [
      { kind: 'item', id: 'CH39' },
      { kind: 'item', id: 'CH24' },
    ],
    playerCount: 2,
  },
  {
    name: 'portal raises both-mode hand to nine',
    mode: 'both',
    steps: [
      ...mainSteps(['FR01', 'FR02', 'FR04', 'FR05', 'FR07', 'FR10', 'FR11', 'FR12']),
      { kind: 'item', id: 'CH46' },
      { kind: 'main', id: 'FR13' },
    ],
    playerCount: 4,
  },
  {
    name: 'book action on full core hand',
    mode: 'core',
    steps: mainSteps(['FR49', 'FR11', 'FR10', 'FR19', 'FR43', 'FR46', 'FR44']),
    playerCount: 2,
  },
];

(async () => {
  const dom = await loadAppFromFile();
  const { document } = dom.window;
  document.getElementById('settings-close').click();
  const oracle = loadOracle();
  const expansionSelect = document.getElementById('expansions');

  function readActionData(selectedIds) {
    const data = {};

    for (const id of selectedIds) {
      for (const attr of ['copy', 'doppel', 'island', 'angel']) {
        const select = document.querySelector(`[data-${attr}-card="${id}"]`);
        if (select && !select.disabled) {
          if (select.value) data[id] = [select.value];
          break;
        }
      }
    }

    const bookCard = document.querySelector('[data-book-card]');
    if (bookCard && !bookCard.disabled && bookCard.value) {
      const bookSuit = document.querySelector('[data-book-suit]');
      if (bookSuit.value) data.FR49 = [bookCard.value, bookSuit.value];
    }

    return data;
  }

  function scoreWithOracle({ mode, selectedIds, selectedItemIds, discardIds, actionData, playerCount }) {
    oracle.deck.disableCursedHoardSuits();
    oracle.deck.disableCursedHoardItems();
    const withSuits = mode === 'suits' || mode === 'both';
    const withItems = mode === 'items' || mode === 'both';
    if (withSuits) oracle.deck.enableCursedHoardSuits();
    if (withItems) oracle.deck.enableCursedHoardItems();
    oracle.cursedHoardSuits = withSuits;
    oracle.playerCount = playerCount;

    oracle.hand.clear();
    oracle.discard.clear();

    for (const id of selectedItemIds) {
      oracle.hand.addCard(oracle.deck.getCardById(id));
    }
    for (const id of selectedIds) {
      oracle.hand.addCard(oracle.deck.getCardById(id));
    }
    for (const [id, data] of Object.entries(actionData)) {
      const card = oracle.hand.getCardById(id);
      oracle.hand.cardsInHand[id] = new oracle.CardInHand(card.card, data);
    }
    for (const id of discardIds) {
      oracle.discard.addCard(oracle.deck.getCardById(id));
    }

    return {
      score: oracle.hand.score(oracle.discard),
      count: `${oracle.hand.size()} / ${oracle.hand.limit()}`,
    };
  }

  function setPlayerCount(value) {
    document.getElementById('settings').click();
    const players = document.querySelector('[data-player-count]');
    if (players) {
      players.value = String(value);
      dispatch(dom, players, 'change');
    }
    document.getElementById('settings-close').click();
  }

  for (const scenario of SCENARIOS) {
    expansionSelect.value = scenario.mode;
    dispatch(dom, expansionSelect, 'change');
    await confirmReset(dom);
    setPlayerCount(scenario.playerCount);

    for (const step of scenario.steps) {
      const container =
        step.kind === 'discard'
          ? '#discard-categories'
          : step.kind === 'item'
            ? '#cursed-categories'
            : '#categories';
      const button = document.querySelector(`${container} [data-card-id="${step.id}"]`);
      assert.ok(button, `${scenario.name}: missing ${step.kind} ${step.id}`);
      assert.notEqual(button.getAttribute('aria-disabled'), 'true', `${scenario.name}: disabled ${step.id}`);
      button.click();
    }

    await waitForOptimization(dom);

    const selectedIds = [...document.querySelectorAll('#categories .pill.is-selected')].map(
      (button) => button.dataset.cardId
    );
    const selectedItemIds = [...document.querySelectorAll('#cursed-categories .pill.is-selected')].map(
      (button) => button.dataset.cardId
    );
    const discardIds = [...document.querySelectorAll('#discard-categories .pill.is-discarded')].map(
      (button) => button.dataset.cardId
    );
    const actionData = readActionData(selectedIds);
    if (scenario.name.startsWith('book')) {
      assert.deepEqual(actionData.FR49?.length, 2, 'Book action data captured');
    }

    const expected = scoreWithOracle({
      mode: scenario.mode,
      selectedIds,
      selectedItemIds,
      discardIds,
      actionData,
      playerCount: dom.window.playerCount,
    });
    const actualScore = Number(document.getElementById('score').textContent);
    const actualCount = document.getElementById('count').textContent;

    assert.equal(actualScore, expected.score, `${scenario.name}: score mismatch`);
    assert.equal(actualCount, expected.count, `${scenario.name}: count mismatch`);
  }

  console.log(`Reference edge cases passed: ${SCENARIOS.length} scenarios.`);
  dom.window.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
