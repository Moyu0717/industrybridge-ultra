/* What both backend scripts share. The backend that was handed in with the first repositories is frozen:
 * nothing here may ever write to it. */
export const SHARED = 'iobdfmahakcpimtktvbv';
export const SITE = 'https://moyu0717.github.io/industrybridge-ultra/';

/** The reference of a Supabase project, the 20 letters in its address. Refuses the frozen backend. */
export function ownRef(ref) {
  if (!/^[a-z]{20}$/.test(ref || '')) throw new Error('Give the project reference: the 20 small letters in https://<reference>.supabase.co');
  if (ref === SHARED) throw new Error('This is the backend that was handed in for the competition. It must not change.');
  return ref;
}
