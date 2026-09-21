// A browser can't nest a native WebView, so the page is shown in an iframe.
import React from 'react';

export function WebView({ source, style, onLoadEnd, onNavigationStateChange }) {
  const uri = typeof source === 'object' && source ? source.uri : undefined;
  return React.createElement('iframe', {
    src: uri,
    onLoad: () => {
      onLoadEnd?.();
      if (uri) onNavigationStateChange?.({ url: uri, loading: false });
    },
    style: { border: 'none', width: '100%', height: '100%', ...(style ?? {}) },
  });
}

export default WebView;
