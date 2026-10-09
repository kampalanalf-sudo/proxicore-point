import { useEffect, useRef, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';

let openOverlays = 0;
let previousOverflow = '';

export function Modal({ children, title, eyebrow, onClose, className = '', drawer = false }: { children: ReactNode; title: string; eyebrow?: string; onClose: () => void; className?: string; drawer?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    if (openOverlays === 0) previousOverflow = document.body.style.overflow;
    openOverlays++;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => ref.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      openOverlays--;
      if (openOverlays === 0) {
        document.body.style.overflow = previousOverflow;
        if (previousFocus?.isConnected) previousFocus.focus();
      }
    };
  }, []);
  return <motion.div className={`modal-backdrop ${drawer ? 'drawer-backdrop' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={`${drawer ? 'drawer' : 'modal'} ${className}`} initial={drawer ? { x: 50, opacity: 0 } : { y: 16, scale: .985, opacity: 0 }} animate={drawer ? { x: 0, opacity: 1 } : { y: 0, scale: 1, opacity: 1 }} exit={drawer ? { x: 50, opacity: 0 } : { y: 8, opacity: 0 }} transition={{ duration: .22 }} onKeyDown={(e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const elements = ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]');
        if (!elements?.length) { e.preventDefault(); return; }
        const first = elements[0], last = elements[elements.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }}>
      <div className="modal-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h2>{title}</h2></div><button className="icon-button close-button" onClick={onClose} aria-label="Close dialog"><X size={20} /></button></div>
      {children}
    </motion.div>
  </motion.div>;
}