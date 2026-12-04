const STORAGE_KEY = 'anivoid:snow-paused';

function createSnowSprites(isLight) {
    const rgb = isLight ? '105, 136, 168' : '245, 250, 255';
    const sizes = [8, 14, 24];
    return sizes.map((size, idx) => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return canvas;
        const half = size / 2;
        const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
        if (idx === 0) {
            grad.addColorStop(0, `rgba(${rgb}, 1)`);
            grad.addColorStop(0.55, `rgba(${rgb}, 0.85)`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
        } else if (idx === 1) {
            grad.addColorStop(0, `rgba(${rgb}, 1)`);
            grad.addColorStop(0.45, `rgba(${rgb}, 0.78)`);
            grad.addColorStop(0.75, `rgba(${rgb}, 0.28)`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
        } else {
            grad.addColorStop(0, `rgba(${rgb}, 0.82)`);
            grad.addColorStop(0.38, `rgba(${rgb}, 0.42)`);
            grad.addColorStop(0.72, `rgba(${rgb}, 0.14)`);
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
    let pendingScrollDelta = 0;
    let lastScrollY = browser.scrollY || doc.documentElement?.scrollTop || 0;
    let resizeTimer = 0;

    // Ponteiro (mouse no desktop / pulso leve de toque no mobile)
    let pointerX = -9999;
    let pointerY = -9999;
    let pointerVx = 0;
    let pointerVy = 0;
    let pointerActive = false;
    let touchPulse = 0;

    let currentLight = doc.documentElement?.dataset?.colorScheme === 'light';
    let sprites = createSnowSprites(currentLight);

    // Pool pré-alocado para evitar alocação por frame (Zero-GC)
    const MAX_FLAKES = 112;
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
        if (roll > 0.84) layer = 2; // bokeh primeiro plano
        else if (roll > 0.42) layer = 1; // camada média
        fLayer[i] = layer;

        // No mobile, concentra ligeiramente mais nas laterais para preservar leitura central
        if (isMobile && Math.random() < 0.32) {
            fx[i] = Math.random() < 0.5 ? Math.random() * width * 0.25 : width * (0.75 + Math.random() * 0.25);
        } else {
            fx[i] = Math.random() * width;
        }
        fy[i] = randomY ? Math.random() * height : -14 - Math.random() * (height * 0.14);

        if (layer === 0) {
            fVy[i] = 15 + Math.random() * 11;
            fRadius[i] = 2.8 + Math.random() * 1.6;
            fAlpha[i] = 0.36 + Math.random() * 0.28;
            fAmp[i] = 5 + Math.random() * 6;
            fFreq[i] = 0.34 + Math.random() * 0.3;
        } else if (layer === 1) {
            fVy[i] = 23 + Math.random() * 13;
            fRadius[i] = 4.6 + Math.random() * 2.1;
            fAlpha[i] = 0.58 + Math.random() * 0.3;
            fAmp[i] = 8 + Math.random() * 9;
            fFreq[i] = 0.44 + Math.random() * 0.36;
        } else {
            fVy[i] = 30 + Math.random() * 12;
            fRadius[i] = isMobile ? 7.5 + Math.random() * 3 : 10 + Math.random() * 4.5;
            fAlpha[i] = isMobile ? 0.24 + Math.random() * 0.14 : 0.34 + Math.random() * 0.2;
            fAmp[i] = 11 + Math.random() * 10;
            fFreq[i] = 0.3 + Math.random() * 0.25;
        }

        fBaseVx[i] = -2.5 + Math.random() * 5;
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
        const targetCount = isMobile ? 44 : Math.min(MAX_FLAKES, Math.max(72, Math.round((width * height) / 13500)));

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

        if (gustFactor > 0.005) gustFactor *= Math.pow(0.035, dt);
        else gustFactor = 0;

        if (Math.abs(scrollWind) > 0.05) scrollWind *= Math.pow(0.05, dt);
        else scrollWind = 0;

        if (touchPulse > 0.01) touchPulse *= Math.pow(0.02, dt);
        else touchPulse = 0;

        pointerVx *= 0.85;
        pointerVy *= 0.85;

        const scrollShift = pendingScrollDelta;
        pendingScrollDelta = 0;

        ctx.clearRect(0, 0, width, height);

        const interactRadius = 145;
        const radiusSq = interactRadius * interactRadius;
        const hasForce = pointerActive || touchPulse > 0.02;
        const forceStrength = pointerActive ? 1 : touchPulse;

        for (let i = 0; i < count; i++) {
            const layer = fLayer[i];
            const depthMult = layer === 0 ? 0.5 : layer === 1 ? 1 : 1.55;
            const parallaxFactor = layer === 0 ? 0.12 : layer === 1 ? 0.28 : 0.56;
            const sway = Math.sin(elapsed * fFreq[i] + fPhase[i]) * fAmp[i] * 0.42;

            // Queda leve e natural + rajada de entrada + vento residual do scroll
            const vy = fVy[i] * (1 + gustFactor * 1.9) - scrollWind * depthMult * 0.22;
            const vx = fBaseVx[i] + sway + gustFactor * 42 * depthMult + scrollWind * 0.08 * depthMult;

            if (hasForce) {
                const dx = fx[i] - pointerX;
                const dy = fy[i] - pointerY;
                const d2 = dx * dx + dy * dy;
                if (d2 > 1 && d2 < radiusSq) {
                    const dist = Math.sqrt(d2);
                    const falloff = 1 - dist / interactRadius;
                    const push = falloff * 78 * forceStrength * dt;
                    // Desvio radial + leve corrente de arrasto tangencial do ponteiro
                    fPushX[i] += (dx / dist) * push + pointerVx * falloff * 0.06;
                    fPushY[i] += (dy / dist) * push + pointerVy * falloff * 0.06;
                }
            }

            fPushX[i] *= 0.91;
            fPushY[i] *= 0.91;

            fx[i] += (vx + fPushX[i]) * dt;
            fy[i] += (vy + fPushY[i]) * dt - scrollShift * parallaxFactor;

            if (fx[i] < -20) fx[i] = width + 18;
            else if (fx[i] > width + 20) fx[i] = -18;

            if (fy[i] > height + 22) {
                resetFlake(i, false);
            } else if (fy[i] < -32 && (scrollShift < -1 || scrollWind > 4)) {
                fy[i] = height + 12;
            }

            // Fade suave na entrada pelo topo e saída na base
            let edgeAlpha = 1;
            if (fy[i] < 48) edgeAlpha = Math.max(0, (fy[i] + 12) / 60);
            else if (fy[i] > height - 48) edgeAlpha = Math.max(0, (height + 12 - fy[i]) / 60);

            const twinkle = 0.88 + 0.12 * Math.sin(elapsed * 1.1 + fPhase[i] * 2);
            const alpha = Math.min(1, fAlpha[i] * edgeAlpha * twinkle * (currentLight ? 0.78 : 1));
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
        if (Math.abs(delta) > 0.25) {
            pendingScrollDelta = Math.max(-120, Math.min(120, pendingScrollDelta + delta));
            scrollWind = Math.max(-110, Math.min(110, scrollWind + delta * 0.6));
        }
    }

    function onPointerMove(ev) {
        if (ev.pointerType !== 'mouse') return;
        if (pointerActive) {
            pointerVx = Math.max(-60, Math.min(60, ev.clientX - pointerX));
            pointerVy = Math.max(-60, Math.min(60, ev.clientY - pointerY));
        }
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
        touchPulse = 2.4;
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
