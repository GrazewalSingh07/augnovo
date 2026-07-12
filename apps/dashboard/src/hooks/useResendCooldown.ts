import { useEffect, useRef, useState } from 'react';

/**
 * Small hook backing a "resend OTP" button: knows when it's disabled, how many
 * seconds remain, and how to start a fresh cooldown.
 *
 * Use `.start(seconds)` on rate-limit responses (429 with retryAfterSeconds) OR
 * proactively after a successful resend so the user can't spam the endpoint.
 */
export function useResendCooldown(initial = 0) {
  const [remaining, setRemaining] = useState(initial);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  const start = (seconds: number) => {
    setRemaining(Math.max(0, Math.ceil(seconds)));
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setRemaining((s) => {
        if (s <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  };

  return { remaining, disabled: remaining > 0, start };
}
