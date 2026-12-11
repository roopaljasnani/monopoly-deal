import { PROPERTY_GROUPS } from "../cards/propertyGroups";
import type { Card, PropertyColor } from "../types/card.types";
import type { Claim, GameState, PendingAction, Player } from "../types/game.types";
import { rule } from "./errors";
import { payableCards, payableTotal, transferCards, validatePayment } from "./payments";
import { assertCanPlay, spendPlays } from "./playCard";
import { addPropertyToPlayer, cleanupSets, detachFromTable, isSetComplete, locateOnTable } from "./properties";
import { applyDoubles, calculateRent } from "./rentCalculator";
import { drawCards, findInHand, getPlayer, log, newId, opponentsInTurnOrder, takeFromHand } from "./stateHelpers";
import { checkWinCondition } from "./winCondition";

/* ================================ Playing action cards ================================ */

function takeActionCard(player: Player, cardId: string, actionType: Card["actionType"]): Card {
  const card = findInHand(player, cardId);
  rule(card.type === "action" && card.actionType === actionType, `That card isn't ${actionType}`);
  return takeFromHand(player, cardId);
}

function startPending(s: GameState, actor: Player, label: string, cards: Card[], claims: Claim[], plays: number): void {
  spendPlays(s, plays);
  s.pending = {
    id: newId(s, "action"),
    actorId: actor.id,
    label,
    cards,
    claims,
    claimIndex: 0,
    step: "response",
    responderId: actor.id,
    chain: [],
  };
  runClaims(s);
}

function requireOpponent(s: GameState, actor: Player, targetId: string): Player {
  rule(targetId !== actor.id, "Choose another player");
  return getPlayer(s, targetId);
}

export function playPassGo(s: GameState, playerId: string, cardId: string): void {
  const actor = assertCanPlay(s, playerId);
  const card = takeActionCard(actor, cardId, "pass-go");
  spendPlays(s, 1);
  s.discardPile.push(card);
  const drawn = drawCards(s, actor, 2);
  log(s, "action", `${actor.name} played Pass Go and drew ${drawn.length} cards.`, actor.id);
}

export function playBirthday(s: GameState, playerId: string, cardId: string): void {
  const actor = assertCanPlay(s, playerId);
  const card = takeActionCard(actor, cardId, "birthday");
  const claims: Claim[] = opponentsInTurnOrder(s, actor.id).map((p) => ({
    kind: "payment",
    targetId: p.id,
    amount: 2,
    reason: "It's Your Birthday",
  }));
  log(s, "action", `It's ${actor.name}'s birthday! Everyone owes M2.`, actor.id);
  startPending(s, actor, "It's Your Birthday", [card], claims, 1);
}

export function playDebtCollector(s: GameState, playerId: string, cardId: string, targetId: string): void {
  const actor = assertCanPlay(s, playerId);
  const target = requireOpponent(s, actor, targetId);
  const card = takeActionCard(actor, cardId, "debt-collector");
  log(s, "action", `${actor.name} plays Debt Collector on ${target.name} (M5).`, actor.id);
  startPending(
    s,
    actor,
    "Debt Collector",
    [card],
    [{ kind: "payment", targetId, amount: 5, reason: "Debt Collector" }],
    1,
  );
}

/** Whether a property can be taken by Sly Deal (i.e. it's on the table and not in a complete set). */
export function isSlyDealTarget(s: GameState, owner: Player, cardId: string): boolean {
  const loc = locateOnTable(owner, cardId);
  return !!loc && loc.where === "property" && !!loc.set && !isSetComplete(loc.set, s.rules);
}

export function playSlyDeal(
  s: GameState,
  playerId: string,
  cardId: string,
  targetId: string,
  targetCardId: string,
): void {
  const actor = assertCanPlay(s, playerId);
  const target = requireOpponent(s, actor, targetId);
  const loc = locateOnTable(target, targetCardId);
  rule(loc && loc.where === "property", "Choose one of their properties");
  rule(isSlyDealTarget(s, target, targetCardId), "You can't steal from a complete set");
  const card = takeActionCard(actor, cardId, "sly-deal");
  log(s, "action", `${actor.name} plays Sly Deal, going after ${target.name}'s ${loc.card.name}.`, actor.id);
  startPending(s, actor, "Sly Deal", [card], [{ kind: "sly-deal", targetId, cardId: targetCardId }], 1);
}

function isForcedDealCard(s: GameState, owner: Player, cardId: string): boolean {
  const loc = locateOnTable(owner, cardId);
  if (!loc || loc.where !== "property" || !loc.set) return false;
  return !(s.rules.forcedDealProtectsCompleteSets && isSetComplete(loc.set, s.rules));
}

export function isForcedDealTarget(s: GameState, owner: Player, cardId: string): boolean {
  return isForcedDealCard(s, owner, cardId);
}

export function playForcedDeal(
  s: GameState,
  playerId: string,
  cardId: string,
  targetId: string,
  giveCardId: string,
  takeCardId: string,
): void {
  const actor = assertCanPlay(s, playerId);
  const target = requireOpponent(s, actor, targetId);
  rule(locateOnTable(actor, giveCardId)?.where === "property", "Choose one of your own properties to give");
  rule(isForcedDealCard(s, target, takeCardId), "Choose one of their properties to take (not from a complete set)");
  const card = takeActionCard(actor, cardId, "forced-deal");
  const give = locateOnTable(actor, giveCardId)!.card;
  const take = locateOnTable(target, takeCardId)!.card;
  log(s, "action", `${actor.name} plays Forced Deal: ${give.name} for ${target.name}'s ${take.name}.`, actor.id);
  startPending(s, actor, "Forced Deal", [card], [{ kind: "forced-deal", targetId, giveCardId, takeCardId }], 1);
}

export function playDealBreaker(s: GameState, playerId: string, cardId: string, targetId: string, setId: string): void {
  const actor = assertCanPlay(s, playerId);
  const target = requireOpponent(s, actor, targetId);
  const set = target.properties.find((x) => x.id === setId);
  rule(set, "Choose one of their sets");
  rule(isSetComplete(set, s.rules), "Deal Breaker only works on a complete set");
  const card = takeActionCard(actor, cardId, "deal-breaker");
  log(
    s,
    "action",
    `${actor.name} plays Deal Breaker against ${target.name}'s ${PROPERTY_GROUPS[set.color].label} set!`,
    actor.id,
  );
  startPending(s, actor, "Deal Breaker", [card], [{ kind: "deal-breaker", targetId, setId }], 1);
}

export interface RentCommandArgs {
  cardId: string;
  color: PropertyColor;
  doubleCardIds: string[];
  targetId?: string;
}

export function playRent(s: GameState, playerId: string, args: RentCommandArgs): void {
  const doubles = args.doubleCardIds.length;
  const actor = assertCanPlay(s, playerId, 1 + doubles);
  const rentCard = findInHand(actor, args.cardId);
  rule(rentCard.type === "rent", "That isn't a Rent card");
  rule(rentCard.anyColor || rentCard.colors?.includes(args.color), "That Rent card can't charge for that colour");
  rule(doubles <= 2, "You can play at most two Double the Rent cards with one Rent card");
  rule(new Set(args.doubleCardIds).size === doubles, "Each Double the Rent can only be used once");
  for (const id of args.doubleCardIds) {
    const d = findInHand(actor, id);
    rule(d.actionType === "double-rent", "That isn't a Double the Rent card");
  }
  const base = calculateRent(actor, args.color, s.rules);
  rule(base > 0, `You don't own any ${PROPERTY_GROUPS[args.color].label} properties`);
  const amount = applyDoubles(base, doubles);

  let targets: Player[];
  if (rentCard.anyColor && s.rules.anyColorRentTargetsOnePlayer) {
    rule(args.targetId, "Choose a player to charge");
    targets = [requireOpponent(s, actor, args.targetId)];
  } else {
    targets = opponentsInTurnOrder(s, actor.id);
  }
  rule(targets.length > 0, "There is nobody to charge");

  const cards = [takeFromHand(actor, args.cardId), ...args.doubleCardIds.map((id) => takeFromHand(actor, id))];
  const label = doubles > 0 ? "Rent (doubled)" : "Rent";
  log(
    s,
    "action",
    `${actor.name} charges ${PROPERTY_GROUPS[args.color].label} rent: M${amount}${doubles ? ` (doubled ${doubles}×)` : ""}.`,
    actor.id,
  );
  startPending(
    s,
    actor,
    label,
    cards,
    targets.map((t) => ({
      kind: "payment" as const,
      targetId: t.id,
      amount,
      reason: `${PROPERTY_GROUPS[args.color].label} rent`,
    })),
    1 + doubles,
  );
}

/* ========================== Pending action state machine ========================== */

export function hasJustSayNo(s: GameState, playerId: string): boolean {
  return getPlayer(s, playerId).hand.some((c) => c.actionType === "just-say-no");
}

/** A human losing a property is always shown what is happening before it moves. */
function mustConfirm(s: GameState, claim: Claim): boolean {
  return s.rules.confirmTakings !== false && claim.kind !== "payment" && getPlayer(s, claim.targetId).type === "human";
}

function currentClaim(p: PendingAction): Claim {
  const claim = p.claims[p.claimIndex];
  rule(claim, "No claim to resolve");
  return claim;
}

/**
 * Walks the claim queue. Each claim opens a Just Say No window for the affected player; the walk
 * pauses whenever a human/AI decision is needed (a response or a payment).
 */
function runClaims(s: GameState): void {
  for (;;) {
    const p = s.pending;
    if (!p || s.status === "finished") return;
    if (p.claimIndex >= p.claims.length) {
      finishPending(s);
      return;
    }
    const claim = currentClaim(p);
    p.step = "response";
    p.chain = [];
    p.responderId = claim.targetId;
    if (hasJustSayNo(s, claim.targetId) || mustConfirm(s, claim)) return; // wait for the target to decide
    if (!settleClaim(s, false)) return; // waiting for payment
    p.claimIndex += 1;
  }
}

function finishPending(s: GameState): void {
  const p = s.pending;
  if (!p) return;
  s.discardPile.push(...p.cards);
  s.pending = null;
}

function afterResponses(s: GameState): void {
  const p = s.pending!;
  const cancelled = p.chain.length % 2 === 1;
  if (!settleClaim(s, cancelled)) return;
  if (!s.pending) return;
  p.claimIndex += 1;
  runClaims(s);
}

export function respondJustSayNo(s: GameState, playerId: string, cardId: string): void {
  const p = s.pending;
  rule(p && p.step === "response", "There is nothing to respond to");
  rule(p.responderId === playerId, "It's not your decision");
  const responder = getPlayer(s, playerId);
  const card = findInHand(responder, cardId);
  rule(card.actionType === "just-say-no", "That isn't a Just Say No card");
  rule(p.chain.length === 0 || s.rules.justSayNoCanBeCountered, "A Just Say No can't be countered");
  takeFromHand(responder, cardId);
  s.discardPile.push(card);
  p.chain.push({ playerId, cardId });
  const claim = currentClaim(p);
  log(s, "cancel", `${responder.name} plays Just Say No!`, responder.id);
  p.responderId = playerId === claim.targetId ? p.actorId : claim.targetId;
  const canCounter = !!s.rules.justSayNoCanBeCountered && hasJustSayNo(s, p.responderId);
  // A human on the receiving end of a final "No" still gets to see it before the action resolves.
  const mustSeeNo = !canCounter && s.rules.confirmTakings !== false && getPlayer(s, p.responderId).type === "human";
  if (!canCounter && !mustSeeNo) afterResponses(s);
}

export function declineResponse(s: GameState, playerId: string): void {
  const p = s.pending;
  rule(p && p.step === "response", "There is nothing to respond to");
  rule(p.responderId === playerId, "It's not your decision");
  afterResponses(s);
}

export function submitPayment(s: GameState, playerId: string, cardIds: string[]): void {
  const p = s.pending;
  rule(p && p.step === "payment", "Nobody owes anything right now");
  const claim = currentClaim(p);
  rule(claim.kind === "payment" && claim.targetId === playerId, "It's not your payment");
  const debtor = getPlayer(s, playerId);
  validatePayment(debtor, cardIds, claim.amount);
  completePayment(s, claim, cardIds);
  if (!s.pending) return;
  p.claimIndex += 1;
  runClaims(s);
}

function completePayment(s: GameState, claim: Extract<Claim, { kind: "payment" }>, cardIds: string[]): void {
  const p = s.pending!;
  const debtor = getPlayer(s, claim.targetId);
  const actor = getPlayer(s, p.actorId);
  const moved = transferCards(s, debtor, actor, cardIds);
  const total = moved.reduce((sum, c) => sum + c.value, 0);
  log(
    s,
    "payment",
    moved.length === 0
      ? `${debtor.name} had nothing to pay.`
      : `${debtor.name} paid ${actor.name} M${total} (${moved.map((c) => c.name).join(", ")}).`,
    debtor.id,
  );
  // The debtor can win too: a Wild whose property was just paid away may re-home and finish a set.
  checkWinCondition(s, actor.id, debtor.id);
}

/**
 * Applies the current claim. Returns true when the claim is fully settled, false when it is
 * now waiting for the debtor to choose payment cards.
 */
function settleClaim(s: GameState, cancelled: boolean): boolean {
  const p = s.pending!;
  const claim = currentClaim(p);
  const actor = getPlayer(s, p.actorId);
  const target = getPlayer(s, claim.targetId);

  if (cancelled) {
    log(s, "cancel", `${p.label} against ${target.name} was cancelled.`, target.id);
    return true;
  }

  switch (claim.kind) {
    case "payment": {
      const assets = payableCards(target);
      if (assets.length === 0) {
        log(s, "payment", `${target.name} has nothing to pay.`, target.id);
        return true;
      }
      if (payableTotal(target) <= claim.amount) {
        // No decision to make: they must hand over everything.
        completePayment(
          s,
          claim,
          assets.map((c) => c.id),
        );
        return true;
      }
      p.step = "payment";
      return false;
    }
    case "sly-deal": {
      const loc = locateOnTable(target, claim.cardId);
      if (!loc || loc.where !== "property" || !loc.set || isSetComplete(loc.set, s.rules)) {
        log(s, "info", "Sly Deal fizzled: the property is no longer available.", actor.id);
        return true;
      }
      const color = loc.set.color;
      detachFromTable(target, claim.cardId);
      cleanupSets(target, s.rules);
      addPropertyToPlayer(s, actor, loc.card, color);
      log(s, "property", `${actor.name} stole ${loc.card.name} from ${target.name}.`, actor.id);
      checkWinCondition(s, actor.id, target.id);
      return true;
    }
    case "forced-deal": {
      const giveLoc = locateOnTable(actor, claim.giveCardId);
      const takeLoc = locateOnTable(target, claim.takeCardId);
      if (!giveLoc?.set || !takeLoc?.set || giveLoc.where !== "property" || takeLoc.where !== "property") {
        log(s, "info", "Forced Deal fizzled: a property is no longer available.", actor.id);
        return true;
      }
      const giveColor = giveLoc.set.color;
      const takeColor = takeLoc.set.color;
      detachFromTable(actor, claim.giveCardId);
      detachFromTable(target, claim.takeCardId);
      cleanupSets(actor, s.rules);
      cleanupSets(target, s.rules);
      addPropertyToPlayer(s, actor, takeLoc.card, takeColor);
      addPropertyToPlayer(s, target, giveLoc.card, giveColor);
      log(
        s,
        "property",
        `${actor.name} swapped ${giveLoc.card.name} for ${target.name}'s ${takeLoc.card.name}.`,
        actor.id,
      );
      checkWinCondition(s, actor.id, target.id);
      return true;
    }
    case "deal-breaker": {
      const set = target.properties.find((x) => x.id === claim.setId);
      if (!set || !isSetComplete(set, s.rules)) {
        log(s, "info", "Deal Breaker fizzled: the set is no longer complete.", actor.id);
        return true;
      }
      target.properties = target.properties.filter((x) => x.id !== set.id);
      actor.properties.push(set);
      log(
        s,
        "property",
        `${actor.name} took ${target.name}'s complete ${PROPERTY_GROUPS[set.color].label} set!`,
        actor.id,
      );
      checkWinCondition(s, actor.id);
      return true;
    }
  }
}
