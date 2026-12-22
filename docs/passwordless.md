# Ülesanne 4 - paroolideta: link ja passkey

Kood: `security/passwordless.js`, kontroll: `node materials/check-passwordless.js` (26 kontrolli OK).

Võlts-autentija (`materials/fake-authenticator.js`) teeb PÄRIS P-256 võtmepaari ja päris
ECDSA allkirja. Server kontrollib allkirja `crypto.verify`-ga salvestatud AVALIKU võtmega.

## MÕÕDETUD: kuus rünnakut passkey vastu

    RIKUTUD allkiri                 ->  allkiri ei klapi
    püügisait (vale lähtekoht)      ->  lähtekoht
    vale rpId (kuri.ee)             ->  rpId ei klapi
    TEISE SEADME allkiri            ->  allkiri ei klapi
    püütud allkiri uue väljakutsega ->  väljakutse ei klapi
    kloonitud autentija             ->  loendur ei kasvanud

Korras voog:

    registreerimine  ->  ok, salvestati AVALIK võti (PEM "PUBLIC KEY") ja loendur 1
    sisselogimine    ->  ok, allkiri üle authData + SHA-256(clientDataJSON)

Püügisaidi katses oli lähtekoht `https://piletikassa.ee.kuri.ee`. Nimi näeb välja meie oma,
aga brauser kirjutab clientDataJSON-isse päris lähtekoha ja see on allkirja all.

## Maagiline link

    1000 märki       ->  kõik erinevad, igaüks 256 bitti (32 baiti)
    hoidlas          ->  SHA-256 räsi, märki ennast seal ei ole
    sama märk uuesti ->  already used
    vanem link       ->  replaced by a newer link (revokeOld enne uut)
    15 min hiljem    ->  expired

Kolm nõuet: ühekordne, aegub, uus link tühistab vanad. E-kiri jääb postkasti alles ka
pärast klikki, nii et ilma ühekordsuseta oleks iga vana kiri igavene võti. Saatmise vastus
on alati sama („Kui aadress on meil olemas, ...“), et vorm ei ütleks, kas konto on olemas.

## Kolm meetodit, kaks ohtu

| meetod          | meie andmebaas lekib                                          | püügisait |
|-----------------|---------------------------------------------------------------|-----------|
| parool (scrypt) | räsid lekivad; nõrgad paroolid murtakse, sama parool teistel saitidel ohus | kasutaja kirjutab parooli ise võltssaidile: KAOTATUD |
| maagiline link  | lekivad ainult lühiajaliste märkide räsid; räsist linki ei tee | link tuleb päris postkasti; ohtlik, kui kasutaja ta võltssaidile kleebib. Täpselt nii tugev kui e-post |
| passkey         | lekivad avalikud võtmed; nendega ei saa sisse logida          | võti on seotud `rpId`-ga; võltssaidil brauser teda ei paku, allkiri ei klapi |

## Kellele kumb

    tavaline kasutaja, üks seade, e-post sobib  ->  maagiline link
    korraldaja                                  ->  passkey
    administraator                              ->  passkey

Maagiline link on täpselt nii tugev kui e-posti konto. Administraatori konto üle võtmine
annab ligipääsu kõigile andmetele, seega tema konto ei tohi sõltuda kellegi postkastist.

## Miks passkey on püügikindel, aga link ei ole

Parooli ja linki annab edasi kasutaja ise: ta näeb võltssaiti ja usub seda. Passkey puhul
otsustab brauser: ta arvutab `rpId` räsi ja kirjutab lähtekoha allkirjastatud andmetesse.
Seda ei muuda kasutaja ega meie kood. Võltssaidil ei ole võtit, mida pakkuda, ja ka
kaasa toodud allkiri ei klapi, sest väljakutse on igal korral uus.
