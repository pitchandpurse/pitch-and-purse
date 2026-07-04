import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const TWITTERAPI_ENDPOINT = "https://api.twitterapi.io/twitter/tweet/advanced_search";

const DEFAULT_QUERIES = [
  "#PremierLeague lang:en -filter:replies -filter:retweets",
  "#UCL lang:en -filter:replies -filter:retweets",
  "#LaLiga lang:en -filter:replies -filter:retweets",
  "#Bundesliga lang:en -filter:replies -filter:retweets",
  "#SerieA lang:en -filter:replies -filter:retweets",
  "#Ligue1 lang:en -filter:replies -filter:retweets",
  "from:FabrizioRomano lang:en -filter:replies",
  "from:David_Ornstein lang:en -filter:replies",
  "(\"here we go\" OR \"medical booked\" OR \"personal terms\") lang:en -filter:replies -filter:retweets",
];

const TOPIC_MAP: Record<string, string> = {
  premierleague: "premier-league",
  epl: "premier-league",
  ucl: "champions-league",
  championsleague: "champions-league",
  uel: "europa-league",
  europaleague: "europa-league",
  uecl: "conference-league",
  laliga: "la-liga",
  bundesliga: "bundesliga",
  seriea: "serie-a",
  ligue1: "ligue-1",
};

// Canonical club name → list of aliases (all matched case-insensitively).
// Includes each canonical name as its own alias so the map is exhaustive.
const CLUB_ALIASES: Record<string, string[]> = {
  // Premier League
  "Arsenal":              ["Arsenal", "AFC", "Gunners"],
  "Manchester City":      ["Manchester City", "Man City", "MCFC"],
  "Manchester United":    ["Manchester United", "Man Utd", "Man United", "MUFC"],
  "Liverpool":            ["Liverpool", "LFC"],
  "Chelsea":              ["Chelsea", "CFC"],
  "Tottenham":            ["Tottenham", "Spurs", "THFC"],
  "Newcastle":            ["Newcastle United", "Newcastle", "NUFC"],
  "Aston Villa":          ["Aston Villa", "AVFC"],
  "Brighton":             ["Brighton & Hove Albion", "Brighton", "BHAFC"],
  "West Ham":             ["West Ham United", "West Ham", "WHUFC"],
  "Bournemouth":          ["AFC Bournemouth", "Bournemouth"],
  "Wolves":               ["Wolverhampton Wanderers", "Wolves", "WWFC"],
  "Burnley":              ["Burnley", "Burnley FC", "BFC"],
  "Sunderland":           ["Sunderland", "SAFC"],
  "Crystal Palace":       ["Crystal Palace", "CPFC", "Palace"],
  "Brentford":            ["Brentford", "BFC"],
  "Fulham":               ["Fulham", "FFC"],
  "Nottingham Forest":    ["Nottingham Forest", "Nott'm Forest", "NFFC", "Forest"],
  "Everton":              ["Everton", "EFC"],
  "Leeds United":         ["Leeds United", "Leeds", "LUFC"],

  // Serie A
  "Inter Milan":          ["Inter Milan", "Inter", "Internazionale", "Nerazzurri"],
  "AC Milan":             ["AC Milan", "Milan", "Rossoneri"],
  "Napoli":               ["Napoli", "SSC Napoli"],
  "AS Roma":              ["AS Roma", "Roma"],
  "Juventus":             ["Juventus", "Juve", "Bianconeri"],
  "Como":                 ["Como 1907", "Como"],
  "Atalanta":             ["Atalanta", "La Dea"],
  "Lazio":                ["Lazio", "SS Lazio"],
  "Bologna":              ["Bologna"],
  "Fiorentina":           ["Fiorentina", "Viola"],
  "Torino":               ["Torino", "Toro"],
  "Cremonese":            ["Cremonese"],
  "Hellas Verona":        ["Hellas Verona", "Verona"],
  "Pisa":                 ["Pisa", "Pisa SC"],
  "Udinese":              ["Udinese"],
  "Sassuolo":             ["Sassuolo"],
  "Cagliari":             ["Cagliari"],
  "Genoa":                ["Genoa"],
  "Lecce":                ["Lecce"],
  "Parma":                ["Parma"],

  // Bundesliga
  "Bayern Munich":        ["Bayern Munich", "Bayern München", "FC Bayern", "FCB"],
  "Borussia Dortmund":    ["Borussia Dortmund", "Dortmund", "BVB"],
  "RB Leipzig":           ["RB Leipzig", "Leipzig", "RBL"],
  "VfB Stuttgart":        ["VfB Stuttgart", "Stuttgart", "VfB"],
  "TSG 1899 Hoffenheim":  ["TSG 1899 Hoffenheim", "TSG Hoffenheim", "Hoffenheim"],
  "Bayer Leverkusen":     ["Bayer Leverkusen", "Leverkusen", "B04"],
  "SC Freiburg":          ["SC Freiburg", "Freiburg"],
  "Eintracht Frankfurt":  ["Eintracht Frankfurt", "Frankfurt", "SGE"],
  "VfL Wolfsburg":        ["VfL Wolfsburg", "Wolfsburg"],
  "1. FC Heidenheim":     ["1. FC Heidenheim", "Heidenheim", "FCH"],
  "FC St. Pauli":         ["FC St. Pauli", "St. Pauli", "St Pauli"],
  "Werder Bremen":        ["Werder Bremen", "Werder", "Bremen"],
  "Borussia Mönchengladbach": ["Borussia Mönchengladbach", "Mönchengladbach", "Gladbach", "BMG"],
  "Union Berlin":         ["Union Berlin", "1. FC Union Berlin"],
  "Mainz 05":             ["Mainz 05", "Mainz", "1. FSV Mainz 05"],
  "1. FC Köln":           ["1. FC Köln", "FC Köln", "Köln", "Cologne"],
  "FC Augsburg":          ["FC Augsburg", "Augsburg"],
  "Hamburger SV":         ["Hamburger SV", "HSV", "Hamburg"],

  // La Liga
  "Barcelona":            ["FC Barcelona", "Barcelona", "Barca", "Barça"],
  "Real Madrid":          ["Real Madrid", "Madrid", "RMCF"],
  "Villarreal":           ["Villarreal", "Yellow Submarine"],
  "Atletico Madrid":      ["Atlético Madrid", "Atletico Madrid", "Atleti", "Atlético"],
  "Real Betis":           ["Real Betis", "Betis"],
  "Celta Vigo":           ["Celta Vigo", "Celta de Vigo", "Celta"],
  "Real Sociedad":        ["Real Sociedad", "La Real"],
  "Getafe":               ["Getafe", "Getafe CF"],
  "Athletic Bilbao":      ["Athletic Bilbao", "Athletic Club", "Athletic"],
  "Sevilla":              ["Sevilla", "Sevilla FC"],
  "Valencia":             ["Valencia", "Valencia CF"],
  "Rayo Vallecano":       ["Rayo Vallecano", "Rayo"],
  "Espanyol":             ["Espanyol", "RCD Espanyol"],
  "Alavés":               ["Alavés", "Alaves", "Deportivo Alavés"],
  "Elche":                ["Elche", "Elche CF"],
  "Levante":              ["Levante", "Levante UD"],
  "Osasuna":              ["Osasuna", "CA Osasuna"],
  "Mallorca":             ["Mallorca", "RCD Mallorca"],
  "Girona":               ["Girona", "Girona FC"],
  "Oviedo":               ["Real Oviedo", "Oviedo"],

  // Ligue 1
  "Paris Saint-Germain":  ["Paris Saint-Germain", "PSG", "Paris SG"],
  "Lens":                 ["RC Lens", "Lens"],
  "Lille":                ["LOSC Lille", "Lille"],
  "Lyon":                 ["Olympique Lyonnais", "Lyon", "OL"],
  "Marseille":            ["Olympique de Marseille", "Marseille", "OM"],
  "Rennes":               ["Stade Rennais", "Rennes", "SRFC"],
  "Monaco":               ["AS Monaco", "Monaco", "ASM"],
  "Strasbourg":           ["Strasbourg", "RC Strasbourg"],
  "Nice":                 ["OGC Nice", "Nice"],
  "Nantes":               ["FC Nantes", "Nantes"],
  "Metz":                 ["FC Metz", "Metz"],
  "Lorient":              ["FC Lorient", "Lorient"],
  "Toulouse":             ["Toulouse FC", "Toulouse"],
  "Paris FC":             ["Paris FC"],
  "Brest":                ["Stade Brestois", "Brest"],
  "Angers":               ["Angers SCO", "Angers"],
  "Le Havre":             ["Le Havre AC", "Le Havre"],
  "Auxerre":              ["AJ Auxerre", "Auxerre"],
};

// Transfer-rumour keyword pre-filter. Matched against the tweet text
// case-insensitively; any hit sets is_transfer_rumour=true.
const TRANSFER_KEYWORDS = /\b(here we go|medical booked|personal terms|agreed personal|signs? for|joining|joined|joins|has signed|deal is done|deal agreed|deal close|verbal agreement|bid rejected|bid accepted|new bid|first offer|second offer|makes bid|opens? talks?|advanced talks?|final offer|close to signing|target|targeting|linked with|interested in|monitoring|scouting|on the verge|five-year deal|four-year deal|three-year deal|transfer fee|swap deal|loan move|loan deal|contract extension|renewal|will move|will join|to sign)\b/i;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

interface RawTweet {
  id: string;
  text: string;
  createdAt: string;
  author: { userName: string; id: string; profilePicture?: string };
  likeCount?: number;
  retweetCount?: number;
  replyCount?: number;
  extendedEntities?: { media?: Array<{ media_url_https: string; type: string }> };
}

function extractTopics(text: string): string[] {
  const raw = [...text.matchAll(/#(\w+)/g)].map((m) => m[1].toLowerCase());
  const mapped = raw.map((h) => TOPIC_MAP[h] ?? h);
  return [...new Set(mapped)];
}

// Word-boundary regex per alias so "Man Utd" matches but "manufacturer" doesn't.
// Aliases containing punctuation (dots, hyphens) get escaped.
const ALIAS_MATCHERS: Array<{ canonical: string; re: RegExp }> = Object.entries(CLUB_ALIASES)
  .flatMap(([canonical, aliases]) =>
    aliases.map((a) => ({
      canonical,
      re: new RegExp(`(?:^|[^A-Za-z0-9])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^A-Za-z0-9])`, "i"),
    }))
  );

function extractClubsMentioned(text: string): string[] {
  const hits = new Set<string>();
  for (const { canonical, re } of ALIAS_MATCHERS) {
    if (re.test(text)) hits.add(canonical);
  }
  return [...hits];
}

function isTransferRumour(text: string): boolean {
  return TRANSFER_KEYWORDS.test(text);
}

function normalize(t: RawTweet) {
  const media = (t.extendedEntities?.media ?? []).map((m) => ({
    url: m.media_url_https,
    type: m.type,
  }));
  const clubsMentioned = extractClubsMentioned(t.text);
  return {
    id: t.id,
    text: t.text,
    username: t.author.userName,
    user_id: t.author.id,
    avatar_url: t.author.profilePicture ?? null,
    created_at: new Date(t.createdAt).toISOString(),
    media_urls: media,
    engagement: {
      likes: t.likeCount ?? 0,
      retweets: t.retweetCount ?? 0,
      replies: t.replyCount ?? 0,
    },
    topics: extractTopics(t.text),
    clubs_mentioned: clubsMentioned,
    is_transfer_rumour: isTransferRumour(t.text) && clubsMentioned.length > 0,
  };
}

async function searchTwitter(query: string, apiKey: string): Promise<RawTweet[]> {
  const url = new URL(TWITTERAPI_ENDPOINT);
  url.searchParams.set("query", query);
  url.searchParams.set("queryType", "Latest");

  const res = await fetch(url.toString(), { headers: { "X-API-Key": apiKey } });

  if (res.status === 429) throw new Error(`rate_limited: ${query}`);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`twitterapi_${res.status}: ${body.slice(0, 200)}`);
  }

  const json = await res.json();
  return json?.tweets ?? [];
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const apiKey = Deno.env.get("TWITTER_API_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!apiKey || !supabaseUrl || !serviceKey) {
    return new Response(
      JSON.stringify({ ok: false, error: "missing_env_vars" }),
      { status: 500, headers: { ...CORS, "Content-Type": "application/json" } },
    );
  }

  let queries = DEFAULT_QUERIES;
  if (req.method === "POST") {
    try {
      const body = await req.json();
      if (Array.isArray(body?.queries) && body.queries.length > 0) queries = body.queries;
    } catch { /* no body, use defaults */ }
  }

  const supabase = createClient(supabaseUrl, serviceKey);
  const seen = new Map<string, ReturnType<typeof normalize>>();
  const errors: string[] = [];

  for (const q of queries) {
    try {
      const tweets = await searchTwitter(q, apiKey);
      for (const t of tweets) seen.set(t.id, normalize(t));
    } catch (e) {
      errors.push(String((e as Error).message));
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  const rows = [...seen.values()];
  let upserted = 0;
  if (rows.length > 0) {
    const { error, count } = await supabase
      .from("x_football_posts")
      .upsert(rows, { onConflict: "id", count: "exact" });
    if (error) errors.push(`db_upsert: ${error.message}`);
    else upserted = count ?? rows.length;
  }

  return new Response(
    JSON.stringify({
      ok: errors.length === 0,
      fetched: rows.length,
      upserted,
      queries: queries.length,
      errors,
    }),
    { headers: { ...CORS, "Content-Type": "application/json" } },
  );
});
