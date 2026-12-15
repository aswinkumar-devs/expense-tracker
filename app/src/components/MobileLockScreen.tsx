import { useCallback, useEffect, useRef, useState } from 'react';
import { Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import {
  authenticateWithMobileLock,
  getLaunchLockState,
  subscribeMobileLockState,
  type MobileLockSupport,
} from '../lib/nativeMobile';

type Props = {
  support: MobileLockSupport;
  onUnlocked: () => void;
};

export function MobileLockScreen({ support, onUnlocked }: Props) {
  const [busy, setBusy] = useState(true);
  const [showFallbackUI, setShowFallbackUI] = useState(false);
  const [statusMsg, setStatusMsg] = useState(
    support.hasBiometric
      ? 'Verify with fingerprint, face, or mobile screen lock'
      : 'Verify with your mobile PIN, pattern, or password'
  );
  const promptedOnceRef = useRef(false);

  const triggerUnlock = useCallback(async () => {
    setBusy(true);
    setStatusMsg('Waiting for mobile lock verification…');
    const res = await authenticateWithMobileLock(
      'Unlock Expense Tracker',
      'Verify with your phone lock'
    );
    if (res.unlocked) {
      setBusy(false);
      onUnlocked();
      return;
    }
    if (res.inProgress) {
      // Native launch prompt is already active; stay hidden behind clean privacy scrim
      setBusy(true);
      setShowFallbackUI(false);
      return;
    }
    setBusy(false);
    setShowFallbackUI(true);
    setStatusMsg(
      res.cancelled
        ? 'Unlock cancelled. Tap below to verify with your mobile lock.'
        : res.error || 'Could not verify. Tap below to try again.'
    );
  }, [onUnlocked]);

  useEffect(() => {
    const unsub = subscribeMobileLockState((ev) => {
      if (ev.unlocked) {
        setBusy(false);
        onUnlocked();
      } else if (!ev.promptActive) {
        setBusy(false);
        setShowFallbackUI(true);
        setStatusMsg(
          ev.cancelled
            ? 'Unlock cancelled. Tap below to verify with your mobile lock.'
            : ev.error || 'Could not verify. Tap below to try again.'
        );
      }
    });

    if (!promptedOnceRef.current) {
      promptedOnceRef.current = true;
      void getLaunchLockState().then((st) => {
        if (st.unlocked) {
          onUnlocked();
          return;
        }
        if (st.promptActive || st.launchFlow) {
          setBusy(true);
          setShowFallbackUI(false);
          return;
        }
        void triggerUnlock();
      });
    }

    return unsub;
  }, [onUnlocked, triggerUnlock]);

  // While the native fingerprint / PIN prompt is opening or active, keep only a silent
  // privacy backdrop so the user goes straight to Android's prompt -> Home with no intermediate screen.
  if (!showFallbackUI) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Verifying mobile lock"
        className="fixed inset-0 z-[120] bg-[#050a18]"
      />
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="App locked"
      className="fixed inset-0 z-[120] flex flex-col items-center justify-between px-6 py-12 bg-gradient-to-br from-[#040917] via-[#0b193d] to-[#0f2e66] text-white select-none"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-sky-400/20 blur-3xl"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-indigo-500/25 blur-3xl"
      />

      <div className="relative z-10 flex items-center gap-2 rounded-full border border-white/15 bg-white/10 backdrop-blur-md px-3.5 py-1 text-[11px] font-semibold text-sky-200">
        <ShieldCheck size={13} className="text-emerald-300" />
        <span>Mobile Security Active</span>
      </div>

      <div className="relative z-10 flex flex-col items-center text-center max-w-xs space-y-5">
        <div className="relative w-24 h-24 rounded-[28px] border border-white/25 bg-[#07112b] p-1.5 shadow-[0_18px_40px_-8px_rgba(37,99,235,0.65)]">
          <img
            src="./icons/icon-192.png"
            alt="Expense Tracker logo"
            className="w-full h-full rounded-[22px] object-cover"
          />
          <span className="absolute -bottom-2 -right-2 w-9 h-9 rounded-full bg-gradient-to-br from-blue-500 to-cyan-400 border-2 border-[#07112b] flex items-center justify-center shadow-lg">
            {support.hasBiometric ? <Fingerprint size={18} /> : <Lock size={16} />}
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold tracking-tight text-white">Expense Tracker Locked</h1>
          <p className="text-xs leading-relaxed text-sky-100/80">{statusMsg}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowFallbackUI(false);
            void triggerUnlock();
          }}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-blue-500 via-blue-600 to-cyan-500 hover:from-blue-400 hover:to-cyan-400 active:scale-[0.98] disabled:opacity-60 px-5 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_-6px_rgba(37,99,235,0.6)] transition"
        >
          {support.hasBiometric ? <Fingerprint size={19} /> : <Lock size={17} />}
          <span>{busy ? 'Verifying…' : 'Unlock with Mobile Lock'}</span>
        </button>
      </div>

      <p className="relative z-10 text-[11px] font-medium text-sky-200/65 text-center">
        Protected by Android Biometric &amp; Device Screen Lock
      </p>
    </div>
  );
}
