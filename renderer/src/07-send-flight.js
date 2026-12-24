  function sampleFlipCriticalSpring(y0, durSec, startScale, steps = 24) {
    const omega = 5.5 / durSec;
    const vy0 = -0.68 * omega * y0;
    const cy = vy0 + omega * y0;
    const eEnd = Math.exp(-omega * durSec);
    const endY = (y0 + cy * durSec) * eEnd;
    const frames = new Array(steps + 1);
    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      const s = ratio * durSec;
      const e = Math.exp(-omega * s);
      const r3 = ratio * ratio * ratio;
      const y = i === steps ? 0 : (y0 + cy * s) * e - endY * r3;
      const sc = i === steps ? 1 : startScale + (1 - startScale) * (1 - Math.pow(1 - ratio, 2.2));
      frames[i] = { y, sc, ratio };
    }
    return frames;
  }

  function sampleFlipUnderdampedSpring(y0, startScale, steps = 28) {
    const zeta = 0.62;
    const wn = 9.2;
    const wd = wn * Math.sqrt(1 - zeta * zeta);
    const dampingRatio = zeta / Math.sqrt(1 - zeta * zeta);
    const rawEnd = Math.exp(-zeta * wn) * (Math.cos(wd) + dampingRatio * Math.sin(wd));
    const frames = new Array(steps + 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const env = Math.exp(-zeta * wn * t);
      const osc = env * (Math.cos(wd * t) + dampingRatio * Math.sin(wd * t));
      const val = i === steps ? 0 : (osc - rawEnd * Math.pow(t, 3));
      frames[i] = {
        y: y0 * val,
        sc: 1 - (1 - startScale) * val,
        ratio: t
      };
    }
    return frames;
  }

  function markExistingUserBubblesAnimated(root = document) {
    if (!root?.querySelectorAll) return;
    for (const bubble of root.querySelectorAll('[data-testid="user-message-bubble"]')) {
      if (bubble.dataset.aglgBubbleAnimated !== '1') {
        bubble.dataset.aglgBubbleAnimated = '1';
      }
    }
  }

  function shouldUseGlassFlipFilter() {
    if (document.documentElement.dataset.aglgCartoon) return false;
    if (document.documentElement.dataset.aglgUiStyle === 'flat') return false;
    try {
      return !window.matchMedia?.('(prefers-reduced-transparency: reduce)')?.matches;
    } catch {
      return true;
    }
  }

  function buildNativeBubbleFlipSpec(styleId) {
    if (styleId === 'spring') {
      const pts = sampleFlipUnderdampedSpring(38, 0.92, 28);
      return {
        origin: 'center center',
        duration: 340,
        keyframes: pts.map(p => ({
          transform: `translate3d(0, ${p.y.toFixed(2)}px, 0) scale(${p.sc.toFixed(4)})`,
          opacity: p.ratio < 0.24 ? 0.15 + 0.85 * (p.ratio / 0.24) : 1,
          offset: p.ratio
        }))
      };
    }
    if (styleId === 'corner') {
      const pts = sampleFlipUnderdampedSpring(16, 0.82, 26);
      return {
        origin: '100% 100%',
        duration: 290,
        keyframes: pts.map(p => ({
          transform: `translate3d(0, ${p.y.toFixed(2)}px, 0) scale(${p.sc.toFixed(4)})`,
          opacity: p.ratio < 0.26 ? (p.ratio / 0.26) : 1,
          offset: p.ratio
        }))
      };
    }
    if (styleId === 'glass') {
      const useFilter = shouldUseGlassFlipFilter();
      const pts = sampleFlipCriticalSpring(22, 0.28, 0.94, 24);
      return {
        origin: '85% 100%',
        duration: 280,
        keyframes: pts.map(p => {
          const frame = {
            transform: `translate3d(0, ${p.y.toFixed(2)}px, 0) scale(${p.sc.toFixed(4)})`,
            opacity: p.ratio < 0.32 ? (p.ratio / 0.32) : 1,
            offset: p.ratio
          };
          if (useFilter) {
            const blurPx = (1 - Math.min(1, p.ratio / 0.82)) * 5;
            const bright = 1 + (1 - Math.min(1, p.ratio / 0.7)) * 0.12;
            frame.filter = p.ratio >= 0.85
              ? 'blur(0px) brightness(1)'
              : `blur(${blurPx.toFixed(2)}px) brightness(${bright.toFixed(3)})`;
          }
          return frame;
        })
      };
    }
    if (styleId === 'diagonal') {
      const steps = 26;
      const keyframes = new Array(steps + 1);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const easeX = 1 - Math.pow(1 - t, 2.1);
        const easeY = 1 - Math.pow(1 - t, 3.2);
        const arcLift = Math.sin(t * Math.PI) * -5.5;
        const x = i === steps ? 0 : -44 * (1 - easeX);
        const y = i === steps ? 0 : 26 * (1 - easeY) + arcLift;
        const sc = i === steps ? 1 : 0.95 + 0.05 * easeY;
        keyframes[i] = {
          transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`,
          opacity: t < 0.3 ? (t / 0.3) : 1,
          offset: t
        };
      }
      return {
        origin: '70% 100%',
        duration: 270,
        keyframes
      };
    }
    const pts = sampleFlipCriticalSpring(32, 0.23, 0.97, 24);
    return {
      origin: 'center center',
      duration: 230,
      keyframes: pts.map(p => ({
        transform: `translate3d(0, ${p.y.toFixed(2)}px, 0) scale(${p.sc.toFixed(4)})`,
        opacity: p.ratio < 0.35 ? (p.ratio / 0.35) : 1,
        offset: p.ratio
      }))
    };
  }

  function animateNativeUserBubble(bubbleEl) {
    if (!bubbleEl?.isConnected || !state.settings.enabled || isReducedMotion() || typeof bubbleEl.animate !== 'function') {
      return;
    }
    const styleId = state.settings.sendBubbleStyle || 'glass';
    if (styleId === 'off') {
      bubbleEl.dataset.aglgBubbleAnimated = '1';
      return;
    }
    if (bubbleEl.dataset.aglgBubbleAnimated === '1') return;
    bubbleEl.dataset.aglgBubbleAnimated = '1';

    const spec = buildNativeBubbleFlipSpec(styleId);
    const prevOrigin = bubbleEl.style.transformOrigin;
    bubbleEl.style.transformOrigin = spec.origin;
    let anim = null;
    try {
      anim = bubbleEl.animate(spec.keyframes, {
        duration: spec.duration,
        easing: 'linear',
        fill: 'none'
      });
    } catch {
      bubbleEl.style.transformOrigin = prevOrigin;
      return;
    }
    const restoreOrigin = () => {
      if (bubbleEl.isConnected) {
        bubbleEl.style.transformOrigin = prevOrigin;
      }
    };
    anim.onfinish = restoreOrigin;
    anim.oncancel = restoreOrigin;
  }
