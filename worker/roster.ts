import { parseReading, type RosterReading } from '../shared/shifts.ts';

/** Bilderkennung über Workers AI im eigenen Cloudflare-Konto, ohne weiteren Dienst und ohne Schlüssel. */
export interface Vision { run(model: string, input: unknown): Promise<any> }
export class VisionError extends Error { constructor(public status: number, msg: string) { super(msg); } }

// Das zweite Modell springt ein, wenn das erste ausfällt oder Unlesbares liefert.
const MODELS: [string, object][] = [
  ['@cf/qwen/qwen3.8-27b', { reasoning_effort: 'low' }],
  ['@cf/google/gemma-4-26b-a4b-it', { chat_template_kwargs: { enable_thinking: false } }],
];

const prompt = (name: string, today: string) => `Das Foto zeigt einen Dienstplan als Tabelle mit mehreren Personen. Lies nur die Dienste einer Person ab.
Gesuchte Person: ${JSON.stringify(name)}. In der linken Spalte steht meist der Nachname und darunter der Vorname. Die Angabe kann auch nur eines von beiden sein.
Heute ist ${today}. Jahr, Monat und Tage stehen in der Kopfzeile, zum Beispiel "Mo 4". Ein Plan kann über den Monatswechsel laufen.

Vorgehen:
1. Auf dem Foto können mehrere Tabellen stehen. Suche in allen die Zeile der Person.
2. Das Blatt ist oft schräg fotografiert, eine Zeile kann also nach rechts ansteigen oder abfallen. Folge den gedruckten Linien über und unter dem Namen von links nach rechts, nicht der Bildkante.
3. Lies jedes Feld dieser Zeile und ordne es dem Tag in der Kopfzeile derselben Tabelle zu.
In einem Feld stehen oft drei Zeilen: Aufgabe, Uhrzeit von bis, Pause (etwa "0:30"). In text gehört die Uhrzeit wie gedruckt, etwa "06:00-14:00". Ohne Uhrzeit gehört der Eintrag selbst hinein, etwa "FZ", "Urlaub" oder "---". Leeres Feld: "". Die Pause lässt du weg.
Ist ein Feld nicht sicher lesbar, lass den Tag weg. Rate nie. Gib nichts über andere Personen aus.
Passen mehrere Personen zum Namen, setze ambiguous auf true. Steht die Person nicht auf dem Plan, setze found auf false. In beiden Fällen bleibt days leer.

Antworte nur mit JSON in dieser Form:
{"found":true,"ambiguous":false,"row":"Name wie auf dem Plan","days":[{"date":"JJJJ-MM-TT","weekday":"Mo","text":"06:00-14:00"}]}`;

/** Das Foto wird nur durchgereicht, nie gespeichert und nie protokolliert. */
export async function readRoster(ai: Vision | undefined, jpeg: string, name: string, today: string): Promise<RosterReading> {
  if (!ai) throw new VisionError(503, 'Die Bilderkennung ist hier nicht eingerichtet. Du kannst die Schichten von Hand eintragen.');
  for (const [model, extra] of MODELS) {
    let r: any;
    try {
      r = await ai.run(model, {
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt(name, today) }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg}` } }] }],
        max_completion_tokens: 6000, temperature: 0, ...extra,
      });
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      if (/neurons|daily|allocation|4006/i.test(m)) throw new VisionError(429, 'Das kostenlose Tageskontingent der Bilderkennung ist aufgebraucht. Morgen geht es wieder, oder du trägst die Schichten von Hand ein.');
      console.error('Bilderkennung nicht erreichbar', model);
      continue;
    }
    const answer = r?.choices?.[0]?.message?.content ?? r?.response;
    const read = parseReading(typeof answer === 'string' ? answer : JSON.stringify(answer ?? ''));
    if (read) return read;
  }
  throw new VisionError(502, 'Das Foto ließ sich nicht ablesen. Versuch es noch einmal oder trag die Schichten von Hand ein.');
}
