const test = require('node:test');
const assert = require('node:assert/strict');
const { animeResponse } = require('../shared/security/responses');
const { DEFAULT_ANIMES } = require('../frontend/catalog/default-animes');

test('API and local catalog agree on corrected fields and preserve edits and ratings', () => {
    const old = {id:'a2',title:'Solo Leveling: Season 2',season:'Primavera 2026',episodes:'12',
        ratings:{a:{episodeRatings:{12:8}}}};
    const corrected = animeResponse(old);
    assert.equal(corrected.season,'Inverno 2025');
    assert.equal(corrected.episodes,'13');
    assert.equal(corrected.ratings.a.episodeRatings[12],8);
    assert.equal(old.episodes,'12');
    assert.equal(DEFAULT_ANIMES.find(a=>a.id==='a2').episodes,corrected.episodes);
    assert.equal(animeResponse({...old,episodes:'14'}).episodes,'14');
    assert.equal(animeResponse({...old,title:'Other'}).season,old.season);
    assert.equal(animeResponse({...old,id:'other'}).episodes,'12');
    assert.equal(animeResponse({...old,season:'2025'}).season,'2025');
    assert.equal(DEFAULT_ANIMES.find(a=>a.id==='a42').episodes,'13');
    assert.equal(DEFAULT_ANIMES.find(a=>a.id==='a45').episodes,'1180');
});
