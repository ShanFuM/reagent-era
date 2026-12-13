import type { ReactNode } from 'react';
import SoundButton from './SoundButton';
import { TitlePlayerSprite } from './Sprite';

export default function TitleScreen({ onStart, audioControl }: { onStart: () => void; audioControl?: ReactNode }) {
  return (
    <div className="title-screen">
      {audioControl && <div className="title-tools">{audioControl}</div>}
      <div className="title-inner">
        <div className="title-kicker">2026 波克 AI 游戏创作大赛</div>
        <h1 className="title-main">试剂纪元</h1>
        <div className="title-en">REAGENT ERA</div>
        <p className="title-desc">
          你是裂谷里最后一个配方师。
          <br />
          选取试剂、配平方程式，用化学反应击败对手。
        </p>
        <SoundButton sound="enter" className="btn-primary big" onClick={onStart}>
          开始实验
        </SoundButton>
        <div className="title-formula">2H₂ + O₂ → 2H₂O</div>
      </div>
      <div className="title-visual">
        <TitlePlayerSprite />
      </div>
      <div className="title-team">化出界限　·　邹梓轩 / 张峻搏</div>
    </div>
  );
}
