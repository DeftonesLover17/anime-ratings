// Transição vetorial exclusiva do símbolo e renderizador compartilhado.
// Splits ANIVOID_SYMBOL_PATH_D into proportional subpaths and renders via Path2D
// so razor blades trace cleanly on screen and stay sharp up to a 22x fly-through.

const ANIVOID_SYMBOL_PATH_D =
    'M300.53 560.95C301.41 559.96 317.98 544.90 322.54 540.95C325.95 538.00 335.30 529.76 339.50 526.01C341.88 523.88 344.81 521.32 346.00 520.32C348.71 518.05 353.74 513.69 361.36 507.00C364.60 504.16 368.80 500.47 370.71 498.81C372.61 497.14 376.64 493.61 379.67 490.95C382.69 488.29 386.68 484.85 388.52 483.31C390.37 481.76 395.17 477.63 399.19 474.11C403.21 470.60 408.54 465.95 411.03 463.78C419.24 456.62 433.83 443.78 444.02 434.75C452.67 427.07 455.16 424.85 459.52 420.87C461.55 419.01 465.52 415.40 468.33 412.83C498.74 385.15 507.54 376.08 526.04 353.33C541.72 334.06 552.17 316.02 555.31 302.83C556.60 297.45 556.79 296.09 556.77 292.50C556.70 274.67 539.41 270.39 510.78 281.11C503.95 283.67 504.21 283.55 489.33 290.74C485.39 292.65 477.29 296.73 471.33 299.82C449.92 310.93 450.67 310.56 450.67 310.00C450.67 309.62 453.22 307.94 460.50 303.50C468.14 298.84 478.45 292.48 481.17 290.74C505.65 275.06 514.69 268.69 527.17 258.32C569.91 222.81 575.23 195.57 543.52 174.52C532.84 167.42 520.80 163.03 506.91 161.16C504.93 160.90 502.99 160.51 502.59 160.29L501.86 159.90 502.68 159.59C503.93 159.11 515.43 159.85 522.17 160.85C524.00 161.13 527.03 161.57 528.90 161.84C533.92 162.56 545.50 165.29 553.00 167.52C566.74 171.61 581.62 177.14 591.50 181.82C594.63 183.31 604.99 188.00 605.15 188.00C605.21 188.00 606.55 188.60 608.13 189.33C609.70 190.07 611.93 191.03 613.08 191.47C614.23 191.92 616.59 192.87 618.33 193.59C626.77 197.07 643.10 202.15 650.17 203.49C651.82 203.80 654.22 204.26 655.50 204.50C656.78 204.74 658.51 205.05 659.33 205.18C660.16 205.31 661.21 205.61 661.67 205.85L662.50 206.28 661.90 206.52C660.71 206.98 650.46 206.42 631.33 204.85C621.19 204.02 619.26 203.96 615.17 204.32C597.88 205.85 606.19 220.30 626.96 224.83C643.71 228.47 665.96 225.94 686.72 218.03C693.26 215.53 708.73 206.88 713.67 202.96C714.31 202.44 717.96 199.69 721.78 196.83C728.72 191.64 730.48 190.24 739.16 183.00C741.69 180.89 745.66 177.59 747.98 175.67C750.31 173.74 753.49 171.04 755.05 169.67C758.49 166.64 763.34 162.47 766.50 159.81C769.01 157.70 774.86 152.33 782.79 144.85C789.77 138.26 811.49 115.58 819.67 106.33C821.22 104.59 823.99 101.52 825.84 99.50C827.68 97.48 830.45 94.41 831.99 92.67C833.53 90.92 836.08 88.08 837.65 86.35C839.22 84.62 842.15 81.38 844.17 79.16C848.46 74.42 857.14 64.72 859.71 61.78C868.82 51.37 875.30 44.00 877.69 41.34C881.00 37.66 886.54 31.33 891.99 24.96C895.96 20.34 898.33 17.89 898.60 18.15C898.96 18.51 896.62 21.73 889.91 30.10C888.85 31.42 885.17 36.15 881.74 40.62C875.22 49.09 871.09 54.44 866.35 60.54C848.35 83.72 828.14 112.42 817.44 130.00C775.91 198.29 772.26 235.50 804.95 257.28C809.43 260.27 818.29 265.00 819.40 265.00C819.66 265.00 820.01 265.13 820.18 265.28C820.51 265.57 824.88 267.19 827.83 268.12C828.75 268.41 830.47 268.96 831.66 269.35C853.17 276.34 885.29 278.44 918.50 275.01C931.51 273.67 946.41 271.65 953.27 270.29C954.24 270.10 955.89 269.81 956.93 269.65C957.98 269.49 960.03 269.12 961.50 268.84C972.19 266.75 978.99 265.35 982.50 264.52C984.33 264.09 987.03 263.47 988.50 263.16C989.97 262.85 991.48 262.47 991.87 262.32C992.26 262.17 993.31 261.95 994.21 261.82C995.10 261.69 997.26 261.21 999.00 260.76C1002.36 259.88 1004.44 259.37 1009.00 258.32C1010.56 257.96 1012.66 257.44 1013.67 257.17C1014.68 256.91 1016.70 256.39 1018.17 256.04C1019.63 255.68 1021.96 255.10 1023.33 254.73C1024.71 254.37 1026.88 253.90 1028.17 253.69C1029.45 253.48 1030.76 253.23 1031.08 253.13C1031.40 253.03 1031.67 253.12 1031.67 253.31C1031.67 253.51 1031.42 253.67 1031.12 253.67C1030.82 253.67 1029.96 253.95 1029.20 254.30C1027.14 255.24 1025.39 255.89 1023.17 256.52C1020.90 257.15 1019.59 257.55 1011.17 260.17C1005.76 261.85 1001.27 263.27 997.50 264.51C996.77 264.75 994.59 265.42 992.67 266.00C987.64 267.52 986.83 267.78 980.17 269.96C976.87 271.04 973.04 272.26 971.67 272.67C970.29 273.08 967.44 273.98 965.33 274.67C963.23 275.36 959.02 276.70 956.00 277.66C952.98 278.61 948.85 279.96 946.83 280.66C942.48 282.17 938.40 283.52 936.33 284.16C933.88 284.91 915.27 291.29 914.00 291.82C913.36 292.08 910.51 293.14 907.67 294.18C888.92 301.00 865.22 311.44 852.83 318.32C842.65 323.99 840.68 325.15 833.17 329.93C827.55 333.51 817.50 340.72 814.41 343.39C812.12 345.36 811.75 344.45 813.64 341.52C815.82 338.17 816.44 336.26 816.46 332.82L816.48 329.81 815.51 327.87C810.45 317.89 782.50 312.86 750.17 316.11C731.29 318.01 718.42 320.06 697.67 324.47C664.94 331.42 627.44 344.56 594.83 360.50C591.35 362.20 587.60 364.03 586.50 364.57C582.45 366.54 567.78 374.13 566.00 375.17C564.99 375.77 561.39 377.75 558.00 379.59C554.61 381.42 549.46 384.29 546.56 385.96C543.66 387.63 541.23 389.00 541.17 389.00C540.76 389.00 513.02 405.71 506.26 410.03C503.56 411.76 499.21 414.51 496.59 416.14C486.95 422.17 467.43 435.32 453.50 445.17C450.64 447.18 446.07 450.41 443.33 452.33C432.11 460.23 408.30 477.92 385.38 495.39C382.33 497.71 377.78 501.16 375.28 503.06C371.39 505.99 362.92 512.55 355.95 518.02C354.91 518.83 352.06 521.07 349.61 522.98C347.17 524.90 343.44 527.83 341.33 529.50C339.23 531.17 335.25 534.31 332.50 536.47C329.75 538.62 326.60 541.12 325.50 542.00C324.40 542.89 321.19 545.46 318.37 547.72C315.55 549.98 311.05 553.60 308.37 555.77C302.00 560.91 298.54 563.20 300.53 560.95ZM635.83 329.49C643.77 328.71 648.69 327.85 658.83 325.49C670.68 322.73 686.91 316.25 699.45 309.26C701.13 308.33 703.33 307.11 704.33 306.57C714.21 301.18 729.55 289.14 739.71 278.78C747.65 270.70 757.67 256.39 757.67 253.15C757.67 252.46 758.14 252.37 741.00 256.46C738.34 257.10 734.74 257.93 733.00 258.32C731.26 258.71 728.93 259.23 727.83 259.49C726.73 259.75 723.73 260.43 721.17 261.01C717.40 261.85 709.73 263.64 706.17 264.51C705.80 264.60 703.40 265.13 700.83 265.69C698.27 266.24 693.02 267.45 689.17 268.37C681.33 270.24 678.49 270.91 673.17 272.14C671.15 272.61 666.88 273.61 663.67 274.37C660.46 275.13 656.93 275.95 655.83 276.20C652.45 276.97 646.09 278.52 640.50 279.94C637.57 280.68 633.07 281.81 630.50 282.45C621.48 284.70 613.94 286.67 609.24 288.01C606.63 288.75 603.97 289.50 603.33 289.68C601.98 290.04 593.27 292.51 590.83 293.22C589.92 293.49 588.87 293.79 588.50 293.88C583.36 295.21 581.96 295.93 581.09 297.67C570.18 319.68 594.17 333.63 635.83 329.49ZM588.89 288.63C590.38 288.06 595.92 286.51 607.33 283.48C609.08 283.02 610.95 282.49 611.50 282.32C612.05 282.14 615.95 281.08 620.17 279.96C624.38 278.84 630.53 277.20 633.83 276.31C637.13 275.43 641.63 274.24 643.83 273.67C646.03 273.10 649.41 272.19 651.33 271.65C655.49 270.49 657.15 270.05 662.67 268.63C668.23 267.21 676.54 265.01 685.17 262.68C687.18 262.14 690.11 261.38 691.67 261.00C693.22 260.62 695.55 260.02 696.83 259.66C698.12 259.30 700.89 258.54 703.00 257.98C707.54 256.75 712.25 255.45 714.33 254.84C715.89 254.38 719.17 253.48 724.00 252.18C725.56 251.77 729.08 250.80 731.83 250.05C734.58 249.29 738.56 248.20 740.67 247.63C742.78 247.06 745.17 246.38 746.00 246.13C746.83 245.87 750.05 244.97 753.17 244.12C760.88 242.02 760.70 242.16 760.02 238.46C757.76 226.16 739.59 220.08 712.67 222.60C708.18 223.02 706.81 223.23 697.67 224.84C662.97 230.94 621.20 252.15 597.14 275.88C592.37 280.59 586.33 287.68 586.33 288.58C586.33 289.10 587.64 289.12 588.89 288.63Z';

const SYMBOL_SUBPATH_LENGTHS = [2760, 430, 400];

function createSymbolSubpaths(Path2DCtor, pathD = ANIVOID_SYMBOL_PATH_D) {
    if (typeof Path2DCtor !== 'function') return null;
    const parts = pathD.split(/(?=M)/);
    const compound = new Path2DCtor(pathD);
    const subpaths = parts.map((d, index) => ({
        path: new Path2DCtor(d),
        length: SYMBOL_SUBPATH_LENGTHS[index] || 1200,
        delay: index === 0 ? 0 : 0.16,
    }));
    return { compound, subpaths };
}

function renderSymbolCanvasFrame(ctx, assets, state, opts = {}) {
    if (!ctx || !assets) return;
    const fill = state.fill ?? 0;
    const trace = state.trace ?? 0;
    const alpha = state.alpha ?? 1;
    if (alpha <= 0.01) return;

    const fillColor = opts.fillColor || '#FF5738';
    const traceColor = opts.traceColor || fillColor;
    const lineWidth = opts.lineWidth || 3.5;

    if (fill > 0.01) {
        ctx.save();
        ctx.globalAlpha = alpha * fill;
        ctx.fillStyle = fillColor;
        ctx.fill(assets.compound, 'evenodd');
        ctx.restore();
    }

    const traceAlpha = Math.max(0, 1 - fill * 0.85) * alpha;
    if (traceAlpha > 0.01 && trace > 0) {
        ctx.save();
        ctx.globalAlpha = traceAlpha;
        ctx.strokeStyle = traceColor;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        if (opts.glowBlur) {
            ctx.shadowColor = traceColor;
            ctx.shadowBlur = opts.glowBlur * (1 - fill * 0.7);
        }
        for (const sub of assets.subpaths) {
            const span = Math.max(0.01, 1 - sub.delay);
            const progress = Math.max(0, Math.min(1, (trace - sub.delay) / span));
            if (progress <= 0) continue;
            ctx.setLineDash([sub.length, sub.length]);
            ctx.lineDashOffset = sub.length * (1 - progress);
            ctx.stroke(sub.path);
        }
        ctx.setLineDash([]);
        ctx.restore();
    }
}

function createSymbolTransition(browser) {
    const doc = browser.document;
    let overlay = null;
    let canvas = null;
    let ctx = null;
    let symbolAssets = null;
    let activeTimeline = null;
    let pendingUpdate = null;
    let applied = false;

    function resolveSymbolColor() {
        try {
            const val = browser.getComputedStyle(doc.documentElement).getPropertyValue('--av-accent').trim();
            if (val) return val;
        } catch (_) {}
        return '#FF5738';
    }

    function ensureOverlay() {
        if (overlay && overlay.isConnected) return true;
        if (!doc?.body || typeof doc.createElement !== 'function') return false;
        overlay = doc.getElementById('av-symbol-transition');
        if (!overlay) {
            overlay = doc.createElement('div');
            overlay.id = 'av-symbol-transition';
            overlay.className = 'av-symbol-transition';
            overlay.setAttribute('aria-hidden', 'true');
            overlay.hidden = true;
            overlay.innerHTML =
                '<div class="av-st-curtain"></div>' +
                '<canvas class="av-st-canvas"></canvas>';
            doc.body.appendChild(overlay);
        }
        canvas = overlay.querySelector('.av-st-canvas');
        const Path2DCtor = typeof browser.Path2D === 'function'
            ? browser.Path2D
            : (typeof Path2D === 'function' ? Path2D : null);
        if (canvas && Path2DCtor && canvas.getContext) {
            ctx = canvas.getContext('2d');
            symbolAssets = symbolAssets || createSymbolSubpaths(Path2DCtor);
        }
        return true;
    }

    function canAnimate(animate) {
        if (!animate || !browser.gsap || typeof browser.gsap.timeline !== 'function') return false;
        try {
            if (browser.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
            const splash = doc.getElementById('splash-screen');
            if (splash && browser.getComputedStyle(splash).display !== 'none') return false;
        } catch (_) {
            return false;
        }
        return ensureOverlay() && Boolean(ctx && symbolAssets);
    }

    function resetVisuals() {
        if (!overlay) return;
        overlay.hidden = true;
        const curtain = overlay.querySelector('.av-st-curtain');
        if (curtain) curtain.style.opacity = '';
        const detail = doc.getElementById('anime-detail-page');
        if (detail) {
            detail.style.transform = '';
            detail.style.transformOrigin = '';
        }
    }

    function cancel() {
        if (activeTimeline) {
            try { activeTimeline.kill(); } catch (_) {}
            activeTimeline = null;
        }
        if (pendingUpdate && !applied) {
            applied = true;
            const fn = pendingUpdate;
            pendingUpdate = null;
            try { fn(); } catch (_) {}
        } else {
            pendingUpdate = null;
        }
        resetVisuals();
    }

    function play(update) {
        cancel();
        if (!canAnimate(true)) {
            update();
            return;
        }

        const vw = Math.max(browser.innerWidth || 1280, 320);
        const vh = Math.max(browser.innerHeight || 800, 320);
        const dpr = Math.min(browser.devicePixelRatio || 1, 2);
        canvas.width = Math.round(vw * dpr);
        canvas.height = Math.round(vh * dpr);

        const baseFit = Math.min(vw * 0.48, 520) / 775;
        const symbolColor = resolveSymbolColor();
        const anim = { scale: 1.18, angle: -8, trace: 0, fill: 0, alpha: 1 };
        const curtain = overlay.querySelector('.av-st-curtain');
        const cx = 279 + 775 / 2;
        const cy = 584 / 2;

        const drawFrame = () => {
            if (!ctx || !symbolAssets) return;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            if (anim.alpha <= 0.01) return;
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.translate(vw / 2, vh / 2);
            ctx.rotate((anim.angle * Math.PI) / 180);
            ctx.scale(baseFit * anim.scale, baseFit * anim.scale);
            ctx.translate(-cx, -cy);
            renderSymbolCanvasFrame(ctx, symbolAssets, anim, {
                fillColor: symbolColor,
                traceColor: symbolColor,
                lineWidth: Math.max(2.2, 4.8 / Math.max(anim.scale, 0.8)),
                glowBlur: 10,
            });
            ctx.restore();
        };

        overlay.hidden = false;
        pendingUpdate = update;
        applied = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        browser.gsap.set(curtain, { opacity: 0 });

        const applyDetail = () => {
            if (applied || typeof pendingUpdate !== 'function') return;
            applied = true;
            const fn = pendingUpdate;
            pendingUpdate = null;
            fn();
            const detail = doc.getElementById('anime-detail-page');
            if (detail) {
                detail.classList.remove('av-detail-entering');
                browser.gsap.set(detail, { scale: 1.04, transformOrigin: '50% 35%' });
            }
        };

        const revealDetailLanding = () => {
            const detail = doc.getElementById('anime-detail-page');
            if (!detail) return;
            browser.gsap.to(detail, {
                scale: 1,
                duration: 0.68,
                ease: 'expo.out',
                clearProps: 'transform,transformOrigin',
            });
        };

        activeTimeline = browser.gsap.timeline({
            onComplete: () => {
                activeTimeline = null;
                resetVisuals();
            },
        });

        activeTimeline
            // Act 1: Dark backdrop seals cleanly so the contour drawing reads with full contrast
            .to(curtain, { opacity: 1, duration: 0.22, ease: 'power2.out' }, 0)
            // Swap DOM silently behind solid dark stage once closed
            .call(applyDetail, null, 0.24)
            // Act 2: Proportional subpath stroke forms all razor blades & void eye before solid fill
            .to(anim, { trace: 1, duration: 0.72, ease: 'power2.inOut', onUpdate: drawFrame }, 0.18)
            .to(anim, { scale: 1.0, angle: -1, duration: 0.72, ease: 'expo.out', onUpdate: drawFrame }, 0.18)
            .to(anim, { fill: 1, scale: 0.96, angle: 0, duration: 0.30, ease: 'expo.out', onUpdate: drawFrame }, 0.76)
            // Act 3: Clean fly-through surge + seamless opacity crossfade into detail page (zero center iris hole)
            .call(revealDetailLanding, null, 1.18)
            .to(anim, { scale: 22, angle: 12, duration: 0.68, ease: 'expo.inOut', onUpdate: drawFrame }, 1.18)
            .to(anim, { alpha: 0, duration: 0.34, ease: 'power2.in', onUpdate: drawFrame }, 1.44)
            .to(curtain, { opacity: 0, duration: 0.54, ease: 'power2.inOut' }, 1.24);
    }

    const isActive = () => Boolean(activeTimeline);

    return { canAnimate, play, cancel, isActive };
}

module.exports = {
    ANIVOID_SYMBOL_PATH_D,
    createSymbolSubpaths,
    renderSymbolCanvasFrame,
    createSymbolTransition,
};
