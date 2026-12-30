# Doebrich-Stiftung

## Entwicklung

Für einen neuen Checkout .env.example nach .env kopieren und POSTGRES_PASSWORD,
SECRET_KEY und SECURITY_PASSWORD_SALT setzen. Für jeden Wert separat
`python -c "import secrets; print(secrets.token_hex(32))"` ausführen.
Die Werte pro Umgebung getrennt und über Neustarts hinweg stabil halten.
ADMIN_USERNAME und ADMIN_EMAIL setzen und für ADMIN_PASSWORD ein eigenes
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
ein Konto über Benutzername oder E-Mail suchen und die gewünschten Rollen
auswählen. Jedes Kontrollkästchen speichert die Änderung sofort.

Die Benutzerliste unter `GET /api/users` enthält ID, Benutzername und E-Mail.
Für den Zugriff genügt eines der Rechte `users.read`, `users.update`,
`users.delete`, `users.assign_role` oder `users.reset_password`.
Das Test-Frontend bietet eine lokale Suche und bei entsprechender Berechtigung
einen Passwort-Reset direkt am Konto. Allgemeine Bearbeitungs- und Löschrouten
sind noch nicht implementiert.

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
| PUT, DELETE | /api/users/{user_id}/roles/{role_id} | users.assign_role |

POST nimmt z. B. `{"name":"Team","description":"Antragsbearbeitung"}` entgegen.
Neue Rollen haben zunächst keine Rechte. PATCH ändert Name oder Beschreibung.
PUT fügt ein einzelnes Recht oder eine Mitgliedschaft hinzu, DELETE entfernt sie.
Beide benötigen dafür keinen Body. Wiederholte Aufrufe sind idempotent.

Die Systemrolle admin und ihre Mitglieder sind vor Änderungen der Zuordnungen
geschützt. Benutzer können ihre eigenen Rollen nicht zuweisen oder entfernen.
Für Änderungen an einer Rolle müssen alle betroffenen Rechte selbst vorhanden
sein. Entferne vor dem Löschen einer Rolle sämtliche Mitgliedschaften.

## Optionaler S3-Speicher für die Entwicklung

Der normale Start lässt SeaweedFS aus. Vor der ersten Nutzung S3_ACCESS_KEY
und S3_SECRET_KEY in .env mit eigenen lokalen Testwerten belegen.
Für den gesamten Stack inklusive Speicher
`docker compose --profile storage up --build` verwenden. Bei laufendem Backend
genügt `docker compose up -d s3`. Mit `docker compose stop s3` bleibt das Volume
s3data erhalten. SeaweedFS legt den Bucket stiftung-dev beim Start an.

Im Flask-App-Kontext liefert `app.services.storage.get_bucket()` bei Bedarf
den boto3-Bucket. Compose verwendet die Zugangsdaten aus .env und http://s3:8333.
Für ein lokal ausgeführtes Backend die S3-Werte aus compose.override.yaml
in .env übernehmen und S3_ENDPOINT_URL=http://127.0.0.1:8333 setzen.
Die Entwicklungszugänge ausschließlich für lokale Testdaten verwenden.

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
