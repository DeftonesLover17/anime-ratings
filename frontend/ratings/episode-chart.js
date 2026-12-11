const { element, escapeHtml: e, formatScore, arrow } = require('../shared/dom');
const { parseScore } = require('./model');
const {
    buildEpisodeChartData,
    pageIndexForEpisode,
} = require('./episode-chart-model');

function detectViewport(browser) {
    const width = Number(browser?.innerWidth) || 1280;
    if (width <= 760) return 'mobile';
    if (width <= 1100) return 'tablet';
    return 'desktop';
}

function padEpisode(episode, total) {
    const digits = total >= 100 ? 3 : 2;
    return String(episode).padStart(digits, '0');
}

function voteLabel(count) {
    return count === 1 ? '1 voto' : `${count} votos`;
}

function createEpisodeChart(host, initialModel, shared = {}) {
    let model = initialModel;
    let disposed = false;
    let hoveredEpisode = null;
    let activeEpisode = Number(model.selectedEpisode) || 1;
    let viewport = detectViewport(window);
    let pageIndex = 0;
    let rafThumb = 0;
    let rafWave = 0;
    let waveTimer = 0;

    const identity = `${model.anime.id}:${model.profileId || ''}`;
    if (!shared.inspectedByAnime) shared.inspectedByAnime = new Map();
    let inspectedProfileId = shared.inspectedByAnime.get(model.anime.id) || model.profileId || '';
    let mode = shared.chartMode || (inspectedProfileId ? 'profile' : 'average');
    if (!inspectedProfileId) mode = 'average';
    let drawerOpen = false;

    const chevronSvg = '<svg class="av-ep-toggle-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    const checkSvg = '<svg class="av-ep-drawer-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

    const root = element(`<div class="av-ep-strip">
        <div class="av-ep-header">
            <div class="av-ep-heading-group">
                <span class="av-ep-eyebrow">Episódios</span>
                <span class="av-ep-divider" aria-hidden="true"></span>
                <span class="av-ep-meta" data-ep-meta></span>
            </div>
            <div class="av-ep-controls">
                <div class="av-ep-pager" data-ep-pager hidden>
                    <button type="button" class="av-ep-page-btn" data-ep-page="-1" aria-label="Bloco anterior de episódios">${arrow('left')}</button>
                    <span class="av-ep-page-label" data-ep-page-label></span>
                    <button type="button" class="av-ep-page-btn" data-ep-page="1" aria-label="Próximo bloco de episódios">${arrow('right')}</button>
                </div>
                <div class="av-ep-toggle-wrap" data-ep-toggle-wrap>
                    <div class="av-ep-friends-hint" data-ep-hint role="note">
                        <button type="button" class="av-ep-hint-trigger" data-ep-hint-trigger>Clique em <strong>Sua nota</strong> para ver também as notas dos amigos por episódio</button>
                        <button type="button" class="av-ep-hint-close" data-ep-hint-close aria-label="Fechar dica">×</button>
                    </div>
                    <div class="av-ep-toggle" role="tablist" aria-label="Origem das notas por episódio" data-ep-toggle>
                        <span class="av-ep-toggle-thumb" aria-hidden="true" data-ep-thumb></span>
                        <button type="button" class="av-ep-toggle-btn" role="tab" data-ep-mode="profile" aria-selected="false"></button>
                        <button type="button" class="av-ep-toggle-btn" role="tab" data-ep-mode="average" aria-selected="false">Média geral</button>
                    </div>
                    <div class="av-ep-friends-drawer" role="listbox" aria-label="Escolher avaliador" data-lenis-prevent="true" data-ep-drawer hidden></div>
                </div>
            </div>
        </div>
        <div class="av-ep-grid" role="group" aria-label="Notas por episódio" data-ep-grid></div>
        <div class="av-ep-inspect" role="status" aria-live="polite" data-ep-inspect></div>
    </div>`);

    const metaEl = root.querySelector('[data-ep-meta]');
    const pagerEl = root.querySelector('[data-ep-pager]');
    const pageLabelEl = root.querySelector('[data-ep-page-label]');
    const prevPageBtn = root.querySelector('[data-ep-page="-1"]');
    const nextPageBtn = root.querySelector('[data-ep-page="1"]');
    const toggleWrapEl = root.querySelector('[data-ep-toggle-wrap]');
    const hintEl = root.querySelector('[data-ep-hint]');
    const hintTriggerEl = root.querySelector('[data-ep-hint-trigger]');
    const hintCloseEl = root.querySelector('[data-ep-hint-close]');
    const toggleEl = root.querySelector('[data-ep-toggle]');
    const thumbEl = root.querySelector('[data-ep-thumb]');
    const profileBtn = root.querySelector('[data-ep-mode="profile"]');
    const averageBtn = root.querySelector('[data-ep-mode="average"]');
    const drawerEl = root.querySelector('[data-ep-drawer]');
    const gridEl = root.querySelector('[data-ep-grid]');
    const inspectEl = root.querySelector('[data-ep-inspect]');

    let latestData = null;

    const currentAnime = () => (typeof model.getAnime === 'function' ? model.getAnime() : model.anime) || model.anime;
    const getReviewers = () => (typeof model.getReviewers === 'function' ? model.getReviewers() : []);
    const activeReviewer = () => {
        const list = getReviewers();
        return list.find((r) => r.id === inspectedProfileId) || null;
    };
    const isViewingOwn = () => {
        const rev = activeReviewer();
        if (rev) return Boolean(rev.isOwn);
        const ownId = model.ownProfileId || model.profileId || '';
        return Boolean(inspectedProfileId) && inspectedProfileId === ownId;
    };
    const profileShortLabel = () => {
        if (isViewingOwn()) return 'Sua nota';
        const name = activeReviewer()?.name || model.profileName || 'Perfil';
        return `Nota de ${name}`;
    };
    const profileOwnerLabel = () => {
        if (isViewingOwn()) return 'Sua nota';
        return activeReviewer()?.name || model.profileName || 'Perfil';
    };

    function avatarMarkup(avatar, name) {
        if (avatar && (avatar.startsWith('data:') || avatar.startsWith('http'))) {
            return `<img class="av-ep-drawer-avatar-img" src="${e(avatar)}" width="24" height="24" alt="">`;
        }
        return `<span class="av-ep-drawer-avatar-fallback" aria-hidden="true">${e(avatar || (name || '?').slice(0, 1).toUpperCase())}</span>`;
    }

    function summaryText(reviewer) {
        if (reviewer.ratedCount > 0) {
            const countText = reviewer.totalEpisodes > 1
                ? `${reviewer.ratedCount}/${reviewer.totalEpisodes} eps`
                : 'Avaliado';
            return reviewer.overall !== null
                ? `${countText} · ${formatScore(reviewer.overall)}`
                : countText;
        }
        if (reviewer.overall !== null) {
            return `Geral ${formatScore(reviewer.overall)}`;
        }
        return 'Sem notas';
    }

    function setDrawerOpen(nextOpen) {
        const reviewers = getReviewers();
        const canOpen = reviewers.length > 1;
        drawerOpen = Boolean(nextOpen && canOpen);
        drawerEl.hidden = !drawerOpen;
        toggleWrapEl.classList.toggle('is-drawer-open', drawerOpen);
        if (canOpen) {
            profileBtn.setAttribute('aria-expanded', String(drawerOpen));
        } else {
            profileBtn.removeAttribute('aria-expanded');
        }
        if (drawerOpen) renderDrawer();
        syncHintVisibility?.();
    }

    function renderDrawer() {
        const reviewers = getReviewers();
        if (reviewers.length <= 1) {
            drawerEl.innerHTML = '';
            return;
        }
        const itemsHtml = reviewers.map((rev) => {
            const selected = rev.id === inspectedProfileId && mode === 'profile';
            const displayLabel = rev.isOwn ? 'Sua nota (Você)' : rev.name;
            return `<button type="button" class="av-ep-drawer-item${selected ? ' is-selected' : ''}" role="option" data-reviewer-id="${e(rev.id)}" aria-selected="${selected}">
                <span class="av-ep-drawer-avatar">${avatarMarkup(rev.avatar, rev.name)}</span>
                <span class="av-ep-drawer-info">
                    <span class="av-ep-drawer-name" style="color:${e(rev.color || 'var(--av-ink)')}">${e(displayLabel)}</span>
                    <span class="av-ep-drawer-meta">${e(summaryText(rev))}</span>
                </span>
                ${selected ? checkSvg : ''}
            </button>`;
        }).join('');
        drawerEl.innerHTML = `<div class="av-ep-drawer-head"><span>Avaliadores na obra</span><span>${reviewers.length}</span></div><div class="av-ep-drawer-list">${itemsHtml}</div>`;
    }

    function syncThumb() {
        if (disposed || !thumbEl || !toggleEl) return;
        cancelAnimationFrame(rafThumb);
        rafThumb = requestAnimationFrame(() => {
            if (disposed) return;
            const activeBtn = mode === 'average' || !model.profileId ? averageBtn : profileBtn;
            if (!activeBtn || activeBtn.hidden) {
                thumbEl.style.opacity = '0';
                return;
            }
            const x = activeBtn.offsetLeft;
            const w = activeBtn.offsetWidth;
            if (w > 0) {
                thumbEl.style.opacity = '1';
                thumbEl.style.width = `${w}px`;
                thumbEl.style.transform = `translate3d(${x}px, 0, 0)`;
            }
        });
    }

    function renderInspect(epNumber = hoveredEpisode) {
        if (!latestData || !inspectEl) return;
        if (epNumber !== null) {
            const item = latestData.episodes.find((entry) => entry.episode === epNumber);
            if (item) {
                const epTag = `EP ${padEpisode(item.episode, latestData.total)}`;
                const parts = [`<strong class="av-ep-inspect-ep">${epTag}</strong>`];

                if (latestData.mode === 'profile') {
                    if (item.profileScore !== null) {
                        parts.push(
                            `<span class="av-ep-inspect-primary" data-tone="${item.tone}">${e(profileOwnerLabel())}: <b>${formatScore(item.profileScore)}</b>${item.perfect ? ' ✦' : ''}</span>`,
                        );
                    } else if (item.watched) {
                        parts.push(`<span class="av-ep-inspect-muted">${e(profileOwnerLabel())}: assistido, sem nota</span>`);
                    } else {
                        parts.push(`<span class="av-ep-inspect-muted">${e(profileOwnerLabel())}: sem nota</span>`);
                    }
                    if (item.isFavorite) {
                        parts.push(`<span class="av-ep-inspect-best">★ Melhor episódio</span>`);
                    }
                    if (item.voteCount > 0 && item.averageScore !== null) {
                        parts.push(
                            `<span class="av-ep-inspect-secondary">Média geral: <b>${formatScore(item.averageScore)}</b> (${voteLabel(item.voteCount)})</span>`,
                        );
                    }
                    const ownId = model.ownProfileId || '';
                    if (!isViewingOwn() && ownId && ownId !== inspectedProfileId) {
                        const ownRaw = parseScore(currentAnime()?.ratings?.[ownId]?.episodeRatings?.[item.episode]);
                        if (typeof ownRaw === 'number') {
                            parts.push(`<span class="av-ep-inspect-secondary">Sua nota: <b>${formatScore(ownRaw)}</b></span>`);
                        }
                    }
                } else {
                    if (item.isFavorite) {
                        parts.push(`<span class="av-ep-inspect-best">★ Melhor episódio</span>`);
                    }
                    if (item.voteCount > 0 && item.averageScore !== null) {
                        parts.push(
                            `<span class="av-ep-inspect-primary" data-tone="${item.tone}">Média geral: <b>${formatScore(item.averageScore)}</b>${item.perfect ? ' ✦' : ''} <em>(${voteLabel(item.voteCount)})</em></span>`,
                        );
                    } else {
                        parts.push(`<span class="av-ep-inspect-muted">Média geral: sem avaliações</span>`);
                    }
                    if (latestData.hasProfile) {
                        if (item.profileScore !== null) {
                            parts.push(
                                `<span class="av-ep-inspect-secondary">${e(profileOwnerLabel())}: <b>${formatScore(item.profileScore)}</b></span>`,
                            );
                        } else if (item.watched) {
                            parts.push(`<span class="av-ep-inspect-secondary">${e(profileOwnerLabel())}: assistido</span>`);
                        }
                    }
                }

                inspectEl.innerHTML = parts.join('<span class="av-ep-inspect-sep" aria-hidden="true">·</span>');
                inspectEl.dataset.active = 'true';
                return;
            }
        }

        inspectEl.dataset.active = 'false';
        const { stats, total } = latestData;
        if (stats.profileOverallOnly !== null) {
            inspectEl.innerHTML = `<span class="av-ep-inspect-muted">Nota geral <b>${formatScore(stats.profileOverallOnly)}</b> registrada — sem notas individuais por episódio.</span>`;
            return;
        }
        if (stats.ratedCount === 0) {
            inspectEl.innerHTML = `<span class="av-ep-inspect-muted">${
                latestData.mode === 'profile' && !model.readOnly
                    ? 'Nenhum episódio avaliado ainda — clique em um episódio para começar.'
                    : 'Nenhuma nota individual por episódio registrada ainda.'
            }</span>`;
            return;
        }

        const summary = [];
        if (stats.favoriteEpisode) {
            summary.push(
                `<span class="av-ep-inspect-best">★ Melhor episódio: <b>E${padEpisode(stats.favoriteEpisode, total)}</b></span>`,
            );
        }
        if (stats.highest) {
            summary.push(
                `<span class="av-ep-inspect-muted">Pico: <b>E${padEpisode(stats.highest.episode, total)}</b> (${formatScore(stats.highest.score)})</span>`,
            );
        }
        if (stats.perfectCount > 0) {
            summary.push(
                `<span class="av-ep-inspect-perfect">✦ ${stats.perfectCount === 1 ? '1 nota 10' : `${stats.perfectCount} notas 10`}</span>`,
            );
        }
        summary.push(
            `<span class="av-ep-inspect-hint">${model.readOnly ? 'Clique em um episódio para ver no painel' : 'Clique em um episódio para avaliar'}</span>`,
        );
        inspectEl.innerHTML = summary.join('<span class="av-ep-inspect-sep" aria-hidden="true">·</span>');
    }

    function triggerWave() {
        if (disposed || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
        cancelAnimationFrame(rafWave);
        clearTimeout(waveTimer);
        gridEl.classList.remove('is-switching');
        void gridEl.offsetWidth;
        gridEl.classList.add('is-switching');
        rafWave = requestAnimationFrame(() => {
            if (!disposed) {
                waveTimer = setTimeout(() => {
                    waveTimer = 0;
                    if (!disposed) gridEl.classList.remove('is-switching');
                }, 420);
            }
        });
    }

    function render({ animate = false } = {}) {
        if (disposed) return;
        const anime = currentAnime();
        const reviewers = getReviewers();
        if (reviewers.length > 0 && !reviewers.some((r) => r.id === inspectedProfileId)) {
            inspectedProfileId = model.profileId || reviewers[0].id || '';
        }
        const data = buildEpisodeChartData(anime, {
            profileId: inspectedProfileId || model.profileId || '',
            mode,
            page: pageIndex,
            viewport,
        });
        latestData = data;

        if (!data.visible) {
            host.hidden = true;
            host.replaceChildren();
            return;
        }

        host.hidden = false;
        if (!host.contains(root)) host.replaceChildren(root);

        mode = data.mode;
        pageIndex = data.pageIndex;

        // Header meta
        if (data.mode === 'average') {
            metaEl.textContent = data.stats.raterCount > 0
                ? `${data.stats.ratedCount}/${data.total} com nota · ${data.stats.raterCount === 1 ? '1 avaliador' : `${data.stats.raterCount} avaliadores`}`
                : `${data.total} episódios`;
        } else {
            const ownerPrefix = isViewingOwn() ? '' : `${profileOwnerLabel()} · `;
            metaEl.textContent = data.stats.ratedCount > 0
                ? `${ownerPrefix}${data.stats.ratedCount}/${data.total} avaliados`
                : `${ownerPrefix}${data.total} episódios`;
        }

        // Toggle labels & drawer trigger state
        const labelText = profileShortLabel();
        const hasDrawer = reviewers.length > 1;
        profileBtn.innerHTML = `<span class="av-ep-toggle-label">${e(labelText)}</span>${hasDrawer ? chevronSvg : ''}`;
        profileBtn.title = hasDrawer ? `${labelText} — abrir gaveta de amigos` : labelText;
        profileBtn.hidden = !data.hasProfile;
        profileBtn.setAttribute('aria-selected', String(data.mode === 'profile'));
        if (hasDrawer) {
            profileBtn.setAttribute('aria-haspopup', 'listbox');
            profileBtn.setAttribute('aria-expanded', String(drawerOpen));
        } else {
            profileBtn.removeAttribute('aria-haspopup');
            profileBtn.removeAttribute('aria-expanded');
        }
        profileBtn.classList.toggle('is-active', data.mode === 'profile');
        if (drawerOpen) renderDrawer();

        averageBtn.setAttribute('aria-selected', String(data.mode === 'average'));
        averageBtn.classList.toggle('is-active', data.mode === 'average');

        // Pager (ONLY visible when episodes overflow capacity!)
        pagerEl.hidden = !data.layout.paginated;
        if (data.layout.paginated) {
            pageLabelEl.textContent = `${padEpisode(data.pageStart, data.total)}–${padEpisode(data.pageEnd, data.total)} / ${data.total}`;
            prevPageBtn.disabled = data.pageIndex <= 0;
            nextPageBtn.disabled = data.pageIndex >= data.layout.pageCount - 1;
        }

        // Grid geometry
        gridEl.style.setProperty('--ep-cols', String(data.layout.columns));
        gridEl.dataset.density = data.layout.density;
        gridEl.dataset.capped = String(Boolean(data.layout.cappedWidth));
        gridEl.dataset.mode = data.mode;

        const modeDescriptor = data.mode === 'average' ? 'média geral' : profileOwnerLabel();
        gridEl.innerHTML = data.episodes
            .map((item, idx) => {
                const epCode = padEpisode(item.episode, data.total);
                const scoreText = item.score !== null ? formatScore(item.score) : '—';
                const isSelected = item.episode === activeEpisode;
                const delayMs = Math.min(idx * 10, 180);
                const ariaDesc = item.score !== null
                    ? `Episódio ${item.episode}, ${modeDescriptor}: nota ${scoreText}${item.perfect ? ' perfeita' : ''}${item.isFavorite ? ', melhor episódio' : ''}`
                    : `Episódio ${item.episode}, ${modeDescriptor}: sem nota${item.isFavorite ? ', melhor episódio' : ''}`;
                const badgeMarkup = item.isFavorite
                    ? '<span class="av-ep-cell-crown" aria-hidden="true" title="Melhor episódio">★</span>'
                    : item.perfect
                      ? '<span class="av-ep-cell-star" aria-hidden="true">✦</span>'
                      : data.mode === 'profile' && item.watched && item.score === null
                        ? '<span class="av-ep-cell-seen" aria-hidden="true"></span>'
                        : '';
                return `<button type="button" class="av-ep-cell${isSelected ? ' is-selected' : ''}${item.isFavorite ? ' is-favorite-ep' : ''}" data-episode="${item.episode}" data-tone="${item.tone}" data-rated="${item.score !== null}" style="--ep-ratio:${item.ratio};--ep-delay:${delayMs}ms" aria-label="${e(ariaDesc)}">
                    <span class="av-ep-cell-bar" aria-hidden="true"></span>
                    <span class="av-ep-cell-wave" aria-hidden="true"></span>
                    <span class="av-ep-cell-head"><span class="av-ep-cell-num">E${epCode}</span>${badgeMarkup}</span>
                    <span class="av-ep-cell-score">${scoreText}</span>
                </button>`;
            })
            .join('');

        renderInspect(hoveredEpisode);
        syncThumb();
        if (animate) triggerWave();
    }

    function setMode(nextMode) {
        if (nextMode !== 'profile' && nextMode !== 'average') return;
        if (nextMode === 'profile' && !inspectedProfileId && !model.profileId) return;
        if (mode === nextMode) return;
        mode = nextMode;
        shared.chartMode = nextMode;
        hoveredEpisode = null;
        if (nextMode === 'average') setDrawerOpen(false);
        render({ animate: true });
    }

    function selectReviewer(nextId, animate = true) {
        if (!nextId) return;
        const changed = inspectedProfileId !== nextId || mode !== 'profile';
        inspectedProfileId = nextId;
        shared.inspectedByAnime.set(model.anime.id, nextId);
        mode = 'profile';
        shared.chartMode = 'profile';
        setDrawerOpen(false);
        if (changed) {
            hoveredEpisode = null;
            render({ animate });
        }
    }

    function changePage(delta) {
        if (!latestData?.layout.paginated) return;
        const next = Math.max(0, Math.min(latestData.layout.pageCount - 1, pageIndex + delta));
        if (next === pageIndex) return;
        pageIndex = next;
        hoveredEpisode = null;
        render({ animate: true });
    }

    // Event bindings
    profileBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const hasDrawer = getReviewers().length > 1;
        if (mode !== 'profile') {
            setMode('profile');
            if (event.target.closest('.av-ep-toggle-chevron') && hasDrawer) {
                setDrawerOpen(true);
            }
            return;
        }
        if (hasDrawer) setDrawerOpen(!drawerOpen);
    });
    averageBtn.addEventListener('click', () => setMode('average'));
    drawerEl.addEventListener('click', (event) => {
        const option = event.target.closest('[data-reviewer-id]');
        if (!option) return;
        selectReviewer(option.dataset.reviewerId, true);
    });

    const HINT_STORAGE_KEY = 'anivoid:ep-friends-hint-dismissed';
    let hintDismissed = false;
    try {
        hintDismissed = window.localStorage?.getItem(HINT_STORAGE_KEY) === '1';
    } catch (_) {}
    const syncHintVisibility = () => {
        if (!hintEl) return;
        hintEl.hidden = hintDismissed || drawerOpen;
    };
    const handleDocClick = (event) => {
        if (drawerOpen && !toggleWrapEl.contains(event.target)) {
            setDrawerOpen(false);
        }
    };
    hintTriggerEl?.addEventListener('click', () => {
        if (!drawerOpen && getReviewers().length > 0) {
            setDrawerOpen(true);
        } else {
            setMode('profile');
        }
    });
    hintCloseEl?.addEventListener('click', (event) => {
        event.stopPropagation();
        hintDismissed = true;
        try {
            window.localStorage?.setItem(HINT_STORAGE_KEY, '1');
        } catch (_) {}
        syncHintVisibility();
    });
    syncHintVisibility();
    const handleDocKeydown = (event) => {
        if (drawerOpen && event.key === 'Escape') {
            event.preventDefault();
            setDrawerOpen(false);
            profileBtn.focus();
        }
    };
    document.addEventListener('click', handleDocClick);
    document.addEventListener('keydown', handleDocKeydown);

    prevPageBtn.addEventListener('click', () => changePage(-1));
    nextPageBtn.addEventListener('click', () => changePage(1));

    gridEl.addEventListener('mouseover', (event) => {
        const cell = event.target.closest('.av-ep-cell');
        const nextEp = cell ? Number(cell.dataset.episode) : null;
        if (nextEp !== hoveredEpisode) {
            hoveredEpisode = nextEp;
            renderInspect(hoveredEpisode);
        }
    });

    gridEl.addEventListener('mouseleave', () => {
        if (hoveredEpisode !== null) {
            hoveredEpisode = null;
            renderInspect(null);
        }
    });

    gridEl.addEventListener('focusin', (event) => {
        const cell = event.target.closest('.av-ep-cell');
        if (!cell) return;
        hoveredEpisode = Number(cell.dataset.episode);
        renderInspect(hoveredEpisode);
    });

    gridEl.addEventListener('focusout', (event) => {
        if (!gridEl.contains(event.relatedTarget)) {
            hoveredEpisode = null;
            renderInspect(null);
        }
    });

    gridEl.addEventListener('keydown', (event) => {
        const cell = event.target.closest('.av-ep-cell');
        if (!cell) return;
        const cells = [...gridEl.querySelectorAll('.av-ep-cell')];
        const index = cells.indexOf(cell);
        if (index < 0) return;

        let targetIdx = -1;
        if (event.key === 'ArrowRight') targetIdx = index + 1;
        else if (event.key === 'ArrowLeft') targetIdx = index - 1;
        else if (event.key === 'Home') targetIdx = 0;
        else if (event.key === 'End') targetIdx = cells.length - 1;

        if (targetIdx >= 0 && targetIdx < cells.length) {
            event.preventDefault();
            cells[targetIdx].focus();
        }
    });

    gridEl.addEventListener('click', (event) => {
        const cell = event.target.closest('.av-ep-cell');
        if (!cell) return;
        const ep = Number(cell.dataset.episode);
        if (!Number.isFinite(ep) || ep < 1) return;
        activeEpisode = ep;
        hoveredEpisode = ep;
        gridEl.querySelectorAll('.av-ep-cell.is-selected').forEach((node) => node.classList.remove('is-selected'));
        cell.classList.add('is-selected');
        renderInspect(ep);
        model.onSelectEpisode?.(ep);
    });

    const handleResize = () => {
        if (disposed) return;
        const nextViewport = detectViewport(window);
        if (nextViewport !== viewport) {
            viewport = nextViewport;
            pageIndex = pageIndexForEpisode(activeEpisode, currentAnime()?.episodes, viewport);
            render({ animate: false });
        } else {
            syncThumb();
        }
    };

    window.addEventListener('resize', handleResize, { passive: true });

    // Always open on page 0 (Ep 01 onwards) so users see the start of the series first;
    // explicit workbench navigation or pager arrows move across later blocks.
    pageIndex = 0;
    render({ animate: false });

    return {
        identity,
        update(nextModel) {
            if (disposed) return;
            model = nextModel;
            if (!model.profileId) mode = 'average';
            if (Number.isFinite(Number(nextModel.selectedEpisode)) && Number(nextModel.selectedEpisode) > 0) {
                activeEpisode = Number(nextModel.selectedEpisode);
            }
            render({ animate: false });
        },
        setActiveEpisode(episode, followPage = false) {
            if (disposed) return;
            const ep = Number(episode);
            if (!Number.isFinite(ep) || ep < 1) return;
            activeEpisode = ep;
            if (followPage) {
                const neededPage = pageIndexForEpisode(ep, currentAnime()?.episodes, viewport);
                if (neededPage !== pageIndex) {
                    pageIndex = neededPage;
                    render({ animate: false });
                    return;
                }
            }
            gridEl.querySelectorAll('.av-ep-cell.is-selected').forEach((node) => node.classList.remove('is-selected'));
            const match = gridEl.querySelector(`.av-ep-cell[data-episode="${ep}"]`);
            if (match) match.classList.add('is-selected');
        },
        selectReviewer,
        destroy() {
            disposed = true;
            cancelAnimationFrame(rafThumb);
            cancelAnimationFrame(rafWave);
            clearTimeout(waveTimer);
            document.removeEventListener('click', handleDocClick);
            document.removeEventListener('keydown', handleDocKeydown);
            window.removeEventListener('resize', handleResize);
        },
    };
}

module.exports = { createEpisodeChart };
