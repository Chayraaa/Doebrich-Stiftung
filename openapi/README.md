Flask prüft Anfragen unter `/api` vor dem Aufruf der Route mit openapi-core.
Trage neue Operationen mit vollständigem Pfad inklusive `/api` in `openapi.yaml` ein.
Definiere Parameter und Request-Bodies ausdrücklich. Zusätzliche JSON-Felder
lassen sich pro Objektschema mit `additionalProperties: false` ausschließen.

Compose bindet diesen Ordner auch in Produktion unter `/openapi` schreibgeschützt
ein. Bei direktem Docker-Start denselben Mount setzen. Nach Änderungen das
Backend neu starten, da jeder Worker die Spezifikation beim ersten Zugriff lädt.
Fehlt die Datei oder ist sie ungültig, antwortet die API mit HTTP 503.

Automatische OPTIONS-Anfragen übernimmt Flask. HEAD verwendet das GET-Schema.
Antworten werden zur Laufzeit nicht validiert. pytest prüft die Spezifikation.
