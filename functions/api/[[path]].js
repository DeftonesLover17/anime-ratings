import syncTools from '../../shared/sync-state.js';
import notificationTools from '../../shared/notifications.js';
import stateIntegrity from '../../shared/state-integrity.js';
import studioMetadata from '../../shared/studio-metadata.js';
import catalogIdentity from '../../shared/catalog-identity.js';
import identity from '../../shared/security/identity.js';
import textSanitizers from '../../shared/security/text-sanitizers.js';
import security from '../../shared/security/policy.js';
import responseTools from '../../shared/security/responses.js';
import sessionTools from '../../backend/cloudflare/sessions.js';
import verificationTools from '../../backend/security/email-verification.js';
import emailStoreTools from '../../backend/cloudflare/email-store.js';
import recoveryTools from '../../backend/security/password-recovery.js';
import recoveryStoreTools from '../../backend/cloudflare/recovery-store.js';
import rateTools from '../../shared/security/rate-limits.js';
import d1RateTools from '../../backend/cloudflare/rate-limit.js';
const { standardStudioName } = studioMetadata;
const { normalizeAnimeIdentity } = catalogIdentity;
const { textValue, escapeHtml, sanitizeColor, sanitizeTextArray } = textSanitizers;
const normalizeUsername = identity.legacyId;
const consumeRateLimit = d1RateTools.createD1RateLimiter();
const { API_LIMITS } = rateTools;
const { mergeClientState, snapshotError } = syncTools;
const { parseStoredState } = stateIntegrity;
// Track initialized D1 bindings as plain membership only — never cache a
// Promise across requests, because Cloudflare Workers forbids cross-request
// Promise resolution (handle_cross_request_promise_resolution).
const storageReady = new WeakSet();
const REQUEST_LIMITS = Symbol('requestRateLimits');
const RECOVERY_DEFER = Symbol('recoveryDelivery');

const PASSWORD_ITERATIONS = 100000;
const PASSWORD_KEY_LENGTH_BITS = 256;
const LEGACY_PASSWORD_RESET_ITERATION_THRESHOLD = 100000;
const MAX_EXTERNAL_IMAGE_URL_LENGTH = 4096;
const MAX_DATA_IMAGE_LENGTH = 14 * 1024 * 1024;
const BACKUP_RETENTION = 20;
const AUTO_BACKUP_INTERVAL_MS = 1000 * 60 * 30;
const DEFAULT_ALLOWED_ORIGIN = 'https://anime-ratings.pages.dev';

const DEFAULT_STATE = {
    friends: [],
    animes: [],
    registeredUsers: [],
    studioLogos: {},
    featuredAnimeId: null,
    activities: []
};

function resolveOrigin(origin) {
    if (!origin || typeof origin !== 'string') return DEFAULT_ALLOWED_ORIGIN;
    const trimmed = origin.trim();
    if (/^https:\/\/([a-z0-9-]+\.)?anime-ratings\.pages\.dev$/i.test(trimmed)) return trimmed;
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)) return trimmed;
    return DEFAULT_ALLOWED_ORIGIN;
}

function corsHeaders(requestOrOrigin = null) {
    const originStr = typeof requestOrOrigin === 'string'
        ? requestOrOrigin
        : requestOrOrigin?.headers?.get('Origin');
    const origin = resolveOrigin(originStr);
    return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'X-Requested-With,content-type,Authorization',
        'Access-Control-Allow-Credentials': 'true',
        'Vary': 'Origin'
    };
}

function json(payload, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(payload), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'strict-origin-when-cross-origin',
            ...corsHeaders(),
            ...extraHeaders
        }
    });
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}


function usernameKey(username) {
    return String(username || '').trim().toLowerCase();
}

function sameUsername(a, b) {
    return usernameKey(a) === usernameKey(b);
}

function findRegisteredUserByIdentifier(state, identifier) {
    return identity.findLoginUser(state, identifier);
}

function hasMeaningfulRating(rating) {
    if (!rating || typeof rating !== 'object') return false;
    const overall = parseFloat(rating.overall);
    const hasOverall = Number.isFinite(overall) && overall > 0;
    const hasEpisodes = rating.episodeRatings &&
        typeof rating.episodeRatings === 'object' &&
        Object.values(rating.episodeRatings).some(score => {
            const value = parseFloat(score);
            return Number.isFinite(value) && value > 0;
        });
    const hasStatus = rating.status && rating.status !== 'Plan to Watch';
    return hasOverall || hasEpisodes || hasStatus;
}

function ratingStrength(rating) {
    if (!rating || typeof rating !== 'object') return 0;
    const episodeCount = rating.episodeRatings && typeof rating.episodeRatings === 'object'
        ? Object.values(rating.episodeRatings).filter(score => {
            const value = parseFloat(score);
            return Number.isFinite(value) && value > 0;
        }).length
        : 0;
    const overall = parseFloat(rating.overall);
    return episodeCount * 3 + (Number.isFinite(overall) && overall > 0 ? 2 : 0) + (rating.status && rating.status !== 'Plan to Watch' ? 1 : 0);
}

function getRatingForProfile(ratings, userId) {
    if (!ratings || typeof ratings !== 'object') return null;
    const normalizedUserId = normalizeUsername(userId);
    if (!normalizedUserId) return null;
    if (ratings[normalizedUserId]) return ratings[normalizedUserId];
    const aliasEntry = Object.entries(ratings).find(([key]) => normalizeUsername(key) === normalizedUserId);
    return aliasEntry ? aliasEntry[1] : null;
}

function animeRecoveryKeys(anime) {
    if (!anime || typeof anime !== 'object') return [];
    const keys = new Set();
    if (anime.id) keys.add(`id:${anime.id}`);

    const title = normalizeAnimeIdentity(anime.title);
    const japaneseTitle = normalizeAnimeIdentity(anime.japaneseTitle);
    if (title) keys.add(`title:${title}`);
    if (japaneseTitle) keys.add(`title:${japaneseTitle}`);

    const joined = `${title} ${japaneseTitle}`.trim();
    if (joined.includes('jujutsu kaisen')) {
        if (anime.id === 'a20_s2' || /\b(2|2nd|segunda|temporada 2)\b/.test(joined)) {
            keys.add('series:jujutsu-kaisen-season-2');
        } else if (anime.id === 'a20' || !joined.includes('shimetsu kaiyuu') && !joined.includes('culling game')) {
            keys.add('series:jujutsu-kaisen-season-1');
        }
    }

    return Array.from(keys);
}

function findLocalRatingForAnime(localAnimes, serverAnime, loggedInId) {
    const targetKeys = new Set(animeRecoveryKeys(serverAnime));
    let bestRating = null;

    (localAnimes || []).forEach(localAnime => {
        if (!localAnime || !localAnime.ratings) return;
        if (!animeRecoveryKeys(localAnime).some(key => targetKeys.has(key))) return;
        const localRating = getRatingForProfile(localAnime.ratings, loggedInId) || localAnime.ratings['1'];
        if (!hasMeaningfulRating(localRating)) return;
        if (!bestRating || ratingStrength(localRating) > ratingStrength(bestRating)) {
            bestRating = localRating;
        }
    });

    return bestRating;
}

function isSafeDataImage(value) {
    if (!/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(value)) return false;
    if (value.length > MAX_DATA_IMAGE_LENGTH) return false;
    const base64 = value.replace(/^data:image\/(png|jpe?g|gif|webp);base64,/i, '');
    return /^[a-z0-9+/=\s]+$/i.test(base64) && base64.replace(/\s+/g, '').length % 4 !== 1;
}

function sanitizeImageUrl(url) {
    const value = textValue(url).trim();
    if (!value) return '';

    if (isSafeDataImage(value)) return value.replace(/\s+/g, '');
    if (value.length > MAX_EXTERNAL_IMAGE_URL_LENGTH) return '';
    if (/^(covers|logos)\/[a-z0-9._/-]+\.(png|jpe?g|webp|gif|svg)$/i.test(value)) return value;
    if (/^https:\/\//i.test(value)) {
        try {
            const parsed = new URL(value);
            if (parsed.protocol !== 'https:') return '';
            return parsed.toString();
        } catch (err) {
            return '';
        }
    }
    return '';
}

function sanitizeAvatar(avatar) {
    const value = textValue(avatar).trim();
    const safeImage = sanitizeImageUrl(value);
    if (safeImage) return safeImage;
    if (!value || /^data:/i.test(value) || /^https?:\/\//i.test(value) || value.length > 16) return '👤';
    return escapeHtml(value, 16);
}


function sanitizeUserRecord(user) {
    if (!user || typeof user !== 'object') return user;
    return {
        ...user,
        username: escapeHtml(user.username || '', 40),
        email: escapeHtml(String(user.email || '').trim(), 254),
        color: sanitizeColor(user.color),
        avatar: sanitizeAvatar(user.avatar),
        banner: security.encodeCssUrl(sanitizeImageUrl(user.banner)),
        favoriteGenres: sanitizeTextArray(user.favoriteGenres),
        favoriteStudios: sanitizeTextArray(user.favoriteStudios),
        favoriteAnimes: sanitizeTextArray(user.favoriteAnimes, 50, 120),
        activeTitle: escapeHtml(user.activeTitle || '', 80),
        memberDesc: user.memberDesc ? escapeHtml(user.memberDesc, 300) : user.memberDesc,
        friends: Array.isArray(user.friends) ? user.friends.slice(0, 500).map(name => escapeHtml(name, 40)).filter(Boolean) : [],
        friendRequests: Array.isArray(user.friendRequests)
            ? user.friendRequests.slice(0, 500).map(req => ({
                ...req,
                from: escapeHtml(req && req.from || '', 40),
                timestamp: escapeHtml(req && req.timestamp || '', 40)
            }))
            : [],
        notifications: sanitizeNotifications(user.notifications)
    };
}

function sanitizeNotifications(notifications) {
    if (!Array.isArray(notifications)) return [];
    return notifications.slice(0, 100).map(notification => ({
        id: escapeHtml(notification && notification.id || '', 120),
        activityId: escapeHtml(notification && notification.activityId || '', 120),
        actorUsername: escapeHtml(notification && notification.actorUsername || '', 80),
        type: escapeHtml(notification && notification.type || 'system', 60),
        title: escapeHtml(notification && notification.title || '', 120),
        message: escapeHtml(notification && notification.message || '', 300),
        from: escapeHtml(notification && notification.from || '', 80),
        animeId: escapeHtml(notification && notification.animeId || '', 120),
        color: sanitizeColor(notification && notification.color),
        avatar: escapeHtml(notification && notification.avatar || 'bell', 120),
        read: Boolean(notification && notification.read),
        timestamp: escapeHtml(notification && notification.timestamp || '', 40)
    })).filter(notification => notification.title);
}

function sanitizeComment(comment) {
    if (!comment || typeof comment !== 'object') return comment;
    return {
        ...comment,
        id: escapeHtml(comment.id || '', 100),
        friendId: escapeHtml(comment.friendId || '', 80),
        friendName: escapeHtml(comment.friendName || '', 80),
        comment: escapeHtml(comment.comment || '', 5000),
        timestamp: escapeHtml(comment.timestamp || '', 40),
        likes: Array.isArray(comment.likes)
            ? comment.likes.slice(0, 200).map(like => normalizeUsername(like) || escapeHtml(like, 80)).filter(Boolean)
            : [],
        replies: Array.isArray(comment.replies)
            ? comment.replies.slice(0, 500).map(reply => ({
                ...reply,
                id: escapeHtml(reply && reply.id || '', 100),
                friendId: escapeHtml(reply && reply.friendId || '', 80),
                friendName: escapeHtml(reply && reply.friendName || '', 80),
                reply: escapeHtml(reply && reply.reply || '', 3000),
                timestamp: escapeHtml(reply && reply.timestamp || '', 40)
            }))
            : []
    };
}

function sanitizeRatings(ratings) {
    if (!ratings || typeof ratings !== 'object') return {};
    const safeRatings = {};
    Object.entries(ratings).slice(0, 1000).forEach(([friendId, rating]) => {
        if (!rating || typeof rating !== 'object') return;
        const safeEpisodeRatings = {};
        if (rating.episodeRatings && typeof rating.episodeRatings === 'object') {
            Object.entries(rating.episodeRatings).slice(0, 1000).forEach(([episode, score]) => {
                const safeEpisode = escapeHtml(episode, 20);
                const numericScore = Number(score);
                safeEpisodeRatings[safeEpisode] = Number.isFinite(numericScore) ? numericScore : 0;
            });
        }
        const safeWatchedEpisodesMap = {};
        if (rating.watchedEpisodesMap && typeof rating.watchedEpisodesMap === 'object') {
            Object.entries(rating.watchedEpisodesMap).slice(0, 1000).forEach(([episode, watched]) => {
                const safeEpisode = escapeHtml(episode, 20);
                safeWatchedEpisodesMap[safeEpisode] = !!watched;
            });
        }
        const safeFriendId = normalizeUsername(friendId) || escapeHtml(friendId, 80);
        const favEpNum = Number(rating.favoriteEpisode);
        const nextRating = {
            ...rating,
            animation: Number.isFinite(Number(rating.animation)) ? Number(rating.animation) : 0,
            story: Number.isFinite(Number(rating.story)) ? Number(rating.story) : 0,
            sound: Number.isFinite(Number(rating.sound)) ? Number(rating.sound) : 0,
            overall: rating.overall === '-' ? '-' : (Number.isFinite(Number(rating.overall)) ? Number(rating.overall) : 0),
            status: escapeHtml(rating.status || 'Plan to Watch', 80),
            episodesWatched: Number.isFinite(Number(rating.episodesWatched)) ? Number(rating.episodesWatched) : 0,
            updatedAt: escapeHtml(rating.updatedAt || '', 40),
            favoriteEpisode: Number.isSafeInteger(favEpNum) && favEpNum > 0 ? favEpNum : null,
            episodeRatings: safeEpisodeRatings,
            watchedEpisodesMap: safeWatchedEpisodesMap
        };
        safeRatings[safeFriendId] = ratingStrength(safeRatings[safeFriendId]) >= ratingStrength(nextRating)
            ? { ...nextRating, ...safeRatings[safeFriendId] }
            : { ...safeRatings[safeFriendId], ...nextRating };
    });
    return safeRatings;
}


function sanitizeAnimeRecord(anime) {
    if (!anime || typeof anime !== 'object') return anime;
    return {
        ...anime,
        id: escapeHtml(anime.id || '', 120),
        title: escapeHtml(anime.title || '', 180),
        japaneseTitle: escapeHtml(anime.japaneseTitle || '', 180),
        synopsis: escapeHtml(anime.synopsis || '', 5000),
        coverUrl: sanitizeImageUrl(anime.coverUrl) || '',
        logoUrl: sanitizeImageUrl(anime.logoUrl) || '',
        logoDisabled: anime.logoDisabled === true,
        studioLogoUrl: sanitizeImageUrl(anime.studioLogoUrl) || '',
        genres: sanitizeTextArray(anime.genres, 20, 80),
        studio: escapeHtml(standardStudioName(studioMetadata.studioForAnime(anime)), 120),
        status: escapeHtml(anime.status || '', 80),
        season: escapeHtml(anime.season || '', 80),
        episodes: escapeHtml(anime.episodes || '', 40),
        ratings: sanitizeRatings(anime.ratings),
        comments: Array.isArray(anime.comments) ? anime.comments.map(sanitizeComment).filter(Boolean) : []
    };
}

function sanitizeStudioLogos(studioLogos) {
    if (!studioLogos || typeof studioLogos !== 'object' || Array.isArray(studioLogos)) return {};
    const safeLogos = {};
    Object.entries(studioLogos).slice(0, 500).forEach(([studioName, logoUrl]) => {
        const safeName = escapeHtml(studioName, 120);
        const safeLogo = sanitizeImageUrl(logoUrl);
        if (safeName && safeLogo) safeLogos[safeName] = safeLogo;
    });
    return safeLogos;
}

function sanitizeStateForStorage(state) {
    const safeState = state && typeof state === 'object' ? state : DEFAULT_STATE;
    return {
        ...safeState,
        friends: Array.isArray(safeState.friends) ? safeState.friends.slice(0, 500).map(friend => ({
            ...friend,
            name: escapeHtml(friend && friend.name || '', 80),
            avatar: sanitizeAvatar(friend && friend.avatar),
            color: sanitizeColor(friend && friend.color)
        })) : [],
        animes: Array.isArray(safeState.animes) ? safeState.animes.map(sanitizeAnimeRecord).filter(Boolean) : [],
        studioLogos: sanitizeStudioLogos(safeState.studioLogos),
        registeredUsers: Array.isArray(safeState.registeredUsers) ? safeState.registeredUsers.map(sanitizeUserRecord).filter(Boolean) : [],
        activities: Array.isArray(safeState.activities) ? safeState.activities.slice(0, 100).map(activity => ({
            ...activity,
            id: escapeHtml(activity && activity.id || '', 120),
            username: escapeHtml(activity && activity.username || '', 80),
            userColor: sanitizeColor(activity && activity.userColor),
            userAvatar: (activity && activity.userAvatar && activity.userAvatar.startsWith('data:')) ? '👤' : sanitizeAvatar(activity && activity.userAvatar),
            type: escapeHtml(activity && activity.type || '', 60),
            animeId: escapeHtml(activity && activity.animeId || '', 120),
            animeTitle: escapeHtml(activity && activity.animeTitle || '', 180),
            details: escapeHtml(activity && activity.details || '', 300),
            timestamp: escapeHtml(activity && activity.timestamp || '', 40)
        })) : [],
        featuredAnimeId: safeState.featuredAnimeId ? escapeHtml(safeState.featuredAnimeId, 120) : null
    };
}

function sanitizeUser(user, viewerUsername = '') {
    return responseTools.browserUserResponse(user, viewerUsername);
}

function sanitizeAdminUserSummary(user) {
    if (!user || typeof user !== 'object') return null;
    const rawAvatar = String(user.avatar || '');
    return {
        username: escapeHtml(user.username || '', 40),
        email: escapeHtml(String(user.email || '').trim(), 254),
        color: sanitizeColor(user.color),
        avatar: rawAvatar.startsWith('data:') ? '\uD83D\uDC64' : sanitizeAvatar(rawAvatar),
        friends: Array.isArray(user.friends)
            ? user.friends.slice(0, 500).map(name => escapeHtml(name, 40)).filter(Boolean)
            : [],
        isVirtual: Boolean(user.isVirtual)
    };
}

function sanitizeState(state, viewerUsername = '') {
    return responseTools.stateResponse(sanitizeStateForStorage(state), viewerUsername);
}

function sanitizeRegisteredUsersOnly(state, viewerUsername = '') {
    const users = Array.isArray(state && state.registeredUsers) ? state.registeredUsers : [];
    return users
        .map(sanitizeUserRecord)
        .filter(Boolean)
        .map(user => sanitizeUser(user, viewerUsername));
}

function base64ToBytes(base64) {
    const binary = atob(String(base64 || ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

function bytesToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.slice(i, i + chunkSize));
    }
    return btoa(binary);
}

function randomBase64(byteLength) {
    const bytes = new Uint8Array(byteLength);
    crypto.getRandomValues(bytes);
    return bytesToBase64(bytes);
}

function randomToken() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function createTemporaryPassword() {
    return `Ani${randomToken().replace(/[^a-zA-Z0-9]/g, '').slice(0, 22)}7`;
}

async function hashPassword(password, salt = randomBase64(16), iterations = PASSWORD_ITERATIONS, saltEncoding = 'base64') {
    const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(String(password || '')),
        'PBKDF2',
        false,
        ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: saltEncoding === 'utf8' ? new TextEncoder().encode(salt) : base64ToBytes(salt), iterations, hash: 'SHA-256' },
        key,
        PASSWORD_KEY_LENGTH_BITS
    );
    return {
        passwordHash: bytesToBase64(new Uint8Array(bits)),
        passwordSalt: salt,
        passwordIterations: iterations,
        passwordDigest: 'pbkdf2-sha256',
        passwordSaltEncoding: saltEncoding
    };
}

function timingSafeEqual(a, b) {
    const aText = String(a || '');
    const bText = String(b || '');
    if (aText.length !== bText.length) return false;
    let mismatch = 0;
    for (let i = 0; i < aText.length; i++) mismatch |= aText.charCodeAt(i) ^ bText.charCodeAt(i);
    return mismatch === 0;
}

async function verifyPassword(user, password) {
    if (!user || !password) return false;
    if (user.passwordHash && user.passwordSalt) {
        const iterations = Number(user.passwordIterations) || PASSWORD_ITERATIONS;
        if (!Number.isInteger(iterations) || iterations < 1 || iterations > LEGACY_PASSWORD_RESET_ITERATION_THRESHOLD) return false;
        const encodings = user.passwordSaltEncoding ? [user.passwordSaltEncoding] : ['base64', 'utf8'];
        try {
            for (const encoding of encodings) {
                if (!['base64', 'utf8'].includes(encoding)) return false;
                const candidate = await hashPassword(password, user.passwordSalt, iterations, encoding);
                if (timingSafeEqual(candidate.passwordHash, user.passwordHash)) return true;
            }
        } catch { return false; }
        return false;
    }
    return typeof user.password === 'string' && user.password === password;
}

function passwordRequiresReset(user) {
    if (!user) return false;
    return Boolean(user.passwordResetRequired || hasUnsupportedLegacyPassword(user));
}

function hasUnsupportedLegacyPassword(user) {
    if (!user) return false;
    const iterations = Number(user.passwordIterations) || 0;
    return iterations > LEGACY_PASSWORD_RESET_ITERATION_THRESHOLD;
}

function passwordPolicyError(password) {
    return security.passwordPolicyError(password);
}

async function setPassword(user, password) {
    Object.assign(user, await hashPassword(password));
    user.credentialVersion = (Number(user.credentialVersion) || 0) + 1;
    user.passwordResetRequired = false;
    delete user.password;
}

function findRegisteredUser(state, username) {
    return (state.registeredUsers || []).find(user => user && user.username && sameUsername(user.username, username));
}

function hasFriend(user, friendName) {
    return Array.isArray(user && user.friends) && user.friends.some(name => sameUsername(name, friendName));
}

function addFriend(user, friendUser) {
    if (!user || !friendUser || !friendUser.username || sameUsername(user.username, friendUser.username)) return;
    if (!Array.isArray(user.friends)) user.friends = [];
    if (!hasFriend(user, friendUser.username)) user.friends.push(friendUser.username);
}

function removeFriendRequestsBetween(user, otherUser) {
    if (!user || !otherUser) return;
    if (Array.isArray(user.friendRequests)) {
        user.friendRequests = user.friendRequests.filter(req => req && !sameUsername(req.from, otherUser.username));
    }
    if (Array.isArray(otherUser.friendRequests)) {
        otherUser.friendRequests = otherUser.friendRequests.filter(req => req && !sameUsername(req.from, user.username));
    }
}

function ensureMutualFriendship(user, otherUser) {
    addFriend(user, otherUser);
    addFriend(otherUser, user);
    removeFriendRequestsBetween(user, otherUser);
}

function removeFriendship(user, otherUser) {
    if (!user || !otherUser) return;
    if (Array.isArray(user.friends)) {
        user.friends = user.friends.filter(friend => !sameUsername(friend, otherUser.username));
    }
    if (Array.isArray(otherUser.friends)) {
        otherUser.friends = otherUser.friends.filter(friend => !sameUsername(friend, user.username));
    }
}

function normalizeSocialGraph(state) {
    const users = Array.isArray(state && state.registeredUsers) ? state.registeredUsers : [];
    users.forEach(user => {
        if (!user || !user.username) return;
        const seenFriends = new Set();
        user.friends = Array.isArray(user.friends)
            ? user.friends
                .map(friendName => findRegisteredUser(state, friendName))
                .filter(friendUser => friendUser && !sameUsername(friendUser.username, user.username))
                .filter(friendUser => {
                    const key = usernameKey(friendUser.username);
                    if (seenFriends.has(key)) return false;
                    seenFriends.add(key);
                    return true;
                })
                .map(friendUser => friendUser.username)
            : [];
    });

    users.forEach(user => {
        if (!user || !user.username) return;
        const seenRequests = new Set();
        user.friendRequests = Array.isArray(user.friendRequests)
            ? user.friendRequests
                .filter(req => req && req.from)
                .map(req => {
                    const fromUser = findRegisteredUser(state, req.from);
                    return fromUser ? { ...req, from: fromUser.username } : null;
                })
                .filter(req => req && !sameUsername(req.from, user.username))
                .filter(req => {
                    const fromUser = findRegisteredUser(state, req.from);
                    return fromUser && !(hasFriend(user, fromUser.username) && hasFriend(fromUser, user.username));
                })
                .filter(req => {
                    const key = usernameKey(req.from);
                    if (seenRequests.has(key)) return false;
                    seenRequests.add(key);
                    return true;
                })
            : [];
    });

    return state;
}

function pushUserNotification(user, notification) {
    if (!user || !notification || !notification.title) return;
    if (!Array.isArray(user.notifications)) user.notifications = [];
    const timestamp = notification.timestamp || new Date().toISOString();
    if (user.notifications.some(item => item && notificationTools.sameNotification(item, { ...notification, timestamp }))) return;
    user.notifications.unshift({
        id: `srv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: notification.type || 'system',
        title: notification.title,
        message: notification.message || '',
        from: notification.from || '',
        animeId: notification.animeId || '',
        avatar: notification.avatar || 'bell',
        color: notification.color || user.color || '#FF4500',
        read: false,
        timestamp,
        activityId: notification.activityId || '',
        actorUsername: notification.actorUsername || ''
    });
    user.notifications = user.notifications.slice(0, 100);
}

function notifyFriendsOfActivity(state, authorUser, activity) {
    if (!state || !authorUser || !activity) return;
    for (const friend of state.registeredUsers || []) {
        if (notificationTools.areFriends(friend, authorUser)) {
            pushUserNotification(friend, notificationTools.activityNotification(activity));
        }
    }
}

function isAdminUser(user, env, state) {
    return identity.isAdmin(user, env, state);
}

function buildCatalogAnime(input, existingAnime = null) {
    const source = input && typeof input === 'object' ? input : {};
    const existing = existingAnime && typeof existingAnime === 'object' ? existingAnime : {};
    return sanitizeAnimeRecord({
        ...existing,
        id: existing.id || `a_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        title: source.title,
        japaneseTitle: source.japaneseTitle || 'N/A',
        synopsis: source.synopsis || 'Sem sinopse disponivel.',
        coverUrl: source.coverUrl || '',
        logoUrl: source.logoUrl === undefined ? existing.logoUrl || '' : source.logoUrl,
        logoDisabled: source.logoDisabled ?? existing.logoDisabled ?? false,
        studioLogoUrl: source.studioLogoUrl || '',
        genres: Array.isArray(source.genres) ? source.genres : [],
        studio: source.studio || 'Desconhecido',
        season: source.season || 'Outras',
        episodes: source.episodes || 'Desconhecido',
        ratings: existing.ratings || {},
        comments: existing.comments || []
    });
}

function getDb(env) {
    if (!env.ANIVOID_DB) throw new Error('missing_d1_binding');
    return env.ANIVOID_DB;
}

async function ensureStorage(env) {
    const db = getDb(env);
    if (storageReady.has(db)) return;
    await initializeStorage(env);
    storageReady.add(db);
}

async function initializeStorage(env) {
    const db = getDb(env);
    const statements = [
        db.prepare('CREATE TABLE IF NOT EXISTS app_state (id TEXT PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)'),
        db.prepare('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, username TEXT NOT NULL, expires_at INTEGER NOT NULL)'),
        ...sessionStore.schemaStatements.map(sql => db.prepare(sql)),
        ...emailStore.schemaStatements.map(sql => db.prepare(sql)),
        ...recoveryStore.schemaStatements.map(sql => db.prepare(sql)),
        db.prepare('CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)'),
        db.prepare('CREATE TABLE IF NOT EXISTS state_backups (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, reason TEXT NOT NULL, state TEXT NOT NULL)'),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at)'),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits (reset_at)'),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_state_backups_created_at ON state_backups (created_at)'),
        db.prepare(
            "INSERT INTO app_state (id, state, updated_at) VALUES ('main', ?1, CURRENT_TIMESTAMP) ON CONFLICT(id) DO NOTHING"
        ).bind(JSON.stringify(sanitizeStateForStorage(clone(DEFAULT_STATE))))
    ];
    if (typeof db.batch === 'function') {
        await db.batch(statements);
        return;
    }
    for (const statement of statements) {
        await statement.run();
    }
}

async function pruneBackups(env) {
    await getDb(env).prepare(
        'DELETE FROM state_backups WHERE id NOT IN (SELECT id FROM state_backups ORDER BY id DESC LIMIT ?1)'
    ).bind(BACKUP_RETENTION).run();
}

async function createStateBackup(env, stateText, reason = 'manual') {
    if (!stateText) return null;
    const safeReason = escapeHtml(reason || 'manual', 80);
    await getDb(env).prepare(
        'INSERT INTO state_backups (reason, state) VALUES (?1, ?2)'
    ).bind(safeReason, stateText).run();
    await pruneBackups(env);
    return true;
}

async function maybeCreateAutomaticBackup(env, reason = 'auto') {
    try {
        const db = getDb(env);
        const last = await db.prepare("SELECT created_at FROM state_backups WHERE reason = 'auto' ORDER BY id DESC LIMIT 1").first();
        if (last && last.created_at) {
            const age = Date.now() - new Date(last.created_at).getTime();
            if (Number.isFinite(age) && age < AUTO_BACKUP_INTERVAL_MS) return false;
        }
        const row = await db.prepare('SELECT state FROM app_state WHERE id = ?1').bind('main').first();
        if (!row || !row.state) return false;
        await createStateBackup(env, row.state, reason);
        return true;
    } catch (err) {
        return false;
    }
}

async function readState(env) {
    await ensureStorage(env);
    const row = await getDb(env).prepare('SELECT state FROM app_state WHERE id = ?1').bind('main').first();
    if (!row || !row.state) throw new Error('missing_state');
    const state = parseStoredState(row.state);
    state.revision = Number(state.revision) || 0;
    return state;
}

async function writeState(env, state) {
    await ensureStorage(env);
    const revision = Number(state.revision) || 0;
    normalizeSocialGraph(state);
    identity.assignAccountIds(state, () => crypto.randomUUID());
    await maybeCreateAutomaticBackup(env, 'auto');
    const safeState = sanitizeStateForStorage(state);
    safeState.revision = revision + 1;
    const result = await getDb(env).prepare(
        "UPDATE app_state SET state = ?1, updated_at = CURRENT_TIMESTAMP WHERE id = 'main' AND COALESCE(json_extract(state, '$.revision'), 0) = ?2"
    ).bind(JSON.stringify(safeState), revision).run();
    if (result.meta.changes !== 1) {
        const error = new Error('state_conflict');
        error.code = 'STATE_CONFLICT';
        throw error;
    }
    state.revision = safeState.revision;
    return safeState;
}

const sessionStore = sessionTools.createD1Sessions({ crypto, getDb, ensureStorage, randomToken });
const emailStore = emailStoreTools.createD1EmailStore({ getDb, ensureStorage });
const emailVerification = verificationTools.createEmailVerification({ crypto, store: emailStore });
const recoveryStore = recoveryStoreTools.createD1RecoveryStore({ getDb, ensureStorage });
const passwordRecovery = recoveryTools.createPasswordRecovery({ crypto, store: recoveryStore });
const createSession = (env, user) => sessionStore.create(env, user);
const getAuthenticatedUser = (request, env, state) => sessionStore.authenticate(request, env, state);

async function requireAuthenticatedUser(request, env, state) {
    const user = await getAuthenticatedUser(request, env, state);
    if (!user) return { response: json({ error: 'Sessão inválida ou expirada. Faça login novamente.' }, 401) };
    if (request.method === 'POST') {
        const limit = API_LIMITS.account;
        const response = await enforceRateLimit(request, env, 'account', limit.max, limit.windowMs, user.accountId || user.username);
        if (response) return { response };
    }
    return { user };
}

function clientRateLimitKey(request, bucket, discriminator = '') {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const safeDiscriminator = normalizeUsername(discriminator).slice(0, 80);
    return ((bucket === 'account' || bucket === 'recovery-account') ? [bucket, safeDiscriminator] : [bucket, ip, safeDiscriminator]).filter(Boolean).join(':');
}

async function enforceRateLimit(request, env, bucket, maxAttempts, windowMs, discriminator = '') {
    const key = clientRateLimitKey(request, bucket, discriminator);
    if (env[REQUEST_LIMITS]?.has(key)) return null;
    const response = await enforceRateLimitOnce(request, env, bucket, maxAttempts, windowMs, discriminator);
    if (!response) env[REQUEST_LIMITS]?.add(key);
    return response;
}

async function enforceRateLimitOnce(request, env, bucket, maxAttempts, windowMs, discriminator = '') {
    await ensureStorage(env);
    const retryAfter = await consumeRateLimit(getDb(env), clientRateLimitKey(request, bucket, discriminator), maxAttempts, windowMs);
    if (retryAfter) return json(
        { error: 'Muitas requisições. Aguarde e tente novamente.', code: 'RATE_LIMITED' },
        429, { 'Retry-After': String(retryAfter) }
    );
    return null;
}

function isBogusAnime(anime) {
    if (!anime || !anime.id) return true;
    const id = String(anime.id);
    const bogusIds = new Set(['steins-gate', 'sample-anime', 'sample-anime-test', 'sample-anime-special-sync']);
    return bogusIds.has(id) || id.includes('debug') || id.startsWith('sample-anime') || id.includes('-test-') || id.startsWith('test-');
}

function createActivity(authorUser, type, anime, details) {
    return {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
        username: authorUser.username,
        userColor: authorUser.color || '#FF4500',
        userAvatar: authorUser.avatar || '👤',
        type,
        animeId: anime.id,
        animeTitle: anime.title || 'Anime',
        details,
        timestamp: new Date().toISOString()
    };
}

function compactActivities(activities, limit = 80) {
    const seenIds = new Set();
    const seenEvents = new Set();
    return (Array.isArray(activities) ? activities : [])
        .filter(activity => activity && activity.id && activity.username && activity.animeId && activity.details)
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        .filter(activity => {
            if (seenIds.has(activity.id)) return false;
            seenIds.add(activity.id);
            const minuteBucket = Math.floor(new Date(activity.timestamp).getTime() / 60000);
            const eventKey = [activity.username, activity.type, activity.animeId, activity.details, minuteBucket].join('|');
            if (seenEvents.has(eventKey)) return false;
            seenEvents.add(eventKey);
            return true;
        })
        .slice(0, limit);
}

function mergeStates(localState, serverState, loggedInUser, canEditCatalog = false, baseState) {
    const nextState = mergeClientState(localState, baseState, serverState, loggedInUser, canEditCatalog);
    const author = findRegisteredUser(nextState, loggedInUser);
    const id = normalizeUsername(loggedInUser);
    const push = (type, anime, details) => {
        const activity = createActivity(author, type, anime, details);
        nextState.activities.push(activity);
        notifyFriendsOfActivity(nextState, author, activity);
    };
    for (const anime of nextState.animes) {
        const previous = serverState.animes.find(item => item.id === anime.id);
        const before = previous?.ratings?.[id] || {};
        const after = anime.ratings?.[id] || {};
        if (after.status && before.status !== after.status) {
            const phrases = { Watching: 'comecou a assistir', Completed: 'concluiu a obra', 'On Hold': 'colocou em espera', Dropped: 'abandonou a obra', 'Plan to Watch': 'adicionou a lista' };
            push('status', anime, phrases[after.status] || 'atualizou o status');
        }
        const beforeEp = before.episodeRatings && typeof before.episodeRatings === 'object' ? before.episodeRatings : {};
        const afterEp = after.episodeRatings && typeof after.episodeRatings === 'object' ? after.episodeRatings : {};
        const changedEpEntries = Object.entries(afterEp).filter(([ep, val]) => {
            const nextScore = Number(val);
            const prevScore = Number(beforeEp[ep]);
            return Number.isFinite(nextScore) && nextScore > 0 && prevScore !== nextScore;
        });
        if (changedEpEntries.length > 0 && changedEpEntries.length <= 3 && (Number(anime.episodes) || 0) !== 1) {
            for (const [ep, val] of changedEpEntries) {
                const formatted = String(Number(val)).replace('.', ',');
                push('rating', anime, `deu nota ${formatted} no episódio ${ep}`);
            }
        } else if (after.overall > 0 && String(before.overall) !== String(after.overall)) {
            push('rating', anime, 'avaliou com nota ' + String(after.overall).replace('.', ','));
        }
        if (Number(after.favoriteEpisode) > 0 && Number(before.favoriteEpisode || 0) !== Number(after.favoriteEpisode)) {
            push('rating', anime, `elegeu o episódio ${Number(after.favoriteEpisode)} como melhor episódio`);
        }
        if (Number(after.episodesWatched) > Number(before.episodesWatched || 0) && Number(after.episodesWatched) !== Number(anime.episodes)) push('progress', anime, 'assistiu ao episodio ' + after.episodesWatched);
        for (const comment of anime.comments || []) {
            const prior = (previous?.comments || []).find(item => item.id === comment.id);
            if (normalizeUsername(comment.friendId) === id && (!prior || prior.comment !== comment.comment)) push(prior ? 'comment_edit' : 'comment_add', anime, prior ? 'editou uma critica' : 'escreveu uma critica');
            if ((comment.replies || []).some(reply => normalizeUsername(reply.friendId) === id && !(prior?.replies || []).some(item => item.id === reply.id))) push('reply_add', anime, 'respondeu uma critica');
        }
        if ((previous?.comments || []).some(comment => normalizeUsername(comment.friendId) === id && !(anime.comments || []).some(item => item.id === comment.id))) push('comment_delete', anime, 'removeu uma critica');
    }
    nextState.activities = compactActivities(nextState.activities, 80);
    return normalizeSocialGraph(nextState);
}

async function parseJsonBody(request) {
    return security.readJson(request);
}

async function handleLogin(request, env) {
    const body = await parseJsonBody(request);
    const identifier = body && (body.identifier || body.email);
    if (!body || typeof identifier !== 'string' || identifier.length > 254 || typeof body.password !== 'string' || !body.password || body.password.length > 256) return json({ error: 'E-mail ou usuario e senha sao obrigatorios.' }, 400);
    const ipLimited = await enforceRateLimit(request, env, 'login-ip', 24, 10 * 60 * 1000);
    if (ipLimited) return ipLimited;
    const limited = await enforceRateLimit(request, env, 'login', 8, 1000 * 60 * 10, identifier);
    if (limited) return limited;
    const state = await readState(env);
    const user = findRegisteredUserByIdentifier(state, identifier);

    if (!user) {
        return json({ error: 'E-mail ou senha incorretos.' }, 401);
    }

    if (hasUnsupportedLegacyPassword(user)) {
        return json({
            error: 'Esta conta usa uma credencial legada que precisa de reset administrativo antes do login.',
            code: 'LEGACY_PASSWORD_RESET_ADMIN_REQUIRED'
        }, 426);
    }

    if (user.passwordResetRequired) {
        if (!(await verifyPassword(user, body.password))) {
            return json({ error: 'E-mail ou senha incorretos.' }, 401);
        }
        return json({ error: 'Sua conta exige uma redefinição de segurança. Insira uma nova senha forte na tela de redefinição.', code: 'PASSWORD_RESET_REQUIRED' }, 426);
    }

    if (!(await verifyPassword(user, body.password))) {
        return json({ error: 'E-mail ou senha incorretos.' }, 401);
    }

    const needsMigration = !user.accountId || Boolean(user.password);
    if (user.password) await setPassword(user, body.password);
    if (needsMigration) await writeState(env, state);
    const token = await createSession(env, user);
    const cookie = security.sessionCookie(token);
    return json({
        success: true,
        user: sanitizeUser(user, user.username),
        state: sanitizeState(state, user.username)
    }, 200, { 'Set-Cookie': cookie });
}

async function handleLoginChallenge(request, env) {
    const limited = await enforceRateLimit(request, env, 'login-challenge', 4, 1000 * 60 * 10);
    if (limited) return limited;
    return json({ error: 'Fluxo de desafio de senha desativado. Atualize a pagina e tente novamente.' }, 410);
}

async function handleRegister(request, env) {
    const newUser = await parseJsonBody(request);
    if (!newUser || !newUser.username || !newUser.email || !newUser.password) {
        return json({ error: 'username, email and password required' }, 400);
    }
    const passwordError = passwordPolicyError(newUser.password);
    if (passwordError) return json({ error: passwordError }, 400);
    const limited = await enforceRateLimit(request, env, 'register', 5, 1000 * 60 * 30);
    if (limited) return limited;
    const state = await readState(env);
    if (!Array.isArray(state.registeredUsers)) state.registeredUsers = [];
    const registrationError = identity.registrationError(state, newUser, env);
    if (registrationError) return json({ error: registrationError }, 409);

    const nextMemberNumber = state.registeredUsers.filter(user => user.memberNumber).length + 1;
    const userToAdd = {
        accountId: crypto.randomUUID(),
        username: newUser.username,
        email: identity.emailKey(newUser.email),
        color: newUser.color || '#FF4500',
        avatar: newUser.avatar || '👤',
        emailVerified: false,
        friends: [],
        friendRequests: [],
        favoriteGenres: newUser.favoriteGenres || [],
        favoriteStudios: newUser.favoriteStudios || [],
        favoriteAnimes: newUser.favoriteAnimes || [],
        activeTitle: newUser.activeTitle || '',
        memberNumber: nextMemberNumber,
        memberDesc: `Você é o ${nextMemberNumber}º membro a fazer parte do AniVoid. Bem-vindo a esta comunidade.`,
        notifications: [],
        isVirtual: false
    };
    pushUserNotification(userToAdd, {
        type: 'welcome',
        title: 'Bem-vindo ao AniVoid',
        message: 'Sua conta foi criada. Agora suas notas e perfil ficam sincronizados.',
        color: userToAdd.color,
        avatar: userToAdd.avatar
    });
    await setPassword(userToAdd, newUser.password);
    state.registeredUsers.push(userToAdd);
    await writeState(env, state);
    const token = await createSession(env, userToAdd);
    const cookie = security.sessionCookie(token);
    return json({ success: true, user: sanitizeUser(userToAdd, userToAdd.username), state: sanitizeState(state, userToAdd.username) }, 200, { 'Set-Cookie': cookie });
}

async function handlePatchUser(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !identity.validUsernameReference(body.username) || !body.fields) return json({ error: 'Missing username or fields' }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!sameUsername(auth.user.username, body.username) && !isAdminUser(auth.user, env, state)) return json({ error: 'Você só pode alterar o próprio perfil.' }, 403);
    const index = state.registeredUsers.findIndex(user => user && user.username && sameUsername(user.username, body.username));
    if (index < 0) return json({ error: 'User not found' }, 404);
    const safeFields = security.profilePatch(state.registeredUsers[index], body.fields, state.registeredUsers);
    if (Object.hasOwn(safeFields, 'email')) {
        const limited = await enforceRateLimit(request, env, 'email-change', 5, 30 * 60 * 1000, auth.user.username);
        if (limited) return limited;
    }
    const changesPassword = Object.hasOwn(body, 'newPassword');
    if (changesPassword) {
        const limited = await enforceRateLimit(request, env, 'password-change', 5, 30 * 60 * 1000, auth.user.username);
        if (limited) return limited;
        const error = security.passwordChangeError(body.currentPassword, body.newPassword);
        if (error) return json({ error, code: 'INVALID_PASSWORD' }, 400);
    }
    const credentialsChanged = changesPassword || Object.hasOwn(safeFields, 'email');
    if (credentialsChanged && (!sameUsername(auth.user.username, body.username)
        || !(await verifyPassword(auth.user, body.currentPassword)))) return json({ error: 'Senha atual incorreta. Confira e tente novamente.', code: 'REAUTH_REQUIRED' }, 403);
    if (changesPassword) await setPassword(state.registeredUsers[index], body.newPassword);
    Object.assign(state.registeredUsers[index], safeFields);
    Object.keys(safeFields).forEach(field => {
        if (safeFields[field] === null) delete state.registeredUsers[index][field];
    });
    await writeState(env, state);
    let cookieHeaders = {};
    if (credentialsChanged) {
        await sessionStore.revokeUser(env, auth.user.username);
        cookieHeaders = { 'Set-Cookie': security.sessionCookie(await createSession(env, state.registeredUsers[index])) };
    }
    return json({ success: true, credentialsChanged, user: sanitizeUser(state.registeredUsers[index], auth.user.username), registeredUsers: sanitizeState(state, auth.user.username).registeredUsers }, 200, cookieHeaders);
}

async function handleSyncState(request, env) {
    const body = await parseJsonBody(request);
    if (!body) return json({ error: 'Invalid JSON body' }, 400);
    if (!body.baseState || !Array.isArray(body.baseState.animes)) return json({ error: 'Atualize a pagina antes de sincronizar.', code: 'CLIENT_UPDATE_REQUIRED' }, 409);
    const localState = body.localState || body;
    const snapshotProblem = snapshotError(body.baseState) || snapshotError(localState);
    if (snapshotProblem) return json({ error: snapshotProblem }, 400);
    const serverState = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, serverState);
    if (auth.response) return auth.response;
    if (body.viewerUsername !== undefined && body.viewerUsername !== auth.user.username) {
        return json({ error: 'A conta desta aba mudou. Atualize a página antes de salvar.', code: 'SESSION_CHANGED' }, 409);
    }
    const nextState = mergeStates(localState, serverState, auth.user.username, isAdminUser(auth.user, env, serverState), body.baseState);
    await writeState(env, nextState);
    return json(sanitizeState(nextState, auth.user.username));
}

async function handleAdminUpsertAnime(request, env) {
    const body = await parseJsonBody(request);
    const input = body && body.anime;
    const inputError = security.catalogAnimeError(input);
    if (inputError) return json({ error: inputError }, 400);

    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;

    const requestedId = typeof input.id === 'string' ? input.id.trim() : '';
    if (requestedId && !isAdminUser(auth.user, env, state)) return json({ error: 'Apenas o administrador pode editar obras do catalogo.' }, 403);
    const existingIndex = requestedId
        ? state.animes.findIndex(anime => anime && anime.id === requestedId)
        : -1;
    if (requestedId && existingIndex < 0) return json({ error: 'Anime nao encontrado.' }, 404);

    const existingAnime = existingIndex >= 0 ? state.animes[existingIndex] : null;
    const anime = buildCatalogAnime(input, existingAnime);
    if (!anime.title) return json({ error: 'Titulo do anime e obrigatorio.' }, 400);

    if (!existingAnime) {
        const duplicate = state.animes.some(item =>
            item && normalizeAnimeIdentity(item.title) === normalizeAnimeIdentity(anime.title)
        );
        if (duplicate) return json({ error: 'Este anime ja existe no catalogo.' }, 409);
        state.animes.push(anime);
    } else {
        state.animes[existingIndex] = anime;
    }

    if (anime.studio && anime.studioLogoUrl && anime.studio.toLowerCase() !== 'desconhecido') {
        state.studioLogos = {
            ...(state.studioLogos && typeof state.studioLogos === 'object' ? state.studioLogos : {}),
            [anime.studio]: anime.studioLogoUrl
        };
    }

    const activity = createActivity(
        auth.user,
        existingAnime ? 'catalog_edit' : 'catalog',
        anime,
        existingAnime ? 'atualizou os dados desta obra' : 'adicionou esta obra ao catalogo'
    );
    state.activities = compactActivities([activity, ...(state.activities || [])], 80);
    notifyFriendsOfActivity(state, auth.user, activity);

    const savedState = await writeState(env, state);
    return json({
        success: true,
        anime: responseTools.animeResponse(savedState.animes.find(item => item.id === anime.id)),
        activities: (savedState.activities || []).map(responseTools.activityResponse)
    });
}

async function handleAdminDeleteAnime(request, env) {
    const body = await parseJsonBody(request);
    const animeId = typeof body?.animeId === 'string' ? body.animeId.trim() : '';
    if (!animeId) return json({ error: 'Anime obrigatorio.' }, 400);

    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!isAdminUser(auth.user, env, state)) return json({ error: 'Apenas o administrador pode excluir animes.' }, 403);

    const animeIndex = state.animes.findIndex(anime => anime && anime.id === animeId);
    if (animeIndex < 0) return json({ error: 'Anime nao encontrado.' }, 404);

    await createStateBackup(
        env,
        JSON.stringify(sanitizeStateForStorage(state)),
        `before-delete-anime:${animeId}`
    );

    state.animes.splice(animeIndex, 1);
    if (state.featuredAnimeId === animeId) state.featuredAnimeId = null;
    (state.registeredUsers || []).forEach(user => {
        if (user && user.featuredAnimeId === animeId) user.featuredAnimeId = null;
    });
    state.activities = (state.activities || []).filter(activity => activity && activity.animeId !== animeId);

    const savedState = await writeState(env, state);
    return json({
        success: true,
        deletedAnimeId: animeId,
        registeredUsers: sanitizeState(savedState, auth.user.username).registeredUsers,
        activities: (savedState.activities || []).map(responseTools.activityResponse)
    });
}

async function handleFriendRequest(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !identity.validUsernameReference(body.to)) return json({ error: 'Missing target username' }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    const fromUser = findRegisteredUser(state, auth.user.username);
    const toUser = findRegisteredUser(state, body.to);
    if (!fromUser || !toUser) return json({ error: 'Usuário não encontrado' }, 404);
    if (sameUsername(fromUser.username, toUser.username)) return json({ error: 'Não é possível adicionar a si mesmo' }, 400);

    const fromHasTarget = hasFriend(fromUser, toUser.username);
    const targetHasFrom = hasFriend(toUser, fromUser.username);
    if (fromHasTarget && targetHasFrom) {
        await writeState(env, state);
        return json({ success: true, alreadyFriends: true, registeredUsers: sanitizeState(state, auth.user.username).registeredUsers });
    }
    if (fromHasTarget || targetHasFrom) {
        removeFriendship(fromUser, toUser);
    }

    if (Array.isArray(fromUser.friendRequests) && fromUser.friendRequests.some(req => req && sameUsername(req.from, toUser.username))) {
        ensureMutualFriendship(fromUser, toUser);
        pushUserNotification(toUser, {
            type: 'friend_accept',
            title: 'Convite aceito',
            message: `${fromUser.username} aceitou seu convite de amizade.`,
            color: fromUser.color || '#22c55e',
            avatar: fromUser.avatar || 'bell'
        });
        pushUserNotification(fromUser, {
            type: 'friend_accept',
            title: 'Nova amizade',
            message: `${toUser.username} agora esta na sua lista.`,
            color: toUser.color || '#22c55e',
            avatar: toUser.avatar || 'bell'
        });
        await writeState(env, state);
        return json({ success: true, accepted: true, registeredUsers: sanitizeState(state, auth.user.username).registeredUsers });
    }

    if (!Array.isArray(toUser.friendRequests)) toUser.friendRequests = [];
    if (!toUser.friendRequests.some(req => req && sameUsername(req.from, fromUser.username))) {
        toUser.friendRequests.push({ from: fromUser.username, timestamp: new Date().toISOString() });
        pushUserNotification(toUser, {
            type: 'friend_request',
            title: 'Solicitacao de amizade',
            message: `${fromUser.username} quer te adicionar.`,
            from: fromUser.username,
            color: fromUser.color || '#FF4500',
            avatar: fromUser.avatar || 'bell'
        });
    }
    await writeState(env, state);
    return json({ success: true, registeredUsers: sanitizeState(state, auth.user.username).registeredUsers });
}

async function handleRespondFriendRequest(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !identity.validUsernameReference(body.target) || !body.action) return json({ error: 'Missing parameters' }, 400);
    if (!['accept', 'reject', 'decline'].includes(body.action)) return json({ error: 'Ação inválida' }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    const user = findRegisteredUser(state, auth.user.username);
    const targetUser = findRegisteredUser(state, body.target);
    if (!user || !targetUser) return json({ error: 'User not found' }, 404);
    const hasIncomingRequest = Array.isArray(user.friendRequests) &&
        user.friendRequests.some(pending => pending && sameUsername(pending.from, targetUser.username));
    if (!hasIncomingRequest) return json({ error: 'Convite de amizade não encontrado.', code: 'FRIEND_REQUEST_NOT_FOUND' }, 409);
    removeFriendRequestsBetween(user, targetUser);
    if (body.action === 'accept') {
        ensureMutualFriendship(user, targetUser);
        pushUserNotification(targetUser, {
            type: 'friend_accept',
            title: 'Convite aceito',
            message: `${user.username} aceitou sua solicitacao.`,
            color: user.color || '#22c55e',
            avatar: user.avatar || 'bell'
        });
        pushUserNotification(user, {
            type: 'friend_accept',
            title: 'Nova amizade',
            message: `${targetUser.username} agora esta na sua lista.`,
            color: targetUser.color || '#22c55e',
            avatar: targetUser.avatar || 'bell'
        });
    }
    await writeState(env, state);
    return json({ success: true, registeredUsers: sanitizeState(state, auth.user.username).registeredUsers });
}

async function handleCancelFriendRequest(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !identity.validUsernameReference(body.target)) return json({ error: 'Missing target username' }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    const targetUser = findRegisteredUser(state, body.target);
    if (!targetUser) return json({ error: 'User not found' }, 404);
    if (Array.isArray(targetUser.friendRequests)) {
        targetUser.friendRequests = targetUser.friendRequests.filter(req => req && !sameUsername(req.from, auth.user.username));
    }
    await writeState(env, state);
    return json({ success: true, registeredUsers: sanitizeState(state, auth.user.username).registeredUsers });
}

async function handleSetFriendship(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !identity.validUsernameReference(body.target)) return json({ error: 'Missing target username' }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!isAdminUser(auth.user, env, state)) return json({ error: 'Admin only' }, 403);
    if (body.username != null && !identity.validUsernameReference(body.username)) return json({ error: 'Invalid username' }, 400);
    const sourceUser = findRegisteredUser(state, body.username || auth.user.username);
    const targetUser = findRegisteredUser(state, body.target);
    if (!sourceUser || !targetUser) return json({ error: 'User not found' }, 404);
    if (sameUsername(sourceUser.username, targetUser.username)) return json({ error: 'Cannot friend self' }, 400);
    ensureMutualFriendship(sourceUser, targetUser);
    await writeState(env, state);
    return json({ success: true, registeredUsers: sanitizeState(state, auth.user.username).registeredUsers });
}

async function handleRemoveFriend(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !identity.validUsernameReference(body.target)) return json({ error: 'Missing parameters' }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    const user = findRegisteredUser(state, auth.user.username);
    const targetUser = findRegisteredUser(state, body.target);
    if (user && Array.isArray(user.friends)) user.friends = user.friends.filter(friend => !sameUsername(friend, body.target));
    if (targetUser && Array.isArray(targetUser.friends)) targetUser.friends = targetUser.friends.filter(friend => !sameUsername(friend, auth.user.username));
    await writeState(env, state);
    return json({ success: true, registeredUsers: sanitizeState(state, auth.user.username).registeredUsers });
}

async function handleClearUserRatings(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !identity.validUsernameReference(body.username) || !Array.isArray(body.animeIds)) return json({ error: 'Missing username or animeIds' }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!sameUsername(auth.user.username, body.username) && !isAdminUser(auth.user, env, state)) return json({ error: 'Você só pode limpar as próprias avaliações.' }, 403);
    const userId = normalizeUsername(body.username);
    let cleared = 0;
    (state.animes || []).forEach(anime => {
        if (body.animeIds.includes(anime.id) && anime.ratings && anime.ratings[userId]) {
            delete anime.ratings[userId];
            cleared++;
        }
    });
    await writeState(env, state);
    return json({ success: true, cleared });
}

async function handleRecoveryRequest(request, env) {
    const started = Date.now();
    const body = await parseJsonBody(request);
    const limited = await enforceRateLimit(request, env, 'recovery-request-ip', 5, 15 * 60 * 1000);
    if (limited) return limited;
    if (!passwordRecovery.available(env)) return json({ error: 'A recuperação por e-mail está temporariamente indisponível.', code: 'RECOVERY_UNAVAILABLE' }, 503);
    const email = typeof body.email === 'string' ? identity.emailKey(body.email) : '';
    if (identity.validEmail(email)) {
        const targetLimited = await enforceRateLimit(request, env, 'recovery-account', 3, 60 * 60 * 1000, await passwordRecovery.digest(email));
        if (!targetLimited) {
            const state = await readState(env);
            const matches = state.registeredUsers.filter(user => identity.emailKey(user.email) === email);
            const user = matches.length === 1 && matches[0];
            if (user) {
                if (!user.accountId) { identity.assignAccountIds(state, () => crypto.randomUUID()); await writeState(env, state); }
                await passwordRecovery.request(env, user, env[RECOVERY_DEFER]);
            }
        }
    }
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 200 - (Date.now() - started))));
    return json({ success: true, message: recoveryTools.ACCEPTED }, 202);
}

async function handleRecoveryConfirm(request, env) {
    const body = await parseJsonBody(request);
    const limited = await enforceRateLimit(request, env, 'recovery-confirm-ip', 10, 15 * 60 * 1000);
    if (limited) return limited;
    const state = await readState(env);
    await passwordRecovery.reset(env, body.token, body.password, state, {
        saveState: next => writeState(env, next), setPassword, verifyPassword,
        revokeSessions: username => sessionStore.revokeUser(env, username)
    });
    return json({ success: true }, 200, { 'Set-Cookie': security.expiredCookie() });
}

async function handleForcedChangePassword(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !body.email || !body.oldPassword || !body.newPassword) return json({ error: 'Faltam dados obrigatórios.' }, 400);
    const passwordError = passwordPolicyError(body.newPassword);
    if (passwordError) return json({ error: passwordError }, 400);
    const limited = await enforceRateLimit(request, env, 'forced-password-reset', 5, 1000 * 60 * 30, body.email);
    if (limited) return limited;
    const state = await readState(env);
    const user = findRegisteredUserByIdentifier(state, body.email);
    if (!user) return json({ error: 'Credenciais inválidas.' }, 401);
    if (hasUnsupportedLegacyPassword(user)) {
        return json({
            error: 'Nao foi possivel validar a senha antiga desta credencial legada. Peça um reset administrativo.',
            code: 'LEGACY_PASSWORD_RESET_ADMIN_REQUIRED'
        }, 409);
    }
    let oldPasswordValid = false;
    try {
        oldPasswordValid = await verifyPassword(user, body.oldPassword);
    } catch (err) {
        if (passwordRequiresReset(user)) {
            return json({
                error: 'Nao foi possivel validar a senha antiga desta credencial legada. Peça um reset administrativo.',
                code: 'LEGACY_PASSWORD_RESET_ADMIN_REQUIRED'
            }, 409);
        }
        throw err;
    }
    if (!oldPasswordValid) return json({ error: 'Credenciais inválidas.' }, 401);
    if (!user.passwordResetRequired) return json({ error: 'Entre na sua conta para trocar a senha pelo perfil.', code: 'PASSWORD_RESET_NOT_REQUIRED' }, 409);
    const changeError = security.passwordChangeError(body.oldPassword, body.newPassword);
    if (changeError) return json({ error: changeError, code: 'INVALID_PASSWORD' }, 400);
    await setPassword(user, body.newPassword);
    user.passwordResetRequired = false;
    await writeState(env, state);
    await sessionStore.revokeUser(env, user.username);
    return json({ success: true }, 200, { 'Set-Cookie': security.expiredCookie() });
}

async function handleChangePassword(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !body.password) {
        return json({ error: 'Nova senha obrigatoria.' }, 400);
    }
    const passwordError = security.passwordChangeError(body.currentPassword, body.password);
    if (passwordError) return json({ error: passwordError }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    const user = findRegisteredUser(state, auth.user.username);
    if (!user) return json({ error: 'User not found' }, 404);
    const limited = await enforceRateLimit(request, env, 'password-change', 5, 30 * 60 * 1000, user.username);
    if (limited) return limited;
    if (!(await verifyPassword(user, body.currentPassword))) return json({ error: 'Senha atual incorreta.' }, 403);
    await setPassword(user, body.password);
    pushUserNotification(user, {
        type: 'account',
        title: 'Senha alterada',
        message: 'Sua senha foi atualizada com sucesso.',
        color: user.color || '#22c55e',
        avatar: user.avatar || 'bell'
    });
    await writeState(env, state);
    await sessionStore.revokeUser(env, user.username);
    const token = await createSession(env, user);
    return json({ success: true }, 200, { 'Set-Cookie': security.sessionCookie(token) });
}

async function handleLogout(request, env) {
    await sessionStore.revokeCurrent(request, env);
    return json({ success: true }, 200, { 'Set-Cookie': security.expiredCookie() });
}

async function handleEmailVerificationRequest(request, env) {
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    const limited = await enforceRateLimit(request, env, 'verification-request', 3, 60 * 60 * 1000, auth.user.username);
    if (limited) return limited;
    await emailVerification.request(env, auth.user);
    return json({ success: true });
}

async function handleEmailVerificationConfirm(request, env) {
    const limited = await enforceRateLimit(request, env, 'verification-confirm', 12, 30 * 60 * 1000);
    if (limited) return limited;
    const body = await parseJsonBody(request);
    const state = await readState(env);
    await emailVerification.confirm(env, body.token, state, state => writeState(env, state));
    return json({ success: true });
}

async function handleSignOutAll(request, env) {
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    await ensureStorage(env);
    await getDb(env).prepare('DELETE FROM sessions WHERE username = ?1').bind(auth.user.username).run();
    await sessionStore.revokeUser(env, auth.user.username);
    return json({ success: true }, 200, { 'Set-Cookie': security.expiredCookie() });
}

async function handleNotificationsAction(request, env, action) {
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    const user = findRegisteredUser(state, auth.user.username);
    if (!user) return json({ error: 'User not found' }, 404);
    if (!Array.isArray(user.notifications)) user.notifications = [];
    if (action === 'read') {
        user.notifications = user.notifications.map(item => ({ ...item, read: true }));
    } else if (action === 'clear') {
        user.notifications = [];
    }
    await writeState(env, state);
    return json({ success: true, notifications: sanitizeNotifications(user.notifications) });
}

function scrubUserFromState(state, targetUsername) {
    const targetId = normalizeUsername(targetUsername);
    const targetKey = usernameKey(targetUsername);
    let removed = 0;
    if (Array.isArray(state.registeredUsers)) {
        const before = state.registeredUsers.length;
        state.registeredUsers = state.registeredUsers.filter(user => user && !sameUsername(user.username, targetUsername));
        removed += before - state.registeredUsers.length;
    }
    (state.registeredUsers || []).forEach(user => {
        if (Array.isArray(user.friends)) user.friends = user.friends.filter(friend => !sameUsername(friend, targetUsername));
        if (Array.isArray(user.friendRequests)) user.friendRequests = user.friendRequests.filter(req => req && !sameUsername(req.from, targetUsername));
    });
    (state.animes || []).forEach(anime => {
        if (anime.ratings && typeof anime.ratings === 'object') {
            Object.keys(anime.ratings).forEach(key => {
                if (normalizeUsername(key) === targetId) delete anime.ratings[key];
            });
        }
        if (Array.isArray(anime.comments)) {
            anime.comments = anime.comments
                .filter(comment => normalizeUsername(comment && comment.friendId) !== targetId)
                .map(comment => ({
                    ...comment,
                    replies: Array.isArray(comment.replies)
                        ? comment.replies.filter(reply => normalizeUsername(reply && reply.friendId) !== targetId)
                        : []
                }));
        }
    });
    if (Array.isArray(state.activities)) {
        state.activities = state.activities.filter(activity => {
            const activityUser = normalizeUsername(activity && activity.username);
            return activityUser !== targetId && usernameKey(activity && activity.username) !== targetKey;
        });
    }
    return removed;
}

async function handleAdminOverview(request, env) {
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!identity.canManageSystem(auth.user, env, state)) return json({ error: 'Admin only' }, 403);
    const users = Array.isArray(state.registeredUsers) ? state.registeredUsers : [];
    const animes = Array.isArray(state.animes) ? state.animes : [];
    let ratings = 0;
    let comments = 0;
    animes.forEach(anime => {
        ratings += Object.keys(anime.ratings || {}).length;
        comments += Array.isArray(anime.comments) ? anime.comments.length : 0;
    });
    const backupInfo = await getDb(env).prepare('SELECT COUNT(*) AS count, MAX(created_at) AS latest FROM state_backups').first();
    return json({
        success: true,
        overview: {
            users: users.length,
            animes: animes.length,
            ratings,
            comments,
            activities: Array.isArray(state.activities) ? state.activities.length : 0,
            pendingRequests: users.reduce((sum, user) => sum + (Array.isArray(user.friendRequests) ? user.friendRequests.length : 0), 0),
            backups: Number(backupInfo && backupInfo.count) || 0,
            latestBackup: backupInfo && backupInfo.latest || null
        },
        users: users.slice(-20).reverse().map(sanitizeAdminUserSummary).filter(Boolean)
    });
}

async function handleAdminDeleteUser(request, env) {
    const body = await parseJsonBody(request);
    if (!body || !identity.validUsernameReference(body.username)) return json({ error: 'Missing username' }, 400);
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!identity.canManageSystem(auth.user, env, state)) return json({ error: 'Admin only' }, 403);
    if (sameUsername(auth.user.username, body.username)) return json({ error: 'Nao remova sua propria conta por aqui.' }, 400);
    await maybeCreateAutomaticBackup(env, 'auto');
    await createStateBackup(env, JSON.stringify(sanitizeStateForStorage(state)), `before-delete-user:${normalizeUsername(body.username)}`);
    const removed = scrubUserFromState(state, body.username);
    await writeState(env, state);
    await getDb(env).prepare('DELETE FROM sessions WHERE username = ?1').bind(body.username).run();
    await sessionStore.revokeUser(env, body.username);
    return json({ success: true, removed, state: sanitizeState(state, auth.user.username) });
}

async function handleAdminBackups(request, env) {
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!identity.canManageSystem(auth.user, env, state)) return json({ error: 'Admin only' }, 403);

    if (request.method === 'POST') {
        await createStateBackup(env, JSON.stringify(sanitizeStateForStorage(state)), 'manual');
    }

    const rows = await getDb(env).prepare(
        'SELECT id, created_at, reason, length(state) AS bytes FROM state_backups ORDER BY id DESC LIMIT ?1'
    ).bind(BACKUP_RETENTION).all();
    return json({
        success: true,
        backups: (rows.results || []).map(row => ({
            id: row.id,
            createdAt: row.created_at,
            reason: row.reason,
            bytes: row.bytes
        }))
    });
}

async function handleAdminBackupDownload(request, env, backupId) {
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!identity.canManageSystem(auth.user, env, state)) return json({ error: 'Admin only' }, 403);
    const row = await getDb(env).prepare('SELECT id, created_at, reason, state FROM state_backups WHERE id = ?1').bind(Number(backupId)).first();
    if (!row) return json({ error: 'Backup not found' }, 404);
    return json({
        app: 'anivoid',
        type: 'server-backup',
        id: row.id,
        createdAt: row.created_at,
        reason: row.reason,
        credentialsIncluded: false,
        state: sanitizeState(parseStoredState(row.state), auth.user.username)
    });
}

async function handleAdminExportState(request, env) {
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!identity.canManageSystem(auth.user, env, state)) return json({ error: 'Admin only' }, 403);
    return json({
        app: 'anivoid',
        type: 'server-state-export',
        exportedAt: new Date().toISOString(),
        credentialsIncluded: false,
        state: sanitizeState(state, auth.user.username)
    });
}

async function handleAdminCleanSessions(request, env) {
    const state = await readState(env);
    const auth = await requireAuthenticatedUser(request, env, state);
    if (auth.response) return auth.response;
    if (!identity.canManageSystem(auth.user, env, state)) return json({ error: 'Admin only' }, 403);
    await getDb(env).prepare('DELETE FROM sessions').run();
    await getDb(env).prepare('DELETE FROM auth_sessions').run();
    return json({ success: true, message: 'Todas as sessões antigas foram invalidadas com sucesso no banco de dados D1.' });
}

async function handleAdminResetPassword(request, env) {
    const body = await parseJsonBody(request);
    const configuredKey = String(env.ADMIN_RESET_KEY || '').trim();
    if (!configuredKey) {
        return json({ error: 'ADMIN_RESET_KEY nao configurada no Cloudflare Pages.' }, 503);
    }

    const resetKey = textValue(request.headers.get('X-Admin-Reset-Key') || (body && body.resetKey)).trim();
    const identifier = body && (body.identifier || body.email || body.username);
    const keyLimited = await enforceRateLimit(request, env, 'admin-password-reset-key', 10, 1000 * 60 * 30);
    if (keyLimited) return keyLimited;

    if (!resetKey || !timingSafeEqual(resetKey, configuredKey)) {
        return json({ error: 'Reset administrativo nao autorizado.' }, 403);
    }

    const newPassword = body && body.newPassword;
    if (typeof identifier !== 'string' || !identifier.trim() || identifier.length > 254 || !newPassword) {
        return json({ error: 'identifier e newPassword sao obrigatorios.' }, 400);
    }

    const passwordError = passwordPolicyError(newPassword);
    if (passwordError) return json({ error: passwordError }, 400);

    const limited = await enforceRateLimit(request, env, 'admin-password-reset', 5, 1000 * 60 * 30, identifier);
    if (limited) return limited;

    const state = await readState(env);
    const user = findRegisteredUserByIdentifier(state, identifier);
    if (!user) return json({ error: 'Usuario nao encontrado.' }, 404);

    await setPassword(user, newPassword);
    user.passwordResetRequired = body.requireChange !== false;
    await writeState(env, state);
    await getDb(env).prepare('DELETE FROM sessions WHERE username = ?1').bind(user.username).run();
    await sessionStore.revokeUser(env, user.username);

    return json({
        success: true,
        username: user.username,
        message: 'Senha redefinida e sessoes antigas invalidadas.'
    });
}

async function handleAdminResetLegacyPasswords(request, env) {
    const body = await parseJsonBody(request).catch(() => ({}));
    const configuredKey = String(env.ADMIN_RESET_KEY || '').trim();
    if (!configuredKey) {
        return json({ error: 'ADMIN_RESET_KEY nao configurada no Cloudflare Pages.' }, 503);
    }

    const resetKey = textValue(request.headers.get('X-Admin-Reset-Key') || (body && body.resetKey)).trim();
    const keyLimited = await enforceRateLimit(request, env, 'admin-bulk-password-reset-key', 6, 1000 * 60 * 30);
    if (keyLimited) return keyLimited;

    if (!resetKey || !timingSafeEqual(resetKey, configuredKey)) {
        return json({ error: 'Reset administrativo nao autorizado.' }, 403);
    }

    const limited = await enforceRateLimit(request, env, 'admin-bulk-password-reset', 2, 1000 * 60 * 60);
    if (limited) return limited;

    const state = await readState(env);
    const users = Array.isArray(state.registeredUsers) ? state.registeredUsers : [];
    const resetUsers = [];

    for (const user of users) {
        if (!user || !user.username || !passwordRequiresReset(user)) continue;
        const temporaryPassword = createTemporaryPassword();
        await setPassword(user, temporaryPassword);
        user.passwordResetRequired = true;
        resetUsers.push({
            username: user.username,
            email: user.email || '',
            temporaryPassword
        });
    }

    if (resetUsers.length) {
        await writeState(env, state);
        for (const resetUser of resetUsers) {
            await sessionStore.revokeUser(env, resetUser.username);
            await getDb(env).prepare('DELETE FROM sessions WHERE username = ?1').bind(resetUser.username).run();
        }
    }

    return json({
        success: true,
        count: resetUsers.length,
        users: resetUsers
    });
}

async function handleAdminRequirePasswordChange(request, env) {
    const body = await parseJsonBody(request).catch(() => ({}));
    const configuredKey = String(env.ADMIN_RESET_KEY || '').trim();
    if (!configuredKey) {
        return json({ error: 'ADMIN_RESET_KEY nao configurada no Cloudflare Pages.' }, 503);
    }

    const resetKey = textValue(request.headers.get('X-Admin-Reset-Key') || (body && body.resetKey)).trim();
    const keyLimited = await enforceRateLimit(request, env, 'admin-require-password-change-key', 10, 1000 * 60 * 30);
    if (keyLimited) return keyLimited;

    if (!resetKey || !timingSafeEqual(resetKey, configuredKey)) {
        return json({ error: 'Reset administrativo nao autorizado.' }, 403);
    }

    const identifiers = Array.isArray(body && body.identifiers) ? body.identifiers : [];
    if (identifiers.some(identifier => typeof identifier !== 'string' || !identifier.trim() || identifier.length > 254) || (!identifiers.length && !body.all)) {
        return json({ error: 'Envie identifiers ou all=true.' }, 400);
    }

    const limited = await enforceRateLimit(request, env, 'admin-require-password-change', 3, 1000 * 60 * 30);
    if (limited) return limited;

    const state = await readState(env);
    const users = Array.isArray(state.registeredUsers) ? state.registeredUsers : [];
    const changedUsers = [];

    for (const user of users) {
        if (!user || !user.username) continue;
        const shouldChange = body.all || identifiers.some(identifier =>
            sameUsername(identifier, user.username) ||
            String(identifier || '').toLowerCase() === String(user.email || '').toLowerCase()
        );
        if (!shouldChange) continue;
        user.passwordResetRequired = true;
        changedUsers.push({
            username: user.username,
            email: user.email || ''
        });
    }

    if (changedUsers.length) {
        await writeState(env, state);
        for (const changedUser of changedUsers) {
            await sessionStore.revokeUser(env, changedUser.username);
            await getDb(env).prepare('DELETE FROM sessions WHERE username = ?1').bind(changedUser.username).run();
        }
    }

    return json({
        success: true,
        count: changedUsers.length,
        users: changedUsers
    });
}

async function route(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const allowedOrigins = String(env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGIN).split(',').map(value => value.trim()).filter(Boolean);
    const policyError = security.mutationPolicy({ method: request.method, origin: request.headers.get('Origin'), contentType: request.headers.get('Content-Type'), fetchSite: request.headers.get('Sec-Fetch-Site'), authorization: request.headers.get('Authorization') }, allowedOrigins);
    if (policyError) throw policyError;
    if (request.method !== 'OPTIONS') {
        await ensureStorage(env);
        const budget = request.method === 'GET' ? API_LIMITS.read : API_LIMITS.write;
        const [burst, limited] = await Promise.all([
            enforceRateLimit(request, env, 'api-burst', API_LIMITS.burst.max, API_LIMITS.burst.windowMs),
            enforceRateLimit(request, env, request.method === 'GET' ? 'reads-ip' : 'writes-ip', budget.max, budget.windowMs)
        ]);
        if (burst) return burst;
        if (limited) return limited;
    }

    if (request.method === 'OPTIONS') return new Response(null, {
        status: 204,
        headers: corsHeaders(request)
    });

    if (path === '/api/health' && request.method === 'GET') {
        await ensureStorage(env);
        return json({ ok: true, storage: 'cloudflare-d1' });
    }
    if (path === '/api/get-state' && request.method === 'GET') {
        const state = await readState(env);
        const authUser = await getAuthenticatedUser(request, env, state);
        return json({ ...sanitizeState(state, authUser ? authUser.username : ''),
            viewerPermissions: { canManageSystem: identity.canManageSystem(authUser, env, state) } });
    }
    if (path === '/api/users' && request.method === 'GET') {
        const state = await readState(env);
        normalizeSocialGraph(state);
        const authUser = await getAuthenticatedUser(request, env, state);
        return json({
            viewerUsername: authUser ? authUser.username : '',
            viewerPermissions: { canManageSystem: identity.canManageSystem(authUser, env, state) },
            registeredUsers: sanitizeRegisteredUsersOnly(state, authUser ? authUser.username : '')
        });
    }
    if (path === '/api/account/password-recovery/request' && request.method === 'POST') return handleRecoveryRequest(request, env);
    if (path === '/api/account/password-recovery/confirm' && request.method === 'POST') return handleRecoveryConfirm(request, env);
    if (path === '/api/login-challenge' && request.method === 'POST') return handleLoginChallenge(request, env);
    if (path === '/api/login' && request.method === 'POST') return handleLogin(request, env);
    if (path === '/api/logout' && request.method === 'POST') return handleLogout(request, env);
    if (path === '/api/account/email-verification/request' && request.method === 'POST') return handleEmailVerificationRequest(request, env);
    if (path === '/api/account/email-verification/confirm' && request.method === 'POST') return handleEmailVerificationConfirm(request, env);
    if (path === '/api/register' && request.method === 'POST') return handleRegister(request, env);
    if (path === '/api/patch-user' && request.method === 'POST') return handlePatchUser(request, env);
    if (path === '/api/account/change-password' && request.method === 'POST') return handleChangePassword(request, env);
    if (path === '/api/account/change-password-forced' && request.method === 'POST') return handleForcedChangePassword(request, env);
    if (path === '/api/account/signout-all' && request.method === 'POST') return handleSignOutAll(request, env);
    if (path === '/api/notifications/read' && request.method === 'POST') return handleNotificationsAction(request, env, 'read');
    if (path === '/api/notifications/clear' && request.method === 'POST') return handleNotificationsAction(request, env, 'clear');
    if (path === '/api/sync-state' && request.method === 'POST') return handleSyncState(request, env);
    if (path === '/api/clear-user-ratings' && request.method === 'POST') return handleClearUserRatings(request, env);
    if (path === '/api/send-friend-request' && request.method === 'POST') return handleFriendRequest(request, env);
    if (path === '/api/respond-friend-request' && request.method === 'POST') return handleRespondFriendRequest(request, env);
    if (path === '/api/cancel-friend-request' && request.method === 'POST') return handleCancelFriendRequest(request, env);
    if (path === '/api/admin/animes' && request.method === 'POST') return handleAdminUpsertAnime(request, env);
    if (path === '/api/admin/delete-anime' && request.method === 'POST') return handleAdminDeleteAnime(request, env);
    if (path === '/api/admin/reset-password' && request.method === 'POST') return handleAdminResetPassword(request, env);
    if (path === '/api/admin/reset-legacy-passwords' && request.method === 'POST') return handleAdminResetLegacyPasswords(request, env);
    if (path === '/api/admin/require-password-change' && request.method === 'POST') return handleAdminRequirePasswordChange(request, env);
    if (path === '/api/admin/set-friendship' && request.method === 'POST') return handleSetFriendship(request, env);
    if (path === '/api/admin/clean-sessions' && request.method === 'POST') return handleAdminCleanSessions(request, env);
    if (path === '/api/admin/overview' && request.method === 'GET') return handleAdminOverview(request, env);
    if (path === '/api/admin/delete-user' && request.method === 'POST') return handleAdminDeleteUser(request, env);
    if (path === '/api/admin/backups' && (request.method === 'GET' || request.method === 'POST')) return handleAdminBackups(request, env);
    if (path === '/api/admin/export-state' && request.method === 'GET') return handleAdminExportState(request, env);
    const backupMatch = path.match(/^\/api\/admin\/backups\/(\d+)$/);
    if (backupMatch && request.method === 'GET') return handleAdminBackupDownload(request, env, backupMatch[1]);
    if (path === '/api/remove-friend' && request.method === 'POST') return handleRemoveFriend(request, env);

    return json({ error: 'Not found' }, 404);
}

export async function onRequest(context) {
    const applyCors = (response) => {
        try {
            const origin = resolveOrigin(context.request.headers.get('Origin'));
            response.headers.set('Access-Control-Allow-Origin', origin);
            response.headers.set('Access-Control-Allow-Credentials', 'true');
            response.headers.set('Vary', 'Origin');
        } catch (_) {}
        return response;
    };
    try {
        const env = {
            RECOVERY_EMAIL_PROVIDER: context.env.RECOVERY_EMAIL_PROVIDER || (context.env.EMAILJS_PRIVATE_KEY ? 'emailjs' : undefined),
            EMAILJS_PUBLIC_KEY: context.env.EMAILJS_PUBLIC_KEY || 'GWxYaGIyPyxPwouYw',
            EMAILJS_SERVICE_ID: context.env.EMAILJS_SERVICE_ID || 'service_c57m7os',
            EMAILJS_RECOVERY_TEMPLATE_ID: context.env.EMAILJS_RECOVERY_TEMPLATE_ID || 'template_w7b4c1j',
            ...context.env,
            [REQUEST_LIMITS]: new Set(),
            [RECOVERY_DEFER]: context.waitUntil ? task => context.waitUntil(task) : null
        };
        for (let attempt = 0; attempt < 3; attempt++) {
            try { return applyCors(await route(context.request.clone(), env)); }
            catch (error) { if (error.code !== 'STATE_CONFLICT') throw error; }
        }
        return applyCors(json({ error: 'Os dados mudaram durante a gravacao. Tente salvar novamente.', code: 'STATE_CONFLICT' }, 409, { 'Retry-After': '1' }));
    } catch (err) {
        if (err instanceof security.SecurityError) return applyCors(json({ error: err.message, code: err.code }, err.status));
        if (String(err && err.message) === 'missing_d1_binding') {
            return applyCors(json({
                ok: false,
                error: 'missing_d1_binding',
                message: 'Configure um binding D1 chamado ANIVOID_DB no Cloudflare Pages.'
            }, 503));
        }
        console.error('Unhandled API error', err);
        return applyCors(json({ error: 'Internal Server Error' }, 500));
    }
}
