import { MUSCLE_NAME, type Muscle } from './muscles.ts';

export interface Exercise {
  id: string; name: string;
  /** Wortlaut im Trainingsplan. Darüber finden auch schon gespeicherte Einheiten ihre Anleitung. */
  match: string;
  muscles: Muscle[]; how: string[]; watch: string; easier?: string; harder?: string;
}

const LIST: Exercise[] = [
  { id: 'armkreisen', name: 'Armkreisen', match: 'Armkreisen', muscles: ['schultern'],
    how: ['Stell dich hüftbreit hin, die Arme hängen locker.', 'Führe beide Arme gestreckt in großen Kreisen seitlich nach oben und wieder nach unten.', 'Nach etwa 10 Kreisen die Richtung wechseln.'],
    watch: 'Rippen unten lassen und nicht ins Hohlkreuz ausweichen.' },
  { id: 'hueftkreisen', name: 'Hüftkreisen', match: 'Hüftkreisen', muscles: ['kreuz', 'gesaess'],
    how: ['Stell dich schulterbreit hin und leg die Hände an die Hüfte.', 'Schiebe das Becken langsam im Kreis: zur Seite, nach vorn, zur anderen Seite, nach hinten.', 'Etwa 10 Kreise in jede Richtung.'],
    watch: 'Kopf und Füße bleiben ruhig, nur das Becken kreist.' },
  { id: 'hampelmann', name: 'Hampelmänner', match: 'Hampelmänner', muscles: ['waden', 'schultern'],
    how: ['Steh aufrecht, Füße zusammen, Arme neben dem Körper.', 'Spring in die Grätsche und führe die Arme dabei seitlich über den Kopf.', 'Spring zurück in den Stand und finde einen gleichmäßigen Rhythmus.'],
    watch: 'Weich auf dem Vorfuß landen, die Knie bleiben leicht gebeugt.', easier: 'Statt zu springen abwechselnd links und rechts zur Seite tippen.' },
  { id: 'rudern', name: 'Rudern am Tisch', match: 'Rudern am Tisch', muscles: ['ruecken', 'arme'],
    how: ['Leg dich unter einen schweren, stabilen Tisch und greif die Kante etwas weiter als schulterbreit. An Ringen hängst du dich genauso darunter.', 'Streck die Arme, stell die Fersen auf und spann den Körper zu einer geraden Linie.', 'Zieh die Brust zur Kante, die Ellenbogen gehen nah am Körper nach unten.', 'Kurz halten, dann in 2 bis 3 Sekunden ablassen, bis die Arme gestreckt sind.'],
    watch: 'Die Hüfte hängt nicht durch. Prüfe vorher, dass der Tisch nicht kippt.', easier: 'Knie beugen und die Füße flach aufstellen.', harder: 'Füße auf einen Hocker legen.' },
  { id: 'klimmzug', name: 'Klimmzüge', match: 'Klimmzüge', muscles: ['ruecken', 'arme'],
    how: ['Greif die Stange etwas weiter als schulterbreit, die Handflächen zeigen von dir weg.', 'Häng dich aus, zieh die Schultern von den Ohren weg und spann Bauch und Gesäß an.', 'Zieh die Ellenbogen nach unten zu den Rippen, bis das Kinn über der Stange ist.', 'In 2 bis 3 Sekunden ablassen, bis die Arme gestreckt sind.'],
    watch: 'Kein Schwung aus den Beinen, die Schultern bleiben unten.', easier: 'Ein Widerstandsband unter die Füße nehmen oder nach oben springen und nur langsam ablassen.', harder: 'Oben 2 Sekunden halten.' },
  { id: 'liegestuetz-erhoeht', name: 'Liegestütze, Hände erhöht', match: 'Liegestütze, Hände erhöht', muscles: ['brust', 'arme', 'schultern'],
    how: ['Stütz die Hände etwas weiter als schulterbreit auf eine feste Bank, Treppenstufe oder Tischkante.', 'Geh mit den Füßen zurück, bis Kopf, Hüfte und Fersen eine Linie bilden.', 'Senk die Brust langsam zur Kante. Die Ellenbogen zeigen schräg nach hinten, etwa 45 Grad vom Körper weg.', 'Drück dich hoch, bis die Arme gestreckt sind.'],
    watch: 'Bauch und Gesäß bleiben fest, damit die Hüfte nicht durchhängt.', easier: 'Höhere Kante oder Wand.', harder: 'Niedrigere Kante, später am Boden.' },
  { id: 'liegestuetz', name: 'Liegestütze', match: 'Liegestütze', muscles: ['brust', 'arme', 'schultern'],
    how: ['Setz die Hände etwas weiter als schulterbreit auf, auf Höhe der Brust.', 'Spann Bauch und Gesäß an, Kopf bis Fersen bilden eine Linie.', 'Senk dich in 2 Sekunden ab, bis die Brust knapp über dem Boden ist. Die Ellenbogen zeigen schräg nach hinten, etwa 45 Grad vom Körper weg.', 'Drück dich kräftig hoch und atme dabei aus.'],
    watch: 'Die Hüfte sinkt nicht ab, der Blick geht zum Boden.', easier: 'Hände auf eine Bank stützen.', harder: 'Füße erhöht aufstellen oder unten 2 Sekunden halten.' },
  { id: 'dips', name: 'Dips', match: 'Dips', muscles: ['brust', 'arme', 'schultern'],
    how: ['Stütz dich zwischen zwei festen Holmen auf, die Arme sind gestreckt, die Schultern unten.', 'Neig den Oberkörper leicht nach vorn und winkle die Beine an.', 'Senk dich langsam ab, bis die Oberarme etwa waagerecht sind. Die Ellenbogen zeigen nach hinten.', 'Drück dich hoch, bis die Arme gestreckt sind.'],
    watch: 'Nur so tief, wie es sich in der Schulter gut anfühlt. Die Schultern nicht zu den Ohren ziehen.', easier: 'Ein Widerstandsband unter die Knie nehmen oder nur langsam ablassen.', harder: 'Unten 2 Sekunden halten.' },
  { id: 'pistol', name: 'Pistol Squats', match: 'Pistol Squats', muscles: ['oberschenkel', 'gesaess'],
    how: ['Steh auf einem Bein, streck das andere nach vorn und die Arme als Gegengewicht nach vorn.', 'Schieb die Hüfte zurück und beug das Standbein langsam, so tief du kontrolliert kommst.', 'Drück dich über den ganzen Fuß wieder hoch, ohne das freie Bein abzusetzen.', 'Erst alle Wiederholungen auf einer Seite, dann wechseln.'],
    watch: 'Die Ferse bleibt am Boden, das Knie zeigt über die Fußspitze und fällt nicht nach innen.', easier: 'Auf eine Bank absetzen oder dich am Türrahmen festhalten.', harder: 'Unten 2 Sekunden halten.' },
  { id: 'bulgarisch', name: 'Bulgarische Kniebeugen', match: 'Bulgarische Kniebeugen', muscles: ['oberschenkel', 'gesaess'],
    how: ['Stell dich einen großen Schritt vor eine Bank und leg den Fußrücken des hinteren Beins darauf.', 'Senk dich senkrecht ab, bis der vordere Oberschenkel etwa waagerecht ist.', 'Drück dich über den ganzen vorderen Fuß wieder hoch.', 'Erst alle Wiederholungen auf einer Seite, dann wechseln.'],
    watch: 'Das vordere Knie zeigt in Richtung Fußspitze, die Ferse bleibt am Boden.', easier: 'Hinteren Fuß am Boden lassen (Ausfallschritt).', harder: 'Einen Rucksack mit Gewicht tragen.' },
  { id: 'wadenheben', name: 'Wadenheben einbeinig', match: 'Wadenheben einbeinig', muscles: ['waden'],
    how: ['Stell den Vorfuß eines Beins auf eine Stufe und halte dich leicht an der Wand fest.', 'Lass die Ferse langsam unter die Stufenkante sinken.', 'Drück dich so hoch wie möglich auf den Vorfuß und halte 1 Sekunde.', 'In 2 bis 3 Sekunden ablassen. Danach die Seite wechseln.'],
    watch: 'Das Knie bleibt fast gestreckt, der Druck liegt auf dem großen Zeh.', easier: 'Auf dem flachen Boden oder beidbeinig.', harder: 'Einen Rucksack mit Gewicht tragen.' },
  { id: 'hollow', name: 'Hollow Hold', match: 'Hollow Hold', muscles: ['bauch'],
    how: ['Leg dich auf den Rücken, die Arme liegen gestreckt neben den Ohren.', 'Drück den unteren Rücken fest in den Boden.', 'Heb Schultern und gestreckte Beine ein Stück an, der Körper wird zu einer flachen Schale.', 'Halten und ruhig weiteratmen.'],
    watch: 'Sobald sich der untere Rücken vom Boden löst, die Beine höher nehmen.', easier: 'Knie zur Brust ziehen oder die Arme nach vorn strecken.', harder: 'Beine tiefer halten oder sanft vor und zurück wippen.' },
  { id: 'unterarmstuetz', name: 'Unterarmstütz', match: 'Unterarmstütz', muscles: ['bauch', 'schultern'],
    how: ['Stütz dich auf Unterarme und Zehen, die Ellenbogen stehen unter den Schultern.', 'Kipp das Becken leicht nach hinten und spann Bauch und Gesäß an.', 'Halt Kopf, Rücken und Beine in einer Linie und atme ruhig weiter.'],
    watch: 'Die Hüfte hängt nicht durch und steht nicht hoch. Lieber früher absetzen als durchhängen.', easier: 'Knie am Boden ablegen.', harder: 'Abwechselnd einen Fuß anheben.' },
  { id: 'seitstuetz', name: 'Seitstütz', match: 'Seitstütz', muscles: ['seite', 'schultern'],
    how: ['Leg dich auf die Seite, der Ellenbogen steht unter der Schulter, die Beine liegen übereinander.', 'Heb die Hüfte, bis Kopf, Hüfte und Füße eine Linie bilden.', 'Leg die obere Hand an die Hüfte, halte und atme ruhig. Danach die Seite wechseln.'],
    watch: 'Hüfte oben halten und den Oberkörper nicht nach vorn kippen.', easier: 'Knie beugen und auf dem unteren Knie abstützen.', harder: 'Das obere Bein anheben.' },
  { id: 'glute-bridge', name: 'Glute Bridge einbeinig', match: 'Glute Bridge einbeinig', muscles: ['gesaess', 'beinbeuger'],
    how: ['Leg dich auf den Rücken, stell einen Fuß nah am Gesäß auf und streck das andere Bein.', 'Drück die Ferse in den Boden und heb das Becken, bis Schulter, Hüfte und Knie eine Linie bilden.', 'Oben das Gesäß 1 Sekunde fest anspannen, dann langsam absenken.', 'Erst alle Wiederholungen auf einer Seite, dann wechseln.'],
    watch: 'Das Becken kippt nicht zur Seite, die Kraft kommt aus dem Gesäß und nicht aus dem unteren Rücken.', easier: 'Beide Füße aufstellen.', harder: 'Schultern auf eine Bank legen.' },
  { id: 'bird-dog', name: 'Bird Dog', match: 'Bird Dog', muscles: ['kreuz', 'gesaess', 'bauch'],
    how: ['Geh in den Vierfüßlerstand: Hände unter den Schultern, Knie unter der Hüfte.', 'Streck langsam einen Arm nach vorn und das gegenüberliegende Bein nach hinten.', '2 Sekunden halten, dann zurück und die Seite wechseln.'],
    watch: 'Der Rücken bleibt gerade, die Hüfte dreht nicht auf. Das Bein nur so hoch wie das Gesäß heben.', easier: 'Nur das Bein oder nur den Arm strecken.', harder: 'Ellenbogen und Knie unter dem Bauch zusammenführen, dann wieder strecken.' },
  { id: 'einbeinstand', name: 'Einbeinstand', match: 'Einbeinstand', muscles: ['waden', 'gesaess'],
    how: ['Stell dich barfuß auf ein Bein und beug das Knie ganz leicht.', 'Heb das andere Knie an und finde deinen Stand.', 'Schließ die Augen und halte das Gleichgewicht. Setz den Fuß ab, sobald du kippst, und fang neu an. Danach die Seite wechseln.'],
    watch: 'Stell dich neben eine Wand, damit du dich jederzeit abstützen kannst.', easier: 'Augen offen lassen oder einen Finger an die Wand legen.', harder: 'Auf einem gefalteten Handtuch stehen.' },
];

export const EXERCISES: readonly Exercise[] = LIST;
export const muscleText = (e: Exercise) => e.muscles.map((m) => MUSCLE_NAME[m]).join(', ');

/** Alle Übungen, die ein Trainingsschritt nennt, in der Reihenfolge des Textes */
export function exercisesIn(detail: string): Exercise[] {
  const hits = LIST.filter((e) => detail.includes(e.match));
  return hits.filter((e) => !hits.some((o) => o !== e && o.match.includes(e.match))).sort((a, b) => detail.indexOf(a.match) - detail.indexOf(b.match));
}
