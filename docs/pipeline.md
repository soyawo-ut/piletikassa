# Ülesanne 3 - koondamiskonveier

Kood: `nosql/pipeline.js`, kontroll: `node materials/check-pipeline.js` (21 kontrolli OK).

## MÕÕDETUD: 2000 dokumenti, sama vastus

Küsimus: mitu sündmust on Tartus? Mõlemad järjekorrad annavad `{ _id: 'Tartu', eventCount: 500 }`.

| konveier               | dokumente | indeksivõtmeid | aeg   |
|------------------------|-----------|----------------|-------|
| `$group` enne `$match` |      2000 |              0 | 14 ms |
| `$match` enne `$group` |         0 |            500 |  6 ms |

Halb järjekord loeb läbi kõik 2000 dokumenti, rühmitab nad neljaks linnaks ja viskab siis
kolm rühma ära. Hea järjekord kasutab indeksit `venue.city`: filter klapib indeksiga ja
ainus väli, mida `$group` vajab, on samuti indeksis, seega kettalt ei loeta ühtki dokumenti
(kaetud indeksi skaneering, 500 võtit).

Koondamise `explain` on pesastatud teisiti kui `find`-i oma: arvud on etapi sees
(`stages[0].$cursor.executionStats`), seega otsisin `totalDocsExamined` ja
`totalKeysExamined` välja nime järgi kogu puust.

`citySummary()` annab neli rida (`city`, `eventCount`, `avgPrice` kahe kohani), `_id` on
`$project`-iga ümber nimetatud: kliendini ei jõua andmebaasi rühmavõti.

## $lookup: 2000 sündmust, 200 piletit

Igal kümnendal sündmusel on üks pilet (200 piletit). `orderSummary` loeb `$lookup`-iga
müüdud piletid ja arvutab `free = seatCount - sold`. Seitsme jooksu mediaan:

    ilma indeksita tickets.eventId:  strategy HashJoin         ~15 ms
    indeksiga tickets.eventId:       strategy IndexedLoopJoin  ~21 ms

See EI OLE N+1. N+1 oleks rakendus, mis teeb iga sündmuse jaoks eraldi päringu: 2000
võrgureisi. `$lookup` jookseb serveris ühe päringuna ja liitmise viisi valib server ise:
ilma indeksita loeb ta 200 piletit üks kord mällu ja teeb neist räsitabeli (`HashJoin`),
indeksiga otsib ta iga sündmuse piletid indeksist (`IndexedLoopJoin`). Nii väikese
`tickets` kollektsiooni peal on räsitabel isegi kiirem; indeks hakkab võitma siis, kui
välimine kollektsioon on väike või sisemine suur.

## Viis olukorda: konveier või loendur dokumendis

| olukord                                         | valik                 | miks                                              |
|-------------------------------------------------|-----------------------|---------------------------------------------------|
| vabade kohtade arv saalivaates, 5000 korda päevas | loendur dokumendis  | loetakse kohe ja tihti, iga ost uuendab `$inc`-iga |
| igaöine müügiaruanne linnade kaupa              | konveier              | üks kord päevas, täpsus aruande hetkel            |
| korraldaja vaade: müüdud piletid sündmuse kohta | loendur dokumendis    | sama arv igal lehe avamisel                       |
| kuu käive hinnaklasside kaupa                   | konveier              | rühmitus muutub, loendurit ette ei tea            |
| ühekordne küsimus „mitu sündmust on Pärnus?“    | konveier              | loendurit ei tasu iga küsimuse jaoks pidada       |

`adviseSummary` järgib sama reeglit: `instant` ja vähemalt 100 korda päevas -> loendur,
muidu konveier.

## Piirid

    dokument  16 MB   |   etapp  100 MB mälu   |   tulemus  KURSOR

## Kaks selgitust

**Miks `$match` peab olema esimene.** Iga etapp võtab dokumendivoo ja annab uue. Mida enne
filter tuleb, seda väiksem on voog kõigis järgmistes etappides, ja ainult esimene `$match`
saab kasutada indeksit, sest ainult tema näeb kollektsiooni algseid dokumente. Pärast
`$group`-i ei ole enam dokumente, mille indeksit kasutada. `filterIsFirst` kontrollib seda
mehaaniliselt ja ütleb etapi numbri (`$match on 2. etapp`).

**Miks `toArray()` on koht, kus mälu otsa saab.** Kursor toob tulemuse partiidena ja
rakendus hoiab mälus ainult ühte partiid. `toArray()` korjab kõik partiid üheks massiiviks,
seega suur tulemus on korraga rakenduse mälus. `aggregateAsStream` käib kursori `for await`-iga
läbi ja kutsub iga dokumendi jaoks funktsiooni: 2000 dokumenti läbi, massiivi ei tehtud.
