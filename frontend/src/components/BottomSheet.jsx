import { useEffect, useRef } from 'react';
import './BottomSheet.css';

/**
 * A panel that slides up from the bottom of the screen, like the sheets in phone apps.
 * Closes on Escape, on a tap outside it, or from any control inside that calls onClose.
 */
const BottomSheet = ({ title, onClose, children }) => {
  const sheet = useRef(null);

  useEffect(() => {
    sheet.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="bs-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={sheet} className="bs" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <span className="bs-handle" aria-hidden="true" />
        {children}
      </section>
    </div>
  );
};

export default BottomSheet;
