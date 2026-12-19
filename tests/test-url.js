const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const {
  APP_ROOT: ROOT,
  loadAppFromUrl,
  dispatch,
  waitForOptimization,
  submitCodes,
} = require('./helpers');

const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      const file = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
      fs.readFile(file, (error, data) => {
        if (error) {
          res.writeHead(404);
          res.end('not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

(async () => {
  const server = await startServer();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/`;

  // Minimal URL restores defaults; the same digit resolves per mode.
  const minimal = await loadAppFromUrl(`${base}?c=1,13,16`);
  assert.equal(minimal.window.document.getElementById('score').textContent, '126');
  assert.equal(minimal.window.document.getElementById('expansions').value, 'core');

  const coreSix = await loadAppFromUrl(`${base}?c=6`);
  assert.ok(coreSix.window.document.querySelector('#categories [data-card-id="FR06"].is-selected'));
  const suitsSix = await loadAppFromUrl(`${base}?m=s&c=6`);
  assert.ok(suitsSix.window.document.querySelector('#categories [data-card-id="CH17"].is-selected'));
  assert.equal(suitsSix.window.location.search, '?m=s&p=2&c=6');

  // Full state round-trips explicit mode/players, cards, items, and discards.
  const dom = await loadAppFromUrl(base);
  const { document } = dom.window;
  assert.equal(document.getElementById('settings-dialog').hidden, false);
  document.getElementById('settings-close').click();
  const expansions = document.getElementById('expansions');
  expansions.value = 'both';
  dispatch(dom, expansions, 'change');

  const clickMain = (id) => document.querySelector(`#categories [data-card-id="${id}"]`).click();
  const clickItem = (id) => document.querySelector(`#cursed-categories [data-card-id="${id}"]`).click();
  const clickDiscard = (id) => document.querySelector(`#discard-categories [data-card-id="${id}"]`).click();

  ['CH11', 'FR02', 'FR04', 'FR05', 'FR07', 'FR10', 'FR11', 'FR12'].forEach(clickMain);
  clickItem('CH39');
  clickItem('CH24');
  clickDiscard('FR01');
  clickDiscard('CH17');
  const players = document.querySelector('[data-player-count]');
  players.value = '3';
  dispatch(dom, players, 'change');
  await waitForOptimization(dom);

  const scoreBefore = document.getElementById('score').textContent;
  const countBefore = document.getElementById('count').textContent;
  const url = dom.window.location.href;
  const params = new URLSearchParams(new URL(url).search);
  assert.equal(params.get('m'), 'a');
  assert.equal(params.get('p'), '3');
  assert.deepEqual(
    params.get('c').split(',').map(Number).sort((a, b) => a - b),
    [2, 4, 5, 7, 10, 11, 12, 67]
  );
  assert.equal(params.get('i'), '93,91');
  assert.equal(params.get('d'), '1,6');
  assert.equal(params.has('a'), false);

  const dom2 = await loadAppFromUrl(url);
  await waitForOptimization(dom2);
  const d2 = dom2.window.document;
  assert.equal(d2.getElementById('score').textContent, scoreBefore);
  assert.equal(d2.getElementById('count').textContent, countBefore);
  assert.equal(d2.getElementById('expansions').value, 'both');
  assert.equal(dom2.window.playerCount, 3);
  assert.equal(d2.querySelector('[data-player-count]').value, '3');
  assert.deepEqual(
    [...d2.querySelectorAll('#categories .pill.is-selected')].map((b) => b.dataset.cardId).sort(),
    ['CH11', 'FR02', 'FR04', 'FR05', 'FR07', 'FR10', 'FR11', 'FR12']
  );
  assert.deepEqual(
    [...d2.querySelectorAll('#cursed-categories .pill.is-selected')].map((b) => b.dataset.cardId).sort(),
    ['CH24', 'CH39']
  );
  assert.deepEqual(
    [...d2.querySelectorAll('#discard-categories .pill.is-discarded')].map((b) => b.dataset.cardId).sort(),
    ['CH17', 'FR01']
  );

  // Portal loads before regular cards so the ninth card survives URL load.
  const portalDom = await loadAppFromUrl(`${base}?m=a&c=1,2,4,5,7,8,9,10,11&i=85`);
  const portalDoc = portalDom.window.document;
  assert.equal(portalDoc.getElementById('count').textContent, '9 / 9');
  assert.equal(portalDoc.querySelectorAll('#categories .pill.is-selected').length, 9);
  assert.ok(portalDoc.querySelector('#cursed-categories [data-card-id="CH46"].is-selected'));
  assert.equal(portalDoc.getElementById('settings-dialog').hidden, false);
  portalDoc.getElementById('settings-close').click();
  assert.equal(
    portalDom.window.location.search,
    '?m=a&p=2&c=1,2,4,5,7,8,9,10,11&i=85'
  );

  // Discard params are dropped outside Suits mode.
  const noSuitsDom = await loadAppFromUrl(`${base}?m=i&d=1`);
  const noSuitsDoc = noSuitsDom.window.document;
  noSuitsDoc.getElementById('settings-close').click();
  assert.equal(noSuitsDom.window.location.search, '?m=i&p=2');
  await submitCodes(noSuitsDom, '67');
  assert.equal(noSuitsDoc.getElementById('expansions').value, 'items');
  assert.equal(noSuitsDoc.querySelectorAll('#discard-categories .pill.is-discarded').length, 0);
  assert.equal(noSuitsDom.window.location.search, '?m=i&p=2');

  // Known worst beam fallback hand still finds its exact maximum.
  const greatFloodDom = await loadAppFromUrl(`${base}?m=a&c=8,9,16,17,51,53,54,55,62&i=85`);
  await waitForOptimization(greatFloodDom, 60000);
  assert.equal(greatFloodDom.window.document.getElementById('score').textContent, '227');

  console.log('URL edge cases passed:', url);
  [dom, dom2, minimal, coreSix, suitsSix, portalDom, noSuitsDom, greatFloodDom].forEach((item) =>
    item.window.close()
  );
  server.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
