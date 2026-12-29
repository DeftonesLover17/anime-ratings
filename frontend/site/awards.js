const { escapeHtml: e } = require('../shared/dom');
const { awardsFor } = require('../catalog/anime-awards');

function awardsByEdition(awards) {
    const years = [...new Set(awards.map(item => item.year))].sort((a,b) => b - a);
    return years.map(year => {
        const entries = awards.filter(item => item.year === year);
        const rows = entries.map(({ category, credit }) =>
            `<li>${e(category)}${credit ? `<small>${e(credit)}</small>` : ''}</li>`
        ).join('');
        return `<section>
            <div class="av-award-edition">
                <h3>${year}</h3>
                <a href="${e(entries[0].source)}" target="_blank" rel="noopener noreferrer">Ver resultado de ${year} ↗</a>
            </div>
            <ol>${rows}</ol>
        </section>`;
    }).join('');
}

function renderAwards(host, anime) {
    if (!host) return;
    const awards = awardsFor(anime);
    host.querySelector('dialog[open]')?.close();
    host.replaceChildren();
    host.hidden = !awards.length;
    if (host.hidden) return;

    const count = awards.length;
    const highlights = awards.slice(0, 3).map(({year,label}) =>
        `<span class="av-award"><span>${e(label)}<small>${year}</small></span></span>`
    ).join('');
    const action = count === 1 ? 'Ver detalhes do prêmio' : `Ver os ${count} prêmios`;
    host.innerHTML = `
        <button type="button" class="av-awards-trigger" aria-haspopup="dialog" aria-controls="av-awards-panel">
            <span class="av-awards-logo" role="img" aria-label="Crunchyroll Anime Awards"></span>
            <span class="av-awards-row">${highlights}</span>
            <span class="av-awards-link">
                <span>${action}</span>
                <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" aria-hidden="true">
                    <circle cx="15" cy="15" r="13" opacity=".42"/>
                    <circle class="av-awards-trace" cx="15" cy="15" r="13" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" transform="rotate(-90 15 15)"/>
                    <path stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" d="M9.75 15h10.5M15.75 10.5l4.5 4.5-4.5 4.5"/>
                </svg>
            </span>
        </button>
        <dialog id="av-awards-panel" aria-labelledby="av-awards-heading" data-lenis-prevent>
            <header>
                <div><p>${e(anime.title)}</p><h2 id="av-awards-heading">${count} ${count === 1 ? 'prêmio' : 'prêmios'}</h2></div>
                <button type="button" aria-label="Fechar prêmios" autofocus>×</button>
            </header>
            ${awardsByEdition(awards)}
            <footer>Crunchyroll Anime Awards</footer>
        </dialog>`;
    const dialog = host.querySelector('dialog');
    host.querySelector('.av-awards-trigger').onclick = () => {
        dialog.showModal();
        dialog.scrollTop = 0;
    };
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.onclick = event => {
        if (event.target !== dialog) return;
        const { left, top, right, bottom } = dialog.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
    };
}

module.exports = { renderAwards };
