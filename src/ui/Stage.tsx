import { useEffect, useRef, useState } from 'react';
import { compactDevice } from '../platform';

const BASE_W = 1600;
const BASE_H = BASE_W * 9 / 16;

/** 设备是不是竖着拿的。优先用 screen.orientation，部分 webview 旋转后不更新视口尺寸。 */
function deviceIsPortrait(): boolean {
  const screenOrientation = window.screen?.orientation;
  if (screenOrientation?.type) {
    return screenOrientation.type.startsWith('portrait');
  }
  if (typeof window.orientation === 'number') {
    return Math.abs(window.orientation) !== 90;
  }
  return window.innerHeight > window.innerWidth;
}

/**
 * 固定 1600×900 画布，等比缩放到容器。
 *
 * 尺寸取自「容器自身」而不是 window：预览面板 / iframe / 浏览器缩放
 * 都会让 window.innerWidth 和真正能看见的区域不一致，按 window 算会整体偏出屏幕。
 * 这里同时取 visualViewport 与元素尺寸的最小值，保证画布一定落在可视区域内。
 *
 * 手机竖屏时不缩成中间一条，而是把整块画布旋转 90° 铺满屏幕 —— 玩家看到的是
 * 横着的界面，自然会去把手机转过来。
 */
export default function Stage({ children }: { children: React.ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ scale: 0.5, rotated: false, compact: false,
    left: '50%', top: '50%' });
  const { scale, rotated, compact, left, top } = layout;
  const [showTip, setShowTip] = useState(false);
  const tipTimer = useRef<number | null>(null);
  const wasRotated = useRef(false);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;

    const measure = () => {
      const vv = window.visualViewport;
      // getBoundingClientRect 返回的是「变换之后」的真实可见尺寸，
      // 比 clientWidth 可靠：预览面板 / iframe / 浏览器缩放都会反映在这里。
      const rect = el.getBoundingClientRect();
      const visibleLeft = Math.max(rect.left, vv?.offsetLeft ?? 0);
      const visibleTop = Math.max(rect.top, vv?.offsetTop ?? 0);
      const visibleRight = Math.min(rect.right, (vv?.offsetLeft ?? 0) + (vv?.width ?? window.innerWidth));
      const visibleBottom = Math.min(rect.bottom, (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight));
      const w = visibleRight - visibleLeft;
      const h = visibleBottom - visibleTop;
      if (w <= 0 || h <= 0) return;

      const narrow = Math.min(w, h) < 820;
      const clearlyLandscape = w > h * 1.05;
      // 竖着拿、屏幕窄、视口本身不是横的 → 旋转铺满
      const portrait = narrow && !clearlyLandscape &&
        (deviceIsPortrait() || (compactDevice() && h > w * 1.05));

      const next = {
        scale: portrait ? Math.min(h / BASE_W, w / BASE_H) : Math.min(w / BASE_W, h / BASE_H),
        rotated: portrait,
        compact: compactDevice() || narrow,
        left: `${(visibleLeft + visibleRight) / 2 - rect.left}px`,
        top: `${(visibleTop + visibleBottom) / 2 - rect.top}px`,
      };
      setLayout((previous) => previous.scale === next.scale && previous.rotated === next.rotated &&
        previous.compact === next.compact && previous.left === next.left && previous.top === next.top ? previous : next);
    };

    measure();
    let frame: number | undefined;
    const queueMeasure = () => {
      if (frame !== undefined) return;
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        measure();
      });
    };

    const observer = new ResizeObserver(queueMeasure);
    observer.observe(el);

    // 旋转后 webview 常常晚一拍才更新尺寸，补几次延时测量
    let timers: number[] = [];
    const scheduleMeasure = () => {
      queueMeasure();
      timers.forEach((timer) => window.clearTimeout(timer));
      timers = [120, 400, 900].map((delay) => window.setTimeout(queueMeasure, delay));
    };

    window.addEventListener('resize', queueMeasure);
    window.addEventListener('orientationchange', scheduleMeasure);
    window.visualViewport?.addEventListener('resize', queueMeasure);
    window.visualViewport?.addEventListener('scroll', queueMeasure);

    const media = window.matchMedia?.('(orientation: portrait)');
    media?.addEventListener?.('change', scheduleMeasure);
    window.screen?.orientation?.addEventListener?.('change', scheduleMeasure);

    // 最后一道保险：轮询。开销只是一次布局读取，但能兜住不派发事件的 webview
    const poll = window.setInterval(() => {
      if (!document.hidden && navigator.maxTouchPoints > 0) queueMeasure();
    }, 1500);

    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      observer.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
      window.clearInterval(poll);
      window.removeEventListener('resize', queueMeasure);
      window.removeEventListener('orientationchange', scheduleMeasure);
      window.visualViewport?.removeEventListener('resize', queueMeasure);
      window.visualViewport?.removeEventListener('scroll', queueMeasure);
      media?.removeEventListener?.('change', scheduleMeasure);
      window.screen?.orientation?.removeEventListener?.('change', scheduleMeasure);
    };
  }, []);

  // 第一次进入竖屏时给一条短提示，几秒后自动消失，不挡操作
  useEffect(() => {
    if (rotated && !wasRotated.current) {
      wasRotated.current = true;
      setShowTip(true);
      if (tipTimer.current) window.clearTimeout(tipTimer.current);
      tipTimer.current = window.setTimeout(() => setShowTip(false), 6000);
    }
    if (!rotated) {
      wasRotated.current = false;
      setShowTip(false);
    }
  }, [rotated]);

  useEffect(() => {
    return () => {
      if (tipTimer.current) window.clearTimeout(tipTimer.current);
    };
  }, []);

  return (
    <div className="stage-outer" ref={outerRef}>
      <div
        className={`stage${compact ? ' compact-stage' : ''}`}
        style={{
          width: BASE_W,
          height: BASE_H,
          left,
          top,
          transform: `translate(-50%, -50%) rotate(${rotated ? 90 : 0}deg) scale(${scale})`,
        }}
      >
        {children}
      </div>
      {rotated && showTip && (
        <div className="rotate-tip">
          <span className="rotate-tip-icon">↻</span>
          横过来玩更舒服
        </div>
      )}
    </div>
  );
}
