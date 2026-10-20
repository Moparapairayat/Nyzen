import * as SecureStore from 'expo-secure-store';

/**
 * Whether the customer has said they understand the one rule of a network's address (only USDT,
 * only on that network). Asked once per network on this phone; a phone that can't remember just
 * asks again.
 */
const key = (network: string) => `usdt_network_ack_v1_${network.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;

export const usdtAcknowledgement = {
  async isGiven(network: string): Promise<boolean> {
    try {
      return (await SecureStore.getItemAsync(key(network))) === 'yes';
    } catch {
      return false;
    }
  },

  async give(network: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(key(network), 'yes');
    } catch {
      // Asked again next time: the safe way round.
    }
  },
};
