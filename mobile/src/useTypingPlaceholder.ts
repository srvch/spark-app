import { useEffect, useState } from 'react';

/**
 * Types each example into an input's placeholder, pauses, deletes it, then moves to the next one.
 * Loops while `active`. When `active` turns off, the text clears so the caller can show its own placeholder.
 */
export function useTypingPlaceholder(examples: readonly string[], active: boolean): string {
  const [text, setText] = useState('');

  useEffect(() => {
    if (!active || examples.length === 0) {
      setText('');
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let index = 0;
    let pos = 0;
    let deleting = false;

    const tick = () => {
      if (cancelled) return;
      const word = examples[index];
      if (!deleting) {
        pos += 1;
        setText(word.slice(0, pos));
        if (pos === word.length) {
          deleting = true;
          timer = setTimeout(tick, 1400);
        } else {
          timer = setTimeout(tick, 70);
        }
      } else {
        pos -= 1;
        setText(word.slice(0, pos));
        if (pos === 0) {
          deleting = false;
          index = (index + 1) % examples.length;
          timer = setTimeout(tick, 300);
        } else {
          timer = setTimeout(tick, 35);
        }
      }
    };

    timer = setTimeout(tick, 400);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [examples, active]);

  return text;
}
