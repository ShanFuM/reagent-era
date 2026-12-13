import type { Reaction } from '../engine/data';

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
