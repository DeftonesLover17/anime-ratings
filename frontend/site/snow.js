const STORAGE_KEY = 'anivoid:snow-paused';

function createSnowSprites(isLight) {
    const rgb = isLight ? '120, 148, 175' : '240, 247, 255';
    const sizes = [6, 10, 18];
    return sizes.map((size, idx) => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return canvas;
        const half = size / 2;
        const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
        if (idx === 0) {
            grad.addColorStop(0, `rgba(${rgb}, 0.98)`);
            grad.addColorStop(0.45, `rgba(${rgb}, 0.65)`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
        } else if (idx === 1) {
            grad.addColorStop(0, `rgba(${rgb}, 0.88)`);
            grad.addColorStop(0.35, `rgba(${rgb}, 0.45)`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
        } else {
            grad.addColorStop(0, `rgba(${rgb}, 0.55)`);
            grad.addColorStop(0.4, `rgba(${rgb}, 0.22)`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        return canvas;
    });
}

function createSnow(browser) {
    const doc = browser.document;
    if (!doc || !doc.body || typeof doc.createElement !== 'function') {
        return { gust() {}, isPaused: () => false, setPaused() {}, destroy() {} };
    }

    const reducedQuery = browser.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reduced = Boolean(reducedQuery?.matches);
    let userPaused = false;
    try {
        userPaused = browser.localStorage?.getItem(STORAGE_KEY) === '1';
    } catch (_) {}

    const canvas = doc.createElement('canvas');
    canvas.id = 'av-snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(canvas);

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
        return {
            gust() {},
            isPaused: () => true,
            setPaused() {},
            destroy() {
                canvas.remove();
            },
        };
    }

    let width = 0;
    let height = 0;
    let dpr = 1;
    let isMobile = false;
    let count = 0;
    let rafId = 0;
    let lastTs = 0;
    let elapsed = 0;
    let gustFactor = 0;
    let scrollWind = 0;
    let lastScrollY = browser.scrollY || doc.documentElement?.scrollTop || 0;
    let resizeTimer = 0;

    // Ponteiro (mouse no desktop / pulso leve de toque no mobile)
    let pointerX = -9999;
    let pointerY = -9999;
    let pointerActive = false;
    let touchPulse = 0;

    let currentLight = doc.documentElement?.dataset?.colorScheme === 'light';
    let sprites = createSnowSprites(currentLight);

    // Pool pré-alocado para evitar alocação por frame (Zero-GC)
    const MAX_FLAKES = 88;
    const fx = new Float32Array(MAX_FLAKES);
    const fy = new Float32Array(MAX_FLAKES);
    const fBaseVx = new Float32Array(MAX_FLAKES);
    const fVy = new Float32Array(MAX_FLAKES);
    const fRadius = new Float32Array(MAX_FLAKES);
    const fAlpha = new Float32Array(MAX_FLAKES);
    const fAmp = new Float32Array(MAX_FLAKES);
    const fFreq = new Float32Array(MAX_FLAKES);
    const fPhase = new Float32Array(MAX_FLAKES);
    const fPushX = new Float32Array(MAX_FLAKES);
    const fPushY = new Float32Array(MAX_FLAKES);
    const fLayer = new Uint8Array(MAX_FLAKES);

    function resetFlake(i, randomY) {
        const roll = Math.random();
        let layer = 0;
        if (roll > 0.86) layer = 2; // bokeh primeiro plano (raro e sutil)
        else if (roll > 0.45) layer = 1; // camada média
        fLayer[i] = layer;

        // No mobile, concentra ligeiramente mais nas laterais para preservar leitura central
        if (isMobile && Math.random() < 0.35) {
            fx[i] = Math.random() < 0.5 ? Math.random() * width * 0.24 : width * (0.76 + Math.random() * 0.24);
        } else {
            fx[i] = Math.random() * width;
        }
        fy[i] = randomY ? Math.random() * height : -12 - Math.random() * (height * 0.12);

        if (layer === 0) {
            fVy[i] = 13 + Math.random() * 10;
            fRadius[i] = 2.4 + Math.random() * 1.4;
            fAlpha[i] = 0.22 + Math.random() * 0.26;
            fAmp[i] = 4 + Math.random() * 6;
            fFreq[i] = 0.32 + Math.random() * 0.3;
        } else if (layer === 1) {
            fVy[i] = 21 + Math.random() * 12;
            fRadius[i] = 3.8 + Math.random() * 1.8;
            fAlpha[i] = 0.42 + Math.random() * 0.34;
            fAmp[i] = 7 + Math.random() * 8;
            fFreq[i] = 0.42 + Math.random() * 0.36;
        } else {
            fVy[i] = 28 + Math.random() * 12;
            fRadius[i] = isMobile ? 6 + Math.random() * 2.5 : 8.5 + Math.random() * 3.5;
            fAlpha[i] = isMobile ? 0.14 + Math.random() * 0.1 : 0.22 + Math.random() * 0.16;
            fAmp[i] = 10 + Math.random() * 10;
            fFreq[i] = 0.28 + Math.random() * 0.25;
        }

        fBaseVx[i] = -2 + Math.random() * 4;
        fPhase[i] = Math.random() * Math.PI * 2;
        fPushX[i] = 0;
        fPushY[i] = 0;
    }

    function measure() {
        const vw = browser.visualViewport?.width || browser.innerWidth || doc.documentElement.clientWidth || 1280;
        const vh = browser.visualViewport?.height || browser.innerHeight || doc.documentElement.clientHeight || 720;
        const prevW = width;
        const prevH = height;
        width = Math.max(320, Math.round(vw));
        height = Math.max(320, Math.round(vh));
        dpr = Math.min(browser.devicePixelRatio || 1, 1.5);
        isMobile = width < 768;
        const targetCount = isMobile ? 34 : Math.min(MAX_FLAKES, Math.max(54, Math.round((width * height) / 17500)));

        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (prevW === 0 || prevH === 0) {
            count = targetCount;
            for (let i = 0; i < count; i++) resetFlake(i, true);
        } else {
            const sx = width / prevW;
            const sy = height / prevH;
            for (let i = 0; i < count; i++) {
                fx[i] *= sx;
                fy[i] *= sy;
            }
            if (targetCount > count) {
                for (let i = count; i < targetCount; i++) resetFlake(i, true);
            }
            count = targetCount;
        }
    }

    function syncThemeVisibility() {
        const nextLight = doc.documentElement?.dataset?.colorScheme === 'light';
        if (nextLight !== currentLight) {
            currentLight = nextLight;
            sprites = createSnowSprites(currentLight);
        }
    }

    function shouldAnimate() {
        return !reduced && !userPaused && doc.visibilityState !== 'hidden';
    }

    function stopLoop() {
        if (rafId) {
            browser.cancelAnimationFrame(rafId);
            rafId = 0;
        }
        lastTs = 0;
    }

    function startLoop() {
        if (rafId || !shouldAnimate()) return;
        lastTs = 0;
        rafId = browser.requestAnimationFrame(tick);
    }

    function tick(ts) {
        rafId = 0;
        if (!shouldAnimate()) return;
        const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0.016;
        lastTs = ts;
        elapsed += dt;

        if (gustFactor > 0.005) gustFactor *= Math.pow(0.06, dt);
        else gustFactor = 0;

        if (Math.abs(scrollWind) > 0.05) scrollWind *= Math.pow(0.04, dt);
        else scrollWind = 0;

        if (touchPulse > 0.01) touchPulse *= Math.pow(0.015, dt);
        else touchPulse = 0;

        ctx.clearRect(0, 0, width, height);

        const radiusSq = 108 * 108;
        const hasForce = pointerActive || touchPulse > 0.02;
        const forceStrength = pointerActive ? 1 : touchPulse;

        for (let i = 0; i < count; i++) {
            const layer = fLayer[i];
            const depthMult = layer === 0 ? 0.55 : layer === 1 ? 1 : 1.45;
            const sway = Math.sin(elapsed * fFreq[i] + fPhase[i]) * fAmp[i] * 0.38;

            // Queda leve e natural + leve resposta à rajada de entrada e ao scroll
            const vy = fVy[i] * (1 + gustFactor * 1.45) - scrollWind * depthMult * 0.28;
            const vx = fBaseVx[i] + sway + gustFactor * 26 * depthMult;

            if (hasForce) {
                const dx = fx[i] - pointerX;
                const dy = fy[i] - pointerY;
                const d2 = dx * dx + dy * dy;
                if (d2 > 1 && d2 < radiusSq) {
                    const dist = Math.sqrt(d2);
                    const push = (1 - dist / 108) * 18 * forceStrength * dt;
                    fPushX[i] += (dx / dist) * push;
                    fPushY[i] += (dy / dist) * push;
                }
            }

            fPushX[i] *= 0.92;
            fPushY[i] *= 0.92;

            fx[i] += (vx + fPushX[i]) * dt;
            fy[i] += (vy + fPushY[i]) * dt;

            if (fx[i] < -16) fx[i] = width + 14;
            else if (fx[i] > width + 16) fx[i] = -14;

            if (fy[i] > height + 18) {
                resetFlake(i, false);
            } else if (fy[i] < -28 && scrollWind > 4) {
                fy[i] = height + 10;
            }

            // Fade suave na entrada pelo topo e saída na base
            let edgeAlpha = 1;
            if (fy[i] < 48) edgeAlpha = Math.max(0, (fy[i] + 12) / 60);
            else if (fy[i] > height - 48) edgeAlpha = Math.max(0, (height + 12 - fy[i]) / 60);

            const twinkle = 0.88 + 0.12 * Math.sin(elapsed * 1.1 + fPhase[i] * 2);
            const alpha = fAlpha[i] * edgeAlpha * twinkle * (currentLight ? 0.72 : 1);
            if (alpha <= 0.01) continue;

            const r = fRadius[i];
            ctx.globalAlpha = alpha;
            ctx.drawImage(sprites[layer], fx[i] - r, fy[i] - r, r * 2, r * 2);
        }

        ctx.globalAlpha = 1;
        rafId = browser.requestAnimationFrame(tick);
    }

    function onScroll() {
        const y = browser.scrollY || doc.documentElement?.scrollTop || 0;
        const delta = y - lastScrollY;
        lastScrollY = y;
        if (Math.abs(delta) > 0.5) {
            scrollWind = Math.max(-90, Math.min(90, scrollWind + delta * 0.45));
        }
    }

    function onPointerMove(ev) {
        if (ev.pointerType !== 'mouse') return;
        pointerX = ev.clientX;
        pointerY = ev.clientY;
        pointerActive = true;
    }

    function onPointerLeave() {
        pointerActive = false;
    }

    function onPointerDown(ev) {
        if (ev.pointerType === 'mouse') return;
        pointerX = ev.clientX;
        pointerY = ev.clientY;
        touchPulse = 1.4;
    }

    function onResize() {
        browser.clearTimeout(resizeTimer);
        resizeTimer = browser.setTimeout(measure, 150);
    }

    function onVisibility() {
        if (doc.visibilityState === 'hidden') stopLoop();
        else startLoop();
    }

    function onReducedChange(ev) {
        reduced = Boolean(ev.matches);
        if (reduced) {
            stopLoop();
            ctx.clearRect(0, 0, width, height);
            canvas.hidden = true;
        } else {
            canvas.hidden = userPaused;
            startLoop();
        }
    }

    const themeObserver = new browser.MutationObserver(syncThemeVisibility);
    themeObserver.observe(doc.documentElement, {
        attributes: true,
        attributeFilter: ['data-color-scheme'],
    });

    browser.addEventListener('scroll', onScroll, { passive: true });
    browser.addEventListener('pointermove', onPointerMove, { passive: true });
    browser.addEventListener('pointerdown', onPointerDown, { passive: true });
    doc.addEventListener('pointerleave', onPointerLeave, { passive: true });
    browser.addEventListener('resize', onResize, { passive: true });
    browser.visualViewport?.addEventListener('resize', onResize, { passive: true });
    doc.addEventListener('visibilitychange', onVisibility);
    reducedQuery?.addEventListener?.('change', onReducedChange);

    measure();
    canvas.hidden = userPaused || reduced;
    startLoop();

    return {
        gust() {
            if (shouldAnimate()) gustFactor = 1;
        },
        isPaused() {
            return userPaused;
        },
        setPaused(nextPaused) {
            userPaused = Boolean(nextPaused);
            try {
                browser.localStorage?.setItem(STORAGE_KEY, userPaused ? '1' : '0');
            } catch (_) {}
            canvas.hidden = userPaused || reduced;
            if (userPaused) {
                stopLoop();
                ctx.clearRect(0, 0, width, height);
            } else {
                startLoop();
            }
        },
        destroy() {
            stopLoop();
            browser.clearTimeout(resizeTimer);
            themeObserver.disconnect();
            browser.removeEventListener('scroll', onScroll);
            browser.removeEventListener('pointermove', onPointerMove);
            browser.removeEventListener('pointerdown', onPointerDown);
            doc.removeEventListener('pointerleave', onPointerLeave);
            browser.removeEventListener('resize', onResize);
            browser.visualViewport?.removeEventListener('resize', onResize);
            doc.removeEventListener('visibilitychange', onVisibility);
            reducedQuery?.removeEventListener?.('change', onReducedChange);
            canvas.remove();
        },
    };
}

module.exports = { createSnow };
