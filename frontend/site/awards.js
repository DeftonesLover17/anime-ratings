const { escapeHtml: e, imageUrl } = require('../shared/dom');
const { catalogImageUrl } = require('../shared/catalog-media');
const { awardsFor } = require('../catalog/anime-awards');
const { resolveAnimeLogo } = require('./anime-logo-presentation');

const CROWN_HONORS = new Set([
    'Anime do Ano',
    'Filme do Ano',
    'Prêmio de Impacto Global',
]);

// Crisp vector Crunchyroll Anime Awards lockup: CRUNCHYROLL + AWARDS inherit
// currentColor while ANIME + the 4-point star swoosh take --award-brand.
function awardsWordmarkSvg(className, label = '') {
    const a11y = label ? `role="img" aria-label="${e(label)}"` : 'aria-hidden="true"';
    return `<svg class="${className}" viewBox="0 0 1853 240" fill="none" ${a11y} xmlns="http://www.w3.org/2000/svg"><g transform="matrix(6,0,0,6,-0.334,0)"><g transform="matrix(0.836285,0,0,0.836285,-124.591,35.427)"><path d="M325.674 4.99L338.916-28.101h3.051L355.14 4.99h-2.843l-4.091-10.089h-15.668l-4.09 10.089h-2.704zm7.626-12.51h14.143l-7.071-17.756z" fill="currentColor"/><path d="M353.684-28.101h2.772l9.082 29.728 9.221-29.728h2.704l8.944 29.728 9.221-29.728h2.704L387.932 4.99h-3.12l-8.805-28.921L367.202 4.99h-3.12z" fill="currentColor"/><path d="M397.776 4.99L411.018-28.101h3.051L427.242 4.99h-2.843l-4.091-10.089h-15.668l-4.09 10.089h-2.704zm7.626-12.51h14.143l-7.071-17.756z" fill="currentColor"/><path d="M432.233-28.101h12.617c6.518 0 10.746 3.766 10.746 9.618 0 5.851-3.19 8.407-8.181 9.147l8.319 14.259h-2.982l-8.042-13.788h-9.776V4.923h-2.634V-28.101zm2.634 2.354v14.595h9.776c4.992 0 8.25-2.892 8.25-7.264s-3.188-7.264-8.181-7.264h-9.845z" fill="currentColor"/><path d="M461.837 4.99V-28.101h9.914c10.815 0 17.194 6.457 17.194 16.545 0 10.089-6.31 16.546-17.194 16.546zm2.634-2.354h7.281c9.289 0 14.489-5.515 14.489-14.192 0-8.676-5.2-14.191-14.489-14.191h-7.281z" fill="currentColor"/><path d="M496.432-5.167c.347 4.91 4.229 8.138 9.984 8.138 5.754 0 9.221-2.556 9.221-6.793s-4.784-5.851-10.122-6.793c-5.478-.874-11.024-2.287-11.024-8.609s4.507-9.147 11.44-9.147c6.933 0 11.439 3.766 11.924 9.416h-2.703c-.555-4.304-4.091-7.062-9.221-7.062-5.131 0-8.805 2.421-8.805 6.726 0 4.305 4.506 5.582 9.776 6.457 5.685.942 11.439 2.556 11.439 8.811 0 6.255-4.714 9.349-11.924 9.349-7.21 0-12.341-4.237-12.688-10.425h2.704z" fill="currentColor"/></g><path d="M33.343 39.602V11.923h5.567l12.12 17.44V11.923h6.031v27.679h-5.567L39.374 22.162v17.44h-5.973zm30.562-27.679h6.089v27.679h-6.089zm13.048 0h8.061l7.887 20.309 7.655-20.309h7.887v27.679h-5.857V21.037l-7.423 18.565h-4.987l-7.423-18.565v18.565h-5.857V11.923zm38.391 0h19.138v5.12h-13.049v6.188h10.613v4.838h-10.613v6.414h13.512v5.12h-19.601zM.056 39.602h7.423l2.784-8.72c-3.306 1.35-6.611 3.207-9.279 5.851l-.928 2.813zM18.207 10.01l-9.221 1.913-7.365 22.841c3.016-3.319 6.379-5.795 9.801-7.539l2.784-8.72 2.088 6.582c1.798-.619 3.538-1.069 5.103-1.35.87-.169 1.45-1.013 1.16-1.857zm6.611 18.959c-.232-.788-1.044-1.294-1.856-1.181-1.45.169-3.422.45-5.567.9l3.48 10.858h7.423l-3.48-10.633zm6.437-5.007c-4.639.619-4.929 0-6.089-5.288.87 5.401.812 6.076-3.769 7.089-.058 0 0 .113 0 .113 4.175-.563 5.103 1.069 6.089 5.063 0 .056-.174-1.181-.174-1.238-.58-4.051-.174-4.669 4.001-5.626.058 0 0-.112 0-.112z" class="av-awards-brand-mark" fill="var(--award-brand, #ff6e1a)"/><path d="M10.431 2.982C10.431 1.181 11.533 0 13.388 0s2.436.844 2.61 2.138H14.664c-.174-.675-.638-1.069-1.334-1.069s-1.566.788-1.566 1.913c0 1.125.58 1.913 1.566 1.913.986 0 1.218-.45 1.392-1.069h1.276c-.174 1.294-1.218 2.138-2.668 2.138-1.45 0-2.9-1.181-2.9-2.982zM22.957 0h2.436c1.334 0 2.204.788 2.204 1.969 0 1.181-.406 1.35-1.044 1.632l1.218 2.25h-1.45l-1.044-1.969h-1.102V5.85h-1.276V0zm1.276 1.069v1.8h1.044c.638 0 .986-.338.986-.9s-.406-.9-.986-.9zM34.614 0h1.276v3.376c0 .956.348 1.406 1.16 1.406s1.218-.506 1.218-1.406V0h1.276v3.319c0 1.688-.87 2.588-2.494 2.588s-2.494-.9-2.494-2.588V0zM46.792 5.907V0h1.16l2.552 3.713V0h1.276v5.851H50.62L48.068 2.138v3.713h-1.276zM58.854 2.982c0-1.8 1.102-2.982 2.958-2.982s2.436.844 2.61 2.138H63.088c-.174-.675-.638-1.069-1.334-1.069s-1.566.788-1.566 1.913c0 1.125.58 1.913 1.566 1.913.986 0 1.218-.45 1.392-1.069h1.276c-.174 1.294-1.218 2.138-2.668 2.138-1.45 0-2.9-1.181-2.9-2.982zM71.322 0h1.276v2.363h2.378V0h1.276v5.851h-1.276V3.432h-2.378v2.419h-1.276zM83.037 0h1.508l1.334 2.419L87.328 0h1.45L86.574 3.657v2.194h-1.276V3.657L83.095 0zM95.505 0h2.436c1.334 0 2.203.788 2.203 1.969 0 1.181-.406 1.35-1.044 1.632l1.218 2.25H98.869l-1.044-1.969h-1.102V5.85h-1.276V0zm1.334 1.069v1.8h1.044c.638 0 .986-.338.986-.9s-.406-.9-.986-.9zM110.003 5.963c-1.798 0-3.016-1.294-3.016-2.982s1.218-2.982 3.016-2.982 3.015 1.294 3.015 2.982-1.217 2.982-3.015 2.982zm0-1.069c.986 0 1.682-.788 1.682-1.913s-.638-1.913-1.682-1.913-1.682.788-1.682 1.913.638 1.913 1.682 1.913zM120.035 5.907V0h1.276v4.782h2.378v1.069h-3.712zM130.648 5.907V0h1.276v4.782h2.377v1.069h-3.711z" fill="currentColor"/></g></svg>`;
}

function padTwo(value) {
    return String(value).padStart(2, '0');
}

function titleIdentityMarkup(anime) {
    const logo = anime && !anime.logoDisabled ? resolveAnimeLogo(anime) : null;
    if (logo && logo.url) {
        return `<div class="av-folio-logo-wrap" data-logo-tier="${e(logo.tier)}" data-logo-light="${Boolean(logo.lightTone)}">
            <img class="av-folio-clearlogo" src="${e(imageUrl(logo.url))}" width="${logo.width}" height="${logo.height}" alt="${e(anime.title)}">
            <p class="av-folio-title-sub">${e(anime.title)}</p>
        </div>`;
    }
    return `<h2 class="av-folio-title-text">${e(anime.title)}</h2>`;
}

function posterMarkup(anime) {
    const raw = catalogImageUrl(anime?.coverUrl || '');
    const safe = imageUrl(raw);
    if (!safe) return '';
    return `<figure class="av-folio-poster">
        <img src="${e(safe)}" alt="Pôster de ${e(anime.title)}" loading="eager">
    </figure>`;
}

function editionRangeLabel(years) {
    if (!years.length) return '';
    if (years.length === 1) return `EDIÇÃO ${years[0]}`;
    return `EDIÇÕES ${years[years.length - 1]} — ${years[0]}`;
}

function renderEditions(awards) {
    const years = [...new Set(awards.map(item => item.year))].sort((a, b) => {
        const aCrown = awards.some(item => item.year === a && CROWN_HONORS.has(item.category)) ? 1 : 0;
        const bCrown = awards.some(item => item.year === b && CROWN_HONORS.has(item.category)) ? 1 : 0;
        if (bCrown !== aCrown) return bCrown - aCrown;
        return b - a;
    });
    let globalIndex = 0;

    return years.map((year, editionIdx) => {
        const entries = awards.filter(item => item.year === year);
        const crowns = entries.filter(item => CROWN_HONORS.has(item.category));
        const supporting = entries.filter(item => !CROWN_HONORS.has(item.category));

        const crownMarkup = crowns.map((item) => {
            globalIndex += 1;
            const indexLabel = padTwo(globalIndex);
            const isGlobalImpact = item.category === 'Prêmio de Impacto Global';
            const kicker = isGlobalImpact ? 'HOMENAGEM ESPECIAL' : 'HONRARIA MÁXIMA';
            return `<article class="av-folio-crown" tabindex="0" data-award-idx="${indexLabel}" data-award-cat="${e(item.category)}" data-award-credit="${e(item.credit || `Cerimônia oficial ${year}`)}" data-award-year="${year}">
                <p class="av-folio-crown-kicker"><span>${indexLabel}</span><span>${kicker} · ${year}</span></p>
                <div class="av-folio-crown-stage">
                    <span class="av-folio-wreath av-folio-wreath--left" aria-hidden="true"></span>
                    <h3>${e(item.category)}</h3>
                    <span class="av-folio-wreath av-folio-wreath--right" aria-hidden="true"></span>
                </div>
                ${item.credit ? `<p class="av-folio-crown-credit">${e(item.credit)}</p>` : ''}
            </article>`;
        }).join('');

        const rollMarkup = supporting.map((item) => {
            globalIndex += 1;
            const indexLabel = padTwo(globalIndex);
            const creditText = item.credit || 'Vencedor da categoria';
            const isFallback = !item.credit;
            return `<li class="av-folio-row" tabindex="0" data-award-idx="${indexLabel}" data-award-cat="${e(item.category)}" data-award-credit="${e(item.credit || `Cerimônia oficial ${year}`)}" data-award-year="${year}">
                <span class="av-folio-row-num">${indexLabel}</span>
                <span class="av-folio-row-cat">${e(item.category)}</span>
                <span class="av-folio-row-credit${isFallback ? ' is-editorial-note' : ''}">${e(creditText)}</span>
                <span class="av-folio-row-mark" aria-hidden="true"></span>
            </li>`;
        }).join('');

        const countLabel = entries.length === 1 ? '01 LÁUREA' : `${padTwo(entries.length)} LÁUREAS`;

        return `<section class="av-folio-edition" id="av-folio-ed-${year}" data-edition-year="${year}" style="--ed-i:${editionIdx}">
            <div class="av-folio-edition-bar">
                <div class="av-folio-edition-id">
                    <h3>${year}</h3>
                    <span>${countLabel}</span>
                </div>
                <a class="av-folio-source" href="${e(entries[0].source)}" target="_blank" rel="noopener noreferrer">
                    <span>Resultado oficial ${year}</span>
                    <span class="av-folio-source-arrow" aria-hidden="true">↗</span>
                </a>
            </div>
            ${crownMarkup}
            ${rollMarkup ? `<ol class="av-folio-roll">${rollMarkup}</ol>` : ''}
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
    const years = [...new Set(awards.map(item => item.year))].sort((a, b) => {
        const aCrown = awards.some(item => item.year === a && CROWN_HONORS.has(item.category)) ? 1 : 0;
        const bCrown = awards.some(item => item.year === b && CROWN_HONORS.has(item.category)) ? 1 : 0;
        if (bCrown !== aCrown) return bCrown - aCrown;
        return b - a;
    });
    const chronoYears = [...years].sort((a, b) => b - a);
    const highlights = awards.slice(0, 3).map(({ year, label }) =>
        `<span class="av-award"><span>${e(label)}<small>${year}</small></span></span>`
    ).join('');
    const overflowCount = count > 3 ? `<span class="av-award-overflow" aria-hidden="true">+${count - 3}</span>` : '';
    const action = count === 1 ? 'Ver detalhes do prêmio' : `Ver os ${count} prêmios`;

    const lead = awards[0];
    const metaBits = [anime.season, anime.studio && anime.studio !== 'Desconhecido' ? anime.studio : ''].filter(Boolean);
    const yearsRail = years.length > 1 ? `<nav class="av-folio-years" aria-label="Edições premiadas">
        <span class="av-folio-years-label">Edições</span>
        <div>
            ${years.map((year, idx) => {
                const yrCount = awards.filter(a => a.year === year).length;
                return `<button type="button" class="av-folio-year-btn${idx === 0 ? ' is-active' : ''}" data-jump-year="${year}" aria-current="${idx === 0 ? 'true' : 'false'}">
                    <span>${year}</span>
                    <small>${padTwo(yrCount)}</small>
                </button>`;
            }).join('')}
        </div>
    </nav>` : '';

    host.innerHTML = `
        <button type="button" class="av-awards-trigger" aria-haspopup="dialog" aria-controls="av-awards-panel">
            ${awardsWordmarkSvg('av-awards-logo', 'Crunchyroll Anime Awards')}
            <span class="av-awards-row">${highlights}${overflowCount}</span>
            <span class="av-awards-link">
                <span>${action}</span>
                <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" aria-hidden="true">
                    <circle cx="15" cy="15" r="13" opacity=".42"/>
                    <circle class="av-awards-trace" cx="15" cy="15" r="13" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" transform="rotate(-90 15 15)"/>
                    <path stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" d="M9.75 15h10.5M15.75 10.5l4.5 4.5-4.5 4.5"/>
                </svg>
            </span>
        </button>
        <dialog id="av-awards-panel" class="av-folio" aria-labelledby="av-awards-heading" data-lenis-prevent>
            <div class="av-folio-backdrop-watermark" aria-hidden="true">
                ${awardsWordmarkSvg('av-folio-watermark-svg')}
            </div>
            <header class="av-folio-masthead">
                <div class="av-folio-masthead-brand">
                    ${awardsWordmarkSvg('av-folio-wordmark', 'Crunchyroll Anime Awards')}
                    <span class="av-folio-masthead-sep" aria-hidden="true"></span>
                    <span class="av-folio-masthead-meta">${e(editionRangeLabel(chronoYears))}</span>
                </div>
                <div class="av-folio-masthead-actions">
                    <span class="av-folio-total" id="av-awards-heading">${padTwo(count)} ${count === 1 ? 'Láurea' : 'Láureas'}</span>
                    <button type="button" class="av-folio-close" aria-label="Fechar prêmios" autofocus>
                        <span>Fechar</span>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
                            <path stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/>
                        </svg>
                    </button>
                </div>
            </header>
            <div class="av-folio-body">
                <aside class="av-folio-stage">
                    <div class="av-folio-identity">
                        ${titleIdentityMarkup(anime)}
                        ${metaBits.length ? `<p class="av-folio-anime-meta">${e(metaBits.join(' · '))}</p>` : ''}
                    </div>
                    <div class="av-folio-visual-block">
                        ${posterMarkup(anime)}
                        <div class="av-folio-spotlight" aria-live="polite">
                            <span class="av-folio-spotlight-kicker">Em destaque · <b id="av-folio-spot-idx">01 / ${padTwo(count)}</b></span>
                            <strong id="av-folio-spot-cat">${e(lead.category)}</strong>
                            <span id="av-folio-spot-credit">${e(lead.credit || `Cerimônia oficial ${lead.year}`)}</span>
                        </div>
                    </div>
                    ${yearsRail}
                </aside>
                <div class="av-folio-ledger" id="av-folio-ledger" data-lenis-prevent>
                    ${renderEditions(awards)}
                </div>
            </div>
        </dialog>`;

    const dialog = host.querySelector('#av-awards-panel');
    const trigger = host.querySelector('.av-awards-trigger');
    const closeBtn = dialog.querySelector('.av-folio-close');
    const ledger = dialog.querySelector('#av-folio-ledger');
    const clearlogo = dialog.querySelector('.av-folio-clearlogo');

    if (clearlogo) {
        clearlogo.addEventListener('error', () => {
            const wrap = clearlogo.closest('.av-folio-logo-wrap');
            if (!wrap) return;
            const fallback = dialog.ownerDocument.createElement('h2');
            fallback.className = 'av-folio-title-text';
            fallback.textContent = anime.title;
            wrap.replaceWith(fallback);
        }, { once: true });
    }

    const spotIdx = dialog.querySelector('#av-folio-spot-idx');
    const spotCat = dialog.querySelector('#av-folio-spot-cat');
    const spotCredit = dialog.querySelector('#av-folio-spot-credit');
    const totalPad = padTwo(count);

    function setSpotlight(item) {
        if (!item) return;
        spotIdx.textContent = `${item.dataset.awardIdx} / ${totalPad}`;
        spotCat.textContent = item.dataset.awardCat || '';
        spotCredit.textContent = item.dataset.awardCredit || '';
    }

    const yearButtons = [...dialog.querySelectorAll('.av-folio-year-btn')];
    function setActiveYear(year) {
        for (const btn of yearButtons) {
            const active = btn.dataset.jumpYear === String(year);
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-current', active ? 'true' : 'false');
        }
    }

    dialog.querySelectorAll('[data-award-idx]').forEach((item) => {
        const activate = () => {
            setSpotlight(item);
            if (item.dataset.awardYear) setActiveYear(item.dataset.awardYear);
        };
        item.addEventListener('pointerenter', activate);
        item.addEventListener('focus', activate);
    });

    yearButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const year = btn.dataset.jumpYear;
            const target = dialog.querySelector(`#av-folio-ed-${year}`);
            if (!target) return;
            setActiveYear(year);
            const reduced = typeof window !== 'undefined'
                && typeof window.matchMedia === 'function'
                && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            target.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
        });
    });

    if (ledger && yearButtons.length > 1) {
        const editions = [...dialog.querySelectorAll('.av-folio-edition')];
        ledger.addEventListener('scroll', () => {
            const top = ledger.getBoundingClientRect().top + 80;
            let current = editions[0];
            for (const sec of editions) {
                if (sec.getBoundingClientRect().top <= top) current = sec;
            }
            if (current) setActiveYear(current.dataset.editionYear);
        }, { passive: true });
    }

    trigger.addEventListener('click', () => {
        dialog.showModal();
        if (ledger) ledger.scrollTop = 0;
        dialog.scrollTop = 0;
        setActiveYear(years[0]);
        setSpotlight(dialog.querySelector('[data-award-idx]'));
    });

    closeBtn.addEventListener('click', () => dialog.close());
}

module.exports = { renderAwards };
