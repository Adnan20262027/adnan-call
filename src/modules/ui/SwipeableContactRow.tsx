import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Phone } from 'lucide-react';

interface SwipeableContactRowProps {
  phoneNumber?: string;
  contactName: string;
  disabled?: boolean;
  className?: string;
  onSwipeCall?: (phoneNumber: string) => void;
  onSwipeSms?: (phoneNumber: string) => void;
  onNoPhone?: () => void;
  onLongPress?: (x: number, y: number) => void;
  children: React.ReactNode;
}

const SWIPE_TRIGGER_PX = 68;
const SWIPE_MAX_PX = 112;

export const SwipeableContactRow: React.FC<SwipeableContactRowProps> = ({
  phoneNumber,
  contactName,
  disabled = false,
  className = '',
  onSwipeCall,
  onSwipeSms,
  onNoPhone,
  onLongPress,
  children,
}) => {
  const fgRef = useRef<HTMLDivElement | null>(null);
  const telLinkRef = useRef<HTMLAnchorElement | null>(null);
  const smsLinkRef = useRef<HTMLAnchorElement | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const gestureRef = useRef<'idle' | 'swiping' | 'scrolling'>('idle');
  const currentDxRef = useRef(0);
  const suppressNextClickRef = useRef(false);

  const [swipeDir, setSwipeDir] = useState<'right' | 'left' | null>(null);
  const [swipeReady, setSwipeReady] = useState(false);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const resetSwipeVisual = () => {
    if (fgRef.current) {
      fgRef.current.style.transition =
        'transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)';
      fgRef.current.style.transform = '';
    }
    currentDxRef.current = 0;
    pointerStartRef.current = null;
    gestureRef.current = 'idle';
    setSwipeDir(null);
    setSwipeReady(false);
  };

  const triggerVibrate = () => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(25);
      } catch {
        // Ignore vibrate block
      }
    }
  };

  const executeCall = () => {
    const clean = phoneNumber?.trim();
    if (!clean) {
      onNoPhone?.();
      return;
    }
    triggerVibrate();
    onSwipeCall?.(clean);
    telLinkRef.current?.click();
  };

  const executeSms = () => {
    const clean = phoneNumber?.trim();
    if (!clean) {
      onNoPhone?.();
      return;
    }
    triggerVibrate();
    if (onSwipeSms) {
      onSwipeSms(clean);
    } else {
      smsLinkRef.current?.click();
    }
  };

  return (
    <div
      onContextMenu={(e) => {
        if (!onLongPress) return;
        e.preventDefault();
        suppressNextClickRef.current = true;
        onLongPress(e.clientX, e.clientY);
      }}
      onClickCapture={(e) => {
        if (suppressNextClickRef.current) {
          e.stopPropagation();
          e.preventDefault();
          suppressNextClickRef.current = false;
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        clearLongPress();
        suppressNextClickRef.current = false;
        gestureRef.current = 'idle';
        currentDxRef.current = 0;
        const startX = e.clientX;
        const startY = e.clientY;
        pointerStartRef.current = { x: startX, y: startY };

        if (onLongPress) {
          longPressTimerRef.current = window.setTimeout(() => {
            if (gestureRef.current !== 'idle') return;
            suppressNextClickRef.current = true;
            triggerVibrate();
            onLongPress(startX, startY);
            clearLongPress();
          }, 360);
        }
      }}
      onPointerMove={(e) => {
        const start = pointerStartRef.current;
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;

        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
          clearLongPress();
        }

        if (gestureRef.current === 'scrolling') return;

        if (gestureRef.current === 'idle') {
          if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
            gestureRef.current = 'scrolling';
            return;
          }
          if (!disabled && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            gestureRef.current = 'swiping';
            suppressNextClickRef.current = true;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore if pointer capture is unsupported
            }
          }
        }

        if (gestureRef.current === 'swiping' && fgRef.current) {
          const clamped = Math.max(-SWIPE_MAX_PX, Math.min(SWIPE_MAX_PX, dx));
          currentDxRef.current = clamped;
          fgRef.current.style.transition = 'none';
          fgRef.current.style.transform = `translate3d(${Math.round(clamped)}px, 0, 0)`;

          const nextDir: 'right' | 'left' | null =
            clamped > 4 ? 'right' : clamped < -4 ? 'left' : null;
          const nextReady = Math.abs(clamped) >= SWIPE_TRIGGER_PX;

          if (nextDir !== swipeDir) setSwipeDir(nextDir);
          if (nextReady !== swipeReady) setSwipeReady(nextReady);
        }
      }}
      onPointerUp={(e) => {
        clearLongPress();
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release error
        }
        const wasSwiping = gestureRef.current === 'swiping';
        const finalDx = currentDxRef.current;
        resetSwipeVisual();

        if (wasSwiping) {
          suppressNextClickRef.current = true;
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 120);

          if (finalDx >= SWIPE_TRIGGER_PX) {
            executeCall();
          } else if (finalDx <= -SWIPE_TRIGGER_PX) {
            executeSms();
          }
        }
      }}
      onPointerCancel={() => {
        clearLongPress();
        resetSwipeVisual();
      }}
      className={`relative overflow-hidden no-touch-callout touch-pan-y ${className}`}
    >
      {/* Hidden native intent anchors for zero-navigation call/SMS */}
      {phoneNumber && (
        <>
          <a
            ref={telLinkRef}
            href={`tel:${phoneNumber}`}
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
          >
            call
          </a>
          <a
            ref={smsLinkRef}
            href={`sms:${phoneNumber}`}
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
          >
            sms
          </a>
        </>
      )}

      {/* Underlying Action Reveal Layer (physical left = Call on swipe right, physical right = SMS on swipe left) */}
      {swipeDir && (
        <div
          dir="ltr"
          aria-hidden="true"
          className={`absolute inset-0 flex items-center pointer-events-none select-none transition-colors ${
            swipeDir === 'right'
              ? swipeReady
                ? 'bg-emerald-600 justify-start'
                : 'bg-emerald-500/85 justify-start'
              : swipeReady
              ? 'bg-[#0070F3] justify-end'
              : 'bg-sky-500/85 justify-end'
          }`}
        >
          {swipeDir === 'right' ? (
            <div
              className={`px-4 flex items-center gap-2 text-white font-bold text-xs transition-transform ${
                swipeReady ? 'scale-105' : 'scale-100 opacity-90'
              }`}
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span>{phoneNumber ? `اتصال` : 'بدون رقم'}</span>
            </div>
          ) : (
            <div
              className={`px-4 flex items-center gap-2 text-white font-bold text-xs transition-transform ${
                swipeReady ? 'scale-105' : 'scale-100 opacity-90'
              }`}
            >
              <span>{phoneNumber ? `رسالة` : 'بدون رقم'}</span>
              <MessageSquare className="w-4 h-4 shrink-0" />
            </div>
          )}
        </div>
      )}

      {/* Sliding Foreground Row */}
      <div
        ref={fgRef}
        aria-label={contactName}
        className="relative bg-white dark:bg-slate-900"
      >
        {children}
      </div>
    </div>
  );
};
