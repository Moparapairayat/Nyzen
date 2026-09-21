// Turning a screen into an image is native-only; receipts fall back to sharing text.
import React from 'react';
import { View } from 'react-native';

export const ViewShot = React.forwardRef(function ViewShot(props, ref) {
  React.useImperativeHandle(ref, () => ({ capture: async () => null }));
  return React.createElement(View, props, props.children);
});

export async function captureRef() {
  throw new Error('Saving an image is only available in the app.');
}

export async function captureScreen() {
  throw new Error('Saving an image is only available in the app.');
}

export default ViewShot;
