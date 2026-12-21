import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const wrangler = createRequire(require.resolve('wrangler/package.json'));
const miniflare = createRequire(wrangler.resolve('miniflare'));
const { WebSocket } = miniflare('ws');
const endpoint = process.argv[2] || 'http://127.0.0.1:8787';
const origin = process.argv[3] || 'http://127.0.0.1:5173';
const reactions = Object.entries(JSON.parse(await readFile(new URL('../data/reactions.json', import.meta.url), 'utf8')));
const protocol = 'reagent-duel.v1';
const sockets = [];

async function post(path, expected = 200) {
  const response = await fetch(endpoint + path, { method: 'POST', headers: { Origin: origin } });
  assert.equal(response.status, expected, await response.clone().text());
  return response.json();
}

function open(ticket) {
  const socket = new WebSocket(endpoint.replace(/^http/, 'ws') + `/rooms/${ticket.code}/socket`,
    [protocol, ticket.token], { origin });
  sockets.push(socket);
  let current;
  let problem;
  const queue = new Set();
  socket.on('error', (error) => {
    problem = error;
    for (const poke of queue) poke();
  });
  socket.on('message', (raw) => {
    const event = JSON.parse(raw);
    if (event.type === 'room') current = event.room;
    if (event.type === 'error') problem = new Error(event.message);
    for (const poke of queue) poke();
  });
  return {
    send: (action) => socket.send(JSON.stringify(action)), close: () => socket.close(),
    wait: (predicate, timeout = 6000) => new Promise((resolve, reject) => {
      const finish = (error) => {
        clearTimeout(timer);
        queue.delete(update);
        if (error) reject(error);
        else resolve(current);
      };
      const update = () => {
        if (problem) finish(problem);
        else if (current && predicate(current)) finish();
      };
      const timer = setTimeout(() => finish(new Error(`等待房间状态超时，当前 ${current?.phase}/${current?.round}`)), timeout);
      queue.add(update);
      update();
    }),
  };
}

function legalOptions(hand) {
  return reactions.flatMap(([id, reaction]) =>
    [reaction.reactants.map(([card]) => card), ...(reaction.cardAliases ?? [])]
      .filter((cards) => cards.length <= 3 && cards.every((card) => hand.includes(card)))
      .map((cards) => ({ id, cards })));
}

function legalIds(hand) {
  return new Set(legalOptions(hand).map(({ id }) => id));
}

function legal(hand, avoid = new Set()) {
  const candidates = legalOptions(hand).filter(({ id }) => !avoid.has(id));
  assert(candidates.length > 0);
  return candidates[0].cards;
}

const phase = (value) => (room) => room.phase === value;
const act = (room) => ({ match: room.match, round: room.round });
try {
  const health = await fetch(endpoint + '/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });
  const foreign = await fetch(endpoint + '/rooms', { method: 'POST', headers: { Origin: 'https://example.invalid' } });
  assert.equal(foreign.status, 403);
  const ownerTicket = await post('/rooms');
  const guestTicket = await post(`/rooms/${ownerTicket.code}/join`);
  await post(`/rooms/${ownerTicket.code}/join`, 409);
  // 同源 GET 不需要 Origin，浏览器重连时会查询原席位是否有效。
  const sessionHeaders = new URL(endpoint).origin === origin ? {} : { Origin: origin };
  for (const [token, expected] of [[guestTicket.token, 200], ['invalid', 401]]) {
    const session = await fetch(endpoint + `/rooms/${ownerTicket.code}/session`, {
      headers: { ...sessionHeaders, Authorization: `Bearer ${token}` },
    });
    assert.equal(session.status, expected, await session.clone().text());
  }
  const owner = open(ownerTicket);
  let guest = open(guestTicket);
  await Promise.all([owner.wait((room) => room.players[1]?.online), guest.wait(phase('lobby'))]);

  owner.send({ type: 'ready', value: true, chemist: 'lavoisier' });
  const waiting = await owner.wait((room) => room.players[0].ready);
  assert.equal(waiting.players[0].chemist, 'lavoisier');
  guest.send({ type: 'ready', value: true, chemist: 'mendeleev' });
  let [a, b] = await Promise.all([owner.wait(phase('plan')), guest.wait(phase('plan'))]);
  assert.deepEqual(a.hand, b.hand);
  assert.equal(a.hand.length, 9);
  assert.equal(a.difficultyDamage, true);
  assert.equal(a.rebalancedBlessings, true);
  let previousHand = a.hand.slice();
  const offered = legalIds(a.hand);
  const initial = new Set(offered);
  assert(offered.size >= 8);
  assert.equal(a.deadline, b.deadline);
  assert.equal(a.players[1].chemist, 'mendeleev');
  const swapIndex = b.swaps.findIndex((options) => options.length > 0);
  assert(swapIndex > -1);
  const swap = b.swaps[swapIndex][0];
  guest.send({ type: 'swap', ...act(b), index: swapIndex, id: swap });
  b = await guest.wait((room) => room.hand[swapIndex] === swap);
  assert.equal(b.swaps.length, 0);
  assert.equal(b.players[1].uses, 1);
  assert(b.swapReward?.length > 0);
  const opposingSwap = await owner.wait(room => room.players[1].uses === 1);
  assert.equal(opposingSwap.swapReward, undefined);
  assert(!a.hand.includes(swap));

  owner.send({ type: 'select', ...act(a), cards: legal(a.hand) });
  a = await owner.wait((room) => Boolean(room.pending));
  const reaction = reactions.find(([id]) => id === a.pending)[1];
  owner.send({ type: 'lock', ...act(a), coefficients: [...reaction.reactants, ...reaction.products].map(([, n]) => n) });
  const secret = await guest.wait((room) => room.players[0].locked);
  assert.equal(secret.pending, null);
  assert.equal(secret.attacks, null);
  assert(Object.keys(secret.players[0]).every((key) => ['chemist', 'ready', 'online', 'locked', 'hp', 'uses'].includes(key)));
  guest.close();
  await owner.wait((room) => room.players[1]?.online === false);
  guest = open(guestTicket);
  b = await guest.wait((room) => room.players[0].locked && room.players[1].online);
  assert.equal(b.hand[swapIndex], swap);
  assert(b.swapReward?.length > 0, '重连恢复当回合换牌奖励');
  guest.send({ type: 'select', ...act(b), cards: legal(b.hand, initial) });
  b = await guest.wait((room) => Boolean(room.pending));
  guest.send({ type: 'lock', ...act(b), coefficients: null });
  [a, b] = await Promise.all([owner.wait(phase('reveal')), guest.wait(phase('reveal'))]);
  assert.deepEqual(a.attacks, b.attacks);
  assert.equal(a.attacks[0].accuracy, 'balanced');
  assert.equal(a.attacks[0].shield, 5);
  assert([4, 6, 8, 10].includes(a.attacks[0].balanceBonus));
  assert([16, 19, 22, 25].includes(a.attacks[0].damage));
  assert.equal(a.attacks[1].accuracy, 'skipped');
  assert.equal(a.attacks[1].balanceBonus, 0);
  assert(a.attacks[1].damage >= 17 && a.attacks[1].damage <= 20);
  assert.equal(a.attacks[1].blessingDamage, 5);
  assert.equal(a.players[1].uses, 1);
  const swappedReactions = new Set([a.attacks[1].reactionId]);
  assert(!initial.has(a.attacks[1].reactionId));
  assert(a.deadline - a.serverTime <= 3600 && a.deadline - a.serverTime > 0);
  assert.equal(a.deadline, b.deadline);
  assert.equal(a.result, undefined);
  const revealed = [{ round: a.round, attacks: a.attacks, hp: a.players.map((seat) => seat.hp) }];

  for (let round = 2; round <= 8 && a.phase !== 'finish'; round++) {
    const next = (room) => room.phase === 'finish' || room.phase === 'plan' && room.round === round;
    [a, b] = await Promise.all([owner.wait(next), guest.wait(next)]);
    if (a.phase === 'finish') break;
    assert.equal(a.hand.length, 9);
    assert.deepEqual(a.hand, b.hand);
    assert(a.hand.filter(card => previousHand.includes(card)).length <= 1);
    previousHand = a.hand.slice();
    const options = legalIds(a.hand);
    assert(options.size >= 8);
    for (const id of options) {
      assert(!offered.has(id), `相同方程式跨回合出现 ${id}`);
      assert(!swappedReactions.has(id));
      offered.add(id);
    }
    if (round === 2) {
      const index = b.swaps.findIndex(choices => choices.length > 0);
      assert(index >= 0, '次回合应可再换一次');
      const replacement = b.swaps[index][0];
      guest.send({ type: 'swap', ...act(b), index, id: replacement });
      b = await guest.wait(room => room.hand[index] === replacement);
      assert.equal(b.players[1].uses, 2);
      assert.equal(b.swaps.length, 0);
      assert(b.swapReward?.length > 0);
    } else {
      assert.equal(b.swaps.length, 0, '次数耗尽后不再出现换牌选项');
    }
    owner.send({ type: 'select', ...act(a), cards: legal(a.hand) });
    guest.send({ type: 'select', ...act(b), cards: legal(b.hand, round === 2 ? options : new Set()) });
    [a, b] = await Promise.all([owner.wait((room) => room.pending !== null), guest.wait((room) => room.pending !== null)]);
    owner.send({ type: 'lock', ...act(a), coefficients: null });
    guest.send({ type: 'lock', ...act(b), coefficients: null });
    [a, b] = await Promise.all([owner.wait(phase('reveal')), guest.wait(phase('reveal'))]);
    assert.deepEqual(a.players.map((seat) => seat.hp), b.players.map((seat) => seat.hp));
    if (round === 2) {
      assert.equal(a.attacks[1].blessingDamage, 5);
      assert.equal(a.players[1].uses, 2);
      assert(!offered.has(a.attacks[1].reactionId));
      swappedReactions.add(a.attacks[1].reactionId);
    } else assert.equal(a.attacks[1].blessing, null);
    revealed.push({ round: a.round, attacks: a.attacks, hp: a.players.map((seat) => seat.hp) });
  }
  [a, b] = await Promise.all([owner.wait(phase('finish')), guest.wait(phase('finish'))]);
  assert.equal(a.winner, b.winner);
  assert.notEqual(a.winner, null);
  assert.deepEqual(a.result, b.result);
  assert.deepEqual(a.result.history, revealed);
  assert.equal(a.result.completedRounds, revealed.length);
  assert.deepEqual(a.result.chemists, ['lavoisier', 'mendeleev']);
  owner.send({ type: 'ready', value: true, chemist: 'boyle' });
  const rematchWaiting = await owner.wait((room) => room.players[0].ready);
  assert.deepEqual(rematchWaiting.result, a.result);
  guest.send({ type: 'ready', value: true });
  [a, b] = await Promise.all([owner.wait(phase('plan')), guest.wait(phase('plan'))]);
  assert.equal(a.match, 2);
  assert.equal(a.round, 1);
  assert.equal(a.players[1].uses, 0);
  if (process.argv.includes('--timeout')) {
    owner.send({ type: 'select', ...act(a), cards: legal(a.hand) });
    await owner.wait((room) => Boolean(room.pending));
    [a, b] = await Promise.all([owner.wait(phase('reveal'), 32000), guest.wait(phase('reveal'), 32000)]);
    assert.equal(a.attacks[0].accuracy, 'skipped');
    assert.equal(b.attacks[1].accuracy, 'passed');
    console.log('✓ 截止时间由房间闹钟执行，已选反应按基础伤害结算');
  }
  guest.send({ type: 'forfeit', match: b.match });
  a = await owner.wait(phase('finish'));
  assert.equal(a.winner, 0);
  assert.equal(a.forfeit, true);
  assert.equal(a.result.completedRounds, process.argv.includes('--timeout') ? 1 : 0);
  assert.equal(a.result.history.length, a.result.completedRounds);
  assert.deepEqual(a.result.chemists, ['boyle', 'mendeleev']);
  console.log(`✓ 双端建房、九张相同手牌、${offered.size} 条无重复可用方程式、换牌、配平、重连、完整一局、再战、认输`);
} finally {
  for (const socket of sockets) socket.close();
}
