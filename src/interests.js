// The fixed list of interests people pick from (3 to 7), and the
// conversation starters each one suggests after a match.

export const MIN_INTERESTS = 3;
export const MAX_INTERESTS = 7;

export const INTEREST_GROUPS = [
  { name: "Music", items: ["Afrobeats", "Amapiano", "Hip hop", "Jazz", "Gospel", "Dancehall"] },
  { name: "Sports", items: ["Football", "Basketball", "Rugby", "F1", "Running"] },
  { name: "Food & drink", items: ["Rolex & street food", "Cocktails", "Coffee", "Cooking", "Trying new restaurants"] },
  { name: "Going out", items: ["Dancing", "Live music", "Karaoke", "Comedy nights", "Board games"] },
  { name: "Talk about", items: ["Tech & startups", "Fashion", "Travel", "Movies & series", "Books", "Fitness", "Art & design", "Faith", "Business"] },
];

export const ALL_INTERESTS = INTEREST_GROUPS.flatMap((g) => g.items);

const STARTERS = {
  "Afrobeats": "Ask which Afrobeats song would get them on the dance floor right now.",
  "Amapiano": "Ask who their favourite amapiano DJ is at the moment.",
  "Hip hop": "Ask which album they'd play on a long drive.",
  "Jazz": "Ask where they go for live jazz in town.",
  "Gospel": "Ask which song lifts them up on a bad day.",
  "Dancehall": "Ask for the dancehall track that never misses.",
  "Football": "Ask who they think wins the next big match, and why they're wrong.",
  "Basketball": "Ask who the best player in the world is right now.",
  "Rugby": "Ask if they play or just watch.",
  "F1": "Ask which driver they back this season.",
  "Running": "Ask about the furthest they've ever run.",
  "Rolex & street food": "Ask where to find the best rolex in the city.",
  "Cocktails": "Ask what they'd order if you were buying.",
  "Coffee": "Ask for their go-to coffee spot.",
  "Cooking": "Ask what dish they cook to impress.",
  "Trying new restaurants": "Ask for the best place they've eaten this month.",
  "Dancing": "Ask if they'll show you a move later.",
  "Live music": "Ask about the best gig they've ever been to.",
  "Karaoke": "Ask for their karaoke song, then hold them to it.",
  "Comedy nights": "Ask who's the funniest comedian they've seen live.",
  "Board games": "Ask which game they always win.",
  "Tech & startups": "Ask what they're building or working on these days.",
  "Fashion": "Ask where they found what they're wearing tonight.",
  "Travel": "Ask about the best place they've been this year.",
  "Movies & series": "Ask what they're watching right now.",
  "Books": "Ask for a book they'd recommend to anyone.",
  "Fitness": "Ask about their workout routine, if they dare.",
  "Art & design": "Ask about an artist they love.",
  "Faith": "Ask what keeps them grounded.",
  "Business": "Ask about the best business idea they've heard lately.",
};

// Shared interests first, then up to one of theirs, at most 3 starters.
export function startersFor(mine = [], theirs = []) {
  const shared = theirs.filter((i) => mine.includes(i));
  const other = theirs.filter((i) => !mine.includes(i));
  const out = shared.map((i) => ({ interest: i, shared: true, text: STARTERS[i] || `Ask what they love about ${i}.` }));
  for (const i of other) {
    if (out.length >= 3) break;
    out.push({ interest: i, shared: false, text: STARTERS[i] || `Ask what they love about ${i}.` });
  }
  if (!out.length) out.push({ interest: null, shared: false, text: "Ask how their night is going so far." });
  return out.slice(0, 3);
}

export function sharedInterests(mine = [], theirs = []) {
  return theirs.filter((i) => mine.includes(i));
}
