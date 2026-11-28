const test = require('node:test');
const assert = require('node:assert/strict');
const {
    isPerfectScore,
    episodeChartTone,
    episodeScoreRatio,
    computeGridLayout,
    buildEpisodeChartData,
    pageIndexForEpisode,
} = require('../frontend/ratings/episode-chart-model');

test('episodeChartTone preserves the 4 site bands and isolates score 10 as perfect', () => {
    assert.equal(episodeChartTone(null), 'neutral');
    assert.equal(episodeChartTone(0), 'neutral');
    assert.equal(episodeChartTone(4.9), 'low');
    assert.equal(episodeChartTone(5.0), 'mid');
    assert.equal(episodeChartTone(6.9), 'mid');
    assert.equal(episodeChartTone(7.0), 'good');
    assert.equal(episodeChartTone(7.9), 'good');
    assert.equal(episodeChartTone(8.0), 'high');
    assert.equal(episodeChartTone(9.9), 'high');
    assert.equal(episodeChartTone(10), 'perfect');
    assert.equal(episodeChartTone('10,0'), 'perfect');
    assert.equal(isPerfectScore(9.9), false);
    assert.equal(isPerfectScore(10), true);
    assert.equal(episodeScoreRatio(null), 0);
    assert.equal(episodeScoreRatio(10), 1);
    assert.ok(episodeScoreRatio(8) > episodeScoreRatio(5));
});

test('computeGridLayout avoids pagination up to 42 episodes on desktop and activates arrows only on overflow', () => {
    assert.equal(computeGridLayout(1, 'desktop').visible, false);

    const cour1 = computeGridLayout(12, 'desktop');
    assert.equal(cour1.visible, true);
    assert.equal(cour1.paginated, false);
    assert.equal(cour1.columns, 12);
    assert.equal(cour1.density, 'single');
    assert.equal(cour1.cappedWidth, false);

    const shortOva = computeGridLayout(6, 'desktop');
    assert.equal(shortOva.cappedWidth, true);
    assert.equal(shortOva.columns, 6);

    const cour2 = computeGridLayout(24, 'desktop');
    assert.equal(cour2.paginated, false);
    assert.equal(cour2.columns, 12);
    assert.equal(cour2.density, 'double');

    const frieren = computeGridLayout(28, 'desktop');
    assert.equal(frieren.paginated, false);
    assert.equal(frieren.columns, 14);
    assert.equal(frieren.density, 'double');

    const deathNote = computeGridLayout(37, 'desktop');
    assert.equal(deathNote.paginated, false);
    assert.equal(deathNote.columns, 13);
    assert.equal(deathNote.density, 'triple');

    const hxh = computeGridLayout(148, 'desktop');
    assert.equal(hxh.paginated, true);
    assert.equal(hxh.pageSize, 36);
    assert.equal(hxh.pageCount, 5);
    assert.equal(hxh.columns, 12);

    const mobile24 = computeGridLayout(24, 'mobile');
    assert.equal(mobile24.paginated, false);
    assert.equal(mobile24.columns, 6);

    const mobile64 = computeGridLayout(64, 'mobile');
    assert.equal(mobile64.paginated, true);
    assert.equal(mobile64.pageSize, 24);
    assert.equal(mobile64.pageCount, 3);
});

test('buildEpisodeChartData accurately computes profile mode and general multi-user average without fabricating missing ratings', () => {
    const anime = {
        id: 'fool-night',
        episodes: '12',
        ratings: {
            felipe: {
                overall: 9.2,
                episodesWatched: 3,
                watchedEpisodesMap: { 1: true, 2: true, 3: true },
                episodeRatings: { 1: 8.5, 2: 10 },
            },
            vanidest: {
                overall: 8.0,
                episodesWatched: 2,
                episodeRatings: { 1: 7.5, 2: 10, 4: 6.4 },
            },
            legacyuser: {
                overall: 9.0,
                episodeRatings: {},
            },
        },
    };

    const profileView = buildEpisodeChartData(anime, {
        profileId: 'felipe',
        mode: 'profile',
        viewport: 'desktop',
    });

    assert.equal(profileView.visible, true);
    assert.equal(profileView.mode, 'profile');
    assert.equal(profileView.episodes.length, 12);
    assert.equal(profileView.episodes[0].score, 8.5);
    assert.equal(profileView.episodes[0].tone, 'high');
    assert.equal(profileView.episodes[1].score, 10);
    assert.equal(profileView.episodes[1].tone, 'perfect');
    assert.equal(profileView.episodes[2].score, null);
    assert.equal(profileView.episodes[2].watched, true);
    assert.equal(profileView.episodes[3].score, null);
    assert.equal(profileView.episodes[3].averageScore, 6.4);
    assert.equal(profileView.stats.ratedCount, 2);
    assert.equal(profileView.stats.perfectCount, 1);
    assert.deepEqual(profileView.stats.highest, { episode: 2, score: 10 });

    const averageView = buildEpisodeChartData(anime, {
        profileId: 'felipe',
        mode: 'average',
        viewport: 'desktop',
    });

    assert.equal(averageView.mode, 'average');
    assert.equal(averageView.episodes[0].score, 8.0);
    assert.equal(averageView.episodes[0].voteCount, 2);
    assert.equal(averageView.episodes[1].score, 10);
    assert.equal(averageView.episodes[1].tone, 'perfect');
    assert.equal(averageView.episodes[1].voteCount, 2);
    assert.equal(averageView.episodes[2].score, null);
    assert.equal(averageView.episodes[2].voteCount, 0);
    assert.equal(averageView.episodes[3].score, 6.4);
    assert.equal(averageView.episodes[3].tone, 'mid');
    assert.equal(averageView.episodes[3].voteCount, 1);
    assert.equal(averageView.stats.raterCount, 2);
    assert.equal(averageView.stats.ratedCount, 3);

    const overallOnlyView = buildEpisodeChartData(anime, {
        profileId: 'legacyuser',
        mode: 'profile',
        viewport: 'desktop',
    });
    assert.equal(overallOnlyView.stats.ratedCount, 0);
    assert.equal(overallOnlyView.stats.profileOverallOnly, 9.0);

    const guestView = buildEpisodeChartData(anime, {
        profileId: '',
        mode: 'profile',
        viewport: 'desktop',
    });
    assert.equal(guestView.mode, 'average');
});

test('pageIndexForEpisode resolves exact page for long-running series', () => {
    assert.equal(pageIndexForEpisode(1, 148, 'desktop'), 0);
    assert.equal(pageIndexForEpisode(36, 148, 'desktop'), 0);
    assert.equal(pageIndexForEpisode(37, 148, 'desktop'), 1);
    assert.equal(pageIndexForEpisode(148, 148, 'desktop'), 4);
    assert.equal(pageIndexForEpisode(25, 64, 'mobile'), 1);
    assert.equal(pageIndexForEpisode(24, 24, 'desktop'), 0);
});
