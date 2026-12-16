// Ready-made missions. The facilitator can edit any of them in the admin, or add their own.
import type { Mission } from './types.ts';

export const PRESET_MISSIONS: Mission[] = [
  {
    id: 'quiz-yuletide',
    kind: 'quiz',
    name: 'The Yuletide Quiz',
    blurb: 'Answer as one. Every right answer adds coins to the pot. Whoever shouts the right answer to the final question first wins the Shield, and may keep it to themselves.',
    coins: 3,
    prize: 'shield',
    seconds: 20,
    questions: [
      { q: 'On the fifth day of Christmas, my true love gave to me…', options: ['Five gold rings', 'Five turtle doves', 'Five geese a-laying', 'Five maids a-milking'], answer: 0 },
      { q: 'Which country sends London the Trafalgar Square Christmas tree every year?', options: ['Sweden', 'Norway', 'Denmark', 'Finland'], answer: 1 },
      { q: 'Who wrote A Christmas Carol?', options: ['Thomas Hardy', 'Charles Dickens', 'Jane Austen', 'Lewis Carroll'], answer: 1 },
      { q: 'In Home Alone, where are the McCallisters flying to?', options: ['Rome', 'London', 'Paris', 'New York'], answer: 2 },
      { q: 'What did a mince pie originally contain?', options: ['Fish', 'Cheese', 'Turnip', 'Meat'], answer: 3 },
    ],
  },
  {
    id: 'memory-banquet',
    kind: 'memory',
    name: 'The Banquet',
    blurb: 'The banquet table is laid. You have a few seconds to commit it to memory. Then write down everything you remember. One coin for every item the room recalls. The longest correct list wins the Dagger: a double vote at the round table.',
    coins: 1,
    prize: 'dagger',
    seconds: 25,
    items: [
      'Christmas cracker', 'Holly', 'Silver bauble', 'Stocking', 'Candle',
      'Reindeer', 'Mince pie', 'Brussels sprout', 'Snow globe', 'Paper crown',
      'Mistletoe', 'Robin', 'Sleigh bell', 'Gingerbread man', 'Star',
    ],
  },
  {
    id: 'hunt-shield',
    kind: 'hunt',
    name: 'The Hidden Shield',
    blurb: 'Somewhere in this room a Shield has been hidden. Find it before the candle burns down and the pot grows. Whoever finds it keeps it: protected from murder tonight. Tell the others, or don’t.',
    coins: 10,
    prize: 'shield',
    seconds: 120,
  },
  {
    id: 'quiz-carols',
    kind: 'quiz',
    name: 'Carols in the Chapel',
    blurb: 'Finish the line. Every right answer adds coins to the pot. The first to sing the final answer wins the Shield.',
    coins: 3,
    prize: 'shield',
    seconds: 20,
    questions: [
      { q: 'Ding dong merrily on high, in heaven the bells are…', options: ['Chiming', 'Ringing', 'Swinging', 'Pealing'], answer: 1 },
      { q: 'Hark the herald angels sing, glory to the newborn…', options: ['Lamb', 'Child', 'King', 'Babe'], answer: 2 },
      { q: 'Deck the halls with boughs of…', options: ['Ivy', 'Holly', 'Pine', 'Mistletoe'], answer: 1 },
      { q: 'Silent night, holy night, all is calm, all is…', options: ['Bright', 'Light', 'White', 'Right'], answer: 0 },
      { q: 'Good King Wenceslas looked out on the feast of…', options: ['Saint Nicholas', 'Saint Andrew', 'Saint Stephen', 'Saint George'], answer: 2 },
    ],
  },
  {
    id: 'quiz-family',
    kind: 'quiz',
    name: 'Family Secrets',
    blurb: 'How well do you really know each other? Every right answer adds coins to the pot. The first to answer the last question wins the Dagger.',
    coins: 3,
    prize: 'dagger',
    seconds: 20,
    questions: [
      { q: 'Edit this mission in the admin: write questions only this family can answer.', options: ['Answer A', 'Answer B', 'Answer C', 'Answer D'], answer: 0 },
    ],
  },
];

export const DEFAULT_PLAN = ['quiz-yuletide', 'memory-banquet', 'hunt-shield'];
