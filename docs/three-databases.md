# Ülesanne 6 - SQL, MongoDB ja Firestore kõrvuti

Kood: `nosql/choice.js`, kontroll: `node materials/check-choice.js` (38 kontrolli OK).

## Sama leping, eri kood

`mongoBackend(db)` rahuldab C09 Ex3 kuueosalist liidest: `findAll`, `readTotal`, `findById`,
`add`, `update`, `remove`. Teenusekiht näeb samu väljanimesid mis SQL-i repositooriumis:

    MongoDB dokument   { _id: 's00001', startsAt, seatCount, seats: [...] }
    väljund            { id: 's00001', name, starts_at, price, seat_count }

Kontrollitud: väljundis ei ole `_id`-d, `startsAt`-i ega `seatCount`-i, `id` on sõne.
Olematu id annab `null`, olematu rea muutmine `null`, teine kustutamine `false` — sama
leping mis C09-s.

Mis koodis erineb, kuigi leping on sama:

| koht            | SQL (C09)                               | MongoDB                                      |
|-----------------|-----------------------------------------|----------------------------------------------|
| väljanimed      | veerg `starts_at` on juba õige nimega   | tõlge `startsAt` <-> `starts_at` taustas      |
| id              | AUTO_INCREMENT, arv                     | `_id`, siin sõne; uus id `randomUUID()`-ist   |
| muutmine        | `UPDATE`, siis eraldi `SELECT`          | üks `findOneAndUpdate` (`returnDocument: 'after'`) |
| leht            | `ORDER BY ... LIMIT ? OFFSET ?`         | `sort().skip().limit()`                       |
| süstimiskaitse  | `?` kohatäide päringutekstis            | `safeEquals`: id ei tohi olla objekt          |

Surnud kood: C09 kontroll, mis veendus, et otsingusõne ei satu SQL-i teksti (süstimine
kohatäite kaudu), ei saa Mongo taustaga kunagi kukkuda — filtris ei ole päringuteksti,
kuhu sõne liita. Kontroll jääb roheliseks ükskõik mida taust teeb, seega ta ei kontrolli
enam midagi. Mongo risk on teine: operaator objektina (`{ "$ne": null }`), ja selle
vastu on `safeEquals` (Ülesanne 2).

## Mis porteerub

    CRUD kuue meetodi kaudu, lehekülg stabiilse teisese võtmega,
    id järgi lugemine ja null puuduva rea korral, väljanimed lepingus,
    tingimus filtris (üks kirje ilma tehinguta)

## Mis EI porteeru

    JOIN                 Firestore ei oska; MongoDB $lookup; SQL teeb ise
    reaalajakuulaja      kliendis ainult Firestore (onSnapshot)
    koondamiskonveier    igal oma keel: GROUP BY, $group, count/sum/average
    tehingu ULATUS       SQL kõik / MongoDB replikatsioonikomplektis / Firestore päring 10 MiB
    skeemipiirangud      SQL jõustab, kaks teist ei jõusta vaikimisi

## Kaheksa küsimust kolme andmebaasi kohta

| küsimus                                              | SQL (MySQL)                    | MongoDB                               | Firestore                                  |
|------------------------------------------------------|--------------------------------|---------------------------------------|--------------------------------------------|
| Kas kaks ostjat võivad sama koha korraga osta?       | ei: tingimus WHERE-is või rea lukk | ei: tingimus filtris               | ei: tehing loeb ja kirjutab, kordab konfliktil |
| Kas peab tegema aruandeid suvaliste rühmituste kaupa? | jah: GROUP BY, JOIN            | jah: konveier, $group, $lookup         | EI OSKA: ainult count, sum, average        |
| Kas klient peab muutusi nägema ilma uuesti küsimata? | ainult oma lahendusega         | change stream serveris               | jah: onSnapshot kliendis                    |
| Kas andmete kuju muutub sageli?                      | iga muutus on migratsioon      | uus väli ilma migratsioonita          | uus väli ilma migratsioonita                |
| Kes hoiab serverit ja kuidas hind kujuneb?           | sina või teenus, serveri järgi | sina või Atlas, klastri järgi          | Google, iga lugemise ja kirjutuse järgi     |
| Kui suur võib olla üks kirje?                        | rida, suured väljad eraldi     | dokument 16 MB                         | dokument 1 MB                               |
| Kas mitme kirje muutus on tervik?                    | jah, iga tehing                | replikatsioonikomplektis tehing        | tehing või pakk, kuni 500 kirjet / 10 MiB   |
| Kas skeem on andmebaasis jõustatud?                  | jah, alati                     | ainult $jsonSchema-ga                  | ainult turvareeglitega kliendi kirjutustele |

`advise` vastab samas järjekorras: range kooskõla -> SQL; reaalaeg ilma aruanneteta ->
Firestore; aruanded muutuva kujuga andmetel -> MongoDB; muidu aruanded -> SQL.
Piletikassa vastus on „mõlemad“: kohtade müük tahab ranget kooskõla (SQL või MongoDB
tingimus filtris), saalivaade tahab reaalaega (Firestore).

## Hübriid

    üks tõde + ühesuunaline sünkroon   ->  LUBATUD
    kaks algallikat                    ->  lähevad lahku
    kahesuunaline sünkroon             ->  kaks tõde

Piletikassas tähendab see: kohad müüakse SQL-is (tõde), iga müük saadetakse ühes suunas
Firestore'i saalivaate jaoks. Firestore'i kirjutab ainult sünkroon, klient sealt ainult loeb.

## Migratsioonitee viie sammuna

1. kirjuta mõlemasse: uus kirjutus läheb vanasse ja uude, lugemine jääb vanast
2. kopeeri ajalugu uude ja võrdle kirjete arvu ning summasid
3. loe uuest; vana jääb võrdluseks ja tagasiteeks
4. lõpeta vanasse kirjutamine, aga hoia vana ALLES, kuni uus on end tõestanud
5. kustuta vana andmebaas — ainus samm, mida tagasi pöörata ei saa

## Kolm selgitust

**Miks lukk elab repositooriumis.** Iga andmebaas teeb „müü ainult siis, kui vaba“
erinevalt: SQL tingimusega `UPDATE`-is või reaukuga, MongoDB filtris, Firestore tehingus.
Teenusekiht näeb ainult lepingut „ost õnnestub üks kord“. Kui kontroll oleks teenusekihis
(`if` pärast lugemist), oleks ta `buyWRONG`: võidujooks lugemise ja kirjutuse vahel. Lukk
peab olema seal, kus kirjutus toimub.

**Miks kaks algallikat lähevad lahku.** Kui mõlemad andmebaasid võtavad kirjutusi vastu,
juhtub varem või hiljem, et sama koht müüakse mõlemas või sünkroon kukub poole pealt.
Siis on kaks erinevat vastust ja ei ole reeglit, kumb on õige. Ühe tõe korral parandab
sünkrooni korduskatse koopia alati tõe järgi.

**Miks vana andmebaas kustutatakse viimasena.** Sammud 1–4 on tagasipööratavad, sest vana
andmebaas on alles ja täielik: kui uues ilmneb viga, lülitatakse lugemine tagasi. Kustutamine
võtab tagasitee ära. Seepärast tuleb ta alles siis, kui uus on mõnda aega ainsana töötanud
ja võrdlus näitab samu arve.
