import { useState, useEffect, useCallback } from 'react';

function hydratePipDocument(win) {
  const doc = win.document;
  doc.title = 'Shift Buddy';
  doc.body.style.margin = '0';
  doc.body.style.background = '#0e121a';
  doc.body.style.overflowX = 'hidden';
  doc.body.style.overflowY = 'auto';

  const fontLink = doc.createElement('link');
  fontLink.rel = 'stylesheet';
  fontLink.href =
    'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap';
  doc.head.appendChild(fontLink);

  const style = doc.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; }
    body { margin: 0; background: #0e121a; overflow-x: hidden; overflow-y: auto; -webkit-font-smoothing: antialiased; }
    body::-webkit-scrollbar { width: 4px; }
    body::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, 0.28); border-radius: 999px; }
    button:focus-visible { outline: 1px solid #38bdf8; outline-offset: 1px; }
  `;
  doc.head.appendChild(style);
}

export function useFloatingBuddy() {
  const [pipWindow, setPipWindow] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [inPageFallbackOpen, setInPageFallbackOpen] = useState(false);

  const isDocumentPipSupported =
    typeof window !== 'undefined' && 'documentPictureInPicture' in window;

  const openBuddy = useCallback(async () => {
    if (pipWindow) {
      pipWindow.close();
      setPipWindow(null);
      return;
    }

    if (!isDocumentPipSupported) {
      setInPageFallbackOpen((v) => !v);
      return;
    }

    try {
      const win = await window.documentPictureInPicture.requestWindow({
        width: 336,
        height: 92,
      });

      hydratePipDocument(win);

      win.addEventListener('pagehide', () => {
        setPipWindow(null);
        setExpanded(false);
      });

      setExpanded(false);
      setPipWindow(win);
    } catch (err) {
      console.error('Could not open Document Picture-in-Picture:', err);
      setInPageFallbackOpen((v) => !v);
    }
  }, [pipWindow, isDocumentPipSupported]);

  const toggleInPagePreview = useCallback(() => {
    if (pipWindow) {
      pipWindow.close();
      setPipWindow(null);
    }
    setInPageFallbackOpen((v) => !v);
  }, [pipWindow]);

  const toggleExpand = useCallback(() => {
    setExpanded((prev) => {
      const next = !prev;
      if (pipWindow) {
        try {
          pipWindow.resizeTo(356, next ? 320 : 92);
        } catch {
          // Ignore if OS restricts resize
        }
      }
      return next;
    });
  }, [pipWindow]);

  useEffect(() => {
    return () => {
      if (pipWindow) pipWindow.close();
    };
  }, [pipWindow]);

  return {
    isBuddyOpen: Boolean(pipWindow || inPageFallbackOpen),
    pipWindow,
    inPageFallbackOpen,
    setInPageFallbackOpen,
    expanded,
    setExpanded,
    openBuddy,
    toggleInPagePreview,
    toggleExpand,
  };
}
