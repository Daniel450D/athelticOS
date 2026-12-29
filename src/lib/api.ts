import type { ActivityInput, ProfileData, ProfileSummary } from '../../shared/types.ts';

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/${path}`, {
      method, credentials: 'same-origin',
      ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    });
  } catch {
    throw new ApiError(0, method === 'GET' ? 'Keine Verbindung.' : 'Keine Verbindung. Die Änderung wurde nicht gespeichert.');
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, (data as any)?.error ?? 'Das hat nicht geklappt.');
  return data as T;
}

export const api = {
  state: () => call<{ configured: boolean; authed: boolean }>('GET', 'state'),
  profiles: () => call<ProfileSummary[]>('GET', 'profiles'),
  profile: (id: string) => call<ProfileData>('GET', `profiles/${id}`),
  importActivities: (id: string, activities: ActivityInput[]) =>
    call<{ added: number; data: ProfileData }>('POST', `profiles/${id}/activities`, { activities }),
  async calendar(id: string): Promise<string> {
    const r = await fetch(`/api/profiles/${id}/calendar`);
    if (!r.ok) throw new ApiError(r.status, ((await r.json().catch(() => null)) as any)?.error ?? 'Der Kalender ist nicht erreichbar.');
    return r.text();
  },
};
