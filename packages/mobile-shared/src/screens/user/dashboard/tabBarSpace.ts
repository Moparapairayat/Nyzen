import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** The floating tab bar's measurements, shared by the bar and the tabs under it. */
export const TAB_BAR = {
  capsuleHeight: 68,
  /** Space between the capsule and the bottom of the screen (above the phone's own inset). */
  bottomGap: 10,
  /** How far the scan button rises above the capsule. */
  scanRise: 22,
};

/** Room each tab leaves at the end of its content, so the last row scrolls clear of the bar. */
export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  return insets.bottom + TAB_BAR.bottomGap + TAB_BAR.capsuleHeight + TAB_BAR.scanRise + 16;
}
