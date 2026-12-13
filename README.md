# Islantilaispaita

Selainpohjainen työkalu islantilaisneuleen kaavioiden digitointiin. Käyttöliittymä on suomeksi.

## Käyttö

1. Luo paita ja anna sille nimi.
2. Lataa yksi tai useampi kuva tai ota kuva kameralla.
3. Sovellus etsii kuvasta kaavioruudukot, rivi- ja sarakenumerot sekä kavenninmerkin V, näyttää yhteisen väripaletin ja tallentaa ruudukot selaimeen. Tyhjät ruudut piirretään reunuksina. Muita kirjaimia ruutuihin ei tunnisteta.
4. Valitse paletista väri ja vaihda se. Muutos päivittyy kaikkiin paidan ruudukoihin.
5. Yhdistä paletin värejä: valitse vähintään kaksi väriä ja säilytettävä väri. Kaikki valitut ruudut vaihtuvat samaan väriin.
6. Jos tunnistus meni väärin, maalaa yksittäisiä ruutuja paletin värillä, tyhjennä ruudun väri kokonaan tai lisää tai poista V. Tyhjä ruutu piirtyy reunuksena, ei valkoisena täyttönä.
7. Lisää rivi tai sarake kopioimalla valittu viereinen, tai poista rivi tai sarake. Muokkauksen jälkeen rivit numeroidaan alhaalta 1:stä ylöspäin ja sarakkeet oikealta vasemmalle 1:stä, ilman aukkoja.
8. Sarakkeet näytetään ja tulostetaan aina oikealta vasemmalle: oikeanpuoleisin sarake on 1.
9. Pienennä ruudukko, jotta yhteinen paletti pysyy helpommin näkyvissä. Otsikko ja painikkeet jäävät näkyviin, ja ruudukon voi laajentaa takaisin. Pienennys tallentuu paidan mukana.
10. Lataa paidan ruudukot PDF:nä tulostusta varten. Jokainen ruudukko on omalla sivullaan väreineen, tyhjine ruutuineen, merkkeineen ja numerointeineen.

Alkuperäisiä valokuvia ei tallenneta. Tiedot säilyvät `localStorage`-tallennuksessa. Pienennys ja numerointi kuuluvat samaan tallennukseen.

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
