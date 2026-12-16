// Ready-made missions. The facilitator can edit any of them in the admin, or add their own.
import type { Mission } from './types.ts';

export const PRESET_MISSIONS: Mission[] = [
  {
    id: 'quiz-yuletide',
    kind: 'quiz',
    name: 'The Yuletide Quiz',
    blurb: 'Five questions. For the first four, talk it over and give one answer as a room: every right answer adds three coins to the pot. The last question is a race. The first person to shout the right answer wins the Shield.',
    coins: 3,
    prize: 'shield',
    seconds: 25,
    questions: [
      { q: 'In which year was the first Christmas card sent, commissioned by Sir Henry Cole?', options: ['1801', '1843', '1876', '1901'], answer: 1 },
      { q: 'In Iceland, what is traditionally given on Christmas Eve, then enjoyed all night?', options: ['Candles', 'Woollen socks', 'Books', 'Chocolate'], answer: 2 },
      { q: 'Which of Santa’s reindeer is named after thunder?', options: ['Blitzen', 'Comet', 'Dasher', 'Donner'], answer: 3 },
      { q: 'Which monarch gave the first royal Christmas broadcast, on the radio in 1932?', options: ['George V', 'Edward VIII', 'George VI', 'Victoria'], answer: 0 },
      { q: 'Count every gift in The Twelve Days of Christmas, all twelve days. How many?', options: ['78', '144', '312', '364'], answer: 3 },
    ],
  },
  {
    id: 'memory-banquet',
    kind: 'memory',
    name: 'The Banquet',
    blurb: 'Twenty things are laid on the banquet table, for twenty-five seconds. Watch, but write nothing. When the table is cleared, everyone writes their own list. The room earns a coin for every item that anyone remembered. The longest correct list wins the Dagger.',
    coins: 1,
    prize: 'dagger',
    seconds: 25,
    items: [
      'Partridge', 'Pear tree', 'Mulled wine', 'Yule log', 'Nutcracker',
      'Advent calendar', 'Figgy pudding', 'Silver bauble', 'Christmas cracker', 'Holly',
      'Mistletoe', 'Wreath', 'Sleigh bell', 'Robin', 'Snow globe',
      'Stocking', 'Candle', 'Angel', 'Gingerbread man', 'Reindeer',
    ],
  },
  {
    id: 'hunt-shield',
    kind: 'hunt',
    name: 'The Hidden Shield',
    blurb: 'Somewhere in this room a Shield is hidden. Find it before the candle burns down and ten coins go in the pot. Whoever finds it keeps it, and is safe from murder tonight. Tell the others, or don’t.',
    coins: 10,
    prize: 'shield',
    seconds: 120,
  },
  {
    id: 'quiz-carols',
    kind: 'quiz',
    name: 'Carols in the Chapel',
    blurb: 'Five questions on the carols you think you know. For the first four, give one answer as a room: every right answer adds three coins to the pot. The last question is a race. The first person to shout the right answer wins the Shield.',
    coins: 3,
    prize: 'shield',
    seconds: 25,
    questions: [
      { q: 'Good King Wenceslas looked out, when the snow lay round about, deep and crisp and…', options: ['White', 'Even', 'Still', 'Bright'], answer: 1 },
      { q: 'The Holly and the Ivy: the rising of the sun, and the running of the…', options: ['Deer', 'Hare', 'Fox', 'Stream'], answer: 0 },
      { q: 'Who wrote the words of In the Bleak Midwinter?', options: ['Charles Wesley', 'Emily Brontë', 'Christina Rossetti', 'Thomas Hardy'], answer: 2 },
      { q: 'Hark! The Herald Angels Sing is sung to a tune by which composer?', options: ['Handel', 'Mendelssohn', 'Bach', 'Haydn'], answer: 1 },
      { q: 'In which country was Silent Night first sung, in 1818?', options: ['Germany', 'Switzerland', 'Austria', 'Poland'], answer: 2 },
    ],
  },
  {
    id: 'quiz-movies',
    kind: 'quiz',
    name: 'Christmas at the Pictures',
    blurb: 'Five questions on the films we watch every year. For the first four, give one answer as a room: every right answer adds three coins to the pot. The last question is a race. The first person to shout the right answer wins the Dagger.',
    coins: 3,
    prize: 'dagger',
    seconds: 25,
    questions: [
      { q: 'In It’s a Wonderful Life, what is the name of George Bailey’s guardian angel?', options: ['Gabriel', 'Clarence', 'Henry', 'Joseph'], answer: 1 },
      { q: 'In Elf, which of these is NOT one of Buddy’s four main food groups?', options: ['Candy canes', 'Syrup', 'Chocolate', 'Candy corn'], answer: 2 },
      { q: 'In Die Hard, what is the name of the tower that Hans Gruber takes over?', options: ['Nakatomi Plaza', 'Takagi Tower', 'Ellis Building', 'Pacific Plaza'], answer: 0 },
      { q: 'In The Muppet Christmas Carol, who plays Charles Dickens, the narrator?', options: ['Kermit', 'Fozzie', 'Rizzo', 'Gonzo'], answer: 3 },
      { q: 'In the first Home Alone, what do the burglars call themselves?', options: ['The Sticky Bandits', 'The Wet Bandits', 'The Night Bandits', 'The Wise Guys'], answer: 1 },
    ],
  },
  {
    id: 'quiz-family',
    kind: 'quiz',
    name: 'Family Secrets',
    blurb: 'How well do you really know each other? Give one answer as a room: every right answer adds coins to the pot. The last question is a race. The first person to shout the right answer wins the Dagger.',
    coins: 3,
    prize: 'dagger',
    seconds: 25,
    questions: [
      { q: 'Edit this mission on the Missions tab: write questions only this family can answer.', options: ['Answer A', 'Answer B', 'Answer C', 'Answer D'], answer: 0 },
    ],
  },
];

export const DEFAULT_PLAN = ['quiz-yuletide', 'memory-banquet', 'hunt-shield'];
