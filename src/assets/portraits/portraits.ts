import formulatorA from './formulator-a.webp';
import selectedC from './selected-c.webp';
import sharedC from './shared-c.webp';
import juniorC from './junior-c.webp';
import seniorC from './senior-c.webp';
import bossesC from './bosses-c.webp';

/** 图集像素尺寸及精灵裁切区域 [x, y, width, height]。 */
export interface Portrait {
  src: string;
  width: number;
  height: number;
  frame: readonly [number, number, number, number];
}

export const playerPortrait: Portrait = { src: formulatorA, width: 512, height: 768, frame: [51, 19, 393, 730] };

export const enemyPortraits: Readonly<Partial<Record<number, Portrait>>> = {
  1: { src: selectedC, width: 1400, height: 467, frame: [69, 37, 363, 402] },
  2: { src: selectedC, width: 1400, height: 467, frame: [543, 111, 312, 306] },
  3: { src: sharedC, width: 1200, height: 800, frame: [14, 42, 386, 321] },
  4: { src: sharedC, width: 1200, height: 800, frame: [423, 1, 371, 391] },
  5: { src: sharedC, width: 1200, height: 800, frame: [866, 0, 275, 398] },
  6: { src: sharedC, width: 1200, height: 800, frame: [105, 400, 220, 389] },
  7: { src: sharedC, width: 1200, height: 800, frame: [443, 400, 283, 398] },
  8: { src: sharedC, width: 1200, height: 800, frame: [821, 427, 340, 322] },
  9: { src: bossesC, width: 1200, height: 1200, frame: [28, 34, 372, 360] },
  10: { src: bossesC, width: 1200, height: 1200, frame: [407, 35, 383, 352] },
  11: { src: bossesC, width: 1200, height: 1200, frame: [800, 17, 376, 383] },
  12: { src: selectedC, width: 1400, height: 467, frame: [1014, 14, 286, 429] },
  101: { src: juniorC, width: 1200, height: 800, frame: [24, 83, 367, 274] },
  102: { src: juniorC, width: 1200, height: 800, frame: [416, 50, 372, 315] },
  103: { src: juniorC, width: 1200, height: 800, frame: [823, 35, 351, 343] },
  104: { src: juniorC, width: 1200, height: 800, frame: [45, 409, 318, 358] },
  105: { src: juniorC, width: 1200, height: 800, frame: [410, 477, 381, 232] },
  106: { src: juniorC, width: 1200, height: 800, frame: [816, 441, 362, 312] },
  107: { src: seniorC, width: 1200, height: 800, frame: [25, 3, 375, 370] },
  108: { src: seniorC, width: 1200, height: 800, frame: [433, 4, 324, 369] },
  201: { src: seniorC, width: 1200, height: 800, frame: [800, 52, 383, 294] },
  202: { src: seniorC, width: 1200, height: 800, frame: [35, 400, 339, 375] },
  203: { src: seniorC, width: 1200, height: 800, frame: [404, 400, 375, 345] },
  204: { src: seniorC, width: 1200, height: 800, frame: [801, 403, 372, 355] },
  301: { src: bossesC, width: 1200, height: 1200, frame: [33, 422, 364, 357] },
  302: { src: bossesC, width: 1200, height: 1200, frame: [426, 416, 352, 364] },
  303: { src: bossesC, width: 1200, height: 1200, frame: [808, 416, 368, 362] },
  304: { src: bossesC, width: 1200, height: 1200, frame: [51, 801, 326, 382] },
};
