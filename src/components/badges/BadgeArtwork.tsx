import type { BadgeArtworkId, BadgeState, CategoryPalette } from '../../lib/badgeCatalog';

type ArtColors = {
  /** Primary bright enamel surface */
  primary: string;
  /** Secondary category enamel tint */
  secondary: string;
  /** Recessed tonal shade for 3D cloisonné faceting */
  shade: string;
  /** Subtle deep backdrop fill */
  deep: string;
  /** Crisp structural cloisonné keyline */
  keyline: string;
  /** Gold/warm highlight reserved for seals & special accents */
  brass: string;
  /** Hairline detail opacity */
  detailOpacity: number;
};

function resolveArtColors(palette: CategoryPalette, state: BadgeState): ArtColors {
  if (state === 'locked') {
    return {
      primary: '#94A3B8',
      secondary: '#64748B',
      shade: '#475569',
      deep: '#334155',
      keyline: '#1E293B',
      brass: '#94A3B8',
      detailOpacity: 0.45,
    };
  }
  if (state === 'in_progress') {
    return {
      primary: '#E2E8F0',
      secondary: palette.accent,
      shade: '#64748B',
      deep: palette.fieldDark,
      keyline: '#0F172A',
      brass: '#CBD5E1',
      detailOpacity: 0.72,
    };
  }
  return {
    primary: palette.inkLight,
    secondary: palette.accent,
    shade: palette.fieldLight,
    deep: palette.fieldDark,
    keyline: palette.inkKeyline,
    brass: '#FDE68A',
    detailOpacity: 0.92,
  };
}

/**
 * Original hand-crafted geometric enamel illustrations for every Vynlo achievement.
 * Unified 120×120 SVG coordinate space; safe inner stage centered at (60, 60).
 * Consistent cloisonné keyline weight (2.2px primary, 1.4px secondary) ensures
 * strong silhouette legibility from 28px inline previews up to 160px showcase modals.
 */
export function BadgeArtwork({
  id,
  palette,
  state,
}: {
  id: BadgeArtworkId;
  palette: CategoryPalette;
  state: BadgeState;
}) {
  const c = resolveArtColors(palette, state);
  const sw = 2.2;
  const fine = 1.4;

  switch (id) {
    // ── 1. VYNLO SCHOLAR: Open folio ledger + architectural mortarboard + wax seal
    case 'new-scholar':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Open folio book base */}
          <path
            d="M32 62 C39 59, 50 59, 60 64 C70 59, 81 59, 88 62 L88 81 C80 78, 70 79, 60 84 C50 79, 40 78, 32 81 Z"
            fill={c.secondary}
            strokeWidth={sw}
          />
          <path
            d="M35 60 C42 57, 51 58, 60 63 L60 80 C51 76, 42 75, 35 78 Z"
            fill={c.primary}
            strokeWidth={fine}
          />
          <path
            d="M85 60 C78 57, 69 58, 60 63 L60 80 C69 76, 78 75, 85 78 Z"
            fill={c.primary}
            strokeWidth={fine}
          />
          {/* Subtle page ruling */}
          <line x1="41" y1="67" x2="54" y2="69" strokeWidth={1.2} opacity={0.45} />
          <line x1="41" y1="72" x2="52" y2="73.5" strokeWidth={1.2} opacity={0.35} />
          <line x1="79" y1="67" x2="66" y2="69" strokeWidth={1.2} opacity={0.45} />
          <line x1="79" y1="72" x2="68" y2="73.5" strokeWidth={1.2} opacity={0.35} />
          {/* Mortarboard cap crown */}
          <path
            d="M46 47 L46 54 C46 57.5, 74 57.5, 74 54 L74 47 Z"
            fill={c.deep}
            strokeWidth={sw}
          />
          {/* Mortarboard diamond board */}
          <polygon
            points="60,31 86,43 60,54 34,43"
            fill={c.primary}
            strokeWidth={sw}
          />
          {/* Inner bevel facet */}
          <polygon
            points="60,35 78,43 60,50.5 42,43"
            fill={c.secondary}
            stroke="none"
            opacity={0.45}
          />
          {/* Tassel cord & drop */}
          <path d="M60 43 L80 46 L80 56" fill="none" stroke={c.brass} strokeWidth={2.2} />
          <circle cx="60" cy="43" r="2.6" fill={c.brass} strokeWidth={1.3} />
          <path d="M77.6 56 L82.4 56 L83.2 62 L76.8 62 Z" fill={c.brass} strokeWidth={1.3} />
        </g>
      );

    // ── 2. PERSONAL TOUCH: Layered swatch card + precision fountain drafting nib
    case 'personal-touch':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Rear fanned colour card */}
          <rect
            x="33"
            y="43"
            width="24"
            height="36"
            rx="3.5"
            transform="rotate(-14 45 61)"
            fill={c.deep}
            strokeWidth={sw}
          />
          {/* Mid swatch card */}
          <rect
            x="39"
            y="40"
            width="24"
            height="36"
            rx="3.5"
            transform="rotate(-3 51 58)"
            fill={c.secondary}
            strokeWidth={sw}
          />
          {/* Swatch colour bar */}
          <rect
            x="43"
            y="44"
            width="16"
            height="14"
            rx="1.5"
            transform="rotate(-3 51 58)"
            fill={c.primary}
            strokeWidth={1.2}
          />
          <circle cx="51" cy="69" r="2.2" fill={c.primary} strokeWidth={1.2} />
          {/* Precision drafting nib overlapping diagonally */}
          <g transform="translate(65, 58) rotate(32)">
            <path
              d="M0,-25 L10,-4 L7,14 L-7,14 L-10,-4 Z"
              fill={c.primary}
              strokeWidth={sw}
            />
            <path d="M0,-25 L10,-4 L7,14 L0,14 Z" fill={c.secondary} stroke="none" opacity={0.4} />
            <path d="M0,-25 L10,-4 L7,14 L-7,14 L-10,-4 Z" fill="none" strokeWidth={sw} />
            <line x1="0" y1="-24" x2="0" y2="-4" strokeWidth={1.8} />
            <circle cx="0" cy="-2" r="3" fill={c.deep} strokeWidth={1.5} />
            {/* Collar ferrule */}
            <rect x="-8" y="14" width="16" height="6" rx="1.5" fill={c.brass} strokeWidth={1.8} />
          </g>
        </g>
      );

    // ── 3. FIRST POST: Folded paper glider lifting off a ruled notebook card
    case 'first-post':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Notebook sheet below */}
          <rect x="33" y="57" width="38" height="27" rx="3" fill={c.secondary} strokeWidth={sw} />
          <line x1="39" y1="65" x2="60" y2="65" strokeWidth={1.5} opacity={0.55} />
          <line x1="39" y1="71" x2="64" y2="71" strokeWidth={1.5} opacity={0.45} />
          <line x1="39" y1="77" x2="54" y2="77" strokeWidth={1.5} opacity={0.45} />
          {/* Motion arc trail */}
          <path
            d="M36 53 C44 49, 49 47, 54 45"
            fill="none"
            stroke={c.primary}
            strokeWidth={1.6}
            strokeDasharray="3 3"
            opacity={0.75}
          />
          {/* Crisp origami paper plane */}
          <polygon
            points="88,33 35,48 56,56"
            fill={c.primary}
            strokeWidth={sw}
          />
          <polygon
            points="88,33 56,56 71,72"
            fill={c.primary}
            strokeWidth={sw}
          />
          <polygon
            points="88,33 56,56 59,68"
            fill={c.secondary}
            strokeWidth={sw}
          />
          <polygon
            points="59,68 65,61 56,56"
            fill={c.deep}
            strokeWidth={fine}
          />
        </g>
      );

    // ── 4. CURIOUS MIND: Precision optical prism splitting beam + magnifying ring
    case 'curious-mind':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Incoming study beam */}
          <line x1="27" y1="62" x2="47" y2="56" stroke={c.primary} strokeWidth={2.8} />
          {/* Refracted triple spectrum rays */}
          <line x1="72" y1="53" x2="92" y2="43" stroke={c.brass} strokeWidth={2.4} />
          <line x1="74" y1="57" x2="93" y2="57" stroke={c.primary} strokeWidth={2.4} />
          <line x1="72" y1="61" x2="92" y2="71" stroke={c.secondary} strokeWidth={2.4} />
          {/* Triangular optical prism */}
          <polygon
            points="60,31 83,75 37,75"
            fill={c.primary}
            strokeWidth={sw}
          />
          {/* Internal crystal refraction facet */}
          <polygon
            points="60,31 60,75 83,75"
            fill={c.secondary}
            stroke="none"
            opacity={0.5}
          />
          <polygon
            points="60,44 71,69 49,69"
            fill={c.deep}
            strokeWidth={1.3}
            opacity={0.28}
          />
          {/* Re-stroke prism edges cleanly */}
          <polygon points="60,31 83,75 37,75" fill="none" strokeWidth={sw} />
          {/* Aperture eye node at prism core */}
          <circle cx="60" cy="59" r="6.5" fill={c.deep} strokeWidth={1.8} />
          <circle cx="60" cy="59" r="2.6" fill={c.brass} stroke="none" />
          {/* Base plinth */}
          <rect x="42" y="79" width="36" height="4.5" rx="2" fill={c.secondary} strokeWidth={1.6} />
        </g>
      );

    // ── 5. HELPFUL PEER: Interlocking twin architectural dialogue tiles forming a bridge
    case 'helpful-peer':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Back right dialogue card */}
          <path
            d="M49 49 H83 A4 4 0 0 1 87 53 V72 A4 4 0 0 1 83 76 H77 L77 84 L67 76 H49 A4 4 0 0 1 45 72 V53 A4 4 0 0 1 49 49 Z"
            fill={c.secondary}
            strokeWidth={sw}
          />
          {/* Front left dialogue card */}
          <path
            d="M36 36 H68 A4 4 0 0 1 72 40 V58 A4 4 0 0 1 68 62 H50 L40 70 L40 62 H36 A4 4 0 0 1 32 58 V40 A4 4 0 0 1 36 36 Z"
            fill={c.primary}
            strokeWidth={sw}
          />
          {/* Clean lines inside front tile */}
          <line x1="40" y1="45" x2="62" y2="45" strokeWidth={2} />
          <line x1="40" y1="52" x2="55" y2="52" strokeWidth={2} opacity={0.65} />
          {/* Reply check spark inside back tile */}
          <polyline
            points="63,65 68,70 78,60"
            fill="none"
            stroke={c.deep}
            strokeWidth={2.5}
          />
        </g>
      );

    // ── 6. PROBLEM SOLVER: Interlocking geometric keystone clicking into vault ring
    case 'problem-solver':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Left arch block */}
          <path
            d="M32 76 L32 54 C32 45, 38 38, 46 36 L52 54 C48 56, 46 60, 46 65 L46 76 Z"
            fill={c.secondary}
            strokeWidth={sw}
          />
          {/* Right arch block */}
          <path
            d="M88 76 L88 54 C88 45, 82 38, 74 36 L68 54 C72 56, 74 60, 74 65 L74 76 Z"
            fill={c.secondary}
            strokeWidth={sw}
          />
          {/* Baseline foundation bar */}
          <rect x="29" y="76" width="62" height="6" rx="2" fill={c.deep} strokeWidth={1.8} />
          {/* Elevated central keystone clicking in */}
          <polygon
            points="49,30 71,30 66,54 54,54"
            fill={c.primary}
            strokeWidth={sw}
          />
          {/* Keystone brass face */}
          <polygon
            points="53,34 67,34 63.5,50 56.5,50"
            fill={c.brass}
            stroke="none"
            opacity={0.75}
          />
          {/* Precision calibration check inside keystone */}
          <polyline
            points="55.5,42 59,45.5 65,38.5"
            fill="none"
            stroke={c.keyline}
            strokeWidth={2.2}
          />
          {/* Subtle alignment ticks above */}
          <line x1="60" y1="22" x2="60" y2="26" stroke={c.primary} strokeWidth={1.8} />
          <line x1="46" y1="25" x2="48" y2="28" stroke={c.secondary} strokeWidth={1.5} />
          <line x1="74" y1="25" x2="72" y2="28" stroke={c.secondary} strokeWidth={1.5} />
        </g>
      );

    // ── 7. RESOURCE CURATOR: Stacked archival reference volumes + ribbon bookmark
    case 'resource-curator':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Bottom hardcover volume */}
          <rect x="30" y="68" width="60" height="14" rx="2.5" fill={c.deep} strokeWidth={sw} />
          <rect x="36" y="71" width="48" height="8" rx="1" fill={c.secondary} strokeWidth={1.2} />
          {/* Middle hardcover volume (offset right) */}
          <rect x="35" y="53" width="54" height="14" rx="2.5" fill={c.secondary} strokeWidth={sw} />
          <line x1="43" y1="60" x2="76" y2="60" strokeWidth={1.6} opacity={0.5} />
          {/* Top featured volume (offset left) */}
          <rect x="32" y="38" width="52" height="14" rx="2.5" fill={c.primary} strokeWidth={sw} />
          <rect x="38" y="42" width="12" height="6" rx="1" fill={c.brass} strokeWidth={1.2} />
          <line x1="55" y1="45" x2="76" y2="45" strokeWidth={1.8} />
          {/* Vertical hanging bookmark ribbon */}
          <path
            d="M68 38 L77 38 L77 65 L72.5 60.5 L68 65 Z"
            fill={c.brass}
            strokeWidth={1.8}
          />
          {/* Small top index star */}
          <polygon
            points="60,25 62,30 67,32 62,34 60,39 58,34 53,32 58,30"
            fill={c.primary}
            strokeWidth={1.3}
            transform="translate(0, -3) scale(0.85) translate(10.5, 5)"
          />
        </g>
      );

    // ── 8. CONNECTOR: Twin orbital student nodes linked by arched signal bridge
    case 'connector':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Outer subtle orbit arc */}
          <path
            d="M36 47 C48 31, 72 31, 84 47"
            fill="none"
            stroke={c.secondary}
            strokeWidth={2}
            strokeDasharray="4 3"
          />
          <path
            d="M36 73 C48 89, 72 89, 84 73"
            fill="none"
            stroke={c.secondary}
            strokeWidth={2}
          />
          {/* Central linking clasp */}
          <line x1="47" y1="60" x2="73" y2="60" stroke={c.primary} strokeWidth={4.5} />
          <line x1="47" y1="60" x2="73" y2="60" stroke={c.keyline} strokeWidth={1.4} />
          <polygon points="60,53 67,60 60,67 53,60" fill={c.brass} strokeWidth={1.8} />
          {/* Left node */}
          <circle cx="38" cy="60" r="11.5" fill={c.primary} strokeWidth={sw} />
          <circle cx="38" cy="60" r="5" fill={c.secondary} strokeWidth={1.4} />
          {/* Right node */}
          <circle cx="82" cy="60" r="11.5" fill={c.primary} strokeWidth={sw} />
          <circle cx="82" cy="60" r="5" fill={c.deep} strokeWidth={1.4} />
        </g>
      );

    // ── 9. CLUB REGULAR: Trio of collegiate pennant banners mounted on courtyard ring
    case 'club-regular':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Courtyard horizon ring */}
          <ellipse cx="60" cy="79" rx="26" ry="5.5" fill={c.deep} strokeWidth={1.8} />
          {/* Left pennant */}
          <line x1="39" y1="43" x2="39" y2="78" stroke={c.primary} strokeWidth={2.4} />
          <polygon points="39,44 60,50 39,56" fill={c.secondary} strokeWidth={1.8} />
          {/* Right pennant */}
          <line x1="81" y1="46" x2="81" y2="78" stroke={c.primary} strokeWidth={2.4} />
          <polygon points="81,47 61,53 81,59" fill={c.secondary} strokeWidth={1.8} />
          {/* Center tall master pennant */}
          <line x1="56" y1="30" x2="56" y2="80" stroke={c.brass} strokeWidth={2.8} />
          <circle cx="56" cy="29" r="2.6" fill={c.brass} strokeWidth={1.3} />
          <polygon points="56,33 84,41 56,49" fill={c.primary} strokeWidth={sw} />
          <line x1="61" y1="41" x2="72" y2="41" stroke={c.deep} strokeWidth={2} />
        </g>
      );

    // ── 10. RISING VOICE: Geometric amphitheatre wave / acoustic signal horn
    case 'rising-voice':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Measured acoustic wave arcs */}
          <path d="M73 48 C79 53, 79 63, 73 68" fill="none" stroke={c.secondary} strokeWidth={2.4} />
          <path d="M80 41 C89 50, 89 66, 80 75" fill="none" stroke={c.primary} strokeWidth={2.4} />
          <path d="M87 35 C97 47, 97 69, 87 81" fill="none" stroke={c.brass} strokeWidth={2} opacity={0.85} />
          {/* Handle grip */}
          <path d="M39 64 L44 80 L51 78 L46 63 Z" fill={c.deep} strokeWidth={sw} />
          {/* Horn mouthpiece */}
          <rect x="29" y="52" width="11" height="12" rx="3" fill={c.secondary} strokeWidth={sw} />
          {/* Horn conical bell */}
          <polygon points="40,52 66,38 66,78 40,64" fill={c.primary} strokeWidth={sw} />
          {/* Lower bevel shadow on bell */}
          <polygon points="40,59 66,62 66,78 40,64" fill={c.secondary} stroke="none" opacity={0.55} />
          <polygon points="40,52 66,38 66,78 40,64" fill="none" strokeWidth={sw} />
          {/* Bell rim */}
          <ellipse cx="66" cy="58" rx="3.2" ry="20" fill={c.brass} strokeWidth={1.8} />
        </g>
      );

    // ── 11. APPRECIATED: Faceted scholar's lantern radiating warm balanced rays
    case 'appreciated':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Cardinal light rays */}
          <line x1="60" y1="22" x2="60" y2="27" stroke={c.brass} strokeWidth={2} />
          <line x1="30" y1="58" x2="36" y2="58" stroke={c.brass} strokeWidth={2} />
          <line x1="84" y1="58" x2="90" y2="58" stroke={c.brass} strokeWidth={2} />
          <line x1="36" y1="40" x2="41" y2="44" stroke={c.secondary} strokeWidth={1.8} />
          <line x1="84" y1="40" x2="79" y2="44" stroke={c.secondary} strokeWidth={1.8} />
          {/* Top bail ring */}
          <circle cx="60" cy="31" r="4.2" fill="none" stroke={c.primary} strokeWidth={2.2} />
          {/* Lantern cap */}
          <polygon points="46,43 74,43 68,35 52,35" fill={c.deep} strokeWidth={sw} />
          {/* Lantern faceted glass body */}
          <polygon points="45,43 75,43 72,74 48,74" fill={c.primary} strokeWidth={sw} />
          {/* Inner glowing faceted diamond core */}
          <polygon points="60,47 68,58.5 60,70 52,58.5" fill={c.brass} strokeWidth={1.6} />
          <polygon points="60,51 64.5,58.5 60,66 55.5,58.5" fill={c.primary} stroke="none" opacity={0.75} />
          {/* Side mullions */}
          <line x1="51" y1="43" x2="52" y2="74" strokeWidth={1.3} opacity={0.55} />
          <line x1="69" y1="43" x2="68" y2="74" strokeWidth={1.3} opacity={0.55} />
          {/* Lantern plinth base */}
          <polygon points="43,74 77,74 80,82 40,82" fill={c.secondary} strokeWidth={sw} />
        </g>
      );

    // ── 12. ACTIVE VOICE: Five stepped archival index cards crowned by pen mark
    case 'active-voice':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Stepped deck of 4 back cards */}
          <rect x="44" y="32" width="40" height="32" rx="3" fill={c.deep} strokeWidth={1.8} />
          <rect x="40" y="37" width="40" height="32" rx="3" fill={c.secondary} strokeWidth={1.8} />
          <rect x="36" y="42" width="40" height="32" rx="3" fill={c.deep} strokeWidth={1.8} opacity={0.85} />
          {/* Front primary card */}
          <rect x="32" y="48" width="42" height="34" rx="3.5" fill={c.primary} strokeWidth={sw} />
          {/* Tab header accent */}
          <rect x="32" y="48" width="42" height="9" rx="2.5" fill={c.brass} strokeWidth={1.8} />
          {/* Clean lines */}
          <line x1="39" y1="64" x2="66" y2="64" strokeWidth={2} />
          <line x1="39" y1="70.5" x2="62" y2="70.5" strokeWidth={2} opacity={0.65} />
          <line x1="39" y1="77" x2="54" y2="77" strokeWidth={2} opacity={0.45} />
          {/* Small Roman numeral V crest marker */}
          <polyline
            points="75,45 81,57 87,45"
            fill="none"
            stroke={c.primary}
            strokeWidth={2.8}
          />
          <polyline
            points="75,45 81,57 87,45"
            fill="none"
            stroke={c.keyline}
            strokeWidth={1.1}
          />
        </g>
      );

    // ── 13. STEADY CADENCE: Precision brass-and-enamel studio metronome
    case 'steady-cadence':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Metronome body pyramid */}
          <polygon points="51,31 69,31 82,81 38,81" fill={c.primary} strokeWidth={sw} />
          {/* Side shadow plane */}
          <polygon points="60,31 69,31 82,81 60,81" fill={c.secondary} stroke="none" opacity={0.45} />
          <polygon points="51,31 69,31 82,81 38,81" fill="none" strokeWidth={sw} />
          {/* Inner recessed tempo track */}
          <polygon points="56,37 64,37 68,69 52,69" fill={c.deep} strokeWidth={1.6} />
          {/* Horizontal tempo scale ticks */}
          <line x1="57" y1="44" x2="63" y2="44" stroke={c.secondary} strokeWidth={1.2} />
          <line x1="56.5" y1="51" x2="63.5" y2="51" stroke={c.secondary} strokeWidth={1.2} />
          <line x1="56" y1="58" x2="64" y2="58" stroke={c.secondary} strokeWidth={1.2} />
          {/* Swinging pendulum rod & counterweight */}
          <line x1="60" y1="68" x2="77" y2="33" stroke={c.brass} strokeWidth={2.8} />
          <polygon points="71,41 78,44 74,51 67,48" fill={c.brass} strokeWidth={1.6} />
          {/* Motion arc */}
          <path
            d="M44 37 C52 31, 68 31, 74 35"
            fill="none"
            stroke={c.secondary}
            strokeWidth={1.5}
            strokeDasharray="2.5 2.5"
          />
          {/* Base cover plate & feet */}
          <rect x="35" y="71" width="50" height="10" rx="2" fill={c.secondary} strokeWidth={sw} />
          <circle cx="60" cy="76" r="2.2" fill={c.deep} stroke="none" />
        </g>
      );

    // ── 14. DEDICATED SCHOLAR: Architectural twin-column hourglass with faceted sand
    case 'dedicated-scholar':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Twin side columns */}
          <line x1="40" y1="33" x2="40" y2="83" stroke={c.secondary} strokeWidth={2.6} />
          <line x1="80" y1="33" x2="80" y2="83" stroke={c.secondary} strokeWidth={2.6} />
          {/* Upper & lower glass bulbs */}
          <path
            d="M45 34 H75 C75 47, 65 55, 60 58 C55 55, 45 47, 45 34 Z"
            fill={c.primary}
            strokeWidth={sw}
          />
          <path
            d="M45 82 H75 C75 69, 65 61, 60 58 C55 61, 45 69, 45 82 Z"
            fill={c.primary}
            strokeWidth={sw}
          />
          {/* Faceted upper sand */}
          <polygon points="50,42 70,42 60,54" fill={c.brass} strokeWidth={1.2} />
          {/* Falling golden stream */}
          <line x1="60" y1="58" x2="60" y2="70" stroke={c.brass} strokeWidth={2} strokeDasharray="2 2" />
          {/* Faceted lower sand pyramid */}
          <polygon points="49,80 71,80 60,67" fill={c.brass} strokeWidth={1.2} />
          {/* Top & bottom caps */}
          <rect x="35" y="29" width="50" height="5.5" rx="2" fill={c.secondary} strokeWidth={sw} />
          <rect x="35" y="81.5" width="50" height="5.5" rx="2" fill={c.secondary} strokeWidth={sw} />
        </g>
      );

    // ── 15. WINTER TERM '26: 6-fold architectural ice crystal astrolabe
    case 'winter-term':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Precision astrolabe backdrop ring */}
          <circle cx="60" cy="60" r="24" fill="none" stroke={c.secondary} strokeWidth={1.5} opacity={0.55} />
          {/* 6 primary crystalline axes with chevron barbs */}
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 60 60)`}>
              <line x1="60" y1="60" x2="60" y2="30" stroke={c.primary} strokeWidth={3} />
              <line x1="60" y1="60" x2="60" y2="30" stroke={c.keyline} strokeWidth={0.9} opacity={0.5} />
              <polyline
                points="53,41 60,35 67,41"
                fill="none"
                stroke={c.primary}
                strokeWidth={2.2}
              />
              <polyline
                points="55.5,48.5 60,44.5 64.5,48.5"
                fill="none"
                stroke={c.secondary}
                strokeWidth={1.6}
              />
              <polygon points="60,26 62.6,30 60,34 57.4,30" fill={c.secondary} strokeWidth={1.2} />
            </g>
          ))}
          {/* Center faceted hexagonal crystal core */}
          <polygon
            points="60,49 69.5,54.5 69.5,65.5 60,71 50.5,65.5 50.5,54.5"
            fill={c.primary}
            strokeWidth={sw}
          />
          <polygon
            points="60,53.5 65.6,56.7 65.6,63.3 60,66.5 54.4,63.3 54.4,56.7"
            fill={c.secondary}
            strokeWidth={1.3}
          />
          <circle cx="60" cy="60" r="2.6" fill={c.brass} strokeWidth={1} />
        </g>
      );

    // ── 16. FOUNDING CLASS: Celestial meridian astrolabe + rising keystone star
    case 'founding-member':
      return (
        <g stroke={c.keyline} strokeLinejoin="round" strokeLinecap="round">
          {/* Tilted armillary meridian rings */}
          <ellipse
            cx="60"
            cy="58"
            rx="27"
            ry="11"
            transform="rotate(-24 60 58)"
            fill="none"
            stroke={c.secondary}
            strokeWidth={2.1}
          />
          <ellipse
            cx="60"
            cy="58"
            rx="27"
            ry="11"
            transform="rotate(24 60 58)"
            fill="none"
            stroke={c.secondary}
            strokeWidth={1.6}
            opacity={0.75}
          />
          {/* Main equatorial ring */}
          <circle cx="60" cy="58" r="22" fill="none" stroke={c.brass} strokeWidth={2.6} />
          <circle cx="60" cy="58" r="18.5" fill="none" stroke={c.keyline} strokeWidth={0.9} opacity={0.55} />
          {/* Cardinal calibration diamonds */}
          <polygon points="60,32 63,36 60,40 57,36" fill={c.primary} strokeWidth={1.2} />
          <polygon points="34,58 38,55 42,58 38,61" fill={c.primary} strokeWidth={1.2} />
          <polygon points="86,58 82,55 78,58 82,61" fill={c.primary} strokeWidth={1.2} />
          {/* Rising central 4-point sovereign compass star */}
          <polygon
            points="60,38 65.5,52.5 80,58 65.5,63.5 60,78 54.5,63.5 40,58 54.5,52.5"
            fill={c.primary}
            strokeWidth={sw}
          />
          {/* Dual-tone facets on star */}
          <polygon points="60,38 65.5,52.5 60,58" fill={c.brass} stroke="none" />
          <polygon points="80,58 65.5,63.5 60,58" fill={c.brass} stroke="none" />
          <polygon points="60,78 54.5,63.5 60,58" fill={c.brass} stroke="none" />
          <polygon points="40,58 54.5,52.5 60,58" fill={c.brass} stroke="none" />
          <polygon
            points="60,38 65.5,52.5 80,58 65.5,63.5 60,78 54.5,63.5 40,58 54.5,52.5"
            fill="none"
            strokeWidth={sw}
          />
          <circle cx="60" cy="58" r="4" fill={c.deep} stroke={c.brass} strokeWidth={1.6} />
          {/* Architectural founding plinth */}
          <rect x="44" y="81" width="32" height="5" rx="1.8" fill={c.brass} strokeWidth={1.8} />
        </g>
      );
  }
}
