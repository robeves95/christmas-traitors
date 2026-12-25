import { ruleCards } from '../../../shared/rules.ts';
// The live tab: what to do at this step, and the controls it needs.
import { useEffect, useState } from 'react';
import type { AdminState, Player } from '../../../shared/types.ts';
import { clock } from '../shared/time.ts';
import { Section, useGame } from './App.tsx';
import { byId, Face, LeftButton, PlayerPick, playing, Secret } from './ui.tsx';

export function Game() {
  const { s } = useGame();
  return (
    <>
      {s.line && (
        <Section title="Say">
          <p className="say">{s.line}</p>
          {s.host.enabled && <p className="hint">The host voice says this on the TV.</p>}
        </Section>
      )}
      <Timer />
      <StepPanel />
      <Extras />
    </>
  );
}

function Timer() {
  const { s, act } = useGame();
  const t = s.game.timer;
  const offset = s.display.serverTime - Date.now();
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!t) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((t.endsAt - Date.now() - offset) / 1000)));
    tick();
    const i = setInterval(tick, 250);
    return () => clearInterval(i);
  }, [t?.endsAt]);
  if (!t) return null;
  return (
    <Section>
      <div className="timer">
        <span className={`timer-left ${left <= 10 ? 'urgent' : ''}`}>{left ? clock(left) : 'Time'}</span>
        <button className="btn" onClick={() => act('POST', '/timer', { add: 30 })}>+30s</button>
        <button className="btn" onClick={() => act('POST', '/timer', { end: true })} disabled={!left}>End now</button>
      </div>
    </Section>
  );
}

function StepPanel() {
  const { s } = useGame();
  const g = s.game;
  switch (g.phase) {
    case 'lobby': return <Lobby />;
    case 'welcome': {
      const n = ruleCards(s.config).length;
      return (
        <Section title="The rules">
          <p className="hint">{g.step === 'title'
            ? `The title is on the TV. Next come ${n} rules cards: press the button to move through them.`
            : `Card ${g.slide + 1} of ${n}. Let the room read it (or hear it), then press the button.`}</p>
        </Section>
      );
    }
    case 'selection': return g.step === 'blindfolds' || g.step === 'tap' ? <Selection /> : <TraitorList />;
    case 'breakfast': return <Breakfast />;
    case 'mission': return <MissionPanel />;
    case 'roundtable': return <TablePanel />;
    case 'night': return <NightPanel />;
    case 'endgame': return <EndgamePanel />;
    case 'finale': return <FinalePanel />;
  }
}

function Lobby() {
  const { s } = useGame();
  const n = s.players.length;
  const photos = s.players.filter((p) => p.photo).length;
  return (
    <Section title="Before you begin">
      <ul className="checks">
        <li className={n >= 4 ? 'ok' : ''}>{n} players added {n < 4 && '(at least four)'}</li>
        <li className={photos === n && n ? 'ok' : ''}>{photos} of {n} photographed</li>
        <li className="ok">{s.config.traitors} Traitors, {s.config.days} days and a Final</li>
        <li>About {s.estimateMinutes} minutes</li>
        <li className={s.host.enabled ? 'ok' : ''}>Host voice {s.host.enabled ? 'on' : 'off'}</li>
      </ul>
      <p className="hint">Open the TV link on the television and click it once to start sound. Add players in Players.</p>
    </Section>
  );
}

function Selection() {
  const { s, act } = useGame();
  const chosen = s.players.filter((p) => p.role === 'traitor').map((p) => p.id);
  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    if (next.length <= s.config.traitors) void act('POST', '/traitors', { ids: next });
  };
  return (
    <Section title={`Choose ${s.config.traitors} Traitors`} aside={<span className="count">{chosen.length}/{s.config.traitors}</span>}>
      <p className="hint">Do this while everyone is blindfolded, then walk round and tap their shoulders.</p>
      <div className="row">
        <button className="btn" onClick={() => act('POST', '/traitors/random')}>Choose at random</button>
        <button className="btn ghost" onClick={() => act('POST', '/traitors', { ids: [] })} disabled={!chosen.length}>Clear</button>
      </div>
      <Secret label="Show who is chosen">
        <PlayerPick players={playing(s)} selected={chosen} onPick={toggle}
          disabled={(p) => !p.canBeTraitor}
          badge={(p) => (p.role === 'traitor' ? <span className="tag red">Traitor</span> : !p.canBeTraitor ? <span className="tag">Never</span> : null)} />
      </Secret>
    </Section>
  );
}

function TraitorList() {
  const { s } = useGame();
  const t = s.players.filter((p) => p.role === 'traitor');
  return (
    <Section title="The Traitors">
      <Secret label="Show the Traitors">
        <div className="names">{t.map((p) => <span key={p.id} className={`name ${p.fate !== 'playing' ? 'gone' : ''}`}><Face p={p} size={28} />{p.name}</span>)}</div>
      </Secret>
    </Section>
  );
}

function Breakfast() {
  const { s } = useGame();
  const g = s.game;
  const dead = g.murdered.map((id) => byId(s, id)?.name).filter(Boolean);
  return (
    <Section title="Last night">
      {g.step === 'gather' && <p className="hint">Let them wonder for a moment, then reveal.</p>}
      <Secret label="Show who died">
        <p>{dead.length ? `Murdered: ${dead.join(' and ')}.` : 'Nobody died.'} {g.foiled ? `The Shield saved ${g.foiled === 1 ? 'one victim' : `${g.foiled} victims`}.` : ''}</p>
      </Secret>
    </Section>
  );
}

function MissionPanel() {
  const { s, act } = useGame();
  const g = s.game;
  const run = g.mission;
  const m = s.missions.find((x) => x.id === run?.missionId);
  if (!m || !run) return null;
  const alive = playing(s);
  switch (g.step) {
    case 'intro':
      return (
        <Section title={m.name}>
          <p className="hint">{m.kind === 'hunt'
            ? 'The Shield token should already be hidden in the room. Give everyone a moment to read the TV, then start the search.'
            : m.kind === 'memory'
              ? 'Make sure everyone has a pen and paper, but nobody writes until the banquet is covered.'
              : 'Give everyone a moment to read the TV, then show the first question.'}</p>
        </Section>
      );
    case 'question': {
      const q = m.questions![run.index];
      return (
        <Section title={`Question ${run.index + 1} of ${m.questions!.length}`}>
          <p className="q">{q.q}</p>
          <p className="answer">Answer: <b>{q.options[q.answer]}</b></p>
          <div className="row big">
            <button className="btn good" onClick={() => act('POST', '/answer', { right: true })}>Right</button>
            <button className="btn bad" onClick={() => act('POST', '/answer', { right: false })}>Wrong</button>
          </div>
        </Section>
      );
    }
    case 'answer':
      return <Section title="Answer shown"><p>{run.answers[run.index] ? `Right. +${m.coins}` : 'Wrong.'} {run.answers.filter(Boolean).length} right so far.</p></Section>;
    case 'memorise':
    case 'recall':
      return <Section title={m.name}><p className="hint">{g.step === 'memorise' ? 'The items are on the TV.' : 'Everyone writes their list on their slate or paper.'}</p></Section>;
    case 'score':
      return <Recalled max={m.items?.length ?? 0} value={run.recalled} />;
    case 'hunt':
    case 'found':
      return (
        <Section title="Who found it?">
          <PlayerPick players={alive} selected={run.found ? [run.found] : []} onPick={(id) => act('POST', '/found', { id: run.found === id ? null : id })} />
          {g.step === 'found' && !run.found && <p className="hint">Nobody? Press the button and it stays hidden.</p>}
        </Section>
      );
    default:
      return (
        <Section title="Result">
          <p>+{run.earned} for the pot. Pot is now {g.pot}.</p>
          {m.prize !== 'none' && (
            <>
              <h3 className="sub">Who wins the {m.prize === 'shield' ? 'Shield' : 'Dagger'}?</h3>
              <p className="hint">The TV only says it has been claimed. Hand them the token quietly.</p>
              <PlayerPick players={alive} selected={run.prizeTo ? [run.prizeTo] : []}
                onPick={(id) => act('POST', '/prize', { id: run.prizeTo === id ? null : id })} />
            </>
          )}
        </Section>
      );
  }
}

function Recalled({ max, value }: { max: number; value: number | null }) {
  const { act } = useGame();
  const [n, setN] = useState(value ?? 0);
  return (
    <Section title="How many did the room remember?">
      <p className="hint">Count every item on the TV that anyone wrote down.</p>
      <div className="stepper">
        <button className="btn" onClick={() => setN(Math.max(0, n - 1))}>−</button>
        <span>{n} <small>of {max}</small></span>
        <button className="btn" onClick={() => setN(Math.min(max, n + 1))}>+</button>
        <button className="btn primary" onClick={() => act('POST', '/recalled', { n })}>{value === n ? 'Saved' : 'Save'}</button>
      </div>
    </Section>
  );
}

function TablePanel() {
  const { s, act } = useGame();
  const [pickVoter, setPickVoter] = useState<string | null>(null);
  const g = s.game;
  const t = g.table;
  if (!t) return null;
  const alive = playing(s);
  const voters = alive.filter((p) => !t.candidates || !t.candidates.includes(p.id));
  const voted = new Set(t.votes.map((v) => v.voter));
  const next = voters.find((p) => !voted.has(p.id)) ?? null;
  const voter = (pickVoter && !voted.has(pickVoter) ? voters.find((p) => p.id === pickVoter) : null) ?? next;

  if (g.step === 'reveal') {
    const targets = alive.filter((p) => p.id !== voter?.id && (!t.candidates || t.candidates.includes(p.id)));
    return (
      <Section title={t.ballot > 1 ? 'The revote' : 'Enter each slate'} aside={<span className="count">{t.votes.length}/{voters.length}</span>}>
        {voter ? (
          <>
            <div className="voter-now">
              <Face p={voter} size={36} />
              <div><b>{voter.name}</b> votes for…{voter.dagger && <span className="tag red">Dagger · 2 votes</span>}</div>
            </div>
            <PlayerPick players={targets} onPick={async (id) => { if (await act('POST', '/vote', { voter: voter.id, target: id })) setPickVoter(null); }} />
            <details className="other">
              <summary>Someone else is showing their slate</summary>
              <PlayerPick players={voters.filter((p) => !voted.has(p.id))} selected={[voter.id]} onPick={setPickVoter} />
            </details>
            {!t.candidates?.includes(voter.id) && <p className="hint">{voter.name} had to go? <LeftButton p={voter} /></p>}
          </>
        ) : <p>Every slate is in. Press the button to count.</p>}
        {t.votes.length > 0 && (
          <div className="votes">
            {[...t.votes].reverse().map((v, i) => (
              <div key={v.voter} className="vote-row">
                <span>{byId(s, v.voter)?.name}</span><span className="arrow">→</span><b>{byId(s, v.target)?.name}</b>{v.weight > 1 && <span className="tag red">×2</span>}
                {i === 0 && <button className="btn small ghost" onClick={() => act('POST', '/vote/undo')}>Take back</button>}
              </div>
            ))}
          </div>
        )}
      </Section>
    );
  }
  if (g.step === 'lots') {
    const tied = (t.candidates ?? []).map((id) => byId(s, id)!).filter(Boolean);
    return (
      <Section title="Still a tie">
        <p className="hint">Draw lots on the app, or settle it your own way (cut cards, a coin) and choose.</p>
        <button className="btn primary" onClick={() => act('POST', '/lots')}>Draw lots</button>
        <PlayerPick players={tied} selected={t.banished ? [t.banished] : []} onPick={(id) => act('POST', '/banish', { id })} />
      </Section>
    );
  }
  if (g.step === 'banished' || g.step === 'role') {
    const b = byId(s, t.banished);
    return b ? (
      <Section title={`${b.name} is banished`}>
        <Secret label="Show their role"><p>{b.name} is <b className={b.role === 'traitor' ? 'red' : 'goldtext'}>{b.role === 'traitor' ? 'a Traitor' : 'Faithful'}</b>.</p></Secret>
        {g.step === 'banished' && <p className="hint">Let them say who they are, then reveal.</p>}
      </Section>
    ) : null;
  }
  return (
    <Section title={t.again ? 'Banish again' : 'The round table'}>
      <p className="hint">{g.step === 'write' ? 'Everyone writes one name on their slate, and keeps it hidden.' : 'Seat everyone in order. Votes are entered going round the table.'}</p>
      <Holders />
    </Section>
  );
}

/** Who holds the shield or dagger right now (for the facilitator only). */
function Holders() {
  const { s } = useGame();
  const shield = s.players.filter((p) => p.shield);
  const dagger = s.players.filter((p) => p.dagger);
  if (!shield.length && !dagger.length) return null;
  return (
    <Secret label="Show who holds the Shield or Dagger">
      <p>{shield.length ? `Shield: ${shield.map((p) => p.name).join(', ')}. ` : ''}{dagger.length ? `Dagger: ${dagger.map((p) => p.name).join(', ')}.` : ''}</p>
    </Secret>
  );
}

function NightPanel() {
  const { s, act } = useGame();
  const g = s.game;
  const traitorsLeft = playing(s).filter((p) => p.role === 'traitor');
  const need = Math.min(g.day === s.config.doubleMurderDay ? 2 : 1, playing(s).filter((p) => p.role === 'faithful').length);
  const faithful = playing(s).filter((p) => p.role === 'faithful');
  if (g.step !== 'traitors') {
    return (
      <Section title="Night">
        <p className="hint">{g.step === 'fall' ? 'Wait until every blindfold is on.' : 'Make sure the Traitors have covered their eyes first.'}</p>
        <Holders />
      </Section>
    );
  }
  const pick = (id: string) => {
    const now = g.victims.includes(id) ? g.victims.filter((x) => x !== id) : [...g.victims, id].slice(-need);
    void act('POST', '/victims', { ids: now });
  };
  return (
    <Section title={need === 2 ? 'The Traitors choose two victims' : 'The Traitors choose a victim'} aside={<span className="count">{g.victims.length}/{need}</span>}>
      {traitorsLeft.length === 0 ? (
        <p className="warn">No Traitors are left. Nobody else knows. Choose a victim yourself so the game carries on as normal.</p>
      ) : (
        <p className="hint">Traitors: {traitorsLeft.map((p) => p.name).join(', ')}. Watch where they point.</p>
      )}
      <PlayerPick players={faithful} selected={g.victims} onPick={pick}
        badge={(p: Player) => (p.shield ? <span className="tag gold">Shield</span> : null)} />
      {g.victims.some((id) => byId(s, id)?.shield) && <p className="hint">The Shield will save them: the TV will say nobody died.</p>}
    </Section>
  );
}

function EndgamePanel() {
  const { s, act } = useGame();
  const g = s.game;
  if (g.step !== 'reveal') {
    return <Section title="End, or banish again?"><p className="hint">Everyone writes END or BANISH on their slate. {s.config.endgameRule === 'unanimous' ? 'Ending needs everyone.' : 'Ending needs a majority.'}</p></Section>;
  }
  const alive = playing(s);
  const done = new Set(g.endVotes.map((v) => v.voter));
  const next = alive.find((p) => !done.has(p.id));
  return (
    <Section title="Enter each decision" aside={<span className="count">{g.endVotes.length}/{alive.length}</span>}>
      {next ? (
        <>
          <div className="voter-now"><Face p={next} size={36} /><div><b>{next.name}</b> says…</div></div>
          <div className="row big">
            <button className="btn good" onClick={() => act('POST', '/endvote', { voter: next.id, choice: 'end' })}>End</button>
            <button className="btn bad" onClick={() => act('POST', '/endvote', { voter: next.id, choice: 'banish' })}>Banish</button>
          </div>
          <p className="hint">{next.name} had to go? <LeftButton p={next} /></p>
        </>
      ) : <p>All in.</p>}
      {g.endVotes.length > 0 && (
        <div className="votes">
          {[...g.endVotes].reverse().map((v, i) => (
            <div key={v.voter} className="vote-row">
              <span>{byId(s, v.voter)?.name}</span><b>{v.choice === 'end' ? 'End' : 'Banish'}</b>
              {i === 0 && <button className="btn small ghost" onClick={() => act('POST', '/endvote/undo')}>Take back</button>}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function FinalePanel() {
  const { s } = useGame();
  const g = s.game;
  const left = g.revealOrder.slice(g.revealed).map((id) => byId(s, id)?.name);
  return (
    <Section title={g.step === 'reveal' ? 'The final reveal' : 'The end'}>
      {g.step === 'reveal' && <p className="hint">{left.length ? `Each player stands and says who they are. Then press reveal. Still to go: ${left.join(', ')}.` : 'Everyone has revealed.'}</p>}
      {g.step !== 'reveal' && <p>{g.winner === 'traitors' ? 'The Traitors' : 'The Faithful'} win the pot of {g.pot}. {s.display.winners.length > 1 ? `${s.display.share} each.` : ''}</p>}
    </Section>
  );
}

function Extras() {
  const { s, act } = useGame();
  const started = !['lobby', 'welcome', 'selection', 'finale'].includes(s.game.phase);
  return (
    <Section title="On the TV">
      <div className="row">
        <button className={`btn ${s.game.gallery ? 'primary' : ''}`} onClick={() => act('POST', '/gallery', { on: !s.game.gallery })}>
          {s.game.gallery ? 'Hide the players' : 'Show all players'}
        </button>
        {s.host.enabled && <button className="btn" onClick={() => act('POST', '/host/replay')}>Say it again</button>}
        {s.host.enabled && <button className="btn ghost" onClick={() => act('POST', '/host/stop')}>Stop the host</button>}
      </div>
      {started && (
        <details className="danger">
          <summary>Running late?</summary>
          <p className="hint">Skip straight to the final reveal: everyone still in shows who they are, and the winners are decided now.</p>
          <button className="btn bad" onClick={() => confirm('Go straight to the final reveal?') && act('POST', '/finale')}>Final reveal now</button>
        </details>
      )}
    </Section>
  );
}

export type { AdminState };
