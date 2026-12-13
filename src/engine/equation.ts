import { formatFormula } from './formula.js';

export interface EquationLike {
  reactants: [string, number][];
  products: [string, number][];
  gas?: string[];
  precipitate?: string[];
  colloid?: string[];
  reversible?: boolean;
  condition: string;
  conditionDetail?: string;
}

export function conditionText(r: EquationLike): string {
  return r.conditionDetail ? `${r.condition}（${r.conditionDetail}）` : r.condition;
}

/** 标记由这一次反应的产物信息决定，同一物质可以在不同反应中有不同标记。 */
export function productMark(r: EquationLike, id: string): string {
  if (r.colloid?.includes(id)) return '（胶体）';
  if (r.gas?.includes(id)) return '↑';
  if (r.precipitate?.includes(id)) return '↓';
  return '';
}

export function equationOperator(r: EquationLike): string {
  return r.reversible ? '⇌' : '=';
}

export function equationText(r: EquationLike): string {
  const side = (terms: [string, number][], areProducts: boolean) =>
    terms
      .map(([id, n]) => {
        const coef = n > 1 ? n : '';
        const mark = areProducts ? productMark(r, id) : '';
        return `${coef}${formatFormula(id)}${mark}`;
      })
      .join(' + ');
  return `${side(r.reactants, false)} ${equationOperator(r)} ${side(r.products, true)}`;
}
