const DEFAULT_AVATAR_SVG = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwwLjI1KSI+PHBhdGggZD0iTTEyIDEyYTUgNSAwIDEgMCAwLTEwIDUgNSAwIDAgMCAwIDEwek0xMiAxNGMtMy43MyAwLTExIDEuODYtMTEgNS41VjIwSDIzdi0xYy0xLjEtMy42NC03LjI3LTUuNS0xMS01LjV6Ii8+PC9zdmc+';

// DevTools cannot enforce authorization. Permissions and cookie policy live on the server.
console.info('ANIVØID: não cole no console códigos enviados por outras pessoas. Eles podem agir usando a sua sessão.');

(function installAvatarImageFallback() {
    if (typeof document === 'undefined' || window.__anivoidAvatarFallbackInstalled) return;
    window.__anivoidAvatarFallbackInstalled = true;
    document.addEventListener('error', (event) => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        if (!String(img.className || '').includes('rounded-full')) return;
        const fallback = document.createElement('span');
        fallback.textContent = img.dataset.fallbackAvatar || '👤';
        fallback.className = String(img.className || '')
            .replace(/\bobject-cover\b/g, '')
            .replace(/\bobject-center\b/g, '') + ' inline-flex items-center justify-center bg-white/5 border border-white/10';
        fallback.setAttribute('aria-label', img.alt || 'avatar');
        img.replaceWith(fallback);
    }, true);
})();

function deterministicStringify(obj) {
    if (obj === null || typeof obj !== 'object') {
        return JSON.stringify(obj);
    }
    if (Array.isArray(obj)) {
        return '[' + obj.map(deterministicStringify).join(',') + ']';
    }
    const keys = Object.keys(obj).sort();
    const keyVals = keys.map(k => JSON.stringify(k) + ':' + deterministicStringify(obj[k]));
    return '{' + keyVals.join(',') + '}';
}


const STATUS_MAP = {
    'Watching': { label: 'Assistindo', color: '#10b981', bg: 'bg-emerald-600', border: 'border-emerald-500/20', text: 'text-white font-semibold shadow-[0_2px_8px_rgba(16,185,129,0.3)]' },
    'Completed': { label: 'Completo', color: '#3b82f6', bg: 'bg-blue-600', border: 'border-blue-500/20', text: 'text-white font-semibold shadow-[0_2px_8px_rgba(59,130,246,0.3)]' },
    'On Hold': { label: 'Em Espera', color: '#f59e0b', bg: 'bg-amber-500', border: 'border-amber-400/20', text: 'text-neutral-950 font-semibold shadow-[0_2px_8px_rgba(245,158,11,0.3)]' },
    'Dropped': { label: 'Abandonado', color: '#ef4444', bg: 'bg-rose-600', border: 'border-rose-500/20', text: 'text-white font-semibold shadow-[0_2px_8px_rgba(244,63,94,0.3)]' },
    'Plan to Watch': { label: 'Planejo Assistir', color: '#9ca3af', bg: 'bg-neutral-800/90', border: 'border-neutral-700/60', text: 'text-neutral-300 font-semibold shadow-[0_2px_5px_rgba(0,0,0,0.15)]' }
};

const DEFAULT_ANIMES = window.AnivoidUI.defaultAnimes;

// App State Management
const localStorage = window.AnivoidUI.storage;
const currentOrigin = (typeof window !== 'undefined' && window.location && window.location.origin)
    ? window.location.origin
    : 'https://anime-ratings.pages.dev';
const API_BASE_URL = (typeof window !== 'undefined' && window.ANIVOID_API_BASE_URL) || '';
const originalFetch = window.fetch;
const ANIVOID_API_ORIGIN = new URL(API_BASE_URL || currentOrigin, currentOrigin).origin;

window.fetch = window.AnivoidUI.createApiFetch(window, originalFetch.bind(window), { origin: ANIVOID_API_ORIGIN });
const AUTH_TOKEN_KEY = 'anivoid_auth_token';
const MIN_PASSWORD_LENGTH = 10;

function getAuthToken() {
    return '';
}

function hasAuthSession() {
    return Boolean(window.AnivoidUI.session.username());
}

function setAuthSession(username, token, viewerPermissions) {
    const previousUsername = window.AnivoidUI.session.username();
    if (previousUsername && previousUsername !== username) {
        window.AnivoidUI.session.clearCache();
        const previousState = window.__anivoidState;
        if (previousState) {
            previousState.syncBase = null;
            previousState.currentFriendId = null;
            previousState.friends = [];
        }
    }
    window.AnivoidUI.session.acceptUsername(username);
    window.AnivoidUI.designUpdate?.sync();
    if (viewerPermissions !== undefined) window.AnivoidUI.session.acceptViewerPermissions(username, viewerPermissions);
    window.AnivoidUI.access.refresh();
    if (username) localStorage.setItem('anivoid_logged_in_username', username);
    const activeState = window.__anivoidState;
    if (activeState) {
        if (username) activeState.loggedInUser = username;
        if (token) activeState.authToken = token;
    }
}

function clearAuthSession() {
    window.AnivoidUI.inbox.reset();
    window.AnivoidUI.notices.clear();
    window.AnivoidUI.session.acceptUsername('');
    window.AnivoidUI.designUpdate?.sync();
    window.AnivoidUI.access.refresh();
    window.AnivoidUI.session.clearCache();
    localStorage.removeItem('anivoid_logged_in_username');
    applyUserThemeColor('#ff7957');
    localStorage.removeItem(AUTH_TOKEN_KEY);
    const activeState = window.__anivoidState;
    if (activeState) {
        activeState.loggedInUser = null;
        activeState.authToken = '';
        activeState.syncBase = null;
        activeState.friends = [];
        activeState.currentFriendId = null;
    }
}

function authHeaders(extraHeaders = {}) {
    const token = getAuthToken();
    return token ? { ...extraHeaders, Authorization: `Bearer ${token}` } : extraHeaders;
}

async function buildRegisterPayload(userRecord, password) {
    return { ...userRecord, password };
}

function stripSensitiveUserFields(user) {
    return window.AnivoidUI.cachedUserResponse(user, window.AnivoidUI.session.username() || localStorage.getItem('anivoid_logged_in_username') || '');
}

function storeRegisteredUsers(users) {
    if (!Array.isArray(users)) return;
    const sanitized = users.map(u => {
        const cleaned = stripSensitiveUserFields(u);
        if (cleaned && cleaned.color && cleaned.color.toLowerCase() === '#10b981') {
            cleaned.color = '#ff7957';
        }
        return cleaned;
    });
    localStorage.setItem('anivoid_registered_users', JSON.stringify(sanitized));
}

let registeredUsersRefreshPromise = null;
let registeredUsersLastRefreshAt = 0;

function normalizeUserSearchText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

function getAnimeSearchAliases(anime) {
    const title = `${anime?.title || ''} ${anime?.japaneseTitle || ''}`.toLowerCase();
    const aliases = [];
    if (title.includes('attack on titan') || title.includes('shingeki')) {
        aliases.push('snk shingeki no kyojin attack titan final season season 4 part 1 part 2 parte final');
    }
    if (title.includes('jujutsu kaisen')) aliases.push('jjk feiticeiros jujutsu temporada season shibuya');
    if (title.includes('fullmetal alchemist')) aliases.push('fma brotherhood hagane');
    if (title.includes('neon genesis evangelion')) aliases.push('eva evangelion');
    return aliases;
}

function buildAnimeSearchHaystack(anime) {
    return normalizeUserSearchText([
        anime?.title,
        anime?.japaneseTitle,
        anime?.studio,
        anime?.season,
        anime?.status,
        ...(anime?.genres || []),
        ...getAnimeSearchAliases(anime)
    ].filter(Boolean).join(' '));
}

function matchesAnimeSearch(anime, rawQuery) {
    const query = normalizeUserSearchText(rawQuery);
    if (!query) return true;
    const haystack = buildAnimeSearchHaystack(anime);
    if (haystack.includes(query)) return true;
    return query.split(' ').filter(Boolean).every(token => haystack.includes(token));
}

async function refreshRegisteredUsersFromServer({ force = false } = {}) {
    const now = Date.now();
    if (!force && now - registeredUsersLastRefreshAt < 15000) return true;
    if (registeredUsersRefreshPromise) return registeredUsersRefreshPromise;

    registeredUsersRefreshPromise = (async () => {
        const authVersion = window.AnivoidUI.session.version();
        try {
            let response = await fetch(API_BASE_URL + '/api/users', {
                method: 'GET',
                headers: authHeaders(),
                cache: 'no-store'
            });
            if (response.status === 404) {
                response = await fetch(API_BASE_URL + '/api/get-state', {
                    method: 'GET',
                    headers: authHeaders(),
                    cache: 'no-store'
                });
            }
            if (response.status === 401 || response.status === 403) return false;
            if (!response.ok) throw new Error('Failed to refresh registered users');
            const serverState = await response.json();
            if (!window.AnivoidUI.session.isCurrent(authVersion)) return false;
            if (serverState.viewerUsername) {
                setAuthSession(serverState.viewerUsername, null, serverState.viewerPermissions);
            } else {
                clearAuthSession();
                showRegistrationGate();
            }
            if (Array.isArray(serverState.registeredUsers)) {
                storeRegisteredUsers(serverState.registeredUsers);
                if (typeof state !== 'undefined' && state && state.loggedInUser) {
                    state.loadLocalSession();
                }
                registeredUsersLastRefreshAt = Date.now();
                return true;
            }
        } catch (err) {
            console.warn('Could not refresh registered users:', err);
        } finally {
            registeredUsersRefreshPromise = null;
        }
        return false;
    })();

    return registeredUsersRefreshPromise;
}

function sanitizeStoredRegisteredUsers() {
    try {
        const users = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
        if (Array.isArray(users)) {
            users.forEach(u => {
                if (u && u.color && u.color.toLowerCase() === '#10b981') {
                    u.color = '#ff7957';
                }
            });
            storeRegisteredUsers(users);
        }
    } catch (err) {}
}

function normalizeProfileId(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function ratingStrength(rating) {
    if (!rating || typeof rating !== 'object') return 0;
    const episodeCount = rating.episodeRatings && typeof rating.episodeRatings === 'object'
        ? Object.values(rating.episodeRatings).filter(score => {
            const value = parseFloat(score);
            return !isNaN(value) && value > 0;
        }).length
        : 0;
    const overall = parseFloat(rating.overall);
    return episodeCount * 3 + (!isNaN(overall) && overall > 0 ? 2 : 0) + (rating.status && rating.status !== 'Plan to Watch' ? 1 : 0);
}

function normalizeRatingMapKeys(ratings) {
    if (!ratings || typeof ratings !== 'object') return false;
    let changed = false;

    Object.keys(ratings).forEach(rawKey => {
        const normalizedKey = normalizeProfileId(rawKey);
        if (!normalizedKey || normalizedKey === rawKey) return;

        const rawRating = ratings[rawKey];
        const existingRating = ratings[normalizedKey];
        ratings[normalizedKey] = ratingStrength(existingRating) >= ratingStrength(rawRating)
            ? { ...rawRating, ...existingRating }
            : { ...existingRating, ...rawRating };
        delete ratings[rawKey];
        changed = true;
    });

    return changed;
}

function applyServerStateSnapshot(serverState) {
    if (!serverState || typeof serverState !== 'object') return;
    if (serverState.viewerUsername) {
        setAuthSession(serverState.viewerUsername, null, serverState.viewerPermissions);
    }
    rememberSyncBase(serverState);
    let previousAnimes = [];
    try {
        previousAnimes = JSON.parse(localStorage.getItem('anivoid_list_v2')) || [];
    } catch (err) {}

    if (Array.isArray(serverState.registeredUsers)) {
        storeRegisteredUsers(serverState.registeredUsers);
    }
    if (Array.isArray(serverState.animes)) {
        const activeUserId = normalizeProfileId(localStorage.getItem('anivoid_logged_in_username'));
        const animesToStore = serverState.animes;
        localStorage.setItem('anivoid_list_v2', JSON.stringify(animesToStore));
    }
    if (serverState.studioLogos && typeof serverState.studioLogos === 'object') {
        localStorage.setItem('anivoid_studio_logos', JSON.stringify(serverState.studioLogos));
    }
    if (Array.isArray(serverState.activities)) {
        localStorage.setItem('anivoid_activities_v1', JSON.stringify(serverState.activities));
    }
}

function readClientState(appState) {
    let users = [];
    try { users = JSON.parse(localStorage.getItem('anivoid_registered_users')) || []; } catch {}
    return { registeredUsers: users, animes: appState.animes, activities: appState.activities || [], featuredAnimeId: appState.featuredAnimeId };
}

function rememberSyncBase(serverState) {
    const username = serverState.viewerUsername;
    if (!username) return null;
    const snapshot = AnivoidSync.clientSnapshot(serverState, username);
    localStorage.setItem('anivoid_sync_base:' + normalizeProfileId(username), JSON.stringify(snapshot));
    if (window.__anivoidState) window.__anivoidState.syncBase = snapshot;
    return snapshot;
}

class AppState {
    constructor() {
        this.initialSyncDone = false;
        // A cached name is a hint for the form, never proof of authentication.
        this.loggedInUser = window.AnivoidUI.session.username() || null;
        this.authToken = getAuthToken();
        try { this.syncBase = JSON.parse(localStorage.getItem('anivoid_sync_base:' + normalizeProfileId(this.loggedInUser))); } catch { this.syncBase = null; }
        sanitizeStoredRegisteredUsers();
        this.friends = [];
        this.activities = [];
        try {
            const cachedActivities = JSON.parse(localStorage.getItem('anivoid_activities_v1')) || [];
            this.activities = Array.isArray(cachedActivities) ? cachedActivities : [];
        } catch (e) {
            this.activities = [];
        }
        try {
            const storedStudioLogos = JSON.parse(localStorage.getItem('anivoid_studio_logos')) || {};
            this.studioLogos = storedStudioLogos && typeof storedStudioLogos === 'object' && !Array.isArray(storedStudioLogos)
                ? storedStudioLogos
                : {};
        } catch (e) {
            this.studioLogos = {};
        }

        try {
            this.animes = JSON.parse(localStorage.getItem('anivoid_list_v2'));
            if (Array.isArray(this.animes)) {
                const BOGUS_IDS = new Set(['steins-gate', 'sample-anime', 'sample-anime-test', 'sample-anime-special-sync']);
                this.animes = this.animes.filter(a => a && a.id && 
                    !BOGUS_IDS.has(a.id) &&
                    !a.id.includes('debug') &&
                    !a.id.startsWith('sample-anime') &&
                    a.id !== 'sample-anime-test' && 
                    !a.id.includes('-test-') && 
                    !a.id.startsWith('test-'));
            }
            if (!Array.isArray(this.animes) || this.animes.length === 0) {
                this.animes = DEFAULT_ANIMES;
            } else {
                // Fusão dinâmica de dados: atualiza a lista de animes do localStorage com todas as novas entradas
                // da base de dados padrão (incluindo novas temporadas e novos títulos), mantendo as avaliações/comentários existentes do usuário
                const oldAnimesMap = {};
                this.animes.forEach(a => {
                    oldAnimesMap[a.id] = a;
                });

                const defaultIds = new Set(DEFAULT_ANIMES.map(da => da.id));
                const userAddedAnimes = this.animes.filter(a => !defaultIds.has(a.id));

                const mergedAnimes = DEFAULT_ANIMES.map(defaultAnime => {
                    const oldAnime = oldAnimesMap[defaultAnime.id];
                    if (oldAnime) {
                        return {
                            ...defaultAnime,
                            ratings: oldAnime.ratings || {},
                            comments: oldAnime.comments || []
                        };
                    }
                    return defaultAnime;
                });

                // Preservar animes adicionados pelo usuário
                userAddedAnimes.forEach(userAnime => {
                    mergedAnimes.push(userAnime);
                });

                // Garante que todas as imagens apontem localmente (apenas para animes padrões)
                mergedAnimes.forEach(anime => {
                    if (defaultIds.has(anime.id) && anime.coverUrl && (anime.coverUrl.startsWith('https://cdn.myanimelist.net') || anime.coverUrl.startsWith('http://') || anime.coverUrl.startsWith('https://'))) {
                        anime.coverUrl = `covers/${anime.id}.jpg`;
                    }
                });

                this.animes = mergedAnimes;
                localStorage.setItem('anivoid_list_v2', JSON.stringify(this.animes));
            }
        } catch (e) {
            this.animes = DEFAULT_ANIMES;
        }

        // Migrate legacy unsanitized ratings/comments keys
        try {
            let registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
            if (Array.isArray(registeredUsers) && Array.isArray(this.animes)) {
                registeredUsers.forEach(user => {
                    if (user && user.username) {
                        const rawLower = user.username.toLowerCase();
                        const sanitized = rawLower.replace(/[^a-z0-9]/g, '');
                        if (rawLower !== sanitized) {
                            this.animes.forEach(anime => {
                                if (anime.ratings) {
                                    if (anime.ratings[rawLower]) {
                                        anime.ratings[sanitized] = {
                                            ...anime.ratings[sanitized],
                                            ...anime.ratings[rawLower]
                                        };
                                        delete anime.ratings[rawLower];
                                    }
                                }
                                if (anime.comments) {
                                    anime.comments.forEach(comment => {
                                        if (comment.friendId && comment.friendId.toLowerCase() === rawLower) {
                                            comment.friendId = sanitized;
                                        }
                                    });
                                }
                            });
                        }
                    }
                });
                localStorage.setItem('anivoid_list_v2', JSON.stringify(this.animes));
            }
        } catch (err) {}

        if (this.repairDerivedRatings()) {
            localStorage.setItem('anivoid_list_v2', JSON.stringify(this.animes));
        }

        try {
            this.currentFriendId = localStorage.getItem('anivoid_current_friend_v2');
        } catch (e) {
            this.currentFriendId = null;
        }

        try {
            // featuredAnimeId is now per-user, stored in registeredUsers
            // We keep a legacy local key as fallback for migration
            this.featuredAnimeId = localStorage.getItem('anivoid_featured_anime_id') || null;
        } catch (e) {
            this.featuredAnimeId = null;
        }
        
        // Filters
        this.filterSeason = 'All';
        this.filterGenre = 'All';
        this.filterStudio = 'All';
        this.filterYear = 'All';
        this.filterScore = 'All';
        this.filterMALStatus = 'All'; // 'All', 'Watching', 'Completed', 'On Hold', 'Dropped', 'Plan to Watch'
        this.searchQuery = '';
        this.sortBy = 'group-score'; // 'group-score', 'my-score', 'title'
        this.syncInFlight = null;
        this.needsFollowUpSync = false;
        this.saveRefreshTimer = null;
        
        this.activeDetailAnimeId = null;

        // Load local cached session before server sync
        this.loadLocalSession();
    }

    loadLocalSession() {
        try {
            this.loggedInUser = window.AnivoidUI.session.username() || null;
            this.authToken = getAuthToken();
            if (this.loggedInUser) {
                let registeredUsers = [];
                try {
                    registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                } catch (err) {}
                
                const curUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === this.loggedInUser.toLowerCase());
                if (curUser) {
                    const list = [];
                    list.push({
                        id: curUser.username.toLowerCase().replace(/[^a-z0-9]/g, ''),
                        name: curUser.username + ' (Você)',
                        avatar: curUser.avatar,
                        color: curUser.color || '#ff7957',
                        email: curUser.email,
                        emailVerified: curUser.emailVerified || false,
                        favoriteGenres: curUser.favoriteGenres || [],
                        favoriteStudios: curUser.favoriteStudios || [],
                        favoriteAnimes: curUser.favoriteAnimes || [],
                        activeTitle: curUser.activeTitle || 'admin',
                        isMe: true
                    });
                    
                    if (curUser.friends && Array.isArray(curUser.friends)) {
                        curUser.friends.forEach(fUsername => {
                            if (fUsername) {
                                const fUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === fUsername.toLowerCase());
                                if (fUser) {
                                    list.push({
                                        id: fUser.username.toLowerCase().replace(/[^a-z0-9]/g, ''),
                                        name: fUser.username,
                                        avatar: fUser.avatar,
                                        color: fUser.color || '#ff7957',
                                        email: fUser.email,
                                        emailVerified: fUser.emailVerified || false,
                                        favoriteGenres: fUser.favoriteGenres || [],
                                        favoriteStudios: fUser.favoriteStudios || [],
                                        favoriteAnimes: fUser.favoriteAnimes || [],
                                        activeTitle: fUser.activeTitle || 'admin'
                                    });
                                }
                            }
                        });
                    }
                    this.friends = list;
                    
                    if (!this.currentFriendId || !this.friends.some(f => f.id === this.currentFriendId)) {
                        this.currentFriendId = this.friends[0]?.id || null;
                    }
                } else {
                    this.friends = [];
                }
            } else {
                this.friends = [];
            }
        } catch (e) {
            console.error('Error loading session:', e);
            this.friends = [];
            this.loggedInUser = null;
        }
    }

    async syncWithServer() {
        if (this.syncInFlight) {
            this.needsFollowUpSync = true;
            return this.syncInFlight.then(() => {
                if (!this.needsFollowUpSync) return false;
                this.needsFollowUpSync = false;
                return this.syncWithServer();
            });
        }

        this.syncInFlight = this.syncWithServerNow();
        try {
            return await this.syncInFlight;
        } finally {
            this.syncInFlight = null;
            this.initialSyncDone = true;
        }
    }

    async syncWithServerNow() {
        const authVersion = window.AnivoidUI.session.version();
        this.lastSyncError = null;
        try {
            let registeredUsers = [];
            try {
                registeredUsers = (JSON.parse(localStorage.getItem('anivoid_registered_users')) || []).map(stripSensitiveUserFields);
            } catch (err) {}

            const localState = {
                registeredUsers: registeredUsers,
                animes: this.animes,
                studioLogos: this.studioLogos || {},
                activities: this.activities || [],
                friends: [],
                featuredAnimeId: this.featuredAnimeId
            };

            // Capture state before request
            const prevAnimesStr = deterministicStringify(this.animes);
            const prevFeaturedId = this.featuredAnimeId;
            let prevUsersStr = '';
            try {
                const parsedUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                prevUsersStr = deterministicStringify(parsedUsers);
            } catch (e) {}

            const hasLoginSession = !!this.loggedInUser;
            const sentSnapshot = AnivoidSync.clientSnapshot(localState, this.loggedInUser);
            const shouldWrite = hasLoginSession && this.syncBase && !AnivoidSync.equal(sentSnapshot, this.syncBase);
            const response = shouldWrite
                ? await fetch(API_BASE_URL + '/api/sync-state', {
                    method: 'POST',
                    headers: authHeaders({
                        'Content-Type': 'application/json'
                    }),
                    body: JSON.stringify({
                        viewerUsername: this.loggedInUser,
                        localState: sentSnapshot,
                        baseState: this.syncBase
                    })
                })
                : await fetch(API_BASE_URL + '/api/get-state', {
                    method: 'GET'
                });

            // A response begun before login/logout cannot overwrite that action.
            if (!window.AnivoidUI.session.isCurrent(authVersion)) return false;
            if (response.status === 401) {
                clearAuthSession();
                showRegistrationGate();
                throw new Error('Sessão expirada. Faça login novamente.');
            }
            if (!response.ok) {
                const failure = await response.json().catch(() => ({}));
                if (failure.code === 'SESSION_CHANGED') {
                    clearAuthSession();
                    this.needsFollowUpSync = true;
                    showRegistrationGate();
                    throw new Error('A conta desta aba mudou. Entre novamente para continuar.');
                }
                if (response.status === 409) showToast('Sincronizacao pendente', failure.error || 'Tente salvar novamente em instantes.', '↻', '#FF4500');
                throw new Error(failure.error || 'API sync request failed');
            }
            let serverState = await response.json();
            if (!window.AnivoidUI.session.isCurrent(authVersion)) return false;
            const sameViewer = serverState.viewerUsername === this.loggedInUser;
            if (serverState.viewerUsername) {
                if (this.loggedInUser && !sameViewer) clearAuthSession();
                setAuthSession(serverState.viewerUsername, null, serverState.viewerPermissions);
            } else {
                clearAuthSession();
                if (hasLoginSession) showRegistrationGate();
            }
            rememberSyncBase(serverState);
            // Keep edits made while the request was in flight; the next sync sends
            // their delta against this response rather than losing them on render.
            if (hasLoginSession && sameViewer) {
                const currentSnapshot = AnivoidSync.clientSnapshot(readClientState(this), this.loggedInUser);
                if (!AnivoidSync.equal(sentSnapshot, currentSnapshot)) serverState = AnivoidSync.mergeClientState(currentSnapshot, sentSnapshot, serverState, this.loggedInUser, isCurrentUserAdmin());
            }
            // Update local memory and localStorage with the merged server state
            if (serverState.animes && Array.isArray(serverState.animes)) {
                this.animes = serverState.animes;

                this.repairDerivedRatings();
                localStorage.setItem('anivoid_list_v2', JSON.stringify(this.animes));
            }
            if (serverState.studioLogos && typeof serverState.studioLogos === 'object') {
                this.studioLogos = serverState.studioLogos;
                localStorage.setItem('anivoid_studio_logos', JSON.stringify(this.studioLogos));
            }
            const activitiesChanged = deterministicStringify(this.activities) !== deterministicStringify(serverState.activities || []);
            this.activities = Array.isArray(serverState.activities) ? serverState.activities : [];
            localStorage.setItem('anivoid_activities_v1', JSON.stringify(this.activities));
            const newNotices = window.AnivoidUI.inbox.sync(serverState);
            if (newNotices.length) window.AnivoidUI.notices.batch(newNotices);
            if (activitiesChanged) renderActivitiesFeed();

            if (serverState.registeredUsers && Array.isArray(serverState.registeredUsers)) {
                const mergedUsers = serverState.registeredUsers;
                storeRegisteredUsers(mergedUsers);
            }
            // After updating registeredUsers in localStorage, also read current user's featuredAnimeId
            // (so when we switch friend tabs the banner shows the right anime)
            if (this.loggedInUser) {
                try {
                    const updatedUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                    const me = updatedUsers.find(u => u && u.username && u.username.toLowerCase() === this.loggedInUser.toLowerCase());
                    if (me && me.featuredAnimeId !== undefined) {
                        this.featuredAnimeId = me.featuredAnimeId;
                        if (this.featuredAnimeId) {
                            localStorage.setItem('anivoid_featured_anime_id', this.featuredAnimeId);
                        } else {
                            localStorage.removeItem('anivoid_featured_anime_id');
                        }
                    }
                } catch(e) {}
            }
            if (serverState.featuredAnimeId !== undefined && !this.loggedInUser) {
                this.featuredAnimeId = serverState.featuredAnimeId;
                if (this.featuredAnimeId) {
                    localStorage.setItem('anivoid_featured_anime_id', this.featuredAnimeId);
                } else {
                    localStorage.removeItem('anivoid_featured_anime_id');
                }
            }

            // Reload dynamic friends list
            this.loadLocalSession();

            updateNotificationBadges();

            // Capture state after update
            const nextAnimesStr = deterministicStringify(this.animes);
            const nextFeaturedId = this.featuredAnimeId;
            let nextUsersStr = '';
            try {
                const parsedUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                nextUsersStr = deterministicStringify(parsedUsers);
            } catch (e) {}

            this.catalogChanged = prevAnimesStr !== nextAnimesStr || prevFeaturedId !== nextFeaturedId;
            const hasChanged = prevAnimesStr !== nextAnimesStr || 
                               prevFeaturedId !== nextFeaturedId || 
                               prevUsersStr !== nextUsersStr;

            return hasChanged;
        } catch (err) {
            this.lastSyncError = err;
            console.error('Error during state synchronization:', err);
            return false;
        }
    }

    save() {
        this.repairDerivedRatings();
        localStorage.setItem('anivoid_friends_v2', JSON.stringify(this.friends));
        localStorage.setItem('anivoid_list_v2', JSON.stringify(this.animes));
        localStorage.setItem('anivoid_studio_logos', JSON.stringify(this.studioLogos || {}));
        localStorage.setItem('anivoid_current_friend_v2', this.currentFriendId);
        if (this.featuredAnimeId) {
            localStorage.setItem('anivoid_featured_anime_id', this.featuredAnimeId);
        } else {
            localStorage.removeItem('anivoid_featured_anime_id');
        }
        localStorage.setItem('anivoid_activities_v1', JSON.stringify(this.activities || []));
        // Also persist featuredAnimeId into the logged-in user's profile
        if (this.loggedInUser) {
            try {
                const users = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                const meIdx = users.findIndex(u => u && u.username && u.username.toLowerCase() === this.loggedInUser.toLowerCase());
                if (meIdx >= 0) {
                    users[meIdx] = { ...users[meIdx], featuredAnimeId: this.featuredAnimeId || null };
                    storeRegisteredUsers(users);
                }
            } catch(e) {}
        }
        
        if (this.saveRefreshTimer) clearTimeout(this.saveRefreshTimer);
        this.saveRefreshTimer = setTimeout(() => {
            this.saveRefreshTimer = null;
            this.syncWithServer().then((hasChanged) => {
            // Reload session so state.friends reflects the server's authoritative friends list
            this.loadLocalSession();
            updateProfileIndicator();
            renderFriendsDropdown();
            updateNotificationBadges();
            if (!hasChanged) return;

            if (!this.activeDetailAnimeId) {
                renderAnimeGrid();
                renderFeaturedBanner();
                renderRecommendationsRail();
                return;
            }

            if (this.activeDetailAnimeId) {
                const anime = this.animes.find(a => a.id === this.activeDetailAnimeId);
                if (anime) {
                    renderComments(anime);
                    renderAnimeHistory(anime);
                    // Update breakdown list
                    const episodeChartHost = document.getElementById('av-episode-chart');
                    if (episodeChartHost) {
                        projectUI.renderEpisodeChart(episodeChartHost, anime, this.currentFriendId !== getLoggedInProfileId());
                    }
                    const breakdownContainer = document.getElementById('detail-ratings-breakdown');
                    if (breakdownContainer) {
                        renderDetailRatingsBreakdown(breakdownContainer, anime, this.friends);
                    }
                }
            }
            });
        }, 350);
    }

    recordActivity(type, anime, details, friendId = this.currentFriendId) {
        const actorId = normalizeProfileId(this.loggedInUser || localStorage.getItem('anivoid_logged_in_username') || '');
        const targetId = normalizeProfileId(friendId);
        if (!actorId || !anime || !anime.id || !details || (targetId && targetId !== actorId)) return;

        const profile = findRegisteredUserById(actorId) || {};
        const friendProfile = (this.friends || []).find(friend => friend && friend.id === actorId) || {};
        const username = profile.username || this.loggedInUser || friendProfile.name || 'Usu\u00e1rio';
        const userColor = profile.color || friendProfile.color || '#FF4500';
        const userAvatar = profile.avatar || friendProfile.avatar || '&#128100;';
        const timestamp = new Date().toISOString();
        const minuteBucket = Math.floor(Date.now() / 60000);
        const eventKey = [normalizeProfileId(username), type, anime.id, details, minuteBucket].join('|');

        const hasSameRecentActivity = (this.activities || []).some(activity => {
            if (!activity) return false;
            const activityTime = new Date(activity.timestamp || 0).getTime();
            const activityMinute = Number.isFinite(activityTime) ? Math.floor(activityTime / 60000) : 0;
            const currentKey = [normalizeProfileId(activity.username), activity.type, activity.animeId, activity.details, activityMinute].join('|');
            return currentKey === eventKey;
        });
        if (hasSameRecentActivity) return;

        const nextActivity = {
            id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
            username,
            userColor,
            userAvatar,
            type,
            animeId: anime.id,
            animeTitle: anime.title || 'Anime',
            details,
            timestamp
        };

        const seen = new Set();
        this.activities = [nextActivity, ...(this.activities || [])]
            .filter(activity => {
                if (!activity || !activity.id) return false;
                if (seen.has(activity.id)) return false;
                seen.add(activity.id);
                return true;
            })
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
            .slice(0, 80);

        localStorage.setItem('anivoid_activities_v1', JSON.stringify(this.activities));
        if (typeof renderActivitiesFeed === 'function') renderActivitiesFeed();
    }

    async sendFriendRequest(targetUsername) {
        if (!this.loggedInUser) return { error: 'Faça login primeiro' };
        try {
            const response = await fetch(API_BASE_URL + '/api/send-friend-request', {
                method: 'POST',
                headers: authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ to: targetUsername })
            });
            const data = await response.json();
            if (!response.ok) {
                return { error: data.error || 'Erro ao enviar solicitação' };
            }
            if (data.registeredUsers) {
                storeRegisteredUsers(data.registeredUsers);
                this.loadLocalSession();
            }
            return { success: true };
        } catch (err) {
            console.error('Error sending friend request:', err);
            return { error: 'Erro de conexão com o servidor' };
        }
    }

    async respondFriendRequest(targetUsername, action) {
        if (!this.loggedInUser) return { error: 'Faça login primeiro' };
        try {
            const response = await fetch(API_BASE_URL + '/api/respond-friend-request', {
                method: 'POST',
                headers: authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ target: targetUsername, action })
            });
            const data = await response.json();
            if (!response.ok) {
                return { error: data.error || 'Erro ao responder solicitação' };
            }
            if (data.registeredUsers) {
                storeRegisteredUsers(data.registeredUsers);
                this.loadLocalSession();
            }
            return { success: true };
        } catch (err) {
            console.error('Error responding to friend request:', err);
            return { error: 'Erro de conexão com o servidor' };
        }
    }

    async cancelFriendRequest(targetUsername) {
        if (!this.loggedInUser) return { error: 'Faca login primeiro' };
        try {
            const response = await fetch(API_BASE_URL + '/api/cancel-friend-request', {
                method: 'POST',
                headers: authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ target: targetUsername })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                return { error: data.error || 'Erro ao cancelar solicitacao' };
            }
            if (data.registeredUsers) {
                storeRegisteredUsers(data.registeredUsers);
                this.loadLocalSession();
            }
            return { success: true };
        } catch (err) {
            console.error('Error canceling friend request:', err);
            return { error: 'Erro de conexao com o servidor' };
        }
    }

    async setFriendship(targetUsername) {
        if (!this.loggedInUser) return { error: 'Faça login primeiro' };
        try {
            const response = await fetch(API_BASE_URL + '/api/admin/set-friendship', {
                method: 'POST',
                headers: authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ target: targetUsername })
            });
            const data = await response.json();
            if (!response.ok) {
                return { error: data.error || 'Erro ao confirmar amizade' };
            }
            if (data.registeredUsers) {
                storeRegisteredUsers(data.registeredUsers);
                this.loadLocalSession();
            }
            return { success: true };
        } catch (err) {
            console.error('Error confirming friendship:', err);
            return { error: 'Erro de conexão com o servidor' };
        }
    }

    async removeFriend(targetUsername) {
        if (!this.loggedInUser) return { error: 'Faça login primeiro' };
        try {
            const response = await fetch(API_BASE_URL + '/api/remove-friend', {
                method: 'POST',
                headers: authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ target: targetUsername })
            });
            const data = await response.json();
            if (!response.ok) {
                return { error: data.error || 'Erro ao remover amigo' };
            }
            if (data.registeredUsers) {
                storeRegisteredUsers(data.registeredUsers);
                
                // If we were currently viewing this friend's profile, switch back to ourselves!
                const targetId = targetUsername.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (this.currentFriendId === targetId) {
                    this.currentFriendId = this.loggedInUser.toLowerCase().replace(/[^a-z0-9]/g, '');
                }
                
                this.loadLocalSession();
            }
            return { success: true };
        } catch (err) {
            console.error('Error removing friend:', err);
            return { error: 'Erro de conexão com o servidor' };
        }
    }

    getCurrentFriend() {
        return this.friends.find(f => f.id === this.currentFriendId) || this.friends[0];
    }

    getGenres() {
        const genresSet = new Set();
        this.animes.forEach(anime => {
            if (anime.genres && Array.isArray(anime.genres)) {
                anime.genres.forEach(g => genresSet.add(g));
            }
        });
        return Array.from(genresSet);
    }

    getSeasons() {
        const seasonsSet = new Set();
        this.animes.forEach(anime => seasonsSet.add(anime.season));
        return Array.from(seasonsSet).filter(Boolean);
    }

    getStudios() {
        const studiosSet = new Set();
        this.animes.forEach(anime => {
            if (anime.studio) studiosSet.add(anime.studio);
        });
        return Array.from(studiosSet).sort((a, b) => a.localeCompare(b));
    }

    getYears() {
        const yearsSet = new Set();
        this.animes.forEach(anime => {
            const match = String(anime.season || '').match(/\b(19|20)\d{2}\b/);
            if (match) yearsSet.add(match[0]);
        });
        return Array.from(yearsSet).sort((a, b) => Number(b) - Number(a));
    }

    calculateAverageScore(animeId) {
        const anime = this.animes.find(a => a.id === animeId);
        if (!anime || !anime.ratings) return 0;

        // Include ALL users who have rated this anime (friends + any registered user)
        // This ensures non-friends like yamazx still contribute to the group score
        const ratingsEntries = Object.entries(anime.ratings);

        const ratingsValues = ratingsEntries
            .map(([_, r]) => parseFloat(r.overall))
            .filter(val => val !== undefined && val !== null && !isNaN(val) && val > 0);
            
        if (ratingsValues.length === 0) return 0;
        const sum = ratingsValues.reduce((acc, val) => acc + val, 0);
        return parseFloat((sum / ratingsValues.length).toFixed(2));
    }

    calculateCategoryAverage(animeId, category) {
        const anime = this.animes.find(a => a.id === animeId);
        if (!anime || !anime.ratings) return 0;
        
        // Identify allowed user IDs for the group (logged-in user + their friends)
        const groupUserIds = new Set();
        if (this.loggedInUser) {
            groupUserIds.add(this.loggedInUser.toLowerCase().replace(/[^a-z0-9]/g, ''));
        }
        if (this.friends && Array.isArray(this.friends)) {
            this.friends.forEach(f => {
                if (f.id) groupUserIds.add(f.id.toLowerCase().replace(/[^a-z0-9]/g, ''));
            });
        }

        let ratingsEntries = Object.entries(anime.ratings);
        
        // If logged in, restrict to group members
        if (this.loggedInUser) {
            ratingsEntries = ratingsEntries.filter(([userId]) => groupUserIds.has(userId));
        }

        const ratingsValues = ratingsEntries
            .map(([_, r]) => parseFloat(r[category]))
            .filter(val => val !== undefined && val !== null && !isNaN(val) && val > 0);
            
        if (ratingsValues.length === 0) return 0;
        const sum = ratingsValues.reduce((acc, val) => acc + val, 0);
        return parseFloat((sum / ratingsValues.length).toFixed(1));
    }

    initFriendRatingIfMissing(anime, friendId) {
        if (!anime.ratings) anime.ratings = {};
        if (!anime.ratings[friendId]) {
            anime.ratings[friendId] = {
                animation: 0,
                story: 0,
                sound: 0,
                overall: 0,
                status: 'Plan to Watch',
                episodesWatched: 0,
                episodeRatings: {},
                watchedEpisodesMap: {}
            };
        } else {
            if (!anime.ratings[friendId].episodeRatings) {
                anime.ratings[friendId].episodeRatings = {};
            }
            if (!anime.ratings[friendId].watchedEpisodesMap) {
                anime.ratings[friendId].watchedEpisodesMap = {};
            }
        }
    }

    calculateUserOverallFromEpisodes(anime, friendId) {
        const rating = anime.ratings?.[friendId];
        if (!rating || !rating.episodeRatings) return 0;
        const vals = Object.values(rating.episodeRatings).map(v => parseFloat(v)).filter(v => !isNaN(v) && v > 0);
        if (vals.length === 0) return 0;
        const sum = vals.reduce((a, b) => a + b, 0);
        return parseFloat((sum / vals.length).toFixed(1));
    }

    repairDerivedRatings() {
        if (!Array.isArray(this.animes)) return false;
        let changed = false;

        this.animes.forEach(anime => {
            if (!anime || !anime.ratings) return;
            if (normalizeRatingMapKeys(anime.ratings)) changed = true;
            Object.values(anime.ratings).forEach(rating => {
                if (!rating || typeof rating !== 'object') return;
                if (!rating.episodeRatings || typeof rating.episodeRatings !== 'object') {
                    rating.episodeRatings = {};
                }

                const episodeScores = Object.values(rating.episodeRatings)
                    .map(score => parseFloat(score))
                    .filter(score => !isNaN(score) && score > 0);

                if (episodeScores.length === 0) return;

                const episodeAverage = parseFloat((episodeScores.reduce((sum, score) => sum + score, 0) / episodeScores.length).toFixed(1));
                const currentOverall = parseFloat(rating.overall);

                if (isNaN(currentOverall) || currentOverall <= 0 || currentOverall.toFixed(1) !== episodeAverage.toFixed(1)) {
                    rating.overall = episodeAverage;
                    changed = true;
                }
            });
        });

        return changed;
    }

    setEpisodeRating(animeId, friendId, epNum, ratingVal) {
        const anime = this.animes.find(a => a.id === animeId);
        if (anime) {
            this.initFriendRatingIfMissing(anime, friendId);
            const r = anime.ratings[friendId];
            
            if (ratingVal === 0 || ratingVal === null || ratingVal === '') {
                delete r.episodeRatings[epNum];
            } else {
                r.episodeRatings[epNum] = parseFloat(ratingVal);
                // Also implicitly mark as watched if rated!
                const epInt = parseInt(epNum);
                if (!r.watchedEpisodesMap || typeof r.watchedEpisodesMap !== 'object' || Object.keys(r.watchedEpisodesMap).length === 0) {
                    r.watchedEpisodesMap = {};
                    const prevWatched = parseInt(r.episodesWatched) || 0;
                    for (let k = 1; k <= prevWatched; k++) {
                        r.watchedEpisodesMap[k] = true;
                    }
                }
                r.watchedEpisodesMap[epInt] = true;
                const count = Object.values(r.watchedEpisodesMap).filter(Boolean).length;
                r.episodesWatched = count;
                const maxEps = parseInt(anime.episodes) || 0;
                if (maxEps > 0 && count === maxEps) r.status = 'Completed';
                else if (count > 0 && r.status === 'Plan to Watch') r.status = 'Watching';
            }
            
            // Recalculate overall rating
            const epOverall = this.calculateUserOverallFromEpisodes(anime, friendId);
            if (epOverall > 0) {
                r.overall = epOverall;
            } else {
                const catAvg = parseFloat(((r.animation + r.story + r.sound) / 3).toFixed(1));
                r.overall = catAvg > 0 ? catAvg : 0;
            }
            r.updatedAt = new Date().toISOString();
            if (parseFloat(ratingVal) > 0) {
                this.recordActivity('rating', anime, `avaliou com nota ${r.overall}`, friendId);
            }
            
            this.save();
        }
    }

    setGeneralRating(animeId, friendId, generalScore, applyToAll = false) {
        const anime = this.animes.find(a => a.id === animeId);
        if (!anime) return;
        this.initFriendRatingIfMissing(anime, friendId);
        const r = anime.ratings[friendId];
        if (generalScore === null || generalScore === '' || generalScore === 0) {
            r.overall = 0;
            r.episodeRatings = {};
            r.updatedAt = new Date().toISOString();
            this.save();
            return;
        }
        const score = parseFloat(generalScore);
        if (isNaN(score) || score < 0.1 || score > 10) return;
        const maxEps = parseInt(anime.episodes) || 0;
        let epsWatched = r.episodesWatched || 0;
        if (!r.episodeRatings) r.episodeRatings = {};

        if (maxEps <= 1) {
            r.episodeRatings[1] = score;
            r.overall = score;
            r.episodesWatched = 1;
            if (!r.watchedEpisodesMap) r.watchedEpisodesMap = {};
            r.watchedEpisodesMap[1] = true;
            r.status = 'Completed';
        } else if (applyToAll || epsWatched === 0) {
            const targetCount = maxEps > 0 ? maxEps : Math.max(1, epsWatched);
            if (!r.watchedEpisodesMap) r.watchedEpisodesMap = {};
            for (let i = 1; i <= targetCount; i++) {
                r.episodeRatings[i] = score;
                r.watchedEpisodesMap[i] = true;
            }
            r.episodesWatched = targetCount;
            r.status = 'Completed';
            r.overall = score;
        } else {
            for (let i = 1; i <= epsWatched; i++) {
                r.episodeRatings[i] = score;
            }
            const epOverall = this.calculateUserOverallFromEpisodes(anime, friendId);
            r.overall = epOverall > 0 ? epOverall : score;
        }
        r.updatedAt = new Date().toISOString();
        this.recordActivity('rating', anime, `avaliou com nota ${r.overall}`, friendId);
        this.save();
    }

    toggleEpisodeWatched(animeId, friendId, epNum, isWatched) {
        const anime = this.animes.find(a => a.id === animeId);
        if (anime) {
            this.initFriendRatingIfMissing(anime, friendId);
            const r = anime.ratings[friendId];
            const maxEps = parseInt(anime.episodes) || 0;
            const epInt = parseInt(epNum);
            
            if (!r.watchedEpisodesMap || typeof r.watchedEpisodesMap !== 'object' || Object.keys(r.watchedEpisodesMap).length === 0) {
                r.watchedEpisodesMap = {};
                const prevWatched = parseInt(r.episodesWatched) || 0;
                for (let k = 1; k <= prevWatched; k++) {
                    r.watchedEpisodesMap[k] = true;
                }
            }
            
            if (isWatched) {
                // Ao marcar um episódio (ex: 19), todos os anteriores (1 até 19) são marcados automaticamente
                for (let k = 1; k <= epInt; k++) {
                    r.watchedEpisodesMap[k] = true;
                }
            } else {
                // Ao desmarcar um episódio, desmarca o episódio e os superiores
                const limit = maxEps > 0 ? maxEps : Math.max(0, ...Object.keys(r.watchedEpisodesMap).map(Number), epInt);
                for (let k = epInt; k <= limit; k++) {
                    delete r.watchedEpisodesMap[k];
                    if (r.episodeRatings && r.episodeRatings[k]) {
                        delete r.episodeRatings[k];
                    }
                }
                const epOverall = this.calculateUserOverallFromEpisodes(anime, friendId);
                if (epOverall > 0) {
                    r.overall = epOverall;
                } else {
                    const catAvg = parseFloat(((r.animation + r.story + r.sound) / 3).toFixed(1));
                    r.overall = catAvg > 0 ? catAvg : 0;
                }
            }
            
            const count = Object.values(r.watchedEpisodesMap).filter(Boolean).length;
            r.episodesWatched = count;
            
            // Auto status transition
            if (maxEps > 0 && count === maxEps) {
                r.status = 'Completed';
            } else if (r.status === 'Completed') {
                r.status = count > 0 ? 'Watching' : 'Plan to Watch';
            } else if (count > 0 && r.status === 'Plan to Watch') {
                r.status = 'Watching';
            }
            
            r.updatedAt = new Date().toISOString();
            this.save();
        }
    }

    calculateEpisodeAverage(animeId, epNum) {
        const anime = this.animes.find(a => a.id === animeId);
        if (!anime || !anime.ratings) return 0;
        
        const ratings = Object.values(anime.ratings)
            .map(r => r.episodeRatings?.[epNum])
            .filter(val => val !== undefined && val !== null && val > 0);
            
        if (ratings.length === 0) return 0;
        const sum = ratings.reduce((acc, val) => acc + val, 0);
        return parseFloat((sum / ratings.length).toFixed(1));
    }

    getRelatedSeasons(animeId) {
        const currentAnime = this.animes.find(a => a.id === animeId);
        if (!currentAnime) return [];
        
        // Clean and tokenize the current title to find core words
        // e.g. "Solo Leveling Season 2" -> "Solo Leveling"
        const cleanTitle = currentAnime.title.split(/Season|season|Temporada|:/)[0].trim().toLowerCase();
        const words = cleanTitle.split(/\s+/).filter(w => w.length > 3);
        
        if (words.length === 0) return [];
        
        return this.animes.filter(a => {
            if (a.id === animeId) return false;
            const targetTitle = a.title.toLowerCase();
            return words.some(word => targetTitle.includes(word));
        });
    }

    setRating(animeId, friendId, category, val) {
        const anime = this.animes.find(a => a.id === animeId);
        if (anime) {
            this.initFriendRatingIfMissing(anime, friendId);
            const r = anime.ratings[friendId];
            r[category] = parseFloat(val);
            
            // Auto calculate overall
            r.overall = parseFloat(((r.animation + r.story + r.sound) / 3).toFixed(1));
            r.updatedAt = new Date().toISOString();
            if (Number.isFinite(Number(r.overall)) && Number(r.overall) > 0) {
                this.recordActivity('rating', anime, `avaliou com nota ${r.overall}`, friendId);
            }
            this.save();
        }
    }

    setStatus(animeId, friendId, statusVal) {
        const anime = this.animes.find(a => a.id === animeId);
        if (anime) {
            this.initFriendRatingIfMissing(anime, friendId);
            const r = anime.ratings[friendId];
            const previousStatus = r.status || 'Plan to Watch';
            r.status = statusVal;
            
            // Auto episodes watched on completed
            const totalEps = parseInt(anime.episodes) || 0;
            if (statusVal === 'Completed' && totalEps > 0) {
                r.episodesWatched = totalEps;
            }
            r.updatedAt = new Date().toISOString();
            if (statusVal !== previousStatus) {
                const statusPhrases = {
                    Watching: 'comecou a assistir',
                    Completed: 'concluiu a obra',
                    'On Hold': 'colocou em espera',
                    Dropped: 'abandonou a obra',
                    'Plan to Watch': 'adicionou a lista'
                };
                this.recordActivity('status', anime, statusPhrases[statusVal] || `marcou como ${statusVal}`, friendId);
            }
            this.save();
        }
    }

    setEpisodesWatched(animeId, friendId, epCount) {
        const anime = this.animes.find(a => a.id === animeId);
        if (anime) {
            this.initFriendRatingIfMissing(anime, friendId);
            const r = anime.ratings[friendId];
            const maxEps = parseInt(anime.episodes) || 0;
            const previousWatched = Number(r.episodesWatched || 0);
            const previousStatus = r.status || 'Plan to Watch';
            let val = Math.max(0, epCount);
            if (maxEps > 0) val = Math.min(val, maxEps);
            r.episodesWatched = val;
            
            // Sync watchedEpisodesMap to be contiguous up to val
            r.watchedEpisodesMap = {};
            for (let k = 1; k <= val; k++) {
                r.watchedEpisodesMap[k] = true;
            }
            
            // Auto status transition
            if (maxEps > 0 && val === maxEps) {
                r.status = 'Completed';
            } else if (r.status === 'Completed') {
                r.status = val > 0 ? 'Watching' : 'Plan to Watch';
            } else if (val > 0 && r.status === 'Plan to Watch') {
                r.status = 'Watching';
            }
            r.updatedAt = new Date().toISOString();
            if (val > previousWatched && val !== maxEps) {
                this.recordActivity('progress', anime, `assistiu ao episodio ${val}`, friendId);
            }
            if (r.status !== previousStatus) {
                const statusPhrases = {
                    Watching: 'comecou a assistir',
                    Completed: 'concluiu a obra',
                    'On Hold': 'colocou em espera',
                    Dropped: 'abandonou a obra',
                    'Plan to Watch': 'adicionou a lista'
                };
                this.recordActivity('status', anime, statusPhrases[r.status] || `marcou como ${r.status}`, friendId);
            }
            this.save();
        }
    }

    incrementEpisode(animeId, friendId) {
        const anime = this.animes.find(a => a.id === animeId);
        if (anime) {
            this.initFriendRatingIfMissing(anime, friendId);
            const r = anime.ratings[friendId];
            const maxEps = parseInt(anime.episodes) || 0;
            const current = r.episodesWatched || 0;
            
            if (maxEps === 0 || current < maxEps) {
                this.setEpisodesWatched(animeId, friendId, current + 1);
            }
        }
    }

    getGroupStatusStats(animeId) {
        const anime = this.animes.find(a => a.id === animeId);
        const stats = { 'Watching': 0, 'Completed': 0, 'On Hold': 0, 'Dropped': 0, 'Plan to Watch': 0 };
        if (!anime || !anime.ratings) return stats;
        const counted = new Set();

        // Include logged-in user status
        if (this.loggedInUser) {
            const myId = this.loggedInUser.toLowerCase().replace(/[^a-z0-9]/g, '');
            const r = anime.ratings[myId];
            if (r && r.status) {
                stats[r.status] = (stats[r.status] || 0) + 1;
                counted.add(myId);
            }
        }

        // Group members statuses
        if (this.friends && Array.isArray(this.friends)) {
            this.friends.forEach(f => {
                if (counted.has(f.id)) return;
                counted.add(f.id);
                const r = anime.ratings[f.id];
                const status = r?.status || 'Plan to Watch';
                stats[status] = (stats[status] || 0) + 1;
            });
        }
        return stats;
    }

    addComment(animeId, friendId, text, metadata = {}) {
        if (!friendId || typeof friendId !== 'string') return;
        const anime = this.animes.find(a => a.id === animeId);
        let friend = this.friends.find(f => f.id === friendId);
        
        if (!friend) {
            try {
                const registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                const foundUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === friendId.toLowerCase());
                if (foundUser) {
                    friend = { id: friendId, name: foundUser.username, color: foundUser.color, avatar: foundUser.avatar };
                }
            } catch(e) {}
        }
        
        if (!friend) {
            friend = { id: friendId, name: friendId, color: '#FF4500', avatar: '👤' };
        }
        
        if (anime && text.trim()) {
            if (!anime.comments) anime.comments = [];
            anime.comments.push({
                id: 'c_' + Date.now(),
                friendId: friendId,
                friendName: friend.name.replace(' (Você)', ''),
                comment: text.trim(),
                ...window.AnivoidSync.commentMetadata(metadata),
                timestamp: new Date().toISOString(),
                likes: [],
                replies: []
            });
            this.recordActivity('comment_add', anime, 'escreveu uma critica', friendId);
            this.save();
        }
    }

    addReply(animeId, commentId, friendId, text) {
        if (!friendId || !text.trim()) return;
        const anime = this.animes.find(a => a.id === animeId);
        if (!anime) return;
        const comment = (anime.comments || []).find(c => c.id === commentId);
        if (!comment) return;
        if (!comment.replies) comment.replies = [];

        let friend = this.friends.find(f => f.id === friendId);
        if (!friend) {
            try {
                const reg = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                const found = reg.find(u => u && u.username && u.username.toLowerCase() === friendId.toLowerCase());
                if (found) friend = { id: friendId, name: found.username, color: found.color, avatar: found.avatar };
            } catch(e) {}
        }
        if (!friend) friend = { id: friendId, name: friendId, color: '#FF4500', avatar: '👤' };

        comment.replies.push({
            id: 'r_' + Date.now(),
            friendId: friendId,
            friendName: friend.name.replace(' (Você)', ''),
            reply: text.trim(),
            timestamp: new Date().toISOString()
        });
        this.recordActivity('reply_add', anime, 'respondeu uma critica', friendId);
        this.save();
    }


    addNewFriend(name, avatar, color) {
        const friendUsername = name.trim();
        const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
        
        let registeredUsers = [];
        try {
            registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
        } catch (err) {}

        const friendId = friendUsername.toLowerCase().replace(/[^a-z0-9]/g, '');

        // Check if this friend is already registered. If not, create a virtual account for them.
        let matchedUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === friendUsername.toLowerCase());
        if (!matchedUser) {
            matchedUser = {
                username: friendUsername,
                email: `${friendId}@virtual.anivoid`,
                color: color || '#FF4500',
                avatar: avatar || '👤',
                isVirtual: true,
                friends: [],
                favoriteGenres: [],
                favoriteStudios: [],
                favoriteAnimes: []
            };
            registeredUsers.push(matchedUser);
            storeRegisteredUsers(registeredUsers);
        }

        // Add this friend to the logged-in user's friend list
        if (loggedInUsername) {
            const curUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === loggedInUsername.toLowerCase());
            if (curUser) {
                if (!curUser.friends) curUser.friends = [];
                if (!curUser.friends.some(f => f.toLowerCase().replace(/[^a-z0-9]/g, '') === friendId)) {
                    curUser.friends.push(matchedUser.username);
                    storeRegisteredUsers(registeredUsers);
                }
            }
        }

        // Reload local session from cached data so the friends list is updated instantly
        this.loadLocalSession();

        const addedFriend = this.friends.find(f => f.id === friendId) || {
            id: friendId,
            name: matchedUser.username,
            avatar: matchedUser.avatar,
            color: matchedUser.color
        };

        this.save();
        return addedFriend;
    }

    getFilteredAnimeList() {
        // ── Deduplicate by normalized title (keep entry with most ratings) ──
        const titleMap = new Map();
        this.animes.forEach(anime => {
            const key = (anime.title || '').toLowerCase().trim().replace(/\s+/g, ' ');
            if (!titleMap.has(key)) {
                titleMap.set(key, anime);
            } else {
                const existing = titleMap.get(key);
                const existingScore = Object.keys(existing.ratings || {}).length;
                const newScore = Object.keys(anime.ratings || {}).length;
                // Keep the one with more ratings; on tie keep the one with more comments
                if (newScore > existingScore ||
                   (newScore === existingScore && (anime.comments || []).length > (existing.comments || []).length)) {
                    titleMap.set(key, anime);
                }
            }
        });
        const dedupedAnimes = Array.from(titleMap.values());

        return dedupedAnimes.filter(anime => {
            const archivedJujutsuSeason = anime.id === 'a20' || anime.id === 'a20_s2';
            const shouldShowArchivedSeason = this.sortBy === 'my-score' ||
                this.searchQuery.trim().length > 0 ||
                this.filterSeason !== 'All' ||
                this.filterGenre !== 'All' ||
                this.filterStudio !== 'All' ||
                this.filterYear !== 'All' ||
                this.filterScore !== 'All' ||
                this.filterMALStatus !== 'All';
            if (archivedJujutsuSeason && !shouldShowArchivedSeason) return false;

            // Search match
            const matchesSearch = matchesAnimeSearch(anime, this.searchQuery);
            
            // Season match
            const matchesSeason = this.filterSeason === 'All' || anime.season === this.filterSeason;
            
            // Genre match
            const matchesGenre = this.filterGenre === 'All' || (anime.genres && Array.isArray(anime.genres) && anime.genres.includes(this.filterGenre));

            const matchesStudio = this.filterStudio === 'All' || anime.studio === this.filterStudio;
            const animeYearMatch = String(anime.season || '').match(/\b(19|20)\d{2}\b/);
            const animeYear = animeYearMatch ? animeYearMatch[0] : '';
            const matchesYear = this.filterYear === 'All' || animeYear === this.filterYear;
            const avgScoreForFilter = this.calculateAverageScore(anime.id);
            const myScoreForFilter = parseFloat(anime.ratings?.[this.currentFriendId]?.overall) || 0;
            const scoreBase = this.sortBy === 'my-score' ? myScoreForFilter : avgScoreForFilter;
            const scoreThresholds = {
                '9+': 9,
                '8+': 8,
                '7+': 7,
                'unrated': 0
            };
            const matchesScore = this.filterScore === 'All'
                || (this.filterScore === 'unrated' ? scoreBase <= 0 : scoreBase >= scoreThresholds[this.filterScore]);

            // MAL Status match
            const friendRating = anime.ratings?.[this.currentFriendId];
            const activeStatus = friendRating?.status || 'Plan to Watch';
            const matchesMALStatus = this.filterMALStatus === 'All' || activeStatus === this.filterMALStatus;
            
            // When sorting by personal score, only show animes the user actually rated
            const friendRatingForSort = anime.ratings?.[this.currentFriendId];
            const hasPersonalScore = friendRatingForSort && parseFloat(friendRatingForSort.overall) > 0;
            const matchesMyScore = this.sortBy !== 'my-score' || hasPersonalScore || this.searchQuery.trim().length > 0;

            return matchesSearch && matchesSeason && matchesGenre && matchesStudio && matchesYear && matchesScore && matchesMALStatus && matchesMyScore;
        }).sort((a, b) => {
            if (this.sortBy === 'group-score') {
                return this.calculateAverageScore(b.id) - this.calculateAverageScore(a.id);
            } else if (this.sortBy === 'my-score') {
                const scoreA = parseFloat(a.ratings?.[this.currentFriendId]?.overall) || 0;
                const scoreB = parseFloat(b.ratings?.[this.currentFriendId]?.overall) || 0;
                return scoreB - scoreA;
            } else if (this.sortBy === 'year-desc') {
                const yearA = Number((String(a.season || '').match(/\b(19|20)\d{2}\b/) || [0])[0]) || 0;
                const yearB = Number((String(b.season || '').match(/\b(19|20)\d{2}\b/) || [0])[0]) || 0;
                return yearB - yearA || a.title.localeCompare(b.title);
            } else if (this.sortBy === 'recent-added') {
                const idTime = anime => Number(String(anime.id || '').replace(/^a_/, '')) || 0;
                return idTime(b) - idTime(a) || a.title.localeCompare(b.title);
            } else {
                return a.title.localeCompare(b.title);
            }
        });
    }
}

// Initialise Global State
const state = new AppState();
const standardStudioName = window.AnivoidUI.studioMetadata.standardStudioName;
const {
    getStudioDescription, STUDIO_LOGOS, normalizeStudioLookupKey,
    sanitizeStudioLogoUrl, findLogoInMap, STUDIO_BRAND_COLORS
} = window.AnivoidUI.studioPresentation;
window.__anivoidState = state;
const projectUI = window.AnivoidUI?.site.connect({
    state,
    statuses: STATUS_MAP,
    users: getRegisteredUsersSafe,
    viewerId: getLoggedInProfileId,
    normalizeId: normalizeProfileId,
    studioLogo: getStudioLogo,
    studioDescription: getStudioDescription,
    standardStudio: standardStudioName,
    open: (id, animate = true) => openAnimeDetail(id, animate),
    studio: (name, animate = true) => window.switchTabToStudio(name, animate),
    catalog: () => window.switchTabToAll('#anime-grid-section', true),
    allStudios: () => window.backToStudiosLanding(),
    like: toggleCommentLike,
    history: renderAnimeHistory,
    metadata: value => window.AnivoidSync.commentMetadata(value),
    status: renderDetailStatus
});

try { localStorage.removeItem('anivoid_notifications_v1'); } catch(_) {}

function escapeHtml(value) {
    const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
    let text = String(value ?? '');
    for (let pass = 0; pass < 4; pass++) {
        const decoded = text.replace(/&(?:amp|lt|gt|quot|#39);/g, entity => entities[entity]);
        if (decoded === text) break;
        text = decoded;
    }
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function getRegisteredUsersSafe() {
    try {
        const users = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
        return Array.isArray(users) ? users.filter(user => user && typeof user.username === 'string').map(stripSensitiveUserFields) : [];
    } catch (err) {
        return [];
    }
}

function decodeCatalogText(value) {
    return String(value || '')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function getLoggedInProfileId() {
    return normalizeProfileId(state.loggedInUser || '');
}

function getActiveProfileId() {
    return state.currentFriendId || getLoggedInProfileId() || 'felipe';
}

function sanitizeCommentProfile(comment) {
    if (!comment || typeof comment !== 'object') return comment;
    const authorUser = findRegisteredUser(comment.friendName || comment.author || '');
    return {
        ...comment,
        friendName: authorUser?.username || comment.friendName || comment.author || 'Membro da comunidade',
        friendAvatar: authorUser?.avatar || comment.friendAvatar || DEFAULT_AVATAR_SVG,
        friendColor: authorUser?.color || comment.friendColor || '#FF4500'
    };
}

function findRegisteredUserById(profileId) {
    const cleanId = normalizeProfileId(profileId);
    return getRegisteredUsersSafe().find(user => normalizeProfileId(user?.username) === cleanId) || null;
}

function getRecommendationPeerIds(profileId) {
    const cleanId = normalizeProfileId(profileId);
    const peerIds = new Set();
    const users = getRegisteredUsersSafe();
    const profileUser = users.find(user => normalizeProfileId(user?.username) === cleanId);

    (profileUser?.friends || []).forEach(friendName => {
        const friendId = normalizeProfileId(friendName);
        if (friendId && friendId !== cleanId) peerIds.add(friendId);
    });

    if (!peerIds.size && cleanId === getLoggedInProfileId()) {
        (state.friends || []).forEach(friend => {
            const friendId = normalizeProfileId(friend?.id || friend?.name);
            if (friendId && friendId !== cleanId) peerIds.add(friendId);
        });
    }

    if (!peerIds.size) {
        users.forEach(user => {
            const userId = normalizeProfileId(user?.username);
            if (userId && userId !== cleanId) peerIds.add(userId);
        });
    }

    return peerIds;
}

function recommendationTieBreak(profileId, animeId) {
    const key = `${normalizeProfileId(profileId)}:${animeId || ''}`;
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
        hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
    }
    return (Math.abs(hash) % 1000) / 1000;
}

function getProfileDisplayUser(profileId = state.currentFriendId) {
    return window.AnivoidUI.profiles.displayUser(profileId, getRegisteredUsersSafe(), DEFAULT_AVATAR_SVG);
}

function avatarMarkup(user, sizeClass = 'w-14 h-14', fallbackText = '') {
    const avatar = user?.avatar || DEFAULT_AVATAR_SVG;
    const label = escapeHtml(user?.username || user?.name || fallbackText || 'Usuario');
    if (avatar && (String(avatar).startsWith('data:') || String(avatar).startsWith('http') || String(avatar).startsWith('covers/') || String(avatar).startsWith('logos/'))) {
        return `<img src="${escapeHtml(avatar)}" class="${sizeClass} rounded-full object-cover border border-white/10 shadow-[0_0_18px_rgba(0,0,0,0.45)]" alt="${label}">`;
    }
    return `<span class="${sizeClass} rounded-full bg-white/5 border border-white/10 inline-flex items-center justify-center text-2xl shadow-[0_0_18px_rgba(0,0,0,0.45)]">${escapeHtml(avatar || fallbackText || 'U')}</span>`;
}

function getProfileStats(profileId = state.currentFriendId) {
    return window.AnivoidUI.profiles.profileStats(profileId, state.animes, state.activities);
}

function getStoredNotifications() {
    return window.AnivoidUI.inbox.read(state.loggedInUser, getRegisteredUsersSafe());
}

function setStoredNotifications(items) {
    window.AnivoidUI.inbox.write(state.loggedInUser, items);
}

function isCurrentUserAdmin() {
    return window.AnivoidUI.access.canManageSystem();
}

function decodeCatalogText(value) {
    return String(value || '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/&amp;/g, '&');
}

function setAdminCatalogControlsVisibility() {
    const addButton = document.getElementById('open-add-anime');
    if (!addButton) return;
    if (isCurrentUserAdmin()) {
        addButton.classList.remove('hidden');
        addButton.classList.add('inline-flex');
    } else {
        addButton.classList.add('hidden');
        addButton.classList.remove('inline-flex');
    }
}

function updateCatalogLivePreview() {
    const title = document.getElementById('form-anime-title')?.value.trim();
    const jpTitle = document.getElementById('form-anime-jp-title')?.value.trim();
    const studio = document.getElementById('form-anime-studio')?.value.trim();
    const animeLogo = document.getElementById('form-anime-logo')?.value.trim();
    if (animeLogo) {
        window.AnivoidUI?.animeLogoPresentation?.preloadAnimeLogo?.({ title, japaneseTitle: jpTitle, logoUrl: animeLogo }, 'high');
    }
    const studioLogo = document.getElementById('form-studio-logo')?.value.trim();
    const season = document.getElementById('form-anime-season')?.value.trim();
    const episodes = document.getElementById('form-anime-episodes')?.value.trim();
    const cover = document.getElementById('form-anime-cover')?.value.trim();
    const genresRaw = document.getElementById('form-anime-genres')?.value.trim();
    const synopsis = document.getElementById('form-anime-synopsis')?.value.trim();

    // 1. Title
    const titleEl = document.getElementById('anime-preview-title');
    if (titleEl) titleEl.textContent = title || 'Título Oficial da Obra';

    // 2. Japanese Title
    const jpEl = document.getElementById('anime-preview-jp-title');
    if (jpEl) {
        jpEl.textContent = jpTitle || (title ? '' : 'タイトル');
        jpEl.style.display = jpTitle ? 'block' : (title ? 'none' : 'block');
    }

    // 3. Cover
    const coverEl = document.getElementById('anime-preview-cover');
    if (coverEl) {
        const fallbackCover = 'covers/cyberpunk-edgerunners-2.jpg';
        const coverSrc = cover ? (window.AnivoidUI ? window.AnivoidUI.imageUrl(cover) : cover) : fallbackCover;
        coverEl.src = coverSrc;
    }

    // 4. Studio & Logo
    const studioEl = document.getElementById('anime-preview-studio');
    if (studioEl) studioEl.textContent = studio || 'Estúdio';

    const logoBox = document.getElementById('anime-preview-studio-logo-box');
    const logoImg = document.getElementById('anime-preview-studio-logo');
    if (logoBox && logoImg) {
        const logoUrl = studioLogo || (studio ? (state.studioLogos?.[studio] || STUDIO_LOGOS[studio] || '') : '');
        if (logoUrl) {
            logoImg.src = logoUrl;
            logoBox.classList.remove('hidden');
        } else {
            logoBox.classList.add('hidden');
        }
    }

    // 5. Season & Episodes badges
    const seasonBadge = document.getElementById('anime-preview-season-badge');
    if (seasonBadge) seasonBadge.textContent = season || 'Temporada / Ano';

    const epBadge = document.getElementById('anime-preview-ep-badge');
    if (epBadge) epBadge.textContent = episodes ? (parseInt(episodes) === 1 ? 'Filme' : episodes.includes('ep') ? episodes : `${episodes} eps`) : '12 eps';

    // 6. Genres
    const genresContainer = document.getElementById('anime-preview-genres');
    if (genresContainer) {
        const genreList = genresRaw ? genresRaw.split(',').map(g => g.trim()).filter(Boolean) : ['Ação', 'Sci-Fi'];
        genresContainer.innerHTML = genreList.slice(0, 4).map(g => `<span class="av-genre-chip">${escapeHtml(g)}</span>`).join('');
    }

    // 7. Synopsis
    const synopsisEl = document.getElementById('anime-preview-synopsis');
    if (synopsisEl) {
        synopsisEl.textContent = synopsis || 'Sinopse da obra aparecerá aqui em tempo real conforme você digita ou seleciona uma sugestão do MyAnimeList...';
    }
}
window.updateCatalogLivePreview = updateCatalogLivePreview;

function updateModalScrollLock() {
    if (typeof document === 'undefined') return;
    const hasActiveModal = Boolean(
        document.querySelector(
            '#edit-profile-modal:not(.hidden), #player-profile-modal:not(.hidden), #group-stats-modal:not(.hidden), #notifications-modal:not(.hidden), #activity-history-modal:not(.hidden), #admin-modal:not(.hidden), #backup-modal:not(.hidden), #add-anime-modal:not(.hidden), #add-friend-modal:not(.hidden), #registration-gate:not(.hidden), dialog[open]'
        )
    );
    if (hasActiveModal) {
        document.body?.classList.add('overflow-hidden');
        if (window.lenisStop) window.lenisStop();
    } else {
        document.body?.classList.remove('overflow-hidden');
        if (window.lenisStart) window.lenisStart();
    }
}
window.updateModalScrollLock = updateModalScrollLock;

function closeAnimeCatalogModal() {
    if (window.AnivoidUI.catalogSaveForm()?.close() === false) return;
    window.AnivoidUI.studioLogoField().cancel();
    const modal = document.getElementById('add-anime-modal');
    const form = document.getElementById('add-anime-form');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    if (form) {
        form.reset();
        form.dataset.mode = 'create';
    }
    window.AnivoidUI.catalogLogoField().reset();
    document.body.classList.remove('overflow-hidden');
    updateCatalogLivePreview();
}

function openAnimeCatalogModal(anime = null) {
    if (window.AnivoidUI.catalogSaveForm()?.busy) return;
    if (!isCurrentUserAdmin()) {
        alert('Apenas o administrador pode alterar o catálogo de animes.');
        return;
    }

    const modal = document.getElementById('add-anime-modal');
    const form = document.getElementById('add-anime-form');
    if (!modal || !form) return;

    form.reset();
    form.dataset.mode = anime ? 'edit' : 'create';
    document.getElementById('form-anime-id').value = anime?.id || '';
    
    const modalTitle = document.getElementById('anime-form-modal-title');
    if (modalTitle) {
        modalTitle.innerHTML = anime
            ? 'Editar Obra<span>.</span>'
            : 'Adicionar Obra<span>.</span>';
    }

    const submitBtn = document.getElementById('anime-form-submit');
    if (submitBtn) {
        submitBtn.innerHTML = anime 
            ? '<span>Salvar Alterações</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="av-submit-arrow"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>'
            : '<span>Adicionar ao Catálogo</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="av-submit-arrow"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
    }

    if (anime) {
        document.getElementById('form-anime-title').value = decodeCatalogText(anime.title);
        document.getElementById('form-anime-jp-title').value = decodeCatalogText(anime.japaneseTitle);
        document.getElementById('form-anime-synopsis').value = decodeCatalogText(anime.synopsis);
        document.getElementById('form-anime-studio').value = decodeCatalogText(anime.studio);
        document.getElementById('form-anime-season').value = decodeCatalogText(anime.season);
        document.getElementById('form-anime-episodes').value = decodeCatalogText(anime.episodes);
        document.getElementById('form-anime-cover').value = anime.coverUrl || '';
        document.getElementById('form-studio-logo').value = anime.studioLogoUrl || '';
        document.getElementById('form-anime-genres').value = Array.isArray(anime.genres)
            ? anime.genres.map(decodeCatalogText).join(', ')
            : '';
    }

    window.AnivoidUI.catalogLogoField().reset(anime);
    window.AnivoidUI.catalogSaveForm()?.begin();
    updateCatalogLivePreview();

    const suggestions = document.getElementById('form-anime-suggestions');
    if (suggestions) suggestions.classList.add('hidden');

    if (!modal.dataset.catalogBackdropHooked) {
        modal.dataset.catalogBackdropHooked = 'true';
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeAnimeCatalogModal();
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
                closeAnimeCatalogModal();
            }
        });
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.classList.add('overflow-hidden');
    document.getElementById('form-anime-title')?.focus();
}

function applyCatalogMutationResponse(payload, savedAnime = null) {
    if (savedAnime) {
        const index = state.animes.findIndex(anime => anime.id === savedAnime.id);
        const localAnime = index >= 0 ? state.animes[index] : null;
        const mergedAnime = localAnime
            ? {
                ...savedAnime,
                ratings: savedAnime.ratings || localAnime.ratings || {},
                comments: savedAnime.comments || localAnime.comments || []
            }
            : savedAnime;
        if (index >= 0) state.animes[index] = mergedAnime;
        else state.animes.push(mergedAnime);
        if (savedAnime.studio && savedAnime.studioLogoUrl) {
            state.studioLogos = {
                ...(state.studioLogos || {}),
                [decodeCatalogText(savedAnime.studio)]: savedAnime.studioLogoUrl
            };
            localStorage.setItem('anivoid_studio_logos', JSON.stringify(state.studioLogos));
        }
    }
    if (Array.isArray(payload?.activities)) {
        state.activities = payload.activities;
        localStorage.setItem('anivoid_activities_v1', JSON.stringify(state.activities));
    }
    if (Array.isArray(payload?.registeredUsers)) {
        storeRegisteredUsers(payload.registeredUsers);
    }
    localStorage.setItem('anivoid_list_v2', JSON.stringify(state.animes));
}

async function deleteAnimeAsAdmin(anime) {
    if (!isCurrentUserAdmin() || !anime?.id) return;
    const confirmed = confirm(`Excluir "${decodeCatalogText(anime.title)}" do catálogo?\n\nNotas, comentários e avaliações desta obra também serão removidos. Um backup será criado antes da exclusão.`);
    if (!confirmed) return;

    try {
        await state.syncWithServer();
        const response = await fetch(API_BASE_URL + '/api/admin/delete-anime', {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ animeId: anime.id })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Não foi possível excluir o anime.');

        state.animes = state.animes.filter(item => item.id !== anime.id);
        if (state.featuredAnimeId === anime.id) {
            state.featuredAnimeId = null;
            localStorage.removeItem('anivoid_featured_anime_id');
        }
        applyCatalogMutationResponse(payload);
        state.activeDetailAnimeId = null;
        closeAnimeDetail();
        renderFilters();
        renderAnimeGrid();
        renderFeaturedBanner();
        renderActivitiesFeed();
    } catch (error) {
        alert(error.message || 'Não foi possível excluir o anime.');
    }
}

function updateNotificationBadges() {
    const unread = getStoredNotifications().filter(item => !item.read).length;
    const badge = document.getElementById('notifications-dropdown-badge');
    if (badge) {
        if (unread > 0) {
            badge.textContent = unread > 99 ? '99+' : String(unread);
            badge.classList.remove('hidden');
            badge.classList.add('inline-flex');
        } else {
            badge.classList.add('hidden');
            badge.classList.remove('inline-flex');
        }
    }
}

function renderNotificationsModal() {
    const list = document.getElementById('notifications-list');
    if (!list) return;
    const items = getStoredNotifications();

    const unread = items.filter(item => !item.read).length;
    const countBadge = document.getElementById('notifications-modal-unread-count');
    if (countBadge) {
        if (unread > 0) {
            countBadge.textContent = `${unread} não lida${unread === 1 ? '' : 's'}`;
            countBadge.classList.remove('is-empty');
        } else {
            countBadge.textContent = 'Todas lidas';
            countBadge.classList.add('is-empty');
        }
    }

    if (items.length === 0) {
        list.innerHTML = `
            <div class="av-notif-empty">
                <div class="av-notif-empty-glow" aria-hidden="true"></div>
                <div class="av-notif-empty-emblem">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                        <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
                        <line x1="2" y1="2" x2="22" y2="22"/>
                    </svg>
                </div>
                <h4 class="av-notif-empty-title">Nenhuma notificação por enquanto</h4>
                <p class="av-notif-empty-sub">Você está completamente em dia! Quando outros críticos interagirem com seu acervo, você verá os alertas aqui.</p>
                <div class="av-notif-empty-status">
                    <span class="av-notif-status-dot"></span>
                    <span>Coletivo Ativo &middot; Feed Sincronizado</span>
                </div>
            </div>
        `;
        return;
    }

    let registeredUsers = [];
    try { registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || []; } catch (_) {}
    const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
    const curUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === loggedInUsername.toLowerCase());

    list.innerHTML = items.map(item => {
        const color = item.color || '#FF4500';
        let timeText = '';
        try {
            const date = new Date(item.timestamp);
            timeText = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' às ' + date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        } catch (err) {}

        let iconSvg = '';
        if (item.type === 'friend_request') {
            iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>`;
        } else if (item.type === 'friend_accept') {
            iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m11 17 2 2a1 1 0 0 0 1.4 0l4.6-4.6a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L13 12"/><path d="m3 11 2.6-2.6a2 2 0 0 1 2.8 0l1.4 1.4a2 2 0 0 1 0 2.8L7 15"/></svg>`;
        } else if (item.type === 'rating') {
            iconSvg = `<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
        } else {
            iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
        }

        const actionAttr = item.animeId ? `data-anime-id="${escapeHtml(item.animeId)}"` : '';
        const linkHint = item.animeId ? `
            <span class="av-notif-action-tag">
                <span>Ver obra no acervo</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
            </span>
        ` : '';

        let friendActionsHtml = '';
        if (item.type === 'friend_request') {
            const rawFrom = item.from || (item.message ? item.message.replace(/\s+quer te adicionar.*$/i, '').trim() : '');
            const cleanFrom = escapeHtml(rawFrom);
            const isAlreadyFriend = curUser && curUser.friends && curUser.friends.some(f => f && f.toLowerCase() === rawFrom.toLowerCase());

            if (item.resolved === 'accepted' || isAlreadyFriend) {
                friendActionsHtml = `
                    <div class="av-notif-friend-actions mt-2.5 flex items-center gap-2">
                        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-3.5 h-3.5"><path d="M20 6 9 17l-5-5"/></svg>
                            <span>Amigos</span>
                        </span>
                    </div>
                `;
            } else if (item.resolved === 'declined') {
                friendActionsHtml = `
                    <div class="av-notif-friend-actions mt-2.5 flex items-center gap-2">
                        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono text-gray-400 bg-white/5 border border-white/10">
                            <span>Solicitação recusada</span>
                        </span>
                    </div>
                `;
            } else {
                friendActionsHtml = `
                    <div class="av-notif-friend-actions mt-2.5 flex items-center gap-2 select-none">
                        <button type="button" class="btn-notif-accept inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-500 text-white hover:bg-emerald-600 active:scale-95 transition-all cursor-pointer shadow-[0_2px_10px_rgba(16,185,129,0.3)]" data-from="${cleanFrom}" data-notif-id="${escapeHtml(item.id)}">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="w-3.5 h-3.5"><path d="M20 6 9 17l-5-5"/></svg>
                            <span>Aceitar</span>
                        </button>
                        <button type="button" class="btn-notif-decline inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-mono text-gray-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer border border-white/10" data-from="${cleanFrom}" data-notif-id="${escapeHtml(item.id)}">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-3.5 h-3.5"><path d="M18 6 6 18M6 6l12 12"/></svg>
                            <span>Recusar</span>
                        </button>
                    </div>
                `;
            }
        }

        return `
            <div class="notification-row av-notification-card ${item.read ? 'is-read' : 'is-unread'} ${item.animeId ? 'cursor-pointer' : ''}" style="--note-color:${color}" ${actionAttr}>
                <div class="av-notif-icon-box" style="color:${color}; border-color:${color}44; box-shadow:0 0 16px ${color}22">
                    ${iconSvg}
                </div>
                <div class="av-notif-content">
                    <div class="av-notif-top-row">
                        <h4 class="av-notif-title">${escapeHtml(item.title)}</h4>
                        <span class="av-notif-time-badge">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                            <span>${escapeHtml(timeText)}</span>
                        </span>
                    </div>
                    <p class="av-notif-message">${escapeHtml(item.message)}</p>
                    ${friendActionsHtml}
                    ${linkHint}
                </div>
                ${item.read ? '' : `<span class="av-notif-unread-dot" style="background:${color}; box-shadow:0 0 10px ${color}"></span>`}
            </div>
        `;
    }).join('');

    list.querySelectorAll('.btn-notif-accept').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const fromUsername = btn.dataset.from;
            const notifId = btn.dataset.notifId;
            if (!fromUsername) return;
            btn.disabled = true;
            btn.innerHTML = `<iconify-icon icon="lucide:loader-2" class="animate-spin text-xs"></iconify-icon><span>Aceitando...</span>`;
            const res = await state.respondFriendRequest(fromUsername, 'accept');
            if (res && res.error) {
                alert(res.error);
                renderNotificationsModal();
            } else {
                const stored = getStoredNotifications();
                const targetNotif = stored.find(n => n.id === notifId);
                if (targetNotif) {
                    targetNotif.read = true;
                    targetNotif.resolved = 'accepted';
                    setStoredNotifications(stored);
                }
                window.AnivoidUI.notices.friendship(`Agora você e ${fromUsername} são amigos!`);
                await state.save();
                renderNotificationsModal();
                if (typeof renderCentralDeAmigos === 'function') renderCentralDeAmigos();
                if (typeof renderFriendsDropdown === 'function') renderFriendsDropdown();
            }
        });
    });

    list.querySelectorAll('.btn-notif-decline').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const fromUsername = btn.dataset.from;
            const notifId = btn.dataset.notifId;
            if (!fromUsername) return;
            btn.disabled = true;
            const res = await state.respondFriendRequest(fromUsername, 'decline');
            if (res && res.error) {
                alert(res.error);
            } else {
                const stored = getStoredNotifications();
                const targetNotif = stored.find(n => n.id === notifId);
                if (targetNotif) {
                    targetNotif.read = true;
                    targetNotif.resolved = 'declined';
                    setStoredNotifications(stored);
                }
                await state.save();
                renderNotificationsModal();
                if (typeof renderCentralDeAmigos === 'function') renderCentralDeAmigos();
            }
        });
    });

    list.querySelectorAll('.notification-row[data-anime-id]').forEach(row => {
        row.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            const animeId = row.dataset.animeId;
            if (window.closeNotificationsModal) {
                window.closeNotificationsModal();
            } else {
                const modal = document.getElementById('notifications-modal');
                if (modal) {
                    modal.classList.add('hidden');
                    modal.classList.remove('flex');
                }
            }
            if (animeId) openAnimeDetail(animeId);
        });
    });
}

function markNotificationsRead() {
    const items = getStoredNotifications().map(item => ({ ...item, read: true }));
    setStoredNotifications(items);
    updateNotificationBadges();
    renderNotificationsModal();
    if (hasAuthSession()) {
        fetch(API_BASE_URL + '/api/notifications/read', {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' })
        }).catch(() => {});
    }
}

function clearNotifications() {
    setStoredNotifications([]);
    updateNotificationBadges();
    renderNotificationsModal();
    if (hasAuthSession()) {
        fetch(API_BASE_URL + '/api/notifications/clear', {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' })
        }).catch(() => {});
    }
}

function buildPersonalRecommendations(limit = 3, profileId = state.currentFriendId || getLoggedInProfileId()) {
    const myId = normalizeProfileId(profileId || getLoggedInProfileId());
    if (!myId) return [];
    const profileUser = findRegisteredUserById(myId);
    const preferredGenres = {};
    const preferredStudios = {};

    (profileUser?.favoriteGenres || []).forEach(genre => {
        preferredGenres[genre] = (preferredGenres[genre] || 0) + 12;
    });
    (profileUser?.favoriteStudios || []).forEach(studio => {
        preferredStudios[studio] = (preferredStudios[studio] || 0) + 12;
    });

    (state.animes || []).forEach(anime => {
        const rating = anime?.ratings?.[myId];
        const score = parseFloat(rating?.overall);
        if (!isNaN(score) && score >= 8) {
            (anime.genres || []).forEach(genre => {
                preferredGenres[genre] = (preferredGenres[genre] || 0) + score;
            });
            if (anime.studio) preferredStudios[anime.studio] = (preferredStudios[anime.studio] || 0) + score;
        }
    });

    const groupIds = getRecommendationPeerIds(myId);

    return (state.animes || [])
        .map(anime => {
            const myRating = anime?.ratings?.[myId];
            const myScore = parseFloat(myRating?.overall);
            if (!isNaN(myScore) && myScore > 0) return null;
            if (myRating?.status === 'Completed') return null;

            const friendScores = Object.entries(anime.ratings || {})
                .filter(([userId]) => groupIds.has(normalizeProfileId(userId)))
                .map(([_, rating]) => parseFloat(rating?.overall))
                .filter(score => !isNaN(score) && score > 0);
            const friendAvg = friendScores.length ? friendScores.reduce((sum, score) => sum + score, 0) / friendScores.length : 0;
            const genreBoost = (anime.genres || []).reduce((sum, genre) => sum + (preferredGenres[genre] || 0), 0) / 10;
            const studioBoost = (preferredStudios[anime.studio] || 0) / 12;
            const tasteSeed = recommendationTieBreak(myId, anime.id) * 0.42;
            const score = friendAvg * 1.35 + genreBoost + studioBoost + tasteSeed;
            if (score <= 0) return null;

            const reason = friendAvg >= 8
                ? 'Amigos deram nota alta'
                : genreBoost > 0
                    ? 'Combina com seus g\u00eaneros fortes'
                    : studioBoost > 0
                        ? `Voc\u00ea costuma curtir ${anime.studio}`
                        : 'Boa aposta para testar';
            return { anime, score, friendAvg, reason };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
}

function renderRecommendationsRail() {
    const rail = document.getElementById('recommendations-rail');
    const list = document.getElementById('recommendations-rail-list');
    if (!rail || !list) return;
    const hidden = !!state.activeDetailAnimeId || state.filterMALStatus === 'Studios';
    const recommendations = hidden ? [] : buildPersonalRecommendations(3, state.currentFriendId || getLoggedInProfileId());
    rail.classList.toggle('hidden', !recommendations.length);
    if (recommendations.length) projectUI.renderRecommendations(list, recommendations);
}

function renderAnimeHistory(anime) {
    const list = document.getElementById('detail-history-list');
    const section = document.getElementById('detail-history-section');
    if (!list || !section || !anime) return;

    const rows = [];
    (state.activities || []).forEach(activity => {
        if (activity.animeId === anime.id) {
            rows.push({
                type: activity.type || 'activity',
                title: activity.username || 'Grupo',
                message: `${activity.details || 'interagiu'} em ${activity.animeTitle || anime.title}`,
                timestamp: activity.timestamp,
                color: activity.userColor || '#FF4500',
                icon: getActivityMeta(activity).icon
            });
        }
    });
    (anime.comments || []).forEach(comment => {
        rows.push({
            type: 'comment',
            title: comment.friendName || comment.friendId || 'Review',
            message: `review: ${String(comment.comment || '').slice(0, 90)}`,
            timestamp: comment.timestamp,
            color: getProfileDisplayUser(comment.friendId).color,
            icon: 'lucide:message-circle'
        });
        (comment.replies || []).forEach(reply => {
            rows.push({
                type: 'reply',
                title: reply.friendName || reply.friendId || 'Resposta',
                message: `respondeu: ${String(reply.reply || '').slice(0, 80)}`,
                timestamp: reply.timestamp,
                color: getProfileDisplayUser(reply.friendId).color,
                icon: 'lucide:reply'
            });
        });
    });

    Object.entries(anime.ratings || {}).forEach(([userId, rating]) => {
        const overall = parseFloat(rating?.overall);
        if (!isNaN(overall) && overall > 0) {
            const user = getProfileDisplayUser(userId);
            rows.push({
                type: 'rating_snapshot',
                title: user.username,
                message: `nota atual ${overall} com status ${(STATUS_MAP[rating.status] || STATUS_MAP['Plan to Watch']).label}`,
                timestamp: rating.updatedAt || '',
                color: user.color,
                icon: 'lucide:star'
            });
        }
    });

    const sortedRows = rows
        .filter(row => row.timestamp || row.type === 'rating_snapshot')
        .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))
        .slice(0, 7);

    if (sortedRows.length === 0) {
        list.innerHTML = `<p class="text-[11px] text-gray-500 italic py-2">Sem historico registrado para esta obra ainda.</p>`;
        return;
    }

    list.innerHTML = sortedRows.map(row => {
        let timeText = '';
        if (row.timestamp) {
            try {
                const date = new Date(row.timestamp);
                timeText = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
            } catch (err) {}
        } else {
            timeText = 'atual';
        }
        return `
            <div class="history-row rounded-2xl border border-white/5 bg-white/[0.035] p-3 flex gap-3 items-start">
                <div class="w-8 h-8 rounded-xl bg-black/40 border border-white/10 flex items-center justify-center shrink-0" style="color:${row.color}; box-shadow:0 0 16px ${row.color}20">
                    <iconify-icon icon="${row.icon}" class="text-sm"></iconify-icon>
                </div>
                <div class="min-w-0 flex-grow">
                    <div class="flex items-center justify-between gap-2">
                        <b class="text-[11px] font-mono truncate" style="color:${row.color}">${escapeHtml(row.title)}</b>
                        <span class="text-[9px] text-gray-600 font-mono shrink-0">${escapeHtml(timeText)}</span>
                    </div>
                    <p class="text-[10px] text-gray-400 mt-0.5 leading-relaxed">${escapeHtml(row.message)}</p>
                </div>
            </div>
        `;
    }).join('');
}

function toggleCommentLike(animeId, commentId) {
    const userId = getLoggedInProfileId();
    const anime = state.animes.find(item => item.id === animeId);
    const comment = anime?.comments?.find(item => item.id === commentId);
    if (!anime || !comment || !userId) return;
    if (!Array.isArray(comment.likes)) comment.likes = [];
    const normalizedLikes = comment.likes.map(normalizeProfileId).filter(Boolean);
    if (normalizedLikes.includes(userId)) {
        comment.likes = normalizedLikes.filter(id => id !== userId);
    } else {
        comment.likes = [...new Set([...normalizedLikes, userId])];
    }
    state.save();
    renderComments(anime);
}

async function exportBackupData() {
    if (!isCurrentUserAdmin()) return;
    const accessVersion = window.AnivoidUI.session.version();
    let payload = null;
    if (isCurrentUserAdmin() && hasAuthSession()) {
        try {
            const response = await fetch(API_BASE_URL + '/api/admin/export-state', {
                method: 'GET',
                headers: authHeaders(),
                cache: 'no-store'
            });
            if (response.ok) payload = await response.json();
        } catch (err) {
            console.warn('Server backup export failed:', err);
        }
    }
    if (!payload) payload = {
        app: 'anivoid',
        version: 2,
        exportedAt: new Date().toISOString(),
        loggedInUser: state.loggedInUser,
        registeredUsers: getRegisteredUsersSafe(),
        currentFriendId: state.currentFriendId,
        featuredAnimeId: state.featuredAnimeId,
        studioLogos: state.studioLogos || {},
        animes: state.animes || [],
        notifications: getStoredNotifications()
    };
    if (!window.AnivoidUI.session.isCurrent(accessVersion) || !isCurrentUserAdmin()) return;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `anivoid-backup-${date}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup exportado', 'Arquivo de seguranca criado neste navegador.', 'backup', '#22c55e');
}

function importBackupData(file) {
    if (!file || !isCurrentUserAdmin()) return;
    const accessVersion = window.AnivoidUI.session.version();
    const reader = new FileReader();
    reader.onload = () => {
        if (!window.AnivoidUI.session.isCurrent(accessVersion) || !isCurrentUserAdmin()) return;
        try {
            const payload = JSON.parse(String(reader.result || '{}'));
            if (!payload || payload.app !== 'anivoid' || !Array.isArray(payload.animes)) {
                alert('Arquivo de backup invalido.');
                return;
            }
            if (!confirm('Importar este backup vai substituir os dados locais deste navegador. Continuar?')) return;
            state.animes = payload.animes;
            state.studioLogos = payload.studioLogos && typeof payload.studioLogos === 'object' ? payload.studioLogos : {};
            state.currentFriendId = payload.currentFriendId || state.currentFriendId;
            state.featuredAnimeId = payload.featuredAnimeId || state.featuredAnimeId;
            localStorage.setItem('anivoid_list_v2', JSON.stringify(state.animes));
            localStorage.setItem('anivoid_studio_logos', JSON.stringify(state.studioLogos));
            if (Array.isArray(payload.registeredUsers)) storeRegisteredUsers(payload.registeredUsers);
            if (Array.isArray(payload.notifications)) setStoredNotifications(payload.notifications);
            state.loadLocalSession();
            renderFilters();
            renderFriendsDropdown();
            updateProfileIndicator();
            renderAnimeGrid();
            renderFeaturedBanner();
            renderRecommendationsRail();
            showToast('Backup importado', 'Dados locais restaurados com sucesso.', 'backup', '#22c55e');
        } catch (err) {
            console.error(err);
            alert('Nao foi possivel importar este backup.');
        }
    };
    reader.readAsText(file);
}

function closePlayerProfileModal(options) {
    const modal = document.getElementById('player-profile-modal');
    if (modal) window.AnivoidUI.profileDialogs.close(modal, options);
}
window.closePlayerProfileModal = closePlayerProfileModal;

function renderPlayerProfileModal(profileId = state.currentFriendId) {
    const modal = document.getElementById('player-profile-modal');
    const content = document.getElementById('player-profile-content');
    if (!modal || !content) return;
    const user = getProfileDisplayUser(profileId);
    if (!user.available) {
        content.innerHTML = '<div class="av-player-unavailable"><h2>Perfil indisponível</h2><p>Este membro pode ter saído do coletivo. Atualize a lista de amigos e tente novamente.</p><button type="button">Fechar perfil</button></div>';
        content.querySelector('button').addEventListener('click', () => closePlayerProfileModal());
        window.AnivoidUI.profileDialogs.open(modal);
        return;
    }
    const stats = getProfileStats(user.id);
    const badges = getUserBadgesHtml({ ...user, username: user.username, name: user.username });
    const isOwnProfile = normalizeProfileId(user.username) === getLoggedInProfileId();
    const scoreColor = getScoreColor(stats.avgScore);
    const completed = stats.statusCounts.Completed || 0;
    const watching = stats.statusCounts.Watching || 0;
    const completionRate = stats.completionRate;

    const bannerUrl = user.banner || 'covers/cyberpunk-edgerunners-2.jpg';


    // Achievement cards
    const achievementCards = [
        { 
            label: 'Maratonista', 
            value: `${stats.totalEpisodes} episódios`, 
            active: stats.totalEpisodes >= 50,
            icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 11 2-6h3l-2 6M7 11l2-6h3l-2 6M10 11l2-6h3l-2 6M2 11h20v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/></svg>`
        },
        { 
            label: 'Crítico', 
            value: `${stats.ratingCount} ${stats.ratingCount === 1 ? 'avaliação' : 'avaliações'}`,
            active: stats.ratingCount >= 10,
            icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`
        },
        { 
            label: 'Voz do Coletivo', 
            value: `${stats.commentsCount} análises`, 
            active: stats.commentsCount >= 3,
            icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`
        },
        { 
            label: 'Finalizador', 
            value: `${completed} animes`, 
            active: completed >= 5,
            icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>`
        }
    ].map(card => `
        <div class="av-player-trophy-card ${card.active ? 'is-active' : ''}">
            <div class="av-player-trophy-top">
                <div class="av-player-trophy-icon">
                    ${card.icon}
                </div>
                <span class="av-player-trophy-status ${card.active ? 'is-unlocked' : ''}">
                    <span class="av-trophy-dot"></span>
                    ${card.active ? 'Desbloqueado' : 'Em Progresso'}
                </span>
            </div>
            <div class="av-player-trophy-meta">
                <h4 class="av-player-trophy-title">${escapeHtml(card.label)}</h4>
                <p class="av-player-trophy-val">${escapeHtml(card.value)}</p>
            </div>
        </div>
    `).join('');

    // Favorite Anime Cards (Top 3)
    const favoriteAnimeCards = stats.topAnime.slice(0, 3).map(item => {
        const color = getScoreColor(item.overall);
        return `
            <button type="button" class="av-player-poster-card group" data-anime-id="${escapeHtml(item.anime.id)}" title="${escapeHtml(item.anime.title)}">
                <div class="av-player-poster-media">
                    <img src="${escapeHtml(window.AnivoidUI.imageUrl(item.anime.coverUrl))}" alt="${escapeHtml(item.anime.title)}" loading="lazy">
                    <div class="av-player-poster-tint"></div>
                    <span class="av-player-poster-score" style="color:${color.text}; border-color:${color.text}44; box-shadow:0 0 16px ${color.glow}">
                        <svg viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                        <span>${item.overall.toFixed(1)}</span>
                    </span>
                    <div class="av-player-poster-info">
                        <h4 class="av-player-poster-title">${escapeHtml(item.anime.title)}</h4>
                    </div>
                </div>
            </button>
        `;
    }).join('');

    // Genre meters (Top 4)
    const genreRows = stats.topGenres.length ? stats.topGenres.slice(0, 4).map(genre => {
        const color = getScoreColor(genre.avg);
        const percent = Math.min(100, Math.max(10, genre.avg * 10));
        return `
            <div class="av-genre-meter-item">
                <div class="av-genre-meter-header">
                    <span class="av-genre-meter-name">${escapeHtml(genre.name)}</span>
                    <span class="av-genre-meter-score" style="color:${color.text}">${genre.avg.toFixed(1)}</span>
                </div>
                <div class="av-genre-meter-track">
                    <span class="av-genre-meter-bar" style="width:${percent}%; background:${color.text}; box-shadow:0 0 10px ${color.glow}"></span>
                </div>
            </div>
        `;
    }).join('') : `<p class="av-player-empty-text">Sem gêneros registrados ainda.</p>`;

    // Studio rows (Top 4)
    const studioRows = stats.topStudios.length ? stats.topStudios.slice(0, 4).map(studio => {
        const color = getScoreColor(studio.avg);
        return `
            <button type="button" class="av-studio-pill-item group" data-studio="${escapeHtml(studio.name)}" title="Ver animes do estúdio ${escapeHtml(studio.name)}">
                <div class="av-studio-pill-left">
                    <span class="av-studio-pill-dot"></span>
                    <span class="av-studio-pill-name">${escapeHtml(studio.name)}</span>
                </div>
                <div class="av-studio-pill-right">
                    <span class="av-studio-pill-score" style="color:${color.text}">★ ${studio.avg.toFixed(1)}</span>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="av-studio-pill-arrow"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                </div>
            </button>
        `;
    }).join('') : `<p class="av-player-empty-text">Sem estúdios favoritos ainda.</p>`;

    // Activity timeline (Top 5)
    const activityRows = stats.recentActivities.length ? stats.recentActivities.slice(0, 5).map(activity => {
        const meta = getActivityMeta(activity);
        return `
            <button type="button" class="av-activity-timeline-row group" data-anime-id="${escapeHtml(activity.animeId || '')}">
                <div class="av-activity-icon-badge" style="color:${meta.color}; border-color:${meta.color}40; background:${meta.color}14">
                    <iconify-icon icon="${meta.icon}"></iconify-icon>
                </div>
                <div class="av-activity-row-body">
                    <p class="av-activity-details-text">${escapeHtml(activity.details || 'Atividade')}</p>
                    <span class="av-activity-anime-name">${escapeHtml(activity.animeTitle || '')}</span>
                </div>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="av-activity-row-arrow"><path d="M9 18l6-6-6-6"/></svg>
            </button>
        `;
    }).join('') : `<p class="av-player-empty-text">Sem atividade recente visível.</p>`;

    content.innerHTML = `
        <!-- HERO SECTION (Cinematic Banner & Profile Identity) -->
        <div class="av-player-hero av-player-stagger-1" style="--profile-accent:${user.color}">
            <div class="av-player-hero-banner" >
                <div class="av-player-hero-tint"></div>
                <button type="button" id="close-player-profile" class="av-stats-close-btn av-player-close-btn" aria-label="Fechar perfil">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M18 6 6 18M6 6l12 12"/>
                    </svg>
                </button>
            </div>

            <!-- Identity Row -->
            <div class="av-player-identity-strip">
                <div class="av-player-avatar-box">
                    <div class="av-player-avatar-ring" style="--profile-accent:${user.color}">
                        ${avatarMarkup(user, 'w-20 h-20 md:w-24 md:h-24', user.username?.[0] || 'U')}
                    </div>
                </div>
                <div class="av-player-identity-meta">
                    <div class="av-stats-eyebrow">
                        <span class="av-stats-dot" style="background:${user.color}; box-shadow:0 0 8px ${user.color}"></span>
                        <span>Perfil Oficial &middot; ANIVØID Collective</span>
                    </div>
                    <div class="av-player-title-row">
                        <h2 class="av-player-name">${escapeHtml(user.username)}</h2>
                        <div class="av-player-badges">${badges}</div>
                    </div>
                    <div class="av-player-meta-chips">
                        <span class="av-player-chip">
                            <span class="av-chip-label">Nível</span>
                            <b class="text-white">${stats.level}</b>
                        </span>
                        <span class="av-player-chip">
                            <span class="av-chip-label">Catálogo</span>
                            <b class="text-white">${stats.trackedCount} ${stats.trackedCount === 1 ? 'título' : 'títulos'}</b>
                        </span>
                        <span class="av-player-chip">
                            <span class="av-chip-label">Total Assistido</span>
                            <b class="text-white">${stats.totalEpisodes} eps</b>
                        </span>
                    </div>
                </div>
            </div>
        </div>

        <!-- SCROLLABLE BODY (HUD, Trophies, Top Animes, DNA & History) -->
        <div class="av-player-scroll-body">
            
            <!-- SECTION 1: KEY METRIC HUD -->
            <div class="av-player-hud-grid av-player-stagger-2">
                <div class="av-player-hud-card">
                    <div class="av-hud-card-top">
                        <span class="av-hud-eyebrow">Média Geral</span>
                        <span class="av-hud-badge-dot" style="background:${scoreColor.text}; box-shadow:0 0 8px ${scoreColor.glow}"></span>
                    </div>
                    <div class="av-hud-card-val" style="color:${scoreColor.text}; text-shadow:0 0 20px ${scoreColor.glow}">
                        ${stats.avgScore > 0 ? stats.avgScore.toFixed(1) : '-'}
                    </div>
                    <p class="av-hud-card-sub">Padrão de rigor avaliativo</p>
                </div>

                <div class="av-player-hud-card">
                    <div class="av-hud-card-top">
                        <span class="av-hud-eyebrow">Obras Avaliadas</span>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="av-hud-icon"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 8 6 4-6 4Z"/></svg>
                    </div>
                    <div class="av-hud-card-val text-white">
                        ${stats.ratingCount}
                    </div>
                    <p class="av-hud-card-sub">${completed} concluídos &middot; ${watching} em andamento</p>
                </div>

                <div class="av-player-hud-card">
                    <div class="av-hud-card-top">
                        <span class="av-hud-eyebrow">Episódios Vistos</span>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="av-hud-icon"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                    </div>
                    <div class="av-hud-card-val text-white">
                        ${stats.totalEpisodes}
                    </div>
                    <p class="av-hud-card-sub">~${Math.round(stats.totalEpisodes * 23 / 60)}h estimadas em tela</p>
                </div>

                <div class="av-player-hud-card">
                    <div class="av-hud-card-top">
                        <span class="av-hud-eyebrow">Taxa de Conclusão</span>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="av-hud-icon"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                    </div>
                    <div class="av-hud-card-val text-white">
                        ${completionRate}%
                    </div>
                    <div class="av-hud-mini-progress">
                        <span style="width:${completionRate}%; background:var(--av-accent)"></span>
                    </div>
                </div>
            </div>

            ${isOwnProfile ? `
            <!-- SECTION 2: CONQUISTAS & DISTINÇÕES (perfil do proprietário) -->
            <div class="av-player-trophies-grid av-player-stagger-3">
                ${achievementCards}
            </div>
            ` : ''}

            <!-- SECTION 3: TOP OBRAS + DNA + HISTÓRICO -->
            <div class="av-player-content-grid av-player-stagger-4">
                
                <!-- Left Column (60%): Top Obras + Gêneros + Estúdios -->
                <div class="av-player-main-col">
                    
                    <!-- Top Obras -->
                    <div class="av-player-section-card">
                        <div class="av-section-card-header">
                            <div>
                                <span class="av-eyebrow">Curadoria Pessoal</span>
                                <h3 class="av-section-title">Obras Mais Bem Avaliadas</h3>
                            </div>
                            <span class="av-section-badge">Top 3 Notas</span>
                        </div>
                        <div class="av-player-posters-grid">
                            ${favoriteAnimeCards || '<p class="av-player-empty-text">Nenhuma obra avaliada com nota ainda.</p>'}
                        </div>
                    </div>

                    <!-- DNA Gêneros & Estúdios -->
                    <div class="av-player-dna-grid">
                        
                        <!-- Assinatura de Gênero -->
                        <div class="av-player-sub-card">
                            <div class="av-section-card-header">
                                <div>
                                    <span class="av-eyebrow">Preferências</span>
                                    <h4 class="av-sub-title">Gêneros Fortes</h4>
                                </div>
                            </div>
                            <div class="av-genre-meters-list">
                                ${genreRows}
                            </div>
                        </div>

                        <!-- Estúdios Fortes -->
                        <div class="av-player-sub-card">
                            <div class="av-section-card-header">
                                <div>
                                    <span class="av-eyebrow">Produção</span>
                                    <h4 class="av-sub-title">Estúdios Fortes</h4>
                                </div>
                            </div>
                            <div class="av-studios-pills-list">
                                ${studioRows}
                            </div>
                        </div>

                    </div>
                </div>

                <!-- Right Column (40%): Atividade Recente + Distribuição -->
                <div class="av-player-side-col">
                    
                    <!-- Atividade Recente -->
                    <div class="av-player-section-card">
                        <div class="av-section-card-header">
                            <div>
                                <span class="av-eyebrow">Timeline</span>
                                <h3 class="av-section-title">Histórico Recente</h3>
                            </div>
                            <span class="av-pulse-indicator">
                                <span class="av-live-pulse"></span>
                                Ativo
                            </span>
                        </div>
                        <div class="av-activity-list">
                            ${activityRows}
                        </div>
                    </div>

                    <!-- Distribuição do Acervo -->
                    <div class="av-player-sub-card">
                        <div class="av-section-card-header">
                            <div>
                                <span class="av-eyebrow">Acervo</span>
                                <h4 class="av-sub-title">Distribuição</h4>
                            </div>
                        </div>
                        <div class="av-status-distrib-grid">
                            <div class="av-distrib-item">
                                <span class="av-distrib-label">Assistindo</span>
                                <b class="av-distrib-val text-emerald-400">${watching}</b>
                            </div>
                            <div class="av-distrib-item">
                                <span class="av-distrib-label">Concluídos</span>
                                <b class="av-distrib-val text-white">${completed}</b>
                            </div>
                            <div class="av-distrib-item">
                                <span class="av-distrib-label">Na Fila</span>
                                <b class="av-distrib-val text-white/70">${stats.statusCounts['Plan to Watch'] || 0}</b>
                            </div>
                            <div class="av-distrib-item">
                                <span class="av-distrib-label">Reviews</span>
                                <b class="av-distrib-val text-white">${stats.commentsCount}</b>
                            </div>
                        </div>
                    </div>

                </div>

            </div>

        </div>
    `;

    // Set media through the CSSOM, never by interpolating untrusted CSS into HTML.
    const banner = content.querySelector('.av-player-hero-banner');
    if (banner) {
        banner.style.backgroundImage = `linear-gradient(180deg, rgba(8,9,10,.3), rgba(12,13,16,1)), url(${JSON.stringify(bannerUrl)})`;
        banner.style.backgroundSize = 'cover'; banner.style.backgroundPosition = 'center';
    }
    // Modal listeners
    const closeModal = () => {
        closePlayerProfileModal();
    };

    content.querySelector('#close-player-profile')?.addEventListener('click', closeModal);

    content.querySelectorAll('[data-anime-id]').forEach(item => {
        item.addEventListener('click', () => {
            const id = item.dataset.animeId;
            closePlayerProfileModal({ immediate: true, restoreFocus: false });
            if (id) openAnimeDetail(id);
        });
    });

    content.querySelectorAll('[data-studio]').forEach(item => {
        item.addEventListener('click', () => {
            const studio = item.dataset.studio;
            closePlayerProfileModal({ immediate: true, restoreFocus: false });
            if (studio) window.switchTabToStudio(studio);
        });
    });

    // Backdrop click listener
    if (!modal.dataset.profileBackdropHooked) {
        modal.dataset.profileBackdropHooked = 'true';
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeModal();
            }
        });
    }

    window.AnivoidUI.profileDialogs.open(modal);
}

function setupUtilityModals() {
    const closeDropdown = () => window.AnivoidUI.account.close({ animate: false, restoreFocus: false });

    const bindOnce = (id, event, handler) => {
        const el = document.getElementById(id);
        if (!el || el.dataset.utilityHooked === id) return;
        el.dataset.utilityHooked = id;
        el.addEventListener(event, handler);
    };

    bindOnce('open-player-profile', 'click', (event) => {
        event.stopPropagation();
        closeDropdown();
        renderPlayerProfileModal(state.currentFriendId);
    });
    function closeNotificationsModal() {
        const modal = document.getElementById('notifications-modal');
        if (!modal || modal.classList.contains('hidden') || modal.classList.contains('is-closing')) return;
        if (window.lenisStart) window.lenisStart();
        modal.classList.add('is-closing');
        setTimeout(() => {
            modal.classList.remove('is-closing');
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 220);
    }
    window.closeNotificationsModal = closeNotificationsModal;

    bindOnce('open-notifications', 'click', (event) => {
        event.stopPropagation();
        closeDropdown();
        if (window.lenisStop) window.lenisStop();
        renderNotificationsModal();
        const modal = document.getElementById('notifications-modal');
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }
    });
    bindOnce('close-notifications', 'click', () => {
        closeNotificationsModal();
    });
    const notifModal = document.getElementById('notifications-modal');
    if (notifModal) {
        bindElementOnce(notifModal, 'backdropNotif', 'click', (e) => {
            if (e.target === notifModal) {
                closeNotificationsModal();
            }
        });
        if (!document.documentElement.dataset.notifEscHooked) {
            document.documentElement.dataset.notifEscHooked = 'true';
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !notifModal.classList.contains('hidden')) {
                    closeNotificationsModal();
                }
            });
        }
    }
    bindOnce('mark-notifications-read', 'click', markNotificationsRead);
    bindOnce('clear-notifications', 'click', clearNotifications);
    bindOnce('open-activity-history', 'click', () => {
        renderActivityHistoryModal();
        const modal = document.getElementById('activity-history-modal');
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }
    });
    bindOnce('close-activity-history', 'click', () => {
        const modal = document.getElementById('activity-history-modal');
        if (modal) {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }
    });
    bindOnce('open-admin-center', 'click', (event) => {
        event.stopPropagation();
        closeDropdown();
        if (!isCurrentUserAdmin()) return;
        const modal = document.getElementById('admin-modal');
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            renderAdminCenter();
        }
    });
    bindOnce('close-admin-center', 'click', () => {
        const modal = document.getElementById('admin-modal');
        if (modal) {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }
    });
    bindOnce('admin-create-backup', 'click', async () => {
        try {
            const data = await loadAdminBackups(true);
            renderAdminBackups(data.backups || []);
            showToast('Backup criado', 'Snapshot do D1 salvo com sucesso.', 'backup', '#22c55e');
        } catch (err) {
            alert('Nao foi possivel criar backup agora.');
        }
    });
    bindOnce('open-backup-center', 'click', (event) => {
        event.stopPropagation();
        if (!isCurrentUserAdmin()) return;
        closeDropdown();
        const modal = document.getElementById('backup-modal');
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }
    });
    bindOnce('close-backup-center', 'click', () => {
        const modal = document.getElementById('backup-modal');
        if (modal) {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }
    });
    bindOnce('export-backup-btn', 'click', exportBackupData);
    bindOnce('import-backup-btn', 'click', () => { if (isCurrentUserAdmin()) document.getElementById('import-backup-file')?.click(); });
    bindOnce('import-backup-file', 'change', (event) => importBackupData(event.target.files?.[0]));
}

function markViewEntered(element) {
    if (!element) return;
    if (element.dataset.viewEntered) return;
    element.dataset.viewEntered = 'true';
    element.classList.add('view-enter-soft');
}

function bindElementOnce(element, key, event, handler) {
    if (!element) return false;
    const attr = `bound${key.replace(/[^a-z0-9]/gi, '')}`;
    if (element.dataset[attr]) return false;
    element.dataset[attr] = 'true';
    element.addEventListener(event, handler);
    return true;
}

let authGateReturnFocus = null;
function setAuthBackgroundInert(active) {
    for (const child of document.body.children) {
        if (child.id === 'registration-gate' || child.id === 'password-recovery-dialog' || child.id === 'splash-screen' || child.tagName === 'SCRIPT') continue;
        if (active) {
            if (!child.inert) { child.inert = true; child.dataset.authGateInert = 'true'; }
        } else if (child.dataset.authGateInert) {
            child.inert = false;
            delete child.dataset.authGateInert;
        }
    }
}

function hideRegistrationGate() {
    document.body.classList.remove('auth-gate-active');
    setAuthBackgroundInert(false);
    if (authGateReturnFocus?.isConnected) authGateReturnFocus.focus({ preventScroll: true });
    const regGate = document.getElementById('registration-gate');
    if (regGate) {
        regGate.classList.add('hidden');
        regGate.classList.remove('flex');
    }
    document.body.classList.remove('overflow-hidden');
    if (!window.location.hash || window.location.hash === '#featured-banner-wrapper' || window.location.hash === '#anime-grid-section') {
        if (!window.__anivoidHasEnteredSite) {
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            if (document.documentElement) document.documentElement.scrollTop = 0;
            if (document.body) document.body.scrollTop = 0;
        }
    }
}

function removeLegacyRecoveryAccessLinks() {
    document.querySelectorAll('button, a').forEach(el => {
        const text = (el.textContent || '').trim().toLowerCase();
        if (text.includes('recuperar acesso')) el.remove();
    });
}

function showRegistrationGate() {
    document.body.classList.add('overflow-hidden');
    document.body.classList.add('auth-gate-active');
    const regGate = document.getElementById('registration-gate');
    if (regGate) {
        removeLegacyRecoveryAccessLinks();
        regGate.classList.remove('hidden');
        regGate.classList.add('flex');
        initRegistrationOptions();
        if (window.AnivoidUI.session.needsLogin()) document.getElementById('tab-login')?.click();
        if (!regGate.contains(document.activeElement)) authGateReturnFocus = document.activeElement;
        setAuthBackgroundInert(true);
        if (!regGate.dataset.focusBound) {
            regGate.dataset.focusBound = 'true';
            regGate.addEventListener('keydown', event => {
                if (event.key !== 'Tab') return;
                const controls = [...regGate.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')].filter(element => !element.disabled && element.getClientRects().length && element.tabIndex >= 0);
                const first = controls[0], last = controls[controls.length - 1];
                if (!first) return;
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            });
        }
        requestAnimationFrame(() => regGate.querySelector('button:not([disabled])')?.focus({ preventScroll: true }));
    }
}

// --- DOM ELEMENTS AND EVENT LISTENERS ---

// ==========================================================================
// AWWWARDS MOTION SUITE: LENIS SMOOTH SCROLL & GSAP CREATIVE CHOREOGRAPHY
// ==========================================================================

function initMotionSuite() {
    if (typeof window === 'undefined') return;

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 1. Tag only overlay modals and internal dropdowns with data-lenis-prevent
    const preventSelectors = [
        '#edit-profile-modal',
        '#player-profile-modal',
        '#group-stats-modal',
        '#notifications-modal',
        '#friends-dropdown',
        '#registration-gate',
        '#activity-history-modal',
        '#admin-modal',
        '#backup-modal',
        '#add-anime-modal',
        '#add-friend-modal',
        '.av-friends-shell',
        '.av-friends-studio-layout',
        '.av-player-modal-shell',
        '.av-stats-scroll-content',
        '.av-account-scroll',
        '.av-sug-list'
    ];
    preventSelectors.forEach(sel => {
        document.querySelectorAll(sel).forEach(el => {
            el.setAttribute('data-lenis-prevent', 'true');
        });
    });

    // 2. Initialize Lenis Smooth Scroll
    if (typeof Lenis !== 'undefined' && !reducedMotion && !window.lenis) {
        try {
            window.lenis = new Lenis({
                duration: 0.92,
                easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
                orientation: 'vertical',
                gestureOrientation: 'vertical',
                smoothWheel: true,
                wheelMultiplier: 0.98,
                touchMultiplier: 1.0,
                syncTouch: true,
                infinite: false,
                prevent: (node) => {
                    if (!node || typeof node.closest !== 'function') return false;
                    const activeModal = node.closest(
                        '#edit-profile-modal:not(.hidden), #player-profile-modal:not(.hidden), #group-stats-modal:not(.hidden), #notifications-modal:not(.hidden), #activity-history-modal:not(.hidden), #admin-modal:not(.hidden), #backup-modal:not(.hidden), #add-anime-modal:not(.hidden), #add-friend-modal:not(.hidden)'
                    );
                    if (activeModal) return true;
                    return Boolean(
                        node.closest('.av-account-scroll') ||
                        node.closest('.av-sug-list') ||
                        node.closest('.av-stats-scroll-content')
                    );
                }
            });

            if (!window.__anivoidHasEnteredSite && (!window.location.hash || window.location.hash === '#featured-banner-wrapper' || window.location.hash === '#anime-grid-section')) {
                try {
                    window.lenis.scrollTo(0, { immediate: true, force: true });
                } catch (_) {}
            }

            // Connect Lenis to GSAP ticker if available, or fallback to requestAnimationFrame
            if (typeof gsap !== 'undefined') {
                if (typeof ScrollTrigger !== 'undefined') {
                    gsap.registerPlugin(ScrollTrigger);
                    window.lenis.on('scroll', ScrollTrigger.update);
                }
                gsap.ticker.add((time) => {
                    window.lenis?.raf(time * 1000);
                });
                gsap.ticker.lagSmoothing(0);
            } else {
                function raf(time) {
                    window.lenis?.raf(time);
                    requestAnimationFrame(raf);
                }
                requestAnimationFrame(raf);
            }

            // Global scroll control helpers
            window.lenisStop = () => window.lenis?.stop();
            window.lenisStart = () => window.lenis?.start();

            // Recalculate Lenis bounds on window resize/DPI zoom change (vital for laptop viewport shifts)
            let lenisResizeTimer;
            window.addEventListener('resize', () => {
                clearTimeout(lenisResizeTimer);
                lenisResizeTimer = setTimeout(() => {
                    if (window.lenis) {
                        try {
                            window.lenis.resize();
                            if (typeof ScrollTrigger !== 'undefined') {
                                ScrollTrigger.refresh();
                            }
                        } catch (_) {}
                    }
                }, 150);
            }, { passive: true });

            // Smooth anchor links interceptor
            document.addEventListener('click', (e) => {
                const anchor = e.target.closest('a[href^="#"]');
                if (!anchor) return;
                const targetId = anchor.getAttribute('href');
                if (!targetId || targetId === '#' || targetId === '#!') return;
                if (targetId.startsWith('#obra/') || targetId.startsWith('#estudio/')) return;
                try {
                    const targetEl = document.querySelector(targetId);
                    if (targetEl && window.lenis) {
                        e.preventDefault();
                        window.lenis.scrollTo(targetEl, { offset: -24, duration: 0.95 });
                    }
                } catch (_) {}
            });
        } catch (err) {
            console.warn('Lenis init notice:', err);
        }
    }

    // 3. GSAP Creative Choreography
    if (typeof gsap !== 'undefined' && !reducedMotion) {
        try {
            // A. Hero Parallax on Scroll
            const heroWrapper = document.getElementById('featured-banner-wrapper');
            const heroMedia = heroWrapper?.querySelector('.av-art-frame img') || heroWrapper?.querySelector('.av-art-frame') || heroWrapper?.querySelector('.av-hero-media');
            if (heroWrapper && heroMedia && typeof ScrollTrigger !== 'undefined') {
                gsap.to(heroMedia, {
                    yPercent: 16,
                    scale: 1.04,
                    ease: 'none',
                    scrollTrigger: {
                        trigger: heroWrapper,
                        start: 'top top',
                        end: 'bottom top',
                        scrub: true
                    }
                });
            }

            // B. Ambient Depth Planes Float
            const planeA = document.querySelector('.ambient-plane-a');
            const planeB = document.querySelector('.ambient-plane-b');
            if (planeA && typeof ScrollTrigger !== 'undefined') {
                gsap.to(planeA, {
                    yPercent: -20,
                    xPercent: 8,
                    ease: 'none',
                    scrollTrigger: {
                        trigger: document.body,
                        start: 'top top',
                        end: 'bottom bottom',
                        scrub: 1.5
                    }
                });
            }
            if (planeB && typeof ScrollTrigger !== 'undefined') {
                gsap.to(planeB, {
                    yPercent: 25,
                    xPercent: -10,
                    ease: 'none',
                    scrollTrigger: {
                        trigger: document.body,
                        start: 'top top',
                        end: 'bottom bottom',
                        scrub: 2
                    }
                });
            }

            // C. Magnetic Micro-Physics disabled per user request

        } catch (err) {
            console.warn('GSAP motion setup notice:', err);
        }
    }
}
window.initMotionSuite = initMotionSuite;

function setupMagneticPhysics() {
    // Magnetic physics disabled per user preference
}
window.setupMagneticPhysics = setupMagneticPhysics;

function completeAuthenticatedLogin(loginData) {
    setAuthSession(loginData.user.username, null, loginData.viewerPermissions);
    const matchedUser = stripSensitiveUserFields(loginData.user);
    const userId = normalizeProfileId(matchedUser.username);

    if (loginData.state) {
        applyServerStateSnapshot(loginData.state);
        try {
            const restoredAnimes = JSON.parse(localStorage.getItem('anivoid_list_v2')) || [];
            if (Array.isArray(restoredAnimes)) state.animes = restoredAnimes;
        } catch (err) {}
    }
    const users = getCachedRegisteredUsers();
    const ownerIndex = users.findIndex(user => user.username === matchedUser.username);
    if (ownerIndex < 0) users.push(matchedUser);
    else users[ownerIndex] = matchedUser;
    storeRegisteredUsers(users);

    state.repairDerivedRatings();
    localStorage.setItem('anivoid_list_v2', JSON.stringify(state.animes));

    state.currentFriendId = userId;
    localStorage.setItem('anivoid_current_friend_v2', userId);
    state.loadLocalSession();

    const regGate = document.getElementById('registration-gate');
    if (regGate) {
        hideRegistrationGate();
    }
    document.body.classList.remove('overflow-hidden');

    const loginPasswordInput = document.getElementById('login-password');
    if (loginPasswordInput) loginPasswordInput.value = '';
    const regPasswordInput = document.getElementById('reg-password');
    if (regPasswordInput) regPasswordInput.value = '';

    initUI();
    window.AnivoidUI.notices.welcome(matchedUser.username);
    state.syncWithServer().then(() => {
        renderAnimeGrid();
        renderFeaturedBanner();
    });
}

function startApp() {
    window.AnivoidUI.bindLoginForm({ onAuthenticated: completeAuthenticatedLogin });
    window.AnivoidUI.site.mount();
    window.AnivoidUI.account.mount();
    window.AnivoidUI.session.consumeVerification();
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual';
    }
    window.__anivoidHasEnteredSite = false;
    window.AnivoidUI.site.navigation.configure({
        open: openAnimeDetail,
        studio: (name, animate) => window.switchTabToStudio(name, animate),
        catalog: () => window.switchTabToAll('#anime-grid-section', true),
        featured: () => {
            const isInitial = !window.__anivoidHasEnteredSite;
            window.__anivoidHasEnteredSite = true;
            window.switchTabToFeatured(isInitial);
        }
    });
    // 1. Reveal Elements on Scroll
    const revealObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('active');
                revealObserver.unobserve(entry.target);
            }
        });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

    window.initObserver = (root = document) => {
        const scope = root && root.querySelectorAll ? root : document;
        scope.querySelectorAll('.reveal:not(.active)').forEach(el => {
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) el.classList.add('active');
            else revealObserver.observe(el);
        });
    };

    window.releaseRevealElement = element => revealObserver.unobserve(element);

    // 2. Loading Splash Screen Setup
    setupSplashScreen();
    
    // 3. Populate and Render Dashboard UI
    initUI();
    initMotionSuite();

    // Setup Group Stats Modal listeners
    const openStatsBtn = document.getElementById('open-group-stats');
    const closeStatsBtn = document.getElementById('close-group-stats');
    const statsModal = document.getElementById('group-stats-modal');
    
    if (openStatsBtn && statsModal) {
        openStatsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            renderGroupStats();
            document.body.classList.add('overflow-hidden');
            statsModal.classList.remove('hidden');
            statsModal.classList.add('flex');
            
            window.AnivoidUI.account.close({ animate: false, restoreFocus: false });
        });
    }
    
    if (closeStatsBtn && statsModal) {
        const closeStats = () => {
            statsModal.classList.add('hidden');
            statsModal.classList.remove('flex');
            document.body.classList.remove('overflow-hidden');
        };
        closeStatsBtn.addEventListener('click', closeStats);
        statsModal.addEventListener('click', (e) => {
            if (e.target === statsModal) closeStats();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !statsModal.classList.contains('hidden')) closeStats();
        });
    }

    // Trigger asynchronous central state synchronization and periodic polling
    state.syncWithServer().then(() => {
        window.AnivoidUI.site.navigation.applyRoute(true);
        initUI();
    });

    // Polling leve para atualizações multiplayer. Evita re-render pesado em sequência.
    setInterval(() => {
        if (document.hidden) return;
        if (document.body.classList.contains('auth-gate-active')) return;
        state.syncWithServer().then((hasChanged) => {
            if (!hasChanged) return;
            
            updateProfileIndicator();
            renderFriendsDropdown();
            if (state.catalogChanged) {
                renderAnimeGrid();
                renderFeaturedBanner();
            }
            
            // Real-time Central de Amigos update if open
            const addFriendModal = document.getElementById('add-friend-modal');
            if (addFriendModal && !addFriendModal.classList.contains('hidden')) {
                renderCentralDeAmigos();
            }
            
            if (state.activeDetailAnimeId) {
                const anime = state.animes.find(a => a.id === state.activeDetailAnimeId);
                if (anime) {
                    renderComments(anime);
                    // Update breakdown list
                    const episodeChartHost = document.getElementById('av-episode-chart');
                    if (episodeChartHost) {
                        projectUI.renderEpisodeChart(episodeChartHost, anime, state.currentFriendId !== getLoggedInProfileId());
                    }
                    const breakdownContainer = document.getElementById('detail-ratings-breakdown');
                    if (breakdownContainer) {
                        renderDetailRatingsBreakdown(breakdownContainer, anime, state.friends);
                    }
                }
            }
        });
    }, 25000);
}

// App execution trigger moved to the bottom of the file to prevent TDZ ReferenceErrors

// Intro Splash Screen Logic (Geometric Path2D Symbol + Syne Typography + Radial Portal Transition)
function setupSplashScreen() {
    const splashScreen = document.getElementById('splash-screen');
    if (!splashScreen) return;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const heroWrapper = document.getElementById('featured-banner-wrapper');
    let transitioned = false;
    let timeline = null;

    const finish = () => {
        if (transitioned) return;
        transitioned = true;
        if (timeline) {
            try { timeline.kill(); } catch (_) {}
            timeline = null;
        }
        splashScreen.classList.add('hidden');
        splashScreen.style.display = 'none';
        if (heroWrapper) {
            heroWrapper.style.transform = '';
            heroWrapper.style.transformOrigin = '';
        }
        if (!window.location.hash || window.location.hash === '#featured-banner-wrapper' || window.location.hash === '#anime-grid-section') {
            if (window.lenis?.scrollTo) {
                try { window.lenis.scrollTo(0, { immediate: true, force: true }); } catch (_) {}
            }
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            if (document.documentElement) document.documentElement.scrollTop = 0;
            if (document.body) document.body.scrollTop = 0;
        }
        const hasKnownAccount = Boolean(localStorage.getItem('anivoid_logged_in_username'));
        const isSyncing = Boolean(state.syncInFlight || !state.initialSyncDone);
        if (state.friends.length === 0 && !state.loggedInUser) {
            if (!hasKnownAccount && !isSyncing) {
                showRegistrationGate();
            } else {
                hideRegistrationGate();
            }
        } else { hideRegistrationGate(); }
        if (window.initObserver) window.initObserver();
        if (window.initMotionSuite) window.initMotionSuite();
    };

    if (reduced || !window.gsap) {
        if (reduced) {
            finish();
        } else {
            const fallbackTimer = setTimeout(finish, 1100);
            splashScreen.addEventListener('click', () => { clearTimeout(fallbackTimer); finish(); }, { once: true });
        }
        return;
    }

    const slash = document.getElementById('splash-slash');
    const canvas = document.getElementById('splash-symbol-canvas');
    const voidChar = document.getElementById('part-void');
    const leftChars = Array.from(splashScreen.querySelectorAll('.splash-char[data-side="left"]'));
    const rightChars = Array.from(splashScreen.querySelectorAll('.splash-char[data-side="right"]'));
    const sideChars = [...leftChars, ...rightChars];

    const SYMBOL_PATH_D = 'M300.53 560.95C301.41 559.96 317.98 544.90 322.54 540.95C325.95 538.00 335.30 529.76 339.50 526.01C341.88 523.88 344.81 521.32 346.00 520.32C348.71 518.05 353.74 513.69 361.36 507.00C364.60 504.16 368.80 500.47 370.71 498.81C372.61 497.14 376.64 493.61 379.67 490.95C382.69 488.29 386.68 484.85 388.52 483.31C390.37 481.76 395.17 477.63 399.19 474.11C403.21 470.60 408.54 465.95 411.03 463.78C419.24 456.62 433.83 443.78 444.02 434.75C452.67 427.07 455.16 424.85 459.52 420.87C461.55 419.01 465.52 415.40 468.33 412.83C498.74 385.15 507.54 376.08 526.04 353.33C541.72 334.06 552.17 316.02 555.31 302.83C556.60 297.45 556.79 296.09 556.77 292.50C556.70 274.67 539.41 270.39 510.78 281.11C503.95 283.67 504.21 283.55 489.33 290.74C485.39 292.65 477.29 296.73 471.33 299.82C449.92 310.93 450.67 310.56 450.67 310.00C450.67 309.62 453.22 307.94 460.50 303.50C468.14 298.84 478.45 292.48 481.17 290.74C505.65 275.06 514.69 268.69 527.17 258.32C569.91 222.81 575.23 195.57 543.52 174.52C532.84 167.42 520.80 163.03 506.91 161.16C504.93 160.90 502.99 160.51 502.59 160.29L501.86 159.90 502.68 159.59C503.93 159.11 515.43 159.85 522.17 160.85C524.00 161.13 527.03 161.57 528.90 161.84C533.92 162.56 545.50 165.29 553.00 167.52C566.74 171.61 581.62 177.14 591.50 181.82C594.63 183.31 604.99 188.00 605.15 188.00C605.21 188.00 606.55 188.60 608.13 189.33C609.70 190.07 611.93 191.03 613.08 191.47C614.23 191.92 616.59 192.87 618.33 193.59C626.77 197.07 643.10 202.15 650.17 203.49C651.82 203.80 654.22 204.26 655.50 204.50C656.78 204.74 658.51 205.05 659.33 205.18C660.16 205.31 661.21 205.61 661.67 205.85L662.50 206.28 661.90 206.52C660.71 206.98 650.46 206.42 631.33 204.85C621.19 204.02 619.26 203.96 615.17 204.32C597.88 205.85 606.19 220.30 626.96 224.83C643.71 228.47 665.96 225.94 686.72 218.03C693.26 215.53 708.73 206.88 713.67 202.96C714.31 202.44 717.96 199.69 721.78 196.83C728.72 191.64 730.48 190.24 739.16 183.00C741.69 180.89 745.66 177.59 747.98 175.67C750.31 173.74 753.49 171.04 755.05 169.67C758.49 166.64 763.34 162.47 766.50 159.81C769.01 157.70 774.86 152.33 782.79 144.85C789.77 138.26 811.49 115.58 819.67 106.33C821.22 104.59 823.99 101.52 825.84 99.50C827.68 97.48 830.45 94.41 831.99 92.67C833.53 90.92 836.08 88.08 837.65 86.35C839.22 84.62 842.15 81.38 844.17 79.16C848.46 74.42 857.14 64.72 859.71 61.78C868.82 51.37 875.30 44.00 877.69 41.34C881.00 37.66 886.54 31.33 891.99 24.96C895.96 20.34 898.33 17.89 898.60 18.15C898.96 18.51 896.62 21.73 889.91 30.10C888.85 31.42 885.17 36.15 881.74 40.62C875.22 49.09 871.09 54.44 866.35 60.54C848.35 83.72 828.14 112.42 817.44 130.00C775.91 198.29 772.26 235.50 804.95 257.28C809.43 260.27 818.29 265.00 819.40 265.00C819.66 265.00 820.01 265.13 820.18 265.28C820.51 265.57 824.88 267.19 827.83 268.12C828.75 268.41 830.47 268.96 831.66 269.35C853.17 276.34 885.29 278.44 918.50 275.01C931.51 273.67 946.41 271.65 953.27 270.29C954.24 270.10 955.89 269.81 956.93 269.65C957.98 269.49 960.03 269.12 961.50 268.84C972.19 266.75 978.99 265.35 982.50 264.52C984.33 264.09 987.03 263.47 988.50 263.16C989.97 262.85 991.48 262.47 991.87 262.32C992.26 262.17 993.31 261.95 994.21 261.82C995.10 261.69 997.26 261.21 999.00 260.76C1002.36 259.88 1004.44 259.37 1009.00 258.32C1010.56 257.96 1012.66 257.44 1013.67 257.17C1014.68 256.91 1016.70 256.39 1018.17 256.04C1019.63 255.68 1021.96 255.10 1023.33 254.73C1024.71 254.37 1026.88 253.90 1028.17 253.69C1029.45 253.48 1030.76 253.23 1031.08 253.13C1031.40 253.03 1031.67 253.12 1031.67 253.31C1031.67 253.51 1031.42 253.67 1031.12 253.67C1030.82 253.67 1029.96 253.95 1029.20 254.30C1027.14 255.24 1025.39 255.89 1023.17 256.52C1020.90 257.15 1019.59 257.55 1011.17 260.17C1005.76 261.85 1001.27 263.27 997.50 264.51C996.77 264.75 994.59 265.42 992.67 266.00C987.64 267.52 986.83 267.78 980.17 269.96C976.87 271.04 973.04 272.26 971.67 272.67C970.29 273.08 967.44 273.98 965.33 274.67C963.23 275.36 959.02 276.70 956.00 277.66C952.98 278.61 948.85 279.96 946.83 280.66C942.48 282.17 938.40 283.52 936.33 284.16C933.88 284.91 915.27 291.29 914.00 291.82C913.36 292.08 910.51 293.14 907.67 294.18C888.92 301.00 865.22 311.44 852.83 318.32C842.65 323.99 840.68 325.15 833.17 329.93C827.55 333.51 817.50 340.72 814.41 343.39C812.12 345.36 811.75 344.45 813.64 341.52C815.82 338.17 816.44 336.26 816.46 332.82L816.48 329.81 815.51 327.87C810.45 317.89 782.50 312.86 750.17 316.11C731.29 318.01 718.42 320.06 697.67 324.47C664.94 331.42 627.44 344.56 594.83 360.50C591.35 362.20 587.60 364.03 586.50 364.57C582.45 366.54 567.78 374.13 566.00 375.17C564.99 375.77 561.39 377.75 558.00 379.59C554.61 381.42 549.46 384.29 546.56 385.96C543.66 387.63 541.23 389.00 541.17 389.00C540.76 389.00 513.02 405.71 506.26 410.03C503.56 411.76 499.21 414.51 496.59 416.14C486.95 422.17 467.43 435.32 453.50 445.17C450.64 447.18 446.07 450.41 443.33 452.33C432.11 460.23 408.30 477.92 385.38 495.39C382.33 497.71 377.78 501.16 375.28 503.06C371.39 505.99 362.92 512.55 355.95 518.02C354.91 518.83 352.06 521.07 349.61 522.98C347.17 524.90 343.44 527.83 341.33 529.50C339.23 531.17 335.25 534.31 332.50 536.47C329.75 538.62 326.60 541.12 325.50 542.00C324.40 542.89 321.19 545.46 318.37 547.72C315.55 549.98 311.05 553.60 308.37 555.77C302.00 560.91 298.54 563.20 300.53 560.95ZM635.83 329.49C643.77 328.71 648.69 327.85 658.83 325.49C670.68 322.73 686.91 316.25 699.45 309.26C701.13 308.33 703.33 307.11 704.33 306.57C714.21 301.18 729.55 289.14 739.71 278.78C747.65 270.70 757.67 256.39 757.67 253.15C757.67 252.46 758.14 252.37 741.00 256.46C738.34 257.10 734.74 257.93 733.00 258.32C731.26 258.71 728.93 259.23 727.83 259.49C726.73 259.75 723.73 260.43 721.17 261.01C717.40 261.85 709.73 263.64 706.17 264.51C705.80 264.60 703.40 265.13 700.83 265.69C698.27 266.24 693.02 267.45 689.17 268.37C681.33 270.24 678.49 270.91 673.17 272.14C671.15 272.61 666.88 273.61 663.67 274.37C660.46 275.13 656.93 275.95 655.83 276.20C652.45 276.97 646.09 278.52 640.50 279.94C637.57 280.68 633.07 281.81 630.50 282.45C621.48 284.70 613.94 286.67 609.24 288.01C606.63 288.75 603.97 289.50 603.33 289.68C601.98 290.04 593.27 292.51 590.83 293.22C589.92 293.49 588.87 293.79 588.50 293.88C583.36 295.21 581.96 295.93 581.09 297.67C570.18 319.68 594.17 333.63 635.83 329.49ZM588.89 288.63C590.38 288.06 595.92 286.51 607.33 283.48C609.08 283.02 610.95 282.49 611.50 282.32C612.05 282.14 615.95 281.08 620.17 279.96C624.38 278.84 630.53 277.20 633.83 276.31C637.13 275.43 641.63 274.24 643.83 273.67C646.03 273.10 649.41 272.19 651.33 271.65C655.49 270.49 657.15 270.05 662.67 268.63C668.23 267.21 676.54 265.01 685.17 262.68C687.18 262.14 690.11 261.38 691.67 261.00C693.22 260.62 695.55 260.02 696.83 259.66C698.12 259.30 700.89 258.54 703.00 257.98C707.54 256.75 712.25 255.45 714.33 254.84C715.89 254.38 719.17 253.48 724.00 252.18C725.56 251.77 729.08 250.80 731.83 250.05C734.58 249.29 738.56 248.20 740.67 247.63C742.78 247.06 745.17 246.38 746.00 246.13C746.83 245.87 750.05 244.97 753.17 244.12C760.88 242.02 760.70 242.16 760.02 238.46C757.76 226.16 739.59 220.08 712.67 222.60C708.18 223.02 706.81 223.23 697.67 224.84C662.97 230.94 621.20 252.15 597.14 275.88C592.37 280.59 586.33 287.68 586.33 288.58C586.33 289.10 587.64 289.12 588.89 288.63Z';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = 775;
    const H = 584;
    let ctx = null;
    let symbolPath = null;
    const drawState = { trace: 0, fill: 0, glow: 1 };

    const renderCanvasSymbol = () => {
        if (!ctx || !symbolPath) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.translate(-279, 0);

        if (drawState.fill > 0.01) {
            ctx.globalAlpha = drawState.fill;
            ctx.fillStyle = '#FF5738';
            ctx.fill(symbolPath, 'evenodd');
        }

        const traceAlpha = Math.max(0, 1 - drawState.fill * 0.85);
        if (traceAlpha > 0.01 && drawState.trace > 0) {
            const totalLen = 3200;
            ctx.globalAlpha = traceAlpha;
            ctx.strokeStyle = '#ff856d';
            ctx.lineWidth = 3.5;
            ctx.lineJoin = 'round';
            ctx.setLineDash([totalLen, totalLen]);
            ctx.lineDashOffset = totalLen * (1 - drawState.trace);
            ctx.stroke(symbolPath);
            ctx.setLineDash([]);
        }
        ctx.restore();
    };

    if (canvas && typeof Path2D !== 'undefined' && canvas.getContext) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        ctx = canvas.getContext('2d');
        symbolPath = new Path2D(SYMBOL_PATH_D);
    }

    if (heroWrapper) {
        window.gsap.set(heroWrapper, { scale: 1.06, transformOrigin: '50% 45%' });
    }
    window.gsap.set(canvas, { xPercent: -50, yPercent: -50, scale: 1.38, rotation: -6, opacity: 1 });

    timeline = window.gsap.timeline({ onComplete: finish });
    timeline
        // Act 1: Diagonal light slash + Path2D contour trace -> Solid slam
        .fromTo(slash,
            { opacity: 0, scaleX: 0, rotate: -38 },
            { opacity: 1, scaleX: 1, duration: 0.42, ease: 'expo.out' }
        )
        .to(drawState, { trace: 1, duration: 0.68, ease: 'expo.inOut', onUpdate: renderCanvasSymbol }, 0.06)
        .to(drawState, { fill: 1, duration: 0.34, ease: 'power3.out', onUpdate: renderCanvasSymbol }, 0.42)
        .to(canvas, { scale: 1, rotation: 0, duration: 0.68, ease: 'expo.out' }, 0.38)
        .to(slash, { opacity: 0, scaleX: 1.3, duration: 0.35, ease: 'power2.out' }, 0.50)

        // Act 2: Monumental symbol settles into atmospheric core behind Syne typography lock
        .to(canvas, { scale: 0.92, opacity: 0.28, duration: 0.72, ease: 'expo.inOut' }, 0.80)
        .fromTo(voidChar,
            { opacity: 0, scale: 1.28, clipPath: 'circle(0% at 50% 50%)' },
            { opacity: 1, scale: 1, clipPath: 'circle(100% at 50% 50%)', duration: 0.62, ease: 'expo.out' },
            0.84
        )
        .fromTo(sideChars,
            {
                opacity: 0,
                yPercent: (_idx, el) => Number(el.dataset.dir || 1) * 115,
                x: (_idx, el) => (el.dataset.side === 'left' ? -18 : 18)
            },
            {
                opacity: 1,
                yPercent: 0,
                x: 0,
                duration: 0.72,
                stagger: { amount: 0.18, from: 'center' },
                ease: 'power4.out'
            },
            0.94
        )

        // Act 4: Portal Split + Camera Fly-Through into live site hero
        .to(leftChars, { x: '-14vw', opacity: 0, duration: 0.48, stagger: 0.03, ease: 'power3.in' }, 1.90)
        .to(rightChars, { x: '14vw', opacity: 0, duration: 0.48, stagger: 0.03, ease: 'power3.in' }, 1.90)
        .to(canvas, { opacity: 0.75, scale: 20, duration: 0.85, ease: 'expo.inOut' }, 1.94)
        .to(voidChar, { scale: 14, opacity: 0, duration: 0.72, ease: 'expo.inOut' }, 1.96)
        .to(splashScreen, { '--splash-portal': '150%', duration: 0.82, ease: 'expo.inOut' }, 2.02);

    if (heroWrapper) {
        timeline.to(heroWrapper, { scale: 1, duration: 0.90, ease: 'expo.out' }, 2.04);
    }

    splashScreen.addEventListener('click', () => {
        if (transitioned) return;
        if (timeline) {
            try { timeline.kill(); } catch (_) {}
            timeline = null;
        }
        const skipTl = window.gsap.timeline({ onComplete: finish });
        skipTl
            .to(leftChars, { x: '-10vw', opacity: 0, duration: 0.25, ease: 'power2.in' }, 0)
            .to(rightChars, { x: '10vw', opacity: 0, duration: 0.25, ease: 'power2.in' }, 0)
            .to([canvas, voidChar], { scale: 12, opacity: 0, duration: 0.42, ease: 'expo.inOut' }, 0)
            .to(splashScreen, { '--splash-portal': '150%', duration: 0.44, ease: 'expo.inOut' }, 0.05);
        if (heroWrapper) {
            skipTl.to(heroWrapper, { scale: 1, duration: 0.45, ease: 'expo.out' }, 0.06);
        }
    }, { once: true });
}

// Initialise the interface elements and logic
function initUI() {
    removeLegacyRecoveryAccessLinks();

    // If no friends, manage registration gate
    if (state.friends.length === 0) {
        if (state.loggedInUser) {
            hideRegistrationGate();
        } else {
            const hasKnownAccount = Boolean(localStorage.getItem('anivoid_logged_in_username'));
            const isSyncing = Boolean(state.syncInFlight || !state.initialSyncDone);
            if (hasKnownAccount || isSyncing) {
                hideRegistrationGate();
            } else {
                showRegistrationGate();
            }
        }
    } else {
        hideRegistrationGate();
    }

    // Render current selection
    const currentFriend = state.getCurrentFriend();
    if (currentFriend) {
        applyUserThemeColor(currentFriend.color || '#ff7957');
        if (window.AnivoidUI?.applyUserBackground) {
            window.AnivoidUI.applyUserBackground(currentFriend.id);
        }
    } else {
        applyUserThemeColor('#ff7957');
        if (window.AnivoidUI?.applyUserBackground) {
            window.AnivoidUI.applyUserBackground('');
        }
    }
    updateProfileIndicator();
    renderFriendsDropdown();
    renderFilters();
    renderAnimeGrid();
    renderFeaturedBanner();
    renderRecommendationsRail();
    updateNotificationBadges();
    setupUtilityModals();

    // Event Listeners for Filters
    const searchInput = document.getElementById('search-anime');
    if (searchInput) {
        bindElementOnce(searchInput, 'animeSearchInput', 'input', (e) => {
            state.searchQuery = e.target.value;
            renderAnimeGrid();
        });
    }

    renderSortDropdown();

    // Toggle Advanced Filters Panel
    const toggleFiltersBtn = document.getElementById('toggle-filters-btn');
    const advancedFiltersPanel = document.getElementById('advanced-filters-panel');
    if (toggleFiltersBtn && advancedFiltersPanel) {
        bindElementOnce(toggleFiltersBtn, 'advancedFiltersToggle', 'click', () => {
            const isHidden = advancedFiltersPanel.classList.contains('hidden');
            if (isHidden) {
                advancedFiltersPanel.classList.remove('hidden');
                advancedFiltersPanel.classList.add('flex');
                toggleFiltersBtn.classList.add('border-brand', 'text-brand', 'bg-brand/5');
            } else {
                advancedFiltersPanel.classList.add('hidden');
                advancedFiltersPanel.classList.remove('flex');
                toggleFiltersBtn.classList.remove('border-brand', 'text-brand', 'bg-brand/5');
            }
        });
    }

    // Detail Page Back Button Control
    const backToHomeBtn = document.getElementById('back-to-home-btn');
    if (backToHomeBtn) {
        bindElementOnce(backToHomeBtn, 'backToHome', 'click', () => {
            closeAnimeDetail();
        });
    }

    // Modal Control: Add Anime Modal
    const addAnimeModal = document.getElementById('add-anime-modal');
    const openAddAnimeBtn = document.getElementById('open-add-anime');
    const closeAddAnimeBtn = document.getElementById('close-add-anime');
    if (openAddAnimeBtn && addAnimeModal) {
        bindElementOnce(openAddAnimeBtn, 'openAddAnime', 'click', () => {
            openAnimeCatalogModal();
        });
    }
    if (closeAddAnimeBtn && addAnimeModal) {
        bindElementOnce(closeAddAnimeBtn, 'closeAddAnime', 'click', () => {
            closeAnimeCatalogModal();
        });
    }

    // Modal Control: Add Friend Modal (Awwwards Studio)
    const addFriendModal = document.getElementById('add-friend-modal');
    const openAddFriendBtn = document.getElementById('open-add-friend');
    const closeAddFriendBtn = document.getElementById('close-add-friend');
    const logoutBtn = document.getElementById('logout-btn');

    function closeAddFriendModal(options) {
        if (addFriendModal) window.AnivoidUI.profileDialogs.close(addFriendModal, options);
    }
    window.closeAddFriendModal = closeAddFriendModal;

    if (openAddFriendBtn && addFriendModal) {
        bindElementOnce(openAddFriendBtn, 'openAddFriend', 'click', async () => {
            window.AnivoidUI.profileDialogs.open(addFriendModal);
            renderCentralDeAmigos();
            const refreshed = await refreshRegisteredUsersFromServer();
            if (refreshed && !addFriendModal.classList.contains('hidden')) renderCentralDeAmigos();
        });
    }
    if (logoutBtn && !logoutBtn.dataset.listenerHooked) {
        logoutBtn.dataset.listenerHooked = 'true';
        logoutBtn.addEventListener('click', async () => {
            logoutBtn.disabled=true;
            try { await window.AnivoidUI.session.logout(clearAuthSession); }
            catch(error) {logoutBtn.disabled=false;alert(error.message);}
        });
    }
    if (closeAddFriendBtn && addFriendModal) {
        bindElementOnce(closeAddFriendBtn, 'closeAddFriend', 'click', () => {
            closeAddFriendModal();
        });
    }
    if (addFriendModal) {
        bindElementOnce(addFriendModal, 'backdropAddFriend', 'click', (e) => {
            if (e.target === addFriendModal) {
                closeAddFriendModal();
            }
        });
        if (!document.documentElement.dataset.addFriendEscHooked) {
            document.documentElement.dataset.addFriendEscHooked = 'true';
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !addFriendModal.classList.contains('hidden')) {
                    closeAddFriendModal();
                }
            });
        }
    }

    // Setup MAL style tabs click listeners
    const malTabs = {
        'mal-tab-All': 'All',
        'mal-tab-Watching': 'Watching',
        'mal-tab-Completed': 'Completed',
        'mal-tab-OnHold': 'On Hold',
        'mal-tab-Dropped': 'Dropped',
        'mal-tab-PlanToWatch': 'Plan to Watch'
    };

    Object.entries(malTabs).forEach(([id, status]) => {
        const btn = document.getElementById(id);
        if (btn) {
            bindElementOnce(btn, `malTab${id}`, 'click', () => {
                state.filterMALStatus = status;
                
                // Update active tab visual state
                Object.keys(malTabs).forEach(tabId => {
                    const tabBtn = document.getElementById(tabId);
                    if (tabBtn) {
                        if (tabId === id) {
                            tabBtn.className = 'mal-tab py-3 border-b-2 font-semibold transition-all px-2 whitespace-nowrap text-brand border-brand';
                        } else {
                            tabBtn.className = 'mal-tab py-3 border-b-2 font-semibold transition-all px-2 whitespace-nowrap text-white/40 border-transparent hover:text-white';
                        }
                    }
                });
                
                renderAnimeGrid();
            });
        }
    });

    // Form Submissions
    setupFormSubmissions();
    
    // Setup Comments handler


    // Setup Profile Editor Modal
    setupEditProfileModal();
}

function updateProfileIndicator() {
    const friend = state.getCurrentFriend();
    const activeAvatar = document.getElementById('active-avatar');
    const activeName = document.getElementById('active-name');
    const profileIndicator = document.getElementById('profile-indicator');
    const badge = document.getElementById('friend-requests-badge');

    if (!friend) {
        if (activeAvatar) {
            activeAvatar.innerHTML = '<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-white/10 text-white/70 text-[11px] font-mono">👤</span>';
        }
        if (activeName) {
            activeName.innerHTML = 'Entrar';
        }
        if (profileIndicator) {
            profileIndicator.classList.remove('profile-orbit-control');
            profileIndicator.style.removeProperty('--profile-color');
            profileIndicator.style.borderColor = 'rgba(255, 255, 255, 0.12)';
            profileIndicator.style.boxShadow = 'none';
        }
        if (badge) badge.classList.add('hidden');
        window.AnivoidUI.access.refresh();
        setAdminCatalogControlsVisibility();
        updateNotificationBadges();
        return;
    }

    if (activeAvatar) {
        if (friend.avatar && (friend.avatar.startsWith('data:') || friend.avatar.startsWith('http'))) {
            activeAvatar.innerHTML = `<img src="${escapeHtml(friend.avatar)}" class="w-6 h-6 rounded-full object-cover" alt="">`;
        } else {
            activeAvatar.textContent = friend.avatar || '👤';
        }
    }
    if (activeName) {
        const badgesHtml = getUserBadgesHtml(friend);
        activeName.innerHTML = `${escapeHtml(friend.name)}${badgesHtml}`;
    }
    
    // Style borders and text with user theme
    if (profileIndicator) {
        profileIndicator.classList.add('profile-orbit-control');
        profileIndicator.style.setProperty('--profile-color', friend.color || '#FF4500');
        profileIndicator.style.borderColor = friend.color;
        profileIndicator.style.boxShadow = `0 0 15px ${friend.color}40`;
    }
    window.AnivoidUI.access.refresh();
    setAdminCatalogControlsVisibility();

    // Update friend requests badge
    if (badge) {
        let registeredUsers = [];
        try {
            registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
        } catch (err) {}
        
        const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
        const curUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === loggedInUsername.toLowerCase());
        
        if (curUser && curUser.friendRequests && curUser.friendRequests.length > 0) {
            badge.textContent = curUser.friendRequests.length;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }
    updateNotificationBadges();
}

function renderFriendsDropdown() {
    window.AnivoidUI.account.renderReviewers(state.friends, state.currentFriendId, (friend, event) => {
        state.currentFriendId = friend.id;
        state.save();
        applyUserThemeColor(friend.color || '#ff7957');
        if (window.AnivoidUI?.applyUserBackground) {
            window.AnivoidUI.applyUserBackground(friend.id);
        }
        updateProfileIndicator();
        renderFriendsDropdown();
        renderAnimeGrid();
        renderFeaturedBanner();
        window.AnivoidUI.account.close({ animate: event.detail > 0 });
        if (state.activeDetailAnimeId) openAnimeDetail(state.activeDetailAnimeId);
    }, getUserBadgesHtml);
}

function renderFilters() {
    // Seasons
    const seasonsContainer = document.getElementById('seasons-filter');
    if (seasonsContainer) {
        seasonsContainer.innerHTML = '';
        
        // Add "Tudo" button
        const allBtn = createFilterButton('Todos', state.filterSeason === 'All', () => {
            state.filterSeason = 'All';
            renderFilters();
            renderAnimeGrid();
        });
        seasonsContainer.appendChild(allBtn);

        state.getSeasons().forEach(season => {
            const btn = createFilterButton(season, state.filterSeason === season, () => {
                state.filterSeason = season;
                renderFilters();
                renderAnimeGrid();
            });
            seasonsContainer.appendChild(btn);
        });
    }

    // Genres
    const genresContainer = document.getElementById('genres-filter');
    if (genresContainer) {
        genresContainer.innerHTML = '';
        
        const allBtn = createFilterButton('Gêneros: Todos', state.filterGenre === 'All', () => {
            state.filterGenre = 'All';
            renderFilters();
            renderAnimeGrid();
        });
        genresContainer.appendChild(allBtn);

        state.getGenres().forEach(genre => {
            const btn = createFilterButton(genre, state.filterGenre === genre, () => {
                state.filterGenre = genre;
                renderFilters();
                renderAnimeGrid();
            });
            genresContainer.appendChild(btn);
        });
    }

    const studiosContainer = document.getElementById('studios-filter');
    if (studiosContainer) {
        studiosContainer.innerHTML = '';
        studiosContainer.appendChild(createFilterButton('Todos', state.filterStudio === 'All', () => {
            state.filterStudio = 'All';
            renderFilters();
            renderAnimeGrid();
        }));
        state.getStudios().slice(0, 18).forEach(studio => {
            studiosContainer.appendChild(createFilterButton(studio, state.filterStudio === studio, () => {
                state.filterStudio = studio;
                renderFilters();
                renderAnimeGrid();
            }));
        });
    }

    const yearsContainer = document.getElementById('years-filter');
    if (yearsContainer) {
        yearsContainer.innerHTML = '';
        yearsContainer.appendChild(createFilterButton('Todos', state.filterYear === 'All', () => {
            state.filterYear = 'All';
            renderFilters();
            renderAnimeGrid();
        }));
        state.getYears().slice(0, 12).forEach(year => {
            yearsContainer.appendChild(createFilterButton(year, state.filterYear === year, () => {
                state.filterYear = year;
                renderFilters();
                renderAnimeGrid();
            }));
        });
    }

    const scoreContainer = document.getElementById('score-filter');
    if (scoreContainer) {
        scoreContainer.innerHTML = '';
        [
            ['All', 'Todas'],
            ['9+', '9+ Elite'],
            ['8+', '8+ Forte'],
            ['7+', '7+ Boa'],
            ['unrated', 'Sem nota']
        ].forEach(([value, label]) => {
            scoreContainer.appendChild(createFilterButton(label, state.filterScore === value, () => {
                state.filterScore = value;
                renderFilters();
                renderAnimeGrid();
            }));
        });
    }
}

function createFilterButton(text, isActive, onClick) {
    const btn = document.createElement('button');
    btn.className = `px-4 py-1.5 rounded-full text-xs uppercase tracking-widest border transition-all duration-300 font-mono ${
        isActive 
            ? 'bg-white text-black border-white scale-105 shadow-md shadow-white/10' 
            : 'border-white/10 text-white/50 hover:text-white hover:border-white/30'
    }`;
    btn.textContent = text;
    btn.addEventListener('click', onClick);
    return btn;
}

// Helper to get member badge HTML based on member number
function getMemberBadgeHtml(user, compact = false) {
    // Disabled: member number badges removed as requested
    return '';
}
// Helper to detect Felipe and ensure his display name is always pure white
function isFelipe(nameOrUser) {
    if (!nameOrUser) return false;
    const raw = typeof nameOrUser === 'string'
        ? nameOrUser
        : (nameOrUser.username || nameOrUser.name || nameOrUser.id || '');
    const clean = String(raw).toLowerCase().replace(/[^a-z0-9]/g, '');
    const idClean = typeof nameOrUser === 'object' && nameOrUser.id ? String(nameOrUser.id).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    return clean === 'felipe' || clean === 'lipeinpbe' || clean === 'lipe' || idClean === 'felipe' || idClean === 'lipeinpbe' || idClean === 'lipe';
}
window.isFelipe = isFelipe;

function getUserDisplayNameColor(nameOrUser, customColor = null) {
    if (isFelipe(nameOrUser)) {
        return 'var(--av-ink)';
    }
    const color = customColor || (typeof nameOrUser === 'object' ? nameOrUser.color : null);
    if (!color || color === '#0000ff' || color.toLowerCase() === 'blue' || color === '#0000EE') {
        return 'var(--av-ink)';
    }
    const isLight = typeof document !== 'undefined' && document.documentElement?.getAttribute('data-color-scheme') === 'light';
    if (isLight && (color.toLowerCase() === '#ffffff' || color.toLowerCase() === '#fff' || color.toLowerCase() === 'white')) {
        return 'var(--av-ink)';
    }
    return color;
}

// Helper to get HTML badges for Felipe dynamically based on active title choice (admin, founder, or both)
function getUserBadgesHtml(user) {
    if (!user) return '';
    const username = user.username || user.name || '';
    const usernameLower = username.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isFelipeUser = isFelipe(user);

    let titleHtml = '';
    if (isFelipeUser) {
        let activeTitle = user.activeTitle;
        if (!activeTitle) {
            try {
                const registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                const realUser = registeredUsers.find(u => u && u.username && isFelipe(u));
                if (realUser) activeTitle = realUser.activeTitle;
            } catch (e) {}
        }
        if (!activeTitle) activeTitle = 'admin';
        const adminHtml = `<span class="premium-badge premium-badge-admin ml-1"><iconify-icon icon="lucide:shield-check"></iconify-icon>ADMIN</span>`;
        const founderHtml = `<span class="premium-badge premium-badge-founder ml-1"><iconify-icon icon="lucide:crown"></iconify-icon>FUNDADOR</span>`;
        if (activeTitle === 'admin') titleHtml = adminHtml;
        else if (activeTitle === 'founder') titleHtml = founderHtml;
        else if (activeTitle === 'both') titleHtml = adminHtml + founderHtml;
        else titleHtml = adminHtml;
    }

    // Badges only appear for the creator/admin (Felipe / LipeInPBE), never for other users
    return titleHtml;
}

// Helper to calculate dynamic colors based on score (red to yellow to green)
function getScoreColor(score) {
    return window.AnivoidUI.scoreColor(score);
}

function renderFeaturedBanner() {
    if (state.activeDetailAnimeId) return;
    const container = document.getElementById('featured-banner-wrapper');
    if (container) {
        projectUI.renderFeatured(container);
        window.AnivoidUI?.site.reveal(container);
    }
}

let catalogPanelsFrame = null;

function renderAnimeGrid() {
    if (catalogPanelsFrame !== null) cancelAnimationFrame(catalogPanelsFrame);
    catalogPanelsFrame = null;
    const grid = document.getElementById('anime-grid-container');
    const studiosContainer = document.getElementById('studios-directory-container');
    const filterBar = document.querySelector('#anime-grid-section .glass-panel');
    const gridHeader = document.getElementById('grid-header-section');
    const featuredBanner = document.getElementById('featured-banner-wrapper');
    const gridSection = document.getElementById('anime-grid-section');
    const activitiesWrapper = document.getElementById('activities-section-wrapper');
    if (!grid || !studiosContainer) return;

    if (state.activeDetailAnimeId) {
        if (featuredBanner) featuredBanner.style.display = 'none';
        if (gridSection) gridSection.style.display = 'none';
        if (activitiesWrapper) activitiesWrapper.style.display = 'none';
        return;
    }

    if (state.filterMALStatus === 'Studios') {
        grid.classList.add('hidden');
        if (filterBar) filterBar.classList.add('hidden');
        if (gridHeader) gridHeader.classList.add('hidden');
        if (featuredBanner) featuredBanner.style.display = 'none';
        if (activitiesWrapper) activitiesWrapper.style.display = 'none';
        
        const recRail = document.getElementById('recommendations-rail');
        if (recRail) recRail.classList.add('hidden');
        
        if (gridSection) {
            gridSection.classList.remove('py-20');
            gridSection.classList.add('pt-32', 'pb-20');
        }

        studiosContainer.classList.remove('hidden');
        studiosContainer.classList.add('block');
        renderStudiosDirectory();
        return;
    } else {
        grid.classList.remove('hidden');
        if (filterBar) filterBar.classList.remove('hidden');
        if (gridHeader) gridHeader.classList.remove('hidden');
        if (featuredBanner) featuredBanner.style.display = '';
        if (activitiesWrapper) activitiesWrapper.style.display = '';

        if (gridSection) {
            gridSection.classList.remove('pt-32', 'pb-20');
            gridSection.classList.add('py-20');
        }

        studiosContainer.classList.add('hidden');
        studiosContainer.classList.remove('block');
        
    }

    window.AnivoidUI.site.release(grid);
    document.body.dataset.avView = 'catalog';
    grid.querySelectorAll('.reveal').forEach(element => window.releaseRevealElement?.(element));
    const filteredList = state.getFilteredAnimeList();

    if (filteredList.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full py-20 text-center glass-panel rounded-3xl p-12 border border-white/5">
                <p class="text-gray-500 font-light text-lg">Nenhum anime encontrado para esta seleção de filtros.</p>
                <button data-reset-filters class="text-xs uppercase font-mono text-brand mt-4 hover:underline">Resetar Filtros</button>
            </div>
        `;
        return;
    }

    projectUI.reconcileCatalog(grid, filteredList);

    window.AnivoidUI.site.reveal(grid);
    markViewEntered(grid);
    catalogPanelsFrame = requestAnimationFrame(() => {
        catalogPanelsFrame = null;
        renderActivitiesFeed();
        renderRecommendationsRail();
        if (typeof ScrollTrigger !== 'undefined') ScrollTrigger.refresh();
    });
}

let activeStudioName = null;


function getStudioLogo(studioName) {
    const staticLogo = STUDIO_LOGOS[studioName] || findLogoInMap(studioName, STUDIO_LOGOS);
    if (staticLogo) return staticLogo;
    const customLogos = state && state.studioLogos ? state.studioLogos : {};
    return sanitizeStudioLogoUrl(customLogos[studioName]) || sanitizeStudioLogoUrl(findLogoInMap(studioName, customLogos));
}


function renderStudiosDirectory() {
    const container = document.getElementById('studios-directory-container');
    if (container) {
        projectUI.renderStudios(container, activeStudioName);
        window.AnivoidUI?.site.reveal(container);
    }
}

window.switchTabToFeatured = (immediate = false) => {
    window.switchTabToAll('#featured-banner-wrapper', false);
    if (window.lenis) {
        if (immediate) {
            try { window.lenis.scrollTo(0, { immediate: true, force: true }); } catch (_) {}
        } else {
            window.lenis.scrollTo(0, { duration: 0.85 });
        }
    } else {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        document.getElementById('featured-banner-wrapper')?.scrollIntoView({ behavior: 'instant' });
    }
    if (immediate) {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        if (document.documentElement) document.documentElement.scrollTop = 0;
        if (document.body) document.body.scrollTop = 0;
    }
};

window.backToStudiosLanding = () => window.switchTabToStudio(null);

window.switchTabToAll = (targetHash = null, shouldScroll = false) => {
    state.filterMALStatus = 'All';
    ['mal-tab-All','mal-tab-Watching','mal-tab-Completed','mal-tab-OnHold','mal-tab-Dropped','mal-tab-PlanToWatch'].forEach(id => {
        const tab = document.getElementById(id);
        if (tab) { tab.classList.toggle('text-brand', id === 'mal-tab-All'); tab.classList.toggle('border-brand', id === 'mal-tab-All'); tab.classList.toggle('border-transparent', id !== 'mal-tab-All'); }
    });
    if (state.activeDetailAnimeId) closeAnimeDetail(false, targetHash);
    else { if (targetHash && targetHash !== '#anime-grid-section') window.AnivoidUI.site.navigation.mark(targetHash); renderAnimeGrid(); }
    renderFeaturedBanner();
    if (shouldScroll) {
        const gridSec = document.getElementById('anime-grid-section');
        if (window.lenis && gridSec) {
            window.lenis.scrollTo(gridSec, { offset: -24, duration: 0.95 });
        } else {
            gridSec?.scrollIntoView({ behavior: 'instant' });
        }
    }
};

window.switchTabToStudio = (studioName, animate = true) => {
    const update = () => {
        state.filterMALStatus = 'Studios'; activeStudioName = studioName || null;
        window.AnivoidUI.animeTitles.cancel(document.getElementById('detail-title'));
        const detail = document.getElementById('anime-detail-page');
        if (detail) detail.classList.add('hidden');
        state.activeDetailAnimeId = null;
        const grid = document.getElementById('anime-grid-section');
        if (grid) grid.style.display = '';
        renderAnimeGrid();
        grid?.scrollIntoView({ behavior: 'instant' });
    };
    window.AnivoidUI.site.navigation.studio(studioName, update, animate === true);
};

window.quickAddEpisode = (animeId) => {
    state.incrementEpisode(animeId, state.currentFriendId);
    renderAnimeGrid();
    renderFeaturedBanner();
    if (state.activeDetailAnimeId === animeId) {
        openAnimeDetail(animeId);
    }
};

function resetFilters() {
    state.filterSeason = 'All';
    state.filterGenre = 'All';
    state.filterStudio = 'All';
    state.filterYear = 'All';
    state.filterScore = 'All';
    state.searchQuery = '';
    state.sortBy = 'group-score';
    state.filterMALStatus = 'All';
    
    const searchInput = document.getElementById('search-anime');
    if (searchInput) searchInput.value = '';
    
    renderSortDropdown();

    // Reset MAL tabs visual state
    const malTabs = ['mal-tab-All', 'mal-tab-Watching', 'mal-tab-Completed', 'mal-tab-OnHold', 'mal-tab-Dropped', 'mal-tab-PlanToWatch'];
    malTabs.forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
            if (id === 'mal-tab-All') {
                btn.className = 'mal-tab py-3 border-b-2 font-semibold transition-all px-2 whitespace-nowrap text-brand border-brand';
            } else {
                btn.className = 'mal-tab py-3 border-b-2 font-semibold transition-all px-2 whitespace-nowrap text-white/40 border-transparent hover:text-white';
            }
        }
    });

    // Close advanced filters panel on reset
    const advancedFiltersPanel = document.getElementById('advanced-filters-panel');
    const toggleFiltersBtn = document.getElementById('toggle-filters-btn');
    if (advancedFiltersPanel && toggleFiltersBtn) {
        advancedFiltersPanel.classList.add('hidden');
        advancedFiltersPanel.classList.remove('flex');
        toggleFiltersBtn.classList.remove('border-brand', 'text-brand', 'bg-brand/5');
    }

    renderFilters();
    renderAnimeGrid();
}

// Render dynamic custom sort dropdown
function renderSortDropdown() {
    const container = document.getElementById('sort-select-container');
    if (!container) return;

    const options = [
        { value: 'group-score', label: 'Ordenar: Média do Grupo' },
        { value: 'my-score', label: 'Ordenar: Minha Nota' },
        { value: 'year-desc', label: 'Ordenar: Ano Recente' },
        { value: 'recent-added', label: 'Ordenar: Adicionados' },
        { value: 'title', label: 'Ordenar: Nome A-Z' }
    ];

    renderCustomDropdown(container, options, state.sortBy, (newValue) => {
        state.sortBy = newValue;
        renderAnimeGrid();
        renderSortDropdown(); // Re-render to update trigger label
    });
}

// Helper to render radial SVG progress chart for ratings with dynamic color based on score (red to green)


function renderCircularRating(containerId, score) {
    const container = document.getElementById(containerId);
    if (container) container.innerHTML = window.AnivoidUI.site.scoreMarkup(score);
}

// Smooth animated dropdown closing helper honoring reduced motion
function closeDropdownAnimated(listEl, triggerEl, onClosed) {
    if (listEl?.id === 'friends-dropdown') {
        return window.AnivoidUI.account.close().then(() => { if (onClosed) onClosed(); });
    }
    if (!listEl || listEl.classList.contains('hidden')) {
        if (onClosed) onClosed();
        return;
    }
    if (listEl.__closingTimer) {
        clearTimeout(listEl.__closingTimer);
        listEl.__closingTimer = null;
    }
    const trigger = triggerEl || listEl.__dropdownTrigger;
    const chev = trigger?.querySelector('.select-chevron');
    if (chev) chev.classList.remove('rotate-180');

    const container = listEl.__dropdownContainer;
    const parentRow = container?.closest('.episode-row') || listEl.closest('.episode-row');
    if (parentRow) parentRow.classList.remove('active-dropdown-row');
    const parentPanel = container?.closest('.glass-panel') || listEl.closest('.glass-panel');
    if (parentPanel) parentPanel.classList.remove('active-dropdown-panel');

    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        listEl.classList.add('hidden');
        listEl.classList.remove('flex', 'av-closing');
        if (onClosed) onClosed();
        return;
    }

    listEl.classList.add('av-closing');
    listEl.__closingTimer = setTimeout(() => {
        listEl.__closingTimer = null;
        listEl.classList.add('hidden');
        listEl.classList.remove('flex', 'av-closing');
        if (onClosed) onClosed();
    }, 160);
}

// Custom select dropdown component renderer matching Awwwards-tier micro-physics design system
function renderCustomDropdown(container, options, currentValue, onChange, isCompact = false, disabled = false, usePortal = false) {
    const containerId = typeof container === 'string' ? container : (container?.id || '');
    if (typeof container === 'string') {
        container = document.getElementById(container);
    }
    if (!container) return;

    if (containerId) {
        document.querySelectorAll('.select-options-list[data-dropdown-owner]').forEach(el => {
            if (el.dataset.dropdownOwner === containerId) el.remove();
        });
    }

    container.innerHTML = '';
    const shouldPortal = usePortal && !isCompact;
    
    // Find current label & status info
    const currentOpt = options.find(o => String(o.value) === String(currentValue));
    const currentLabel = currentOpt ? currentOpt.label : (isCompact ? '-' : 'Selecione');

    let triggerStatusGem = '';
    if (currentOpt && currentOpt.value && typeof STATUS_MAP !== 'undefined' && STATUS_MAP[currentOpt.value]) {
        const s = STATUS_MAP[currentOpt.value];
        triggerStatusGem = `<span class="av-status-dot-wrap" style="--status-color: ${s.color}; margin-right: 8px;"><span class="av-status-dot-halo"></span><span class="av-status-dot"></span></span>`;
    }

    const hadRendered = container.dataset.avRendered === 'true';
    container.dataset.avRendered = 'true';
    const textRevealClass = hadRendered ? ' av-text-swap' : '';

    // Create trigger button
    const trigger = document.createElement('button');
    trigger.type = 'button';
    if (isCompact) {
        if (disabled) {
            trigger.disabled = true;
            trigger.style.cursor = 'not-allowed';
            if (!currentValue || currentValue === '') {
                trigger.className = 'av-dropdown-trigger inline-flex items-center justify-center bg-white/5 border border-white/5 rounded-lg py-1 px-2.5 text-[11px] font-mono text-gray-500 transition-all opacity-50';
                trigger.innerHTML = `<span>Sem Nota</span>`;
            } else {
                const colors = getScoreColor(currentValue);
                trigger.className = 'av-dropdown-trigger inline-flex items-center justify-center border rounded-lg py-1 px-2.5 text-[11px] font-mono font-bold transition-all opacity-70';
                trigger.style.borderColor = `color-mix(in srgb, ${colors.text} 19%, transparent)`;
                trigger.style.backgroundColor = `color-mix(in srgb, ${colors.text} 3%, transparent)`;
                trigger.style.color = colors.text;
                trigger.style.boxShadow = `0 0 6px ${colors.glow}`;
                trigger.style.textShadow = `0 0 2px ${colors.glow}`;
                trigger.innerHTML = `<span class="av-trigger-text${textRevealClass}">Nota: ${currentValue}</span>`;
            }
        } else {
            if (!currentValue || currentValue === '') {
                trigger.className = 'av-dropdown-trigger inline-flex items-center justify-center bg-[#050505] border border-white/10 hover:border-white/20 rounded-lg py-1 px-2.5 text-[11px] font-mono text-gray-400 hover:text-white transition-all cursor-pointer';
                trigger.innerHTML = `
                    <span>+ Nota</span>
                    <iconify-icon icon="lucide:plus" class="text-[10px] text-gray-500 ml-1"></iconify-icon>
                `;
            } else {
                const colors = getScoreColor(currentValue);
                trigger.className = 'av-dropdown-trigger inline-flex items-center justify-center border rounded-lg py-1 px-2.5 text-[11px] font-mono font-bold transition-all hover:scale-105 cursor-pointer';
                trigger.style.borderColor = `color-mix(in srgb, ${colors.text} 31%, transparent)`;
                trigger.style.backgroundColor = `color-mix(in srgb, ${colors.text} 7%, transparent)`;
                trigger.style.color = colors.text;
                trigger.style.boxShadow = `0 0 10px ${colors.glow}`;
                trigger.style.textShadow = `0 0 4px ${colors.glow}`;
                trigger.innerHTML = `
                    <span class="av-trigger-text${textRevealClass}">Nota: ${currentValue}</span>
                    <iconify-icon icon="lucide:edit-2" class="text-[9px] ml-1.5 opacity-60"></iconify-icon>
                `;
            }
        }
    } else {
        if (disabled) {
            trigger.disabled = true;
            trigger.style.cursor = 'not-allowed';
            trigger.className = 'av-dropdown-trigger flex items-center justify-between w-full bg-white/5 border border-white/5 rounded-xl py-3 px-4 text-xs font-mono uppercase text-gray-500 opacity-60';
            trigger.innerHTML = `<span class="inline-flex items-center min-w-0">${triggerStatusGem}<span class="av-trigger-text truncate${textRevealClass}">${currentLabel}</span></span>`;
        } else {
            trigger.className = 'av-dropdown-trigger flex items-center justify-between w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-xs font-mono uppercase text-gray-300 hover:bg-white/10 focus:outline-none focus:border-brand/50 transition-all cursor-pointer';
            trigger.innerHTML = `
                <span class="inline-flex items-center min-w-0">${triggerStatusGem}<span class="av-trigger-text truncate${textRevealClass}">${currentLabel}</span></span>
                <iconify-icon icon="lucide:chevron-down" class="select-chevron text-gray-400 transition-transform duration-300 text-xs flex-shrink-0 ml-2"></iconify-icon>
            `;
        }
    }
    
    // Create options list container
    const list = document.createElement('div');
    if (isCompact) {
        list.className = 'absolute right-0 mt-1 w-24 select-options-list av-dropdown-drawer rounded-xl p-1 hidden flex-col shadow-2xl z-50 border border-white/10 max-h-48 overflow-y-auto';
    } else if (shouldPortal) {
        list.className = 'fixed select-options-list av-dropdown-drawer rounded-2xl p-2 hidden flex-col shadow-2xl border border-white/10';
        list.style.zIndex = '10050';
        list.style.maxHeight = '18rem';
        list.style.overflowY = 'auto';
    } else {
        list.className = 'absolute left-0 right-0 mt-2 select-options-list av-dropdown-drawer rounded-2xl p-2 hidden flex-col shadow-2xl z-50 border border-white/10';
    }
    if (containerId) list.dataset.dropdownOwner = containerId;
    list.__dropdownTrigger = trigger;
    list.__dropdownContainer = container;

    const positionPortalList = () => {
        if (!shouldPortal) return;

        const rect = trigger.getBoundingClientRect();
        const padding = 12;
        const width = Math.min(Math.max(rect.width, 220), window.innerWidth - padding * 2);
        const left = Math.min(Math.max(rect.left, padding), window.innerWidth - width - padding);
        const estimatedHeight = Math.min((options.length * 44) + 16, 288, window.innerHeight - padding * 2);
        let top = rect.bottom + 8;

        if (top + estimatedHeight > window.innerHeight - padding && rect.top - estimatedHeight - 8 > padding) {
            top = rect.top - estimatedHeight - 8;
        }

        list.style.left = `${left}px`;
        list.style.top = `${Math.max(padding, top)}px`;
        list.style.width = `${width}px`;
    };

    if (!disabled) {
        options.forEach((opt, idx) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.style.setProperty('--item-idx', idx);
            const isSelected = String(opt.value) === String(currentValue);

            if (isCompact) {
                item.className = `av-dropdown-item w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between text-[11px] font-mono transition-colors ${
                    isSelected
                        ? 'av-option-selected text-white font-semibold'
                        : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`;
                item.innerHTML = `<span class="av-option-label"><span class="av-option-text">${opt.label}</span></span>`;
            } else {
                let bulletColor = '';
                if (opt.value && typeof STATUS_MAP !== 'undefined' && STATUS_MAP[opt.value]) {
                    const statusDetails = STATUS_MAP[opt.value];
                    item.style.setProperty('--status-color', statusDetails.color);
                    bulletColor = `<span class="av-status-dot-wrap"><span class="av-status-dot-halo"></span><span class="av-status-dot"></span></span>`;
                }

                const selectedIndicator = isSelected
                    ? `<span class="av-selected-pill-beam"></span><iconify-icon icon="lucide:check" class="av-check-icon text-xs ml-auto flex-shrink-0"></iconify-icon>`
                    : '';

                item.className = `av-dropdown-item w-full text-left px-3.5 py-2.5 rounded-xl flex items-center text-xs font-mono uppercase transition-all ${
                    isSelected
                        ? 'av-option-selected text-white font-semibold'
                        : 'text-gray-400 hover:text-white'
                }`;
                item.innerHTML = `${bulletColor}<span class="av-option-label"><span class="av-option-text">${opt.label}</span></span>${selectedIndicator}`;
            }

            item.addEventListener('click', (e) => {
                e.stopPropagation();
                item.style.transform = 'scale(0.96)';

                const triggerText = trigger.querySelector('.av-trigger-text');
                if (triggerText) {
                    triggerText.classList.remove('av-text-swap');
                    void triggerText.offsetWidth;
                    triggerText.classList.add('av-text-swap');
                }

                closeDropdownAnimated(list, trigger, () => {
                    onChange(opt.value);
                });
            });
            list.appendChild(item);
        });

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            
            const parentRow = container.closest('.episode-row');
            const parentPanel = container.closest('.glass-panel');
            
            // Close all other custom dropdown lists first
            document.querySelectorAll('.select-options-list').forEach(el => {
                if (el !== list && !el.classList.contains('hidden')) {
                    closeDropdownAnimated(el, el.__dropdownTrigger);
                }
            });

            if (list.__closingTimer) {
                clearTimeout(list.__closingTimer);
                list.__closingTimer = null;
            }
            const isHidden = list.classList.contains('hidden') || list.classList.contains('av-closing');
            if (isHidden) {
                if (isCompact) {
                    const scrollParent = trigger.closest('#detail-episodes-rating-list');
                    if (scrollParent) {
                        const scrollRect = scrollParent.getBoundingClientRect();
                        const triggerRect = trigger.getBoundingClientRect();
                        const relativeTop = triggerRect.top - scrollRect.top;
                        
                        // If the trigger is in the bottom half of the scroll container, open upward
                        if (relativeTop > scrollRect.height * 0.5) {
                            list.style.bottom = '100%';
                            list.style.top = 'auto';
                            list.style.marginTop = '0';
                            list.style.marginBottom = '4px';
                        } else {
                            list.style.bottom = 'auto';
                            list.style.top = '100%';
                            list.style.marginTop = '4px';
                            list.style.marginBottom = '0';
                        }
                    }
                }
                positionPortalList();
                list.classList.remove('hidden', 'av-closing');
                list.classList.add('flex');
                
                // Re-trigger cascade animations on items
                list.querySelectorAll('.av-dropdown-item').forEach(btn => {
                    btn.style.animation = 'none';
                    void btn.offsetWidth;
                    btn.style.animation = '';
                });
                list.querySelectorAll('.av-option-text').forEach(txt => {
                    txt.style.animation = 'none';
                    void txt.offsetWidth;
                    txt.style.animation = '';
                });

                const chev = trigger.querySelector('.select-chevron');
                if (chev) chev.classList.add('rotate-180');
                if (parentRow) parentRow.classList.add('active-dropdown-row');
                if (parentPanel) parentPanel.classList.add('active-dropdown-panel');
            } else {
                closeDropdownAnimated(list, trigger);
            }
        });
    }

    // Make sure we append list and trigger to container
    container.appendChild(trigger);
    if (shouldPortal) {
        document.body.appendChild(list);
    } else {
        container.appendChild(list);
    }
}

function renderDetailStatus(anime) {
    const container = document.getElementById('status-select-container');
    if (!container) return;
    const status = anime.ratings?.[state.currentFriendId]?.status || 'Plan to Watch';
    const readOnly = state.currentFriendId !== getLoggedInProfileId();
    const key = [anime.id, state.currentFriendId, status, readOnly].join(':');
    if (container.dataset.avStatus === key) return;
    const options = Object.entries(STATUS_MAP).map(([value, item]) => ({ value, label: item.label }));
    renderCustomDropdown(container, options, status, newStatus => {
        state.setStatus(anime.id, state.currentFriendId, newStatus);
        updateAnimeDetailView(anime.id);
        renderAnimeGrid();
        renderFeaturedBanner();
    }, false, readOnly, true);
    container.dataset.avStatus = key;
}

function updateAnimeDetailView(animeId) {
    const anime = state.animes.find(item => item.id === animeId);
    if (!anime) return;
    projectUI.refreshNumbers(animeId);
    const readOnly = state.currentFriendId !== getLoggedInProfileId();
    const host = document.getElementById('av-rating-workbench');
    if (host) projectUI.renderWorkbench(host, anime, readOnly);
    renderComments(anime);
    renderAnimeHistory(anime);
}

// Open Detail Page
let detailReturnContext = null;

function openAnimeDetail(animeId, animate = true) {
    const targetAnime = state.animes.find(anime => anime.id === animeId);
    if (!targetAnime) return;
    window.AnivoidUI?.animeLogoPresentation?.preloadAnimeLogo?.(targetAnime, 'high');
    const returnHash = window.location.hash;
    const update = () => showAnimeDetail(animeId, returnHash);
    if (state.activeDetailAnimeId === animeId) update();
    else window.AnivoidUI.site.navigation.anime(animeId, update, animate === true);
}

function showAnimeDetail(animeId, returnHash) {
    const anime = state.animes.find(item => item.id === animeId);
    const detailPage = document.getElementById('anime-detail-page');
    if (!anime || !detailPage) return;
    const alreadyOpen = !detailPage.classList.contains('hidden');
    const changingAnime = state.activeDetailAnimeId !== animeId;
    window.AnivoidUI.cancel('detail');
    const currentY = (window.lenis && typeof window.lenis.scroll === 'number') ? window.lenis.scroll : window.scrollY;
    if (!alreadyOpen) detailReturnContext = { scrollTop: currentY, animeId, hash: returnHash };
    state.activeDetailAnimeId = animeId;
    document.body.dataset.avView = 'detail';
    const banner = document.getElementById('featured-banner-wrapper');
    const grid = document.getElementById('anime-grid-section');
    if (banner) banner.style.display = 'none';
    if (grid) grid.style.display = 'none';
    detailPage.classList.remove('hidden');
    detailPage.classList.remove('av-detail-entering');
    detailPage.style.opacity = '';
    detailPage.style.transform = '';
    detailPage.style.transition = '';
    void detailPage.offsetWidth;
    detailPage.classList.add('av-detail-entering');
    if (detailPage.__enterTimer) clearTimeout(detailPage.__enterTimer);
    detailPage.__enterTimer = setTimeout(() => {
        detailPage.__enterTimer = null;
        detailPage.classList.remove('av-detail-entering');
    }, 1000);
    renderAnimeDetailBody(anime);
    const resetDetailScroll = () => {
        if (window.lenis) {
            try {
                window.lenis.scrollTo(0, { immediate: true, force: true });
                window.lenis.resize();
            } catch (_) {}
        }
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        if (typeof ScrollTrigger !== 'undefined') {
            try { ScrollTrigger.refresh(); } catch (_) {}
        }
    };

    resetDetailScroll();
    requestAnimationFrame(() => {
        if (window.lenis) {
            try { window.lenis.resize(); } catch (_) {}
        }
        if (typeof ScrollTrigger !== 'undefined') {
            try { ScrollTrigger.refresh(); } catch (_) {}
        }
    });

    const title = document.getElementById('detail-title');
    if (title) {
        title.tabIndex = -1;
        try {
            title.focus({ preventScroll: true });
        } catch (_) {}
    }
}

function renderAnimeDetailBody(anime) {
    const animeId = anime.id;
    const detailPage = document.getElementById('anime-detail-page');
    // Set anime base details
    const detailPoster = document.getElementById('detail-poster');
    if (detailPoster) {
        detailPoster.src = window.AnivoidUI.imageUrl(anime.coverUrl);
        detailPoster.dataset.avCover = anime.id;
        detailPoster.alt = 'Capa de ' + anime.title;
    }
    window.AnivoidUI.animeTitles.render(document.getElementById('detail-title'), anime, {
        isCurrent: () => state.activeDetailAnimeId === animeId
    });
    document.getElementById('detail-japanese-title').innerHTML = escapeHtml(anime.japaneseTitle);
    document.getElementById('detail-synopsis').innerHTML = escapeHtml(anime.synopsis);

    // Set Featured Anime Button (Fixar Destaque)
    const featuredBtn = document.getElementById('detail-set-featured-btn');
    if (featuredBtn) {
        const isFeatured = state.featuredAnimeId === animeId;
        if (isFeatured) {
            featuredBtn.className = 'anivoid-action inline-flex items-center gap-1.5 px-3 py-1.5 border border-brand bg-brand text-white text-[10px] font-mono uppercase tracking-widest rounded-full transition-all mt-3 cursor-pointer shadow-lg';
            featuredBtn.innerHTML = `
                <iconify-icon icon="lucide:check-circle" class="text-xs"></iconify-icon>
                <span>Destaque fixo</span>
            `;
        } else {
            featuredBtn.className = 'anivoid-action inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/10 hover:border-brand/30 hover:bg-brand/5 text-gray-400 hover:text-white text-[10px] font-mono uppercase tracking-widest rounded-full transition-all mt-3 cursor-pointer';
            featuredBtn.innerHTML = `
                <iconify-icon icon="lucide:pin" class="text-xs"></iconify-icon>
                <span>Fixar no Destaque</span>
            `;
        }
        
        featuredBtn.onclick = () => {
            if (isFeatured) {
                state.featuredAnimeId = null;
            } else {
                state.featuredAnimeId = animeId;
            }
            state.save();
            openAnimeDetail(animeId);
        };
    }

    const adminActions = document.getElementById('detail-admin-actions');
    const editAnimeButton = document.getElementById('detail-edit-anime-btn');
    const deleteAnimeButton = document.getElementById('detail-delete-anime-btn');
    if (adminActions) {
        if (isCurrentUserAdmin()) {
            adminActions.classList.remove('hidden');
            adminActions.classList.add('flex');
        } else {
            adminActions.classList.add('hidden');
            adminActions.classList.remove('flex');
        }
    }
    if (editAnimeButton) {
        editAnimeButton.onclick = () => openAnimeCatalogModal(anime);
    }
    if (deleteAnimeButton) {
        deleteAnimeButton.onclick = () => deleteAnimeAsAdmin(anime);
    }
    
    const studioBadge = document.getElementById('detail-studio');
    if (studioBadge) projectUI.renderCredit(studioBadge, anime);

    const maxEps = parseInt(anime.episodes) || 0;

    document.getElementById('detail-season').textContent = anime.season;
    document.getElementById('detail-episodes').textContent = maxEps === 1 ? 'Filme' : anime.episodes + ' Episódios';

    const avgScore = state.calculateAverageScore(animeId);
    
    // Scores share the same color policy across cards and the workbench.
    const friendRating = anime.ratings?.[state.currentFriendId];
    const myRating = friendRating || { animation: 0, story: 0, sound: 0, overall: 0, status: 'Plan to Watch', episodesWatched: 0, episodeRatings: {} };
    const myOverall = myRating.overall || 0;

    renderCircularRating('my-rating-overall-container', myOverall);
    renderCircularRating('group-rating-avg-container', avgScore);

    // Genres Tags
    const genresContainer = document.getElementById('detail-genres');
    genresContainer.innerHTML = (anime.genres && Array.isArray(anime.genres)) ? anime.genres.map(g => `<span class="text-xs bg-white/5 border border-white/10 px-3 py-1 rounded-full text-white/70 font-mono">${escapeHtml(g)}</span>`).join('') : '';

    // Active Friend info and Read-Only badge check
    const currentFriend = state.getCurrentFriend();
    const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
    const isReadOnly = !currentFriend || state.currentFriendId !== loggedInUsername.toLowerCase().replace(/[^a-z0-9]/g, '');
    
    const activeFriendLabel = document.getElementById('active-friend-name-label');
    if (activeFriendLabel) {
        if (currentFriend) {
            activeFriendLabel.style.color = getUserDisplayNameColor(currentFriend, currentFriend.color);
            const adminBadge = getUserBadgesHtml(currentFriend);
            if (isReadOnly) {
                activeFriendLabel.innerHTML = `${escapeHtml(currentFriend.name)}${adminBadge} <span class="text-[9px] bg-white/10 text-white/50 border border-white/5 px-2 py-0.5 rounded-md ml-1 font-mono tracking-normal font-normal">Apenas Leitura</span>`;
            } else {
                activeFriendLabel.innerHTML = `<span class="block leading-tight">${escapeHtml(currentFriend.name)}</span><span class="flex flex-wrap gap-1 mt-1">${adminBadge}</span>`;
            }
        } else {
            activeFriendLabel.style.color = '#9ca3af';
            activeFriendLabel.innerHTML = `<span class="block leading-tight">Visitante</span> <span class="text-[9px] bg-white/10 text-white/50 border border-white/5 px-2 py-0.5 rounded-md ml-1 font-mono tracking-normal font-normal">Apenas Leitura</span>`;
        }
    }

    // Render custom status dropdown
    renderDetailStatus(anime);

    // Set Episode progress labels and hide if movie
    const progressContainer = document.getElementById('detail-progress-container');
    if (progressContainer) {
        progressContainer.style.display = maxEps === 1 ? 'none' : 'block';
    }

    const epWatchedLabel = document.getElementById('detail-ep-watched-label');
    const epTotalLabel = document.getElementById('detail-ep-total-label');
    const progressFill = document.getElementById('detail-progress-bar');
    
    const myEpsWatched = myRating.episodesWatched || 0;
    if (epWatchedLabel) epWatchedLabel.textContent = myEpsWatched;
    if (epTotalLabel) epTotalLabel.textContent = maxEps > 0 ? maxEps : '?';
    if (progressFill) {
        const percentage = maxEps > 0 ? (myEpsWatched / maxEps) * 100 : 0;
        progressFill.style.width = `${percentage}%`;
    }

    const episodeChartHost = document.getElementById('av-episode-chart');
    if (episodeChartHost) projectUI.renderEpisodeChart(episodeChartHost, anime, isReadOnly);

    const workbench = document.getElementById('av-rating-workbench');
    if (workbench) projectUI.renderWorkbench(workbench, anime, isReadOnly);

    // Render Related Seasons
    const relatedSection = document.getElementById('detail-related-seasons-section');
    const relatedList = document.getElementById('detail-related-seasons-list');
    if (relatedSection && relatedList) {
        const related = state.getRelatedSeasons(anime.id);
        if (related.length === 0) {
            relatedSection.classList.add('hidden');
        } else {
            relatedSection.classList.remove('hidden');
            relatedList.innerHTML = '';
            
            related.forEach(rel => {
                window.AnivoidUI?.animeLogoPresentation?.scheduleAnimeLogoWarmup?.(rel);
                const relAvg = state.calculateAverageScore(rel.id);
                const relAvgColor = getScoreColor(relAvg);
                const relAvgStyle = relAvg > 0 ? `color: ${relAvgColor.text}; text-shadow: 0 0 5px ${relAvgColor.glow}` : 'color: #7f8c8d';
                const relRow = document.createElement('button');
                relRow.className = 'w-full text-left p-3 rounded-xl border border-white/5 bg-white/5 hover:bg-white/10 transition-all duration-300 flex items-center gap-3 text-xs';
                relRow.innerHTML = `
                    <img src="${escapeHtml(window.AnivoidUI.imageUrl(rel.coverUrl))}" class="w-10 h-12 object-cover rounded-md" alt="${rel.title}">
                    <div class="flex-grow min-w-0">
                        <p class="font-serif font-semibold text-white truncate">${rel.title}</p>
                        <p class="text-[9px] text-gray-500 font-mono uppercase">${rel.season} • ${rel.studio}</p>
                    </div>
                    <span class="text-[10px] font-mono shrink-0" style="${relAvgStyle}">★ ${relAvg > 0 ? relAvg : '-'}</span>
                `;
                relRow.addEventListener('pointerenter', () => window.AnivoidUI?.animeLogoPresentation?.preloadAnimeLogo?.(rel, 'high'), { once: true, passive: true });
                relRow.addEventListener('pointerdown', () => window.AnivoidUI?.animeLogoPresentation?.preloadAnimeLogo?.(rel, 'high'), { once: true, passive: true });
                relRow.addEventListener('click', () => {
                    openAnimeDetail(rel.id);
                });
                relatedList.appendChild(relRow);
            });
        }
    }

    // Group Statistics Values
    const stats = state.getGroupStatusStats(animeId);
    const watchingEl = document.getElementById('group-stat-watching');
    const completedEl = document.getElementById('group-stat-completed');
    const onholdEl = document.getElementById('group-stat-onhold');
    const droppedEl = document.getElementById('group-stat-dropped');
    const plantowatchEl = document.getElementById('group-stat-plantowatch');

    if (watchingEl) watchingEl.textContent = stats['Watching'] || 0;
    if (completedEl) completedEl.textContent = stats['Completed'] || 0;
    if (onholdEl) onholdEl.textContent = stats['On Hold'] || 0;
    if (droppedEl) droppedEl.textContent = stats['Dropped'] || 0;
    if (plantowatchEl) plantowatchEl.textContent = stats['Plan to Watch'] || 0;

    // Comments/Reviews Section
    renderComments(anime);
    renderAnimeHistory(anime);

    // Group Members breakdown card container
    const breakdownContainer = document.getElementById('detail-ratings-breakdown');
    if (breakdownContainer) {
        renderDetailRatingsBreakdown(breakdownContainer, anime, state.friends);
    }
}


function renderDetailRatingsBreakdown(container, anime, friendsList) {
    if (!container || !anime) return;
    container.innerHTML = '';
    const friends = friendsList || [];
    const totalEps = parseInt(anime.episodes) || 0;

    const statusKeyMap = {
        'Watching': 'watching',
        'Completed': 'completed',
        'On Hold': 'on-hold',
        'Dropped': 'dropped',
        'Plan to Watch': 'plan-to-watch'
    };

    friends.forEach(friend => {
        const rating = anime.ratings?.[friend.id];
        const status = rating?.status || 'Plan to Watch';
        const epsWatched = rating?.episodesWatched || 0;
        const overall = rating?.overall || '-';
        const statusObj = STATUS_MAP[status] || STATUS_MAP['Plan to Watch'];
        const statusKey = statusKeyMap[status] || 'plan-to-watch';

        // Count rated episodes for this friend
        const ratedEpsCount = rating?.episodeRatings ? Object.keys(rating.episodeRatings).length : 0;
        let progressDetail = '';
        if (totalEps === 1) {
            progressDetail = ratedEpsCount > 0 ? 'Filme avaliado' : (status === 'Completed' ? 'Filme assistido' : 'Filme');
        } else if (totalEps > 0) {
            const watchedText = `${epsWatched}/${totalEps} eps`;
            const ratedText = ratedEpsCount > 0 ? `${ratedEpsCount} avaliados` : null;
            progressDetail = ratedText ? `${watchedText} · ${ratedText}` : watchedText;
        } else {
            progressDetail = ratedEpsCount > 0 ? `${ratedEpsCount} eps avaliados` : (epsWatched > 0 ? `${epsWatched} eps assistidos` : 'Sem notas');
        }

        const isFriendAdmin = friend.id === 'felipe' || (friend.name && friend.name.toLowerCase().replace(/[^a-z0-9]/g, '') === 'felipe');
        const adminBadge = getUserBadgesHtml(friend);

        const rawName = friend.name || 'Membro';
        const isYou = rawName.includes('(Você)');
        const displayName = isYou ? rawName.replace(/\s*\(Você\)/i, '').trim() : rawName;

        const overallColorInfo = getScoreColor(overall);
        const overallFormatted = overall !== '-' && !isNaN(parseFloat(overall))
            ? parseFloat(overall).toFixed(1).replace('.', ',')
            : (overall !== '-' ? overall : '—');
        const scoreStyle = overall !== '-' ? `color: ${overallColorInfo.text};` : 'color: var(--av-muted);';

        const card = document.createElement('article');
        card.className = `av-member-card glass-panel ${isFriendAdmin ? 'is-curator' : ''}`;
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.setAttribute('aria-label', `Perfil de ${escapeHtml(displayName)}, nota ${overallFormatted}`);

        const avatarHtml = friend.avatar && (friend.avatar.startsWith('data:') || friend.avatar.startsWith('http'))
            ? `<img src="${friend.avatar}" class="av-member-avatar-img rounded-full" alt="${escapeHtml(displayName)}">`
            : `<span class="av-member-avatar-fallback">${friend.avatar || '👤'}</span>`;

        card.innerHTML = `
            <div class="av-member-info">
                <div class="av-member-avatar-wrap">
                    ${avatarHtml}
                </div>
                <div class="av-member-details">
                    <div class="av-member-identity">
                        <span class="av-member-name" style="color: ${getUserDisplayNameColor(friend, friend.color)}">${escapeHtml(displayName)}</span>
                        ${isYou ? '<span class="av-member-you">você</span>' : ''}
                        <div class="av-member-badges">${adminBadge}</div>
                    </div>
                    <div class="av-member-status-line">
                        <span class="av-member-status-chip av-status-${statusKey}">
                            <span class="av-status-dot"></span>
                            <span>${statusObj.label}</span>
                        </span>
                        <span class="av-member-progress">${progressDetail}</span>
                    </div>
                </div>
            </div>
            
            <div class="av-member-score-col">
                <small class="av-member-score-label">Nota</small>
                <span class="av-member-score-value font-serif font-bold ${overall === '-' ? 'is-empty' : ''}" style="${scoreStyle}">${overallFormatted}</span>
            </div>
        `;

        card.addEventListener('click', () => renderPlayerProfileModal(friend.id));
        card.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                renderPlayerProfileModal(friend.id);
            }
        });
        container.appendChild(card);
    });
}


// The community module owns composition, drafts and publication rendering.
function renderComments(anime) {
    const host = document.getElementById('av-conversation');
    if (host) projectUI.renderConversation(host, anime);
}

function closeAnimeDetail(animate = true, targetHash) {
    const detail = document.getElementById('anime-detail-page');
    if (!detail || detail.classList.contains('hidden')) return;
    const useMotion = typeof animate === 'boolean' ? animate : animate.detail > 0;
    window.AnivoidUI.site.navigation.catalog(hideAnimeDetail, useMotion, targetHash || detailReturnContext?.hash);
}

function hideAnimeDetail() {
    const detailPage = document.getElementById('anime-detail-page');
    if (!detailPage || detailPage.classList.contains('hidden')) return;
    window.AnivoidUI.animeTitles.cancel(document.getElementById('detail-title'));
    window.AnivoidUI.cancel('detail');
    detailPage.classList.add('hidden');
    detailPage.classList.remove('page-transition-active', 'av-detail-entering');
    detailPage.style.opacity = '';
    detailPage.style.transform = '';
    detailPage.style.transition = '';
    state.activeDetailAnimeId = null;
    const banner = document.getElementById('featured-banner-wrapper');
    const grid = document.getElementById('anime-grid-section');
    if (banner) banner.style.display = '';
    if (grid) grid.style.display = '';
    renderAnimeGrid();
    renderFeaturedBanner();
    const context = detailReturnContext;
    detailReturnContext = null;
    const returnY = context?.scrollTop || 0;
    if (window.lenis) {
        try {
            window.lenis.scrollTo(returnY, { immediate: true, force: true });
            window.lenis.resize();
        } catch (_) {}
    }
    window.scrollTo({ top: returnY, behavior: 'instant' });
    document.documentElement.scrollTop = returnY;
    document.body.scrollTop = returnY;
    if (typeof ScrollTrigger !== 'undefined') {
        try { ScrollTrigger.refresh(); } catch (_) {}
    }
    const origin = Array.from(document.querySelectorAll('[data-anime-id]')).find(item => item.dataset.animeId === context?.animeId);
    if (origin) {
        origin.tabIndex = -1;
        try {
            origin.focus({ preventScroll: true });
        } catch (_) {}
    }

}

function setupFormSubmissions() {
    // Add Anime Form
    const addAnimeForm = document.getElementById('add-anime-form');
    if (addAnimeForm) {
        window.AnivoidUI.studioLogoField({ getKnown: getStudioLogo, updatePreview: updateCatalogLivePreview });

        window.AnivoidUI.catalogLogoField({ updatePreview: updateCatalogLivePreview });

        bindElementOnce(addAnimeForm, 'catalogPreviewInput', 'input', updateCatalogLivePreview);
        bindElementOnce(addAnimeForm, 'catalogPreviewChange', 'change', updateCatalogLivePreview);

        const cancelBtn = document.getElementById('cancel-add-anime');
        if (cancelBtn) {
            bindElementOnce(cancelBtn, 'cancelAddAnime', 'click', () => {
                closeAnimeCatalogModal();
            });
        }

        window.AnivoidUI.bindCatalogSaveForm({
            baseUrl: API_BASE_URL,
            canEdit: isCurrentUserAdmin,
            readFields() {
                const value = id => document.getElementById(id).value;
                const logo = window.AnivoidUI.catalogLogoField().capture();
                if (!logo) return null;
                window.AnivoidUI.studioLogoField().cancel();
                const title = value('form-anime-title');
                const japaneseTitle = value('form-anime-jp-title');
                return {
                    id: value('form-anime-id').trim() || undefined,
                    title, japaneseTitle,
                    studio: standardStudioName(window.AnivoidUI.studioMetadata.studioForAnime({
                        title, japaneseTitle, studio: value('form-anime-studio')
                    })),
                    synopsis: value('form-anime-synopsis'),
                    genres: value('form-anime-genres').split(',').map(genre => genre.trim()).filter(Boolean),
                    season: value('form-anime-season'), episodes: value('form-anime-episodes'),
                    coverUrl: value('form-anime-cover'), studioLogoUrl: value('form-studio-logo'),
                    ...logo
                };
            },
            onSaved(payload, anime) {
                applyCatalogMutationResponse(payload, payload.anime);
                closeAnimeCatalogModal();
                renderFilters();
                renderAnimeGrid();
                renderFeaturedBanner();
                renderActivitiesFeed();
                if (anime.id && state.activeDetailAnimeId === anime.id) openAnimeDetail(anime.id);
            },
            onError: error => alert(error.message || 'Não foi possível salvar o anime.')
        });
    }

    // Initialize Add Friend Options
    initAddFriendModalOptions();
}

// Time Clock Update function for Splash Screen
function updateTime() {
    const clockEl = document.getElementById('current-time');
    if (!clockEl) return;
    const now = new Date();
    let hours = now.getHours();
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // the hour '0' should be '12'
    clockEl.textContent = `${hours}:${minutes} ${ampm}`;
}

// Global click and escape event listeners to dismiss all custom dropdown overlays with smooth micro-physics
document.addEventListener('click', () => {
    document.querySelectorAll('.select-options-list').forEach(el => {
        if (!el.classList.contains('hidden')) {
            closeDropdownAnimated(el, el.__dropdownTrigger);
        }
    });
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        document.querySelectorAll('.select-options-list:not(.hidden)').forEach(el => {
            closeDropdownAnimated(el, el.__dropdownTrigger);
        });
    }
});

setInterval(updateTime, 60000);
updateTime();

let selectedGenres = [];
let selectedStudios = [];
let selectedAnimeIds = [];
let regAvatarSelection = DEFAULT_AVATAR_SVG;

function initRegistrationOptions() {
    const genresList = document.getElementById('reg-genres-list');
    const studiosList = document.getElementById('reg-studios-list');
    const selectedAnimesList = document.getElementById('reg-selected-animes');
    const animeResults = document.getElementById('reg-anime-results');
    const animeSearch = document.getElementById('reg-anime-search');
    const avatarTrigger = document.getElementById('reg-avatar-trigger');
    const avatarInput = document.getElementById('reg-avatar');
    const avatarUploadBtn = document.getElementById('reg-avatar-upload-btn');
    const avatarFileInput = document.getElementById('reg-avatar-file');
    const regForm = document.getElementById('registration-form');

    if (!regForm) return;
    if (regForm.refreshRegistrationOptions) {
        regForm.refreshRegistrationOptions();
        return;
    }

    // Hook custom photo upload
    if (avatarUploadBtn && avatarFileInput) {
        avatarUploadBtn.addEventListener('click', () => {
            avatarFileInput.click();
        });
        
        avatarFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                if (file.size > 2 * 1024 * 1024) {
                    alert('Por favor, selecione uma imagem com menos de 2MB.');
                    return;
                }
                const reader = new FileReader();
                reader.onload = (event) => {
                    const base64Url = event.target.result;
                    regAvatarSelection = base64Url;
                    if (avatarInput) avatarInput.value = base64Url;
                    
                    if (avatarTrigger) {
                        avatarTrigger.innerHTML = `<img src="${escapeHtml(base64Url)}" class="w-8 h-8 rounded-full object-cover mx-auto border border-white/20 shadow-[0_2px_8px_rgba(0,0,0,0.4)]" alt="avatar">`;
                    }
                };
                reader.readAsDataURL(file);
            }
        });
    }

    // --- STEP NAVIGATION LOGIC ---
    let regCurrentStep = 1;

    function showRegStep(stepNum) {
        regCurrentStep = stepNum;
        
        // Hide all steps, show current step
        document.querySelectorAll('.reg-step').forEach(stepEl => {
            if (parseInt(stepEl.getAttribute('data-step')) === stepNum) {
                stepEl.classList.remove('hidden');
                stepEl.classList.add('space-y-3.5', 'sm:space-y-4');
            } else {
                stepEl.classList.add('hidden');
                stepEl.classList.remove('space-y-3.5', 'sm:space-y-4', 'space-y-6');
            }
        });
        
        // Update step indicators
        document.querySelectorAll('.step-indicator').forEach(indicator => {
            const indStep = parseInt(indicator.getAttribute('data-step'));
            const circle = indicator.querySelector('span');
            const label = indicator.querySelector('.hidden');
            
            if (indStep === stepNum) {
                indicator.classList.add('active');
                circle.className = 'w-5 h-5 rounded-full bg-brand text-white flex items-center justify-center font-bold text-[10px] scale-110 shadow-md shadow-brand/20 transition-all duration-300';
                if (label) label.className = 'hidden sm:inline text-white font-bold transition-all';
            } else if (indStep < stepNum) {
                indicator.classList.remove('active');
                circle.className = 'w-5 h-5 rounded-full bg-brand/30 text-brand flex items-center justify-center font-bold text-[10px] transition-all duration-300';
                if (label) label.className = 'hidden sm:inline text-brand/70 transition-all';
            } else {
                indicator.classList.remove('active');
                circle.className = 'w-5 h-5 rounded-full bg-white/5 border border-white/10 flex items-center justify-center font-bold text-[10px] transition-all duration-300';
                if (label) label.className = 'hidden sm:inline text-gray-500 transition-all';
            }
        });
        
        // Update buttons
        const prevBtn = document.getElementById('reg-prev-btn');
        const nextBtn = document.getElementById('reg-next-btn');
        
        if (stepNum === 1) {
            prevBtn.classList.add('hidden');
        } else {
            prevBtn.classList.remove('hidden');
        }
        
        if (stepNum === 4) {
            nextBtn.textContent = 'Entrar no Anivoid';
            nextBtn.type = 'submit';
        } else {
            nextBtn.textContent = 'Próximo';
            nextBtn.type = 'button';
        }
    }

    const prevBtn = document.getElementById('reg-prev-btn');
    const nextBtn = document.getElementById('reg-next-btn');

    if (nextBtn && !nextBtn.dataset.listenerHooked) {
        nextBtn.dataset.listenerHooked = 'true';
        nextBtn.addEventListener('click', (e) => {
            if (regCurrentStep < 4) {
                if (regCurrentStep === 1) {
                    // Validate step 1 fields
                    const nameVal = document.getElementById('reg-name').value.trim();
                    const emailVal = document.getElementById('reg-email').value.trim();
                    const passwordVal = document.getElementById('reg-password').value;
                    
                    if (!nameVal) {
                        alert('Por favor, preencha o seu nome de usuário/apelido.');
                        return;
                    }
                    if (!emailVal || !emailVal.includes('@')) {
                        alert('Por favor, insira um e-mail válido.');
                        return;
                    }
                    if (!passwordVal || passwordVal.length < MIN_PASSWORD_LENGTH) {
                        alert(`A senha deve conter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
                        return;
                    }
                }
                showRegStep(regCurrentStep + 1);
            }
        });
    }

    if (prevBtn && !prevBtn.dataset.listenerHooked) {
        prevBtn.dataset.listenerHooked = 'true';
        prevBtn.addEventListener('click', () => {
            if (regCurrentStep > 1) {
                showRegStep(regCurrentStep - 1);
            }
        });
    }

    // --- HOVER PREVIEW TOOLTIP LOGIC ---
    const tooltip = document.getElementById('reg-hover-tooltip');
    let tooltipTransitionToken = 0;
    
    function setupTooltipHover(element, title, filterFn) {
        // Tooltip hover preview on genres and studios removed for clean and non-intrusive mobile UX
        return;
    }

    if (avatarTrigger && avatarFileInput) {
        avatarTrigger.addEventListener('click', (e) => {
            e.stopPropagation();
            avatarFileInput.click();
        });
    }

    // 2. Render Genres List
    const genres = ['Ação', 'Aventura', 'Drama', 'Fantasia', 'Sci-Fi', 'Suspense', 'Slice of Life', 'Comédia', 'Romance', 'Militar', 'Escolar', 'Esportes', 'Mecha', 'Mystery', 'Sobrenatural', 'Gore'];
    if (genresList && genresList.childElementCount === 0) {
        genresList.innerHTML = '';
        genres.forEach(genre => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'reg-chip px-3.5 py-1.5 sm:px-4 sm:py-2 border border-white/10 rounded-full text-[11px] sm:text-xs font-mono text-white/70 bg-white/[0.03] hover:text-white hover:border-white/30 hover:bg-white/[0.08] transition-all cursor-pointer flex items-center justify-center select-none active:scale-95';
            btn.textContent = genre;
            btn.addEventListener('click', () => {
                if (selectedGenres.includes(genre)) {
                    selectedGenres = selectedGenres.filter(g => g !== genre);
                    btn.className = 'reg-chip px-3.5 py-1.5 sm:px-4 sm:py-2 border border-white/10 rounded-full text-[11px] sm:text-xs font-mono text-white/70 bg-white/[0.03] hover:text-white hover:border-white/30 hover:bg-white/[0.08] transition-all cursor-pointer flex items-center justify-center select-none active:scale-95';
                } else {
                    selectedGenres.push(genre);
                    btn.className = 'reg-chip px-3.5 py-1.5 sm:px-4 sm:py-2 bg-brand border border-brand rounded-full text-[11px] sm:text-xs font-mono font-bold text-white scale-[1.02] shadow-[0_2px_12px_rgba(255,69,0,0.35)] transition-all cursor-pointer flex items-center justify-center select-none active:scale-95';
                }
            });
            genresList.appendChild(btn);
        });
    }

    // 3. Render Studios List
    const studios = ['Ufotable', 'A-1 Pictures', 'Production I.G', 'CloverWorks', 'Madhouse', 'MAPPA', 'Bones', 'Wit Studio', 'Gainax', 'Kyoto Animation', 'White Fox', 'Studio Ghibli', 'Sunrise', 'Shaft', 'Tokyo Movie Shinsha', 'Tatsunoko Production', 'CoMix Wave Films', 'BUG FILMS', 'Science Saru', 'Toei Animation', 'Pierrot', 'David Production', 'J.C.Staff', 'Studio Bind'];
    if (studiosList && studiosList.childElementCount === 0) {
        studiosList.innerHTML = '';
        studios.forEach(studio => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'reg-chip px-3.5 py-1.5 sm:px-4 sm:py-2 border border-white/10 rounded-full text-[11px] sm:text-xs font-mono text-white/70 bg-white/[0.03] hover:text-white hover:border-white/30 hover:bg-white/[0.08] transition-all cursor-pointer flex items-center justify-center select-none active:scale-95';
            btn.textContent = studio;
            btn.addEventListener('click', () => {
                if (selectedStudios.includes(studio)) {
                    selectedStudios = selectedStudios.filter(s => s !== studio);
                    btn.className = 'reg-chip px-3.5 py-1.5 sm:px-4 sm:py-2 border border-white/10 rounded-full text-[11px] sm:text-xs font-mono text-white/70 bg-white/[0.03] hover:text-white hover:border-white/30 hover:bg-white/[0.08] transition-all cursor-pointer flex items-center justify-center select-none active:scale-95';
                } else {
                    selectedStudios.push(studio);
                    btn.className = 'reg-chip px-3.5 py-1.5 sm:px-4 sm:py-2 bg-brand border border-brand rounded-full text-[11px] sm:text-xs font-mono font-bold text-white scale-[1.02] shadow-[0_2px_12px_rgba(255,69,0,0.35)] transition-all cursor-pointer flex items-center justify-center select-none active:scale-95';
                }
            });
            studiosList.appendChild(btn);
        });
    }

    // 4. Update selected anime list view
    const updateSelectedAnimesUI = () => {
        if (!selectedAnimesList) return;
        selectedAnimesList.innerHTML = '';
        if (selectedAnimeIds.length === 0) {
            selectedAnimesList.innerHTML = `<p class="text-[11px] text-gray-500 italic py-2">Nenhum anime selecionado.</p>`;
            return;
        }

        selectedAnimeIds.forEach(id => {
            const anime = state.animes.find(a => a.id === id);
            if (!anime) return;
            const row = document.createElement('div');
            row.className = 'flex items-center justify-between p-2 bg-white/5 border border-white/10 rounded-xl gap-3 animate-[fadeIn_0.2s_ease-out]';
            row.innerHTML = `
                <div class="flex items-center gap-2 min-w-0">
                    <img src="${escapeHtml(window.AnivoidUI.imageUrl(anime.coverUrl))}" class="w-8 h-10 object-cover rounded shrink-0" alt="">
                    <div class="min-w-0">
                        <p class="font-serif font-bold text-white text-[11px] truncate leading-tight">${anime.title}</p>
                        <p class="text-[9px] text-gray-500 font-mono">${anime.studio}</p>
                    </div>
                </div>
                <button type="button" class="text-red-500 hover:text-red-400 p-1 flex items-center justify-center shrink-0">
                    <iconify-icon icon="lucide:x" class="text-sm"></iconify-icon>
                </button>
            `;
            row.querySelector('button').addEventListener('click', () => {
                selectedAnimeIds = selectedAnimeIds.filter(animeId => animeId !== id);
                updateSelectedAnimesUI();
                renderAnimeListUI();
            });
            selectedAnimesList.appendChild(row);
        });
    };

    // 5. Render suggestions or search results
    const renderAnimeListUI = () => {
        if (!animeResults) return;
        const query = (animeSearch && animeSearch.value) ? animeSearch.value.trim().toLowerCase() : '';
        const recommendLabel = document.getElementById('reg-recommend-label');
        
        let filtered = [];
        if (query) {
            if (recommendLabel) recommendLabel.textContent = 'Resultados da Busca:';
            filtered = state.animes.filter(a => 
                (a.title.toLowerCase().includes(query) || 
                a.japaneseTitle.toLowerCase().includes(query) || 
                a.studio.toLowerCase().includes(query)) &&
                a.id !== 'a20' && a.id !== 'a20_s2'
            );
        } else {
            if (recommendLabel) recommendLabel.textContent = 'Sugestões Populares:';
            // Display popular default items
            const popularTitles = [
                'Frieren: Beyond Journey\'s End',
                'Demon Slayer: Infinity Castle',
                'Attack on Titan',
                'Hunter x Hunter (2011)',
                'Steins;Gate',
                'Death Note',
                'Jujutsu Kaisen (Temporada 3)',
                'Your Name.',
                'Witch Hat Atelier',
                'Dandadan'
            ];
            filtered = state.animes.filter(a => popularTitles.includes(a.title) && a.id !== 'a20' && a.id !== 'a20_s2');
        }

        animeResults.innerHTML = '';
        if (filtered.length === 0) {
            animeResults.innerHTML = `<p class="text-[11px] text-gray-500 italic py-2 flex justify-center w-full">Nenhum anime encontrado.</p>`;
            return;
        }

        filtered.forEach(anime => {
            const isSelected = selectedAnimeIds.includes(anime.id);
            const item = document.createElement('button');
            item.type = 'button';
            item.className = `w-full text-left p-2 rounded-xl flex items-center justify-between border transition-all ${
                isSelected 
                    ? 'bg-brand/10 border-brand/50 text-white' 
                    : 'bg-white/5 border-white/5 text-white/70 hover:bg-white/10 hover:border-white/20'
            }`;
            item.innerHTML = `
                <div class="flex items-center gap-2 min-w-0">
                    <img src="${escapeHtml(window.AnivoidUI.imageUrl(anime.coverUrl))}" class="w-8 h-10 object-cover rounded shrink-0" alt="">
                    <div class="min-w-0 text-left">
                        <p class="font-serif font-bold text-[11px] truncate leading-tight text-white">${anime.title}</p>
                        <p class="text-[9px] text-white/40 font-mono">${anime.studio} • ${anime.season}</p>
                    </div>
                </div>
                <div class="shrink-0 flex items-center justify-center p-1">
                    <iconify-icon icon="${isSelected ? 'lucide:check-circle' : 'lucide:plus-circle'}" class="text-sm ${isSelected ? 'text-brand' : 'text-white/40'}"></iconify-icon>
                </div>
            `;
            item.addEventListener('click', () => {
                if (isSelected) {
                    selectedAnimeIds = selectedAnimeIds.filter(id => id !== anime.id);
                } else {
                    selectedAnimeIds.push(anime.id);
                }
                updateSelectedAnimesUI();
                renderAnimeListUI();
            });
            animeResults.appendChild(item);
        });
    };

    // 6. Hook search input
    if (animeSearch && !animeSearch.dataset.listenerHooked) {
        animeSearch.dataset.listenerHooked = 'true';
        animeSearch.addEventListener('input', renderAnimeListUI);
    }

    // --- LOGIN AND VIEW TOGGLES ---
    const loginForm = document.getElementById('login-form');
    const toggleToLogin = document.getElementById('toggle-to-login');
    const toggleToRegister = document.getElementById('toggle-to-register');
    const tabRegister = document.getElementById('tab-register');
    const tabLogin = document.getElementById('tab-login');
    const regIndicators = document.getElementById('reg-indicators');
    const regHeaderTag = document.getElementById('reg-header-tag');
    const regHeaderTitle = document.getElementById('reg-header-title');
    const regHeaderDesc = document.getElementById('reg-header-desc');

    const showLoginView = () => {
        const regPasswordInput = document.getElementById('reg-password');
        if (regPasswordInput) regPasswordInput.value = '';
        if (regForm && loginForm) {
            regForm.classList.add('hidden');
            loginForm.classList.remove('hidden');
            if (regIndicators) regIndicators.classList.add('hidden');
            if (regHeaderTag) regHeaderTag.textContent = 'Entrar no Anivoid';
            if (regHeaderTitle) regHeaderTitle.innerHTML = 'Bem-vindo de <span class="italic text-brand font-light">Volta</span>';
            if (regHeaderDesc) regHeaderDesc.textContent = 'Insira suas credenciais para acessar sua biblioteca personalizada.';
            
            if (tabLogin && tabRegister) {
                tabLogin.className = 'flex-grow py-1.5 rounded-full text-white bg-brand font-bold transition-all uppercase tracking-wider text-center';
                tabRegister.className = 'flex-grow py-1.5 rounded-full text-white/50 hover:text-white transition-all uppercase tracking-wider text-center';
            }
        }
    };

    const showRegisterView = () => {
        const loginPasswordInput = document.getElementById('login-password');
        if (loginPasswordInput) loginPasswordInput.value = '';
        if (regForm && loginForm) {
            loginForm.classList.add('hidden');
            regForm.classList.remove('hidden');
            if (regIndicators) regIndicators.classList.remove('hidden');
            if (regHeaderTag) regHeaderTag.textContent = 'Bem-vindo ao Anivoid';
            if (regHeaderTitle) regHeaderTitle.innerHTML = 'Crie seu <span class="italic text-brand font-light">Perfil de Otaku</span>';
            if (regHeaderDesc) regHeaderDesc.textContent = 'Antes de entrar, precisamos de algumas informações para personalizar sua experiência.';

            if (tabLogin && tabRegister) {
                tabRegister.className = 'flex-grow py-1.5 rounded-full text-white bg-brand font-bold transition-all uppercase tracking-wider text-center';
                tabLogin.className = 'flex-grow py-1.5 rounded-full text-white/50 hover:text-white transition-all uppercase tracking-wider text-center';
            }
        }
    };

    const completeAuthenticatedLogin = (loginData) => {
        // Set the confirmed owner before projecting private fields from the DTO.
        setAuthSession(loginData.user.username, null, loginData.viewerPermissions);
        const matchedUser = stripSensitiveUserFields(loginData.user);
        const userId = normalizeProfileId(matchedUser.username);

        if (loginData.state) {
            applyServerStateSnapshot(loginData.state);
            try {
                const restoredAnimes = JSON.parse(localStorage.getItem('anivoid_list_v2')) || [];
                if (Array.isArray(restoredAnimes)) state.animes = restoredAnimes;
            } catch (err) {}
        }
        // Keep the authenticated profile available even if an older API omits
        // the full state or the browser cannot persist its large catalog cache.
        const users = getCachedRegisteredUsers();
        const ownerIndex = users.findIndex(user => user.username === matchedUser.username);
        if (ownerIndex < 0) users.push(matchedUser);
        else users[ownerIndex] = matchedUser;
        storeRegisteredUsers(users);

        // Signing in never transfers historical ratings to the new viewer.
        state.repairDerivedRatings();
        localStorage.setItem('anivoid_list_v2', JSON.stringify(state.animes));

        state.currentFriendId = userId;
        localStorage.setItem('anivoid_current_friend_v2', userId);
        state.loadLocalSession();

        const regGate = document.getElementById('registration-gate');
        if (regGate) {
            hideRegistrationGate();
        }
        document.body.classList.remove('overflow-hidden');

        // Clean password inputs from memory and DOM immediately after authentication
        const loginPasswordInput = document.getElementById('login-password');
        if (loginPasswordInput) loginPasswordInput.value = '';
        const regPasswordInput = document.getElementById('reg-password');
        if (regPasswordInput) regPasswordInput.value = '';

        initUI();
        window.AnivoidUI.notices.welcome(matchedUser.username);
        state.syncWithServer().then(() => {
            renderAnimeGrid();
            renderFeaturedBanner();
        });
    };

    if (toggleToLogin && !toggleToLogin.dataset.viewBound) {
        toggleToLogin.dataset.viewBound = 'true';
        toggleToLogin.addEventListener('click', showLoginView);
    }
    if (tabLogin && !tabLogin.dataset.viewBound) {
        tabLogin.dataset.viewBound = 'true';
        tabLogin.addEventListener('click', showLoginView);
    }

    if (toggleToRegister && !toggleToRegister.dataset.viewBound) {
        toggleToRegister.dataset.viewBound = 'true';
        toggleToRegister.addEventListener('click', showRegisterView);
    }
    if (tabRegister && !tabRegister.dataset.viewBound) {
        tabRegister.dataset.viewBound = 'true';
        tabRegister.addEventListener('click', showRegisterView);
    }

    window.AnivoidUI.bindLoginForm({ onAuthenticated: completeAuthenticatedLogin });

    // 7. Form submission handler
    if (!regForm.dataset.listenerHooked) {
        regForm.dataset.listenerHooked = 'true';
        regForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const name = document.getElementById('reg-name').value.trim();
            const color = document.getElementById('reg-color').value;
            const email = document.getElementById('reg-email').value.trim();
            const password = document.getElementById('reg-password').value;
            const avatar = regAvatarSelection;

            if (!name) return;

            // Load registered users to check duplicates
            let registeredUsers = [];
            try {
                registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
            } catch (err) {
                registeredUsers = [];
            }

            const exists = registeredUsers.some(u => u && u.username && u.username.toLowerCase() === name.toLowerCase());
            if (exists) {
                alert('Este nome de usuário já está cadastrado por outro otaku. Escolha outro nome!');
                return;
            }
            const emailExists = registeredUsers.some(u => u && u.email && u.email.toLowerCase() === email.toLowerCase());
            if (emailExists) {
                alert('Este e-mail já está em uso por outra conta. Faça login ou utilize outro e-mail!');
                return;
            }

            const userId = name.toLowerCase().replace(/[^a-z0-9]/g, '');

            const mainFriend = {
                id: userId,
                name: name,
                avatar: avatar,
                color: color,
                email: email,
                emailVerified: false,
                favoriteGenres: selectedGenres,
                favoriteStudios: selectedStudios,
                favoriteAnimes: selectedAnimeIds,
                friends: []
            };

            // Migrate ratings and reviews from key '1' if they exist in localStorage
            state.animes.forEach(anime => {
                if (anime.ratings && anime.ratings['1']) {
                    anime.ratings[userId] = { ...anime.ratings['1'] };
                    delete anime.ratings['1'];
                }
                if (anime.comments) {
                    anime.comments.forEach(comment => {
                        if (comment.friendId === '1') {
                            comment.friendId = userId;
                            comment.friendName = name;
                        }
                    });
                }
            });

            // Pre-populate status for selected favorite animes (mark as Completed, NO rating)
            selectedAnimeIds.forEach(animeId => {
                const anime = state.animes.find(a => a.id === animeId);
                if (anime) {
                    const totalEps = parseInt(anime.episodes) || 0;
                    // Only set watch status — never pre-populate a score the user didn't give
                    if (!anime.ratings[userId]) {
                        anime.ratings[userId] = {
                            animation: 0,
                            story: 0,
                            sound: 0,
                            overall: 0,
                            status: 'Completed',
                            episodesWatched: totalEps,
                            episodeRatings: {}
                        };
                    }
                    // Add a cute initial review
                    if (!anime.comments) anime.comments = [];
                    anime.comments.push({
                        id: 'c_init_' + Date.now(),
                        friendId: userId,
                        friendName: name,
                        comment: `Favoritado no registro! Essa obra é uma das minhas favoritas absolutas! ❤️`,
                        timestamp: new Date().toISOString()
                    });
                }
            });

            const newUserRecord = {
                username: name,
                email: email,
                color: color,
                avatar: avatar,
                emailVerified: false,
                favoriteGenres: selectedGenres,
                favoriteStudios: selectedStudios,
                favoriteAnimes: selectedAnimeIds,
                friends: []
            };

            // Immediately register on the server and get member number
            let assignedMemberNumber = null;
            try {
                window.AnivoidUI.session.invalidatePending();
                const registerPayload = await buildRegisterPayload(newUserRecord, password);
                const regResp = await fetch(API_BASE_URL + '/api/register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(registerPayload)
                });
                const regData = await regResp.json().catch(() => ({}));
                if (!regResp.ok || !regData.user) {
                    alert(regData.error || 'Não foi possível criar sua conta agora.');
                    return;
                }
                await window.AnivoidUI.login.confirmSession(regData.user.username);
                setAuthSession(regData.user.username || name, null);
                if (regData.state) {
                    applyServerStateSnapshot(regData.state);
                } else {
                    registeredUsers.push(stripSensitiveUserFields(regData.user));
                    storeRegisteredUsers(registeredUsers);
                }
                if (regData.user && regData.user.memberNumber) {
                    assignedMemberNumber = regData.user.memberNumber;
                }
            } catch(e) {
                console.error('Registration failed:', e);
                alert('Não foi possível criar sua conta agora. Tente novamente em alguns instantes.');
                return;
            }

            // Set session and save
            state.currentFriendId = userId;
            
            state.loadLocalSession();
            state.save();
            
            const regGate = document.getElementById('registration-gate');
            if (regGate) {
                hideRegistrationGate();
            }
            document.body.classList.remove('overflow-hidden');

            // Reload UI
            initUI();
    
            // Member welcome modal removed as requested

            // Delivery failure never rolls back a successfully created account.
            const emailFriendObj = {
                name: name,
                email: email,
                favoriteGenres: selectedGenres,
                favoriteStudios: selectedStudios
            };
            window.AnivoidUI.welcome.send(emailFriendObj);
        });
    }

    regForm.refreshRegistrationOptions = () => {
        showRegStep(1);
        updateSelectedAnimesUI();
        renderAnimeListUI();
    };
    regForm.refreshRegistrationOptions();
}

// --- EMAIL AND TOAST NOTIFICATION HELPERS ---

// Member welcome modal — shown after registration OR first login with a member badge
function showMemberWelcomeModal(username, memberNumber) {
    // Disabled: badge/insignia welcome alert removed
    return;
}

// --- PROFILE EDITOR MODAL AND CUSTOM THEME STYLES ---

function applyUserThemeColor(color) {
    if (!color) {
        const activeFriend = (typeof state !== 'undefined' && state && typeof state.getCurrentFriend === 'function')
            ? state.getCurrentFriend()
            : null;
        color = activeFriend?.color || '#ff7957';
    }
    document.documentElement.style.setProperty('--brand', color);
    document.documentElement.style.setProperty('--accent', color);
    document.documentElement.style.setProperty('--av-accent', color);
    document.documentElement.style.setProperty('--accent-glow', `${color}40`);

    // Dynamically calculate contrast text color (black/dark-gray for light accents, white for dark/saturated accents)
    let contrastColor = '#ffffff';
    try {
        let cleanHex = color.replace('#', '');
        if (cleanHex.length === 3) {
            cleanHex = cleanHex[0] + cleanHex[0] + cleanHex[1] + cleanHex[1] + cleanHex[2] + cleanHex[2];
        }
        if (cleanHex.length === 6) {
            const r = parseInt(cleanHex.substring(0, 2), 16);
            const g = parseInt(cleanHex.substring(2, 4), 16);
            const b = parseInt(cleanHex.substring(4, 6), 16);
            if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
                document.documentElement.style.setProperty('--brand-rgb', r + ' ' + g + ' ' + b);
                // YIQ formula to calculate perceived brightness
                const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
                if (yiq >= 135) {
                    contrastColor = '#161910';
                }
            }
        }
    } catch (e) {
        console.error('Error computing color contrast:', e);
    }
    document.documentElement.style.setProperty('--accent-text', contrastColor);
    document.documentElement.style.setProperty('--av-on-accent', contrastColor);
}
window.applyUserThemeColor = applyUserThemeColor;

// ── TITLE PICKER: visual card selector for Felipe's active title ──────────
window.selectAdminTitle = function(title) {
    const hiddenInput = document.getElementById('edit-profile-active-title');
    if (hiddenInput) hiddenInput.value = title;

    document.querySelectorAll('.title-picker-card').forEach(card => {
        const isActive = card.dataset.title === title;
        const checkMark = card.querySelector('.check-mark');
        const checkCircle = card.querySelector('.title-check-icon');
        card.classList.toggle('is-selected', isActive);
        if (isActive) {
            card.style.transform = '';
            card.style.opacity = '1';
            card.style.borderColor = 'var(--av-accent)';
            if (checkMark) checkMark.classList.remove('hidden');
            if (checkCircle) checkCircle.style.borderColor = 'var(--av-accent)';
        } else {
            card.style.transform = '';
            card.style.opacity = '0.65';
            card.style.borderColor = '';
            if (checkMark) checkMark.classList.add('hidden');
            if (checkCircle) checkCircle.style.borderColor = '';
        }
    });

    const previewBadge = document.getElementById('profile-preview-badge');
    if (previewBadge) {
        previewBadge.innerHTML = getUserBadgesHtml({ activeTitle: title, id: 'felipe' });
    }
};

function getSessionUsername() {
    return window.AnivoidUI.session.username();
}
window.getSessionUsername = getSessionUsername;

function getCachedRegisteredUsers() {
    try {
        const users = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
        return Array.isArray(users) ? users : [];
    } catch (err) {
        return [];
    }
}

function findCachedUserByUsername(users, username) {
    const targetId = normalizeProfileId(username);
    if (!targetId) return null;
    return users.find(user => user && normalizeProfileId(user.username) === targetId) || null;
}

function getEditableProfileUserFromCache() {
    const registeredUsers = getCachedRegisteredUsers();
    const sessionUsername = getSessionUsername();
    const user = findCachedUserByUsername(registeredUsers, sessionUsername);
    if (user) return { user, registeredUsers };

    const loggedInFriendObj = state.friends.find(friend => friend && friend.isMe);
    if (!loggedInFriendObj) return { user: null, registeredUsers };

    return {
        registeredUsers,
        user: {
            username: String(loggedInFriendObj.name || sessionUsername || '').replace(/\s*\([^)]*\)\s*$/, ''),
            email: loggedInFriendObj.email || '',
            color: loggedInFriendObj.color || '#FF4500',
            avatar: loggedInFriendObj.avatar || '👤',
            activeTitle: loggedInFriendObj.activeTitle || ''
        }
    };
}

function setupEditProfileModal() {
    const openBtn = document.getElementById('open-edit-profile');
    const closeBtn = document.getElementById('close-edit-profile');
    const cancelBtn = document.getElementById('cancel-edit-profile');
    const modal = document.getElementById('edit-profile-modal');
    const form = document.getElementById('edit-profile-form');
    
    const nameInput = document.getElementById('edit-profile-name');
    const emailInput = document.getElementById('edit-profile-email');
    const colorInput = document.getElementById('edit-profile-color');
    const colorLabel = document.getElementById('edit-profile-color-label');
    
    const bannerInput = document.getElementById('edit-profile-banner');
    const bannerFileInput = document.getElementById('edit-profile-banner-file');
    const bannerUploadBtn = document.getElementById('edit-profile-banner-upload-btn');
    const bannerRemoveBtn = document.getElementById('edit-profile-banner-remove-btn');
    const previewChangeBannerBtn = document.getElementById('preview-change-banner-btn');
    const previewBanner = document.getElementById('profile-preview-banner');
    
    const avatarInput = document.getElementById('edit-profile-avatar');
    const avatarTrigger = document.getElementById('edit-profile-avatar-trigger');
    const avatarUploadBtn = document.getElementById('edit-profile-avatar-upload-btn');
    const avatarFileInput = document.getElementById('edit-profile-avatar-file');
    const previewChangeAvatarBtn = document.getElementById('preview-change-avatar-btn');
    const previewAvatar = document.getElementById('profile-preview-avatar');
    const previewName = document.getElementById('profile-preview-name');
    const previewBadge = document.getElementById('profile-preview-badge');
    const previewColorDot = document.getElementById('profile-preview-color-dot');
    
    const currentPasswordInput = document.getElementById('edit-profile-current-password');
    const newPasswordInput = document.getElementById('edit-profile-new-password');
    let profileForm;
    let originalUserColor = '#ff7957';
    let originalUserBackground = '';
    const signOutAllBtn = document.getElementById('edit-profile-signout-all');

    if (!modal || !form) return;

    const closeModal = () => {
        if (profileForm?.busy) return;
        profileForm?.close();
        if (currentPasswordInput) currentPasswordInput.value = '';
        if (newPasswordInput) newPasswordInput.value = '';
        applyUserThemeColor(originalUserColor);
        if (window.AnivoidUI?.setBackground) {
            const currentBg = localStorage.getItem('anivoid_background') ?? originalUserBackground ?? '';
            window.AnivoidUI.setBackground(currentBg, true);
        }
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        document.body.classList.remove('overflow-hidden');

        updateProfileIndicator();
        if (typeof renderFriendsDropdown === 'function') renderFriendsDropdown();
        if (typeof renderFeaturedBanner === 'function') renderFeaturedBanner();
        if (typeof renderAnimeGrid === 'function') renderAnimeGrid();
    };

    // Backdrop click & Escape handling
    if (!modal.dataset.modalCloseHooked) {
        modal.dataset.modalCloseHooked = 'true';
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeModal();
        });
    }

    if (closeBtn && !closeBtn.dataset.editProfileHooked) {
        closeBtn.dataset.editProfileHooked = 'true';
        closeBtn.addEventListener('click', closeModal);
    }
    if (cancelBtn && !cancelBtn.dataset.editProfileHooked) {
        cancelBtn.dataset.editProfileHooked = 'true';
        cancelBtn.addEventListener('click', closeModal);
    }

    // Sign out all
    if (signOutAllBtn && !signOutAllBtn.dataset.editProfileHooked) {
        signOutAllBtn.dataset.editProfileHooked = 'true';
        signOutAllBtn.addEventListener('click', async () => {
            if (!confirm('Sair de todos os dispositivos? Voce precisara entrar de novo aqui tambem.')) return;
            const response = await fetch(API_BASE_URL + '/api/account/signout-all', {
                method: 'POST',
                headers: authHeaders({ 'Content-Type': 'application/json' })
            }).catch(() => null);
            if (!response || !response.ok) {
                alert('Nao foi possivel encerrar as sessoes agora.');
                return;
            }
            clearAuthSession();
            window.location.reload();
        });
    }

    // Live sync helpers
    const syncBannerPreview = (url) => {
        if (bannerInput) bannerInput.value = url || '';
        if (previewBanner) {
            if (url) {
                previewBanner.style.backgroundImage = `url('${url}')`;
                previewBanner.style.backgroundSize = 'cover';
                previewBanner.style.backgroundPosition = 'center';
            } else {
                previewBanner.style.backgroundImage = '';
            }
        }
    };

    const syncAvatarPreview = (avatar) => {
        if (avatarInput) avatarInput.value = avatar || '👤';
        const isImg = avatar && (avatar.startsWith('data:') || avatar.startsWith('http') || avatar.startsWith('/'));
        if (previewAvatar) {
            if (isImg) {
                previewAvatar.innerHTML = `<img src="${escapeHtml(avatar)}" class="w-full h-full rounded-full object-cover" alt="avatar">`;
            } else {
                previewAvatar.innerHTML = `<span class="text-2xl">${escapeHtml(avatar || '👤')}</span>`;
            }
        }
        if (avatarTrigger) {
            if (isImg) {
                avatarTrigger.innerHTML = `<img src="${escapeHtml(avatar)}" class="w-10 h-10 rounded-full object-cover mx-auto border border-white/20 shadow-md" alt="avatar">`;
            } else {
                avatarTrigger.innerHTML = `<span class="text-2xl">${escapeHtml(avatar || '👤')}</span>`;
            }
        }
    };

    let colorDebounceTimer = null;
    const syncThemeColor = (color, { persistServer = true } = {}) => {
        if (!color) color = '#ff7957';
        if (colorInput) colorInput.value = color;
        if (colorLabel) colorLabel.textContent = color.toUpperCase();
        if (previewColorDot) previewColorDot.style.background = color;
        modal.querySelectorAll('.av-palette-pill').forEach(pill => {
            pill.classList.toggle('is-selected', pill.dataset.color.toLowerCase() === color.toLowerCase());
        });
        originalUserColor = color;
        applyUserThemeColor(color);

        const loggedInUsername = getSessionUsername();
        if (loggedInUsername) {
            try {
                let registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                let matched = false;
                registeredUsers.forEach(u => {
                    if (u && u.username && u.username.toLowerCase() === loggedInUsername.toLowerCase()) {
                        u.color = color;
                        matched = true;
                    }
                });
                if (matched) {
                    storeRegisteredUsers(registeredUsers);
                }
            } catch (_) {}
        }

        if (typeof state !== 'undefined' && state && Array.isArray(state.friends)) {
            const cleanUser = (loggedInUsername || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const myFriend = state.friends.find(f => f && (f.isMe || f.id === cleanUser || (f.name && loggedInUsername && f.name.toLowerCase().startsWith(loggedInUsername.toLowerCase()))));
            if (myFriend) {
                myFriend.color = color;
            }
            const currentFriend = state.getCurrentFriend();
            if (currentFriend && (currentFriend.isMe || currentFriend.id === cleanUser)) {
                currentFriend.color = color;
            }
            state.save();
        }

        updateProfileIndicator();
        if (typeof renderFriendsDropdown === 'function') renderFriendsDropdown();
        if (typeof renderFeaturedBanner === 'function') renderFeaturedBanner();

        if (persistServer && loggedInUsername && typeof fetch === 'function') {
            clearTimeout(colorDebounceTimer);
            colorDebounceTimer = setTimeout(async () => {
                try {
                    await fetch((typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : '') + '/api/patch-user', {
                        method: 'POST',
                        headers: authHeaders({ 'Content-Type': 'application/json' }),
                        body: JSON.stringify({
                            username: loggedInUsername,
                            fields: { color: color }
                        })
                    });
                } catch (_) {}
            }, 600);
        }
    };

    // Banner file upload & compression
    const handleBannerFile = (file) => {
        if (!file) return;
        if (file.size > 8 * 1024 * 1024) {
            alert('Por favor, selecione uma imagem com menos de 8MB.');
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const maxW = 1280;
                const maxH = 720;
                let w = img.width;
                let h = img.height;
                if (w > maxW || h > maxH) {
                    if (w / h > maxW / maxH) {
                        h = Math.round((h * maxW) / w);
                        w = maxW;
                    } else {
                        w = Math.round((w * maxH) / h);
                        h = maxH;
                    }
                }
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                const compressed = canvas.toDataURL('image/jpeg', 0.85);
                syncBannerPreview(compressed);
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    };

    if (bannerUploadBtn && bannerFileInput && !bannerUploadBtn.dataset.hooked) {
        bannerUploadBtn.dataset.hooked = 'true';
        bannerUploadBtn.addEventListener('click', () => bannerFileInput.click());
    }
    if (previewChangeBannerBtn && bannerFileInput && !previewChangeBannerBtn.dataset.hooked) {
        previewChangeBannerBtn.dataset.hooked = 'true';
        previewChangeBannerBtn.addEventListener('click', () => bannerFileInput.click());
    }
    if (bannerFileInput && !bannerFileInput.dataset.hooked) {
        bannerFileInput.dataset.hooked = 'true';
        bannerFileInput.addEventListener('change', (e) => handleBannerFile(e.target.files?.[0]));
    }
    if (bannerRemoveBtn && !bannerRemoveBtn.dataset.hooked) {
        bannerRemoveBtn.dataset.hooked = 'true';
        bannerRemoveBtn.addEventListener('click', () => syncBannerPreview(''));
    }

    // Banner presets
    modal.querySelectorAll('.av-banner-preset-btn').forEach(btn => {
        if (!btn.dataset.hooked) {
            btn.dataset.hooked = 'true';
            btn.addEventListener('click', () => {
                const banner = btn.dataset.banner;
                if (banner) syncBannerPreview(banner);
            });
        }
    });

    // Avatar handlers
    const triggerAvatarUpload = () => avatarFileInput && avatarFileInput.click();
    if (avatarTrigger && !avatarTrigger.dataset.hooked) {
        avatarTrigger.dataset.hooked = 'true';
        avatarTrigger.addEventListener('click', triggerAvatarUpload);
    }
    if (avatarUploadBtn && !avatarUploadBtn.dataset.hooked) {
        avatarUploadBtn.dataset.hooked = 'true';
        avatarUploadBtn.addEventListener('click', triggerAvatarUpload);
    }
    if (previewChangeAvatarBtn && !previewChangeAvatarBtn.dataset.hooked) {
        previewChangeAvatarBtn.dataset.hooked = 'true';
        previewChangeAvatarBtn.addEventListener('click', triggerAvatarUpload);
    }
    if (avatarFileInput && !avatarFileInput.dataset.hooked) {
        avatarFileInput.dataset.hooked = 'true';
        avatarFileInput.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 3 * 1024 * 1024) {
                alert('Por favor, selecione uma imagem com menos de 3MB.');
                return;
            }
            const reader = new FileReader();
            reader.onload = (event) => {
                syncAvatarPreview(event.target.result);
            };
            reader.readAsDataURL(file);
        });
    }

    // Palette pills & color picker
    modal.querySelectorAll('.av-palette-pill').forEach(pill => {
        if (!pill.dataset.hooked) {
            pill.dataset.hooked = 'true';
            pill.addEventListener('click', () => {
                const color = pill.dataset.color;
                if (color) syncThemeColor(color);
            });
        }
    });

    if (colorInput && !colorInput.dataset.hooked) {
        colorInput.dataset.hooked = 'true';
        colorInput.addEventListener('input', (e) => syncThemeColor(e.target.value));
        colorInput.addEventListener('change', (e) => syncThemeColor(e.target.value));
    }

    // Hook background options in modal so background is saved immediately and originalUserBackground stays in sync
    const bgChoicesContainer = modal.querySelector('[data-background-choices]');
    if (bgChoicesContainer && !bgChoicesContainer.dataset.editModalHooked) {
        bgChoicesContainer.dataset.editModalHooked = 'true';
        bgChoicesContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-background]');
            if (btn) {
                const bgId = btn.dataset.background || '';
                originalUserBackground = bgId;
                if (window.AnivoidUI?.setBackground) {
                    window.AnivoidUI.setBackground(bgId, true);
                }
            }
        });
    }
    const bgPicker = modal.querySelector('[data-background-picker]');
    if (bgPicker && !bgPicker.dataset.editModalHooked) {
        bgPicker.dataset.editModalHooked = 'true';
        const onPicker = () => {
            originalUserBackground = bgPicker.value;
            if (window.AnivoidUI?.setBackground) {
                window.AnivoidUI.setBackground(bgPicker.value, true);
            }
        };
        bgPicker.addEventListener('input', onPicker);
        bgPicker.addEventListener('change', onPicker);
    }
    const bgHex = modal.querySelector('[data-background-hex]');
    if (bgHex && !bgHex.dataset.editModalHooked) {
        bgHex.dataset.editModalHooked = 'true';
        bgHex.addEventListener('input', () => {
            const val = bgHex.value.trim().toLowerCase();
            if (/^#[0-9a-f]{6}$/i.test(val)) {
                originalUserBackground = val;
                if (window.AnivoidUI?.setBackground) {
                    window.AnivoidUI.setBackground(val, true);
                }
            }
        });
    }

    // Open modal
    if (openBtn && !openBtn.dataset.editProfileHooked) {
        openBtn.dataset.editProfileHooked = 'true';
        openBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            window.AnivoidUI.account.close({ animate: false, restoreFocus: false });

            const fillModalFromCache = () => {
                const loggedInUsername = getSessionUsername();
                let registeredUsers = [];
                try {
                    registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
                } catch (err) {}
                
                let user = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === loggedInUsername.toLowerCase());
                if (!user) {
                    const loggedInFriendObj = state.friends.find(f => f.isMe);
                    if (loggedInFriendObj) {
                        user = {
                            username: loggedInFriendObj.name.replace(' (Você)', ''),
                            email: loggedInFriendObj.email || '',
                            color: loggedInFriendObj.color || '#ff7957',
                            avatar: loggedInFriendObj.avatar || '😎',
                            banner: loggedInFriendObj.banner || '',
                            activeTitle: loggedInFriendObj.activeTitle || 'admin'
                        };
                    }
                }

                const editableProfile = getEditableProfileUserFromCache();
                if (editableProfile.user && editableProfile.user.username) {
                    user = editableProfile.user;
                }

                if (!user || !user.username) return null;

                modal.dataset.editUsername = user.username;

                if (nameInput) {
                    nameInput.value = user.username;
                    nameInput.disabled = true;
                }
                if (emailInput) emailInput.value = user.email || '';
                
                syncBannerPreview(user.banner || '');
                syncAvatarPreview(user.avatar || '👤');
                originalUserColor = user.color || '#ff7957';
                syncThemeColor(originalUserColor, { persistServer: false });
                const userClean = (user.username || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                originalUserBackground = localStorage.getItem('anivoid_background_' + userClean)
                    ?? localStorage.getItem('anivoid_background')
                    ?? '';

                if (previewName) previewName.textContent = user.username;
                if (previewBadge) previewBadge.innerHTML = getUserBadgesHtml(user);

                const editTitleContainer = document.getElementById('edit-profile-title-container');
                const isFelipeUser = isFelipe(user);
                if (isFelipeUser && editTitleContainer) {
                    editTitleContainer.classList.remove('hidden');
                    editTitleContainer.style.display = '';
                    selectAdminTitle(user.activeTitle || 'admin');
                } else if (editTitleContainer) {
                    editTitleContainer.classList.add('hidden');
                    editTitleContainer.style.display = 'none';
                }

                const subtitleEl = document.getElementById('edit-profile-subtitle');
                if (subtitleEl) {
                    subtitleEl.textContent = isFelipeUser
                        ? 'Defina sua capa cinematográfica, avatar, insígnias de autoridade e estética visual no coletivo.'
                        : 'Defina sua capa cinematográfica, avatar e estética visual no coletivo.';
                }

                return user;
            };

            const userLoaded = fillModalFromCache();
            if (!userLoaded) {
                alert('Nao foi possivel identificar sua sessao. Entre novamente antes de editar o perfil.');
                return;
            }

            if (currentPasswordInput) currentPasswordInput.value = '';
            if (newPasswordInput) newPasswordInput.value = '';

            modal.classList.remove('hidden');
            modal.classList.add('flex');
            document.body.classList.add('overflow-hidden');
            const editGeneration = profileForm.begin();

            (async () => {
                try {
                    await refreshRegisteredUsersFromServer({ force: true });
                    await state.syncWithServer();
                    if (profileForm.canRefresh(editGeneration)) { fillModalFromCache(); profileForm.begin(); }
                } catch (err) {
                    console.warn('Could not refresh profile before edit:', err);
                }
            })();
        });
    }

    profileForm = window.AnivoidUI.bindProfileForm({
        getUsername: () => state.loggedInUser || '',
        readFields: () => {
            const fields = { color: colorInput.value, avatar: avatarInput.value, banner: bannerInput.value };
            const title = document.getElementById('edit-profile-active-title');
            if (title && isFelipe({ username: state.loggedInUser })) fields.activeTitle = title.value;
            return fields;
        },
        onSaved: async data => {
            if (Array.isArray(data.registeredUsers)) storeRegisteredUsers(data.registeredUsers);
            if (data.user?.username) setAuthSession(data.user.username);
            state.loadLocalSession();
            originalUserColor = data.user?.color || colorInput?.value || '#ff7957';
            applyUserThemeColor(originalUserColor);
            const currentBg = localStorage.getItem('anivoid_background') || '';
            const userClean = (data.user?.username || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            if (userClean) {
                localStorage.setItem('anivoid_background_' + userClean, currentBg);
            }
            originalUserBackground = currentBg;
            closeModal();
            initUI();
            showToast('Perfil atualizado', data.credentialsChanged ? 'Dados de acesso atualizados e sessão confirmada.' : 'Suas alterações foram salvas.', '✓', '#22c55e');
            await state.syncWithServer();
        }
    });
}

// --- ADD FRIEND REGISTRY MATCHING AND MANUAL CUSTOMIZATION ---

function initAddFriendModalOptions() {
    const searchInput = document.getElementById('form-friend-search');
    const clearBtn = document.getElementById('clear-friend-search');
    if (!searchInput) return;

    const handleSearchInput = () => {
        const hasText = Boolean(searchInput.value && searchInput.value.trim());
        if (clearBtn) {
            if (hasText) {
                clearBtn.classList.remove('hidden');
            } else {
                clearBtn.classList.add('hidden');
            }
        }
        renderRegisteredUsersSuggestions();
    };

    // Search query listener
    bindElementOnce(searchInput, 'friendSearchInput', 'input', () => {
        handleSearchInput();
        refreshRegisteredUsersFromServer().then((refreshed) => {
            if (refreshed) renderRegisteredUsersSuggestions();
        });
    });

    if (clearBtn) {
        bindElementOnce(clearBtn, 'clearFriendSearchBtn', 'click', () => {
            searchInput.value = '';
            handleSearchInput();
            searchInput.focus();
        });
    }

    // Reset suggestion list on click-outside search input if empty
    if (!document.documentElement.dataset.friendSearchDismissHooked) {
        document.documentElement.dataset.friendSearchDismissHooked = 'true';
        document.addEventListener('click', (e) => {
            const listContainer = document.getElementById('registered-users-list');
            if (listContainer && !listContainer.contains(e.target) && e.target !== searchInput && (!clearBtn || e.target !== clearBtn)) {
                if (!searchInput.value.trim()) {
                    listContainer.classList.add('hidden');
                }
            }
        });
    }
}

window.AnivoidUI.initCatalogAutocomplete({ document, studioMetadata: window.AnivoidUI.studioMetadata, standardStudioName, escapeHtml, getStudioLogo, updateCatalogLivePreview });

function updateCentralDeAmigosMeta() {
    let registeredUsers = [];
    try {
        registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
    } catch (err) {}

    const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
    const curUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === loggedInUsername.toLowerCase()) || {
        username: loggedInUsername || 'Membro',
        avatar: '👤',
        friends: [],
        friendRequests: []
    };

    const nameEl = document.getElementById('friends-modal-my-name');
    if (nameEl) nameEl.textContent = curUser.username;

    const avatarEl = document.getElementById('friends-modal-my-avatar');
    if (avatarEl) {
        if (curUser.avatar && (curUser.avatar.startsWith('data:') || curUser.avatar.startsWith('http'))) {
            avatarEl.innerHTML = `<img src="${escapeHtml(curUser.avatar)}" alt="" class="w-full h-full object-cover">`;
        } else {
            avatarEl.textContent = curUser.avatar || '👤';
        }
    }

    const friendsCount = Array.isArray(curUser.friends) ? curUser.friends.length : 0;
    const countBadge = document.getElementById('friends-roster-count-badge');
    if (countBadge) {
        countBadge.textContent = `${friendsCount} ${friendsCount === 1 ? 'amigo' : 'amigos'}`;
    }
}

function renderCentralDeAmigos() {
    updateCentralDeAmigosMeta();
    renderRegisteredUsersSuggestions();
    renderPendingRequests();
    renderSentRequests();
    renderModalFriendsList();
}

function renderRegisteredUsersSuggestions() {
    const listContainer = document.getElementById('registered-users-list');
    const searchInput = document.getElementById('form-friend-search');
    if (!listContainer) return;

    const query = searchInput ? normalizeUserSearchText(searchInput.value) : '';

    let registeredUsers = [];
    try {
        registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
    } catch (err) {
        registeredUsers = [];
    }

    const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
    if (!loggedInUsername) return;

    const curUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === loggedInUsername.toLowerCase());
    if (!curUser) return;

    // Filter out ourselves and virtual users
    const filteredUsers = registeredUsers.filter(u => 
        u && u.username && u.username.toLowerCase() !== loggedInUsername.toLowerCase() && !u.isVirtual
    );

    // Filter by query
    const matched = filteredUsers.filter(u => {
        const usernameText = normalizeUserSearchText(u && u.username);
        const emailText = normalizeUserSearchText(u && u.email);
        return usernameText.includes(query) || emailText.includes(query);
    });

    listContainer.innerHTML = '';
    if (!query) {
        listContainer.classList.add('hidden');
        return;
    }

    listContainer.classList.remove('hidden');

    if (matched.length === 0) {
        listContainer.innerHTML = `
            <div class="av-friends-no-match">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="m9 9 4 4m0-4-4 4"/></svg>
                <p>Nenhum usuário correspondente encontrado.</p>
            </div>
        `;
        return;
    }

    matched.forEach(user => {
        const item = document.createElement('div');
        const isUserAdmin = user.username && user.username.toLowerCase().replace(/[^a-z0-9]/g, '') === 'felipe';
        const adminBadge = getUserBadgesHtml(user);
        item.className = `av-friend-suggestion-card ${isUserAdmin ? 'is-admin' : ''}`;
        
        const avatarHtml = user.avatar && (user.avatar.startsWith('data:') || user.avatar.startsWith('http'))
            ? `<img src="${escapeHtml(user.avatar)}" class="w-full h-full object-cover" alt="">`
            : `<span>${user.avatar || '👤'}</span>`;

        // Determine status and button
        let actionBtnHtml = '';
        const isFriend = curUser.friends && curUser.friends.some(f => user && user.username && f.toLowerCase() === user.username.toLowerCase());
        const hasSentRequest = user && user.friendRequests && user.friendRequests.some(r => r.from && r.from.toLowerCase() === loggedInUsername.toLowerCase());
        const hasReceivedRequest = curUser.friendRequests && curUser.friendRequests.some(r => r.from && user && user.username && r.from.toLowerCase() === user.username.toLowerCase());

        if (isFriend) {
            actionBtnHtml = `<span class="av-status-chip is-friend"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>Amigos</span>`;
        } else if (hasReceivedRequest) {
            actionBtnHtml = `
                <button type="button" class="btn-accept av-btn-pill-green">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>
                    <span>Aceitar</span>
                </button>
            `;
        } else if (hasSentRequest) {
            actionBtnHtml = `<span class="av-status-chip is-pending"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>Pendente</span>`;
        } else {
            actionBtnHtml = `
                <button type="button" class="btn-add av-btn-pill-accent">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
                    <span>Adicionar</span>
                </button>
            `;
        }

        item.innerHTML = `
            <div class="av-friend-card-main">
                <div class="av-friend-avatar-wrap">
                    ${avatarHtml}
                </div>
                <div class="av-friend-info">
                    <div class="av-friend-name-row">
                        <span class="av-friend-name">${escapeHtml(user.username)}</span>
                        ${adminBadge}
                    </div>
                    <span class="av-friend-sub">${escapeHtml(user.email || 'Membro do Coletivo')}</span>
                </div>
            </div>
            <div class="av-friend-actions">
                ${actionBtnHtml}
            </div>
        `;

        // Add event listeners
        const addBtn = item.querySelector('.btn-add');
        if (addBtn) {
            addBtn.addEventListener('click', async () => {
                addBtn.disabled = true;
                addBtn.innerHTML = `<iconify-icon icon="lucide:loader-2" class="animate-spin text-xs"></iconify-icon><span>Enviando...</span>`;
                const res = await state.sendFriendRequest(user.username);
                if (res.error) {
                    alert(res.error);
                    renderCentralDeAmigos();
                } else {
                    window.AnivoidUI.notices.friendship(`Solicitação enviada para ${user.username}!`);
                    state.save(); // syncs and updates UI
                    renderCentralDeAmigos();
                }
            });
        }

        const acceptBtn = item.querySelector('.btn-accept');
        if (acceptBtn) {
            acceptBtn.addEventListener('click', async () => {
                acceptBtn.disabled = true;
                const res = await state.respondFriendRequest(user.username, 'accept');
                if (res.error) {
                    alert(res.error);
                } else {
                    window.AnivoidUI.notices.friendship(`Agora você e ${user.username} são amigos!`);
                    state.save();
                    renderCentralDeAmigos();
                }
            });
        }

        const confirmFriendBtn = item.querySelector('.btn-confirm-friend');
        if (confirmFriendBtn) {
            confirmFriendBtn.addEventListener('click', async () => {
                confirmFriendBtn.disabled = true;
                confirmFriendBtn.innerHTML = `<iconify-icon icon="lucide:loader-2" class="animate-spin text-xs"></iconify-icon><span>Confirmando...</span>`;
                const res = await state.setFriendship(user.username);
                if (res.error) {
                    alert(res.error);
                    renderCentralDeAmigos();
                } else {
                    window.AnivoidUI.notices.friendship(`Agora você e ${user.username} são amigos!`);
                    state.save();
                    renderCentralDeAmigos();
                }
            });
        }

        listContainer.appendChild(item);
    });
}

function renderPendingRequests() {
    const section = document.getElementById('pending-requests-section');
    const container = document.getElementById('pending-requests-list');
    const badge = document.getElementById('pending-requests-count-badge');
    if (!section || !container) return;

    let registeredUsers = [];
    try {
        registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
    } catch (err) {}

    const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
    if (!loggedInUsername) {
        section.classList.add('hidden');
        return;
    }

    const curUser = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === loggedInUsername.toLowerCase());
    if (!curUser || !curUser.friendRequests || curUser.friendRequests.length === 0) {
        section.classList.add('hidden');
        container.innerHTML = '';
        if (badge) badge.textContent = '0';
        return;
    }

    section.classList.remove('hidden');
    container.innerHTML = '';
    if (badge) badge.textContent = String(curUser.friendRequests.length);

    curUser.friendRequests.forEach(req => {
        const sender = registeredUsers.find(u => u && u.username && u.username.toLowerCase() === req.from.toLowerCase()) || {
            username: req.from,
            avatar: '👤',
            color: '#FF4500'
        };

        const item = document.createElement('div');
        item.className = 'av-friend-request-card is-incoming';
        
        const avatarHtml = sender.avatar && (sender.avatar.startsWith('data:') || sender.avatar.startsWith('http'))
            ? `<img src="${escapeHtml(sender.avatar)}" class="w-full h-full object-cover" alt="">`
            : `<span>${sender.avatar || '👤'}</span>`;

        item.innerHTML = `
            <div class="av-friend-card-main">
                <div class="av-friend-avatar-wrap">
                    ${avatarHtml}
                    <span class="av-request-alert-dot"></span>
                </div>
                <div class="av-friend-info">
                    <span class="av-friend-name">${escapeHtml(sender.username)}</span>
                    <span class="av-friend-request-tag">Deseja se conectar com você</span>
                </div>
            </div>
            <div class="av-request-buttons">
                <button type="button" class="btn-accept av-btn-icon-green" title="Aceitar Solicitação">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>
                </button>
                <button type="button" class="btn-decline av-btn-icon-muted" title="Recusar Solicitação">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
            </div>
        `;

        item.querySelector('.btn-accept').addEventListener('click', async () => {
            const res = await state.respondFriendRequest(sender.username, 'accept');
            if (res.error) {
                alert(res.error);
            } else {
                window.AnivoidUI.notices.friendship(`Agora você e ${sender.username} são amigos!`);
                state.save();
                renderCentralDeAmigos();
            }
        });

        item.querySelector('.btn-decline').addEventListener('click', async () => {
            const res = await state.respondFriendRequest(sender.username, 'decline');
            if (res.error) {
                alert(res.error);
            } else {
                state.save();
                renderCentralDeAmigos();
            }
        });

        container.appendChild(item);
    });
}

function renderSentRequests() {
    const section = document.getElementById('sent-requests-section');
    const container = document.getElementById('sent-requests-list');
    const badge = document.getElementById('sent-requests-count-badge');
    if (!section || !container) return;

    let registeredUsers = [];
    try {
        registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
    } catch (err) {}

    const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
    if (!loggedInUsername) {
        section.classList.add('hidden');
        return;
    }

    const sent = registeredUsers
        .filter(user => user && user.username && Array.isArray(user.friendRequests))
        .filter(user => user.friendRequests.some(req => req && req.from && req.from.toLowerCase() === loggedInUsername.toLowerCase()));

    if (sent.length === 0) {
        section.classList.add('hidden');
        container.innerHTML = '';
        if (badge) badge.textContent = '0';
        return;
    }

    section.classList.remove('hidden');
    container.innerHTML = '';
    if (badge) badge.textContent = String(sent.length);

    sent.forEach(target => {
        const item = document.createElement('div');
        item.className = 'av-friend-request-card is-outgoing';
        const avatarHtml = target.avatar && (target.avatar.startsWith('data:') || target.avatar.startsWith('http'))
            ? `<img src="${escapeHtml(target.avatar)}" class="w-full h-full object-cover" alt="">`
            : `<span>${escapeHtml(target.avatar || '👤')}</span>`;
        item.innerHTML = `
            <div class="av-friend-card-main">
                <div class="av-friend-avatar-wrap">
                    ${avatarHtml}
                </div>
                <div class="av-friend-info">
                    <span class="av-friend-name">${escapeHtml(target.username)}</span>
                    <span class="av-friend-pending-tag">Aguardando resposta</span>
                </div>
            </div>
            <button type="button" class="btn-cancel-request av-btn-cancel-tag">
                Cancelar
            </button>
        `;
        item.querySelector('.btn-cancel-request').addEventListener('click', async () => {
            const res = await state.cancelFriendRequest(target.username);
            if (res.error) {
                alert(res.error);
                return;
            }
            state.save();
            renderCentralDeAmigos();
        });
        container.appendChild(item);
    });
}

function renderModalFriendsList() {
    const container = document.getElementById('modal-friends-list');
    if (!container) return;

    const registeredUsers = getRegisteredUsersSafe();

    const loggedInUsername = state.loggedInUser || '';
    if (!loggedInUsername) {
        container.innerHTML = `<p class="text-gray-500 italic text-[11px] py-4 text-center w-full">Faça login para ver seus amigos.</p>`;
        return;
    }

    const curUser = registeredUsers.find(u => typeof u?.username === 'string' && u.username.toLowerCase() === loggedInUsername.toLowerCase());
    if (!curUser || !curUser.friends || curUser.friends.length === 0) {
        container.innerHTML = `
            <div class="av-friends-empty">
                <div class="av-friends-empty-glow" aria-hidden="true"></div>
                <div class="av-friends-empty-emblem">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                        <circle cx="9" cy="7" r="4"/>
                        <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                    </svg>
                </div>
                <h4 class="av-friends-empty-title">Nenhum amigo adicionado ainda</h4>
                <p class="av-friends-empty-sub">Conecte-se com outros críticos para comparar pontuações, ver resenhas nos animes e acompanhar as maratonas do grupo.</p>
                <button type="button" id="empty-search-focus-btn" class="av-friends-empty-btn">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                    <span>Buscar membros no coletivo</span>
                </button>
            </div>
        `;
        const focusBtn = container.querySelector('#empty-search-focus-btn');
        if (focusBtn) {
            focusBtn.addEventListener('click', () => {
                const searchInput = document.getElementById('form-friend-search');
                if (searchInput) {
                    searchInput.focus();
                    searchInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            });
        }
        return;
    }

    container.innerHTML = '';

    (Array.isArray(curUser.friends) ? curUser.friends : []).filter(name => typeof name === 'string').forEach(fUsername => {
        const friend = window.AnivoidUI.profiles.displayUser(fUsername, registeredUsers, DEFAULT_AVATAR_SVG);
        if (!friend.available) return;

        const item = document.createElement('div');
        const isFriendAdmin = friend.username && friend.username.toLowerCase().replace(/[^a-z0-9]/g, '') === 'felipe';
        const adminBadge = getUserBadgesHtml(friend);
        item.className = `av-friend-card ${isFriendAdmin ? 'is-admin' : ''}`;
        
        const avatarHtml = friend.avatar && (friend.avatar.startsWith('data:') || friend.avatar.startsWith('http'))
            ? `<img src="${escapeHtml(friend.avatar)}" class="w-full h-full object-cover" alt="">`
            : `<span>${escapeHtml(friend.avatar || '👤')}</span>`;

        item.innerHTML = `
            <div class="av-friend-card-main">
                <div class="av-friend-avatar-wrap">
                    ${avatarHtml}

                </div>
                <div class="av-friend-info">
                    <div class="av-friend-name-row">
                        <span class="av-friend-name">${escapeHtml(friend.username)}</span>
                        ${adminBadge}
                    </div>
                    <span class="av-friend-sub">Membro do Coletivo</span>
                </div>
            </div>
            <div class="av-friend-actions">
                <button type="button" class="av-friend-view-profile-btn" title="Ver perfil de ${escapeHtml(friend.username)}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    <span>Perfil</span>
                </button>
                <button type="button" class="btn-remove av-friend-remove-btn" title="Desfazer Amizade">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
                    <span>Remover</span>
                </button>
            </div>
        `;

        const viewProfileBtn = item.querySelector('.av-friend-view-profile-btn');
        if (viewProfileBtn) {
            viewProfileBtn.addEventListener('click', () => {
                window.closeAddFriendModal?.({ immediate: true, restoreFocus: false });
                renderPlayerProfileModal(friend.username);
            });
        }

        item.querySelector('.btn-remove').addEventListener('click', async () => {
            if (confirm(`Deseja desfazer a amizade com ${friend.username}?`)) {
                const res = await state.removeFriend(friend.username);
                if (res.error) {
                    alert(res.error);
                } else {
                    state.save();
                    renderCentralDeAmigos();
                }
            }
        });

        container.appendChild(item);
    });
}

// ──────────────────────────────────────────────────────────────────────────
// REAL-TIME TOAST SYSTEM
// ──────────────────────────────────────────────────────────────────────────
function showToast(title, message) {
    window.AnivoidUI.notices.activity(title, message);
}

// ──────────────────────────────────────────────────────────────────────────
// GROUP ACTIVITIES FEED
// ──────────────────────────────────────────────────────────────────────────
function getActivityMeta(activity) {
    const type = String(activity?.type || '').toLowerCase();
    const details = String(activity?.details || '').toLowerCase();

    if (type === 'rating' || details.includes('avaliou')) return { icon: 'lucide:star', emoji: '&#11088;', label: 'Nota', color: '#facc15' };
    if (type === 'progress' || details.includes('episodio') || details.includes('epis\u00f3dio')) return { icon: 'lucide:play-circle', emoji: '&#9654;', label: 'Epis\u00f3dio', color: '#38bdf8' };
    if (type === 'comment_add' || details.includes('critica') || details.includes('cr\u00edtica')) return { icon: 'lucide:message-circle', emoji: '&#128172;', label: 'Cr\u00edtica', color: '#c084fc' };
    if (type === 'comment_edit') return { icon: 'lucide:pencil', emoji: '&#9999;', label: 'Editou', color: '#fb923c' };
    if (type === 'comment_delete') return { icon: 'lucide:trash-2', emoji: '&#128465;', label: 'Removeu', color: '#f87171' };
    if (type === 'reply_add' || details.includes('respondeu')) return { icon: 'lucide:reply', emoji: '&#8617;', label: 'Resposta', color: '#a78bfa' };
    if (details.includes('concluiu')) return { icon: 'lucide:trophy', emoji: '&#127942;', label: 'Concluiu', color: '#22c55e' };
    if (details.includes('lista')) return { icon: 'lucide:bookmark-plus', emoji: '&#128278;', label: 'Lista', color: '#fb7185' };
    if (details.includes('espera')) return { icon: 'lucide:pause-circle', emoji: '&#9208;', label: 'Espera', color: '#f59e0b' };
    if (details.includes('abandonou')) return { icon: 'lucide:x-circle', emoji: '&#10060;', label: 'Dropou', color: '#ef4444' };
    if (type.startsWith('catalog') || details.includes('catalogo') || details.includes('cat\u00e1logo')) return { icon: 'lucide:sparkles', emoji: '&#10024;', label: 'Cat\u00e1logo', color: '#2dd4bf' };
    return { icon: 'lucide:zap', emoji: '&#9889;', label: 'A\u00e7\u00e3o', color: '#22d3ee' };
}

function resolveActivityAvatar(act) {
    const rawUsername = act.username || '';
    const cleanUsername = rawUsername.toLowerCase().replace(/[^a-z0-9]/g, '');
    let userObj = getRegisteredUsersSafe().find(u => u && u.username && u.username.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanUsername);
    if (!userObj) {
        userObj = (state.friends || []).find(f => {
            if (!f) return false;
            const fName = String(f.name || f.username || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const fId = String(f.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            return fName === cleanUsername || fId === cleanUsername;
        });
    }
    if (!userObj) {
        const editable = getEditableProfileUserFromCache();
        if (editable?.user && String(editable.user.username || '').toLowerCase().replace(/[^a-z0-9]/g, '') === cleanUsername) {
            userObj = editable.user;
        }
    }
    let avatar = userObj?.avatar || act.userAvatar || '';
    if (!avatar || avatar === '👤') {
        if (act.userAvatar && act.userAvatar !== '👤') {
            avatar = act.userAvatar;
        }
    }
    return avatar || DEFAULT_AVATAR_SVG;
}

function renderActivitiesFeed() {
    if (state.activeDetailAnimeId || state.filterMALStatus === 'Studios') return;
    const list = document.getElementById('activities-feed-list');
    if (!list) return;

    const normalizeActivityUser = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const visibleUserIds = new Set((state.friends || []).map(friend => friend && friend.id).filter(Boolean));
    const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
    if (loggedInUsername) visibleUserIds.add(normalizeActivityUser(loggedInUsername));

    const seen = new Set();
    const allActivities = (state.activities || []).filter(act => {
        if (!act.username) return false;
        const key = act.id || `${act.username}|${act.type}|${act.animeId}|${act.details}|${act.timestamp}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    }).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const filteredActivities = allActivities.filter(act => visibleUserIds.has(normalizeActivityUser(act.username)));

    const activities = (filteredActivities.length ? filteredActivities : allActivities).slice(0, 6);
    if (activities.length === 0) {
        list.innerHTML = `
            <div class="col-span-full py-8 text-center text-gray-500 font-light text-xs italic rounded-2xl border border-white/5 bg-white/[0.02]">
                <div class="activity-icon-disc mx-auto mb-3" style="--activity-color:#22d3ee">
                    <span class="activity-emoji">&#9889;</span>
                </div>
                Nenhuma atividade recente registrada.
            </div>
        `;
        return;
    }

    list.innerHTML = '';
    activities.forEach(act => {
        const item = document.createElement('div');
        const isAdminAct = isFelipe(act.username);
        const activityMeta = getActivityMeta(act);
        item.className = `av-activity-card ${isAdminAct ? 'av-activity-admin' : ''}`;
        item.style.setProperty('--activity-color', activityMeta.color);

        const userAvatar = resolveActivityAvatar(act);
        const isImageAvatar = userAvatar && (
            String(userAvatar).startsWith('data:image') ||
            String(userAvatar).startsWith('http://') ||
            String(userAvatar).startsWith('https://') ||
            String(userAvatar).startsWith('covers/') ||
            String(userAvatar).startsWith('logos/') ||
            String(userAvatar).startsWith('./') ||
            String(userAvatar).startsWith('/')
        );

        const avatarInnerHtml = isImageAvatar
            ? `<img src="${escapeHtml(userAvatar)}" alt="${escapeHtml(act.username)}" class="w-full h-full rounded-full object-cover" loading="lazy">`
            : `<div class="av-avatar-fallback">${escapeHtml(userAvatar || act.username?.[0]?.toUpperCase() || 'U')}</div>`;

        let timeText = '';
        try {
            const date = new Date(act.timestamp);
            const diff = Date.now() - date.getTime();
            if (diff < 60000) {
                timeText = 'agora';
            } else if (diff < 3600000) {
                timeText = `${Math.floor(diff / 60000)}m atrás`;
            } else if (diff < 86400000) {
                timeText = `${Math.floor(diff / 3600000)}h atrás`;
            } else {
                timeText = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
            }
        } catch (e) {
            timeText = '';
        }

        const adminBadgeHtml = getUserBadgesHtml({ username: act.username });
        const nameColor = getUserDisplayNameColor(act.username, act.userColor);

        item.innerHTML = `
            <div class="av-activity-user-row">
                <div class="av-activity-user-identity">
                    <div class="av-activity-avatar-wrap">
                        ${avatarInnerHtml}
                        <span class="av-activity-avatar-badge" style="background:${activityMeta.color}; color:#000;">
                            <iconify-icon icon="${activityMeta.icon}"></iconify-icon>
                        </span>
                    </div>
                    <div class="av-activity-user-meta">
                        <div class="av-activity-user-name-line">
                            <span class="av-activity-username" style="color: ${nameColor}">${escapeHtml(act.username)}</span>
                            ${adminBadgeHtml}
                        </div>
                    </div>
                </div>
                <span class="av-activity-time">${timeText}</span>
            </div>
            <div class="av-activity-body">
                <div>
                    <span class="av-activity-action-tag" style="color:${activityMeta.color}; background:${activityMeta.color}18; border:1px solid ${activityMeta.color}40;">
                        <iconify-icon icon="${activityMeta.icon}"></iconify-icon>
                        <span>${activityMeta.label}</span>
                    </span>
                </div>
                <p class="av-activity-text">
                    <span>${escapeHtml(act.details)}</span> em
                    <a href="#obra/${encodeURIComponent(act.animeId)}" class="av-activity-anime-link select-anime-trigger" data-id="${escapeHtml(act.animeId)}">
                        ${escapeHtml(act.animeTitle)}
                    </a>
                </p>
            </div>
        `;

        const trigger = item.querySelector('.select-anime-trigger');
        if (trigger) {
            trigger.addEventListener('click', (e) => {
                e.preventDefault();
                if (act.animeId) openAnimeDetail(act.animeId);
            });
        }

        list.appendChild(item);
    });
    markViewEntered(list);
}

function renderActivityHistoryModal() {
    const list = document.getElementById('activity-history-list');
    if (!list) return;
    const activities = [...(state.activities || [])]
        .filter(activity => activity && activity.username && activity.animeId)
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        .slice(0, 80);
    if (!activities.length) {
        list.innerHTML = `<div class="col-span-full rounded-3xl border border-white/5 bg-white/[0.025] p-8 text-center text-[11px] text-gray-500 italic">Nenhuma atividade registrada ainda.</div>`;
        return;
    }
    list.innerHTML = activities.map(activity => {
        const meta = getActivityMeta(activity);
        let timeText = '';
        try {
            const date = new Date(activity.timestamp);
            timeText = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' + date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        } catch (err) {}
        return `
            <button class="activity-history-row text-left rounded-2xl border border-white/8 bg-white/[0.03] hover:bg-white/[0.055] p-4 flex gap-3 transition-colors" data-anime-id="${escapeHtml(activity.animeId || '')}">
                ${(() => {
            const rowAvatar = resolveActivityAvatar(activity);
            const isImg = rowAvatar && (
                String(rowAvatar).startsWith('data:image') ||
                String(rowAvatar).startsWith('http://') ||
                String(rowAvatar).startsWith('https://') ||
                String(rowAvatar).startsWith('covers/') ||
                String(rowAvatar).startsWith('logos/') ||
                String(rowAvatar).startsWith('./') ||
                String(rowAvatar).startsWith('/')
            );
            return `<div class="relative w-10 h-10 shrink-0">
                ${isImg
                    ? `<img src="${escapeHtml(rowAvatar)}" class="w-10 h-10 rounded-full object-cover border border-white/15 shadow-md" alt="${escapeHtml(activity.username)}">`
                    : `<div class="w-10 h-10 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-sm font-semibold shrink-0 shadow-md text-white/90">${escapeHtml(rowAvatar || activity.username?.[0]?.toUpperCase() || 'U')}</div>`
                }
                <span class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center text-[9px] border border-black/70 shadow-md" style="background:${meta.color}; color:#000;">
                    <iconify-icon icon="${meta.icon}"></iconify-icon>
                </span>
            </div>`;
        })()}
                <div class="min-w-0 flex-grow">
                    <div class="flex items-center justify-between gap-3">
                        <b class="text-[11px] font-mono truncate" style="color:${getUserDisplayNameColor(activity.username, activity.userColor)}">${escapeHtml(activity.username)}</b>
                        <span class="text-[9px] text-gray-500 font-mono shrink-0">${escapeHtml(timeText)}</span>
                    </div>
                    <p class="text-[11px] text-gray-400 mt-1 leading-relaxed">
                        <span class="font-bold" style="color:${meta.color}">${escapeHtml(meta.label)}</span>
                        ${escapeHtml(activity.details || 'interagiu')} em
                        <span class="text-white/85 font-semibold">${escapeHtml(activity.animeTitle || 'Anime')}</span>
                    </p>
                </div>
            </button>
        `;
    }).join('');
    list.querySelectorAll('[data-anime-id]').forEach(row => {
        row.addEventListener('click', () => {
            const modal = document.getElementById('activity-history-modal');
            if (modal) {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
            if (row.dataset.animeId) openAnimeDetail(row.dataset.animeId);
        });
    });
}

async function loadAdminOverview() {
    if (!isCurrentUserAdmin()) {
        throw new Error('Você não está identificado como administrador no painel local.');
    }
    const response = await fetchAdminEndpointWithRetry('/api/admin/overview', {
        method: 'GET',
        headers: authHeaders(),
        cache: 'no-store'
    });
    if (!response.ok) {
        let errorMsg = `Erro ${response.status}`;
        try {
            const errData = await response.json();
            if (errData && errData.error) {
                errorMsg = errData.error;
            }
        } catch (e) {}
        throw new Error(errorMsg);
    }
    return response.json();
}

async function fetchAdminEndpointWithRetry(path, options, attempts = 2) {
    const accessVersion = window.AnivoidUI.session.version();
    let response = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
        if (!isCurrentUserAdmin() || !window.AnivoidUI.session.isCurrent(accessVersion)) throw new Error('Acesso restrito ao proprietário.');
        response = await fetch(API_BASE_URL + path, options);
        if (!isCurrentUserAdmin() || !window.AnivoidUI.session.isCurrent(accessVersion)) throw new Error('A sessão mudou.');
        if (response.status !== 503 || attempt === attempts - 1) return response;
        await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    }
    return response;
}

async function loadAdminBackups(create = false) {
    const response = await fetchAdminEndpointWithRetry('/api/admin/backups', {
        method: create ? 'POST' : 'GET',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        cache: 'no-store'
    });
    if (!response.ok) throw new Error('admin_backups_failed');
    return response.json();
}

function renderAdminMetric(label, value, icon) {
    return `
        <div class="rounded-2xl border border-white/8 bg-white/[0.035] p-4">
            <div class="flex items-center justify-between gap-3 text-white/45">
                <span class="text-[9px] font-mono uppercase tracking-widest">${escapeHtml(label)}</span>
                <iconify-icon icon="${icon}" class="text-brand text-sm"></iconify-icon>
            </div>
            <b class="block text-2xl font-serif text-white mt-3">${escapeHtml(value)}</b>
        </div>
    `;
}

async function renderAdminCenter() {
    if (!isCurrentUserAdmin()) return;
    const accessVersion = window.AnivoidUI.session.version();
    const overviewEl = document.getElementById('admin-overview');
    const usersEl = document.getElementById('admin-users-list');
    const backupsEl = document.getElementById('admin-backups-list');
    if (!overviewEl || !usersEl || !backupsEl) return;
    overviewEl.innerHTML = `<div class="col-span-full text-[11px] text-gray-500 font-mono">Carregando painel...</div>`;
    usersEl.innerHTML = '';
    backupsEl.innerHTML = '';
    try {
        const data = await loadAdminOverview();
        if (!isCurrentUserAdmin() || !window.AnivoidUI.session.isCurrent(accessVersion)) return;
        if (!data) {
            overviewEl.innerHTML = `<div class="col-span-full rounded-2xl border border-red-500/20 bg-red-500/5 p-4 text-[11px] text-red-300 font-mono">Erro: Você não é administrador.</div>`;
            return;
        }
        const overview = data.overview || {};
        overviewEl.innerHTML = [
            renderAdminMetric('Usuarios', overview.users || 0, 'lucide:users'),
            renderAdminMetric('Animes', overview.animes || 0, 'lucide:clapperboard'),
            renderAdminMetric('Notas', overview.ratings || 0, 'lucide:star'),
            renderAdminMetric('Backups', overview.backups || 0, 'lucide:database-backup')
        ].join('');

        usersEl.innerHTML = (data.users || []).map(user => {
            const userId = normalizeProfileId(user.username);
            const isMe = userId === getLoggedInProfileId();
            const avatar = user.avatar && (user.avatar.startsWith('data:') || user.avatar.startsWith('http'))
                ? `<img src="${escapeHtml(user.avatar)}" class="w-8 h-8 rounded-full object-cover" alt="">`
                : `<span class="text-xl">${escapeHtml(user.avatar || '&#128100;')}</span>`;
            return `
                <div class="rounded-2xl border border-white/8 bg-white/[0.03] p-3 flex items-center gap-3">
                    ${avatar}
                    <div class="min-w-0 flex-grow">
                        <p class="text-xs font-mono font-bold text-white truncate">${escapeHtml(user.username)}</p>
                        <p class="text-[9px] text-gray-500 font-mono truncate">${escapeHtml(user.email || 'email privado')} &middot; ${user.friends?.length || 0} amigos</p>
                    </div>
                    <button class="admin-delete-user px-3 py-2 rounded-xl border border-red-500/25 text-red-300 hover:bg-red-500/10 text-[9px] font-mono uppercase tracking-widest ${isMe ? 'opacity-30 pointer-events-none' : ''}" data-username="${escapeHtml(user.username)}">Remover</button>
                </div>
            `;
        }).join('') || `<p class="text-[11px] text-gray-500 italic">Sem usuarios.</p>`;

        usersEl.querySelectorAll('.admin-delete-user').forEach(button => {
            button.addEventListener('click', async () => {
                const username = button.dataset.username;
                if (!username || !confirm(`Remover ${username} e limpar dados ligados a essa conta?`)) return;
                const response = await fetch(API_BASE_URL + '/api/admin/delete-user', {
                    method: 'POST',
                    headers: authHeaders({ 'Content-Type': 'application/json' }),
                    body: JSON.stringify({ username })
                });
                const payload = await response.json().catch(() => ({}));
                if (!response.ok || !payload.success) {
                    alert(payload.error || 'Nao foi possivel remover usuario.');
                    return;
                }
                if (payload.state) applyServerStateSnapshot(payload.state);
                await state.syncWithServer();
                renderAdminCenter();
            });
        });

        const backupData = await loadAdminBackups(false);
        if (!isCurrentUserAdmin() || !window.AnivoidUI.session.isCurrent(accessVersion)) return;
        renderAdminBackups(backupData.backups || []);
    } catch (err) {
        if (!isCurrentUserAdmin() || !window.AnivoidUI.session.isCurrent(accessVersion)) return;
        console.error("Failed to render admin center:", err);
        overviewEl.innerHTML = `<div class="col-span-full rounded-2xl border border-red-500/20 bg-red-500/5 p-4 text-[11px] text-red-300 font-mono">Não foi possível carregar o painel admin: ${escapeHtml(err.message)}</div>`;
    }
}

function renderAdminBackups(backups) {
    if (!isCurrentUserAdmin()) return;
    const backupsEl = document.getElementById('admin-backups-list');
    if (!backupsEl) return;
    if (!Array.isArray(backups) || backups.length === 0) {
        backupsEl.innerHTML = `<p class="text-[11px] text-gray-500 italic">Nenhum snapshot ainda.</p>`;
        return;
    }
    backupsEl.innerHTML = backups.map(backup => {
        const kb = Math.max(1, Math.round((Number(backup.bytes) || 0) / 1024));
        return `
            <div class="rounded-2xl border border-white/8 bg-white/[0.03] p-3 flex items-center gap-3">
                <iconify-icon icon="lucide:database-backup" class="text-brand text-lg"></iconify-icon>
                <div class="min-w-0 flex-grow">
                    <p class="text-xs font-mono font-bold text-white truncate">#${escapeHtml(backup.id)} &middot; ${escapeHtml(backup.reason || 'backup')}</p>
                    <p class="text-[9px] text-gray-500 font-mono truncate">${escapeHtml(backup.createdAt || '')} &middot; ${kb} KB</p>
                </div>
                <button class="admin-download-backup px-3 py-2 rounded-xl border border-white/10 text-white/70 hover:bg-white/5 text-[9px] font-mono uppercase tracking-widest" data-id="${escapeHtml(backup.id)}">Baixar</button>
            </div>
        `;
    }).join('');
    backupsEl.querySelectorAll('.admin-download-backup').forEach(button => {
        button.addEventListener('click', async () => {
            const response = await fetch(API_BASE_URL + `/api/admin/backups/${button.dataset.id}`, {
                method: 'GET',
                headers: authHeaders(),
                cache: 'no-store'
            });
            if (!response.ok) {
                alert('Nao foi possivel baixar este backup.');
                return;
            }
            const payload = await response.json();
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `anivoid-server-backup-${button.dataset.id}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        });
    });
}

// ──────────────────────────────────────────────────────────────────────────
// GROUP STATISTICS & RECOMMENDATIONS
// ──────────────────────────────────────────────────────────────────────────
function renderGroupStats() {
    let registeredUsers = [];
    try {
        registeredUsers = JSON.parse(localStorage.getItem('anivoid_registered_users')) || [];
    } catch (e) {}

    // Identify allowed user IDs for the group (logged-in user + their friends)
    const groupUserIds = new Set();
    if (state.loggedInUser) {
        groupUserIds.add(state.loggedInUser.toLowerCase().replace(/[^a-z0-9]/g, ''));
    }
    if (state.friends && Array.isArray(state.friends)) {
        state.friends.forEach(f => {
            if (f.id) groupUserIds.add(f.id.toLowerCase().replace(/[^a-z0-9]/g, ''));
        });
    }

    if (state.loggedInUser) {
        registeredUsers = registeredUsers.filter(u => {
            const uId = u && u.username ? u.username.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
            return groupUserIds.has(uId);
        });
    }

    if (registeredUsers.length === 0) return;

    // 1. Calculate stats per user
    const userStats = registeredUsers.map(user => {
        const userId = user && user.username ? user.username.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
        let totalEpisodes = 0;
        let ratingSum = 0;
        let ratingCount = 0;
        let commentsCount = 0;

        state.animes.forEach(anime => {
            const rating = anime.ratings?.[userId];
            if (rating) {
                totalEpisodes += parseInt(rating.episodesWatched) || 0;
                const score = parseFloat(rating.overall);
                if (!isNaN(score) && rating.overall !== '-') {
                    ratingSum += score;
                    ratingCount++;
                }
            }
            if (anime.comments) {
                anime.comments.forEach(c => {
                    if (c.friendId && c.friendId.toLowerCase() === userId) {
                        commentsCount++;
                    }
                });
            }
        });

        const avgScore = ratingCount > 0 ? (ratingSum / ratingCount) : 0;

        return {
            username: user.username,
            avatar: user.avatar,
            color: user.color,
            totalEpisodes,
            avgScore,
            ratingCount,
            commentsCount
        };
    });

    // 2. Determine Achievements / Awards
    // A: Maratonista (Highest episodes)
    const maratonista = [...userStats].sort((a, b) => b.totalEpisodes - a.totalEpisodes)[0];
    const statMarName = document.getElementById('stat-maratonista-name');
    const statMarVal = document.getElementById('stat-maratonista-val');
    if (maratonista && maratonista.totalEpisodes > 0) {
        if (statMarName) {
            statMarName.innerText = maratonista.username;
            statMarName.style.color = '#ffffff';
        }
        if (statMarVal) statMarVal.innerText = `${maratonista.totalEpisodes} eps assistidos`;
    } else {
        if (statMarName) statMarName.innerText = 'Sem dados';
        if (statMarVal) statMarVal.innerText = '0 eps';
    }

    // B: Crítico Rigoroso (Lowest average rating)
    const ratedUsers = userStats.filter(u => u.ratingCount > 0);
    const rigoroso = [...ratedUsers].sort((a, b) => a.avgScore - b.avgScore)[0];
    const statRigName = document.getElementById('stat-rigoroso-name');
    const statRigVal = document.getElementById('stat-rigoroso-val');
    if (rigoroso) {
        if (statRigName) {
            statRigName.innerText = rigoroso.username;
            statRigName.style.color = '#ffffff';
        }
        if (statRigVal) statRigVal.innerText = `Média: ${rigoroso.avgScore.toFixed(1)} ⭐`;
    } else {
        if (statRigName) statRigName.innerText = 'Sem dados';
        if (statRigVal) statRigVal.innerText = 'Média -';
    }

    // C: Mais Empolgado (Highest average rating)
    const empolgado = [...ratedUsers].sort((a, b) => b.avgScore - a.avgScore)[0];
    const statEmpName = document.getElementById('stat-empolgado-name');
    const statEmpVal = document.getElementById('stat-empolgado-val');
    if (empolgado) {
        if (statEmpName) {
            statEmpName.innerText = empolgado.username;
            statEmpName.style.color = '#ffffff';
        }
        if (statEmpVal) statEmpVal.innerText = `Média: ${empolgado.avgScore.toFixed(1)} ⭐`;
    } else {
        if (statEmpName) statEmpName.innerText = 'Sem dados';
        if (statEmpVal) statEmpVal.innerText = 'Média -';
    }

    // D: Líder de Reviews (Highest comments count)
    const escritor = [...userStats].sort((a, b) => b.commentsCount - a.commentsCount)[0];
    const statEscName = document.getElementById('stat-escritor-name');
    const statEscVal = document.getElementById('stat-escritor-val');
    if (escritor && escritor.commentsCount > 0) {
        if (statEscName) {
            statEscName.innerText = escritor.username;
            statEscName.style.color = '#ffffff';
        }
        if (statEscVal) statEscVal.innerText = `${escritor.commentsCount} reviews escritas`;
    } else {
        if (statEscName) statEscName.innerText = 'Sem dados';
        if (statEscVal) statEscVal.innerText = '0 reviews';
    }

    // 3. Render Rankings List (Editorial Leaderboard)
    const rankingContainer = document.getElementById('stats-ranking-container');
    if (rankingContainer) {
        rankingContainer.innerHTML = '';
        const sortedRanking = [...userStats].sort((a, b) => b.avgScore - a.avgScore);
        sortedRanking.forEach((u, i) => {
            const row = document.createElement('div');
            row.className = 'av-stats-rank-item';
            
            const avatarHtml = u.avatar && (u.avatar.startsWith('data:') || u.avatar.startsWith('http'))
                ? `<img src="${u.avatar}" class="av-stats-rank-avatar" alt="">`
                : `<span class="av-stats-rank-avatar-fallback">${u.avatar || '👤'}</span>`;
                
            const pct = Math.min(100, Math.max(0, u.avgScore * 10)); // Out of 100 for width

            const adminBadgeHtml = getUserBadgesHtml({ username: u.username });
            const rankFormatted = String(i + 1).padStart(2, '0');
            const scoreFormatted = u.avgScore > 0 ? u.avgScore.toFixed(1) : '-';
            
            row.innerHTML = `
                <div class="av-stats-rank-header">
                    <div class="av-stats-rank-user">
                        <span class="av-stats-rank-num">${rankFormatted}</span>
                        ${avatarHtml}
                        <span class="av-stats-rank-name" style="color: ${getUserDisplayNameColor(u.username, u.color)}">${escapeHtml(u.username)}</span>
                        ${adminBadgeHtml}
                    </div>
                    <div class="av-stats-rank-score">
                        <b>${scoreFormatted}</b><span>/ 10</span>
                    </div>
                </div>
                <div class="av-stats-progress-track">
                    <div class="av-stats-progress-fill" style="width: ${pct}%; background: ${u.color || 'var(--av-accent)'};"></div>
                </div>
            `;
            rankingContainer.appendChild(row);
        });
    }

    // 4. Render Genres Distribution (Architectural Gauges)
    const genresContainer = document.getElementById('stats-genres-container');
    if (genresContainer) {
        genresContainer.innerHTML = '';
        const genreCounts = {};
        
        state.animes.forEach(anime => {
            let activeGroupCount = 0;
            if (anime.ratings) {
                Object.entries(anime.ratings).forEach(([friendId, r]) => {
                    if (groupUserIds.has(friendId)) {
                        if (r.status === 'Watching' || r.status === 'Completed') {
                            activeGroupCount++;
                        }
                    }
                });
            }
            if (activeGroupCount > 0 && anime.genres && Array.isArray(anime.genres)) {
                anime.genres.forEach(g => {
                    genreCounts[g] = (genreCounts[g] || 0) + activeGroupCount;
                });
            }
        });

        const sortedGenres = Object.entries(genreCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const maxCount = sortedGenres[0]?.[1] || 1;

        if (sortedGenres.length === 0) {
            genresContainer.innerHTML = `<p class="av-stats-empty">Nenhum anime avaliado no grupo ainda.</p>`;
        } else {
            sortedGenres.forEach(([genre, count], idx) => {
                const row = document.createElement('div');
                row.className = 'av-stats-genre-item';
                const pct = (count / maxCount) * 100;
                const indexFormatted = String(idx + 1).padStart(2, '0');

                row.innerHTML = `
                    <div class="av-stats-genre-header">
                        <div class="av-stats-genre-info">
                            <span class="av-stats-genre-index">${indexFormatted}</span>
                            <span class="av-stats-genre-name">${escapeHtml(genre)}</span>
                        </div>
                        <span class="av-stats-genre-count">${count} <small>obras</small></span>
                    </div>
                    <div class="av-stats-progress-track">
                        <div class="av-stats-progress-fill av-stats-genre-fill" style="width: ${pct}%;"></div>
                    </div>
                `;
                genresContainer.appendChild(row);
            });
        }
    }

    // 5. Group Recommendations Algorithm
    // A: Consenso do Grupo
    const consensusAnimes = [];
    state.animes.forEach(anime => {
        const scores = [];
        if (anime.ratings) {
            Object.entries(anime.ratings).forEach(([friendId, r]) => {
                if (groupUserIds.has(friendId)) {
                    const score = parseFloat(r.overall);
                    if (!isNaN(score) && r.overall !== '-') {
                        scores.push(score);
                    }
                }
            });
        }
        if (scores.length >= 2) {
            const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
            consensusAnimes.push({ anime, avg });
        }
    });

    const bestConsensus = consensusAnimes.sort((a, b) => b.avg - a.avg)[0];
    const recConsTitle = document.getElementById('rec-consenso-title');
    const recConsVal = document.getElementById('rec-consenso-val');
    const consensusCard = document.getElementById('rec-consenso-card');
    if (bestConsensus) {
        if (recConsTitle) recConsTitle.innerText = bestConsensus.anime.title;
        if (recConsVal) recConsVal.innerText = `${bestConsensus.avg.toFixed(1)} / 10`;
        if (consensusCard) {
            consensusCard.classList.add('is-clickable');
            consensusCard.onclick = () => {
                const statsModal = document.getElementById('group-stats-modal');
                if (statsModal) {
                    statsModal.classList.add('hidden');
                    statsModal.classList.remove('flex');
                    document.body.classList.remove('overflow-hidden');
                }
                openAnimeDetail(bestConsensus.anime.id);
            };
        }
    } else {
        if (recConsTitle) recConsTitle.innerText = 'Sem consenso ainda';
        if (recConsVal) recConsVal.innerText = '- / 10';
        if (consensusCard) {
            consensusCard.classList.remove('is-clickable');
            consensusCard.onclick = null;
        }
    }

    // B: Recomendado para Você (Personalized)
    const recList = document.getElementById('rec-personalized-list');
    if (recList) {
        recList.innerHTML = '';
        const loggedInUsername = localStorage.getItem('anivoid_logged_in_username') || '';
        const loggedInId = loggedInUsername.toLowerCase().replace(/[^a-z0-9]/g, '');
        
        const recommendations = [];
        
        state.animes.forEach(anime => {
            const myRating = anime.ratings?.[loggedInId];
            const hasMyRating = myRating && myRating.overall !== '-' && myRating.overall !== undefined;
            const isCompleted = myRating && myRating.status === 'Completed';

            if (!hasMyRating && !isCompleted) {
                const scores = [];
                if (anime.ratings) {
                    Object.entries(anime.ratings).forEach(([friendId, r]) => {
                        const isFriend = friendId !== loggedInId && groupUserIds.has(friendId);
                        if (isFriend) {
                            const score = parseFloat(r.overall);
                            if (!isNaN(score) && r.overall !== '-') {
                                scores.push(score);
                            }
                        }
                    });
                }
                
                if (scores.length > 0) {
                    const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
                    if (avg >= 7.5) {
                        recommendations.push({ anime, avg });
                    }
                }
            }
        });

        const topRecs = recommendations.sort((a, b) => b.avg - a.avg).slice(0, 2);
        
        if (topRecs.length === 0) {
            recList.innerHTML = `<p class="av-stats-empty col-span-full">Nenhuma recomendação disponível. Seus amigos precisam avaliar mais obras para cruzamento de dados.</p>`;
        } else {
            topRecs.forEach(rec => {
                const card = document.createElement('div');
                card.className = 'av-stats-rec-card select-none';
                
                const coverSrc = rec.anime.coverUrl ? window.AnivoidUI.imageUrl(rec.anime.coverUrl) : '';
                const posterHtml = coverSrc
                    ? `<img src="${escapeHtml(coverSrc)}" class="av-stats-rec-poster" alt="${escapeHtml(rec.anime.title)}">`
                    : `<div class="av-stats-rec-poster-placeholder"><span>AV</span></div>`;

                card.innerHTML = `
                    ${posterHtml}
                    <div class="av-stats-rec-body">
                        <h5 class="av-stats-rec-title">${escapeHtml(rec.anime.title)}</h5>
                        <p class="av-stats-rec-meta">Média do grupo: <b class="av-stats-rec-score">${rec.avg.toFixed(1)}</b></p>
                    </div>
                    <span class="av-stats-rec-arrow" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                    </span>
                `;

                card.addEventListener('click', () => {
                    const statsModal = document.getElementById('group-stats-modal');
                    if (statsModal) {
                        statsModal.classList.add('hidden');
                        statsModal.classList.remove('flex');
                        document.body.classList.remove('overflow-hidden');
                    }
                    openAnimeDetail(rec.anime.id);
                });

                recList.appendChild(card);
            });
        }
    }
}

// App execution trigger placed at the very end of the file so all let/const declarations are initialized
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApp);
} else {
    startApp();
}
