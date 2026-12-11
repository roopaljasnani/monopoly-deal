/**
 * A money amount with the Monopoly mark: an upright M with two bars through it, then the number.
 * Screen readers hear "M2", the same words the rest of the game uses.
 */
export function Cash({ amount, size = "md" }: { amount: number; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={`cash cash-${size}`} aria-label={`M${amount}`}>
      <span className="cash-m" aria-hidden>
        M
      </span>
      <span className="cash-n">{amount}</span>
    </span>
  );
}
