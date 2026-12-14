import { useEffect, useRef, useState } from "react";

export function useCopyToClipboard({
  timeout = 2000,
  onCopy,
}: {
  timeout?: number;
  onCopy?: () => void;
} = {}) {
  const [isCopied, setIsCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copyToClipboard = (value: string) => {
    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (clipboard === undefined || value === "") return;

    clipboard.writeText(value).then(
      () => {
        setIsCopied(true);
        onCopy?.();
        if (timeout === 0) return;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setIsCopied(false), timeout);
      },
      () => setIsCopied(false),
    );
  };

  return { isCopied, copyToClipboard };
}
