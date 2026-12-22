# Ülesanne 2 - MongoDB: ühendus, skeem ja päringud

Kood: `nosql/mongo.js`, kontroll: `node materials/check-mongo.js` (39 kontrolli OK).

Andmebaas: MongoDB 8.0, ühe sõlmega replikatsioonikomplekt `rs0` pordil 27019
(`nosql.js` päise käsud). `node materials/check-nosql.js` näitab `replicaSet: rs0`
(18 kontrolli OK). Proovikollektsioonis on 2000 sündmust.

## MÕÕDETUD: kaks regexit ja neli valideerimiskatset

| katse                            | tulemus                                         |
|----------------------------------|-------------------------------------------------|
| ankurdatud `/^Proovisündmus 001/`  | IXSCAN, vaatas  201 kirjet 100 rea jaoks, suhe  2,0 |
| ankurdamata `/ndmus 001/`          | IXSCAN, vaatas 2100 kirjet 100 rea jaoks, suhe 21,0 |
| puuduv kohustuslik väli          | VALIDATION_ERROR, kood 121 (`missingProperties: seatCount, venue`) |
| kuupäev sõnena                   | VALIDATION_ERROR, kood 121 (`bsonType: date`, `consideredType: string`) |
| negatiivne hind                  | VALIDATION_ERROR, kood 121 (`minimum: 0`, `consideredValue: -1`) |
| pesastatud objekti puuduv väli   | VALIDATION_ERROR, kood 121 (`venue` -> `missingProperties: city`) |

Lisaks: `seatCount: 0` annab samuti koodi 121 (`minimum: 1`). Kood 121 on
`DocumentValidationFailure`; `errInfo.details.schemaRulesNotSatisfied` ütleb, MIS reegel
ei klappinud.

Kirjete arv on `totalKeysExamined + totalDocsExamined`, suhe on see arv jagatud
`nReturned`-iga. Piir `RATIO_LIMIT = 3`.

    ankurdatud regex   201 / 100  =  2,0   -> OK
    ankurdamata regex 2100 / 100  = 21,0   -> EI OLE OK: luges läbi KOGU indeksi (2000 võtit)

Mõlema plaan on `FETCH <- IXSCAN`. Etapi nimi neid ei erista: ankurdatud regex annab
indeksile vahemiku (`["Proovisündmus 001", "Proovisündmus 002")`), ankurdamata regex peab
iga võtme läbi vaatama. Aeg oli 2000 dokumendi peal mõlemal 10 ms: vahe on vaadatud
kirjetes ja see kasvab koos andmetega.

Teised plaanid samas baasis:

    startsAt >= 0, sort { startsAt: 1, _id: 1 }  ->  FETCH <- IXSCAN, 4000 kirjet 2000 rea jaoks, OK
    soldTotal: 0                                 ->  COLLSCAN (väljal ei ole indeksit)
    sort { price: 1 }                            ->  SORT <- COLLSCAN (järjestus mälus)

## $jsonSchema ei keela lisavälja

    tundmatu LISAVÄLI  ->  PASSED (ja see on tahtlik)

`$jsonSchema` kontrollib ainult välju, mis on `required` või `properties` all kirjas. Võõra
välja keelamiseks on `additionalProperties: false`, aga siis peab iga uus väli enne skeemi
minema. Jätsin ta lubatuks: skeem valvab välju, mille peale kood otsuseid teeb (`price`,
`seatCount`, `startsAt`), ja uus valikuline väli ei vaja migratsiooni. Validaator on
`validationLevel: strict` ja `validationAction: error`, mitte `warn`: hoiatus läheb ainult
serveri logisse ja vigane dokument salvestub ikkagi.

## Lehekülg ja projektsioon

`list` jagab lehtedeks järjestusega `{ startsAt: 1, _id: 1 }`. Teisene võti `_id` teeb
järjestuse üheseks: samal ajal algavad sündmused ei vaheta lehtede vahel kohta ega kordu.
Projektsioon jätab välja kohad (`seats`), mida nimekiri ei näita, ja võtab kaasa pesastatud
`venue.name` ja `venue.city`.

## Kolm selgitust

**Miks `$jsonSchema` on rangem kui Mongoose.** Mongoose'i skeem elab rakenduses ja kehtib
ainult neile kirjutustele, mis lähevad läbi Mongoose'i mudeli. Draiver otse,
`mongosh`, teine teenus või `updateOne` operaatoriga lähevad sellest mööda. `$jsonSchema`
elab andmebaasis ja kehtib iga kirjutuse kohta, ükskõik kust ta tuleb.

**Miks filtriobjekt on oma süstimisrisk.** MongoDB filtris ei ole teksti, mida süstida, aga
on objektid. Kui päringu keha `{ "email": { "$ne": null } }` läheb filtrisse muutmata, saab
väärtusest operaator ja filter sobib igale kasutajale. Sellepärast viskab `safeEquals`
`TypeError`-i, kui kasutajalt tulnud väärtus on objekt, ja `buildFilter` põgendab regexi
erimärgid (`.*` otsitakse tähtedena, mitte mustrina).

**Miks hindaja peab välja ütlema, kui ta ei saa hinnata.** `explain('queryPlanner')`
näitab ainult plaani nime, mitte vaadatud kirjete arvu. Ilma `executionStats`-ita ei saa
suhet arvutada ja vaikimisi „OK“ oleks vale roheline. `explainPlan` tagastab siis
`gradable: false` ja `ok: false` koos põhjusega, mitte vaikse eduga.
