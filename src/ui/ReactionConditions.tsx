import type { Reaction } from '../engine/data';
import { conditionText } from '../engine/equation';

export function ReactionConditionLabel({ reaction }: { reaction: Reaction }) {
  if (reaction.condition === '常温' && !reaction.conditionDetail?.trim()) return null;
  return (
    <div className="reaction-condition-label">
      <span>反应条件</span>
      <strong>{conditionText(reaction)}</strong>
    </div>
  );
}

export function ReactionTypeLabel({ reaction }: { reaction: Reaction }) {
  return <span className="tag reaction-type-label">{reaction.type}</span>;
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
