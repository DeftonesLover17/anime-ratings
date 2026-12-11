const { scoreTone } = require('../ui/rating-scale');
const { episodeWatched, parseScore } = require('./model');

const DESKTOP_NO_PAGING_MAX = 42;
const DESKTOP_PAGE_SIZE = 36;
const TABLET_NO_PAGING_MAX = 30;
const TABLET_PAGE_SIZE = 24;
const MOBILE_NO_PAGING_MAX = 24;
const MOBILE_PAGE_SIZE = 24;

function isPerfectScore(value) {
    const score = parseScore(value);
    return typeof score === 'number' && Math.round(score * 10) === 100;
}

function episodeChartTone(value) {
    const score = parseScore(value);
    if (typeof score !== 'number') return 'neutral';
    if (Math.round(score * 10) === 100) return 'perfect';
    return scoreTone(score);
}

function episodeScoreRatio(value) {
    const score = parseScore(value);
    if (typeof score !== 'number') return 0;
    // Map 0.1..10.0 into a clean visual band 0.12..1.00 so low scores stay legible
    // while peaks clearly rise along the strip silhouette.
    return Math.round((0.12 + ((score - 0.1) / 9.9) * 0.88) * 1000) / 1000;
}

function normalizeTotalEpisodes(anime) {
    const count = parseInt(anime?.episodes, 10);
    return Number.isFinite(count) && count > 0 ? count : 0;
}

function computeGridLayout(totalEpisodes, viewport = 'desktop') {
    const total = Math.max(0, Number(totalEpisodes) || 0);
    if (total <= 1) {
        return {
            visible: false,
            paginated: false,
            pageSize: 0,
            pageCount: 0,
            columns: 0,
            density: 'single',
            cappedWidth: false,
        };
    }

    if (viewport === 'mobile') {
        const paginated = total > MOBILE_NO_PAGING_MAX;
        const pageSize = paginated ? MOBILE_PAGE_SIZE : total;
        const pageCount = Math.ceil(total / pageSize);
        const columns = Math.min(6, pageSize);
        return {
            visible: true,
            paginated,
            pageSize,
            pageCount,
            columns,
            density: pageSize > 12 ? 'compact' : 'single',
            cappedWidth: total < 6,
        };
    }

    if (viewport === 'tablet') {
        const paginated = total > TABLET_NO_PAGING_MAX;
        const pageSize = paginated ? TABLET_PAGE_SIZE : total;
        const pageCount = Math.ceil(total / pageSize);
        const rows = pageSize <= 10 ? 1 : pageSize <= 20 ? 2 : 3;
        const columns = paginated ? 12 : Math.ceil(pageSize / rows);
        return {
            visible: true,
            paginated,
            pageSize,
            pageCount,
            columns,
            density: rows === 1 ? 'single' : rows === 2 ? 'double' : 'triple',
            cappedWidth: !paginated && total <= 7,
        };
    }

    // Desktop: fit as many episodes as possible cleanly beside the poster without scroll/arrows.
    if (total <= 14) {
        return {
            visible: true,
            paginated: false,
            pageSize: total,
            pageCount: 1,
            columns: total,
            density: 'single',
            cappedWidth: total <= 8,
        };
    }
    if (total <= 28) {
        return {
            visible: true,
            paginated: false,
            pageSize: total,
            pageCount: 1,
            columns: Math.ceil(total / 2),
            density: 'double',
            cappedWidth: false,
        };
    }
    if (total <= DESKTOP_NO_PAGING_MAX) {
        return {
            visible: true,
            paginated: false,
            pageSize: total,
            pageCount: 1,
            columns: Math.ceil(total / 3),
            density: 'triple',
            cappedWidth: false,
        };
    }

    return {
        visible: true,
        paginated: true,
        pageSize: DESKTOP_PAGE_SIZE,
        pageCount: Math.ceil(total / DESKTOP_PAGE_SIZE),
        columns: 12,
        density: 'triple',
        cappedWidth: false,
    };
}

function collectAverageMap(anime) {
    const sums = new Map();
    const counts = new Map();
    const ratings = anime?.ratings;
    if (!ratings || typeof ratings !== 'object') return { sums, counts, raterCount: 0 };

    const activeRaters = new Set();
    for (const [profileKey, entry] of Object.entries(ratings)) {
        if (!entry || typeof entry !== 'object') continue;
        const epMap = entry.episodeRatings;
        if (!epMap || typeof epMap !== 'object') continue;
        let ratedAny = false;
        for (const [epKey, rawVal] of Object.entries(epMap)) {
            if (!/^\d{1,6}$/.test(epKey)) continue;
            const ep = Number(epKey);
            const score = parseScore(rawVal);
            if (typeof score !== 'number') continue;
            sums.set(ep, (sums.get(ep) || 0) + score);
            counts.set(ep, (counts.get(ep) || 0) + 1);
            ratedAny = true;
        }
        if (ratedAny) activeRaters.add(profileKey);
    }

    return { sums, counts, raterCount: activeRaters.size };
}

function buildEpisodeChartData(
    anime,
    {
        profileId = '',
        mode = 'profile',
        page = 0,
        viewport = 'desktop',
    } = {},
) {
    const total = normalizeTotalEpisodes(anime);
    const layout = computeGridLayout(total, viewport);
    const hasProfile = Boolean(profileId);
    const resolvedMode = mode === 'average' || !hasProfile ? 'average' : 'profile';

    if (!layout.visible) {
        return {
            visible: false,
            total,
            mode: resolvedMode,
            hasProfile,
            layout,
            pageIndex: 0,
            pageStart: 0,
            pageEnd: 0,
            episodes: [],
            stats: {
                ratedCount: 0,
                perfectCount: 0,
                highest: null,
                lowest: null,
                average: null,
                raterCount: 0,
                profileOverallOnly: null,
            },
        };
    }

    const profileRating = hasProfile && anime?.ratings?.[profileId] ? anime.ratings[profileId] : {};
    const profileEpMap = profileRating.episodeRatings && typeof profileRating.episodeRatings === 'object'
        ? profileRating.episodeRatings
        : {};
    const rawFavEp = Number(profileRating.favoriteEpisode);
    const profileFavoriteEpisode = Number.isSafeInteger(rawFavEp) && rawFavEp >= 1 && rawFavEp <= total
        ? rawFavEp
        : null;
    const { sums, counts, raterCount } = collectAverageMap(anime);

    let ratedCount = 0;
    let perfectCount = 0;
    let totalScoreSum = 0;
    let highest = null;
    let lowest = null;
    let profileRatedAny = false;

    const allEpisodes = new Array(total);
    for (let ep = 1; ep <= total; ep++) {
        const pScore = parseScore(profileEpMap[ep]);
        const profileScore = typeof pScore === 'number' ? pScore : null;
        if (profileScore !== null) profileRatedAny = true;

        const voteCount = counts.get(ep) || 0;
        const averageScore = voteCount > 0
            ? Math.round((sums.get(ep) / voteCount) * 10) / 10
            : null;

        const activeScore = resolvedMode === 'average' ? averageScore : profileScore;
        const tone = episodeChartTone(activeScore);
        const ratio = episodeScoreRatio(activeScore);
        const watched = hasProfile ? episodeWatched(profileRating, ep) : false;

        if (activeScore !== null) {
            ratedCount++;
            totalScoreSum += activeScore;
            if (tone === 'perfect') perfectCount++;
            if (!highest || activeScore > highest.score) highest = { episode: ep, score: activeScore };
            if (!lowest || activeScore < lowest.score) lowest = { episode: ep, score: activeScore };
        }

        allEpisodes[ep - 1] = {
            episode: ep,
            score: activeScore,
            tone,
            ratio,
            perfect: tone === 'perfect',
            profileScore,
            averageScore,
            voteCount,
            watched,
            isFavorite: resolvedMode === 'profile' && profileFavoriteEpisode === ep,
        };
    }

    const profileOverall = parseScore(profileRating.overall);
    const profileOverallOnly = resolvedMode === 'profile' && !profileRatedAny && typeof profileOverall === 'number'
        ? profileOverall
        : null;

    const maxPageIndex = Math.max(0, layout.pageCount - 1);
    const pageIndex = Math.max(0, Math.min(maxPageIndex, Number(page) || 0));
    const startIdx = pageIndex * layout.pageSize;
    const endIdx = Math.min(total, startIdx + layout.pageSize);

    return {
        visible: true,
        total,
        mode: resolvedMode,
        hasProfile,
        layout,
        pageIndex,
        pageStart: startIdx + 1,
        pageEnd: endIdx,
        episodes: allEpisodes.slice(startIdx, endIdx),
        stats: {
            ratedCount,
            perfectCount,
            highest,
            lowest,
            average: ratedCount > 0 ? Math.round((totalScoreSum / ratedCount) * 10) / 10 : null,
            raterCount,
            profileOverallOnly,
            favoriteEpisode: resolvedMode === 'profile' ? profileFavoriteEpisode : null,
        },
    };
}

function pageIndexForEpisode(episode, totalEpisodes, viewport = 'desktop') {
    const layout = computeGridLayout(totalEpisodes, viewport);
    if (!layout.visible || !layout.paginated || layout.pageSize <= 0) return 0;
    const bounded = Math.max(1, Math.min(totalEpisodes, Number(episode) || 1));
    return Math.floor((bounded - 1) / layout.pageSize);
}

module.exports = {
    isPerfectScore,
    episodeChartTone,
    episodeScoreRatio,
    computeGridLayout,
    buildEpisodeChartData,
    pageIndexForEpisode,
};
