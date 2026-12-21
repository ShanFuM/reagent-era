/** 小尺寸触屏使用更轻的实时绘制与音频声部。 */
export function compactDevice(): boolean {
  return typeof window !== 'undefined' && navigator.maxTouchPoints > 0 &&
    Math.min(window.screen.width, window.screen.height, window.innerWidth, window.innerHeight) < 820;
}
