// Saving to the phone's gallery has no browser equivalent.
export async function requestPermissionsAsync() {
  return { granted: false, status: 'denied' };
}
export async function getPermissionsAsync() {
  return { granted: false, status: 'denied' };
}
export async function saveToLibraryAsync() {
  throw new Error('Saving to your photos is only available in the app.');
}
export async function createAssetAsync() {
  throw new Error('Saving to your photos is only available in the app.');
}
export default { requestPermissionsAsync, getPermissionsAsync, saveToLibraryAsync, createAssetAsync };
