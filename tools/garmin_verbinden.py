# /// script
# requires-python = ">=3.12"
# dependencies = ["garminconnect>=0.3.23,<0.4", "curl_cffi>=0.15", "requests>=2.33"]
# ///
"""Verbindet ein Garmin-Konto mit Athleten OS.

Aufruf (den fertigen Befehl zeigt die App unter Einstellungen > Garmin):
    uv run tools/garmin_verbinden.py https://deine-app.workers.dev CODE

E-Mail und Passwort gehen nur an Garmin. Die App erhält einen Zugriffsschlüssel,
kein Passwort. Auf diesem Computer wird nichts gespeichert.
"""

import json
import sys
from datetime import date, timedelta
from getpass import getpass
from urllib.parse import urlparse

import requests
from garminconnect import Garmin

FIELDS = (
    "activityId", "activityName", "startTimeLocal", "distance", "duration", "averageHR", "maxHR",
    "avgPower", "normPower", "elevationGain", "calories", "manufacturer",
)
DAYS = 400


def slim(a: dict) -> dict:
    out = {k: a.get(k) for k in FIELDS}
    out["activityType"] = {"typeKey": (a.get("activityType") or {}).get("typeKey")}
    return out


def post(url: str, body: dict) -> dict:
    r = requests.post(f"{url}/api/pair", json=body, timeout=120)
    try:
        data = r.json()
    except ValueError:
        sys.exit(f"Die App hat unerwartet geantwortet ({r.status_code}). Stimmt die Adresse?")
    if not r.ok:
        sys.exit(data.get("error", f"Fehler {r.status_code}"))
    return data


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    url, code = sys.argv[1].rstrip("/"), sys.argv[2]
    host = urlparse(url)
    if host.scheme != "https" and host.hostname not in ("localhost", "127.0.0.1"):
        sys.exit("Die Adresse muss mit https:// beginnen.")

    name = post(url, {"code": code, "check": True})["name"]
    print(f"Garmin-Konto für {name} verbinden\n")
    garmin = Garmin(
        input("Garmin-E-Mail: ").strip(),
        getpass("Garmin-Passwort (bleibt unsichtbar): "),
        prompt_mfa=lambda: input("Code aus der Garmin-E-Mail oder SMS: ").strip(),
    )
    try:
        garmin.login()
    except Exception as e:  # Garmin meldet je nach Weg sehr unterschiedliche Fehler
        sys.exit(f"\nAnmeldung bei Garmin fehlgeschlagen: {type(e).__name__}. "
                 "E-Mail und Passwort prüfen. Nach mehreren Versuchen sperrt Garmin kurz, dann später erneut probieren.")

    end = date.today()
    start = end - timedelta(days=DAYS)
    print("Trainings werden geladen …")
    activities = garmin.get_activities_by_date(start.isoformat(), end.isoformat())
    weights = []
    try:
        body = garmin.get_body_composition(start.isoformat(), end.isoformat())
        weights = [{"calendarDate": w.get("calendarDate"), "weight": w.get("weight")} for w in body.get("dateWeightList") or []]
    except Exception:
        print("Gewichtsdaten waren nicht abrufbar, es geht ohne weiter.")

    # Erst jetzt auslesen: Der Schlüssel kann sich beim Laden erneuert haben.
    tokens = json.loads(garmin.client.dumps())
    if not tokens.get("di_refresh_token"):
        sys.exit("Garmin hat keinen dauerhaften Schlüssel ausgestellt. Bitte später noch einmal versuchen.")
    res = post(url, {"code": code, "tokens": tokens, "activities": [slim(a) for a in activities], "weights": weights})
    print(f"\nFertig. {res['added']} Trainings übernommen. Ab jetzt gleicht die App von selbst ab.")


if __name__ == "__main__":
    main()
