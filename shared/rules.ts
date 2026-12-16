// The rules cards shown on the TV at the start of the game.
import type { Config } from './types.ts';

export interface RuleCard {
  title: string;
  body: string;
}

export function ruleCards(c: Pick<Config, 'traitors' | 'coinName' | 'days'>): RuleCard[] {
  const t = c.traitors === 1 ? 'One of you is a Traitor' : `${words(c.traitors)} of you are Traitors`;
  return [
    {
      title: 'The Faithful',
      body: `Most of you are Faithful. ${capital(t)}. The Faithful must find the Traitors and banish them before the end of the game.`,
    },
    {
      title: 'The Traitors',
      body: 'The Traitors know each other. Each night, while everyone else sleeps, they choose one Faithful to murder. By day they lie, and they hide in plain sight.',
    },
    {
      title: 'Missions',
      body: `Missions add ${c.coinName} to the prize pot. Some missions hide a Shield, which protects from murder for one night, or a Dagger, which doubles one vote at the round table.`,
    },
    {
      title: 'The Round Table',
      body: 'Each day ends at the round table. Talk, accuse, defend. Then write one name on your slate. The player with the most votes is banished, and must tell us who they really are.',
    },
    {
      title: 'The Final',
      body: `After ${words(c.days).toLowerCase()} ${c.days === 1 ? 'day' : 'days'} comes the Final. Those left decide: end the game, or banish again. If only Faithful remain, they share the pot. If a single Traitor survives, the Traitors take it all.`,
    },
  ];
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
export const words = (n: number) => WORDS[n] ?? String(n);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
