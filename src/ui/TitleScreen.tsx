import type { ReactNode } from 'react';
import SoundButton from './SoundButton';
import { TitlePlayerSprite } from './Sprite';

interface ModeActions {
  campaign: () => void;
  duel: () => void;
  back: () => void;
  opensOnline: boolean;
  opensInWindow?: boolean;
}

export default function TitleScreen({ onStart, modes, audioControl }: {
  onStart: () => void; modes?: ModeActions; audioControl?: ReactNode;
}) {
  return (
    <div className="title-screen">
      {audioControl && <div className="title-tools">{audioControl}</div>}
      <div className="title-inner">
        <div className="title-kicker">2026 波克 AI 游戏创作大赛</div>
        <h1 className="title-main">试剂纪元</h1>
        <div className="title-en">REAGENT ERA</div>
        <p className="title-desc">
          元素灾变之后，配方师们重建了实验站。
          <br />
          深入裂谷远征，与同伴演练，用化学守护文明。
        </p>
        {modes ? <div className="title-mode-menu" aria-label="选择模式">
          <div className="title-actions">
            <SoundButton sound="enter" className="btn-primary title-mode-button" onClick={modes.campaign}>闯关模式</SoundButton>
            <SoundButton sound="enter" className="btn-primary title-mode-button" onClick={modes.duel}>双人对战</SoundButton>
          </div>
          <div className="title-mode-foot">
            <SoundButton sound="back" className="btn-ghost small" onClick={modes.back}>返回</SoundButton>
            {modes.opensOnline && <span>{modes.opensInWindow ? '双人对战需要网络连接，将在本窗口内打开。' : '双人对战将在浏览器中打开在线版。'}</span>}
          </div>
        </div> : <div className="title-actions">
          <SoundButton sound="enter" className="btn-primary big" onClick={onStart}>
            开始实验
          </SoundButton>
        </div>}
        <div className="title-formula">2H₂ + O₂ → 2H₂O</div>
      </div>
      <div className="title-visual">
        <TitlePlayerSprite />
      </div>
      <div className="title-team">化出界限　·　邹梓轩 / 张峻搏</div>
    </div>
  );
}
