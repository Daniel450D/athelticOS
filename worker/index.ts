import { FamilyStore } from './store.ts';
export { FamilyStore };

interface Env { FAMILY: DurableObjectNamespace<FamilyStore>; JURISDICTION?: string }

// Eine Familie, eine Datenbank. Mit JURISDICTION=eu bleiben die Daten in der EU.
// Den Wert nach dem ersten Start nicht mehr ändern: Er zeigt sonst auf eine andere,
// leere Datenbank. Lokal ist er leer, weil wrangler dev ihn nicht unterstützt.
const store = (env: Env) => {
  const ns = env.JURISDICTION === 'eu' ? env.FAMILY.jurisdiction('eu') : env.FAMILY;
  return ns.get(ns.idFromName('family'));
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return store(env).fetch(req);
  },
  async scheduled(_ctrl, env) {
    await store(env).nightly();
  },
} satisfies ExportedHandler<Env>;
