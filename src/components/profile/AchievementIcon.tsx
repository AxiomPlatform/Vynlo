import {
  getAchievementById,
  resolveArtworkIdFromLegacyIcon,
  type AchievementIconId,
  type BadgeArtworkId,
  type BadgeState,
} from '../../lib/badgeCatalog';
import { AchievementBadge, type BadgeSize } from '../badges/AchievementBadge';

/**
 * Backwards-compatible wrapper that renders Vynlo's redesigned collectible
 * enamel emblem SVG instead of a generic Lucide icon.
 */
export function AchievementIcon({
  id,
  icon,
  state = 'unlocked',
  size = 'sm',
  px,
  className = '',
}: {
  id?: BadgeArtworkId | string;
  icon?: AchievementIconId;
  state?: BadgeState;
  size?: BadgeSize;
  px?: number;
  className?: string;
}) {
  const def =
    (id ? getAchievementById(id) : undefined) ??
    (icon ? getAchievementById(resolveArtworkIdFromLegacyIcon(icon)) : undefined) ??
    getAchievementById('new-scholar')!;

  return (
    <AchievementBadge
      id={def.id}
      category={def.category}
      rarity={def.rarity}
      state={state}
      size={size}
      px={px}
      className={className}
    />
  );
}
