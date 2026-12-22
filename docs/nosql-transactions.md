# Ülesanne 5 - tehingud ja pakktoimingud

Kood: `nosql/transactions.js`, kontroll: `node materials/check-transactions.js` (23 kontrolli OK).

## MÕÕDETUD: 100 samaaegset ostu, 1 vaba koht

Sama koht (rida 1, koht 1), 100 ostjat korraga (`Promise.allSettled`). Kolm jooksu, iga kord
sama tulemus:

| kood                 | kohti | loendur | "ok" vastust |
|----------------------|-------|---------|--------------|
| `buyWRONG`           |     1 |      98 |           98 |
| `buySeat` (filtris)  |     1 |       1 |            1 |

`buyWRONG` loeb dokumendi, kontrollib `if`-iga, kas koht on vaba, ja kirjutab alles siis.
98 ostjat lugesid enne esimest kirjutust ja nägid kõik vaba kohta. Koht on ikkagi üks (ta on
üks väli ja `sold: true` kirjutati 98 korda), seega `sold` üksi vale koodi ei reeda. Reedab
loendur `soldTotal: 98` ja 98 inimest, kes said kinnituse kohale, mida neil ei ole. See on
salakavalam kui SQL-is: andmetes ei ole topeltrida, mida leida.

`buySeat` paneb tingimuse filtrisse: `{ _id, seats: { $elemMatch: { row, number, sold: false } } }`.
Kontroll ja kirjutus on üks atomaarne `updateOne`; teine ostja ei leia enam sobivat dokumenti
(`modifiedCount: 0`) ja saab vastuse „koht on müüdud“. Ükski 99-st ei visanud.

## Üksik mongod ei toeta tehinguid — ja veateade eksitab

Käivitasin teise `mongod`-i ilma `--replSet`-ita (port 27020) ja proovisin `withTransaction`-it.
Veateade sõna-sõnalt:

    This MongoDB deployment does not support retryable writes. Please add retryWrites=false to your connection string.

    "add retryWrites=false"  ->  proovisin KOLMEL kujul:
                                 ?retryWrites=false aadressis,
                                 { retryWrites: false } kliendi seadetes,
                                 mõlemad korraga (ka retryReads=false) —
                                 kõik kolm kukkusid SAMA teatega
    tegelik parandus         ->  --replSet rs0 + rs.initiate(); sama kood läks läbi

Teade räägib korduvkirjutusest, sest tehing vajab sama mehhanismi (sessiooni ja
tehingunumbrit), mida üksik `mongod` ei paku. `retryWrites=false` lülitab välja ainult
korduskatse, mitte tehingu vajaduse.

## Kaks kohta korraga: tehing

    osta 1-1 ja 1-2              ->  ok, mõlemad märgitud, üks ostudokument
    osta 2-1 ja 1-2 (1-2 müüdud) ->  "koht 1-2 on müüdud"
                                     2-1 EI JÄÄNUD märgituks, ostudokumente ikka 1

`withTransaction` veeretab tagasi siis, kui funktsioon viskab. Seepärast viskab
`buyInTwoPlaces` esimese võimatu koha juures erindi `SeatTaken`, püüab ta pärast tehingut
kinni ja annab ärilise vastuse `{ ok: false }`.

## MÕÕDETUD: pakk ei ole tehing

    3 uuendust, kolmas id ei ole olemas  ->  match 2, modified 2, errors 0
                                             kaks esimest jäid muudetuks
    4 kirjet, kolmas = sama _id (11000)  ->  pakk peatus kolmanda juures (ordered),
                                             1. uuendus ja 2. lisamine JÄID alles,
                                             4. ei jõudnud käiku

Olematu id ei ole viga, ta lihtsalt ei sobitu. Ka päris viga ei veereta pakki tagasi:
tehtu jääb alles.

## Kuus rida: pakk versus tehing

| omadus            | pakk (`bulkWrite`)                        | tehing (`withTransaction`)                      |
|-------------------|-------------------------------------------|-------------------------------------------------|
| atomaarsus        | iga kirje eraldi, pakk tervikuna mitte    | kõik või mitte midagi, ka üle kollektsioonide   |
| tagasiveeretus    | EI OLE                                    | on: viskamine veeretab kõik tagasi              |
| isolatsioon       | teised näevad poolikut pakki kohe         | teised näevad tulemust alles pärast commit-i    |
| nõue              | töötab ka üksiku mongod peal              | replikatsioonikomplekt või mongos               |
| hind              | üks võrgureis, lukke ei hoita             | hoiab lukke ja vanu versioone, ajapiir 60 s     |
| viga              | ordered peatub, unordered jätkab; tehtu jääb | ajutine viga korratakse, muu tühistab kõik   |

## CAP

    C  kooskõla: iga lugemine näeb viimast kinnitatud kirjutust või saab vea
    A  käideldavus: iga töötav sõlm vastab, ka vana vastusega
    P  EI OLE valik: võrk läheb ise katki; valida saab ainult, kas siis C või A

## Kolm selgitust

**Miks üks dokument ei vaja tehingut.** MongoDB kirjutab ühe dokumendi alati atomaarselt:
filter ja muudatus rakenduvad samale dokumendiversioonile ja keegi ei näe poolikut
muudatust. Kui koht ja loendur on samas dokumendis, on `buySeat` üks atomaarne operatsioon.
Tehingut on vaja alles siis, kui muutus puudutab mitut dokumenti (kaks kohta ja ostudokument).

**Miks viskamine on ainus tühistamisviis.** `withTransaction` kinnitab tehingu, kui
funktsioon lõpeb normaalselt, ja tühistab, kui funktsioon viskab. Vale väärtuse
tagastamine (`return { ok: false }` tehingu SEES) kinnitaks kõik seni tehtud muudatused.
Seepärast viskan tehingu sees ja teen ärilise vastuse alles väljas.

**Miks vabade kohtade arv ei talu lõppkooskõla.** Lõppkooskõla tähendab, et mõnda aega võib
lugemine näidata vana väärtust. Vaatamiste loendurile see sobib: keegi ei otsusta tema pealt
midagi. Vabade kohtade arvu pealt tehakse OTSUS — kas müüa. Vana „1 vaba“ müüks sama koha
teist korda; `allowsEventual({ what: 'free seats' })` vastab seepärast `allows: false`.
