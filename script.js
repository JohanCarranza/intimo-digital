/* Íntimo Digital · temporada 2027
   App de una sola página con rutas por hash.
   Datos: data/season.json, data/news.json, data/squad.json, data/players.json,
          data/stats.json (lo escribe scripts/update-sofascore-stats.js),
          data/excel-current.json (lo escribe scripts/sync-excel-stats.py). */

"use strict";

const TEAM = "Alianza Lima";
const app = document.getElementById("app");
const state = { season: null, current: "2027", news: [], players: [], squad: {}, stats: null, statsYear: null, perf: null };

const CRESTS = {
    "Alianza Lima": "images/opt/crest-alianza-lima.png",
    "2 de Mayo": "images/opt/crest-2-de-mayo.png",
    "Los Chankas": "images/opt/crest-los-chankas.png",
    "Cienciano": "images/opt/crest-cienciano.png",
    "Universitario": "images/opt/crest-universitario.png",
    "FBC Melgar": "images/opt/crest-fbc-melgar.png"
};
const POSITION = { arquero: "Portero", defensa: "Defensa", mediocampista: "Mediocampista", delantero: "Delantero" };
const FORM = { W: ["G", "Ganó"], D: ["E", "Empató"], L: ["P", "Perdió"] };

/* ---------- utilidades ---------- */

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const slugify = t => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const initials = n => n.replace(/'/g, "").split(/\s+/).filter(Boolean).map(p => p[0]).join("").slice(0, 2).toUpperCase();
const known = v => v !== undefined && v !== null && v !== "" && v !== "s/d" && v !== "Por completar";
const show = v => (known(v) ? esc(v) : '<span class="na">Por completar</span>');
const fmtDate = iso => {
    const d = new Date(iso);
    return iso && !isNaN(d) ? d.toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" }) : "";
};
const arrow = '<svg class="arr" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"/></svg>';

async function getJson(url) {
    try {
        const res = await fetch(url, { cache: "no-cache" });
        if (!res.ok) return null;
        return JSON.parse((await res.text()).replace(/^﻿/, ""));
    } catch (e) {
        return null;
    }
}

function crest(team) {
    const src = CRESTS[team];
    return src
        ? `<span class="crest"><img src="${src}" alt="" width="24" height="24" loading="lazy" decoding="async"></span>`
        : `<span class="crest crest-txt" aria-hidden="true">${esc(initials(team))}</span>`;
}

const findPlayer = name => state.players.find(p => p.name === name) || null;

// Fotos recortadas (WebP con fondo transparente): llevan el fondo de marca "Alianza Lima".
const isCutout = p => /\.webp$/i.test(p?.photo || "");
const CUT_BG = `<span class="cut-bg" aria-hidden="true"><span>ALIANZA</span><span>LIMA</span><span>ALIANZA</span><span>LIMA</span><span>ALIANZA</span></span>`;

function face(p, cls = "face") {
    return p?.photo
        ? `<span class="${cls}${isCutout(p) ? " cutout" : ""}"><img src="${esc(p.photo)}" alt="" loading="lazy" decoding="async" width="48" height="48"></span>`
        : `<span class="${cls} face-txt" aria-hidden="true">${esc(initials(p?.name || "?"))}</span>`;
}

function personLink(name, sub = "") {
    const p = findPlayer(name);
    const inner = `${face(p || { name })}<span class="who"><strong>${esc(name)}</strong>${sub ? `<small>${esc(sub)}</small>` : ""}</span>`;
    return p ? `<a class="person" href="#/jugador/${p.slug}">${inner}</a>` : `<span class="person">${inner}</span>`;
}

/* ---------- datos ---------- */

async function loadData() {
    const [season, news, squad, bios, stats, excel] = await Promise.all([
        getJson("data/season.json"),
        getJson("data/news.json"),
        getJson("data/squad.json"),
        getJson("data/players.json"),
        getJson("data/stats.json"),
        getJson("data/excel-current.json")
    ]);

    state.season = season || { current: "2027", seasons: {} };
    state.current = String(state.season.current || "2027");
    state.news = news?.articles || [];
    state.squad = squad || {};

    const bioMap = bios?.players || {};
    state.players = (squad?.groups || []).flatMap(g => g.players.map(p => ({
        ...p,
        slug: slugify(p.name),
        group: g.id,
        groupLabel: g.label,
        position: POSITION[g.id] || g.label,
        bio: bioMap[p.name] || {}
    })));

    // Gana el dato más reciente: el Excel solo reemplaza los rankings si es más nuevo que stats.json.
    const base = stats || {};
    const statsDate = Date.parse(base.updatedAt) || 0;
    const excelNewer = excel && (Date.parse(excel.updatedAt) || 0) > statsDate;
    if (excelNewer) {
        base.rankings = { ...(base.rankings || {}), ...(excel.rankings || {}) };
        base.topScorers = excel.topScorers || base.topScorers;
        base.updatedAt = excel.updatedAt;
    }
    state.stats = base;
    // El año de stats.json se lee de sus propias tablas: cuando el script empiece a bajar 2027, la web lo toma sola.
    const compText = Object.values(base.tables || {}).map(t => `${t.competition || ""} ${t.title || ""}`).join(" ");
    state.statsYear = (compText.match(/20\d\d/g) || []).sort().pop() || null;
    state.perf = buildPerformance(base, excelNewer ? excel.teamPerformance : null);

    const src = document.getElementById("footer-src");
    if (src && base.source) src.textContent = `Datos ${state.statsYear || ""}: ${base.source}${base.updatedAt ? `, actualizados el ${fmtDate(base.updatedAt)}` : ""}.`;
}

const currentHasStats = () => state.statsYear === state.current;
const seasonInfo = y => state.season?.seasons?.[y] || { label: `Temporada ${y}` };

function buildPerformance(stats, excelPerf) {
    if (excelPerf?.total) return excelPerf;
    const perf = {};
    const liga = stats?.tables?.acumulada?.rows?.find(r => r.team === TEAM);
    if (liga) {
        const [gf, gc] = String(liga.goals || "0:0").split(":").map(Number);
        perf["Liga 1 · fase regular"] = { played: liga.played, wins: liga.wins, draws: liga.draws, losses: liga.losses, goalsFor: gf, goalsAgainst: gc };
    }
    const tally = list => list.reduce((acc, m) => {
        const home = m.homeTeam === TEAM;
        const gf = Number(home ? m.homeScore : m.awayScore), gc = Number(home ? m.awayScore : m.homeScore);
        acc.played++; acc.goalsFor += gf; acc.goalsAgainst += gc;
        if (gf > gc) acc.wins++; else if (gf === gc) acc.draws++; else acc.losses++;
        return acc;
    }, { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
    if (stats?.final?.matches?.length) perf["Final"] = tally(stats.final.matches);
    const matches = stats?.tables?.libertadores?.matches || [];
    if (matches.length) {
        const lib = { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 };
        matches.forEach(m => {
            const home = m.homeTeam === TEAM;
            const gf = Number(home ? m.homeScore : m.awayScore);
            const gc = Number(home ? m.awayScore : m.homeScore);
            lib.played++; lib.goalsFor += gf; lib.goalsAgainst += gc;
            if (gf > gc) lib.wins++; else if (gf === gc) lib.draws++; else lib.losses++;
        });
        perf["Libertadores"] = lib;
    }
    const parts = Object.values(perf);
    if (parts.length) {
        perf.total = parts.reduce((acc, p) => {
            Object.keys(acc).forEach(k => (acc[k] += Number(p[k] || 0)));
            return acc;
        }, { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
    }
    return perf;
}

const teamRow = key => state.stats?.tables?.[key]?.rows?.find(r => r.team === TEAM) || null;

function matchResult(m) {
    const home = m.homeTeam === TEAM;
    const gf = Number(home ? m.homeScore : m.awayScore);
    const gc = Number(home ? m.awayScore : m.homeScore);
    return gf > gc ? "W" : gf === gc ? "D" : "L";
}

function playerStats(name) {
    const r = state.stats?.rankings || {};
    const pick = (list, key) => (r[list] || []).find(x => x.player === name)?.[key];
    return {
        goals: pick("goles", "goals") ?? pick("ga", "goals"),
        assists: pick("asistencias", "assists") ?? pick("ga", "assists"),
        rating: pick("rating", "rating")
    };
}

/* ---------- piezas ---------- */

const formChips = list => `<span class="form" aria-label="Últimos partidos">${(list || [])
    .map(r => `<span class="f f-${r}" title="${FORM[r]?.[1] || r}">${FORM[r]?.[0] || r}</span>`).join("")}</span>`;

const head = (title, link = "", linkText = "", sub = "") => `
    <div class="sec-head">
        <div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>
        ${link ? `<a class="more" href="${link}">${linkText}${arrow}</a>` : ""}
    </div>`;

// Arte vertical de Instagram (3:4) cuando existe; si no, la foto horizontal.
const hasV = a => !!a?.imageVertical;

function newsCard(a) {
    return `
    <article class="card${hasV(a) ? " card-v" : ""}">
        <a class="card-link" href="#/noticia/${a.slug}">
            <span class="ph${hasV(a) ? " ph-v" : ""}">${hasV(a)
                ? `<img src="${esc(a.imageVerticalSmall || a.imageVertical)}" alt="" loading="lazy" decoding="async" width="480" height="640">`
                : `<img src="${esc(a.imageSmall || a.image)}" alt="" loading="lazy" decoding="async" width="480" height="360" style="object-position:${esc(a.focus || "50% 30%")}">`}</span>
            <span class="meta"><span class="cat">${esc(a.category)}</span>${a.season ? `<span>${esc(a.season)}</span>` : ""}</span>
            <h3>${esc(a.title)}</h3>
            <p>${esc(a.summary)}</p>
        </a>
    </article>`;
}

// Nota principal del listado: foto grande a la izquierda y texto a la derecha.
function newsLead(a) {
    return `
    <article class="card news-lead${hasV(a) ? " news-lead-v" : ""}">
        <a class="card-link" href="#/noticia/${a.slug}">
            <span class="ph${hasV(a) ? " ph-v" : ""}">${hasV(a)
                ? `<img src="${esc(a.imageVertical)}" alt="" decoding="async" width="900" height="1200">`
                : `<img src="${esc(a.image)}" alt="" decoding="async" width="1280" height="800" style="object-position:${esc(a.focus || "50% 30%")}">`}</span>
            <span class="news-lead-tx">
                <span class="meta"><span class="cat">${esc(a.category)}</span>${a.date ? `<span>${esc(a.date)}</span>` : ""}</span>
                <h2>${esc(a.title)}</h2>
                <p>${esc(a.summary)}</p>
                <span class="read-more">Leer la nota<svg class="arr" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"/></svg></span>
            </span>
        </a>
    </article>`;
}

function playerCard(p) {
    return `
    <a class="pc" href="#/jugador/${p.slug}">
        <span class="pc-ph ${p.photo ? "" : "pc-none"}${isCutout(p) ? " cutout" : ""}">
            ${p.photo ? `${isCutout(p) ? CUT_BG : ""}<img src="${esc(p.photo)}" alt="" loading="lazy" decoding="async" width="640" height="800">`
                      : `<span class="pc-big" aria-hidden="true">${p.number ?? esc(initials(p.name))}</span>`}
        </span>
        <span class="pc-tx">
            <span class="pc-num">${p.number ?? "Sin número"}</span>
            <strong>${esc(p.name)}</strong>
            <small>${esc(p.position)}</small>
        </span>
    </a>`;
}

function matchRow(m) {
    const res = matchResult(m);
    return `
    <li class="match">
        <div class="match-meta"><span>${esc(m.label)}</span><span>${esc(m.date)}</span></div>
        <div class="match-line">
            <span class="side">${crest(m.homeTeam)}<span>${esc(m.homeTeam)}</span></span>
            <strong class="score">${esc(m.homeScore)}<i>–</i>${esc(m.awayScore)}</strong>
            <span class="side away"><span>${esc(m.awayTeam)}</span>${crest(m.awayTeam)}</span>
        </div>
        <span class="res f-${res}">${FORM[res][1]}</span>
    </li>`;
}

function leaderList(rows, key, limit = 5, unit = "", invert = false) {
    const items = (rows || []).filter(r => known(r[key])).slice(0, limit);
    if (!items.length) return `<p class="muted">Sin datos todavía.</p>`;
    const nums = items.map(x => parseFloat(x[key]) || 0);
    const max = Math.max(...nums) || 1, min = Math.min(...nums) || 1;
    const pct = v => (invert ? min / (v || 1) : v / max) * 100;
    return `<ol class="leaders">${items.map((r, i) => `
        <li style="--w:${pct(parseFloat(r[key]) || 0).toFixed(1)}%"><span class="rank">${i + 1}</span>${personLink(r.player, findPlayer(r.player)?.position || r.position)}<strong class="val">${esc(r[key])}${unit ? `<small>${esc(unit)}</small>` : ""}</strong><span class="lead-bar" aria-hidden="true"></span></li>`).join("")}</ol>`;
}

/* ---------- vistas ---------- */

function viewHome() {
    const y = state.current;
    const info = seasonInfo(y);
    const lead = state.news.find(a => a.destacada) || state.news[0];
    const rest = state.news.filter(a => a !== lead).slice(0, 3);
    const featured = ["Guillermo Viscarra", "Renzo Garcés", "Jairo Vélez", "Eryc Castillo"].map(findPlayer).filter(Boolean);
    const cur = currentHasStats() ? teamRow("acumulada") : null;
    const archive = state.statsYear && state.statsYear !== y ? state.statsYear : null;
    const comps = info.competitions || [];

    return `
    <section class="hero wrap" data-enter>
        <div class="hero-tx">
            <p class="eyebrow"><span class="dot" aria-hidden="true"></span>${esc(state.season.phase || "Temporada")} ${esc(y)}</p>
            <h1><span class="ln">Alianza Lima,</span> <span class="ln">de cerca.</span> <span class="ln">Temporada ${esc(y)}.</span></h1>
            <p class="lede">Plantel, tabla y noticias del club en un solo lugar y sin ruido. Lo hacemos hinchas, para hinchas.</p>
            <div class="actions">
                <a class="btn btn-main" href="#/plantel">Ver el plantel ${esc(y)}</a>
                <a class="btn btn-line" href="#/noticias">Leer las noticias</a>
            </div>
            <dl class="facts">
                <div><dt>Jugadores en el plantel</dt><dd>${state.players.length}</dd></div>
                ${cur ? `<div><dt>Puesto en ${esc(comps[0]?.name || "Liga 1")}</dt><dd>${esc(cur.position)}.º</dd></div>` : ""}
                <div><dt>${esc(comps[0]?.name || `Liga 1 ${y}`)}</dt><dd class="dd-sm">${esc(comps[0]?.status || "Por iniciar")}</dd></div>
            </dl>
        </div>
        ${lead ? `
        <article class="hero-news${hasV(lead) ? " hero-news-v" : ""}">
            <a href="#/noticia/${lead.slug}">
                <span class="ph ph-hero${hasV(lead) ? " ph-v" : ""}">${hasV(lead)
                    ? `<img src="${esc(lead.imageVertical)}" alt="" fetchpriority="high" decoding="async" width="900" height="1200">`
                    : `<img src="${esc(lead.image)}" alt="" fetchpriority="high" decoding="async" width="960" height="720" style="object-position:${esc(lead.focus || "50% 30%")}">`}</span>
                <span class="hero-news-tx">
                    <span class="meta"><span class="cat">${esc(lead.category)}</span><span>Última nota</span></span>
                    <h2>${esc(lead.title)}</h2>
                    ${hasV(lead) ? `<span class="hero-news-sum">${esc(lead.summary)}</span><span class="read-more">Leer la nota<svg class="arr" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"/></svg></span>` : ""}
                </span>
            </a>
        </article>` : `
        <aside class="hero-season" aria-label="Temporada ${esc(y)}">
            <span class="hero-year" aria-hidden="true">${esc(y)}</span>
            <div>
                <p class="kicker">Noticias</p>
                <h2>La primera nota de la temporada llega pronto</h2>
                <p class="muted">Aquí vas a encontrar lo último del club apenas lo publiquemos.</p>
            </div>
        </aside>`}
    </section>

    ${rest.length ? `
    <section class="band wrap">
        ${head("Lo último del club", "#/noticias", "Todas las noticias")}
        <div class="grid-3">${rest.map(newsCard).join("")}</div>
    </section>` : ""}

    <section class="band band-soft">
        <div class="wrap split">
            <div>
                ${head(`Plantel ${esc(y)}`, "#/plantel", "Ver los " + state.players.length, esc(state.squad.note || ""))}
                <div class="grid-4">${featured.map(playerCard).join("")}</div>
            </div>
            <aside class="note-card">
                <p class="kicker">${esc(comps[0]?.name || `Liga 1 ${y}`)}</p>
                <h3>${currentHasStats() ? "La tabla ya está en marcha" : "La tabla se abre con la primera fecha"}</h3>
                ${cur ? `
                <p>Alianza va ${esc(cur.position)}.º con ${esc(cur.points)} puntos en ${esc(cur.played)} partidos.</p>
                ${formChips(cur.last5)}` : `
                <ul class="comp-list">${comps.map(c => `<li><strong>${esc(c.name)}</strong><span>${esc(c.status)}</span></li>`).join("")}</ul>`}
                <a class="more" href="#/estadisticas">${cur ? "Ver la tabla" : "Ir a estadísticas"}${arrow}</a>
                ${archive && !cur ? `<a class="small" href="#/estadisticas?s=${esc(archive)}">Archivo ${esc(archive)}</a>` : ""}
            </aside>
        </div>
    </section>`;
}

function viewNewsList(params) {
    const cats = [...new Set(state.news.map(a => a.category))];
    const active = params.get("cat");
    const list = active ? state.news.filter(a => a.category === active) : state.news;
    return `
    <div class="wrap page">
        <header class="page-head"><h1>Noticias</h1><p>Mercado, partidos y lo que pasa en Matute.</p></header>
        ${cats.length > 1 ? `<div class="seg" role="group" aria-label="Filtrar por tema">
            <a class="${!active ? "on" : ""}" href="#/noticias" ${!active ? 'aria-current="true"' : ""}>Todas</a>
            ${cats.map(c => `<a class="${active === c ? "on" : ""}" href="#/noticias?cat=${encodeURIComponent(c)}" ${active === c ? 'aria-current="true"' : ""}>${esc(c)}</a>`).join("")}
        </div>` : ""}
        ${list.length ? `${newsLead(list[0])}${list.length > 1 ? `<div class="grid-3 news-rest">${list.slice(1).map(newsCard).join("")}</div>` : ""}` : `<div class="empty-season"><p class="kicker">Temporada ${esc(state.current)}</p><h2>Todavía no hay noticias publicadas</h2><p>La primera nota de la temporada aparece aquí apenas salga.</p><a class="btn btn-main" href="#/plantel">Ver el plantel ${esc(state.current)}</a></div>`}
    </div>`;
}

function renderBlock(b) {
    if (typeof b === "string") return `<p>${esc(b)}</p>`;
    if (b?.h) return `<h2>${esc(b.h)}</h2>`;
    if (Array.isArray(b?.list)) return `<ul>${b.list.map(i => `<li>${esc(i)}</li>`).join("")}</ul>`;
    if (b?.lead) return `<p><strong>${esc(b.lead)}</strong> ${esc(b.text || "")}</p>`;
    if (Array.isArray(b?.stats)) return statTiles(b);
    if (b?.bars) return barChart(b.bars);
    if (Array.isArray(b?.timeline)) return timeline(b);
    if (b?.pitch) return pitch(b.pitch);
    return "";
}

/* ---------- gráficos dentro de las noticias (HTML y CSS, sin librerías) ---------- */

function statTiles(b) {
    return `
    <figure class="viz viz-stats">
        ${b.title ? `<figcaption class="viz-title">${esc(b.title)}</figcaption>` : ""}
        <dl data-n="${b.stats.length}" style="--cols:${b.stats.length <= 4 ? b.stats.length : b.stats.length % 3 === 0 ? 3 : 4}">${b.stats.map(s => `<div><dt>${esc(s.l)}</dt><dd>${esc(s.v)}</dd></div>`).join("")}</dl>
    </figure>`;
}

function barChart(c) {
    const max = Math.max(...c.items.map(i => Number(i.value) || 0), Number(c.max) || 0) || 1;
    return `
    <figure class="viz viz-bars">
        <figcaption class="viz-title">${esc(c.title)}${c.total ? `<span>${esc(c.total)}</span>` : ""}</figcaption>
        <ul>${c.items.map(i => `
            <li${i.muted ? ' class="muted-bar"' : ""}>
                <span class="bar-label">${esc(i.label)}${i.sub ? `<small>${esc(i.sub)}</small>` : ""}</span>
                <span class="bar-track"><span class="bar-fill" style="--w:${((Number(i.value) || 0) / max * 100).toFixed(1)}%"></span></span>
                <span class="bar-val">${esc(i.value)}${c.unit ? `<small>${esc(c.unit)}</small>` : ""}</span>
            </li>`).join("")}
        </ul>
    </figure>`;
}

function timeline(b) {
    return `
    <figure class="viz viz-timeline">
        ${b.title ? `<figcaption class="viz-title">${esc(b.title)}</figcaption>` : ""}
        <ol>${b.timeline.map(e => `
            <li class="tl-${esc(e.tone || "news")}">
                <span class="tl-date">${esc(e.date)}</span>
                <div class="tl-body">
                    <strong>${esc(e.title)}</strong>
                    ${e.text ? `<p>${esc(e.text)}</p>` : ""}
                    ${e.chips ? `<span class="tl-chips">${e.chips.map(c => `<span>${esc(c)}</span>`).join("")}</span>` : ""}
                </div>
            </li>`).join("")}
        </ol>
    </figure>`;
}

// Cancha con una formación y la posición del jugador resaltada.
const FORMATIONS = {
    "4-3-3": [[50, 92, "POR"], [15, 74, "LI"], [38, 77, "DFC"], [62, 77, "DFC"], [85, 74, "LD"], [50, 60, "MCD"], [28, 48, "MC"], [72, 48, "MC"], [18, 24, "EI"], [50, 18, "DC"], [82, 24, "ED"]],
    "4-2-3-1": [[50, 92, "POR"], [15, 74, "LI"], [38, 77, "DFC"], [62, 77, "DFC"], [85, 74, "LD"], [36, 58, "MCD"], [64, 58, "MCD"], [18, 36, "MI"], [50, 38, "MP"], [82, 36, "MD"], [50, 16, "DC"]]
};

function pitch(p) {
    const boards = (p.formations || [p.formation]).filter(f => FORMATIONS[f]);
    return `
    <figure class="viz viz-pitch">
        ${p.title ? `<figcaption class="viz-title">${esc(p.title)}</figcaption>` : ""}
        <div class="pitches">${boards.map(f => `
            <div class="pitch-wrap">
                <svg class="pitch" viewBox="0 0 100 110" role="img" aria-label="Formación ${esc(f)}: ${esc(p.label || "posición resaltada")}">
                    <rect x="2" y="2" width="96" height="106" rx="3" class="pl"/>
                    <line x1="2" y1="55" x2="98" y2="55" class="pl"/>
                    <circle cx="50" cy="55" r="10" class="pl"/>
                    <rect x="26" y="2" width="48" height="16" class="pl"/>
                    <rect x="26" y="92" width="48" height="16" class="pl"/>
                    ${FORMATIONS[f].map(([x, y, pos], i) => {
                        const on = (p.highlight?.[f] ?? []).includes(i);
                        return `<g class="dot${on ? " on" : ""}"><circle cx="${x}" cy="${y}" r="${on ? 5.2 : 3.6}"/>${on ? `<text x="${x}" y="${y - 8}">${esc(p.label || pos)}</text>` : ""}</g>`;
                    }).join("")}
                </svg>
                <span class="pitch-name">${esc(f)}</span>
            </div>`).join("")}
        </div>
    </figure>`;
}

function viewArticle(slug) {
    const a = state.news.find(n => n.slug === slug);
    if (!a) return viewNotFound("No encontramos esa noticia.");
    document.title = `${a.title} · Íntimo Digital`;
    const body = Array.isArray(a.body) ? a.body : [a.body];
    const more = state.news.filter(n => n !== a).slice(0, 3);
    const people = (a.players || []).map(n => findPlayer(n) || { name: n });
    if (hasV(a)) return articleVertical(a, body, people, more);
    return `
    <article class="wrap article">
        <a class="back" href="#/noticias"><svg class="arr arr-l" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H4M7.5 4.5 4 8l3.5 3.5"/></svg>Noticias</a>
        <header class="article-head">
            <p class="meta"><span class="cat">${esc(a.category)}</span>${a.date ? `<span>${esc(a.date)}</span>` : ""}</p>
            <h1>${esc(a.title)}</h1>
            ${a.summary && a.summary !== body.find(x => typeof x === "string") ? `<p class="dek">${esc(a.summary)}</p>` : ""}
        </header>
        <div class="ph ph-article"><img src="${esc(a.image)}" alt="${esc(a.title)}" decoding="async" width="1280" height="640" style="object-position:${esc(a.focus || "50% 30%")}"></div>
        <div class="article-grid">
            <aside class="article-rail">
                ${(a.facts || []).length ? `<section class="rail-card"><p class="kicker">${esc(a.factsTitle || "En corto")}</p><dl class="rail-facts">${a.facts.map(f => `<div><dt>${esc(f.l)}</dt><dd>${esc(f.v)}</dd></div>`).join("")}</dl></section>` : ""}
                ${people.length ? `<section class="rail-block"><p class="kicker">En esta nota</p>${people.map(p => personLink(p.name, p.position)).join("")}</section>` : ""}
                <section class="rail-block rail-source"><p class="kicker">Fuentes</p><p>${esc(a.source)}</p>${a.season ? `<p>Temporada ${esc(a.season)}</p>` : ""}</section>
            </aside>
            <div class="prose">${body.map(renderBlock).join("")}</div>
        </div>
    </article>
    ${more.length ? `<section class="band wrap">${head("Sigue leyendo")}<div class="grid-3">${more.map(newsCard).join("")}</div></section>` : ""}`;
}

function articleVertical(a, body, people, more) {
    const facts = (a.facts || []).length ? `<section class="rail-card av-facts"><p class="kicker">${esc(a.factsTitle || "En corto")}</p><dl class="rail-facts">${a.facts.map(f => `<div><dt>${esc(f.l)}</dt><dd>${esc(f.v)}</dd></div>`).join("")}</dl></section>` : "";
    return `
    <article class="wrap article article-v">
        <a class="back" href="#/noticias"><svg class="arr arr-l" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H4M7.5 4.5 4 8l3.5 3.5"/></svg>Noticias</a>
        <div class="av-grid">
            <aside class="av-side">
                <div class="ph ph-v av-art"><img src="${esc(a.imageVertical)}" alt="${esc(a.title)}" decoding="async" width="900" height="1200"></div>
                ${people.length ? `<section class="rail-block"><p class="kicker">En esta nota</p>${people.map(p => personLink(p.name, p.position)).join("")}</section>` : ""}
            </aside>
            <div class="av-main">
                <header class="article-head">
                    <p class="meta"><span class="cat">${esc(a.category)}</span>${a.date ? `<span>${esc(a.date)}</span>` : ""}</p>
                    <h1>${esc(a.title)}</h1>
                    ${a.summary && a.summary !== body.find(x => typeof x === "string") ? `<p class="dek">${esc(a.summary)}</p>` : ""}
                </header>
                ${facts}
                <div class="prose">${body.map(renderBlock).join("")}</div>
                <section class="rail-block rail-source"><p class="kicker">Fuentes</p><p>${esc(a.source)}</p></section>
            </div>
        </div>
    </article>
    ${more.length ? `<section class="band wrap">${head("Sigue leyendo")}<div class="grid-3 grid-news">${more.map(newsCard).join("")}</div></section>` : ""}`;
}

function viewSquad(params) {
    const active = params.get("pos");
    const groups = [...new Map(state.players.map(p => [p.group, p.groupLabel]))];
    const y = state.squad.season || state.current;
    return `
    <div class="wrap page">
        <header class="page-head">
            <h1>Plantel ${esc(y)}</h1>
            <p>${state.players.length} jugadores${state.squad.status ? ` · ${esc(state.squad.status.toLowerCase())}` : ""}. ${esc(state.squad.note || "")}</p>
        </header>
        <div class="seg" role="group" aria-label="Filtrar por posición">
            <a class="${!active ? "on" : ""}" href="#/plantel" ${!active ? 'aria-current="true"' : ""}>Todos</a>
            ${groups.map(([id, label]) => `<a class="${active === id ? "on" : ""}" href="#/plantel?pos=${id}" ${active === id ? 'aria-current="true"' : ""}>${esc(label)}</a>`).join("")}
        </div>
        ${groups.filter(([id]) => !active || active === id).map(([id, label]) => {
            const list = state.players.filter(p => p.group === id);
            return `
            <section class="squad-group">
                <h2>${esc(label)} <span>${list.length}</span></h2>
                <div class="grid-squad">${list.map(playerCard).join("")}</div>
            </section>`;
        }).join("")}
    </div>`;
}

function viewPlayer(slug) {
    const i = state.players.findIndex(p => p.slug === slug);
    if (i < 0) return viewNotFound("No encontramos a ese jugador.");
    const p = state.players[i];
    const prev = state.players[(i - 1 + state.players.length) % state.players.length];
    const next = state.players[(i + 1) % state.players.length];
    const s = playerStats(p.name);
    const b = p.bio;
    document.title = `${p.name} · Plantel · Íntimo Digital`;
    const quick = [["Goles", s.goals], ["Asistencias", s.assists], ["Valoración", s.rating]].filter(([, v]) => known(v));
    const facts = [["Nombre completo", b.fullname || p.name], ["Nacimiento", b.birthdate], ["Lugar", b.birthplace], ["Nacionalidad", b.nationality], ["Altura", b.height], ["Peso", b.weight]];
    const related = state.news.filter(a => (a.players || []).includes(p.name));
    return `
    <article class="wrap page profile">
        <a class="back" href="#/plantel"><svg class="arr arr-l" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H4M7.5 4.5 4 8l3.5 3.5"/></svg>Plantel</a>
        <div class="profile-top">
            <div class="profile-ph ${p.photo ? "" : "pc-none"}${isCutout(p) ? " cutout" : ""}">
                ${p.photo ? `${isCutout(p) ? CUT_BG : ""}<img src="${esc(p.photo)}" alt="${esc(p.name)}" width="640" height="800" decoding="async">`
                          : `<span class="pc-big" aria-hidden="true">${p.number ?? esc(initials(p.name))}</span>`}
            </div>
            <div class="profile-id">
                <p class="kicker">${esc(p.position)} · ${p.number ? `dorsal ${p.number}` : "dorsal por confirmar"}</p>
                <h1>${esc(p.name)}</h1>
                <p class="muted">Plantel ${esc(state.squad.season || state.current)} de Alianza Lima</p>
                ${quick.length ? `
                <div class="quick">
                    <p class="kicker">Temporada ${esc(state.statsYear || "")}</p>
                    <dl>${quick.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
                </div>` : ""}
            </div>
        </div>
        <div class="profile-grid">
            <section class="panel">
                <h2>Ficha</h2>
                <dl class="rows">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${show(v)}</dd></div>`).join("")}</dl>
            </section>
            ${related.length ? `
            <section class="panel">
                <h2>Noticias</h2>
                <ul class="related">${related.map(a => `<li><a href="#/noticia/${a.slug}"><span class="cat">${esc(a.category)}</span>${esc(a.title)}</a></li>`).join("")}</ul>
            </section>` : ""}
        </div>
        <nav class="pager" aria-label="Otros jugadores">
            <a href="#/jugador/${prev.slug}"><small>Anterior</small>${esc(prev.name)}</a>
            <a href="#/jugador/${next.slug}" class="next"><small>Siguiente</small>${esc(next.name)}</a>
        </nav>
    </article>`;
}

const TABS = [["acumulada", "Anual"], ["apertura", "Apertura"], ["clausura", "Clausura"], ["libertadores", "Libertadores"]];

function standings(key) {
    const t = state.stats?.tables?.[key];
    if (!t) return `<p class="muted">Sin datos.</p>`;
    if (t.type === "matches") {
        return `<ul class="matches">${(t.matches || []).map(matchRow).join("")}</ul>${t.updatedLabel ? `<p class="note">${esc(t.updatedLabel)}</p>` : ""}`;
    }
    if (!t.rows?.length) return `<div class="empty"><p>${esc(t.updatedLabel || "Sin partidos jugados.")}</p></div>`;
    return `
    <div class="table-scroll">
        <table class="table">
            <thead><tr><th class="c">#</th><th class="l">Equipo</th><th title="Partidos jugados">PJ</th><th class="hide-s" title="Ganados">G</th><th class="hide-s" title="Empatados">E</th><th class="hide-s" title="Perdidos">P</th><th class="hide-m" title="Goles a favor y en contra">Goles</th><th title="Diferencia de gol">DG</th><th title="Puntos">Pts</th><th class="hide-m l">Últimos 5</th></tr></thead>
            <tbody>${t.rows.map(r => `
                <tr class="${r.team === TEAM ? "is-us" : ""} ${zoneClass(r.zone)}">
                    <td class="c">${esc(r.position)}</td>
                    <td class="l"><span class="team">${crest(r.team)}<span>${esc(r.team)}</span></span></td>
                    <td>${esc(r.played)}</td><td class="hide-s">${esc(r.wins)}</td><td class="hide-s">${esc(r.draws)}</td><td class="hide-s">${esc(r.losses)}</td>
                    <td class="hide-m">${esc(r.goals ?? "")}</td><td>${esc(r.goalDifference)}</td><td class="pts">${esc(r.points)}</td>
                    <td class="hide-m l">${formChips(r.last5)}</td>
                </tr>`).join("")}
            </tbody>
        </table>
    </div>
    ${t.rows.some(x => x.zone) ? `<div class="legend zones"><span class="z-lib">Copa Libertadores</span><span class="z-pre">Libertadores, fase previa</span><span class="z-sud">Copa Sudamericana</span><span class="z-des">Descenso</span></div>` : ""}
    ${t.updatedLabel ? `<p class="note">${esc(t.updatedLabel)}</p>` : ""}`;
}

function zoneClass(z = "") {
    if (/descenso/i.test(z)) return "z-des";
    if (/sudamericana/i.test(z)) return "z-sud";
    if (/previa|clasif/i.test(z)) return "z-pre";
    if (/libertadores/i.test(z)) return "z-lib";
    return "";
}

/* ---------- la final y el equipo en números (archivo 2026) ---------- */

function finalBlock(f, year) {
    if (!f) return "";
    let us = 0, them = 0;
    const kick = (name, ok) => `<span class="pk ${ok ? "pk-in" : "pk-out"}"><i aria-hidden="true"></i>${esc(name)}<span class="sr">${ok ? " marcó" : " falló"}</span></span>`;
    const rows = f.penalties.map(p => {
        them += p.rival[1] ? 1 : 0; us += p.us[1] ? 1 : 0;
        return `<li><span class="pk-round">${p.round}</span>${kick(...p.rival)}<span class="pk-score">${them}-${us}</span>${kick(...p.us)}</li>`;
    }).join("");
    const match = m => `
        <article class="final-match">
            <p class="kicker">${esc(m.label)} · ${esc(m.date)}</p>
            <div class="fm-score">
                <span class="fm-team">${crest(m.homeTeam)}${esc(m.homeTeam)}</span>
                <strong>${m.homeScore}<span>-</span>${m.awayScore}</strong>
                <span class="fm-team fm-away">${esc(m.awayTeam)}${crest(m.awayTeam)}</span>
            </div>
            <dl class="fm-facts">
                <div><dt>Goles</dt><dd>${m.goals.map(esc).join("<br>")}</dd></div>
                <div><dt>Figura</dt><dd>${esc(m.figure)}</dd></div>
                <div><dt>Estadio</dt><dd>${esc(m.venue)}</dd></div>
            </dl>
            ${m.note ? `<p class="fm-note">${esc(m.note)}</p>` : ""}
        </article>`;
    const lineup = f.lineup ? `
        <figure class="viz viz-lineup">
            <figcaption class="viz-title">${esc(f.lineup.title)}</figcaption>
            <div class="lineup">${f.lineup.rows.map(row => `<div class="lu-row">${row.map(n => `<span class="lu-p"><i aria-hidden="true"></i>${esc(n.split(" ").slice(-1)[0])}</span>`).join("")}</div>`).join("")}</div>
        </figure>` : "";
    return `
    <section class="champ">
        <div class="champ-head">
            <p class="kicker">${esc(f.title)}</p>
            <h2>Alianza Lima, campeón ${esc(year)}</h2>
            <p class="champ-dek">${esc(f.result)} ${esc(f.summary)}</p>
        </div>
        <div class="champ-grid">
            <div class="champ-matches">${f.matches.map(match).join("")}</div>
            <figure class="viz viz-pk">
                <figcaption class="viz-title">La tanda de penales<span>${esc(f.rival)} · Alianza Lima</span></figcaption>
                <ol class="pk-list">${rows}</ol>
                <p class="pk-final">${esc(f.rival)} ${them} · <strong>Alianza Lima ${us}</strong></p>
            </figure>
        </div>
        ${lineup}
    </section>`;
}

function teamNumbers(ts) {
    if (!ts) return "";
    const meters = ts.meters.map(m => `
        <li><span class="bar-label">${esc(m.label)}<small>${esc(m.sub)}</small></span>
            <span class="bar-track"><span class="bar-fill" style="--w:${m.value}%"></span></span>
            <span class="bar-val">${String(m.value).replace(".", ",")}<small>%</small></span></li>`).join("");
    return `
    <section class="band">
        ${head(ts.title)}
        <p class="band-note">${esc(ts.note)}</p>
        ${statTiles({ stats: ts.headline })}
        <div class="numbers-grid">
            <div class="numbers-col">
                ${barChart({ ...ts.goalsHow, total: "56 goles con dato" })}
                ${barChart({ ...ts.goalsWhere, total: "57 goles con dato" })}
            </div>
            <figure class="viz viz-bars viz-meters">
                <figcaption class="viz-title">Precisión y duelos<span>% de acierto</span></figcaption>
                <ul>${meters}</ul>
            </figure>
        </div>
        <div class="grid-3 grid-panels per-match">${ts.perMatch.groups.map(g => `
            <section class="panel"><h3>${esc(g.name)}</h3><p class="muted small">Por partido</p>
                <dl class="kv">${g.items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
            </section>`).join("")}
        </div>
    </section>`;
}

function viewStats(params) {
    const years = [...new Set([state.current, ...Object.keys(state.season?.seasons || {}), state.statsYear].filter(Boolean))].sort().reverse();
    const y = years.includes(params.get("s")) ? params.get("s") : state.current;
    const info = seasonInfo(y);
    const hasData = state.statsYear === y;
    const switcher = `
        <div class="seg" role="group" aria-label="Temporada">
            ${years.map(v => `<a class="${v === y ? "on" : ""}" href="#/estadisticas${v === state.current ? "" : `?s=${v}`}" ${v === y ? 'aria-current="true"' : ""}>Temporada ${esc(v)}</a>`).join("")}
        </div>`;

    if (!hasData) {
        return `
        <div class="wrap page">
            <header class="page-head"><h1>Estadísticas</h1><p>Tablas, resultados y líderes de Alianza Lima.</p></header>
            ${switcher}
            <section class="empty-season empty-split">
                <div class="empty-tx">
                <p class="kicker">${esc(info.label)} · ${esc(info.status || "Por iniciar")}</p>
                <h2>La tabla ${esc(y)} aparece con la primera fecha</h2>
                <p>${esc(info.summary || "Todavía no hay partidos oficiales.")}</p>
                ${state.statsYear ? `<a class="btn btn-main" href="#/estadisticas?s=${esc(state.statsYear)}">Ver la temporada ${esc(state.statsYear)}</a>` : ""}
                </div>
                ${(info.competitions || []).length ? `<ul class="comp-list">${info.competitions.map(c => `<li><strong>${esc(c.name)}</strong><span>${esc(c.status)}</span></li>`).join("")}</ul>` : ""}
            </section>
        </div>`;
    }

    const key = TABS.some(([k]) => k === params.get("t")) ? params.get("t") : "acumulada";
    const t = state.stats?.tables?.[key] || {};
    const r = state.stats?.rankings || {};
    const perf = state.perf || {};
    const perfRows = Object.entries(perf).filter(([k]) => k !== "total").concat(perf.total ? [["Total", perf.total]] : []);
    const qs = k => `#/estadisticas?${y === state.current ? "" : `s=${y}&`}t=${k}`;

    return `
    <div class="wrap page">
        <header class="page-head"><h1>Estadísticas</h1><p>${esc(info.summary || "Tablas, resultados y líderes de Alianza Lima.")}</p></header>
        ${switcher}
        ${seasonInfo(y).champion ? finalBlock(state.stats?.final, y) : ""}
        <div class="stats-grid">
            <section class="panel">
                <p class="kicker">${esc(t.competition || "")}</p>
                <h2>${esc(t.title || "Tabla")}</h2>
                <div class="tabs" role="group" aria-label="Competición">
                    ${TABS.map(([k, label]) => `<a class="${k === key ? "on" : ""}" href="${qs(k)}" ${k === key ? 'aria-current="true"' : ""}>${label}</a>`).join("")}
                </div>
                ${standings(key)}
            </section>
            <aside class="stats-side">
                ${perfRows.length ? `
                <section class="panel">
                    <h2>Rendimiento</h2>
                    <div class="legend" aria-hidden="true"><span class="lg-W">Ganados</span><span class="lg-D">Empatados</span><span class="lg-L">Perdidos</span></div>
                    <ul class="perf-bars">${perfRows.map(([n, v]) => `
                        <li class="${n === "Total" ? "total" : ""}">
                            <div class="perf-head"><strong>${esc(n)}</strong><span>${v.played} PJ · goles ${v.goalsFor}:${v.goalsAgainst}</span></div>
                            <div class="stack" role="img" aria-label="${esc(n)}: ${v.wins} ganados, ${v.draws} empatados, ${v.losses} perdidos">
                                ${[["W", v.wins], ["D", v.draws], ["L", v.losses]].filter(([, k]) => k > 0).map(([t, k]) => `<span class="seg-${t}" style="flex:${k}">${k}</span>`).join("")}
                            </div>
                        </li>`).join("")}
                    </ul>
                </section>` : ""}
                <section class="panel"><h2>Goles</h2>${leaderList(r.goles, "goals")}</section>
            </aside>
        </div>
        ${teamNumbers(state.stats?.teamStats)}
        <section class="band">
            ${head("Líderes del equipo")}
            <div class="grid-3 grid-panels">
                <section class="panel"><h3>Asistencias</h3>${leaderList(r.asistencias, "assists")}</section>
                <section class="panel"><h3>Goles más asistencias</h3>${leaderList(r.ga, "goalAssist")}</section>
                <section class="panel"><h3>Valoración</h3>${leaderList(r.rating, "rating")}</section>
                ${r.xg ? `<section class="panel"><h3>Goles esperados (xG)</h3>${leaderList(r.xg, "xg")}</section>` : ""}
                ${r.frecuencia ? `<section class="panel"><h3>Minutos por gol</h3>${leaderList(r.frecuencia, "minPerGoal", 5, " min", true)}</section>` : ""}
                ${r.chances?.some(x => known(x.bigChancesCreated)) ? `<section class="panel"><h3>Ocasiones claras creadas</h3>${leaderList(r.chances, "bigChancesCreated")}</section>` : ""}
                ${r.distancia ? `<section class="panel"><h3>Distancia por partido</h3>${leaderList(r.distancia, "km", 5, " km")}</section>` : ""}
                ${r.sprints ? `<section class="panel"><h3>Sprints por partido</h3>${leaderList(r.sprints, "sprints")}</section>` : ""}
                ${r.velocidad ? `<section class="panel"><h3>Velocidad máxima</h3>${leaderList(r.velocidad, "speed", 5, " km/h")}</section>` : ""}
            </div>
        </section>
    </div>`;
}

function viewNotFound(msg = "Esta página no existe.") {
    document.title = "No encontrado · Íntimo Digital";
    return `<div class="wrap page notfound"><h1>Fuera de juego</h1><p>${esc(msg)}</p><a class="btn btn-main" href="#/">Volver al inicio</a></div>`;
}

/* ---------- rutas ---------- */

const LEGACY = { "#inicio": "#/", "#plantilla": "#/plantel", "#clasificacion": "#/estadisticas" };
const TITLES = {
    inicio: "Íntimo Digital · Alianza Lima, temporada 2027",
    noticias: "Noticias · Íntimo Digital",
    plantel: "Plantel 2027 · Íntimo Digital",
    estadisticas: "Estadísticas · Íntimo Digital"
};
let firstRender = true;

function render() {
    if (LEGACY[location.hash]) history.replaceState(null, "", LEGACY[location.hash]);
    const raw = location.hash.replace(/^#\/?/, "");
    const [path, query = ""] = raw.split("?");
    const [section = "", id = ""] = path.split("/");
    const params = new URLSearchParams(query);
    const routes = {
        "": viewHome,
        noticias: () => viewNewsList(params),
        noticia: () => viewArticle(decodeURIComponent(id)),
        plantel: () => viewSquad(params),
        jugador: () => viewPlayer(decodeURIComponent(id)),
        estadisticas: () => viewStats(params)
    };
    const navKey = { "": "inicio", noticia: "noticias", jugador: "plantel" }[section] ?? section;
    document.querySelectorAll("[data-route]").forEach(a => {
        if (a.dataset.route === navKey) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
    });
    document.title = TITLES[navKey] || TITLES.inicio;
    app.innerHTML = (routes[section] || (() => viewNotFound()))();
    app.dataset.view = section || "inicio";

    // La entrada del hero ocurre una sola vez, en la primera carga.
    const hero = app.querySelector("[data-enter]");
    if (hero && firstRender) hero.classList.add("enter");
    firstRender = false;

    app.querySelectorAll(".face img").forEach(img => img.addEventListener("error", () => {
        const holder = img.parentElement;
        holder.classList.add("face-txt");
        holder.textContent = "";
    }, { once: true }));
}

/* ---------- movimiento: transiciones entre páginas ---------- */

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const canMorph = () => !!document.startViewTransition && !reduceMotion.matches;
// Imagen de la tarjeta que se tocó: viaja hasta la foto grande de la página siguiente.
let tappedImg = null;
document.addEventListener("click", e => {
    const a = e.target.closest("a[href^='#/noticia/'], a[href^='#/jugador/']");
    tappedImg = a?.querySelector(".ph img, .pc-ph img") || null;
}, true);

const DETAIL_ART = ".av-art img, .ph-article img, .profile-ph img";
const clearMorph = () => document.querySelectorAll("[style*='view-transition-name']").forEach(el => el.style.viewTransitionName = "");

let lastPath = null;
function onRoute() {
    const path = location.hash.split("?")[0];
    const changed = path !== lastPath;
    const prev = lastPath;
    const swap = () => {
        render();
        if (changed) {
            window.scrollTo(0, 0);
            if (prev !== null) app.focus({ preventScroll: true });
        }
        afterRender();
    };
    lastPath = path;
    if (prev === null || !canMorph()) return swap();

    // Ida: la imagen tocada. Vuelta: la foto grande de la nota o del jugador.
    clearMorph();
    const from = tappedImg?.isConnected ? tappedImg : app.querySelector(DETAIL_ART);
    tappedImg = null;
    if (from && changed) from.style.viewTransitionName = "art";
    document.documentElement.dataset.nav = from && changed ? "morph" : "fade";
    const t = document.startViewTransition(() => {
        swap();
        if (!from || !changed) return;
        const to = app.querySelector(DETAIL_ART) || [...app.querySelectorAll(`a[href="${prev}"] img`)].find(i => i.closest(".ph, .pc-ph"));
        if (to) to.style.viewTransitionName = "art";
    });
    t.finished.finally(() => { clearMorph(); delete document.documentElement.dataset.nav; });
}

/* ---------- movimiento: lo que aparece al bajar ---------- */

// Cifras que cuentan desde 0 y barras que crecen recién cuando entran en pantalla.
const seen = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    seen.unobserve(en.target);
    en.target.classList.add("in");
    en.target.querySelectorAll("[data-count]").forEach(countUp);
}), { rootMargin: "0px 0px -8% 0px" });

function countUp(el) {
    const m = el.dataset.count.match(/^(\d+)([.,]\d+)?(.*)$/);
    if (!m || reduceMotion.matches) return;
    const sep = m[2]?.[0] || "", dec = m[2] ? m[2].length - 1 : 0;
    const target = parseFloat(m[1] + (m[2] ? "." + m[2].slice(1) : ""));
    const t0 = performance.now(), dur = 900;
    const tick = now => {
        const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = (target * e).toFixed(dec).replace(".", sep || ".") + m[3];
        if (p < 1) requestAnimationFrame(tick); else el.textContent = el.dataset.count;
    };
    requestAnimationFrame(tick);
}

function afterRender() {
    app.querySelectorAll(".viz-stats dd, .facts dd:not(.dd-sm), .kv dd, .fm-score strong").forEach(el => {
        if (/^\d+([.,]\d+)?(\s?%)?$/.test(el.textContent.trim())) el.dataset.count = el.textContent.trim();
    });
    app.querySelectorAll(".viz, .perf-bars, .leaders, .viz-stats, .facts, .kv, .champ").forEach(el => seen.observe(el));
    // Las tarjetas entran en cascada al cambiar de página.
    app.querySelectorAll(".grid-3 > *, .grid-4 > *, .grid-squad > *, .grid-panels > *").forEach((el, i) => el.style.setProperty("--i", Math.min(i, 8)));
}

/* ---------- cabecera que se despega al bajar ---------- */
const topBar = document.querySelector(".top");
const onScroll = () => topBar?.classList.toggle("scrolled", window.scrollY > 8);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

/* ---------- tema ---------- */

const themeBtn = document.querySelector(".theme-btn");
const isDark = () => {
    const t = document.documentElement.dataset.theme;
    return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};
const syncThemeLabel = () => themeBtn?.setAttribute("aria-label", isDark() ? "Cambiar a modo claro" : "Cambiar a modo oscuro");
themeBtn?.addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("tema", next); } catch (e) {}
    syncThemeLabel();
});
syncThemeLabel();

window.addEventListener("hashchange", onRoute);
loadData().then(onRoute);
