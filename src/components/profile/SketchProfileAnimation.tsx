import { ProfileBannerAnimation } from './ProfileBannerAnimation';

/**
 * Animated hand-drawn Sketch profile header overlay.
 * Delegates to the unified ProfileBannerAnimation component.
 */
export function SketchProfileAnimation({ compact = false }: { compact?: boolean }) {
  return <ProfileBannerAnimation animation="sketch" compact={compact} />;
}
