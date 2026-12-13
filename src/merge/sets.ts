// Mega Merge's sets: what merges into what. Each is eight forms, smallest first: two of a form
// that touch become the next, and the eighth is the final form the video is waiting for. A set is
// a ladder a viewer already ranks in their head (an ant is smaller than a whale, a pawn of a coin
// smaller than a bank), so every merge is a step they expect, and the end is a question they can
// answer in the comments before it comes.
//
// The pictures are Google's Noto 3D emoji (Apache 2.0, public/emoji/, LICENSE.txt there): free to
// use in any video, the customers' included. A form that no one emoji says is two, the second
// small over the first (`extra`): the Italian brainrot characters, a poop with a crown. The
// countries are the flags Arena Clash draws; the clubs are the kits Goal Rush draws, or for a
// superadmin the real crests (src/football/pictures.ts), as everywhere else.

/** How many forms every set has: the row under the jar has a place for each. */
export const FORMS = 8;

/** A form's picture: an emoji by its file (public/emoji/<code>.webp), a flag by its code, a club by its id. */
export type Picture =
  | { kind: 'emoji'; code: string; extra?: { code: string; x: number; y: number; size: number } }
  | { kind: 'flag'; code: string }
  | { kind: 'club'; id: string };

export interface Form {
  /** As the video writes it, under the jar and when it first appears. */
  name: string;
  /** As the voice says it, when the written name would be read wrong ("Luka Mod-rice"); else the name. */
  say?: string;
  picture: Picture;
}

export interface MergeSet {
  id: string;
  /** As the studio lists it, and the video's title over the jar ("ANIMALS"). */
  label: string;
  /** What the forms are, for the narrator's opening: "Eight animals, one jar!" */
  noun: string;
  /** The studio's groups: what a creator picks from. */
  group: 'Classic' | 'Brainrot' | 'Football' | 'World';
  forms: Form[];
}

/** A form drawn as one emoji. */
function e(name: string, code: string, say?: string): Form {
  return { name, picture: { kind: 'emoji', code }, ...(say ? { say } : {}) };
}

/**
 * A form drawn as two emoji: `extra` over `code`, `size` of its width and its middle `x`, `y` from
 * the main one's middle, as shares of its radius. The brainrot characters are each two things in
 * one (a shark in trainers, a crocodile that is a bomber), and the poop's forms are what it wears.
 */
function two(name: string, code: string, extra: string, x: number, y: number, size: number, say?: string): Form {
  return { name, picture: { kind: 'emoji', code, extra: { code: extra, x, y, size } }, ...(say ? { say } : {}) };
}

function flag(name: string, code: string): Form {
  return { name, picture: { kind: 'flag', code } };
}

function club(name: string, id: string): Form {
  return { name, picture: { kind: 'club', id } };
}

export const MERGE_SETS: MergeSet[] = [
  {
    id: 'animals',
    label: 'Animals',
    noun: 'animals',
    group: 'Classic',
    forms: [e('Ant', '1f41c'), e('Mouse', '1f42d'), e('Cat', '1f431'), e('Dog', '1f436'), e('Wolf', '1f43a'), e('Lion', '1f981'), e('Elephant', '1f418'), e('Blue Whale', '1f40b')],
  },
  {
    id: 'evolution',
    label: 'Evolution',
    noun: 'steps of evolution',
    group: 'Brainrot',
    // The moai is the internet's Gigachad: the face every "sigma" edit ends on.
    forms: [e('Amoeba', '1f9a0'), e('Fish', '1f41f'), e('Frog', '1f438'), e('Monkey', '1f412'), two('Caveman', '1f9d4', '1f9b4', 0.55, 0.45, 0.6), e('NPC', '1f610', 'N P C'), e('Sigma', '1f60e'), e('Gigachad', '1f5ff')],
  },
  {
    id: 'brainrot',
    label: 'Italian Brainrot',
    noun: 'brainrot characters',
    group: 'Brainrot',
    // Smallest to the one every brainrot video ends on. Each is the two things its name says.
    forms: [
      two('Lirili Larila', '1f418', '1f335', 0.55, 0.35, 0.65),
      two('Brr Brr Patapim', '1f333', '1f412', 0.1, 0.25, 0.7),
      two('Chimpanzini Bananini', '1f34c', '1f412', 0.1, 0.1, 0.62),
      two('Ballerina Cappuccina', '2615', '1fa70', 0.45, 0.55, 0.62),
      two('Bombombini Gusini', '1fabf', '2708', 0.4, -0.45, 0.6),
      two('Tralalero Tralala', '1f988', '1f45f', 0.15, 0.6, 0.6),
      two('Bombardiro Crocodilo', '1f40a', '2708', 0.0, -0.5, 0.72),
      two('Tung Tung Tung Sahur', '1fab5', '1f3cf', 0.55, 0.0, 0.7),
    ],
  },
  {
    id: 'poop',
    label: 'Poop',
    noun: 'poops',
    group: 'Brainrot',
    forms: [
      e('Tiny Poop', '1f4a9'),
      two('Stinky Poop', '1f4a9', '1f4a8', -0.6, 0.35, 0.6),
      two('Fly Magnet', '1f4a9', '1fab0', 0.55, -0.55, 0.5),
      two('Cool Poop', '1f4a9', '1f576', 0.0, 0.08, 0.72),
      two('Party Poop', '1f4a9', '1f389', -0.55, -0.5, 0.6),
      two('Rich Poop', '1f4a9', '1f4b0', 0.6, 0.45, 0.6),
      two('Buff Poop', '1f4a9', '1f4aa', 0.65, 0.2, 0.62),
      two('King Poop', '1f4a9', '1f451', 0.0, -0.78, 0.7),
    ],
  },
  {
    id: 'snacks',
    label: 'Football Snacks',
    noun: 'football snacks',
    group: 'Football',
    // The stars as food: each name the player's with a dish in it, said as it is meant.
    forms: [
      e('Mohamed Salad', '1f957'),
      e('Luka Mod-rice', '1f35a', 'Luka Mod Rice'),
      e('Kylian Mbaguette', '1f956', 'Kylian Em Baguette'),
      e('Erling Haalandwich', '1f96a', 'Erling Haaland Wich'),
      e('Jude Bellinghamburger', '1f354', 'Jude Bellingham Burger'),
      e('Neymarshmallow', '1f361', 'Ney Marshmallow'),
      e('Cristiano Ronaldonut', '1f369', 'Cristiano Ronal Donut'),
      e('Lionel Messi Spaghetti', '1f35d'),
    ],
  },
  {
    id: 'clubs',
    label: 'Champions League',
    noun: 'European champions',
    group: 'Football',
    // By how many times each has won the European Cup, fewest first.
    forms: [
      club('Manchester United', 'man-united'),
      club('Inter', 'inter'),
      club('Ajax', 'ajax'),
      club('Barcelona', 'barcelona'),
      club('Liverpool', 'liverpool'),
      club('Bayern Munich', 'bayern'),
      club('AC Milan', 'milan'),
      club('Real Madrid', 'real-madrid'),
    ],
  },
  {
    id: 'countries',
    label: 'Countries',
    noun: 'countries',
    group: 'World',
    // By area, smallest first: Vatican City is a fortieth of Monaco, Russia twice Brazil.
    forms: [flag('Vatican City', 'va'), flag('Monaco', 'mc'), flag('Malta', 'mt'), flag('Montenegro', 'me'), flag('Serbia', 'rs'), flag('Germany', 'de'), flag('Brazil', 'br'), flag('Russia', 'ru')],
  },
  {
    id: 'drinks',
    label: 'Drinks',
    noun: 'drinks',
    group: 'Classic',
    forms: [e('Water', '1f4a7'), e('Milk', '1f95b'), e('Juice', '1f9c3'), e('Tea', '1f375'), e('Coffee', '2615'), e('Bubble Tea', '1f9cb'), e('Soda', '1f964'), two('Energy Drink', '1f96b', '26a1', 0.5, -0.5, 0.62)],
  },
  {
    id: 'life',
    label: 'Life',
    noun: 'stages of life',
    group: 'Brainrot',
    forms: [e('Baby', '1f476'), e('Kid', '1f9d2'), e('Teen', '1f9d1'), e('Student', '1f9d1-200d-1f393'), e('Dad', '1f468'), e('Boss', '1f468-200d-1f4bc'), e('Grandpa', '1f474'), e('Wizard', '1f9d9-200d-2642')],
  },
  {
    id: 'space',
    label: 'Space',
    noun: 'things in space',
    group: 'World',
    forms: [e('Comet', '2604'), e('Asteroid', '1faa8'), e('Moon', '1f315'), e('Earth', '1f30d'), e('Saturn', '1fa90'), e('Sun', '2600'), e('Galaxy', '1f30c'), e('Black Hole', '1f573')],
  },
  {
    id: 'balls',
    label: 'Sports Balls',
    noun: 'balls',
    group: 'Classic',
    // By size, smallest first: a ping-pong ball is 40 mm across, a basketball 240.
    forms: [e('Ping-Pong', '1f3d3', 'Ping Pong'), e('Pool Ball', '1f3b1'), e('Tennis Ball', '1f3be'), e('Baseball', '26be'), e('Softball', '1f94e'), e('Volleyball', '1f3d0'), e('Football', '26bd'), e('Basketball', '1f3c0')],
  },
  {
    id: 'balkan',
    label: 'Balkan Food',
    noun: 'Balkan dishes',
    group: 'World',
    forms: [e('Kajmak', '1f9c8', 'Kaymak'), e('Ajvar', '1fad9', 'Eye var'), e('Ćevapi', '1f32d', 'Chevapi'), e('Sarma', '1fad4'), e('Burek', '1f967', 'Boo rek'), e('Pljeskavica', '1f354', 'Plyeskavitsa'), e('Paprikaš', '1f372', 'Paprikash'), e('Roast Pig', '1f416')],
  },
  {
    id: 'instruments',
    label: 'Instruments',
    noun: 'instruments',
    group: 'Classic',
    forms: [e('Bell', '1f6ce'), e('Flute', '1fa88'), e('Trumpet', '1f3ba'), e('Violin', '1f3bb'), e('Guitar', '1f3b8'), e('Saxophone', '1f3b7'), e('Drum', '1f941'), e('Piano', '1f3b9')],
  },
  {
    id: 'vehicles',
    label: 'Vehicles',
    noun: 'vehicles',
    group: 'Classic',
    forms: [e('Scooter', '1f6f4'), e('Bike', '1f6b2'), e('Moped', '1f6f5'), e('Motorbike', '1f3cd'), e('Car', '1f697'), e('Bus', '1f68c'), e('Plane', '2708'), e('Rocket', '1f680')],
  },
  {
    id: 'money',
    label: 'Money',
    noun: 'kinds of money',
    group: 'Classic',
    forms: [e('Coin', '1fa99'), e('Dollar', '1f4b5'), e('Flying Cash', '1f4b8'), e('Credit Card', '1f4b3'), e('Money Bag', '1f4b0'), e('Diamond', '1f48e'), e('Crown', '1f451'), e('Bank', '1f3e6')],
  },
  {
    id: 'buildings',
    label: 'Buildings',
    noun: 'buildings',
    group: 'World',
    forms: [e('Hut', '1f6d6'), e('House', '1f3e0'), e('Villa', '1f3e1'), e('Office', '1f3e2'), e('Hotel', '1f3e8'), e('Castle', '1f3f0'), e('Tower', '1f5fc'), e('City', '1f3d9')],
  },
  {
    id: 'reptiles',
    label: 'Reptiles',
    noun: 'reptiles',
    group: 'Classic',
    forms: [e('Lizard', '1f98e'), e('Snake', '1f40d'), e('Turtle', '1f422'), e('Crocodile', '1f40a'), e('T-Rex', '1f996', 'T Rex'), e('Brachiosaurus', '1f995'), e('Dragon', '1f409'), two('Dragon King', '1f409', '1f451', 0.1, -0.72, 0.6)],
  },
];

const BY_ID = new Map(MERGE_SETS.map((s) => [s.id, s]));

/** The set by id; the first for one this version does not have (a config from elsewhere). */
export function mergeSet(id: string): MergeSet {
  return BY_ID.get(id) ?? MERGE_SETS[0];
}

/** The final form's name: what the video is waiting for, and the winner line's {winner}. */
export function finalName(id: string): string {
  return mergeSet(id).forms[FORMS - 1].name;
}

/** A form's name as the voice says it. */
export function saidName(form: Form): string {
  return form.say ?? form.name;
}

/**
 * How fast the voice plays a form's name, which is how high it sounds: the smallest at 1.85 times,
 * squeaky and quick, the final form at 0.6, deep and slow, each step the same ratio down. The
 * owner's ask: the smallest the highest voice, then deeper and deeper. Played faster or slower, a
 * clip's pitch and length change together, as a sped-up recording's do; that is the sound the
 * format's channels use.
 */
const FASTEST = 1.85;
const SLOWEST = 0.6;
export function formRate(form: number): number {
  return FASTEST * (SLOWEST / FASTEST) ** (Math.max(0, Math.min(FORMS - 1, form)) / (FORMS - 1));
}
