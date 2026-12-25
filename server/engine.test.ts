import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Player } from '../shared/types.ts';
import {
  alive, aliveFaithful, castEndVote, castVote, chooseBanished, displayState, drawLots, emptyDB, estimateMinutes, leaveGame,
  markAnswer, nextStep, randomTraitors, RuleError, setFound, setPrize, setRecalled, setTraitors, setVictims,
  tableVoters, type DB,
} from './engine.ts';

const T0 = 1_000_000;
const url = (p: string | null) => (p ? `/media/${p}` : null);

function game(n = 12, traitors = 2): DB {
  const db = emptyDB();
  db.config.traitors = traitors;
  for (let i = 1; i <= n; i++) {
    db.players.push({
      id: `p${i}`, name: `Player ${i}`, seat: i, photo: null, canBeTraitor: true, role: 'faithful', fate: 'playing',
      shield: false, dagger: false, revealed: false,
    } as Player);
  }
  return db;
}

function next(db: DB) {
  const s = nextStep(db, T0);
  assert.ok(s, 'game should not be over');
  assert.equal(s.blocked, null, `blocked at ${db.game.phase}.${db.game.step}: ${s.blocked}`);
  s.run();
}

/** Moves on until the game reaches this phase and step. */
function until(db: DB, phase: string, step: string, max = 40) {
  for (let i = 0; i < max; i++) {
    if (db.game.phase === phase && db.game.step === step) return;
    next(db);
  }
  assert.fail(`never reached ${phase}.${step} (at ${db.game.phase}.${db.game.step})`);
}

/** Everyone still voting votes for `target`, except the target, who votes for `other`. */
function voteAll(db: DB, target: string, other: string) {
  for (const p of tableVoters(db)) castVote(db, p.id, p.id === target ? other : target);
}

function playMission(db: DB) {
  if (db.game.phase !== 'mission') return;
  const m = db.missions.find((x) => x.id === db.game.mission!.missionId)!;
  next(db); // intro -> play
  if (m.kind === 'quiz') {
    for (let i = 0; i < m.questions!.length; i++) {
      markAnswer(db, i % 2 === 0, T0);
      next(db);
    }
  } else if (m.kind === 'memory') {
    next(db); next(db);
    setRecalled(db, 9);
    next(db);
  } else {
    next(db);
    setFound(db, alive(db)[0].id);
    next(db);
  }
  assert.equal(db.game.step, 'result');
}

describe('a whole game', () => {
  it('plays from the lobby to the credits with the Faithful winning', () => {
    const db = game(12, 2);
    until(db, 'selection', 'tap');
    setTraitors(db, ['p3', 'p7']);
    until(db, 'mission', 'intro');
    playMission(db);
    assert.equal(db.game.pot, 10 + 3 * 3, 'three right answers at 3 coins');
    setPrize(db, 'p1'); // the shield
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p3', 'p4');
    next(db);
    assert.equal(db.game.step, 'banished');
    next(db);
    assert.equal(db.players.find((p) => p.id === 'p3')!.fate, 'banished');
    assert.equal(displayState(db, T0, url).table!.role, 'traitor');
    next(db); // night falls
    assert.equal(db.game.phase, 'night');
    next(db);
    // The shield holder is chosen: nobody dies.
    setVictims(db, ['p1']);
    next(db); next(db);
    assert.equal(db.game.phase, 'breakfast');
    assert.equal(db.game.day, 2);
    assert.equal(db.game.foiled, 1);
    assert.deepEqual(db.game.murdered, []);
    assert.equal(db.players.find((p) => p.id === 'p1')!.shield, false, 'the shield lasts one night');

    // Day 2: memory mission, dagger to p2, double murder.
    until(db, 'mission', 'intro');
    playMission(db);
    assert.equal(db.game.pot, 19 + 9);
    setPrize(db, 'p2');
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p5', 'p6');
    assert.equal(db.game.table!.votes.find((v) => v.voter === 'p2')!.weight, 2, 'the dagger doubles the vote');
    until(db, 'night', 'traitors');
    assert.match(nextStep(db, T0)!.blocked!, /two victims/);
    assert.throws(() => setVictims(db, ['p1', 'p4', 'p5']), RuleError);
    assert.throws(() => setVictims(db, ['p7']), /cannot murder a Traitor/);
    setVictims(db, ['p8', 'p9']);
    until(db, 'breakfast', 'gather');
    const before = displayState(db, T0, url).players;
    assert.ok(before.filter((p) => ['p8', 'p9'].includes(p.id)).every((p) => p.fate === 'playing'), 'victims look alive until the reveal');
    next(db);
    assert.deepEqual(db.game.murdered, ['p8', 'p9']);
    assert.ok(displayState(db, T0, url).players.filter((p) => ['p8', 'p9'].includes(p.id)).every((p) => p.fate === 'murdered'));
    assert.equal(db.players.find((p) => p.id === 'p2')!.dagger, false, 'the dagger is spent');

    // Day 3: the hunt.
    until(db, 'mission', 'intro');
    playMission(db);
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p7', 'p1');
    until(db, 'night', 'traitors');
    // No Traitors left: the facilitator still records a murder so nobody can tell.
    setVictims(db, ['p10']);
    until(db, 'breakfast', 'reveal');
    assert.equal(db.game.day, 4);

    // The Final: no mission, straight to the round table, then the endgame.
    next(db);
    assert.equal(db.game.phase, 'roundtable');
    assert.equal(displayState(db, T0, url).finalDay, true);
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p11', 'p12');
    until(db, 'endgame', 'reveal');
    for (const p of alive(db)) castEndVote(db, p.id, 'end');
    next(db);
    assert.equal(displayState(db, T0, url).endDecision, 'end');
    next(db);
    assert.equal(db.game.phase, 'finale');
    const left = alive(db).length;
    for (let i = 0; i < left; i++) next(db);
    next(db);
    assert.equal(db.game.winner, 'faithful');
    const d = displayState(db, T0, url);
    assert.equal(d.winners.length, left);
    assert.equal(d.share, Math.floor(db.game.pot / left));
    next(db);
    assert.equal(db.game.step, 'credits');
    assert.equal(nextStep(db, T0), null);
  });

  it('gives the Traitors the pot when one survives, and loops on "banish again"', () => {
    const db = game(8, 2);
    db.config.days = 1;
    db.config.missionPlan = [''];
    db.config.doubleMurderDay = 0;
    until(db, 'selection', 'tap');
    setTraitors(db, ['p1', 'p2']);
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p8', 'p7');
    until(db, 'night', 'traitors');
    setVictims(db, ['p6']);
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p1', 'p5');
    until(db, 'endgame', 'reveal');
    castEndVote(db, 'p2', 'end');
    castEndVote(db, 'p3', 'banish');
    for (const p of alive(db).slice(2)) castEndVote(db, p.id, 'end');
    next(db);
    assert.equal(displayState(db, T0, url).endDecision, 'banish');
    next(db);
    assert.equal(db.game.phase, 'roundtable');
    assert.equal(db.game.step, 'discuss');
    assert.equal(db.game.timer!.seconds, 60, 'banish-again rounds have a short discussion');
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p3', 'p4');
    until(db, 'endgame', 'reveal');
    for (const p of alive(db)) castEndVote(db, p.id, 'end');
    until(db, 'finale', 'reveal');
    for (let i = alive(db).length; i > 0; i--) next(db);
    next(db);
    assert.equal(db.game.winner, 'traitors');
    const d = displayState(db, T0, url);
    assert.deepEqual(d.winners, ['p2']);
    assert.equal(d.share, db.game.pot);
  });

  it('ends early when no Faithful are left', () => {
    const db = game(5, 2);
    db.config.days = 3;
    db.config.missionPlan = ['', '', ''];
    until(db, 'selection', 'tap');
    setTraitors(db, ['p1', 'p2']);
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p3', 'p4');
    until(db, 'night', 'traitors');
    setVictims(db, ['p4']);
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p5', 'p1');
    until(db, 'roundtable', 'role');
    assert.equal(aliveFaithful(db).length, 0);
    assert.equal(nextStep(db, T0)!.label, 'The final reveal');
    next(db);
    assert.equal(db.game.phase, 'finale');
  });
});

describe('the round table', () => {
  function atReveal(n = 6) {
    const db = game(n, 1);
    db.config.missionPlan = [''];
    until(db, 'selection', 'tap');
    setTraitors(db, ['p1']);
    until(db, 'roundtable', 'reveal');
    return db;
  }

  it('waits for every slate', () => {
    const db = atReveal();
    castVote(db, 'p1', 'p2');
    const s = nextStep(db, T0)!;
    assert.match(s.blocked!, /5 slates still to reveal/);
  });

  it('rejects voting twice, for yourself, or for someone out of the game', () => {
    const db = atReveal();
    castVote(db, 'p1', 'p2');
    assert.throws(() => castVote(db, 'p1', 'p3'), /already shown/);
    assert.throws(() => castVote(db, 'p2', 'p2'), /cannot vote/);
    assert.throws(() => castVote(db, 'p2', 'nobody'), /cannot vote for that player/);
  });

  it('revotes on a tie, without the tied players voting, then draws lots', () => {
    const db = atReveal(6);
    // p1, p2, p3 vote p4; p4, p5, p6 vote p1.
    for (const v of ['p1', 'p2', 'p3']) castVote(db, v, 'p4');
    for (const v of ['p4', 'p5', 'p6']) castVote(db, v, 'p1');
    next(db);
    assert.equal(db.game.step, 'tie');
    next(db);
    assert.equal(db.game.step, 'write');
    assert.deepEqual(db.game.table!.candidates, ['p4', 'p1']);
    assert.deepEqual(tableVoters(db).map((p) => p.id), ['p2', 'p3', 'p5', 'p6']);
    next(db);
    assert.throws(() => castVote(db, 'p2', 'p3'), /cannot vote/, 'only the tied can be voted for');
    castVote(db, 'p2', 'p4'); castVote(db, 'p3', 'p4');
    castVote(db, 'p5', 'p1'); castVote(db, 'p6', 'p1');
    next(db);
    assert.equal(db.game.step, 'lots');
    assert.match(nextStep(db, T0)!.blocked!, /Draw lots/);
    drawLots(db, () => 0.99);
    assert.equal(db.game.table!.banished, 'p1');
    chooseBanished(db, 'p4');
    assert.equal(db.game.table!.banished, 'p4');
    next(db);
    assert.equal(db.game.step, 'banished');
  });

  it('draws lots only between those still tied on the revote', () => {
    const db = atReveal(7);
    // A three-way tie: p4, p5 and p6 on two votes each, p1 on one.
    castVote(db, 'p1', 'p4'); castVote(db, 'p2', 'p4');
    castVote(db, 'p3', 'p5'); castVote(db, 'p4', 'p5');
    castVote(db, 'p5', 'p6'); castVote(db, 'p7', 'p6');
    castVote(db, 'p6', 'p1');
    next(db); next(db); next(db); // tie, revote, reveal
    assert.equal(db.game.step, 'reveal');
    // The revote leaves p4 and p5 level and p6 behind.
    castVote(db, 'p1', 'p4'); castVote(db, 'p2', 'p5');
    castVote(db, 'p3', 'p4'); castVote(db, 'p7', 'p5');
    next(db);
    assert.equal(db.game.step, 'lots');
    assert.deepEqual([...db.game.table!.candidates!].sort(), ['p4', 'p5']);
    assert.throws(() => chooseBanished(db, 'p6'), /tied/);
    for (const r of [0, 0.99]) {
      drawLots(db, () => r);
      assert.ok(['p4', 'p5'].includes(db.game.table!.banished!));
    }
  });
});

describe('the Final', () => {
  it('skips the end-or-banish question when only one player is left', () => {
    const db = game(4, 1);
    db.config.days = 1;
    db.config.doubleMurderDay = 0;
    db.config.missionPlan = [''];
    until(db, 'selection', 'tap');
    setTraitors(db, ['p1']);
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p4', 'p2');
    until(db, 'night', 'traitors');
    setVictims(db, ['p3']);
    until(db, 'roundtable', 'reveal');
    // p1 and p2 vote for each other, nobody is left to revote, and lots banish the Traitor.
    castVote(db, 'p1', 'p2'); castVote(db, 'p2', 'p1');
    until(db, 'roundtable', 'lots');
    chooseBanished(db, 'p1');
    until(db, 'roundtable', 'role');
    assert.equal(nextStep(db, T0)!.label, 'The final reveal');
    next(db);
    assert.equal(db.game.phase, 'finale');
  });
});

describe('secrets on the TV', () => {
  it('never shows an unrevealed role, the victims, or who holds the shield', () => {
    const db = game(10, 3);
    until(db, 'selection', 'tap');
    randomTraitors(db, () => 0.5);
    until(db, 'mission', 'intro');
    playMission(db);
    setPrize(db, 'p4');
    until(db, 'roundtable', 'reveal');
    const a = alive(db);
    voteAll(db, a[a.length - 1].id, a[0].id);
    until(db, 'night', 'traitors');
    const victim = aliveFaithful(db).find((p) => !p.shield)!.id;
    setVictims(db, [victim]);
    const seen: string[] = [];
    for (let i = 0; i < 30 && !(db.game.phase === 'breakfast' && db.game.step === 'reveal'); i++) {
      const json = JSON.stringify(displayState(db, T0, url));
      seen.push(json);
      if (db.game.phase === 'night') assert.ok(!json.includes('"murdered":["'), 'victim not public at night');
      if (db.game.phase === 'roundtable' && db.game.step === 'reveal') {
        const b = alive(db);
        voteAll(db, b[b.length - 1].id, b[0].id);
      }
      next(db);
    }
    for (const json of seen) {
      const d = JSON.parse(json) as ReturnType<typeof displayState>;
      for (const p of d.players) if (p.role) assert.equal(p.fate, 'banished', `${p.name}'s role shown before it was revealed`);
      if (d.table?.role) assert.equal(d.step, 'role');
      assert.ok(!json.includes('"shield"'), 'shield holder never public');
      assert.ok(!json.includes('"dagger"'), 'dagger holder never public');
      assert.ok(!json.includes('"victims"'), 'victims never public');
    }
    const players = displayState(db, T0, url).players;
    const banished = players.filter((p) => p.fate === 'banished');
    for (const p of players) {
      if (banished.includes(p)) assert.ok(p.role);
      else assert.equal(p.role, null);
    }
  });
});

describe('selection', () => {
  it('chooses only players who can be Traitors', () => {
    const db = game(8, 2);
    for (const p of db.players.slice(0, 6)) p.canBeTraitor = false;
    randomTraitors(db, () => 0);
    assert.deepEqual(db.players.filter((p) => p.role === 'traitor').map((p) => p.id).sort(), ['p7', 'p8']);
    assert.throws(() => setTraitors(db, ['p1']), /not to be a Traitor/);
  });

  it('blocks the game until the right number are chosen', () => {
    const db = game(8, 2);
    until(db, 'selection', 'tap');
    setTraitors(db, ['p1']);
    assert.match(nextStep(db, T0)!.blocked!, /Choose 2 Traitors/);
  });

  it('needs four players and fewer than half as Traitors', () => {
    const db = game(3, 1);
    assert.ok(nextStep(db, T0)!.blocked);
    const db2 = game(6, 3);
    assert.ok(nextStep(db2, T0)!.blocked);
  });
});

describe('estimate', () => {
  it('puts the default 18-player game at about 45 to 60 minutes', () => {
    const db = game(18, 3);
    const m = estimateMinutes(db);
    assert.ok(m >= 40 && m <= 65, `estimate ${m}`);
  });
});

describe('ready-made missions', () => {
  it('follow the latest wording unless the facilitator edited them', async () => {
    const { refreshPresets } = await import('./store/types.ts');
    const { PRESET_MISSIONS } = await import('../shared/missions.ts');
    const old = structuredClone(PRESET_MISSIONS.filter((m) => m.id !== 'quiz-movies'));
    old[0].questions![0].q = 'An old question';
    old[1] = { ...old[1], name: 'Our banquet', edited: true };
    old.push({ id: 'm-mine', kind: 'hunt', name: 'Our hunt', blurb: '', coins: 1, prize: 'none', seconds: 60, edited: true });
    const out = refreshPresets(old, ['quiz-family']);
    assert.equal(out[0].questions![0].q, PRESET_MISSIONS[0].questions![0].q, 'unedited preset refreshed');
    assert.equal(out[1].name, 'Our banquet', 'edited preset kept');
    assert.ok(out.some((m) => m.id === 'm-mine'), 'own mission kept');
    assert.ok(out.some((m) => m.id === 'quiz-movies'), 'new preset added');
    assert.ok(out.some((m) => m.id === 'quiz-family'), 'present preset kept');
    assert.ok(!refreshPresets(old.filter((m) => m.id !== 'quiz-family'), ['quiz-family']).some((m) => m.id === 'quiz-family'), 'deleted preset stays deleted');
  });
});

describe('leaving mid-game', () => {
  const started = (n = 8, traitors = 2) => {
    const db = game(n, traitors);
    db.config.missionPlan = [];
    until(db, 'selection', 'tap');
    setTraitors(db, traitors === 2 ? ['p1', 'p2'] : ['p1']);
    until(db, 'roundtable', 'reveal');
    return db;
  };

  it('stops waiting for their slate, and votes for them are cast again', () => {
    const db = started();
    castVote(db, 'p1', 'p8');
    castVote(db, 'p2', 'p3');
    castVote(db, 'p8', 'p3');
    leaveGame(db, 'p8', T0);
    assert.deepEqual(db.game.table!.votes.map((v) => v.voter), ['p2']);
    assert.ok(nextStep(db, T0)!.blocked);
    for (const id of ['p1', 'p4', 'p5', 'p6', 'p7']) castVote(db, id, 'p3');
    castVote(db, 'p3', 'p4');
    assert.equal(nextStep(db, T0)!.label, 'Banish');
    assert.equal(nextStep(db, T0)!.blocked, null);
    assert.throws(() => leaveGame(db, 'p8', T0), RuleError);
  });

  it('keeps their role off the TV until the credits', () => {
    const db = started();
    leaveGame(db, 'p2', T0);
    const seen = displayState(db, T0, url).players.find((p) => p.id === 'p2')!;
    assert.equal(seen.fate, 'left');
    assert.equal(seen.role, null);
  });

  it('will not take somebody out of the middle of a tie or their own banishment', () => {
    const db = started(6);
    for (const [v, t] of [['p1', 'p3'], ['p2', 'p3'], ['p5', 'p3'], ['p3', 'p4'], ['p4', 'p5'], ['p6', 'p4']]) castVote(db, v, t);
    next(db);
    assert.equal(db.game.step, 'banished');
    assert.throws(() => leaveGame(db, 'p3', T0), RuleError);
    leaveGame(db, 'p6', T0);
    next(db);
    assert.equal(db.players.find((p) => p.id === 'p3')!.fate, 'banished');

    const tie = started(4, 1);
    for (const [v, t] of [['p1', 'p2'], ['p2', 'p1'], ['p3', 'p1'], ['p4', 'p2']]) castVote(tie, v, t);
    next(tie);
    assert.equal(tie.game.step, 'tie');
    assert.throws(() => leaveGame(tie, 'p1', T0), RuleError);
    next(tie); // the revote: only p3 and p4 can break it
    assert.throws(() => leaveGame(tie, 'p1', T0), RuleError);
    leaveGame(tie, 'p3', T0);
    assert.equal(tie.game.step, 'write');
    leaveGame(tie, 'p4', T0);
    assert.equal(tie.game.step, 'lots', 'nobody is left to break the tie');
    drawLots(tie, () => 0);
    assert.equal(nextStep(tie, T0)!.blocked, null);
  });

  it('has the Traitors choose again if their victim goes', () => {
    const db = started();
    voteAll(db, 'p3', 'p4');
    until(db, 'night', 'traitors');
    setVictims(db, ['p5']);
    leaveGame(db, 'p5', T0);
    assert.ok(nextStep(db, T0)!.blocked);
    setVictims(db, ['p6']);
    next(db);
    assert.throws(() => leaveGame(db, 'p6', T0), RuleError);
    until(db, 'breakfast', 'reveal');
    assert.deepEqual(db.game.murdered, ['p6']);
  });

  it('chooses other Traitors if one goes before the selection is over', () => {
    const db = game(6, 2);
    until(db, 'selection', 'tap');
    setTraitors(db, ['p1', 'p2']);
    leaveGame(db, 'p2', T0);
    assert.ok(nextStep(db, T0)!.blocked);
    assert.throws(() => setTraitors(db, ['p1', 'p2']), RuleError);
    for (let i = 0; i < 20; i++) { randomTraitors(db); assert.equal(db.players.find((p) => p.id === 'p2')!.role, 'faithful'); }
    next(db);
  });

  it('gives back a prize, and drops their say in the endgame', () => {
    const db = game(6, 1);
    db.config.days = 1;
    db.config.missionPlan = ['hunt-shield'];
    until(db, 'selection', 'tap');
    setTraitors(db, ['p1']);
    until(db, 'mission', 'hunt');
    setFound(db, 'p4');
    until(db, 'mission', 'result');
    leaveGame(db, 'p4', T0);
    until(db, 'roundtable', 'reveal');
    assert.equal(db.players.some((p) => p.shield), false);
    voteAll(db, 'p2', 'p3');
    until(db, 'night', 'traitors');
    setVictims(db, ['p3']);
    until(db, 'roundtable', 'reveal');
    voteAll(db, 'p5', 'p6');
    until(db, 'endgame', 'reveal');
    castEndVote(db, 'p1', 'end');
    leaveGame(db, 'p6', T0);
    assert.equal(db.game.phase, 'finale', 'one player left: straight to the reveal');
    assert.throws(() => leaveGame(db, 'p1', T0), RuleError);
  });
});
