import { designKey } from "./parse-title";

/**
 * Licensed brands (CLAUDE.md rule 5.6): designs matching these are imported hidden.
 * Matching uses designKey(), so "Spider-Man", "spiderman" and "SPIDER MAN" all hit.
 */
const BRANDS = [
  "NBA",
  "Batman",
  "Spiderman",
  "Spider-Man",
  "Superman",
  "Harley-Davidson",
  "Harley Davidson",
  "Rolling Stones",
  "Marvel",
  "DC Comics",
  "Disney",
  "Star Wars",
];

// All 30 NBA teams, by nickname (and the city-less names people search for).
const NBA_TEAMS = [
  "Hawks",
  "Celtics",
  "Nets",
  "Hornets",
  "Bulls",
  "Cavaliers",
  "Mavericks",
  "Nuggets",
  "Pistons",
  "Warriors",
  "Rockets",
  "Pacers",
  "Clippers",
  "Lakers",
  "Grizzlies",
  "Heat",
  "Bucks",
  "Timberwolves",
  "Pelicans",
  "Knicks",
  "Thunder",
  "Magic",
  "76ers",
  "Sixers",
  "Suns",
  "Trail Blazers",
  "Blazers",
  "Kings",
  "Spurs",
  "Raptors",
  "Jazz",
  "Wizards",
];

// Team nicknames that are also ordinary words only count next to a city or "NBA".
const AMBIGUOUS = new Set(["Heat", "Magic", "Thunder", "Kings", "Jazz", "Suns", "Nets", "Bucks", "Spurs"]);
const NBA_CITIES = [
  "Atlanta",
  "Boston",
  "Brooklyn",
  "Charlotte",
  "Chicago",
  "Cleveland",
  "Dallas",
  "Denver",
  "Detroit",
  "Golden State",
  "Houston",
  "Indiana",
  "Los Angeles",
  "LA",
  "Memphis",
  "Miami",
  "Milwaukee",
  "Minnesota",
  "New Orleans",
  "New York",
  "Oklahoma City",
  "Orlando",
  "Philadelphia",
  "Phoenix",
  "Portland",
  "Sacramento",
  "San Antonio",
  "Toronto",
  "Utah",
  "Washington",
];

export interface LicensingResult {
  hidden: boolean;
  /** The brand that matched, for the report. */
  reason?: string;
}

/** Check a design's title, tags and category names for licensed brands. */
export function checkLicensing(
  texts: readonly string[],
  extraKeywords: readonly string[] = [],
): LicensingResult {
  const words = texts.map((t) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `);
  const keys = texts.map(designKey);
  const hasKey = (term: string) => keys.some((k) => k.includes(designKey(term)));
  const hasWord = (term: string) => {
    const w = ` ${term
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()} `;
    return words.some((t) => t.includes(w));
  };

  for (const brand of [...BRANDS, ...extraKeywords]) {
    // Short brands (NBA, DC) must be whole words; longer ones can match inside joined text.
    if (brand.length <= 4 ? hasWord(brand) : hasKey(brand)) return { hidden: true, reason: brand };
  }
  for (const team of NBA_TEAMS) {
    if (!hasWord(team)) continue;
    if (!AMBIGUOUS.has(team)) return { hidden: true, reason: `NBA: ${team}` };
    const city = NBA_CITIES.find((c) => hasWord(`${c} ${team}`));
    if (city) return { hidden: true, reason: `NBA: ${city} ${team}` };
  }
  return { hidden: false };
}
