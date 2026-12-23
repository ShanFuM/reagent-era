import type { Reaction } from '../engine/data';
import { conditionText } from '../engine/equation';

export function ReactionConditionLabel({ reaction, showType = false }: { reaction: Reaction; showType?: boolean }) {
  return (
    <div className="reaction-condition-label">
      <span>反应条件</span>
      <strong>{conditionText(reaction)}</strong>
      {showType && <small>{reaction.type}</small>}
    </div>
  );
}

export default function ReactionConditions({ reaction }: { reaction: Reaction }) {
  if (!reaction.otherConditions?.length) return null;
  return (
    <div className="reaction-conditions">
      <strong>其他条件与产物</strong>
      <dl>
        {reaction.otherConditions.map(({ condition, outcome }) => (
          <div key={condition}>
            <dt>{condition}</dt>
            <dd>{outcome}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
