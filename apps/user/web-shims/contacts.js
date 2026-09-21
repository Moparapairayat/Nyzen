// The phone's address book isn't reachable from a browser.
export const Fields = { Name: 'name', PhoneNumbers: 'phoneNumbers', Emails: 'emails', Image: 'image' };
export async function requestPermissionsAsync() {
  return { granted: false, status: 'denied' };
}
export async function getPermissionsAsync() {
  return { granted: false, status: 'denied' };
}
export async function getContactsAsync() {
  return { data: [], hasNextPage: false, hasPreviousPage: false };
}
export default { Fields, requestPermissionsAsync, getPermissionsAsync, getContactsAsync };
