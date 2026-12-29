const { ANIME_LOGO_CATALOG } = require('./anime-logos');
const { normalizeAnimeLogoKey } = require('../site/anime-logo-presentation');

// Year of the ceremony. The first edition predates the current results archive.
const sources = {
    2017: 'https://www.animeherald.com/2017/01/10/crunchyroll-unveils-winners-first-anime-awards/',
    2018: 'https://www.crunchyroll.com/it/news/latest/2018/2/25/la-notte-dei-crunchyroll-anime-awards-ecco-i-vincitori',
    2019: 'https://www.crunchyroll.com/pt-pt/news/latest/2019/2/16/crunchyroll-anime-awards-conhea-os-vencedores-de-cada-categoria',
    2020: 'https://www.crunchyroll.com/news/features/2020/2/15/winners-of-the-2020-anime-awards-updated-live',
    2021: 'https://www.crunchyroll.com/pt-br/news/latest/2021/2/19/perdeu-a-cerimnia-confira-todos-os-vencedores-do-anime-awards-2021',
    2022: 'https://www.crunchyroll.com/hi/news/latest/2022/2/9/meet-the-winners-of-this-years-anime-awards',
    2023: 'https://www.crunchyroll.com/news/latest/2023/3/3/anime-awards-2023-winners-anime-of-the-year',
    2024: 'https://www.crunchyroll.com/news/latest/2024/3/2/anime-awards-2024-winners-anime-of-the-year',
    2025: 'https://www.crunchyroll.com/pt-br/news/latest/2025/5/24/anime-awards-2025-lista-vencedores',
    2026: 'https://www.crunchyroll.com/pt-br/news/latest/2026/5/22/anime-awards-2026-lista-vencedores',
};

// Editorial order within each title determines the three featured categories.
// Each record is [ceremony, category, optional credit, optional compact label].
const wins = {
    'jujutsu-kaisen-season-2': [
        [2024,'Anime do Ano'], [2024,'Melhor Direção','Shota Goshozono'], [2024,'Melhor Fotografia'],
        [2024,'Melhor Anime de Ação'], [2024,'Melhor Design de Personagens'],
        [2024,'Melhor Personagem Coadjuvante','Satoru Gojo'],
        [2024,'Melhor Abertura','Where Our Blue Is · Tatsuya Kitani'], [2024,'Melhor Encerramento','Akari · Soshi Sakiyama'],
        [2024,'Melhor Voz em Japonês','Yuuichi Nakamura · Satoru Gojo'],
        [2024,'Melhor Dublagem em Português Brasileiro','Léo Rabelo · Satoru Gojo'],
        [2024,'Melhor Dublagem em Francês','Martial Le Minoux · Suguru Geto'],
        [2025,'Melhor Dublagem em Hindi','Lohit Sharma · Satoru Gojo'],
    ],
    'jujutsu-kaisen': [
        [2021,'Anime do Ano'], [2022,'Melhor Anime de Ação',null,'Melhor Ação'], [2022,'Melhor Garota','Nobara Kugisaki'],
        [2021,'Melhor Antagonista','Ryomen Sukuna'], [2021,'Melhor Encerramento','Lost in Paradise · ALI feat. AKLO'],
        [2022,'Melhor Luta','Yuji Itadori e Aoi Todo vs. Hanami'], [2022,'Melhor Design de Personagens','Tadashi Hiramatsu'],
        [2022,'Melhor Dublagem em Português Brasileiro','Léo Rabelo · Satoru Gojo'],
        [2022,'Melhor Dublagem em Alemão','René Dawn-Claude · Satoru Gojo'],
        [2023,'Melhor Dublagem em Italiano','Elisa Giorgio · Maki Zen’in'],
    ],
    'land-of-the-lustrous': [[2018,'Melhor CGI']],
    'erased': [[2017,'Melhor Drama'],[2017,'Melhor Vilão','Gaku Yashiro']],
    'sakamoto-days': [[2026,'Melhor Dublagem em Árabe','Tariq Obaid · Taro Sakamoto','Voz · Árabe']],
    'made-in-abyss': [[2018,'Anime do Ano'],[2018,'Melhor Trilha Sonora','Kevin Penkin','Trilha Sonora']],
    'your-name': [[2018,'Melhor Filme']],
    'violet-evergarden': [[2019,'Melhor Animação']],
    'mob-psycho-100': [[2017,'Melhor Ação'],[2017,'Melhor Luta','Shigeo vs. Koyama']],
    'mob-psycho-100-ii': [[2020,'Melhor Animação'],[2020,'Melhor Abertura','99.9 · MOB CHOIR feat. sajou no hana']],
    're-zero-starting-life-in-another-world': [[2017,'Melhor Garota','Rem']],
    'demon-slayer-kimetsu-no-yaiba': [[2020,'Anime do Ano'],[2020,'Melhor Luta','Tanjiro e Nezuko vs. Rui'],[2020,'Melhor Garoto','Tanjiro Kamado']],
    'demon-slayer-mugen-train': [[2022,'Melhor Filme'],[2022,'Melhor Dublagem em Espanhol Europeu','Marcel Navarro · Tanjiro','Voz · Espanhol'],[2022,'Melhor Dublagem em Russo','Islam Gandzhaev · Tanjiro','Voz · Russo']],
    'demon-slayer-mugen-tv': [[2022,'Melhor Animação'],[2022,'Melhor Trilha Sonora','Yuki Kajiura e Go Shiina','Trilha Sonora'],[2022,'Melhor Encerramento','Shirogane · LiSA','Encerramento'],[2022,'Melhor Dublagem em Francês','Enzo Ratsito · Tanjiro'],[2022,'Melhor Dublagem em Espanhol Latino','Irwin Daayán · Kyojuro Rengoku']],
    'demon-slayer-entertainment-district-arc': [
        [2023,'Melhor Direção','Haruo Sotozaki'],[2023,'Melhor Animação'],[2023,'Melhor Ação'],[2023,'Melhor Fantasia'],
        [2023,'Melhor Design de Personagens','Akira Matsushima'],[2023,'Melhor Dublagem em Espanhol Latino','Alejandro Orozco · Gyutaro'],
    ],
    'demon-slayer-swordsmith-village-arc': [[2024,'Melhor Animação'],[2024,'Melhor Direção de Arte',null,'Direção de Arte'],[2024,'Melhor Fantasia']],
    'demon-slayer-hashira-training-arc': [[2025,'Melhor Animação'],[2025,'Melhor Série Contínua',null,'Série Contínua']],
    'demon-slayer-infinity-castle': [
        [2026,'Filme do Ano'],[2026,'Melhor Trilha Sonora','Yuki Kajiura e Go Shiina','Trilha Sonora'],
        [2026,'Melhor Dublagem em Português Brasileiro','Charles Emmanuel · Akaza','Voz · Português'],
        [2026,'Melhor Dublagem em Inglês','Lucien Dodge · Akaza'],[2026,'Melhor Dublagem em Alemão','Gerrit Schmidt-Foß · Akaza'],
        [2026,'Melhor Dublagem em Espanhol Europeu','Carles Teruel · Akaza'],[2026,'Melhor Dublagem em Espanhol Latino','José Antonio Toledano · Akaza'],
    ],
    'solo-leveling': [
        [2025,'Anime do Ano'],[2025,'Melhor Série Nova',null,'Série Nova'],[2025,'Melhor Ação'],
        [2025,'Melhor Protagonista','Sung Jinwoo'],[2025,'Melhor Trilha Sonora','Hiroyuki Sawano'],[2025,'Melhor Encerramento','request · krage'],
        [2025,'Melhor Dublagem em Português Brasileiro','Charles Emmanuel · Sung Jinwoo'],
        [2025,'Melhor Dublagem em Espanhol Europeu','Masumi Mutsuda · Sung Jinwoo'],[2025,'Melhor Dublagem em Inglês','Aleks Le · Sung Jinwoo'],
    ],
    'solo-leveling-season-2': [[2026,'Melhor Animação'],[2026,'Melhor Ação']],
    'kaguya-sama-love-is-war': [[2020,'Melhor Comédia'],[2020,'Melhor Casal','Kaguya Shinomiya e Miyuki Shirogane'],[2020,'Melhor Encerramento','Chikatto Chika Chikaa · Konomi Kohara','Encerramento']],
    'vinland-saga': [[2020,'Melhor Drama']],
    // The franchise honor appears once, on the original series.
    'attack-on-titan': [[2025,'Prêmio de Impacto Global','Homenagem à franquia Attack on Titan','Impacto Global'],[2021,'Melhor Dublagem em Português Brasileiro','Lucas Almeida · Eren Jaeger','Voz · Português']],
    'attack-on-titan-season-3': [[2020,'Melhor Direção','Tetsuro Araki e Masashi Koizuka'],[2019,'Melhor Encerramento','Akatsuki no Requiem · Linked Horizon','Encerramento']],
    'attack-on-titan-the-final-season': [[2022,'Anime do Ano'],[2022,'Melhor Antagonista','Eren Jaeger','Antagonista'],[2022,'Melhor Abertura','My War · Shinsei Kamattechan'],[2022,'Melhor Voz em Japonês','Yuki Kaji · Eren Jaeger']],
    'attack-on-titan-the-final-season-part-2': [
        [2023,'Melhor Drama'],[2023,'Melhor Trilha Sonora','Kohta Yamamoto e Hiroyuki Sawano','Trilha Sonora'],[2023,'Melhor Abertura','The Rumbling · SiM'],
        [2023,'Melhor Música','The Rumbling · SiM'],[2023,'Melhor Protagonista','Eren Jaeger'],[2023,'Melhor Voz em Japonês','Yuki Kaji · Eren Jaeger'],
    ],
    'odd-taxi': [[2022,'Melhor Direção','Baku Kinoshita'],[2022,'Melhor Protagonista','Odokawa','Protagonista']],
    'cyberpunk-edgerunners': [[2023,'Anime do Ano'],[2023,'Melhor Dublagem em Inglês','Zach Aguilar · David Martinez','Voz · Inglês']],
    'hunter-x-hunter-2011': [[2023,'Melhor Dublagem em Árabe','Amal Hawija · Gon Freecss','Voz · Árabe']],
    'one-piece': [[2026,'Melhor Série Contínua',null,'Série Contínua'],[2024,'Melhor Protagonista','Monkey D. Luffy','Protagonista'],[2025,'Melhor Dublagem em Alemão','Daniel Schlauch · Monkey D. Luffy','Voz · Alemão'],[2024,'Melhor Série Contínua'],[2023,'Melhor Série Contínua']],
    'spy-x-family': [
        [2023,'Melhor Série Nova',null,'Série Nova'],[2023,'Melhor Comédia'],[2023,'Melhor Encerramento','Comedy · Gen Hoshino','Encerramento'],
        [2023,'Melhor Personagem Coadjuvante','Anya Forger'],[2023,'Personagem Mais Precioso','Anya Forger'],[2023,'Melhor Dublagem em Português Brasileiro','Nina Carvalho · Anya Forger'],
    ],
    'spy-x-family-part-2': [[2024,'Melhor Comédia'],[2024,'Personagem Mais Precioso','Anya Forger','Mais Precioso']],
    'chainsaw-man': [[2024,'Melhor Série Nova',null,'Série Nova'],[2024,'Melhor Dublagem em Inglês','Ryan Colt Levy · Denji','Voz · Inglês'],[2024,'Melhor Dublagem em Espanhol Latino','Emilio Treviño · Denji','Voz · América Latina'],[2024,'Melhor Dublagem em Espanhol Europeu','Joel Gómez Jimenez · Denji'],[2024,'Melhor Dublagem em Italiano','Mosè Singh · Denji'],[2024,'Melhor Dublagem em Alemão','Franziska Trunte · Power']],
    'chainsaw-man-reze-arc': [[2026,'Melhor Música','IRIS OUT · Kenshi Yonezu'],[2026,'Melhor Dublagem em Italiano','Mosè Singh · Denji','Voz · Italiano']],
    'bocchi-the-rock': [[2024,'Melhor Slice of Life',null,'Slice of Life']],
    'oshi-no-ko': [[2024,'Melhor Música','Idol · YOASOBI']],
    'frieren-beyond-journeys-end': [[2025,'Melhor Direção','Keiichiro Saito'],[2025,'Melhor Drama'],[2025,'Melhores Cenários',null,'Cenários'],[2025,'Melhor Personagem Coadjuvante','Fern']],
    'dandadan': [[2025,'Melhor Design de Personagens',null,'Personagens'],[2025,'Melhor Abertura','Otonoke · Creepy Nuts'],[2025,'Melhor Música','Otonoke · Creepy Nuts']],
    'dandadan-season-2': [[2026,'Melhor Comédia'],[2026,'Melhor Abertura','On The Way · AiNA THE END']],
    'makeine-too-many-losing-heroines': [[2025,'Melhor Slice of Life',null,'Slice of Life']],
    'kaiju-no-8': [[2025,'Melhor Dublagem em Francês','Adrien Antoine · Kafka Hibino','Voz · Francês']],
    'gachiakuta': [[2026,'Melhor Série Nova',null,'Série Nova'],[2026,'Melhor Design de Personagens',null,'Personagens'],[2026,'Melhores Cenários',null,'Cenários']],
    'apothecary-diaries-2': [[2026,'Melhor Direção','Akinori Fudesaka e Norihiro Naganuma'],[2026,'Melhor Drama'],[2026,'Melhor Protagonista','Maomao','Protagonista'],[2026,'Melhor Voz em Japonês','Aoi Yuki · Maomao'],[2026,'Melhor Dublagem em Hindi','Abhishek Sharma · Jinshi']],
    'apothecary-diaries': [[2025,'Melhor Voz em Japonês','Aoi Yuki · Maomao','Voz · Japonês']],
    'mha-final': [[2026,'Anime do Ano'],[2026,'Melhor Encerramento','I · BUMP OF CHICKEN','Encerramento'],[2026,'Melhor Personagem Coadjuvante','Katsuki Bakugo','Coadjuvante'],[2026,'Melhor Dublagem em Francês','Bastien Bourlé · Izuku Midoriya']],
    'jujutsu-kaisen-0': [[2023,'Melhor Filme'],[2023,'Melhor Dublagem em Alemão','Nicolás Artajo · Yuta Okkotsu','Voz · Alemão'],[2023,'Melhor Dublagem em Espanhol Europeu','Jaime Pérez de Sevilla · Yuta Okkotsu','Voz · Espanhol']],
    'spy-x-family-2': [[2025,'Personagem Mais Precioso','Anya Forger','Mais Precioso'],[2025,'Melhor Dublagem em Árabe','Hiba Snobar · Anya Forger','Voz · Árabe']],
    'spy-x-family-3': [[2026,'Melhor Slice of Life',null,'Slice of Life'],[2026,'Personagem Mais Precioso','Anya Forger','Mais Precioso']],
    'rezero-3': [[2026,'Melhor Isekai'],[2025,'Melhor Isekai']],
    'look-back': [[2025,'Filme do Ano'],[2025,'Melhor Dublagem em Italiano','Ilaria Pellicone · Kyomoto','Voz · Italiano']],
};

const titles = new Map();
const ids = new Map([
    ['a_1797135806398_58l2xs','erased'],
    ['a_1793159321289_969tws','sakamoto-days'],
]);
for (const { slug, title, aliases, ids: catalogIds } of ANIME_LOGO_CATALOG) {
    for (const id of catalogIds) ids.set(id, slug);
    for (const name of [title, ...aliases]) titles.set(normalizeAnimeLogoKey(name), slug);
}
const additionalTitles = {
    'erased': ['ERASED','Boku dake ga Inai Machi','僕だけがいない街'],
    'sakamoto-days': ['Sakamoto Days','サカモトデイズ'],
    'gachiakuta': ['Gachiakuta'],
    'apothecary-diaries': ['The Apothecary Diaries','Kusuriya no Hitorigoto','Diários de uma Apotecária'],
    'apothecary-diaries-2': ['The Apothecary Diaries Season 2','Kusuriya no Hitorigoto 2nd Season','Diários de uma Apotecária 2ª Temporada'],
    'mha-final': ['My Hero Academia Final Season','Boku no Hero Academia Final Season','My Hero Academia Season 8'],
    'jujutsu-kaisen-0': ['Jujutsu Kaisen 0','Jujutsu Kaisen 0 Movie'],
    'spy-x-family-2': ['Spy x Family Season 2','Spy x Family 2nd Season'],
    'spy-x-family-3': ['Spy x Family Season 3','Spy x Family 3rd Season'],
    'rezero-3': ['Re:ZERO -Starting Life in Another World- Season 3','Re:Zero kara Hajimeru Isekai Seikatsu 3rd Season'],
    'demon-slayer-mugen-tv': ['Demon Slayer: Kimetsu no Yaiba Mugen Train Arc','Kimetsu no Yaiba: Mugen Ressha-hen (TV)'],
    'demon-slayer-mugen-train': ['Kimetsu no Yaiba Movie: Mugen Ressha-hen'],
    'dandadan-season-2': ['Dan Da Dan Season 2','Dandadan 2nd Season','Dandadan Temporada 2'],
    'spy-x-family-part-2': ['Spy x Family Part 2','Spy x Family Season 1 Cour 2'],
    'mob-psycho-100-ii': ['Mob Psycho 100 II','Mob Psycho 100 Season 2'],
    'look-back': ['Look Back','ルックバック'],
    'jujutsu-kaisen': ['Jujutsu Kaisen Season 1','Jujutsu Kaisen 1ª Temporada','Jujutsu Kaisen (TV)'],
    'jujutsu-kaisen-season-2': ['Jujutsu Kaisen 2ª Temporada'],
    'frieren-beyond-journeys-end': ['Sousou no Frieren'],
    'odd-taxi': ['Odd Taxi'],
};
for (const [slug, names] of Object.entries(additionalTitles)) {
    for (const name of names) titles.set(normalizeAnimeLogoKey(name),slug);
}

function awardsFor(anime) {
    const key = normalizeAnimeLogoKey(anime.title);
    let slug = ids.get(String(anime.id)) || titles.get(key);
    // Both adaptations circulate under the same romanized title.
    if (key === 'kimetsunoyaibamugenresshahen' && !ids.has(String(anime.id))) {
        slug = Number(anime.episodes) === 7 ? 'demon-slayer-mugen-tv' : Number(anime.episodes) === 1 ? 'demon-slayer-mugen-train' : null;
    }
    const results = wins[slug] || [];
    // Some catalog entries combine both cours under the first season.
    const complete = slug === 'spy-x-family' && Number(anime.episodes) === 25
        ? results.concat(wins['spy-x-family-part-2']) : results;
    return complete.map(([year, category, credit, label]) => ({
        year, category, credit, label: label || category, source: sources[year],
    }));
}

module.exports = { awardsFor };
