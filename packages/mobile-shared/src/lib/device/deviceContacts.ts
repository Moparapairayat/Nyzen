import * as Contacts from 'expo-contacts';

export type LocalPhoneContact = {
  id: string;
  name: string;
  phone: string;
};

export type LocalPhoneContactsResult = {
  permission: 'granted' | 'denied' | 'undetermined' | 'unavailable';
  contacts: LocalPhoneContact[];
  error?: string;
};

const normalizePermission = (
  status: Contacts.PermissionStatus | string,
): 'granted' | 'denied' | 'undetermined' => {
  const value = String(status ?? '').trim().toLowerCase();
  if (value === 'granted' || value === 'denied' || value === 'undetermined') {
    return value;
  }
  return 'undetermined';
};

const sanitizePhone = (value: string): string => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/[^\d]/g, '');
  if (!digits) return '';
  return trimmed.startsWith('+') ? `+${digits}` : digits;
};

const mapContactName = (contact: Contacts.Contact): string => {
  const fullName = String(contact.name ?? '').trim();
  if (fullName) return fullName;

  const first = String(contact.firstName ?? '').trim();
  const last = String(contact.lastName ?? '').trim();
  const joined = [first, last].filter(Boolean).join(' ').trim();
  if (joined) return joined;

  const org = String(contact.company ?? '').trim();
  if (org) return org;
  return 'Contact';
};

const mapContactPhone = (contact: Contacts.Contact): string => {
  const numbers = Array.isArray(contact.phoneNumbers) ? contact.phoneNumbers : [];
  for (const row of numbers) {
    const normalized = sanitizePhone(String(row?.number ?? ''));
    if (normalized) return normalized;
  }
  return '';
};

export async function getLocalPhoneContacts(
  options: { forcePrompt?: boolean; pageSize?: number } = {},
): Promise<LocalPhoneContactsResult> {
  const pageSize = Number.isFinite(Number(options.pageSize))
    ? Math.max(50, Math.min(500, Number(options.pageSize)))
    : 250;

  try {
    const permissionResponse = options.forcePrompt
      ? await Contacts.requestPermissionsAsync()
      : await Contacts.getPermissionsAsync();

    if (permissionResponse.status !== Contacts.PermissionStatus.GRANTED) {
      if (!options.forcePrompt && permissionResponse.canAskAgain !== false) {
        const requested = await Contacts.requestPermissionsAsync();
        if (requested.status !== Contacts.PermissionStatus.GRANTED) {
          return { permission: normalizePermission(requested.status), contacts: [] };
        }
      } else {
        return { permission: normalizePermission(permissionResponse.status), contacts: [] };
      }
    }

    const records: LocalPhoneContact[] = [];
    const dedupe = new Set<string>();
    let pageOffset = 0;

    while (true) {
      const response = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
        pageSize,
        pageOffset,
      });

      const rows = Array.isArray(response.data) ? response.data : [];
      for (const contact of rows) {
        const phone = mapContactPhone(contact);
        if (!phone) continue;
        const key = phone.replace(/[^\d]/g, '');
        if (!key || dedupe.has(key)) continue;
        dedupe.add(key);
        records.push({
          id: String(contact.id ?? `local-${records.length + 1}`),
          name: mapContactName(contact),
          phone,
        });
      }

      if (!response.hasNextPage) break;
      pageOffset += pageSize;
      if (pageOffset > 5000) break;
    }

    return {
      permission: 'granted',
      contacts: records,
    };
  } catch (error: any) {
    const message = String(error?.message ?? '').trim();
    if (/cannot find native module|unavailable/i.test(message)) {
      return { permission: 'unavailable', contacts: [], error: 'Contacts module unavailable.' };
    }
    return {
      permission: 'unavailable',
      contacts: [],
      error: message || 'Unable to load local contacts.',
    };
  }
}
