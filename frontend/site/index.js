const discovery = require('./discovery');
const studios = require('./studios');
const { createScenes } = require('./scenes');
const { createNavigation } = require('./navigation');
const { createWorkbench } = require('../ratings/workbench');
const { createEpisodeChart } = require('../ratings/episode-chart');
const { createConversation } = require('../community/conversation');
const { createProjectAdapter } = require('./project-adapter');
const { mountDetailShell } = require('./detail-shell');
const { createSnow } = require('./snow');
const { scoreMarkup } = require('../shared/dom');

function createSite(browser, animate) {
    const scenes = createScenes(browser, animate);
    const navigation = createNavigation(browser, scenes);
    const revealCleanups = new WeakMap();
    const ratingState = { drafts: new Map(), selections: new Map(), animate, chartMode: '' };
    const textDrafts = new Map();
    let workbench;
    let episodeChart;
    let conversation;
    let conversationModel;
    let selectedEpisode = 1;
    let viewerId = () => '';

    function reveal(root) {
        if (!root) return;
        revealCleanups.get(root)?.();
        revealCleanups.set(root, scenes.reveal(root));
    }

    function mount() {
        browser.document.body.classList.add('av-app');
        if (browser.document.documentElement?.dataset && !browser.document.documentElement.dataset.season) {
            browser.document.documentElement.dataset.season = 'christmas';
        }
        const snow = createSnow(browser);
        const snowToggle = browser.document.getElementById('av-snow-toggle');
        const syncSnowToggle = () => {
            if (!snowToggle) return;
            const paused = snow.isPaused();
            snowToggle.setAttribute('aria-pressed', String(paused));
            const label = snowToggle.querySelector('span:last-child');
            if (label) label.textContent = paused ? 'Neve pausada' : 'Neve ativa';
        };
        if (snowToggle) {
            syncSnowToggle();
            snowToggle.addEventListener('click', () => {
                snow.setPaused(!snow.isPaused());
                syncSnowToggle();
            });
        }
        browser.addEventListener('beforeunload', (event) => {
            if (!viewerId() || (!ratingState.drafts.size && !textDrafts.size))
                return;
            event.preventDefault();
            event.returnValue = '';
        });
        mountDetailShell(
            browser.document.getElementById('anime-detail-page'),
            scenes.finish,
        );
        const nav = browser.document.getElementById('main-nav');
        nav?.querySelectorAll('[data-av-nav]').forEach((link) =>
            link.addEventListener('click', (event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                event.preventDefault();
                const disclosure = link.closest('details');
                if (disclosure) disclosure.open = false;
                if (link.dataset.avNav === 'studios')
                    browser.switchTabToStudio(null, event.detail > 0);
                else if (link.dataset.avNav === 'featured')
                    browser.switchTabToFeatured();
                else browser.switchTabToAll('#anime-grid-section', true);
            }),
        );
        const splash = browser.document.getElementById('splash-screen');
        const gate = browser.document.getElementById('registration-gate');
        let entered = false;
        const enter = () => {
            if (
                entered ||
                !splash ||
                browser.getComputedStyle(splash).display !== 'none' ||
                (gate && browser.getComputedStyle(gate).display !== 'none')
            )
                return;
            entered = true;
            observer.disconnect();
            reveal(browser.document.getElementById('featured-banner-wrapper'));
            reveal(browser.document.getElementById('anime-grid-section'));
            const snapToHero = () => {
                if (!browser.location.hash || browser.location.hash === '#featured-banner-wrapper' || browser.location.hash === '#anime-grid-section') {
                    if (browser.lenis?.scrollTo) {
                        try { browser.lenis.scrollTo(0, { immediate: true, force: true }); } catch (_) {}
                    }
                    if (typeof browser.scrollTo === 'function') {
                        try { browser.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (_) {}
                    }
                    if (browser.document?.documentElement) {
                        browser.document.documentElement.scrollTop = 0;
                    }
                    if (browser.document?.body) {
                        browser.document.body.scrollTop = 0;
                    }
                }
            };
            snapToHero();
            navigation.applyRoute(true);
            snapToHero();
            snow.gust();
        };
        const observer = new browser.MutationObserver(enter);
        if (splash)
            observer.observe(splash, {
                attributes: true,
                attributeFilter: ['class', 'style'],
            });
        if (gate)
            observer.observe(gate, {
                attributes: true,
                attributeFilter: ['class', 'style'],
            });
        enter();
    }

    function renderWorkbench(host, model) {
        const identity = model.anime.id + ':' + model.profileId;
        const augmented = {
            ...model,
            focusFriendInChart(friendId) {
                if (!episodeChart || !episodeChart.identity.startsWith(model.anime.id + ':')) return;
                episodeChart.selectReviewer?.(friendId, true);
                const chartEl = browser.document.getElementById('av-episode-chart');
                if (!chartEl) return;
                const reduced = browser.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
                if (browser.lenis && !reduced) {
                    try {
                        browser.lenis.scrollTo(chartEl, { offset: -88, duration: 0.9 });
                        return;
                    } catch (_) {}
                }
                chartEl.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'center' });
            },
            selected(episode) {
                selectedEpisode = episode;
                if (episodeChart && episodeChart.identity.startsWith(model.anime.id + ':')) {
                    episodeChart.setActiveEpisode(episode);
                }
                if (
                    conversation &&
                    conversationModel?.animeId === model.anime.id
                ) {
                    conversationModel = {
                        ...conversationModel,
                        selectedEpisode,
                    };
                    conversation.update(conversationModel);
                }
            },
        };
        if (workbench?.identity === identity) {
            workbench.update(augmented);
            return;
        }
        workbench?.destroy();
        workbench = createWorkbench(host, augmented, ratingState);
    }

    function scrollToNotesSection() {
        const target = browser.document.getElementById('av-notes');
        if (!target) return;
        const reduced = browser.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        if (browser.lenis && !reduced) {
            try {
                browser.lenis.scrollTo(target, { offset: -72, duration: 0.95 });
                return;
            } catch (_) {}
        }
        target.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
    }

    function renderEpisodeChart(host, model) {
        if (!host) return;
        const identity = model.anime.id + ':' + (model.profileId || '');
        const augmented = {
            ...model,
            selectedEpisode,
            onSelectEpisode(episode) {
                selectedEpisode = episode;
                if (workbench && workbench.identity.startsWith(model.anime.id + ':')) {
                    workbench.selectEpisode(episode, true);
                }
                scrollToNotesSection();
            },
        };
        if (episodeChart?.identity === identity) {
            episodeChart.update(augmented);
            return;
        }
        episodeChart?.destroy();
        episodeChart = createEpisodeChart(host, augmented, ratingState);
    }

    function renderConversation(host, model) {
        conversationModel = { ...model, selectedEpisode };
        const identity = model.animeId + ':' + model.authorId;
        if (conversation?.identity === identity) {
            conversation.update(conversationModel);
            return;
        }
        conversation?.destroy();
        conversation = createConversation(host, conversationModel, textDrafts);
    }

    const api = {
        mount,
        navigation,
        reveal,
        release(root) {
            revealCleanups.get(root)?.();
        },
        renderFeatured(container, model, actions) {
            revealCleanups.get(container)?.();
            discovery.renderFeatured(container, model, actions);
            const splash = browser.document.getElementById('splash-screen');
            // The splash leaves the DOM after the intro; a missing splash means the intro is done.
            if (!splash || browser.getComputedStyle(splash).display === 'none') reveal(container);
        },
        createCatalogCard: discovery.createCatalogCard,
        reconcileCatalog: discovery.reconcileCatalog,
        renderRecommendations: discovery.renderRecommendations,
        renderDirectory(container, models, actions) {
            revealCleanups.get(container)?.();
            studios.renderDirectory(container, models, actions);
            reveal(container);
        },
        renderStudioProfile(container, model, actions) {
            revealCleanups.get(container)?.();
            studios.renderProfile(container, model, actions);
            reveal(container);
        },
        renderCredit: studios.renderCredit,
        renderWorkbench,
        renderEpisodeChart,
        renderConversation,
        connect(project) {
            viewerId = project.viewerId;
            return createProjectAdapter(project, api);
        },
    };
    api.scoreMarkup = (value) => scoreMarkup(value, 'av-total-score');
    return api;
}

module.exports = { createSite };
