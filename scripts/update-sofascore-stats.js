const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const OUT_FILE = path.join(ROOT, "data", "stats.json");
const CONFIG_FILE = path.join(ROOT, "data", "sofascore-config.json");
const BASE_URL = "https://www.sofascore.com/api/v1";

const config = fs.existsSync(CONFIG_FILE)
  ? JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"))
  : {};

const TEAM_QUERY = process.env.SOFASCORE_TEAM_QUERY || config.teamQuery || "Alianza Lima";
const TEAM_ID = process.env.SOFASCORE_TEAM_ID || config.teamId;
const TOURNAMENT_ID = process.env.SOFASCORE_TOURNAMENT_ID || config.tournamentId;
const SEASON_ID = process.env.SOFASCORE_SEASON_ID || config.seasonId;
const SEASON_YEAR = Number(process.env.SOFASCORE_SEASON_YEAR || config.seasonYear || new Date().getFullYear());

async function api(endpoint) {
  const response = await fetch(`${BASE_URL}${endpoint}`, {
    headers: {
      "accept": "application/json",
      "accept-language": "es-ES,es;q=0.9,en;q=0.8",
      "origin": "https://www.sofascore.com",
      "referer": "https://www.sofascore.com/",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
    }
  });

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText} en ${endpoint}`);
  }

  return response.json();
}

function walk(value, predicate, found = []) {
  if (!value || typeof value !== "object") return found;
  if (predicate(value)) found.push(value);
  for (const child of Object.values(value)) {
    if (Array.isArray(child)) child.forEach(item => walk(item, predicate, found));
    else if (child && typeof child === "object") walk(child, predicate, found);
  }
  return found;
}

async function discoverTeamId() {
  if (TEAM_ID) return Number(TEAM_ID);
  const search = await api(`/search/all?q=${encodeURIComponent(TEAM_QUERY)}&page=0`);
  const teams = walk(search, item => {
    const entity = item.entity || item;
    return entity?.type === "team" && /alianza lima/i.test(entity?.name || "");
  });
  const team = teams.map(item => item.entity || item).find(item => item.id);
  if (!team) throw new Error("No se encontró el team id de Alianza Lima en SofaScore.");
  return team.id;
}

async function discoverTournamentAndSeason(teamId) {
  if (TOURNAMENT_ID && SEASON_ID) {
    return { tournamentId: Number(TOURNAMENT_ID), seasonId: Number(SEASON_ID) };
  }

  let tournamentId = TOURNAMENT_ID ? Number(TOURNAMENT_ID) : null;
  if (!tournamentId) {
    const tournaments = await api(`/team/${teamId}/unique-tournaments`);
    const candidates = walk(tournaments, item => item?.id && /liga 1|primera/i.test(item?.name || ""));
    const tournament = candidates.find(item => item.id);
    if (!tournament) throw new Error("No se encontró Liga 1 entre torneos de Alianza Lima.");
    tournamentId = tournament.id;
  }

  if (SEASON_ID) {
    return { tournamentId, seasonId: Number(SEASON_ID) };
  }

  const seasonsPayload = await api(`/unique-tournament/${tournamentId}/seasons`);
  const seasons = walk(seasonsPayload, item => item?.id && (item?.year || item?.name));
  const season =
    seasons.find(item => String(item.year || item.name).includes(String(SEASON_YEAR))) ||
    seasons[0];

  if (!season) throw new Error("No se encontró season id para Liga 1.");
  return { tournamentId, seasonId: season.id };
}

async function fetchStandings(tournamentId, seasonId) {
  const payload = await api(`/unique-tournament/${tournamentId}/season/${seasonId}/standings/total`);
  const rows = walk(payload, item => item?.team?.name && Number.isFinite(item?.position));

  return rows.slice(0, 12).map(row => ({
    position: row.position,
    team: row.team.name,
    played: row.matches ?? row.played ?? 0,
    wins: row.wins ?? 0,
    draws: row.draws ?? 0,
    losses: row.losses ?? 0,
    goalDifference: row.scoreDiffFormatted || row.goalDifference || row.scoresFor - row.scoresAgainst || 0,
    points: row.points ?? 0
  }));
}

function normalizePlayer(raw) {
  const player = raw.player || raw;
  const stats = raw.statistics || raw.stats || raw;
  const goals = stats.goals ?? stats.goal ?? 0;
  const assists = stats.assists ?? stats.assist ?? 0;

  return {
    player: player.name || raw.name || "Sin nombre",
    position: player.position || raw.position || "",
    goals,
    assists,
    goalAssist: goals + assists,
    chancesCreated: stats.keyPasses ?? stats.chancesCreated ?? stats.totalPassesToFinalThird ?? 0,
    bigChancesCreated: stats.bigChancesCreated ?? 0,
    minutes: stats.minutesPlayed ?? stats.minutes ?? 0
  };
}

async function fetchTeamPlayers(teamId, tournamentId, seasonId) {
  const candidates = [
    `/team/${teamId}/unique-tournament/${tournamentId}/season/${seasonId}/statistics/overall`,
    `/team/${teamId}/unique-tournament/${tournamentId}/season/${seasonId}/statistics`,
    `/team/${teamId}/unique-tournament/${tournamentId}/season/${seasonId}/player-statistics/overall`
  ];

  for (const endpoint of candidates) {
    try {
      const payload = await api(endpoint);
      const rows = walk(payload, item => item?.player?.name || (item?.name && item?.statistics));
      if (rows.length) return rows.map(normalizePlayer);
    } catch (error) {
      // SofaScore endpoints move occasionally. Try the next known shape.
    }
  }

  throw new Error("No se encontraron estadísticas de jugadores en los endpoints probados.");
}

function topBy(players, key, limit = 5) {
  return [...players]
    .sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0))
    .slice(0, limit);
}

async function main() {
  const teamId = await discoverTeamId();
  const { tournamentId, seasonId } = await discoverTournamentAndSeason(teamId);
  const [standings, players] = await Promise.all([
    fetchStandings(tournamentId, seasonId),
    fetchTeamPlayers(teamId, tournamentId, seasonId)
  ]);

  const stats = {
    source: "sofascore",
    updatedAt: new Date().toISOString(),
    sofaScore: { teamId, tournamentId, seasonId },
    standings,
    topScorers: topBy(players, "goals").map(player => ({
      player: player.player,
      position: player.position,
      goals: player.goals
    })),
    rankings: {
      goles: topBy(players, "goals"),
      asistencias: topBy(players, "assists"),
      ga: topBy(players, "goalAssist"),
      chances: topBy(players, "chancesCreated")
    }
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(stats, null, 2)}\n`, "utf8");
  console.log(`Estadísticas actualizadas en ${path.relative(ROOT, OUT_FILE)}`);
  console.log(`SofaScore: team=${teamId}, tournament=${tournamentId}, season=${seasonId}`);
}

main().catch(error => {
  console.error("No se pudo actualizar desde SofaScore.");
  console.error(error.message);
  console.error("Puedes fijar IDs en data/sofascore-config.json o con SOFASCORE_TEAM_ID, SOFASCORE_TOURNAMENT_ID y SOFASCORE_SEASON_ID.");
  process.exit(1);
});
