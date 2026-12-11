const { createAwwwardsSelect } = require('../shared/custom-select');
const {
    element,
    escapeHtml: e,
    formatScore,
    scoreMarkup,
    arrow,
} = require('../shared/dom');
const { scoreColor } = require('../ui/rating-scale');
const {
    parseScore,
    episodeWatched,
    initialEpisode,
    episodeWindow,
} = require('./model');

function createWorkbench(host, initialModel, shared) {
    let model = initialModel;
    let disposed = false;
    let busy = false;
    let undo;
    const total = Math.max(0, Number(model.anime.episodes) || 0);
    const identity = model.anime.id + ':' + model.profileId;
    let selected = Math.min(
        total || 1,
        shared.selections.get(identity) ||
            initialEpisode(model.getRating(), total),
    );
    const draftKey = (episode) => identity + ':' + episode;
    if (!total) {
        host.innerHTML =
            '<p class="av-empty">Os episódios desta obra ainda não foram cadastrados.</p>';
        return { update() {}, destroy() {} };
    }
    let activeMode = 'episode'; // 'episode' | 'global'
    const root =
        element(`<div class="av-workbench ${total === 1 ? 'av-workbench-film' : ''}">
        <aside class="av-episode-index" aria-label="Selecionar episódio">
            <div class="av-rail-heading">
                <h3>Episódios</h3>
                <span>${String(total).padStart(2, '0')}</span>
            </div>
            
            <!-- Quick Entry Card: Nota Geral da Obra -->
            <button type="button" class="av-rail-global-btn" data-action="global-rating" aria-pressed="false" aria-label="Nota geral da obra">
                <span class="av-rail-global-icon">★</span>
                <span class="av-rail-global-info">
                    <span class="av-rail-global-title">Nota Geral da Obra</span>
                    <small class="av-rail-global-hint">Avaliar todos os ${total} eps</small>
                </span>
                <span class="av-rail-global-score" id="av-rail-global-score-val">—</span>
            </button>

            <!-- Atalho sutil para o Melhor Episódio eleito (só aparece quando definido) -->
            <button type="button" class="av-rail-best-btn" data-action="jump-best-ep" hidden>
                <span class="av-rail-best-label"><span class="av-rail-best-star" aria-hidden="true">✦</span><span>Melhor episódio</span></span>
                <span class="av-rail-best-ep" data-rail-best-ep>EP 01</span>
            </button>

            <div class="av-episode-buttons" role="group" aria-label="Índice de episódios" data-lenis-prevent="true"></div>
            <label class="av-mobile-picker">Selecionar episódio<select aria-label="Selecionar episódio para avaliar"></select></label>
            <div class="av-episode-pagination"><button type="button" data-page="-1" aria-label="Episódios anteriores">${arrow('left')}</button><span></span><button type="button" data-page="1" aria-label="Próximos episódios">${arrow('right')}</button></div>
            <p class="av-quiet">Uma nota por episódio.<br>Uma leitura que é só sua.</p>
        </aside>

        <div class="av-rating-editor">
            <!-- Mode Navigation Switcher -->
            <div class="av-workbench-nav">
                <div class="av-workbench-tabs" role="tablist">
                    <button type="button" class="av-wb-tab is-active" data-wb-mode="episode" role="tab" aria-selected="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="av-wb-tab-icon"><path d="M4 6h16M4 12h16M4 18h7"/></svg>
                        <span>Por Episódio</span>
                    </button>
                    <button type="button" class="av-wb-tab" data-wb-mode="global" role="tab" aria-selected="false">
                        <span class="av-wb-star-icon">★</span>
                        <span>Nota Geral da Obra</span>
                        <span class="av-wb-tab-pill" id="av-wb-global-pill">Definir</span>
                    </button>
                </div>
            </div>

            <!-- View 1: Episode Editor -->
            <div class="av-episode-editor-view">
                <div class="av-editor-heading"><div><p class="av-eyebrow">${total === 1 ? 'Registro de filme' : 'Registro de episódio'}</p><h3 id="av-editor-title"></h3></div><div class="av-editor-heading-controls"><button type="button" class="av-best-ep-btn" data-favorite-ep aria-pressed="false" hidden><svg class="av-best-ep-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.75l2.62 5.31 5.86.85-4.24 4.13 1 5.84L12 16.12l-5.24 2.76 1-5.84-4.24-4.13 5.86-.85L12 2.75z"/></svg><span data-favorite-label>Melhor episódio</span></button><label class="av-watched"><input type="checkbox"><span>Assistido</span></label></div></div>
                <form class="av-rating-form" novalidate><label for="av-score-input" class="av-score-label"></label><div class="av-score-row"><div><input id="av-score-input" name="score" type="text" inputmode="decimal" autocomplete="off" maxlength="5" placeholder="—" aria-describedby="av-score-help av-score-error"><span>/ 10</span></div><div class="av-step-buttons"><button type="button" data-step="-.1" aria-label="Diminuir nota em 0,1">−</button><button type="button" data-step=".1" aria-label="Aumentar nota em 0,1">+</button></div></div><input class="av-score-range" type="range" min=".1" max="10" step=".1" aria-label="Ajustar a nota"><div class="av-scale-labels"><span>0,1</span><span>Escala / 10</span><span>10</span></div><p id="av-score-help" class="av-quiet">Digite com vírgula ou ponto. Ajustes em passos de 0,1.</p><p id="av-score-error" class="av-field-error" role="alert"></p><div class="av-editor-actions"><button type="submit" class="av-button av-button-accent">Salvar nota ${arrow()}</button><button type="button" class="av-button av-button-outline av-button-remove-global" data-remove>Remover nota</button><button type="button" class="av-button av-button-outline" data-next>Próximo episódio ${arrow('right')}</button></div></form>
                <div class="av-save-feedback" role="status" aria-live="polite">${model.readOnly ? 'Você está consultando as notas de ' + e(model.profileName) + '.' : 'Sua avaliação fica vinculada à sua conta.'}</div><button class="av-text-link av-retry" type="button" hidden>Tentar sincronizar novamente</button>
                <section class="av-wb-friends" data-wb-friends="episode" aria-label="Avaliações dos amigos"></section>
            </div>

            <!-- View 2: Global Rating Studio -->
            <div class="av-global-editor-view" style="display: none;">
                <div class="av-editor-heading">
                    <div>
                        <p class="av-eyebrow">AVALIAÇÃO GLOBAL • OBRA COMPLETA</p>
                        <h3>Nota Geral da Obra</h3>
                    </div>
                    <div class="av-global-status-tag">
                        <span>★ Obra Completa (${total} eps)</span>
                    </div>
                </div>

                <p class="av-global-lead">
                    Defina uma nota única para o anime como um todo. Ideal para séries longas (ex: 50, 100 ou 1000 episódios), sem precisar avaliar episódio por episódio.
                </p>

                <form class="av-global-form" novalidate>
                    <label for="av-global-score-input" class="av-score-label">Sua nota para a obra completa</label>
                    
                    <div class="av-score-row">
                        <div>
                            <input id="av-global-score-input" name="globalScore" type="text" inputmode="decimal" autocomplete="off" maxlength="5" placeholder="—" aria-describedby="av-global-score-help av-global-score-error">
                            <span>/ 10</span>
                        </div>
                        <div class="av-step-buttons">
                            <button type="button" data-global-step="-.1" aria-label="Diminuir nota em 0,1">−</button>
                            <button type="button" data-global-step=".1" aria-label="Aumentar nota em 0,1">+</button>
                        </div>
                    </div>

                    <input class="av-score-range av-global-range" type="range" min=".1" max="10" step=".1" aria-label="Ajustar nota geral">
                    <div class="av-scale-labels"><span>0,1</span><span>Escala / 10</span><span>10</span></div>
                    <p id="av-global-score-help" class="av-quiet">Digite com vírgula ou ponto. Ajustes em passos de 0,1.</p>
                    <p id="av-global-score-error" class="av-field-error" role="alert"></p>

                    <div class="av-global-propagate-box">
                        <label class="av-global-check-label">
                            <input type="checkbox" id="av-global-propagate-check" checked>
                            <div class="av-global-check-text">
                                <strong>Aplicar esta nota a todos os episódios (${total} eps) e marcar como assistido</strong>
                                <small>Preenche o percurso de todos os episódios instantaneamente com esta nota e marca o anime como Concluído.</small>
                            </div>
                        </label>
                    </div>

                    <div class="av-editor-actions">
                        <button type="submit" class="av-button av-button-accent" id="av-global-submit-btn">
                            <span>Salvar Nota Geral</span>
                            ${arrow()}
                        </button>
                        <button type="button" class="av-button av-button-outline av-button-remove-global" id="av-global-remove-btn">
                            <span>Retirar Nota</span>
                        </button>
                        <button type="button" class="av-button av-button-outline" id="av-global-to-episodes-btn">
                            <span>Voltar aos Episódios</span>
                        </button>
                    </div>
                </form>

                <div class="av-global-feedback" role="status" aria-live="polite"></div>
                <section class="av-wb-friends" data-wb-friends="global" aria-label="Avaliações dos amigos na obra"></section>
            </div>
        </div>
    </div>`);
    host.replaceChildren(root);
    const $ = (selector) => root.querySelector(selector);
    const input = $('#av-score-input');
    const range = $('.av-score-range');
    const save = $('.av-rating-form [type=submit]');
    const feedback = $('.av-save-feedback');
    const checkbox = $('.av-watched input');
    const rail = $('.av-episode-buttons');
    const picker = $('.av-mobile-picker select');
    const customPicker = createAwwwardsSelect(picker, { triggerClass: 'av-episode-trigger', width: '100%', maxHeight: '300px' });
    const error = $('#av-score-error');
    const next = $('[data-next]');
    const retry = $('.av-retry');
    const bestEpBtn = $('[data-favorite-ep]');
    const bestEpLabel = $('[data-favorite-label]');
    const railBestBtn = $('[data-action="jump-best-ep"]');
    const railBestEpEl = $('[data-rail-best-ep]');
    const rating = () => model.getRating() || {};
    const favoriteEp = () => {
        const val = Number(rating().favoriteEpisode);
        return Number.isSafeInteger(val) && val >= 1 && val <= total ? val : null;
    };
    const committed = (episode) =>
        Number(rating().episodeRatings?.[episode]) > 0
            ? Number(rating().episodeRatings[episode])
            : null;
    const currentDraft = () =>
        shared.drafts.has(draftKey(selected))
            ? shared.drafts.get(draftKey(selected))
            : committed(selected) === null
              ? ''
              : formatScore(committed(selected));

    const globalInput = $('#av-global-score-input');
    const globalRange = $('.av-global-range');
    const globalSubmit = $('#av-global-submit-btn');
    const globalRemoveBtn = $('#av-global-remove-btn');
    const globalFeedback = $('.av-global-feedback');
    const globalError = $('#av-global-score-error');
    const globalRailBtn = $('.av-rail-global-btn');
    const epFriendsHost = $('[data-wb-friends="episode"]');
    const globalFriendsHost = $('[data-wb-friends="global"]');

    function friendAvatarHtml(avatar, name) {
        if (avatar && (avatar.startsWith('data:') || avatar.startsWith('http'))) {
            return `<img src="${e(avatar)}" width="44" height="44" alt="">`;
        }
        return `<span aria-hidden="true">${e(avatar || (name || '?').slice(0, 1).toUpperCase())}</span>`;
    }

    function renderFriendsSection(container, items, { heading, badge, noun, interactive }) {
        if (!container) return;
        if (!Array.isArray(items)) {
            container.hidden = true;
            container.replaceChildren();
            return;
        }
        container.hidden = false;
        if (items.length === 0) {
            container.innerHTML = `<div class="av-wb-friends-head"><span>${e(heading)}</span><span class="av-wb-friends-badge">${e(badge)}</span></div><p class="av-wb-friends-empty">Nenhum amigo avaliou ${e(noun)} ainda.</p>`;
            return;
        }
        const rows = items.map((item) => {
            const hasScore = typeof item.score === 'number';
            const perfect = hasScore && Math.round(item.score * 10) === 100;
            const scoreTone = hasScore
                ? (perfect ? 'var(--score-perfect, #f4cf6a)' : scoreColor(item.score).text)
                : 'var(--av-muted)';
            const subCopy = hasScore
                ? `avaliou ${e(noun)} com`
                : item.watched
                  ? 'marcou como assistido · sem nota'
                  : 'ainda não avaliou';
            const favBadge = item.isFavoriteEpisode
                ? '<span class="av-wb-friend-best" title="Eleito como o melhor episódio desta obra">✦ Melhor episódio</span>'
                : '';
            const jumpBadge = interactive
                ? '<span class="av-wb-friend-jump" aria-hidden="true">Ver faixa ↗</span>'
                : '';
            const scoreInner = hasScore
                ? `<span class="av-wb-friend-num">${formatScore(item.score)}</span><span class="av-wb-friend-scale">${perfect ? '✦' : '/10'}</span>`
                : '<span class="av-wb-friend-num">—</span>';
            const tag = interactive ? 'button' : 'div';
            const attrs = interactive
                ? `type="button" data-focus-friend="${e(item.id)}" title="Ver todas as notas de ${e(item.name)} na faixa de episódios"`
                : '';
            const rowStyle = `--friend-accent:${e(item.color || 'var(--av-accent)')};--friend-score-color:${scoreTone}`;
            return `<${tag} class="av-wb-friend-row${hasScore ? ' is-rated' : ''}${perfect ? ' is-perfect' : ''}${item.isFavoriteEpisode ? ' is-friend-best' : ''}${interactive ? ' is-interactive' : ''}" style="${rowStyle}" ${attrs}>
                <span class="av-wb-friend-avatar">${friendAvatarHtml(item.avatar, item.name)}</span>
                <span class="av-wb-friend-copy">
                    <span class="av-wb-friend-top"><strong class="av-wb-friend-name">${e(item.name)}</strong>${favBadge}${jumpBadge}</span>
                    <span class="av-wb-friend-sub${hasScore ? '' : ' is-muted'}">${subCopy}</span>
                </span>
                <span class="av-wb-friend-score${hasScore ? '' : ' is-empty'}">${scoreInner}</span>
            </${tag}>`;
        }).join('');
        container.innerHTML = `<div class="av-wb-friends-head"><span>${e(heading)}</span><span class="av-wb-friends-badge">${e(badge)}</span></div><div class="av-wb-friends-list">${rows}</div>`;
    }

    function refreshFriendsPanels() {
        if (typeof model.getFriendsEpisodeRatings === 'function') {
            const noun = total === 1 ? 'este filme' : 'este episódio';
            const heading = total === 1 ? 'Avaliações dos amigos neste filme' : 'Avaliações dos amigos neste episódio';
            const badge = total === 1 ? 'Filme' : `EP ${String(selected).padStart(2, '0')}`;
            renderFriendsSection(epFriendsHost, model.getFriendsEpisodeRatings(selected), {
                heading,
                badge,
                noun,
                interactive: total > 1 && typeof model.focusFriendInChart === 'function',
            });
        } else if (epFriendsHost) {
            epFriendsHost.hidden = true;
        }
        if (typeof model.getFriendsGeneralRatings === 'function') {
            renderFriendsSection(globalFriendsHost, model.getFriendsGeneralRatings(), {
                heading: 'Avaliações dos amigos na obra',
                badge: 'Obra completa',
                noun: 'esta obra',
                interactive: total > 1 && typeof model.focusFriendInChart === 'function',
            });
        } else if (globalFriendsHost) {
            globalFriendsHost.hidden = true;
        }
    }

    function paintGlobal() {
        const val = parseScore(globalInput.value);
        root.style.setProperty('--av-rating-color', scoreColor(val).text);
        const valid = val !== undefined;
        globalSubmit.disabled = busy || model.readOnly || !valid || val === null;
        const currentOverall = Number(rating().overall) > 0 ? Number(rating().overall) : null;
        const hasAnyRatings = currentOverall !== null || Object.values(rating().episodeRatings || {}).some(s => Number(s) > 0);
        if (globalRemoveBtn) {
            globalRemoveBtn.disabled = busy || model.readOnly || !hasAnyRatings;
        }
        globalInput.readOnly = model.readOnly;
        globalRange.disabled = model.readOnly;
        root.querySelectorAll('[data-global-step]').forEach((button) => {
            button.disabled = model.readOnly;
        });
        globalError.textContent = valid
            ? ''
            : 'Use uma nota de 0,1 a 10, com até uma casa decimal.';
        globalInput.setAttribute('aria-invalid', String(!valid));
        if (valid && val !== null) globalRange.value = val;
        globalRange.style.setProperty(
            '--av-fill',
            `${((Number(globalRange.value) - 0.1) / 9.9) * 100}%`,
        );
        globalRange.setAttribute(
            'aria-valuetext',
            val === null ? 'Sem nota' : valid ? formatScore(val) + ' de 10' : 'Nota inválida',
        );
    }

    function switchMode(newMode) {
        activeMode = newMode;
        const episodeView = $('.av-episode-editor-view');
        const globalView = $('.av-global-editor-view');
        const epTab = $('[data-wb-mode="episode"]');
        const globalTab = $('[data-wb-mode="global"]');

        if (activeMode === 'global') {
            if (episodeView) episodeView.style.display = 'none';
            if (globalView) globalView.style.display = 'block';
            if (epTab) {
                epTab.classList.remove('is-active');
                epTab.setAttribute('aria-selected', 'false');
            }
            if (globalTab) {
                globalTab.classList.add('is-active');
                globalTab.setAttribute('aria-selected', 'true');
            }
            if (globalRailBtn) globalRailBtn.setAttribute('aria-pressed', 'true');
            rail.querySelectorAll('[data-episode]').forEach(b => b.setAttribute('aria-pressed', 'false'));
            
            const currentOverall = Number(rating().overall) > 0 ? Number(rating().overall) : null;
            globalInput.value = currentOverall !== null ? formatScore(currentOverall) : '';
            globalRange.value = currentOverall || 5;
            paintGlobal();
            refreshFriendsPanels();
        } else {
            if (episodeView) episodeView.style.display = 'block';
            if (globalView) globalView.style.display = 'none';
            if (epTab) {
                epTab.classList.add('is-active');
                epTab.setAttribute('aria-selected', 'true');
            }
            if (globalTab) {
                globalTab.classList.remove('is-active');
                globalTab.setAttribute('aria-selected', 'false');
            }
            if (globalRailBtn) globalRailBtn.setAttribute('aria-pressed', 'false');
            const curBtn = rail.querySelector(`[data-episode="${selected}"]`);
            if (curBtn) curBtn.setAttribute('aria-pressed', 'true');
            paint();
        }
    }

    function paint() {
        if (activeMode === 'global') {
            paintGlobal();
            return;
        }
        const value = parseScore(input.value);
        root.style.setProperty('--av-rating-color', scoreColor(value).text);
        const valid = value !== undefined;
        const dirty = valid && value !== committed(selected);
        save.disabled = busy || model.readOnly || !dirty;
        $('[data-remove]').disabled =
            busy || model.readOnly || committed(selected) === null;
        checkbox.disabled = busy || model.readOnly;
        if (bestEpBtn) {
            bestEpBtn.disabled = busy || model.readOnly || typeof model.favoriteEpisode !== 'function';
        }
        input.readOnly = model.readOnly;
        range.disabled = model.readOnly;
        root.querySelectorAll('[data-step]').forEach((button) => {
            button.disabled = model.readOnly;
        });
        error.textContent = valid
            ? ''
            : 'Use uma nota de 0,1 a 10, com até uma casa decimal.';
        input.setAttribute('aria-invalid', String(!valid));
        if (valid && value !== null) range.value = value;
        range.style.setProperty(
            '--av-fill',
            `${((Number(range.value) - 0.1) / 9.9) * 100}%`,
        );
        range.setAttribute(
            'aria-valuetext',
            value === null
                ? 'Sem nota'
                : valid
                  ? formatScore(value) + ' de 10'
                  : 'Nota inválida',
        );
    }

    function refreshRail() {
        const fav = favoriteEp();
        const page = episodeWindow(selected, total);
        rail.innerHTML = page.episodes
            .map((episode) => {
                const isBest = fav === episode;
                const statusText = shared.drafts.has(draftKey(episode))
                    ? 'Rascunho'
                    : episodeWatched(rating(), episode)
                      ? 'Assistido'
                      : 'Ainda não assistido';
                const bestTag = isBest ? ' <b class="av-rail-best-tag">✦ Melhor</b>' : '';
                return `<button type="button" class="${isBest ? 'is-best-ep' : ''}" data-episode="${episode}" aria-pressed="${episode === selected}" aria-label="Episódio ${episode}, ${committed(episode) === null ? 'sem nota' : 'nota ' + formatScore(committed(episode))}${isBest ? ', eleito melhor episódio' : ''}"><span>${String(episode).padStart(2, '0')}</span><span>Episódio ${String(episode).padStart(2, '0')}<small>${statusText}${bestTag}</small></span>${scoreMarkup(committed(episode))}</button>`;
            })
            .join('');
        const allEpisodes = Array.from(
            { length: total },
            (_, index) => index + 1,
        );
        picker.innerHTML = allEpisodes
            .map(
                (episode) =>
                    `<option value="${episode}" ${episode === selected ? 'selected' : ''}>${fav === episode ? '★ ' : ''}Episódio ${String(episode).padStart(2, '0')} · ${formatScore(committed(episode))}</option>`,
            )
            .join('');
        customPicker?.sync();
        if (railBestBtn && railBestEpEl) {
            railBestBtn.hidden = total <= 1 || fav === null;
            if (fav !== null) {
                railBestEpEl.textContent = `EP ${String(fav).padStart(2, '0')} →`;
                railBestBtn.classList.toggle('is-current', activeMode === 'episode' && selected === fav);
                railBestBtn.title = `Ir para o Episódio ${String(fav).padStart(2, '0')} (eleito melhor episódio)`;
            }
        }
        $('[data-page="-1"]').disabled = page.start <= 1;
        $('[data-page="1"]').disabled = page.end >= total;
        $('.av-episode-pagination span').textContent =
            `${page.start}–${page.end} / ${total}`;
        
        const overallScore = Number(rating().overall) > 0 ? Number(rating().overall) : null;
        const globalValEl = $('#av-rail-global-score-val');
        if (globalValEl) globalValEl.textContent = overallScore !== null ? formatScore(overallScore) : '—';
        const globalPillEl = $('#av-wb-global-pill');
        if (globalPillEl) globalPillEl.textContent = overallScore !== null ? formatScore(overallScore) : 'Definir';
        const activeBtn = rail.querySelector(`[data-episode="${selected}"]`);
        if (activeBtn) {
            activeBtn.scrollIntoView({ block: 'nearest' });
        }
    }

    function refreshEditor() {
        $('#av-editor-title').textContent =
            total === 1
                ? 'A sua nota para o filme.'
                : `Episódio ${String(selected).padStart(2, '0')}`;
        $('.av-score-label').textContent =
            total === 1
                ? 'Como essa história ficou com você?'
                : `Sua nota para o episódio ${String(selected).padStart(2, '0')}`;
        input.value = currentDraft();
        range.value = committed(selected) || 5;
        checkbox.checked = episodeWatched(rating(), selected);
        checkbox.setAttribute(
            'aria-label',
            total === 1
                ? 'Filme assistido'
                : `Assistido até o episódio ${selected}`,
        );
        checkbox.title =
            'Marcar inclui os episódios anteriores. Desmarcar também desmarca os posteriores.';
        next.hidden = total === 1;
        next.disabled = selected >= total;
        if (bestEpBtn && bestEpLabel) {
            const fav = favoriteEp();
            const isCurrentFav = fav === selected;
            const canUseFav = total > 1 && (!model.readOnly ? typeof model.favoriteEpisode === 'function' : isCurrentFav);
            bestEpBtn.hidden = !canUseFav;
            bestEpBtn.classList.toggle('is-active', isCurrentFav);
            bestEpBtn.setAttribute('aria-pressed', String(isCurrentFav));
            bestEpLabel.textContent = isCurrentFav
                ? 'Melhor episódio'
                : fav !== null
                  ? 'Eleger este como melhor'
                  : 'Indicar melhor episódio';
            bestEpBtn.title = isCurrentFav
                ? 'Este é o seu melhor episódio desta obra. Clique para remover a indicação.'
                : fav !== null
                  ? `Substituir EP ${String(fav).padStart(2, '0')} e eleger o Episódio ${String(selected).padStart(2, '0')} como o melhor episódio`
                  : `Indicar o Episódio ${String(selected).padStart(2, '0')} como o melhor episódio da obra`;
        }
        paint();
        refreshFriendsPanels();
    }

    function select(episode, animate) {
        activeMode = 'episode';
        selected = Math.max(1, Math.min(total, Number(episode) || 1));
        shared.selections.set(identity, selected);
        refreshRail();
        refreshEditor();
        switchMode('episode');
        model.selected?.(selected);
        if (animate)
            shared.animate(
                $('.av-rating-form'),
                [
                    { opacity: 0.45, transform: 'translateY(7px)' },
                    { opacity: 1, transform: 'none' },
                ],
                {
                    channel: 'rating-editor',
                    duration: 180,
                    easing: 'cubic-bezier(.22,1,.36,1)',
                },
            );
    }

    function draft(value) {
        input.value = value;
        if (parseScore(value) === committed(selected))
            shared.drafts.delete(draftKey(selected));
        else shared.drafts.set(draftKey(selected), value);
        paint();
    }
    function showResult(result, message) {
        const synced = result?.synced !== false;
        feedback.textContent = synced
            ? message + ' Sincronizada com sua conta.'
            : message + ' Salva neste dispositivo; a sincronização falhou.';
        retry.hidden = synced;
    }

    async function commit(value) {
        if (busy || model.readOnly || value === undefined) return;
        const episode = selected;
        const key = draftKey(episode);
        const captured = shared.drafts.get(key);
        undo = { episode, value: committed(episode) };
        busy = true;
        paint();
        feedback.textContent = 'Salvando sua avaliação…';
        retry.hidden = true;
        try {
            const result = await model.rate(episode, value);
            if (disposed) return;
            if (shared.drafts.get(key) === captured) shared.drafts.delete(key);
            showResult(
                result,
                value === null
                    ? 'Nota removida.'
                    : 'Nota ' + formatScore(value) + ' salva.',
            );
            refreshRail();
            refreshEditor();
        } catch (_) {
            if (!disposed) {
                feedback.textContent =
                    'Não foi possível salvar. Seu rascunho foi mantido.';
                retry.hidden = false;
            }
        } finally {
            busy = false;
            if (!disposed) paint();
        }
    }

    input.addEventListener('input', () => draft(input.value));
    range.addEventListener('input', () =>
        draft(formatScore(Number(range.value))),
    );
    root.querySelectorAll('[data-step]').forEach((button) =>
        button.addEventListener('click', () =>
            draft(
                formatScore(
                    Math.max(
                        0.1,
                        Math.min(
                            10,
                            (parseScore(input.value) || 0) +
                                Number(button.dataset.step),
                        ),
                    ),
                ),
            ),
        ),
    );
    $('.av-rating-form').addEventListener('submit', (event) => {
        event.preventDefault();
        commit(parseScore(input.value));
    });
    // Global Rating rail button & tab listeners
    if (globalRailBtn) {
        globalRailBtn.addEventListener('click', () => {
            switchMode('global');
        });
    }

    $('[data-wb-mode="episode"]')?.addEventListener('click', () => {
        switchMode('episode');
    });

    $('[data-wb-mode="global"]')?.addEventListener('click', () => {
        switchMode('global');
    });

    $('#av-global-to-episodes-btn')?.addEventListener('click', () => {
        switchMode('episode');
    });

    globalRemoveBtn?.addEventListener('click', async () => {
        if (busy || model.readOnly) return;
        const currentOverall = Number(rating().overall) > 0 ? Number(rating().overall) : null;
        const hasAnyRatings = currentOverall !== null || Object.values(rating().episodeRatings || {}).some(s => Number(s) > 0);
        if (!hasAnyRatings) return;

        busy = true;
        paintGlobal();
        globalFeedback.textContent = 'Retirando nota da obra…';
        try {
            await model.general(null);
            if (!disposed) {
                globalInput.value = '';
                globalRange.value = 5;
                refreshRail();
                refreshEditor();
                globalFeedback.textContent = 'Nota da obra retirada com sucesso.';
            }
        } catch (err) {
            if (!disposed) {
                globalFeedback.textContent = 'Não foi possível retirar a nota. Tente novamente.';
            }
        } finally {
            busy = false;
            if (!disposed) paintGlobal();
        }
    });

    globalInput?.addEventListener('input', () => paintGlobal());
    globalRange?.addEventListener('input', () => {
        globalInput.value = formatScore(Number(globalRange.value));
        paintGlobal();
    });

    root.querySelectorAll('[data-global-step]').forEach((button) =>
        button.addEventListener('click', () => {
            const cur = parseScore(globalInput.value) || 5;
            const nextVal = Math.max(0.1, Math.min(10, cur + Number(button.dataset.globalStep)));
            globalInput.value = formatScore(nextVal);
            paintGlobal();
        })
    );

    $('.av-global-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy || model.readOnly) return;
        const val = parseScore(globalInput.value);
        if (val === undefined || val === null) {
            globalError.textContent = 'Use uma nota válida de 0,1 a 10.';
            return;
        }
        globalError.textContent = '';
        const applyToAll = $('#av-global-propagate-check')?.checked !== false;
        busy = true;
        paintGlobal();
        globalFeedback.textContent = 'Salvando avaliação geral…';
        try {
            const result = await model.general(val, applyToAll);
            if (!disposed) {
                refreshRail();
                refreshEditor();
                globalFeedback.textContent = applyToAll
                    ? `Nota geral ${formatScore(val)} aplicada com sucesso a todos os ${total} episódios!`
                    : `Nota geral ${formatScore(val)} registrada com sucesso!`;
            }
        } catch (err) {
            if (!disposed) {
                globalFeedback.textContent = 'Não foi possível salvar a nota geral. Tente novamente.';
            }
        } finally {
            busy = false;
            if (!disposed) paintGlobal();
        }
    });

    rail.addEventListener('click', (event) => {
        const button = event.target.closest('[data-episode]');
        if (button) select(button.dataset.episode, event.detail > 0);
    });
    picker.addEventListener('change', () => select(picker.value, false));
    root.querySelectorAll('[data-page]').forEach((button) =>
        button.addEventListener('click', () =>
            select(selected + Number(button.dataset.page) * 40, false),
        ),
    );
    next.addEventListener('click', (event) =>
        select(selected + 1, event.detail > 0),
    );
    $('[data-remove]').addEventListener('click', () => {
        draft('');
        commit(null);
    });
    checkbox.addEventListener('change', async () => {
        const episode = selected;
        const removesNotes =
            !checkbox.checked &&
            Object.keys(rating().episodeRatings || {}).some(
                (key) => Number(key) >= episode,
            );
        if (
            removesNotes &&
            !window.confirm(
                'Desmarcar este episódio também remove suas notas e as dos episódios seguintes. Continuar?',
            )
        ) {
            checkbox.checked = true;
            return;
        }
        busy = true;
        paint();
        try {
            const result = await model.watch(episode, checkbox.checked);
            if (!disposed) {
                showResult(result, 'Progresso atualizado.');
                refreshRail();
                refreshEditor();
            }
        } catch (_) {
            if (!disposed)
                feedback.textContent =
                    'Não foi possível atualizar o progresso.';
        } finally {
            busy = false;
            if (!disposed) paint();
        }
    });
    retry.addEventListener('click', async () => {
        retry.disabled = true;
        try {
            showResult(await model.retry(), 'Dados salvos.');
        } finally {
            if (!disposed) retry.disabled = false;
        }
    });
    if (railBestBtn) {
        railBestBtn.addEventListener('click', (event) => {
            const fav = favoriteEp();
            if (fav !== null) select(fav, event.detail > 0);
        });
    }
    if (bestEpBtn) {
        bestEpBtn.addEventListener('click', async () => {
            if (busy || model.readOnly || typeof model.favoriteEpisode !== 'function') return;
            const episode = selected;
            const isRemoving = favoriteEp() === episode;
            busy = true;
            paint();
            feedback.textContent = isRemoving
                ? 'Removendo indicação de melhor episódio…'
                : `Indicando Episódio ${String(episode).padStart(2, '0')} como melhor episódio…`;
            retry.hidden = true;
            try {
                const result = await model.favoriteEpisode(isRemoving ? null : episode);
                if (disposed) return;
                showResult(
                    result,
                    isRemoving
                        ? 'Indicação de melhor episódio removida.'
                        : `Episódio ${String(episode).padStart(2, '0')} eleito como o melhor episódio.`,
                );
                refreshRail();
                refreshEditor();
                if (!isRemoving) {
                    shared.animate(
                        bestEpBtn,
                        [
                            { transform: 'scale(0.95)' },
                            { transform: 'scale(1.04)' },
                            { transform: 'scale(1)' },
                        ],
                        {
                            channel: 'best-ep-pop',
                            duration: 280,
                            easing: 'cubic-bezier(.22,1,.36,1)',
                        },
                    );
                }
            } catch (_) {
                if (!disposed) {
                    feedback.textContent = 'Não foi possível salvar a indicação de melhor episódio.';
                    retry.hidden = false;
                }
            } finally {
                busy = false;
                if (!disposed) paint();
            }
        });
    }
    root.addEventListener('click', (event) => {
        const friendBtn = event.target.closest('[data-focus-friend]');
        if (friendBtn) {
            model.focusFriendInChart?.(friendBtn.dataset.focusFriend);
        }
    });
    refreshRail();
    refreshEditor();
    model.selected?.(selected);
    return {
        identity,
        selectEpisode(episode, animate = true) {
            if (disposed) return;
            select(episode, animate);
        },
        update(nextModel) {
            model = nextModel;
            refreshRail();
            if (!root.contains(document.activeElement)) refreshEditor();
            else refreshFriendsPanels();
        },
        destroy() {
            disposed = true;
            customPicker?.destroy();
        },
    };
}

module.exports = { createWorkbench };
