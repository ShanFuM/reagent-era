import { Fragment, useEffect, useRef, useState } from 'react';
import type { LogEntry } from '../engine/battle';
import SoundButton from './SoundButton';

interface Props {
  entries: LogEntry[];
  expanded?: boolean;
  onToggle: () => void;
}

export default function BattleLog({ entries, expanded = false, onToggle }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const lastId = useRef(0);
  const [atLatest, setAtLatest] = useState(true);

  const jumpToLatest = () => {
    const element = list.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    following.current = true;
    setAtLatest(true);
  };

  useEffect(() => {
    const id = entries[entries.length - 1]?.id ?? 0;
    if (id < lastId.current || following.current) jumpToLatest();
    lastId.current = id;
  }, [entries]);

  return (
    <div className={`panel log-panel${expanded ? ' log-expanded' : ''}`}>
      <div className="log-header">
        <div className="panel-label">实验记录</div>
        <SoundButton className="btn-ghost small log-tool" onClick={jumpToLatest} disabled={atLatest}>
          最新
        </SoundButton>
        <SoundButton className="btn-ghost small log-tool" onClick={onToggle}>
          {expanded ? '关闭' : '展开'}
        </SoundButton>
      </div>
      <div
        ref={list}
        className="log"
        role="region"
        aria-label="实验记录，可滚动查看完整历史"
        tabIndex={0}
        onScroll={(event) => {
          const element = event.currentTarget;
          const close = element.scrollHeight - element.clientHeight - element.scrollTop <= 24;
          following.current = close;
          setAtLatest(close);
        }}
      >
        {entries.map((entry, index) => (
          <Fragment key={entry.id}>
            {entries[index - 1]?.turn !== entry.turn && (
              <div className="log-round">第 {entry.turn} 回合</div>
            )}
            <div className={`log-line ${entry.kind}`}>{entry.text}</div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
