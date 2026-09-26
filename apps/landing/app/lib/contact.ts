import { API } from './waitlist';

/** What a message can be about, as the backend files it. */
export const CONTACT_TOPICS = [
  { code: 'general', label: 'General question' },
  { code: 'account', label: 'My account' },
  { code: 'business', label: 'Business & partnerships' },
  { code: 'press', label: 'Press' },
  { code: 'security', label: 'Security' },
] as const;

export type ContactTopic = (typeof CONTACT_TOPICS)[number]['code'];

export type ContactMessage = {
  topic: ContactTopic;
  name?: string;
  email: string;
  message: string;
  /** Left empty by people; bots fill it in. */
  website?: string;
};

/** Sends a message to NyZen's inbox. Resolves to its reference, or throws what went wrong. */
export async function sendContactMessage(message: ContactMessage): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${API}/public/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(message),
    });
  } catch {
    throw new Error('We couldn’t reach NyZen. Check your connection and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 429) throw new Error('That’s a lot of messages. Please wait a few minutes and try again.');
  if (!response.ok) {
    const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null;
    throw new Error(first || data?.message || 'Your message didn’t send. Please try again.');
  }
  return String(data.reference ?? '');
}
