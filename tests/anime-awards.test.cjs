const test = require('node:test');
const assert = require('node:assert/strict');
const { awardsFor } = require('../frontend/catalog/anime-awards');
const { resolveAnimeLogo } = require('../frontend/site/anime-logo-presentation');
const { DEFAULT_ANIMES } = require('../frontend/catalog/default-animes');

test('JJK highlights stay in editorial order, with separate editions and seasons', () => {
    const second = awardsFor({ id:'a20_s2', title:'Jujutsu Kaisen' });
    assert.deepEqual(second.slice(0,3).map(a=>a.label), ['Anime do Ano','Melhor Direção','Melhor Fotografia']);
    assert.equal(second.filter(a=>a.year===2024).length,11);
    assert.equal(second.filter(a=>a.year===2025).length,1);
    assert.equal(awardsFor({title:'Jujutsu Kaisen 2nd Season'}).length,12);
    assert.equal(awardsFor({id:'a20'})[0].year,2021);
    assert.deepEqual(awardsFor({id:'a20_s3',title:'Jujutsu Kaisen'}),[]);
    assert.deepEqual(awardsFor({title:'Jujutsu Kaisen Season 4'}),[]);
});
test('Mugen Train distinguishes TV, movie and ambiguous title', () => {
    const title='Kimetsu no Yaiba: Mugen Ressha-hen';
    assert.equal(awardsFor({title,episodes:'7'})[0].label,'Melhor Animação');
    assert.equal(awardsFor({title,episodes:'1'})[0].label,'Melhor Filme');
    assert.deepEqual(awardsFor({title}),[]);
});
test('Land of the Lustrous resolves by title and uses local transparent artwork', () => {
    for (const title of ['Houseki no Kuni','宝石の国','Land of the Lustrous','Land of the Lustrous (TV)']) {
        assert.equal(awardsFor({title})[0].category,'Melhor CGI');
        assert.equal(resolveAnimeLogo({title}).url,'logos/animes/land-of-the-lustrous.png');
    }
});
test('Awards include localized voice acting and franchise honors without copying them to sequels', () => {
    assert.deepEqual(awardsFor({title:'ERASED'}).map(a=>a.category),['Melhor Drama','Melhor Vilão']);
    assert.equal(awardsFor({title:'サカモトデイズ'})[0].credit,'Tariq Obaid · Taro Sakamoto');
    assert.deepEqual(awardsFor({title:'Sakamoto Days Part 2'}),[]);
    assert.equal(awardsFor({title:'Chainsaw Man'}).find(a=>a.category.endsWith('Alemão')).credit,'Franziska Trunte · Power');
    assert.deepEqual(awardsFor({id:'a8'}).map(a=>a.year),[2025,2021]);
    assert.deepEqual(awardsFor({title:'Attack on Titan Season 2'}),[]);
    const finalPart = awardsFor({title:'Attack on Titan: The Final Season Part 2'});
    assert.equal(finalPart.length,6);
    assert.ok(finalPart.every(a=>a.year===2023));
    assert.deepEqual(finalPart.slice(0,3).map(a=>a.label),['Melhor Drama','Trilha Sonora','Melhor Abertura']);
});
test('All results for default titles link to a source and are unique by edition and category', () => {
    for (const anime of DEFAULT_ANIMES) {
        const list=awardsFor(anime);
        assert.equal(new Set(list.map(a=>a.year+a.category)).size,list.length);
        for (const item of list) assert.match(item.source,/^https:\/\//);
    }
    assert.equal(awardsFor({title:'Spy x Family',episodes:25}).length,awardsFor({title:'Spy x Family',episodes:12}).length+2);
});

test('Ceremony folio renders Crunchyroll Anime Awards wordmark, crown honors and safe DOM without inline handlers', () => {
    const { renderAwards } = require('../frontend/site/awards');
    const listeners = [];
    const makeEl = () => {
        const el = {
            innerHTML: '',
            hidden: false,
            textContent: '',
            dataset: {},
            classList: { toggle() {} },
            setAttribute() {},
            replaceChildren() { el.innerHTML = ''; },
            querySelector(sel) {
                if (sel === 'dialog[open]') return null;
                return makeEl();
            },
            querySelectorAll() { return []; },
            addEventListener(type, fn) { listeners.push(type); },
            showModal() {},
            close() {},
            closest() { return null; },
        };
        return el;
    };
    const host = makeEl();
    renderAwards(host, {
        id: 'a_1792902450694_03j4go',
        title: 'Attack on Titan: The Final Season',
        studio: 'MAPPA',
        season: 'Inverno 2021',
        coverUrl: 'covers/poster-aot-final.jpg',
    });
    assert.equal(host.hidden, false);
    assert.match(host.innerHTML, /class="av-awards-logo"/);
    assert.match(host.innerHTML, /class="av-folio-wordmark"/);
    assert.match(host.innerHTML, /class="av-folio-crown"/);
    assert.match(host.innerHTML, /class="av-award-overflow"[^>]*>\+1<\/span>/);
    assert.doesNotMatch(host.innerHTML, /\bon[a-z]+\s*=/i);
    assert.ok(listeners.includes('click'));
});
