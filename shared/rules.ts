// The rules cards shown on the TV at the start of the game.
import type { Config } from './types.ts';

export interface RuleCard {
  title: string;
  body: string;
}

export function ruleCards(c: Pick<Config, 'traitors' | 'coinName' | 'days'>): RuleCard[] {
  const t = c.traitors === 1 ? 'One of you is a Traitor' : `${words(c.traitors)} of you are Traitors`;
  const days = `${words(c.days).toLowerCase()} ${c.days === 1 ? 'day' : 'days'}`;
  return [
    {
      title: 'The Faithful',
      body: `Most of you are Faithful. ${capital(t)}, and nobody knows who. The Faithful must find the Traitors and banish them. If nobody touches your shoulder at the selection, you are Faithful.`,
    },
    {
      title: 'The Traitors',
      body: 'The Traitors know each other. Each night, while everyone else sleeps, they choose one Faithful to murder. By day they lie, and hide in plain sight. The Traitors win if even one of them is still here at the end.',
    },
    {
      title: 'Missions',
      body: `Every mission adds ${c.coinName} to the prize pot. Some also win a prize for one player. The Shield keeps its holder safe from murder that night. The Dagger makes its holder’s vote count twice at the next round table.`,
    },
    {
      title: 'The Round Table',
      body: 'Each day ends at the round table. Talk, accuse, defend. Then write one name on your slate, never your own, and keep it hidden. Slates are shown one at a time. The most votes is banished, and must tell us who they really are.',
    },
    {
      title: 'Fair Play',
      body: 'Never peek under a blindfold, and never show anyone your role. If you are murdered or banished, you leave the table and join the audience: watch everything, but say nothing at the round table.',
    },
    {
      title: 'The Final',
      body: `After ${days} comes the Final. Those still in decide together: end the game, or banish again. If only Faithful are left, they share the pot. If a single Traitor survives, the Traitors take it all.`,
    },
  ];
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
export const words = (n: number) => WORDS[n] ?? String(n);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
