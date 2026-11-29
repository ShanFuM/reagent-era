import { useEffect, useRef, useState } from 'react';

const BASE_W = 1600;
const BASE_H = 900;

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
 */
export default function Stage({ children }: { children: React.ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [portrait, setPortrait] = useState(false);
  const [skipHint, setSkipHint] = useState(false);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;

    const measure = () => {
      const vv = window.visualViewport;
      // getBoundingClientRect 返回的是「变换之后」的真实可见尺寸，
      // 比 clientWidth 可靠：预览面板 / iframe / 浏览器缩放都会反映在这里。
      const rect = el.getBoundingClientRect();
      const widths = [rect.width, vv?.width ?? Infinity, window.innerWidth].filter(
        (n) => Number.isFinite(n) && n > 0,
      );
      const heights = [rect.height, vv?.height ?? Infinity, window.innerHeight].filter(
        (n) => Number.isFinite(n) && n > 0,
      );
      const w = Math.min(...widths);
      const h = Math.min(...heights);
      setScale(Math.min(w / BASE_W, h / BASE_H));

      // 只有「设备竖着 + 屏幕窄 + 视口本身不是横的」才提示旋转。
      // 之前只看宽高比，微信等 webview 旋转后仍按竖屏报尺寸，导致提示永远不消失。
      const narrow = Math.min(w, h) < 820;
      const clearlyLandscape = w > h * 1.05;
      setPortrait(narrow && !clearlyLandscape && deviceIsPortrait());
    };

    measure();
    const raf = window.requestAnimationFrame(measure);

    const observer = new ResizeObserver(measure);
    observer.observe(el);

    // 旋转后 webview 常常晚一拍才更新尺寸，补几次延时测量
    const timers: number[] = [];
    const scheduleMeasure = () => {
      measure();
      timers.push(window.setTimeout(measure, 120));
      timers.push(window.setTimeout(measure, 400));
      timers.push(window.setTimeout(measure, 900));
    };

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('orientationchange', scheduleMeasure);
    window.visualViewport?.addEventListener('resize', scheduleMeasure);
    window.visualViewport?.addEventListener('scroll', measure);

    const media = window.matchMedia?.('(orientation: portrait)');
    media?.addEventListener?.('change', scheduleMeasure);
    window.screen?.orientation?.addEventListener?.('change', scheduleMeasure);

    // 最后一道保险：轮询。开销只是一次布局读取，但能兜住不派发事件的 webview
    const poll = window.setInterval(measure, 700);

    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
      window.clearInterval(poll);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('orientationchange', scheduleMeasure);
      window.visualViewport?.removeEventListener('resize', scheduleMeasure);
      window.visualViewport?.removeEventListener('scroll', measure);
      media?.removeEventListener?.('change', scheduleMeasure);
      window.screen?.orientation?.removeEventListener?.('change', scheduleMeasure);
    };
  }, []);

  return (
    <div className="stage-outer" ref={outerRef}>
      {portrait && !skipHint && (
        <div className="rotate-hint">
          <div className="rotate-icon">⟳</div>
          <div>请把手机横过来</div>
          <div className="rotate-sub">试剂纪元 需要横屏才能展开战场</div>
          <button className="rotate-skip" onClick={() => setSkipHint(true)}>
            仍然进入（画面会比较小）
          </button>
        </div>
      )}
      <div className="stage" style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}
