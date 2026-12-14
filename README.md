# Islantilaispaita

Selainpohjainen työkalu islantilaisneuleen kaavioiden digitointiin. Käyttöliittymä on suomeksi.

## Käyttö

1. Luo paita ja anna sille nimi.
2. Lataa yksi tai useampi kuva, ota kuva kameralla, tai luo tyhjä 5×5 kuvio painikkeella Uusi kuvio. Tyhjän kuvion kaikki ruudut ovat aukkoja ilman reunoja. Rivit numeroidaan alhaalta 1:stä ja sarakkeet oikealta vasemmalle. Maalaa värit, lisää V-merkkejä ja muuta kokoa olemassa olevilla työkaluilla.
3. Sovellus etsii kuvasta kaavioruudukot, rivi- ja sarakenumerot sekä kavenninmerkin V, näyttää yhteisen väripaletin ja tallentaa ruudukot selaimeen. Tyhjät ruudut näkyvät aukkoina ilman täyttöä ja ilman ruudun reunoja. Muita kirjaimia ruutuihin ei tunnisteta.
4. Valitse paletista väri ja vaihda se. Muutos päivittyy kaikkiin paidan ruudukoihin. Valitse myös paidan pääväri paletista tai vapaalla värivalitsimella. Pääväri täyttää kuviottomat paidan osat ja kuvionauhan tyhjät ruudut. Jos pääväriä ei ole valittu, käytetään paletin vaaleinta väriä tai neutraalia lankaväriä.
5. Yhdistä paletin värejä: valitse vähintään kaksi väriä ja säilytettävä väri. Kaikki valitut ruudut vaihtuvat samaan väriin.
6. Jos tunnistus meni väärin tai kuvio aloitettiin tyhjänä, maalaa yksittäisiä ruutuja paletin tai maalausvärin värillä, tyhjennä ruutu kokonaan tai lisää tai poista V. Tyhjennetty ruutu katoaa: ei täyttöä eikä ruudun reunoja. Viereiset värilliset ruudut pitävät omat reunansa.
7. Lisää rivi tai sarake kopioimalla valittu viereinen, tai poista rivi tai sarake. Muokkauksen jälkeen rivit numeroidaan alhaalta 1:stä ylöspäin ja sarakkeet oikealta vasemmalle 1:stä, ilman aukkoja.
8. Sarakkeet näytetään ja tulostetaan aina oikealta vasemmalle: oikeanpuoleisin sarake on 1.
9. Pienennä ruudukko, jotta yhteinen paletti pysyy helpommin näkyvissä. Otsikko ja painikkeet jäävät näkyviin, ja ruudukon voi laajentaa takaisin. Pienennys tallentuu paidan mukana.
10. Anna ruutujen määrä paidan ympäri. Oletus on 240. Luku määrää, kuinka leveänä ja kuinka monta kertaa kuvio kiertää paidan kuvassa.
11. Valitse jokaiselle kohdalle radiopainikkeilla yksi ruudukko: kaulus, rinta, maha, helma ja hihan suu. Esimerkiksi kaulukseen voi tulla Kuvio 2 ja rintaan Kuvio 1. Valinta Ei kuviota jättää kohdan ilman kuviota. Saman ruudukon voi valita useaan kohtaan. Paidan kuva piirtyy pitkillä hihoilla, kaavion suuntaisesti, nykyisillä väreillä, päävärillä ja ruudukoilla. Valinnat, pääväri ja ympärysmitta tallentuvat paidan mukana.
12. Lataa PDF tulostusta varten. Ensimmäisellä sivulla on paidan kuva. Sen jälkeen jokainen ruudukko on omalla sivullaan väreineen, aukkokohtineen, merkkeineen ja numerointeineen.

Alkuperäisiä valokuvia ei tallenneta. Tiedot säilyvät `localStorage`-tallennuksessa. Pienennys, numerointi, kuvion paikat, pääväri ja ympärysmitta kuuluvat samaan tallennukseen.

HEIC-kuvat eivät aukea kaikissa selaimissa. Käytä silloin JPG- tai PNG-kuvaa.

## Kehitys

```bash
npm install
npm run dev
```

Tuotantoversio:

```bash
npm run build
npm run preview
```

## GitHub Pages

Sivusto julkaistaan osoitteeseen https://mikkolindfors.github.io/islantilaispaita/

Build on staattinen. Oletus-`base` on `./`, joten sivusto toimii myös alihakemistossa.

GitHub Actions -julkaisu (`main`) rakentaa sovelluksen Pages-polulla:

```bash
VITE_BASE=/islantilaispaita/ npm run build
```

Julkaise `dist`-kansio. Reititys käyttää hash-osoitteita (`#/paita/...`), joten palvelimen uudelleenohjausta ei tarvita.
