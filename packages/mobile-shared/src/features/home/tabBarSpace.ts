/** The tab bar's measurements, shared by the bar and the tabs above it. */
export const TAB_BAR = {
  /** The bar's own height, above the phone's bottom inset. */
  height: 62,
};

/**
 * Room each tab leaves at the end of its content. The bar sits below the page rather than over
 * it, so this is only breathing space after the last row.
 */
export function useTabBarSpace() {
  return 24;
}
