import type { ProfileAnimationId } from '../../lib/appThemes';

/**
 * Dynamic, GPU-composited profile banner animations.
 * Each preset renders unmistakable continuous motion while remaining
 * pointer-events-none and pausing cleanly under prefers-reduced-motion.
 */
export function ProfileBannerAnimation({
  animation,
  compact = false,
}: {
  animation: ProfileAnimationId;
  compact?: boolean;
}) {
  if (animation === 'none') return null;

  if (animation === 'sketch') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      >
        {/* Subtle studio drafting grid overlay (no outer shaking border) */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.08)_1px,transparent_1px)] bg-[size:32px_32px] opacity-60" />

        {/* Soft gliding studio vellum light sweep */}
        <div className="vynlo-anim-sketch-sheen absolute -inset-y-8 left-0 w-1/3 bg-gradient-to-r from-transparent via-amber-50/18 to-transparent blur-xl" />

        {/* Advanced architectural drafting SVG composition */}
        <svg
          viewBox="0 0 960 240"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full text-white/90 drop-shadow-[0_1px_2px_rgba(15,23,42,0.45)]"
          fill="none"
        >
          {/* Fine perspective guide diagonals */}
          <line
            x1="0"
            y1="210"
            x2="960"
            y2="34"
            stroke="currentColor"
            strokeWidth="0.7"
            strokeDasharray="6 8"
            opacity="0.28"
          />
          <line
            x1="120"
            y1="0"
            x2="860"
            y2="240"
            stroke="#93C5FD"
            strokeWidth="0.7"
            strokeDasharray="4 10"
            opacity="0.26"
          />

          {/* Top-left drafting scale ruler ticks */}
          {!compact && (
            <g opacity="0.4" stroke="currentColor" strokeWidth="1">
              <line x1="28" y1="22" x2="172" y2="22" />
              <line x1="28" y1="17" x2="28" y2="27" />
              <line x1="64" y1="19" x2="64" y2="25" />
              <line x1="100" y1="17" x2="100" y2="27" />
              <line x1="136" y1="19" x2="136" y2="25" />
              <line x1="172" y1="17" x2="172" y2="27" />
            </g>
          )}

          {/* Left rotating compass & golden-ratio construction reticle */}
          <g className="vynlo-anim-sketch-compass">
            <circle
              cx="190"
              cy="126"
              r="72"
              stroke="currentColor"
              strokeWidth={compact ? '1.6' : '1.1'}
              strokeDasharray="18 8 4 8"
              opacity="0.42"
            />
            <circle
              cx="190"
              cy="126"
              r="46"
              stroke="#93C5FD"
              strokeWidth={compact ? '1.5' : '1'}
              strokeDasharray="6 6"
              opacity="0.52"
            />
            <line x1="190" y1="42" x2="190" y2="210" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
            <line x1="106" y1="126" x2="274" y2="126" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
            <circle cx="190" cy="126" r="3" fill="#FDE68A" opacity="0.85" />
          </g>

          {/* Right counter-rotating precision protractor arcs */}
          <g className="vynlo-anim-sketch-reticle-rev">
            <circle
              cx="770"
              cy="112"
              r="84"
              stroke="currentColor"
              strokeWidth={compact ? '1.6' : '1.05'}
              strokeDasharray="44 18 10 18"
              opacity="0.36"
            />
            <circle
              cx="770"
              cy="112"
              r="54"
              stroke="#FDE68A"
              strokeWidth={compact ? '1.4' : '0.95'}
              strokeDasharray="12 10"
              opacity="0.45"
            />
            <path
              d="M770 46 L776 58 L764 58 Z"
              fill="#93C5FD"
              opacity="0.65"
            />
          </g>

          {/* Smooth self-drawing architectural bezier spline */}
          <path
            d="M 42 184 C 185 52, 320 206, 480 112 C 620 28, 745 178, 918 58"
            stroke="currentColor"
            strokeWidth={compact ? '2.6' : '1.9'}
            strokeLinecap="round"
            opacity="0.82"
            className="vynlo-anim-sketch-arc-a"
          />

          {/* Secondary cobalt blueprint curve with offset phase */}
          <path
            d="M 88 198 C 235 104, 385 186, 535 96 C 675 14, 795 142, 902 92"
            stroke="#93C5FD"
            strokeWidth={compact ? '2.2' : '1.45'}
            strokeLinecap="round"
            opacity="0.72"
            className="vynlo-anim-sketch-arc-b"
          />

          {/* Bezier tangent control handles */}
          {!compact && (
            <g opacity="0.58">
              <line x1="418" y1="148" x2="542" y2="76" stroke="#FDE68A" strokeWidth="1" strokeDasharray="3 3" />
              <circle cx="480" cy="112" r="3.5" fill="currentColor" />
              <circle cx="418" cy="148" r="2.5" stroke="#FDE68A" strokeWidth="1.2" fill="none" />
              <circle cx="542" cy="76" r="2.5" stroke="#FDE68A" strokeWidth="1.2" fill="none" />
            </g>
          )}

          {/* Gently drifting isometric wireframe cube */}
          {!compact && (
            <g className="vynlo-anim-sketch-iso" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" opacity="0.62">
              <polygon points="560,126 592,108 624,126 592,144" fill="rgba(147,197,253,0.1)" />
              <polygon points="560,126 592,144 592,178 560,160" fill="rgba(255,255,255,0.05)" />
              <polygon points="624,126 592,144 592,178 624,160" fill="rgba(253,230,138,0.08)" />
              <line x1="592" y1="108" x2="592" y2="142" strokeDasharray="3 3" opacity="0.4" />
            </g>
          )}

          {/* Subtle cross-hatch shading strokes */}
          {!compact && (
            <g stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" opacity="0.28">
              <line x1="846" y1="184" x2="862" y2="168" />
              <line x1="854" y1="190" x2="874" y2="170" />
              <line x1="864" y1="194" x2="884" y2="174" />
              <line x1="876" y1="196" x2="892" y2="180" />
            </g>
          )}

          {/* Crisp luminous drafting node pulses (smooth scale/opacity, no jitter) */}
          <circle
            cx="312"
            cy="144"
            r="3"
            fill="#FDE68A"
            className="vynlo-anim-sketch-node"
          />
          <circle
            cx="658"
            cy="88"
            r="3"
            fill="#93C5FD"
            className="vynlo-anim-sketch-node [animation-delay:1.4s]"
          />
          <circle
            cx="770"
            cy="112"
            r="2.5"
            fill="currentColor"
            className="vynlo-anim-sketch-node [animation-delay:2.6s]"
          />
        </svg>

        {/* Smooth geometric paper glider following an elevated arc */}
        <div className="vynlo-anim-sketch-plane absolute inset-0">
          <svg
            viewBox="0 0 64 40"
            className={
              compact
                ? 'h-4 w-7 opacity-85'
                : 'h-7 w-12 opacity-90 drop-shadow-[0_4px_10px_rgba(15,23,42,0.35)]'
            }
            fill="none"
          >
            <path
              d="M4 22 L60 6 L28 34 L23 24 Z"
              fill="#FFFDF7"
              stroke="#0F172A"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M60 6 L23 24 L26 34"
              stroke="#2563EB"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    );
  }

  if (animation === 'aurora') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      >
        {/* Flowing multi-layer aurora ribbons */}
        <div className="vynlo-anim-aurora-a absolute -inset-x-1/4 -top-1/2 h-[170%] rounded-full bg-gradient-to-r from-emerald-400/0 via-emerald-300/45 to-cyan-400/0 blur-2xl" />
        <div className="vynlo-anim-aurora-b absolute -inset-x-1/4 -bottom-1/2 h-[160%] rounded-full bg-gradient-to-r from-indigo-400/0 via-teal-300/40 to-violet-400/35 blur-2xl" />

        {/* Twinkling starfield */}
        <span className="vynlo-anim-twinkle absolute left-[12%] top-[24%] h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_8px_#fff]" />
        <span className="vynlo-anim-twinkle absolute left-[28%] top-[62%] h-1 w-1 rounded-full bg-emerald-100 [animation-delay:0.7s]" />
        <span className="vynlo-anim-twinkle absolute left-[46%] top-[20%] h-1.5 w-1.5 rounded-full bg-cyan-100 shadow-[0_0_8px_#a5f3fc] [animation-delay:1.3s]" />
        <span className="vynlo-anim-twinkle absolute left-[67%] top-[44%] h-1 w-1 rounded-full bg-white [animation-delay:0.4s]" />
        <span className="vynlo-anim-twinkle absolute left-[82%] top-[22%] h-1.5 w-1.5 rounded-full bg-emerald-200 shadow-[0_0_8px_#6ee7b7] [animation-delay:1.9s]" />
        <span className="vynlo-anim-twinkle absolute left-[90%] top-[68%] h-1 w-1 rounded-full bg-white [animation-delay:1.1s]" />

        {/* Periodic shooting star */}
        <span className="vynlo-anim-shooting-star absolute left-0 top-2 h-[2px] w-24 rounded-full bg-gradient-to-r from-transparent via-white to-emerald-200 shadow-[0_0_10px_#fff]" />
      </div>
    );
  }

  if (animation === 'kyoto') {
    const petals = [
      compact ? 'left-[14%] [animation-delay:0s] h-2 w-2.5' : 'left-[14%] [animation-delay:0s] h-3 w-4',
      compact ? 'left-[30%] [animation-delay:1.4s] h-1.5 w-2' : 'left-[30%] [animation-delay:1.4s] h-2.5 w-3.5',
      compact ? 'left-[48%] [animation-delay:2.9s] h-2 w-2.5' : 'left-[48%] [animation-delay:2.9s] h-3 w-4',
      compact ? 'left-[64%] [animation-delay:0.8s] h-1.5 w-2' : 'left-[64%] [animation-delay:0.8s] h-2.5 w-3',
      compact ? 'left-[78%] [animation-delay:3.8s] h-2 w-2.5' : 'left-[78%] [animation-delay:3.8s] h-3.5 w-4',
      compact ? 'left-[92%] [animation-delay:2.1s] h-1.5 w-2' : 'left-[92%] [animation-delay:2.1s] h-2.5 w-3.5',
    ];
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      >
        {/* Warm gliding diagonal sunbeam */}
        <div className="vynlo-anim-sunbeam absolute -inset-y-4 left-0 w-1/3 bg-gradient-to-r from-transparent via-amber-100/45 to-transparent blur-md" />
        {/* Drifting ink-blossom petals */}
        {petals.map((cls, idx) => (
          <span
            key={idx}
            className={`vynlo-anim-petal absolute top-0 rounded-[70%_30%_70%_30%] bg-rose-100/90 shadow-[0_1px_4px_rgba(127,29,29,0.3)] ${cls}`}
          />
        ))}
      </div>
    );
  }

  if (animation === 'terminal') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      >
        {/* Sweeping phosphor radar beam */}
        <div className="vynlo-anim-radar absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-amber-300/35 to-amber-200/5" />
        {/* Seamless scrolling oscilloscope wave */}
        <div className="vynlo-anim-wave-fast absolute inset-x-0 top-1/2 flex h-16 w-[200%] -translate-y-1/2 items-center">
          {[0, 1].map((copy) => (
            <svg
              key={copy}
              viewBox="0 0 600 80"
              preserveAspectRatio="none"
              className="h-full w-1/2 text-amber-300/90 drop-shadow-[0_0_6px_rgba(251,191,36,0.75)]"
              fill="none"
            >
              <path
                d="M0 40 L90 40 L110 14 L132 66 L152 28 L170 40 L290 40 L315 8 L338 72 L362 24 L382 40 L480 40 L500 22 L520 58 L540 40 L600 40"
                stroke="currentColor"
                strokeWidth={compact ? '3' : '2.2'}
                strokeLinejoin="round"
              />
            </svg>
          ))}
        </div>
        {/* Subtle horizontal CRT rule */}
        <div className="absolute inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0px,transparent_3px,rgba(0,0,0,0.14)_3px,rgba(0,0,0,0.14)_4px)]" />
      </div>
    );
  }

  if (animation === 'noir') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      >
        {/* Dual sweeping cinema gallery spotlights */}
        <div className="vynlo-anim-spot-a absolute -top-6 left-[20%] h-[220%] w-32 bg-gradient-to-b from-white/40 via-white/10 to-transparent blur-md" />
        <div className="vynlo-anim-spot-b absolute -top-6 right-[20%] h-[220%] w-36 bg-gradient-to-b from-white/35 via-white/10 to-transparent blur-md" />
        {/* Rising dust motes */}
        <span className="vynlo-anim-bubble absolute bottom-0 left-[22%] h-1.5 w-1.5 rounded-full bg-white/75" />
        <span className="vynlo-anim-bubble absolute bottom-0 left-[54%] h-1 w-1 rounded-full bg-white/60 [animation-delay:1.6s]" />
        <span className="vynlo-anim-bubble absolute bottom-0 left-[78%] h-1.5 w-1.5 rounded-full bg-white/70 [animation-delay:3.1s]" />
      </div>
    );
  }

  // oceanic
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {/* Rising bioluminescent bubbles */}
      <span className="vynlo-anim-bubble absolute bottom-0 left-[15%] h-2.5 w-2.5 rounded-full border border-teal-100/80 bg-teal-200/30" />
      <span className="vynlo-anim-bubble absolute bottom-0 left-[38%] h-2 w-2 rounded-full border border-cyan-100/80 bg-cyan-200/35 [animation-delay:1.2s]" />
      <span className="vynlo-anim-bubble absolute bottom-0 left-[62%] h-3 w-3 rounded-full border border-teal-100/80 bg-teal-200/25 [animation-delay:2.4s]" />
      <span className="vynlo-anim-bubble absolute bottom-0 left-[84%] h-2 w-2 rounded-full border border-white/80 bg-white/25 [animation-delay:0.6s]" />

      {/* Two parallax ocean wave crests */}
      <div className="vynlo-anim-wave-slow absolute inset-x-0 bottom-0 flex h-12 w-[200%] opacity-35">
        {[0, 1].map((copy) => (
          <svg
            key={copy}
            viewBox="0 0 600 60"
            preserveAspectRatio="none"
            className="h-full w-1/2 text-teal-200"
            fill="currentColor"
          >
            <path d="M0 30 Q 75 8, 150 30 T 300 30 T 450 30 T 600 30 L 600 60 L 0 60 Z" />
          </svg>
        ))}
      </div>
      <div className="vynlo-anim-wave-med absolute inset-x-0 bottom-0 flex h-9 w-[200%] opacity-50">
        {[0, 1].map((copy) => (
          <svg
            key={copy}
            viewBox="0 0 600 60"
            preserveAspectRatio="none"
            className="h-full w-1/2 text-cyan-100"
            fill="currentColor"
          >
            <path d="M0 34 Q 100 12, 200 34 T 400 34 T 600 34 L 600 60 L 0 60 Z" />
          </svg>
        ))}
      </div>
    </div>
  );
}
