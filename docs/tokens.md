# Ülesanne 3 - JWT ja väline autentimine

Kood: `security/tokens.js`, kontroll: `node materials/check-tokens.js` (36 kontrolli OK).

Kontrolli järjekord: kuju → algoritm (MEIE koodist, mitte päisest) → allkiri
(`timingSafeEqual`) → väljastaja → aegumine.

## MÕÕDETUD: kolm rünnakut

    alg: none, allkiri visatud ära  ->  ALGORITM ei klapi
    roll muudetud adminiks          ->  ALLKIRI ei klapi
    vale saladus                    ->  ALLKIRI ei klapi

Lisaks proovitud:

    alg: none, vana allkiri alles   ->  ALGORITM ei klapi
    alg: HS512, vana allkiri        ->  ALGORITM ei klapi
    teine väljastaja (iss: kuri)    ->  väljastaja ei klapi
    kell = exp                      ->  aegunud
    korras märk                     ->  ok

Keha ei ole krüpteeritud. Korras märgi keskmine osa on base64url ja igaüks loeb ta läbi:

    {"sub":"k1","role":"user","iss":"piletikassa","iat":...,"exp":...,"jti":"..."}

## MÕÕDETUD: tühistamine

    märk tühistatud nimekirjas  ->  allkirja järgi ON VEEL kehtiv (verifyToken: ok)
    sama jti nimekirjast        ->  tühistatud
    pärast exp-i cleanup()      ->  1 eemaldatud, nimekiri tühi

Tühistatud märk jääb allkirja järgi kehtivaks, sest allkiri ei tea nimekirjast midagi.
Tühistamine on SERVERI omadus: igal päringul tuleb nimekirja vaadata. Nimekiri hoiab ainult
`jti`-d kuni märgi `exp`-ini, pärast seda on märk niikuinii surnud ja rida võib kaduda.

## Värskendusmärk on ÜHEKORDNE

    esimene kasutus        ->  ok, uus märk, sama ahel
    SAMA märk teist korda  ->  VARGUS: kogu ahel tühistatakse
    ja siis ka uus märk    ->  ei tööta ("ahel tühistatud")

Server ei tea, kumb kahest kasutajast on varas, seega tapab ta mõlemad: õige kasutaja
logib uuesti sisse, varas jääb ilma.

## PKCE

    õige verifier  ->  klapib (S256: base64url(SHA-256(verifier)) == challenge)
    vale verifier  ->  EI KLAPI, lekkinud kood on kasutu

`state` ja verifier on mõlemad 32 juhuslikku baiti (43 märki base64url).

## Väline sisselogimine (OIDC, mitte OAuth)

1. Suuna kasutaja pakkuja juurde: `response_type=code`, `scope=openid email`, `state` ja PKCE challenge.
2. Kasutaja logib sisse pakkuja lehel: parool ei puutu meie serverit.
3. Pakkuja suunab tagasi meie callback-aadressile koodi ja `state`-iga.
4. Kontrolli, et tagasi tulnud `state` on sama, mis enne suunamist salvestatud.
5. Vaheta kood serveris märkide vastu: kood, PKCE verifier ja kliendi saladus.
6. Kontrolli ID-märki: allkiri pakkuja võtmega, `iss`, `aud`, `exp` ja `nonce`.
7. Leia kasutaja `sub` järgi ja loo MEIE oma sessioon; pakkuja märke ei hoita.

OAuth annab ligipääsumärgi API jaoks („tohib lugeda kalendrit“), mitte vastust küsimusele
„kes see on“. Sisselogimiseks on OIDC-i ID-märk, mis on adresseeritud meile (`aud`).

## Sessioon versus märk

| omadus                  | sessioon (Ülesanne 2)                     | märk (JWT)                                   |
|-------------------------|-------------------------------------------|----------------------------------------------|
| kus olek elab           | serveri hoidlas, kliendil ainult id       | kliendi käes, märk ise on olek               |
| väljalogimine           | üks rida kustutada, kehtib kohe           | ei saa enne `exp`-i ilma tühistusnimekirjata |
| kontroll päringul       | hoidla lugemine                           | HMAC arvutus, hoidlat ei ole vaja            |
| sisu nähtavus           | id on läbipaistmatu, 43 märki             | keha loeb igaüks, mõõdetud märk 221 märki    |
| rolli muutus            | järgmine päring näeb uut rolli            | vana roll elab märgis kuni `exp`-ini         |
| mitu serverit           | vajavad ühist hoidlat                     | piisab ühisest saladusest                    |

## Kolm selgitust

**Miks lühike aegumine ei lahenda tühistamist.** 15-minutiline märk kehtib pärast
väljalogimist, parooli vahetust või konto sulgemist veel kuni 15 minutit. Lühem aegumine
ainult kitsendab akent, aga ei sulge seda. Mida lühem on ligipääsumärk, seda tihedamini
läheb käiku värskendusmärk, ja see peab olema tühistatav. Nii on tühistamiseks ikka vaja
olekut serveris.

**Miks ilma PKCE-ta on `state` kohustuslik (login CSRF).** Ründaja alustab sisselogimist
oma kontoga ja saab pakkujalt koodi, aga ei vaheta seda. Siis saadab ta ohvrile lingi meie
callback-aadressile ründaja koodiga. Ohvri brauser logitakse sisse RÜNDAJA kontole ja
ohver salvestab sinna oma andmed (kaardi, piletid). `state` on juhuslik väärtus, mis enne
suunamist pannakse selle brauseri sessiooni. Võõra voo `state` ei klapi ja callback lükkab
koodi tagasi. PKCE seob koodi samamoodi brauseriga, mis voo alustas. Kui PKCE-d ei ole,
on `state` ainus kaitse.

**Miks PKCE ei ole ainult mobiilile.** PKCE tehti algul mobiilirakendustele, kus kliendi
saladust ei saa hoida. Veebis lekib kood samuti: brauseri ajalugu, `Referer`, logid,
puhverserverid, avatud suunamine, brauserilaiendus. Kliendi saladus ei aita, kui ründaja
süstib varastatud koodi meie enda callback-aadressile, sest vahetuse teeb siis meie server
oma saladusega. PKCE nõuab verifier-it, mis on ainult voo alustaja käes, seega on lekkinud
kood kasutu. Seepärast soovitab OAuth 2.0 turvasoovitus (RFC 9700) PKCE-d kõigile
klientidele.
