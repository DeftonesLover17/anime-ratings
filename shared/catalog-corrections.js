// Corrections for legacy records. Only replace known old values, so edits,
// personal progress and episode slots already in use survive a refresh.
const corrections = new Map([
    ['a1', ['Demon Slayer: Infinity Castle', 'Outono 2026', 'Verão 2025']],
    ['a2', ['Solo Leveling: Season 2', 'Primavera 2026', 'Inverno 2025', 12, 13]],
    ['a4', ['Wind Breaker Season 2', 'Primavera 2026', 'Primavera 2025']],
    ['a17', ['Cyberpunk: Edgerunners', 'Outono 2022', 'Verão 2022']],
    ['a20_s3', ['Jujutsu Kaisen (Temporada 3)']],
    ['a32', ['Bleach: Thousand-Year Blood War']],
    ['a42', ['Witch Hat Atelier', 'Inverno 2025', 'Primavera 2026', 12, 13]],
    ['a45', ['One Piece', null, null, 1100, 1180]],
    ['a47', ['A Silent Voice', 'Outono 2016', 'Verão 2016']],
    ['a54', ['Spy x Family']],
    ['a_1779822952207', ['Chainsaw Man – The Movie: Reze Arc', '2025', 'Verão 2025']],
    ['a_1779944228528', ['Paprika', '2006', 'Outono 2006']],
    ['a_1779944487220', ['Pluto', '2023', 'Outono 2023']],
    ['a_1779980900626', ['Neon Genesis Evangelion: The End of Evangelion', '1997', 'Verão 1997']],
    ['a_1779988676937', ["Takopi's Original Sin", '2025', 'Primavera 2025']],
    ['a_1792962014649_q27neh', ['Demon Slayer: Kimetsu no Yaiba Entertainment District Arc', 'Inverno 2021', 'Inverno 2022']],
    ['a_1793196988924_59o40j', ['SPY x FAMILY Part 2', 'Verão 2022', 'Outono 2022']],
    ['a_1796922361220_2y7ejt', ['Overgeared', 'Verão 2026', 'Outono 2026']],
    ['a_1798339850831_hxknid', ['Grotesqqque', 'Verão 2026', 'Outono 2026']],
]);
const finishedSeasons = new Set(['a2', 'a4', 'a20_s3', 'a32']);

function correctCatalogRecord(anime) {
    const entry = corrections.get(anime.id);
    if (!entry || String(anime.title).replace(/&#39;/g, "'") !== entry[0]) return anime;
    const [, oldSeason, season, oldCount, count] = entry;
    const result = { ...anime };
    if (oldSeason && anime.season === oldSeason) result.season = season;
    if (oldCount && Number(anime.episodes) === oldCount) result.episodes = String(count);
    if (finishedSeasons.has(anime.id) && anime.status === 'Em exibição') result.status = 'Completo';
    if (anime.id === 'a54' && anime.studio === 'CloverWorks') result.studio = 'Wit Studio × CloverWorks';
    return result;
}

module.exports = { correctCatalogRecord };
