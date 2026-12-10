# H&T Nagy Karácsonyi Kvíz 2026

Telefonos kvízapp a céges karácsonyi bulira: QR-kód → név → titkos fogadás → közös start → 30 kérdés, kérdésenként 1 perc.

| Mire | Cím |
|---|---|
| Játékosok (QR-kód ide mutat) | https://bakeszom.github.io/ht-kviz-2026/ |
| Kivetítő / eredményjelző (Full HD) | https://bakeszom.github.io/ht-kviz-2026/tv.html |
| Játékmester (PIN) | https://bakeszom.github.io/ht-kviz-2026/admin.html |

## Fájlok
- `index.html` — játékos nézet
- `tv.html` — kivetítő: várakozás + QR, élő állás (nevek nélkül), eredményhirdetés animáció
- `admin.html` — játékmester: start, szünet, +30 mp, kiléptetés, hibás beírt válasz elfogadása, eredmények, nullázás
- `questions.js` — a 30 kérdés (válasz, elfogadott beírások, 6 opció, tippérték)
- `common.js` — beállítások (Supabase, PIN, pontszabályok), szövegegyezés, végeredmény-számítás
- `supabase/kviz-setup.sql` — adatbázis (a szülinapi app Supabase-projektjében, `kviz_` táblák)
- `kerdesek-tervezet.md` — a kérdéssor olvasható változata, forrásadatokkal

## Pontozás
Lásd `common.js` → `RULES`. Tudás: beírva 100 / 60 (+ max 30 gyorsasági bónusz elsőre), 6 opcióból 40 / 15. Tipp: 10% → 100, 25% → 60, 50% → 30, legközelebbi +50. Sorozat: 5 → +100, 10 → +300. Duplázó: ×2, ha 0 → −50. Fogadás: győztes +100, utolsó +80, győztes pontszáma (legközelebbi) +60.

## 📊 Statisztikák (`stats.html`)
- A kvíz után a játékos oldalán megjelenik a **📊 Statisztikák** gomb.
- Az adat (`stats-data.js`) **titkosítva** van a nyilvános repóban (AES-GCM, jelszóból). A jelszó nincs a kódban.
- Feloldás: admin → **🔓 Statisztikák feloldása** → jelszó beírása. Ezután a játékosoknál automatikusan megnyílik. **🔒 Lezárás** törli a kulcsot.
- Közvetlenül is megnyitható: `stats.html` (jelszót kér, ha nincs feloldva).

## 🍻 Buli-rész (`buli.html`) — a kvíz után nyílik
- **Visszalépés:** minden játékos kap egy 4 jegyű kódot (a lobbyban látja, az adminban is ott van 🔑). A kivetítőn lévő QR → név + kód → ugyanott folytatja, másik telefonról is.
- **Minijátékok** (`mini-data.js`, titkosítva — a statisztika-feloldás nyitja): Kvízlépcső (10 kérdés, egyszer játszható), 3 tippjáték (5/10/15 kérdés, 3 próba, „elfogadom / újrakezdem”).
- **Sörpong:** meccsrögzítés, a győztesek fejenként +100 buli-pont (`PONG_PTS` a `common.js`-ben).
- **Kérdéskártyák:** `buli-cards.js` — szabadon átírható szöveg („Tudod-e a kollégádról…?”, „Beszéljük meg!”).
- **Buli-ranglista:** kvíz + minijátékok + sörpong; a kivetítő végeredmény-képernyőjén is átkapcsolható.
