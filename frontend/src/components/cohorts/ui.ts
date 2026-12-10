/** Shared styles and helpers for the Cohorts page and its dialogs. */
export const primaryButton =
  'rounded-lg px-5 py-2.5 font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50';
export const primaryStyle = { background: 'linear-gradient(135deg, #FF9148, #E8722E)' };
export const secondaryButton = 'rounded-lg border border-gray-300 px-5 py-2.5 font-medium text-gray-700 hover:bg-gray-50';
export const inputClass = 'w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-orange-400 focus:outline-none';

/** Pulls the server's message out of an axios error. */
export function errorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: string } } })?.response?.data;
  return data?.message || fallback;
}
