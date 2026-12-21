"""Generate diverse, validated PvP deals from the authored reaction catalog."""

import json
import random
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HAND_SIZE = 9
ROUNDS = 8
DECK_COUNT = 128
MIN_DECK_APPEARANCES = 4
MIN_HAND_OPTIONS = 8
MIN_MATCH_OPTIONS = 100

reactions = json.loads((ROOT / "data/reactions.json").read_text(encoding="utf-8"))
substances = json.loads((ROOT / "data/substances.json").read_text(encoding="utf-8"))
reaction_ids = list(reactions)
reaction_types = [reaction["type"] for reaction in reactions.values()]

# The same card signature as lookupListedReaction; aliases count as the same equation.
card_variants = {}
for index, reaction in enumerate(reactions.values()):
    for cards in [[term[0] for term in reaction["reactants"]], *reaction.get("cardAliases", [])]:
        if 1 <= len(cards) <= 3 and len(set(cards)) == len(cards) and all(card in substances for card in cards):
            card_variants[tuple(sorted(cards))] = index

reagents = sorted({card for cards in card_variants for card in cards})
reagent_bits = {card: 1 << index for index, card in enumerate(reagents)}
variants = [(index, sum(reagent_bits[card] for card in cards)) for cards, index in card_variants.items()]
all_reactions = (1 << len(reactions)) - 1
all_reagents = (1 << len(reagents)) - 1


def reaction_mask(predicate):
    return sum(1 << index for index, reaction in enumerate(reactions.values()) if predicate(reaction))


ELECTROLYSIS = reaction_mask(lambda reaction: reaction["condition"] == "通电")
NEUTRALISATION = reaction_mask(lambda reaction: reaction["type"] == "中和")
GAS = reaction_mask(lambda reaction: bool(reaction.get("gas")))


def options_for(hand):
    options = 0
    for reaction_index, cards in variants:
        if hand & cards == cards:
            options |= 1 << reaction_index
    return options


def build_hand(anchor, used_reactions, used_reagents, rng):
    """Grow a hand around one real reaction, forbidding every earlier equation."""
    hand = anchor
    if options_for(hand) & used_reactions:
        return None
    type_weights = {kind: rng.uniform(.8, 1.4) for kind in sorted(set(reaction_types))}
    bias = [rng.uniform(.1, 1.2) + .4 * (not used_reagents & (1 << index)) for index in range(len(reagents))]

    while hand.bit_count() < HAND_SIZE:
        known = options_for(hand)
        direct = [0.0] * len(reagents)
        partial = [0.0] * len(reagents)
        forbidden = 0
        for reaction_index, cards in variants:
            if known & (1 << reaction_index):
                continue
            missing = cards & ~hand
            count = missing.bit_count()
            if not count:
                continue
            if used_reactions & (1 << reaction_index):
                if count == 1:
                    forbidden |= missing
                continue
            # Favour cards that complete an equation, with smaller credit for near-combinations.
            weight = type_weights[reaction_types[reaction_index]] * {1: 1, 2: .12, 3: .025}[count]
            while missing:
                bit = missing & -missing
                missing -= bit
                index = bit.bit_length() - 1
                if count == 1:
                    direct[index] += weight
                else:
                    partial[index] += weight

        choices = [index for index in range(len(reagents)) if not (hand | forbidden) & (1 << index)]
        if not choices:
            return None
        choices.sort(key=lambda index: direct[index] * 1.6 + partial[index] + bias[index] + rng.random() * .6, reverse=True)
        hand |= 1 << rng.choice(choices[:min(1 + rng.randrange(3), len(choices))])

    options = options_for(hand)
    kinds = {kind for index, kind in enumerate(reaction_types) if options & (1 << index)}
    if options & used_reactions or options.bit_count() < MIN_HAND_OPTIONS or len(kinds) < 3:
        return None
    return hand, options


def build_deck(rng, coverage_met):
    selected = []
    used_reactions = 0
    used_reagents = 0
    for slot in range(ROUNDS):
        electrolysis = sum(bool(options & ELECTROLYSIS) for _, options in selected)
        neutralisation = sum(bool(options & NEUTRALISATION) for _, options in selected)
        gas = sum(bool(options & GAS) for _, options in selected)
        required = 0
        if slot:
            if electrolysis < 2:
                required = ELECTROLYSIS
            elif neutralisation < 3:
                required = NEUTRALISATION
            elif gas < 3:
                required = GAS

        anchors = [(index, mask) for index, mask in variants
                   if not used_reactions & (1 << index) and (not required or required & (1 << index))]
        rng.shuffle(anchors)
        if slot == 0 and coverage_met != all_reactions:
            anchors = [item for item in anchors if not coverage_met & (1 << item[0])] or anchors

        candidates = []
        for _, anchor in anchors[:45]:
            hand = build_hand(anchor, used_reactions, used_reagents, rng)
            if hand:
                candidates.append(hand)
            if len(candidates) >= 5:
                break
        if not candidates:
            return None

        # Cover uncommon equations across the library, while keeping a wide reagent mix in each deck.
        candidates.sort(key=lambda item: (item[1] & ~coverage_met).bit_count() * 2 + item[1].bit_count() * .35
                        + (item[0] & ~used_reagents).bit_count() * .7 + rng.random() * 3, reverse=True)
        hand, options = candidates[0]
        selected.append((hand, options))
        used_reactions |= options
        used_reagents |= hand

    if (used_reactions.bit_count() < MIN_MATCH_OPTIONS
            or sum(bool(options & ELECTROLYSIS) for _, options in selected) < 2
            or sum(bool(options & NEUTRALISATION) for _, options in selected) < 3
            or sum(bool(options & GAS) for _, options in selected) < 3):
        return None
    return selected, used_reactions, used_reagents


def main():
    rng = random.Random(9621)
    decks = []
    signatures = set()
    covered = 0
    coverage_met = 0
    appearances = [0] * len(reactions)
    card_coverage = 0
    option_counts = []
    match_counts = []
    for _ in range(2000):
        deck = build_deck(rng, coverage_met)
        if not deck:
            continue
        selected, equations, cards = deck
        signature = tuple(sorted(hand for hand, _ in selected))
        if signature in signatures:
            continue
        signatures.add(signature)
        covered |= equations
        for index in range(len(reactions)):
            if equations & (1 << index):
                appearances[index] += 1
                if appearances[index] >= MIN_DECK_APPEARANCES:
                    coverage_met |= 1 << index
        card_coverage |= cards
        option_counts.extend(options.bit_count() for _, options in selected)
        match_counts.append(equations.bit_count())
        decks.append([[card for index, card in enumerate(reagents) if hand & (1 << index)] for hand, _ in selected])
        if len(decks) >= DECK_COUNT and coverage_met == all_reactions and card_coverage == all_reagents:
            break

    if len(decks) < DECK_COUNT or coverage_met != all_reactions or card_coverage != all_reagents:
        missing = [rid for index, rid in enumerate(reaction_ids) if not coverage_met & (1 << index)]
        raise RuntimeError(f"Incomplete deck coverage: {len(decks)} decks, missing reactions: {missing}")

    # One complete match per line, with no generated reaction definitions.
    output = ROOT / "data/duel-decks.json"
    output.write_text("[\n" + ",\n".join("  " + json.dumps(deck, ensure_ascii=False, separators=(",", ":")) for deck in decks)
                      + "\n]\n", encoding="utf-8")
    print(f"{len(decks)} decks, {card_coverage.bit_count()} reagents, {covered.bit_count()} reactions, "
          f"at least {min(appearances)} decks/reaction; "
          f"{min(option_counts)}–{max(option_counts)} options/round, {min(match_counts)}–{max(match_counts)} per match")


if __name__ == "__main__":
    main()
