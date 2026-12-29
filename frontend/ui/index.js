const ratings = require('./rating-scale');
const { createThemeController } = require('./theme');
const { createMotionController } = require('./motion');
const { createSite } = require('../site');
const {
    ANIVOID_SYMBOL_PATH_D,
    createSymbolSubpaths,
    renderSymbolCanvasFrame,
    createSymbolTransition,
} = require('../site/symbol-transition');
const { imageUrl } = require('../shared/dom');
const studioMetadata = require('../../shared/studio-metadata');
const studioPresentation = require('../site/studio-presentation');
const animeLogoPresentation = require('../site/anime-logo-presentation');
const { getCatalogLogoField } = require('../catalog/logo-field');
const { getStudioLogoField } = require('../catalog/studio-logo-field');
const { bindCatalogSaveForm, getCatalogSaveForm } = require('../catalog/save-form');
const { renderAwards } = require('../site/awards');
const { createAnimeTitleRenderer } = require('../site/anime-title');
const { initCatalogAutocomplete } = require('../catalog/autocomplete');
const { DEFAULT_ANIMES } = require('../catalog/default-animes');
const { createAccountDrawer } = require('../account/drawer');
const { createAccountSession } = require('../account/session');
const { createAccountAccess } = require('../account/access');
const { createAccountStorage } = require('../account/storage');
const { createLoginClient } = require('../account/login-client');
const { bindLoginForm } = require('../account/login-form');
const { bindRegistrationGateView } = require('../account/gate-view');
const { createRecoveryController } = require('../account/recovery');
const { createWelcomeEmail } = require('../account/welcome-email');
const { createDesignUpdate } = require('../account/design-update');
const { createEditorialNotices } = require('./notifications');
const { createNotificationInbox } = require('../community/notifications');
const { installDomActions } = require('../security/dom-actions');

const { createProfileClient } = require('../account/profile-client');
const { bindProfileForm } = require('../account/profile-form');
const profiles = require('../profiles/model');
const { createProfileDialogs } = require('../profiles/dialog');
const { createApiFetch } = require('../security/api-client');
const { cleanBrowserCache } = require('../security/cache');
const { cachedUserResponse } = require('../../shared/security/responses');

const recovery = createRecoveryController(window, { baseUrl: window.ANIVOID_API_BASE_URL || '' });
const theme = createThemeController(window);
const motion = createMotionController(window);
const symbolTransition = createSymbolTransition(window);
const account = createAccountDrawer(window, motion, {
    canManageSystem: () => access.canManageSystem(), refreshAccess: () => access.refresh()
});
const storage = createAccountStorage(window);
cleanBrowserCache(storage);
const session = createAccountSession(window, storage);
const access = createAccountAccess(window.document, session);
const login = createLoginClient(window, { baseUrl: window.ANIVOID_API_BASE_URL || '' });

// The legacy screen renderer has one explicit bridge; new modules stay independent of it.
window.AnivoidUI = {
    ...ratings,
    cachedUserResponse,
    profiles,
    bindProfileForm: options => bindProfileForm(window, { client: createProfileClient(window, { baseUrl: window.ANIVOID_API_BASE_URL || '' }), session, ...options }),
    profileDialogs: createProfileDialogs(window),
    createApiFetch,
    imageUrl,
    studioMetadata,
    studioPresentation,
    animeLogoPresentation,
    renderAwards,
    animeTitles: createAnimeTitleRenderer(),
    catalogLogoField: options => getCatalogLogoField(window.document, options),
    studioLogoField: options => getStudioLogoField(window.document, options),
    bindCatalogSaveForm: options => bindCatalogSaveForm(window, { session, ...options }),
    catalogSaveForm: () => getCatalogSaveForm(window.document),
    initCatalogAutocomplete,
    defaultAnimes: DEFAULT_ANIMES,
    account,
    access,
    storage,
    session,
    login,
    welcome: createWelcomeEmail(window),
    designUpdate: createDesignUpdate(window, session, storage),
    notices: createEditorialNotices(window),
    inbox: createNotificationInbox(storage),
    bindLoginForm: (options) => bindLoginForm(window, { client: login, session, ...options }),
    site: createSite(window, motion.animate),
    symbolPathD: ANIVOID_SYMBOL_PATH_D,
    createSymbolSubpaths,
    renderSymbolCanvasFrame,
    symbolTransition,
    setTheme: theme.setTheme,
    setBackground: theme.setBackground,
    applyUserBackground: theme.applyUserBackground,
    animate: motion.animate,
    cancel: motion.cancel,
    cancelAll: motion.cancelAll
};
theme.install();
motion.install();
bindRegistrationGateView(window);
installDomActions(window);
recovery.install();
