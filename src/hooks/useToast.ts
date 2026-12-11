import { useCallback, useEffect, useRef, useState } from "react";

/** A short message that clears itself. */
export function useToast(ms = 2600) {
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const showToast = useCallback(
    (msg: string) => {
      window.clearTimeout(timer.current);
      setToast(msg);
      timer.current = window.setTimeout(() => setToast(null), ms);
    },
    [ms],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { toast, showToast };
}
