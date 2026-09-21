// Push notifications are a phone feature; in the browser every call is a no-op.
const noop = () => {};
const OneSignal = {
  initialize: noop,
  login: noop,
  logout: noop,
  setConsentGiven: noop,
  Debug: { setLogLevel: noop },
  Notifications: {
    requestPermission: async () => false,
    addEventListener: noop,
    removeEventListener: noop,
    hasPermission: () => false,
  },
  User: {
    addTag: noop,
    removeTag: noop,
    pushSubscription: { getIdAsync: async () => null, optIn: noop, optOut: noop, addEventListener: noop },
  },
  InAppMessages: { addEventListener: noop },
};

export const LogLevel = { None: 0, Verbose: 6 };
export { OneSignal };
export default OneSignal;
