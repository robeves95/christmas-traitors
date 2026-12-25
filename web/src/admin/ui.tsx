import { useState, type ReactNode } from 'react';
import type { AdminState, Player } from '../../../shared/types.ts';
import { useGame } from './App.tsx';
import { initials } from '../shared/words.ts';

const DAY = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
const STEP: Record<string, string> = {
  'lobby.lobby': 'Guests arriving',
  'welcome.title': 'Welcome', 'welcome.rules': 'The rules',
  'selection.blindfolds': 'Selection · blindfolds on', 'selection.tap': 'Selection · tap the Traitors',
  'selection.meet': 'Selection · Traitors look up', 'selection.hide': 'Selection · Traitors eyes closed', 'selection.unmask': 'Selection · blindfolds off',
  'breakfast.gather': 'Breakfast', 'breakfast.reveal': 'Breakfast · the reveal',
  'mission.intro': 'Mission', 'mission.question': 'Mission · question', 'mission.answer': 'Mission · answer',
  'mission.memorise': 'Mission · memorise', 'mission.recall': 'Mission · recall', 'mission.score': 'Mission · score',
  'mission.hunt': 'Mission · the search', 'mission.found': 'Mission · who found it?', 'mission.result': 'Mission · result',
  'roundtable.gather': 'Round table', 'roundtable.discuss': 'Round table · discussion', 'roundtable.write': 'Round table · writing',
  'roundtable.reveal': 'Round table · the votes', 'roundtable.tie': 'Round table · tie', 'roundtable.lots': 'Round table · lots',
  'roundtable.banished': 'Round table · banished', 'roundtable.role': 'Round table · the reveal',
  'night.fall': 'Night falls', 'night.traitors': 'Night · the murder', 'night.sleep': 'Night · Traitors sleep',
  'endgame.ask': 'Endgame', 'endgame.write': 'Endgame · writing', 'endgame.reveal': 'Endgame · decisions', 'endgame.decision': 'Endgame · decision',
  'finale.reveal': 'Final reveal', 'finale.result': 'The winners', 'finale.credits': 'Goodnight',
};

export function phaseText(s: AdminState) {
  const g = s.game;
  const step = STEP[`${g.phase}.${g.step}`] ?? g.phase;
  if (['lobby', 'welcome', 'selection'].includes(g.phase)) return step;
  const day = g.day > s.config.days ? 'The Final' : `Day ${DAY[g.day] ?? g.day}`;
  return g.phase === 'finale' ? step : `${day} · ${step}`;
}

export function Face({ p, size = 40 }: { p: Pick<Player, 'name' | 'photo'>; size?: number }) {
  return (
    <span className="face" style={{ width: size, height: size * 1.2 }}>
      {p.photo ? <img src={p.photo} alt="" /> : <span style={{ fontSize: size * 0.42 }}>{initials(p.name)}</span>}
    </span>
  );
}

/** Tappable player tiles. */
export function PlayerPick({ players, selected, onPick, badge, disabled }: {
  players: Player[]; selected?: string[]; onPick: (id: string) => void;
  badge?: (p: Player) => ReactNode; disabled?: (p: Player) => boolean;
}) {
  return (
    <div className="pick">
      {players.map((p) => (
        <button key={p.id} className={`pick-tile ${selected?.includes(p.id) ? 'on' : ''}`} disabled={disabled?.(p)} onClick={() => onPick(p.id)}>
          <Face p={p} size={44} />
          <span className="pick-name">{p.name}</span>
          {badge?.(p)}
        </button>
      ))}
    </div>
  );
}

/** For somebody who has to go mid-game: nobody waits for their slate, and their role stays a secret. */
export function LeftButton({ p, label = 'Left the game' }: { p: Pick<Player, 'id' | 'name'>; label?: string }) {
  const { act } = useGame();
  return (
    <button className="btn small ghost" onClick={() => {
      if (confirm(`${p.name} has left the game?\n\nThey are out for the rest of the night and their role is not revealed. Undo brings them back.`)) void act('POST', `/players/${p.id}/leave`);
    }}>{label}</button>
  );
}

/** Hides secrets from anyone glancing at the phone until tapped. */
export function Secret({ children, label = 'Tap to show' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`secret ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>
      {open ? children : <span className="secret-cover">{label}</span>}
    </div>
  );
}

export const playing = (s: AdminState) => s.players.filter((p) => p.fate === 'playing');
export const byId = (s: AdminState, id: string | null | undefined) => s.players.find((p) => p.id === id);
