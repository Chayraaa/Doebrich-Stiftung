# Doebrich-Stiftung

[Datenbankmodell](#datenbankmodell) · [Geplantes CMS](#geplantes-cms)

## Entwicklung

Für einen neuen Checkout .env.example nach .env kopieren und POSTGRES_PASSWORD,
SECRET_KEY und SECURITY_PASSWORD_SALT setzen. Für jeden Wert separat
`python -c "import secrets; print(secrets.token_hex(32))"` ausführen.
Die Werte pro Umgebung getrennt und über Neustarts hinweg stabil halten.
Mit `ADMIN_ROLE_NAME` (Standard `admin`) lässt sich die geschützte Rolle beim Bootstrap umbenennen. Bestehende Zuordnungen bleiben erhalten. Bei einem Namenskonflikt bricht der Bootstrap ab.

ADMIN_USERNAME, ADMIN_FIRST_NAME, ADMIN_LAST_NAME und ADMIN_EMAIL setzen und für ADMIN_PASSWORD ein eigenes
zufälliges Passwort gemäß den PASSWORD_*-Einstellungen generieren.

PASSWORD_MIN_LENGTH und PASSWORD_MAX_LENGTH steuern die Länge neuer Passwörter
(Standard 15 bis 256, technische Obergrenze 1024, Maximum mindestens 15).
PASSWORD_REQUIRE_UPPERCASE, PASSWORD_REQUIRE_LOWERCASE, PASSWORD_REQUIRE_DIGIT
und PASSWORD_REQUIRE_SPECIAL aktivieren mit true jeweils eine Zeichenpflicht.
Leerzeichen gelten nicht als Sonderzeichen. Die Regeln gelten beim ersten
Admin-Bootstrap, beim Passwortwechsel und für generierte Initialpasswörter.
Bestehende Passwörter bleiben gültig. Nach Änderungen `docker compose up -d`
ausführen und die Seite neu laden.
Docker Desktop mit Linux-Containern starten und im Projektverzeichnis ausführen.

```sh
docker compose up --build
```

Compose lädt compose.override.yaml automatisch. React läuft unter http://localhost:5173,
Flask unter http://localhost:5000/api/health. Der Healthcheck prüft nur den Webprozess.
PostgreSQL ist lokal über POSTGRES_HOST_PORT erreichbar (Standard 5432).
Das Volume pgdata bewahrt die Daten.

```sh
docker compose exec backend python -m pytest
docker compose exec frontend npm run lint
```

Beim Start führt init die Migrationen und danach `flask --app wsgi admin bootstrap`
aus. Nur init erhält die Admin-Zugangsdaten über Compose. Der Bootstrap legt
den ersten Admin an. Bei gleichem Benutzernamen und gleicher E-Mail bleiben
Passwort und Aktivierungsstatus unangetastet. Konflikte verhindern den Start.
Nach sicherer Ablage des Passworts kann ADMIN_PASSWORD entfernt werden.
Alte Init-Container danach entfernen, da deren Umgebung gespeichert bleibt.
Ein anderes Paar aus Benutzername und E-Mail kann einen weiteren Admin anlegen.
Nach Modelländerungen mit `db migrate` eine Revision erzeugen und vor dem Upgrade prüfen.

## Zugriffsschutz

Unter dem Flask-Routendekorator entweder `@public` oder
`@requires("documents.read")` aus `app.security` verwenden. Der Name ist ein
Beispiel. Alle angegebenen Rechte sind erforderlich. Ohne Kennzeichnung bleibt
eine Route auch für angemeldete Benutzer gesperrt. Automatisches OPTIONS ist ausgenommen.
CSRF-Schutz gilt auch für öffentliche Schreibzugriffe.

Mit `@authenticated` genügt eine gültige Sitzung. Die Rolle admin hat keine
pauschalen Fachrechte. Es gibt keine öffentliche Registrierung.

Für alle Schritte dieselben Cookies verwenden. Frontend und API in Produktion
unter derselben HTTPS-Origin bereitstellen.

1. `GET /api/auth/csrf` liefert csrf_token.
2. `POST /api/auth/login` erwartet JSON mit username und password sowie
   den Header X-CSRF-Token. Die Antwort liefert user und einen neuen csrf_token.
3. `GET /api/auth/me` liefert Benutzer, Rollen und Rechte.
4. `POST /api/auth/logout` mit dem neuen X-CSRF-Token widerruft die Sitzung.

Die Datenbank prüft 30 Minuten Inaktivität und 12 Stunden absolute Laufzeit.
Die letzte Aktivität wird höchstens einmal pro Minute gespeichert. Dadurch kann
die Sitzung bis zu einer Minute früher ablaufen. Die Zeitwerte stehen in .env.example.
Ein Teil der erfolgreichen Logins bereinigt alte Einträge. Manuell geht das mit
`docker compose exec backend flask --app wsgi security cleanup`.

Pro IP gelten 20 Anmeldeversuche pro Minute, pro Benutzername 5 Fehlversuche
in 15 Minuten. Der Server verwendet die direkte Gegenstelle. Hinter einem
Reverse Proxy teilen sich Benutzer dessen IP-Limit, bis vertrauenswürdige
Proxy-Header für das konkrete Deployment eingerichtet sind.

Für lokale HTTP-Entwicklung setzt Compose SESSION_COOKIE_SECURE auf false.

## Rollen und Gruppen

Unter „Rollen & Rechte“ eine Rolle erstellen, auswählen und über die
Kontrollkästchen Rechte vergeben oder entziehen. Name und Beschreibung
werden mit „Änderungen speichern“ übernommen. Unter „Rollen zuweisen“
ein Konto über Namen, Benutzernamen oder E-Mail suchen und die gewünschten Rollen
auswählen. Jedes Kontrollkästchen speichert die Änderung sofort.

Die Benutzerliste unter `GET /api/users` enthält ID, Benutzername, Vorname, Nachname und E-Mail.
`POST /api/users` verlangt `first_name` und `last_name` mit jeweils bis zu 255 Zeichen.
ADMIN_FIRST_NAME und ADMIN_LAST_NAME gelten nur beim ersten Anlegen des Admin-Kontos.
Fehlende Namen erhalten beim Bootstrap und bei der Migration den Platzhalter `-`.
Für den Zugriff genügt eines der Rechte `users.read`, `users.update`,
`users.delete`, `users.assign_role` oder `users.reset_password`.
Die Benutzerverwaltung bietet Suche, Bearbeitung, Rollenvergabe, Passwort-Reset und Löschen.
`GET /api/users/{id}` erfordert `users.read`, `PATCH` erfordert `users.update`
und `DELETE` erfordert `users.delete`. Änderbar sind Vorname, Nachname, Benutzername und E-Mail.
Bei Admin-Konten kann nur der jeweilige Admin seine eigenen Namen ändern.
Benutzername und E-Mail des Admins bleiben an die Bootstrap-Konfiguration gebunden.
Das eigene Konto und Admin-Konten sind vor Löschung geschützt. Beim Löschen werden
Sitzungen widerrufen, Rollen entfernt und persönliche Kontofelder und Anmeldedaten
geleert oder ersetzt. Die inaktive interne ID bleibt für Publikationen und Audit-Logs erhalten.

Eine Gruppe entspricht einer Rolle. Benutzer können mehrere Rollen haben.
Die Berechtigungen aller zugeordneten Rollen gelten ab der nächsten Anfrage.
Schreibende Aufrufe benötigen die Sitzung und den Header X-CSRF-Token.

| Methode | Pfad | Recht |
|---|---|---|
| GET | /api/permissions, /api/roles, /api/roles/{role_id} | roles.read |
| GET | /api/role-assignments | users.assign_role |
| POST | /api/roles | roles.create |
| PATCH | /api/roles/{role_id} | roles.update |
| DELETE | /api/roles/{role_id} | roles.delete |
| PUT, DELETE | /api/roles/{role_id}/permissions/{permission} | roles.manage_permissions |
| PATCH | /api/roles/{role_id}/permissions | roles.manage_permissions |
| GET | /api/audit-logs | audit.read |
| PUT, DELETE | /api/users/{user_id}/roles/{role_id} | users.assign_role |

POST nimmt z. B. `{"name":"Team","description":"Antragsbearbeitung"}` entgegen.
Neue Rollen haben zunächst keine Rechte. PATCH ändert Name oder Beschreibung.
PUT fügt ein einzelnes Recht oder eine Mitgliedschaft hinzu, DELETE entfernt sie.
Beide benötigen dafür keinen Body. Wiederholte Aufrufe sind idempotent.

Die Systemrolle admin und ihre Mitglieder sind vor Änderungen der Zuordnungen
geschützt. Benutzer können ihre eigenen Rollen nicht zuweisen oder entfernen.
Für Änderungen an einer Rolle müssen alle betroffenen Rechte selbst vorhanden
sein. Entferne vor dem Löschen einer Rolle sämtliche Mitgliedschaften.

Die Sammeländerung erwartet `{"grant":["news.read"],"revoke":["news.delete"]}`.
Alle Rechte werden gemeinsam geprüft und gespeichert. Das Aktivitätsprotokoll
erfasst Konto- und Rollenaktionen mit Akteur, Zielkonto und Zeitpunkt.
`search` durchsucht Aktionscodes und die sichtbaren Namen. Ohne Suchbegriff
liefert die API die gesamte Historie, paginiert mit `limit` und `offset`.
Kontodaten folgen den Leserechten der Benutzerliste, Rollennamen erfordern
`roles.read`. Neue Einträge speichern den Rollennamen zum Ereigniszeitpunkt.
Für bestehende Einträge übernimmt die Migration die noch verfügbaren Namen.

## Öffentliche Website

Unter http://localhost:5173/ erscheint die deutsche Website im hellen Design.
Die öffentliche Navigation verwendet `/de/…`. Bisherige Seitenadressen unter
`/pages/de/…php` werden im Browser auf die neuen Seiten weitergeleitet.
Der Link „Intern“ führt zur Anmeldung. Die öffentliche Website benötigt
keine Sitzung und ruft ausschließlich die freigegebenen deutschen Revisionen
über `/api/public/publications` ab. Die Kontaktaufnahme und die Anforderung
der Revista erfolgen über das E-Mail-Programm des Besuchers.

Die Startseite und `/de/aktuelles` verwenden die freigegebenen Meldungen
und Veranstaltungen. Importierte Meldungen behalten das Datum aus der
ersten Textzeile. Unter `/de/veroeffentlichungen` lassen sich Revista,
Jahresberichte und Reiseberichte nach Typ und Jahr durchsuchen.
`/de/profile` filtert Stipendienprofile nach Land und Förderstatus.
Die Informationsseiten stehen in `frontend/src/website/Information.jsx`.
Bei einer Aktualisierung des Finanzberichts auch die Jahreszahlen und
Kennzahlen auf der Stiftungsseite prüfen.

### Archiv und Medien

Die auf der bisherigen Website veröffentlichten Texte und Seitenstrukturen
stehen in `frontend/scripts/website.json`. Das Vite-Plugin
`frontend/scripts/archive.mjs` erzeugt daraus einen Seitenindex, die Suchdaten
und eine Datei je Artikel. Nach Änderungen am Archiv den Vite-Server neu starten.
Die Artikel sind eine unabhängige Momentaufnahme. Das Zurückziehen einer
Redaktionsfreigabe entfernt keinen eigenständigen Archivbeitrag. Bei der
Übernahme eines Archivartikels in die Redaktion auch dessen alten Eintrag
und die Verweise darauf überprüfen.

**Vor der Abschaltung des Altservers den gesamten Ordner
`frontend/public/archiv/` separat sichern.** Er enthält die öffentlich
zugänglichen Bilder, Videos und Dokumente und wird von Git ignoriert.
Keine privaten Explorer-Dateien dort ablegen. Bei einem neuen Checkout
diesen Ordner vor dem Build aus der Sicherung wiederherstellen.
Solange die bisherigen URLs noch erreichbar sind, kann
`python frontend/scripts/mirror.py` mit Python 3 und curl fehlende Dateien
aus `frontend/scripts/archiv.json` ergänzen. Das Skript überspringt vorhandene
Dateien. Nach Abschaltung des Altservers ist die Sicherung erforderlich.
Der Produktionsbuild kopiert die Medien nach `dist/archiv/`.

## Adminbereich

Nach `docker compose up --build` ist die Verwaltung unter
http://localhost:5173/login erreichbar. Die Oberfläche folgt der Browsersprache
(Deutsch oder Englisch) und zunächst dem Farbschema des Systems. Über
DE/EN lässt sich die Oberfläche unabhängig von der Beitragssprache wechseln.
Die Auswahl von Sprache und Farbschema bleibt lokal im Browser.
React Router stellt die Inhaltsliste unter `/content` und einzelne Typen
unter `/content/{typ}` bereit. Der Editor verwendet `/editor/{id}/{sprache}`
und `/new/{typ}/{sprache}`. Weitere Seiten sind `/account`, `/users`,
`/roles`, `/roles/new`, `/roles/{id}` und `/audit`.
Die Seitenvorschau im Editor ist noch ausgeblendet.
Die Details neben dem Editor gelten für alle Sprachen
und werden beim manuellen Speichern übernommen.

Die gemeinsamen shadcn/ui-Komponenten liegen in `frontend/src/components/ui`.
Tailwind CSS verwendet die Farbvariablen aus `frontend/src/index.css`.
Die Schrift Inter wird lokal über Fontsource ausgeliefert. Das Logo stammt
von [der Stiftung](https://doebrich-stiftung.de/) und wird lokal ausgeliefert.

Die Publikationsliste zeigt die Inhalte gemäß den Leserechten. Der Editor lädt
Tiptap erst beim Öffnen eines Beitrags. Für Auswahlfelder liefert
`GET /api/editor-options` die passenden Länder, Kirchen und geförderten
Personen gemäß Erstellungs- und Bearbeitungsrechten. Uploads benötigen
laufenden Objektspeicher. Neue Sprachfassungen zuerst speichern, danach
gezielt veröffentlichen. Bestehende Sprachfassungen werden nach drei Sekunden
Schreibpause automatisch gesichert. Diese Zwischensicherung aktualisiert
Titel und Text der Arbeitsfassung auf dem Server. Sie bleibt beim erneuten
Öffnen erhalten und erzeugt keinen Eintrag in der Versionshistorie.
„Version speichern“ übernimmt auch die gemeinsamen Details und legt eine
Revision an. Die öffentliche Fassung ändert sich erst mit „Veröffentlichen“.

Frontend-Tests im Ordner `frontend` mit `npm ci`, `npx playwright install chromium`
und `npm test` ausführen. Für vorhandenes Edge alternativ in PowerShell
`$env:BROWSER_CHANNEL = 'msedge'` setzen. Die Tests starten einen eigenen
Vite-Server und simulieren die API.

## Stammdaten

Die Seiten `/churches`, `/scholarship-recipients`, `/countries` und `/languages`
sind mit dem jeweiligen Leserecht sichtbar. Jede Ressource hat getrennte
Rechte für `read`, `create`, `update` und `delete`. Die Präfixe sind
`churches`, `scholarship_recipients`, `countries` und `languages`.

| Ressource | Liste und Anlage (GET, POST) | Einzelzugriff (GET, PATCH, DELETE) |
| --- | --- | --- |
| Kirchen | `/api/churches` | `/api/churches/{ident}` |
| Stipendiaten | `/api/scholarship-recipients` | `/api/scholarship-recipients/{ident}` |
| Länder | `/api/countries` | `/api/countries/{country_id}` |
| Sprachen | `/api/languages` | `/api/languages/{code}` |

Kirchen und Stipendiaten brauchen ein Land. Die Länderauswahl verwendet
`countries.read`. Für Stipendiaten sind Vorname und Land erforderlich.
Nachname und unbekannte Zeitangaben dürfen leer bleiben. Pro Zeitpunkt wird
entweder das genaue Datum (`scholarship_start`, `scholarship_end`) oder das
Jahr (`scholarship_start_year`, `scholarship_end_year`) gespeichert.
`is_former` hält die Zuordnung unabhängig von fehlenden Datumsangaben fest. Für das Verknüpfen von Logos und Profilbildern
ist `media.read` erforderlich, für neue Uploads zusätzlich `media.create`.
Einträge mit Kircheninfos oder Stipendiatenprofilen können erst nach Aufheben
der Verknüpfung gelöscht werden. Die redaktionellen Rechte bleiben getrennt.
Das Aktivitätsprotokoll zeigt aktuelle Namen nur mit dem jeweiligen Leserecht.
Es speichert keine Kopie des Namens oder des Förderzeitraums.

Bei Ländern und Sprachen schlägt die Oberfläche Namen anhand lokaler ISO-Listen vor.
Die Suche akzeptiert deutsche und englische Namen sowie Eigenbezeichnungen
von Sprachen. Weitere Sprachvarianten wie `pt-BR` können manuell ergänzt werden.
Neue Sprachen erscheinen standardmäßig am Ende. Die Sortierung per Ziehen
oder Tastatur sendet alle Sprachcodes einschließlich inaktiver Einträge als
`{"codes":["de","es","en"]}` an `PUT /api/languages/order` und benötigt
`languages.update`.

Die Verwaltung lädt mit `GET /api/languages?include_inactive=true` auch
inaktive Sprachen und die Sortierposition. Die aktive Auswahl bleibt für
angemeldete Redakteure ohne Verwaltungsrecht verfügbar. Die Sprachcodes
sind nach der Anlage fest. Zum Wechsel der Standardsprache wird bei der
neuen aktiven Sprache `is_default` auf `true` gesetzt. Dieser Wechsel erfordert
`languages.update`, auch beim Anlegen einer Sprache. Deaktivieren blendet
veröffentlichte Übersetzungen aus, bis die Sprache wieder aktiviert wird.
Das Löschen verknüpfter Einträge sowie das Löschen oder Deaktivieren der
Standardsprache schlägt mit HTTP 409 fehl.

## Medien im Editor

Alle Medienrouten erfordern aktuell eine Sitzung. Die Rechte gelten für den
gesamten Medienbestand, unabhängig vom Urheber. Der Explorer-Bucket wird von
diesen Routen nicht verwendet und hat eigene Berechtigungen.

| Methode | Pfad | Recht |
|---|---|---|
| POST | /api/media | media.create |
| GET | /api/media?limit=30&offset=0 | media.read |
| GET | /api/media/{id} | media.read |
| GET | /api/media/{id}/preview | media.read |
| GET | /media/{id}, /media/{id}/download | media.read oder aktuell veröffentlicht |
| PATCH | /api/media/{id} | media.update |
| DELETE | /api/media/{id} | media.delete |

Der Editor kann eine Datei direkt nach Auswahl hochladen. Beispiel mit einem
aktuellen CSRF-Token aus der Sitzung und einem Browser-File:

```js
const form = new FormData()
form.append('file', file)
form.append('alt_text', altText)
const response = await fetch('/api/media', {
  method: 'POST', headers: { 'X-CSRF-Token': csrfToken }, body: form
})
if (!response.ok) throw new Error('Upload fehlgeschlagen')
const media = await response.json()
const node = { type: 'image', attrs: { mediaId: media.id, alt: media.alt_text } }
```

Im Editor lassen sich Dateien per Dateiauswahl oder Drag & Drop einfügen.
Die Medienauswahl akzeptiert ebenfalls abgelegte Dateien, das Vorschaubild
jeweils ein Bild. Am Griff lassen sich Medien im Text verschieben.
Die Attribute `display` (`preview`, `download` oder `embed`), `widthPercent`
(20–100) und `readerHeight` (200–1200 Pixel für PDFs) gehören zur jeweiligen
Verwendung im Dokument und werden mit dessen Version gespeichert.

Ein Klick auf den Dateinamen öffnet die Vorschau. Erst „Datei herunterladen“
ruft `media.urls.download` auf. Die Redaktion benötigt `media.read`.
Für PDF.js streamt `media.urls.preview` PDFs über das Backend mit HTTP 200.
Bildvorschauen sowie `media.urls.content` und `media.urls.download` verwenden
HTTP 302 zum privaten Objekt. Im Artikel nur die ID und lokale Darstellungsoptionen speichern.
Die signierte Zieladresse ist bis zum Ablauf auch ohne Sitzung nutzbar.
Bei jeder neuen Anfrage prüft das Backend die Verwendung in einer aktuell
veröffentlichten Sprachfassung. Bereits signierte Links bleiben bis zum Ablauf gültig.

PATCH akzeptiert `alt_text` und `copyright` als JSON, null entfernt einen Wert.
Eine neue Datei erhält eine neue ID. DELETE löscht Datei und Datensatz.
Bei referenzierten Vorschaubildern, Logos und Profilbildern antwortet DELETE mit HTTP 409.
Auch Entwürfe und historische Revisionen schützen referenzierte Dateien vor dem Löschen.

Erlaubt sind JPEG, PNG, WebP (bis 32 Megapixel), unverschlüsselte PDFs
und MP4-Videos mit H.264 (bis 9 Megapixel) und optionalem AAC-Ton.
Die Formatprüfung ist kein Virenscan. `MEDIA_MAX_UPLOAD_MB` begrenzt die Datei
(Standard 20 MiB). Der Reverse Proxy muss auch den Multipart-Overhead erlauben
und sowohl /api/ als auch /media/ an Flask leiten.

`S3_PRESIGNED_URL_TTL_SECONDS` ist standardmäßig 900. Für Docker in der
Entwicklung signiert das Backend mit `S3_PUBLIC_ENDPOINT_URL=http://127.0.0.1:8333`.
Bei Hetzner den Bucket privat halten und die öffentliche Endpoint-Variable
leer lassen, falls der Browser denselben HTTPS-Endpunkt wie boto3 verwendet.

## Optionaler S3-Speicher für die Entwicklung

Der normale Start lässt SeaweedFS aus. Vor der ersten Nutzung S3_ACCESS_KEY
und S3_SECRET_KEY in .env mit eigenen lokalen Testwerten belegen.
Für den gesamten Stack inklusive Speicher
`docker compose --profile storage up --build` verwenden. Bei laufendem Backend
genügt `docker compose up -d s3`. Mit `docker compose stop s3` bleibt das Volume
s3data erhalten. SeaweedFS legt beim Start zwei Buckets an.

| Zweck | Variable | Entwicklung | Zugriff in `app.services.storage` |
|---|---|---|---|
| Backend-Dateien für `Media` | `S3_MEDIA_BUCKET` | `stiftung-dev` | `get_media_bucket()` |
| Privater Datei-Explorer | `S3_EXPLORER_BUCKET` | `stiftung-explorer-dev` | `get_explorer_bucket()` |

Die Namen müssen verschieden sein. Beide Buckets verwenden denselben S3-Zugang.
`get_bucket()` bleibt als Alias für den Medien-Bucket erhalten. Erst der Zugriff
im Flask-App-Kontext initialisiert boto3. Bei externem S3 die Buckets vorab
anlegen und Endpoint, Region, Namen und Zugangsdaten in der Umgebung setzen.
Für ein lokal ausgeführtes Backend die S3-Werte aus compose.override.yaml
in .env übernehmen und S3_ENDPOINT_URL=http://127.0.0.1:8333 setzen.
Die Entwicklungszugänge ausschließlich für lokale Testdaten verwenden.

### Privater Datei-Explorer

Unter **Verwaltung → Dateien** öffnet `/explorer` die Übersicht. Unterordner haben
eigene URLs. Die Migration gibt der Systemrolle alle Explorer-Rechte. Andere
Rollen benötigen `explorer.read` und die jeweils benötigten globalen Aktionen.
Erst eine Freigabe am Stammordner oder einem Unterordner gewährt Zugriff.
Das Schild am Ordner öffnet die Freigaben für Rollen und einzelne Konten.
Beispielsweise benötigt eine Leserin für einen Download sowohl global als
auch am Ordner die Aktionen `read` und `download`.

- Treffen mehrere Freigaben zu, werden sie vereinigt und mit den globalen
  Rechten geschnitten. Ordner erben diese Regeln standardmäßig.
  Direkt freigegebene Ordner erscheinen auch ohne sichtbaren Elternordner.
- `explorer.full_access` erlaubt mit `explorer.read` alle Aktionen in sämtlichen
  Ordnern. Nur damit kann man Vererbung unterbrechen, Verwaltungsrechte
  weitergeben und Ordner über unterschiedliche Freigabebereiche verschieben.
- `explorer.manage_permissions` erlaubt direkte Freigaben im eigenen Umfang.
  Die Freigabeverwaltung erfordert zusätzlich `users.read` und `roles.read`.
- `upload` legt Dateien an, `overwrite` speichert eine neue Version. Der
  Explorer bietet die aktuelle Version an. `copy` kopiert einzelne Dateien
  mit Downloadrecht und Uploadrecht im Zielordner.
- `move` prüft Quelle, Teilbaum und Ziel sowie je nach Typ `create_folder`
  oder `upload` im Ziel. Enthaltene Dateien müssen lesbar und herunterladbar
  sein. Bei unterschiedlichen Freigabebereichen kann sich der Leserkreis ändern.
- `delete` verschiebt in den Papierkorb, `restore` stellt am ursprünglichen
  Ort wieder her. `purge` entfernt den gesamten Teilbaum einschließlich
  alter Versionen. Bei S3-Ausfällen bleiben Löschaufträge in PostgreSQL.
  Mit `flask --app wsgi admin cleanup-explorer` werden sie erneut versucht.

Die API unter `/api/explorer` liefert die sichtbare Struktur einschließlich
wirksamer Rechte. Inhalte werden mit Sitzung und erneuter Rechteprüfung über
Flask gestreamt, inklusive HTTP-Bytebereichen für Videos. Die Dateien bleiben
privat. Es werden keine öffentlichen Freigabelinks erzeugt.
`EXPLORER_MAX_UPLOAD_MB` begrenzt die Dateigröße (Standard 20 MiB).
Bei höheren Werten auch das Proxy-Limit und den Speicherbedarf der
Multipart-Validierung berücksichtigen. `EXPLORER_EXTENSIONS` schränkt die
unterstützten Formate ein. Office-Dateien und ZIP werden nur zum Download
angeboten. Die Formatprüfung ist kein Virenscan.

### Lokaler Import aus dem geschützten Stiftungsbereich

Bei laufendem Entwicklungsstack mit SeaweedFS öffnet der folgende Befehl
ein separates Edge-Fenster auf dem lokalen Rechner. Voraussetzung sind
die installierten Frontend-Abhängigkeiten und genau ein aktiver Systemadmin.

```sh
cd frontend
npm run import:intern
```

Nur auf der HTTPS-Anmeldeseite von `doebrich-stiftung.de` anmelden.
Kein Passwort in die Shell, eine Konfigurationsdatei oder einen Chat eingeben.
Die Anmeldung erfolgt in einem temporären Browserkontext. Das Skript exportiert
keine Cookies. Nach erfolgreicher Anmeldung liest es die Verzeichnislinks,
holt Dateien von der Stiftungsdomain und übergibt Ordnernamen, Dateinamen und
Dateiinhalte per Standardeingabe an den lokalen Backend-Container.
Die Ausgabe enthält nur Status und Zähler. Das Fenster schließt nach dem Lauf.

Der Ordner **Intern** erbt keine Freigaben. Der Import wird dem lokalen
Systemadmin zugeordnet und überschreibt keine vorhandenen Dateien. Ein
erneuter Lauf vergleicht gleichnamige Dateien und überspringt identische
Inhalte. Abweichende Inhalte und bereits freigegebene Zielordner werden
als Konflikte gezählt. Format- und Größenlimits des Explorers gelten auch hier.
Bei einem Abbruch bleiben bereits erfolgreich importierte Dateien erhalten.
Mit `npm run import:intern -- --missing-only` werden bei einem Nachlauf nur
noch fehlende Dateien heruntergeladen. Dieser Modus überspringt vorhandene
Dateipfade ohne Inhaltsvergleich. Eine neue Anmeldung ist erforderlich.

Ist **Intern** bereits freigegeben, prüfe zuerst die Zugriffsrechte des Ordners.
Sollen neue Dateien diese Freigabe übernehmen, ergänze beim Nachlauf
`--shared-revision=<Revision>` mit der geprüften Ordnerrevision aus der
Explorer-API. Der Import ändert keine Berechtigungen. Ändert sich die Revision
während des Laufs, stoppt er vor dem nächsten Schreibzugriff. Eigene Freigaben
in Unterordnern bleiben ein Konflikt.

Mit `npm run import:intern -- --review` lassen sich fehlende Pfade ohne
Schreibzugriffe auf Datenbank und Bucket prüfen. Unter Windows enthält
`%TEMP%\doebrich-intern-pruefung.txt` anschließend die betroffenen Pfade
und Fehlergründe. Die Datei enthält vertrauliche Namen. Nach der Prüfung
lokal löschen. Der nächste Prüflauf überschreibt sie.

`npm run import:intern -- --repair --shared-revision=<Revision>` vergleicht
bei abweichender Großschreibung die SHA-256-Prüfsummen und versucht, fehlende
PDFs mit Lesefehlern neu zu schreiben. Der Import überspringt erkannte
Signaturen und verschlüsselte Dokumente. Er prüft die Seiteninhaltsströme
und wendet die normale Upload-Prüfung erneut an. Das ist kein visueller
Vergleich. Vorhandene Dateien bleiben unverändert. Der vertrauliche Bericht
liegt unter `%TEMP%\doebrich-intern-reparatur.txt`.

Für Migrationen reicht PostgreSQL. Nach Einrichtung des Migrationsverzeichnisses
führt der folgende Befehl vorhandene Migrationen aus.

```sh
docker compose run --rm --build init flask --app wsgi db upgrade
```

Tests laufen mit SQLite und Moto ohne weitere Dienste.

```sh
docker compose run --rm --build --no-deps backend python -m pytest
```

## Produktion

Ein eigenes Produktionspasswort setzen. Für Gunicorn und den statischen React-Build
unter Nginx ausschließlich die Basisdatei laden.

```sh
docker compose -f compose.yaml up -d --build
```

Beide HTTP-Ports sind an localhost gebunden. Für externen Zugriff einen Reverse Proxy
mit TLS einrichten. Die Datenbank veröffentlicht in dieser Konfiguration keinen Port.

## Datenbankmodell

### Implementiertes Schema

Der folgende Abschnitt bildet die registrierten SQLAlchemy-Modelle einschließlich
der Felder aus Flask-Security ab. PK bezeichnet Primärschlüssel, FK Fremdschlüssel
und UK einzelne eindeutige Spalten. „nullable“ erlaubt NULL. Zwei Verbindungen
zum Audit-Log unterscheiden die handelnde Person vom betroffenen Konto.
Die Anmeldeversuche sind ohne Fremdschlüssel zum Benutzer gespeichert.

<!-- schema:start -->
```mermaid
erDiagram
    audit_logs {
        integer id PK
        integer actor_user_id FK
        integer target_user_id FK
        varchar(64) action
        varchar(255) role_name "nullable"
        timestamp_with_time_zone created_at
    }
    church {
        integer id PK
        integer country_id FK
        integer logo_id FK "nullable"
        varchar(255) name
        varchar(50) abbreviation "nullable"
    }
    church_information {
        integer publication_id PK, FK
        integer church_id FK
    }
    country {
        integer id PK
        varchar(100) name
        varchar(2) iso_code UK
    }
    donations {
        integer id PK
        integer version
        varchar(160) recipient
        varchar(160) bank
        varchar(160) iban
        varchar(160) bic
        varchar(160) purpose
        varchar(160) capital_purpose
        varchar(2000) receipt
        varchar(2000) pdf_path
        varchar(2000) portal_url
        varchar(2000) gooding_url
        varchar(2000) wecanhelp_url
    }
    event {
        integer publication_id PK, FK
        timestamp_with_time_zone start_date
        timestamp_with_time_zone end_date "nullable"
        varchar(255) location "nullable"
        integer thumbnail_id FK "nullable"
    }
    explorer_access {
        integer id PK
        varchar(36) node_id FK
        integer user_id FK "nullable"
        integer role_id FK "nullable"
        json permissions
    }
    explorer_node {
        varchar(36) id PK
        varchar(36) parent_id FK "nullable"
        varchar(255) name
        boolean folder
        boolean inherit
        integer created_by FK "nullable"
        timestamp_with_time_zone updated_at
        timestamp_with_time_zone deleted_at "nullable"
        integer revision
    }
    explorer_removal {
        varchar(128) object_key PK
    }
    explorer_version {
        integer id PK
        varchar(36) node_id FK
        varchar(128) object_key UK
        varchar(128) mime_type
        bigint size
        integer uploaded_by FK
        timestamp_with_time_zone created_at
    }
    foundation {
        integer id PK
        varchar(255) name
        varchar(120) short_name
        varchar(200) legal_form
        date founded
        varchar(180) street
        varchar(12) postcode
        varchar(100) city
        varchar(120) contact
        varchar(40) phone
        varchar(254) email
        varchar(254) revista_email
        varchar(120) editorial_contact
        varchar(150) tax_office
        date tax_notice
        date tax_from
        date tax_until
        integer version
    }
    foundation_news {
        integer publication_id PK, FK
        integer thumbnail_id FK "nullable"
    }
    funding {
        integer id PK
        integer version
        varchar(2000) overview
        varchar(2000) application
        varchar(2000) selection
        varchar(2000) support
        varchar(160) proposal_due
        varchar(2000) proposal_text
        varchar(160) annual_due
        varchar(2000) annual_text
        varchar(160) interim_due
        varchar(2000) interim_text
        varchar(2000) rules_path
    }
    language {
        varchar(35) code PK
        varchar(100) name
        varchar(100) native_name
        boolean active
        boolean is_default
        integer sort_order
    }
    login_rate_limits {
        varchar(64) key_hash PK
        varchar(16) scope
        integer attempts
        timestamp_with_time_zone expires_at
    }
    mandate {
        integer id PK
        varchar(16) body
        varchar(140) name
        varchar(140) position
        date start_date "nullable"
        date end_date "nullable"
        integer rank
        integer version
    }
    media {
        integer id PK
        integer uploaded_by FK
        varchar(1024) object_key UK
        text original_filename
        varchar(255) mime_type
        bigint size
        integer width "nullable"
        integer height "nullable"
        text alt_text "nullable"
        text copyright "nullable"
        timestamp_with_time_zone created_at
    }
    news {
        integer publication_id PK, FK
        integer thumbnail_id FK "nullable"
    }
    news_country {
        integer publication_id PK, FK
        integer country_id PK, FK
    }
    page {
        integer publication_id PK, FK
        varchar(100) identifier UK
    }
    publication {
        integer id PK
        integer parent_id FK "nullable"
        integer sort_order
        integer author_id FK
        integer version
        varchar(9) status
        timestamp_with_time_zone created_at
        timestamp_with_time_zone updated_at
        timestamp_with_time_zone published_at "nullable"
        integer editor_id FK "nullable"
    }
    publication_revision {
        integer id PK
        integer translation_id FK
        integer author_id FK
        text title
        varchar(255) slug "nullable"
        jsonb details "nullable"
        timestamp_with_time_zone published_at "nullable"
        jsonb content
        timestamp_with_time_zone created_at
    }
    publication_translation {
        integer id PK
        integer publication_id FK
        varchar(35) language_code FK
        text title
        integer version
        integer published_revision_id FK "nullable"
        varchar(255) slug
        jsonb content
    }
    revision_media {
        integer revision_id PK, FK
        integer media_id PK, FK
    }
    revista {
        integer publication_id PK, FK
        integer issue_number UK
        json supplement_links "nullable"
        varchar(2000) supplement_page "nullable"
        integer supplement_pdf_id FK "nullable"
        integer release_year
    }
    role {
        integer id PK
        boolean is_system
        varchar(80) name UK
        varchar(255) description "nullable"
        text permissions "nullable"
        timestamp_without_time_zone update_datetime
    }
    roles_users {
        integer user_id FK "nullable"
        integer role_id FK "nullable"
    }
    scholarship_profile {
        integer publication_id PK, FK
        integer church_id FK "nullable"
        integer recipient_id FK, UK
    }
    scholarship_recipient {
        integer id PK
        integer country_id FK
        integer profile_picture_id FK "nullable"
        varchar(255) first_name
        varchar(255) last_name "nullable"
        date scholarship_start "nullable"
        integer scholarship_start_year "nullable"
        integer scholarship_end_year "nullable"
        boolean is_former
        date scholarship_end "nullable"
    }
    site_settings {
        integer id PK
        integer version
        varchar(2000) statutes_path
        varchar(2000) volunteers
        varchar(2000) cooperation
        varchar(160) revista_title
        varchar(2000) revista_text
        varchar(2000) downloads_path
    }
    translation_media {
        integer translation_id PK, FK
        integer media_id PK, FK
    }
    transparency_report {
        integer year PK
        integer recipients
        bigint donations
        bigint returns
        bigint endowments
        bigint funds
        bigint scholarships
        bigint bank_fees
        bigint operations
        bigint balance
        varchar(4000) notes
        integer version
        json published "nullable"
    }
    travel_report {
        integer publication_id PK, FK
        date travel_start "nullable"
        date travel_end "nullable"
    }
    travel_report_country {
        integer publication_id PK, FK
        integer country_id PK, FK
    }
    user {
        integer id PK
        varchar(255) first_name
        varchar(255) last_name
        boolean must_change_password
        timestamp_with_time_zone password_changed_at "nullable"
        varchar(64) fs_webauthn_user_handle UK "nullable"
        text mf_recovery_codes "nullable"
        varchar(255) password "nullable"
        varchar(128) us_phone_number UK "nullable"
        varchar(255) username UK "nullable"
        text us_totp_secrets "nullable"
        varchar(255) email UK
        boolean active
        varchar(64) fs_uniquifier UK
        timestamp_without_time_zone confirmed_at "nullable"
        timestamp_without_time_zone last_login_at "nullable"
        timestamp_without_time_zone current_login_at "nullable"
        varchar(64) last_login_ip "nullable"
        varchar(64) current_login_ip "nullable"
        integer login_count "nullable"
        varchar(64) tf_primary_method "nullable"
        varchar(255) tf_totp_secret "nullable"
        varchar(128) tf_phone_number "nullable"
        timestamp_without_time_zone create_datetime
        timestamp_without_time_zone update_datetime
    }
    user_sessions {
        uuid id PK
        integer user_id FK
        varchar(64) token_hash UK
        timestamp_with_time_zone created_at
        timestamp_with_time_zone last_activity
        timestamp_with_time_zone expires_at
        timestamp_with_time_zone revoked_at "nullable"
    }
    website_media {
        varchar(32) section PK
        integer media_id PK, FK
    }
    yearly_report {
        integer publication_id PK, FK
        integer year UK
    }
    user ||..o{ audit_logs : "actor_user_id"
    user ||..o{ audit_logs : "target_user_id"
    country ||..o{ church : "country_id"
    media |o..o{ church : "logo_id"
    church ||..o{ church_information : "church_id"
    publication ||--o| church_information : "publication_id"
    publication ||--o| event : "publication_id"
    media |o..o{ event : "thumbnail_id"
    explorer_node ||..o{ explorer_access : "node_id"
    role |o..o{ explorer_access : "role_id"
    user |o..o{ explorer_access : "user_id"
    user |o..o{ explorer_node : "created_by"
    explorer_node |o..o{ explorer_node : "parent_id"
    explorer_node ||..o{ explorer_version : "node_id"
    user ||..o{ explorer_version : "uploaded_by"
    publication ||--o| foundation_news : "publication_id"
    media |o..o{ foundation_news : "thumbnail_id"
    user ||..o{ media : "uploaded_by"
    publication ||--o| news : "publication_id"
    media |o..o{ news : "thumbnail_id"
    country ||--o{ news_country : "country_id"
    news ||--o{ news_country : "publication_id"
    publication ||--o| page : "publication_id"
    user ||..o{ publication : "author_id"
    user |o..o{ publication : "editor_id"
    publication |o..o{ publication : "parent_id"
    user ||..o{ publication_revision : "author_id"
    publication_translation ||..o{ publication_revision : "translation_id"
    language ||..o{ publication_translation : "language_code"
    publication ||..o{ publication_translation : "publication_id"
    publication_revision |o..o{ publication_translation : "published_revision_id"
    media ||--o{ revision_media : "media_id"
    publication_revision ||--o{ revision_media : "revision_id"
    publication ||--o| revista : "publication_id"
    media |o..o{ revista : "supplement_pdf_id"
    role |o..o{ roles_users : "role_id"
    user |o..o{ roles_users : "user_id"
    church |o..o{ scholarship_profile : "church_id"
    publication ||--o| scholarship_profile : "publication_id"
    scholarship_recipient ||..o| scholarship_profile : "recipient_id"
    country ||..o{ scholarship_recipient : "country_id"
    media |o..o{ scholarship_recipient : "profile_picture_id"
    media ||--o{ translation_media : "media_id"
    publication_translation ||--o{ translation_media : "translation_id"
    publication ||--o| travel_report : "publication_id"
    country ||--o{ travel_report_country : "country_id"
    travel_report ||--o{ travel_report_country : "publication_id"
    user ||..o{ user_sessions : "user_id"
    media ||--o{ website_media : "media_id"
    publication ||--o| yearly_report : "publication_id"
```
<!-- schema:end -->

### Diagramm aktualisieren

Nach Änderungen an den Modellen neue Modelle in `backend/app/models/__init__.py`
importieren und im Projektverzeichnis mit der Python-Umgebung des Backends ausführen.

```sh
python backend/schema_diagram.py
```

Der Generator ersetzt nur den markierten Abschnitt. Der Test
`backend/tests/test_schema_diagram.py` meldet Abweichungen beim nächsten
pytest-Lauf. Die Prüfung benötigt keine laufende Datenbank. Den CMS-Entwurf
bei fachlichen Änderungen separat aktualisieren und umgesetzte Teile abgleichen.

### Redaktion, Übersetzungen und Versionen

Die drei Tabellen des Redaktionskerns sind implementiert. Eine Veröffentlichung
startet als `draft`. Weitere Statuswerte sind `published` und `archived`.
Je Veröffentlichung ist jeder Sprachcode einmal zulässig. `language_code`
verweist auf `language.code` (z. B. `de` oder `pt-BR`). Die Migration legt
Deutsch (Standard), Spanisch und Englisch in dieser Reihenfolge an.
Ein partieller Unique Index erlaubt höchstens eine Standardsprache.
Diese muss aktiv sein. Die Deaktivierung anderer Sprachen erhält alle
Übersetzungen. Der Slug darf sich
wiederholen, da die geplante URL auch die ID der Veröffentlichung enthält.

PostgreSQL speichert den Editorinhalt als JSONB. Jede Revision hält Titel,
Inhalt, Autor und Zeitpunkt einer Sprachversion fest. Beim Löschen einer
Veröffentlichung werden ihre Übersetzungen samt Revisionen mitgelöscht.

### Redaktions-API

Pro Publikationsart gibt es die Rechte `create`, `read`, `update`, `delete`
und `publish`, beispielsweise `news.publish`. Schreibzugriffe erfordern
eine Sitzung und den Header `X-CSRF-Token`. Die aktiven Sprachen liefert
`GET /api/languages`.

Beispiel für `POST /api/publications`

```json
{
  "type": "news",
  "details": {"country_ids": []},
  "translation": {
    "language_code": "de",
    "title": "Über uns",
    "content": {"type": "doc", "content": [{"type": "paragraph"}]}
  }
}
```

`GET /api/publications` filtert nach Leserechten, Typ, Status, Autor,
Land, Sprache und Titel. Die folgenden Pfade gelten relativ zu
`/api/publications/{pid}`.

| Methode und Pfad | Funktion |
|---|---|
| GET, PATCH, DELETE am Basispfad | Lesen, gemeinsame Details mit `type` und `version` ändern oder unveröffentlichte Publikation löschen |
| GET, POST /translations | Sprachfassungen auflisten oder eine weitere anlegen |
| GET, PATCH, DELETE /translations/{code} | Entwurf lesen, mit eigener `version` ändern oder unveröffentlichte Fassung löschen, sofern eine weitere bleibt |
| GET /translations/{code}/preview | Aktuelles Dokument mit gemeinsamen Details |
| GET /translations/{code}/media | Eingebettete Medien mit `media.read` |
| GET /translations/{code}/revisions | Historie, neueste zuerst |
| GET /translations/{code}/revisions/{rid} | Einzelne Revision mit damaligen Details |
| POST /translations/{code}/revisions/{rid}/restore | Titel und Inhalt als neue Revision übernehmen, gemeinsame Details beibehalten |
| POST /publish oder /unpublish | Eine Sprache veröffentlichen oder zurückziehen |
| POST /archive oder /restore | Alle Freigaben aufheben und archivieren oder als Entwurf zurückholen |

Beim Bearbeiten einer Sprache speichert `autosave: true` ohne Historieneintrag.
Manuelles Speichern und Veröffentlichen erzeugen jeweils eine Revision.
Bei veralteten Versionsnummern antwortet die API mit HTTP 409.
Für die Freigabe und das Zurückziehen sind beide Versionsnummern nötig,
etwa `{"version":1,"language_code":"de","translation_version":1}`.
Archivieren und Wiederherstellen benötigen die jeweilige `version`.

`GET /api/public/publications?language=de&type=news` liefert eine Liste
freigegebener Sprachfassungen. `GET /api/public/publications/{pid}?language=de`
enthält zusätzlich den Dokumentinhalt. Beide liefern ein `items`-Array.
Ohne Sprachfilter enthält es alle freigegebenen Sprachen. Die öffentliche
Fassung behält Titel, Slug, Inhalt, typabhängige Details und Medien der
Freigabe, bis die Redaktion diese Sprache erneut veröffentlicht oder zurückzieht.

### Veröffentlichungsarten

Gemäß [Referenzchat](https://chatgpt.com/share/6b34a39c-b068-83eb-aaeb-3e0d1d5a486e)
hat jede Art eine eigene Tabelle. Der gemeinsame Primär- und Fremdschlüssel
`publication_id` verbindet sie mit dem Redaktionskern. Die Modelle erlauben
den Zugriff in beide Richtungen, z. B. `news.publication` und `publication.news`.

| Modell | Spezifische Daten |
|---|---|
| FoundationNews | Optionales Vorschaubild |
| News | Optionales Vorschaubild und Länder |
| TravelReport | Reisezeitraum und Länder |
| YearlyReport | Eindeutiges Berichtsjahr |
| Event | Beginn, optionales Ende, Ort und Vorschaubild |
| Revista | Eindeutige Ausgabennummer und Erscheinungsjahr |
| Page | Eindeutiger sprachunabhängiger Bezeichner |
| ChurchInformation | Verweis auf eine Partnerkirche |
| ScholarshipProfile | Höchstens ein Profil pro geförderter Person |

Beim Löschen einer Veröffentlichung entfallen die zugehörigen Detaildaten und
Länderverknüpfungen. Länder, Kirchen, geförderte Personen und Medien bleiben
erhalten. `Country.iso_code` ist für zweistellige Ländercodes vorgesehen.
Enddaten dürfen nicht vor dem jeweiligen Beginn liegen.

Der Primärschlüssel verhindert doppelte Einträge innerhalb einer Untertabelle.
Der Schreibservice legt genau eine Art zusammen mit der ersten Sprachfassung
in einer Transaktion an. Nachträgliche Typwechsel sind ausgeschlossen.

## Geplantes CMS

### Medien, Satzungen und Startseite

Die Tabelle `media` ist bereits implementiert und oben vollständig abgebildet.
Sie speichert die Dateigröße in Bytes und optionale Bildmaße in Pixeln.
Der eindeutige Objektschlüssel verweist auf die Datei im S3-Speicher.
Die Knoten `image`, `file` und `attachment` referenzieren Dateien über
`attrs.mediaId`. Verwendung und Reihenfolge stehen im Editor-JSON.
`translation_media` und `revision_media` erfassen jede Datei einmal je
Sprachfassung bzw. Revision. Geplant sind Satzungen und die Startseitengalerie.
Die Startseitengalerie
(`HomepageSlide`) ist ein optionaler Vorschlag aus dem Referenzchat.

```mermaid
erDiagram
    Media {
        int id PK
    }
    Statute {
        int id PK
        int media_id FK
        date effective_date
    }
    HomepageSlide {
        int id PK
        int media_id FK
        int sort_order
        boolean active
    }
    Media ||..o{ Statute : Dokument
    Media ||..o{ HomepageSlide : Bild
```

## Stiftungsverwaltung

Unter `/foundation` werden die allgemeinen Angaben gepflegt. Unter `/mandates` gelten die optionalen Amtsgrenzen einschließlich des jeweiligen Tages in Europe/Berlin. Beide Bereiche sind nach dem Speichern öffentlich wirksam. Unter `/transparency` gibt es pro Jahr einen Arbeitsstand. Erst die Freigabe mit `transparency.publish` ersetzt die öffentliche Fassung. Vor dem Löschen muss die Veröffentlichung zurückgenommen werden.

Die gleichnamigen API-Pfade unter `/api` erwarten bei Änderungen die aktuelle `version`, bei DELETE als Query-Parameter. Geldbeträge sind ganze Eurocent. `GET /api/public/foundation` liefert die öffentlichen Angaben, aktiven Mandate und freigegebenen Berichte.

### Weitere Website-Einstellungen

| Adminseite | Rechte | Inhalt |
| --- | --- | --- |
| `/donations` | `donations.read`, `donations.update` | Spendenkonto, Verwendungszwecke, Zuwendungsbestätigung, Infoblatt, Portale |
| `/funding` | `funding.read`, `funding.update` | Bewerbung, Auswahl, Begleitung, Fristen und Vergabeordnung |
| `/site-settings` | `site_settings.read`, `site_settings.update` | Satzung, Ehrenamt, Partnerschaft, Revista, Downloads |

Die API verwendet GET und PUT unter `/api` plus Adminpfad. Änderungen sind direkt öffentlich. Die Leserechte regeln den Zugang zur Verwaltung. Die öffentliche API liefert die Angaben ohne interne IDs und Versionen.

Unterseiten werden über die Details einer Seite oder direkt am übergeordneten Inhalt organisiert. Nur Seiten können untergeordnet werden. Unterseiten erben auf jeder Ebene die Rechte des obersten Publikationstyps. Beispielsweise gelten für Unterseiten einer Neuigkeit die einzelnen Rechte `news.read`, `news.create`, `news.update`, `news.publish` und `news.delete`. Eigenständige Seiten und deren Unterseiten verwenden `page.*`. Verschieben erfordert Lese- und Bearbeitungsrechte in beiden Bereichen, bei einem Typwechsel zusätzlich das Erstellrecht im Ziel. Die Hierarchie beeinflusst weder Pfade noch Freigaben oder öffentliche Links. Beim Löschen des übergeordneten Inhalts werden direkte Unterseiten eigenständig. Die Gesamtübersicht und die einzelnen Kategorien gruppieren Unterseiten unter ihren Hauptinhalten. In „Seiten“ erscheinen lesbare übergeordnete Inhalte als Kontext. Die Seitennavigation zählt die obersten Zeilen. Suche, Status und Detailfilter zeigen einzelne Treffer.

Für Spendenportale sind HTTPS-Adressen der jeweiligen Anbieter vorgesehen. Leere URLs blenden die Links aus. Für Satzung, Vergabeordnung, Downloads und Zusatzmaterial kann eine öffentliche Seite oder eine PDF ausgewählt werden. Im Revista-Editor werden unter „Details“ pro Ausgabe ein Hauptziel und optional weitere Seiten für alle Sprachen ausgewählt. Die Zuordnung wird je Sprachfassung mit der nächsten Veröffentlichung sichtbar. Im Texteditor durchsucht der Linkdialog interne Seiten und veröffentlichte Beiträge nach Titel und Pfad. Eine Seite kann mehrere Dateien enthalten. Das Infoblatt für Daueraufträge ist eine PDF.

- `/de/…` führt zu einer deutschen Seite, darunter importierte Seiten unter `frontend/public/stiftungsarchiv`.
- `/archiv/…` führt zu einer statischen Datei in `frontend/public/archiv`. Die alte Datei bleibt auch nach dem Austausch über ihre Archiv-URL erreichbar.
- `/media/<id>` verweist auf den Medien-Bucket. Die Auswahl erfordert `media.read`, ein Upload zusätzlich `media.create`. Erst das Speichern der Einstellung gibt das verknüpfte PDF öffentlich frei. Nach dem Entfernen bleibt es nur öffentlich, wenn noch eine andere Website-Einstellung oder veröffentlichte Revision darauf verweist. Der interne Datei-Explorer bleibt getrennt.

Die Beitragsvorschau verwendet dieselbe Darstellung wie veröffentlichte Beiträge. Der Editor übergibt den aktuellen Stand direkt an die lokale Vorschau im Browser. Es gibt keinen öffentlich abrufbaren Entwurfslink.

### Import redaktioneller Seiten

`python frontend/scripts/import_pages.py` aus dem Projektverzeichnis importiert die in `frontend/src/website/managedPages.json` aufgeführten deutschen Archivseiten und verknüpften Medien. Der laufende Backend-Container benötigt die Datenbank, den Medien-Bucket und genau ein aktives Konto mit Systemrolle. Der Import veröffentlicht die bisher öffentlichen Seiten sofort. Bereits vorhandene Seitenkennungen werden übersprungen. Die Kennung entspricht dem bisherigen Pfad ohne `/de/` und bleibt beim Umbenennen des Titels erhalten.

Nach dem Import sind die Seiten unter **Inhalte → Seiten** bearbeitbar. Zurückgezogene Seiten zeigen unter ihrem bisherigen Pfad keine Archivfassung mehr. Die ursprünglichen statischen Archivdateien werden dadurch nicht gelöscht.

### Veranstaltungsberichte

`python frontend/scripts/import_pages.py --events` übernimmt die in `frontend/src/website/eventReports.json` aufgeführten Berichte. Das Skript ordnet ausschließlich bereits veröffentlichte deutsche Veranstaltungen über ihren bisherigen Weiterlesen-Link zu. Es prüft den Arbeitsstand, übernimmt Dateien und veröffentlicht pro Treffer eine neue Revision. Nach erfolgreicher Übernahme fehlt der alte Link und weitere Läufe überspringen den Eintrag. Der Import benötigt dieselben Dienste wie der Seitenimport.

Alte Berichtsadressen leiten anhand des Veranstaltungstags in Europe/Berlin zur aktuellen Veranstaltung weiter. Die API erzeugt die Vorschau aus dem veröffentlichten Text und begrenzt sie auf 220 Zeichen. Änderungen am Entwurf wirken sich erst bei Veröffentlichung aus.

### Sprache der öffentlichen Beiträge

Die Website wählt eine aktive Sprache aus den Browsereinstellungen, beispielsweise Spanisch für `es-MX`. Eine manuelle Auswahl im Kopfbereich bleibt im selben Browser gespeichert. „Browsersprache“ setzt sie zurück. Listen und Einzelansichten verwenden `language` und optional `fallback=de` an den öffentlichen Publikationsrouten. Jede Publikation erscheint einmal, in der gewünschten veröffentlichten Fassung oder ersatzweise auf Deutsch. Navigation und statische Texte bleiben deutsch.
