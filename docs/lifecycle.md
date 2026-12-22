# Ülesanne 6 - konto elutsükkel

Kood: `security/lifecycle.js`, kontroll: `node materials/check-lifecycle.js` (41 kontrolli OK).

## MÕÕDETUD: parooli vahetus

Maril on kolm sessiooni, Jaanil üks.

    vale vana parool  ->  403, midagi ei muutunud (räsi salvestamata, 3 sessiooni elus)
    nõrk uus parool   ->  400
    õige vana parool  ->  ok, KÕIK teised sessioonid tapetud (3), uus sessioon töötab
    Jaani sessioon    ->  elus

## MÕÕDETUD: taastamine

Taastamine kasutab Ülesande 4 hoidlat (`makeStore`), ainult aeg on lühem: 10 min.

    esimene kasutus   ->  ok, userId "mari"
    sama märk uuesti  ->  already used
    10 min hiljem     ->  expired

Taastamise märk annab konto üle, seepärast aegub ta kiiremini kui sisselogimislink
(15 min). Vastus on alati sama: „Kui konto selle aadressiga on olemas, ...“.

## MÕÕDETUD: TOTP aken

RFC 6238 näide (SHA-1, saladus `12345678901234567890`, T = 59 s, 8 numbrit) annab
`94287082`, nii nagu standardis. Aken on ±1 samm (30 s):

    sama ajaaken          ->  ok, nihe 0
    eelmine ajaaken       ->  ok, nihe -1
    järgmine ajaaken      ->  ok, nihe +1
    ÜLE-eelmine ajaaken   ->  tagasi lükatud
    sama kood teist korda ->  juba kasutatud (valvur hoiab koodi 90 s = kogu akna)

## MÕÕDETUD: avatud suunamine

    /orders/42       ->  ohutu, /login?next=%2Forders%2F42
    https://kuri.ee  ->  EI ole ohutu, /login?next=%2F
    //kuri.ee        ->  EI ole ohutu, kuigi algab kaldkriipsuga
    /\kuri.ee        ->  EI ole ohutu (brauser loeb //kuri.ee)

Kaks kaldkriipsu on absoluutne URL. Kontrollitud brauseri URL-parseriga:
`new URL("//kuri.ee", "https://piletikassa.ee")` ja `new URL("/\\kuri.ee", ...)` annavad
mõlemad `https://kuri.ee/`.

## Klient

Klient EI TEA, kas ta on sisse loginud: küpsis on `HttpOnly` ja JS ei näe teda. Olek
küsitakse serverilt: `GET /api/me`.

## Kustutamine

    sessioonid  ->  ESIMESENA
    isikuandmed ->  kustuta
    ostu summa  ->  JÄÄB, isikuta

| andmed                                        | mis juhtub |
|-----------------------------------------------|------------|
| sessioonid ja värskendusmärgid                | kustutatakse ESIMESENA |
| nimi ja e-post                                | kustutatakse |
| parooliräsi, passkey võtmed, TOTP saladus     | kustutatakse |
| pooleli taastamis- ja sisselogimislingid      | kustutatakse |
| ostud: summa, kuupäev, sündmus                | JÄÄVAD, anonümiseeritud; konto-id jääb isikuta |

Isik ja tehing on eri asjad: raamatupidamine vajab tehingut, aga mitte inimest. Kui oste ei
ole, kustutatakse kasutaja rida tervikuna (`canFullyDelete: true`).

## Kolm selgitust

**Miks vana parool küsitakse alati.** Sessioon tõendab ainult seda, et keegi on selles
brauseris kunagi sisse loginud. Varastatud küpsis või lahti jäetud sülearvuti annaks muidu
võimaluse parool ära vahetada ja omanik jäädavalt välja lukustada. Vana parooli küsimine
nõuab tõendit, mis on ainult omaniku peas.

**Miks TOTP-i aken on rünnakuaken.** Iga lubatud samm on aeg, mil püütud või pealt
vaadatud kood kehtib: ±1 samm tähendab, et igal hetkel kehtib KOLM koodi kuni 90 sekundi
jooksul. Ka arvamine läheb kolm korda lihtsamaks (3 õiget miljonist). Aken on
kompromiss kella nihke ja kasutaja aegluse vastu, mitte lahkus, seepärast on ta väike,
kood on ühekordne ka akna sees ja katsete arv peab olema piiratud.

**Miks sessioonid kustutatakse ESIMESENA.** Kustutamine võtab aega ja võib pooleli jääda.
Kui sessioon elab, saab kasutaja (või varas) samal ajal edasi tegutseda: teha ostu, muuta
e-posti, luua uut isikuandmeid, mida plaan enam ei näe. Sessioonide kustutamine lõpetab
kõik uued kirjutamised igas seadmes kohe ja ülejäänud sammud töötavad paigal seisvate
andmetega.
