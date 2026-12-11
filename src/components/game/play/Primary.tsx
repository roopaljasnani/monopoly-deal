import { createContext, useContext, type ButtonHTMLAttributes } from "react";
import { createPortal } from "react-dom";

/**
 * The main action of a panel lives in the footer row (left), with the secondary "Bank it instead" and
 * Cancel on the right. Panels render it through <Primary>, which portals into that slot.
 */
export const PrimarySlot = createContext<HTMLElement | null>(null);
export function Primary(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  const slot = useContext(PrimarySlot);
  const btn = <button type="button" {...props} />;
  return slot ? createPortal(btn, slot) : btn;
}
