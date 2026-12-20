# Norjalaispaita

Selainpohjainen työkalu norjalaisneuleen kaavioiden digitointiin. Käyttöliittymä on suomeksi.

## Käyttö

1. Luo paita otsikon Luo uusi paita alta ja anna sille nimi.
2. Lataa yksi tai useampi kuva, ota kuva kameralla, tai luo tyhjä 5×5 kuvio painikkeella Uusi kuvio. Tyhjän kuvion kaikki ruudut ovat aukkoja ilman reunoja. Rivit numeroidaan alhaalta 1:stä ja sarakkeet oikealta vasemmalle. Maalaa värit, lisää V-merkkejä ja muuta kokoa olemassa olevilla työkaluilla.
3. Sovellus etsii kuvasta kaavioruudukot, rivi- ja sarakenumerot sekä kavenninmerkin V, näyttää yhteisen väripaletin ja tallentaa ruudukot selaimeen. Tyhjät ruudut näkyvät aukkoina ilman täyttöä ja ilman ruudun reunoja. Muita kirjaimia ruutuihin ei tunnisteta.
4. Valitse paletista väri ja vaihda se. Muutos päivittyy kaikkiin paidan ruudukoihin. Lisää palettiin uusi maalausväri värivalitsimella, kun teet omaa kuviota, ja maalaa sillä. Lisätty väri tallentuu paidan mukana, vaikka sillä ei olisi vielä maalattu ruutuja. Valitse paidan pääväri paletista tai päävärin värivalitsimella. Pääväri täyttää kuviottomat paidan osat ja kuvionauhan tyhjät ruudut, ellei Pohjaan ole valittu kuviota. Jos pääväriä ei ole valittu, käytetään paletin vaaleinta väriä tai neutraalia lankaväriä.
5. Yhdistä paletin värejä paletin vierestä: valitse vähintään kaksi väriä ja säilytettävä väri. Kaikki valitut ruudut vaihtuvat samaan väriin.
6. Jos tunnistus meni väärin tai kuvio aloitettiin tyhjänä, maalaa yksittäisiä ruutuja paletin vierestä paletin tai maalausvärin värillä, tyhjennä ruutu kokonaan tai lisää tai poista V. Tyhjennetty ruutu katoaa: ei täyttöä eikä ruudun reunoja. Viereiset värilliset ruudut pitävät omat reunansa.
7. Lisää rivi tai sarake kopioimalla valittu viereinen, tai poista rivi tai sarake. Muokkauksen jälkeen rivit numeroidaan alhaalta 1:stä ylöspäin ja sarakkeet oikealta vasemmalle 1:stä, ilman aukkoja.
8. Sarakkeet näytetään ja tulostetaan aina oikealta vasemmalle: oikeanpuoleisin sarake on 1.
9. Pienennä ruudukko, jotta yhteinen paletti pysyy helpommin näkyvissä. Otsikko ja painikkeet jäävät näkyviin, ja ruudukon voi laajentaa takaisin. Pienennys tallentuu paidan mukana. Nimeä kukin kuvio ruudukon otsikossa. Nimi näkyy paikkavalinnoissa ja tallentuu paidan mukana. Paidalle annetun nimen voi vaihtaa paidan sivulla milloin tahansa.
10. Valitse jokaiselle kohdalle pudotusvalikosta yksi ruudukko: pohja, kaulus, rinta ylä, rinta ala, maha, helma ja hihan suu. Esimerkiksi kaulukseen voi tulla Kuvio 2 ja rinnan yläosaan Kuvio 1. Valinta Ei kuviota jättää kohdan ilman kuviota. Jos Pohjaan ei valita kuviota, käytetään pohjaväriä. Jos Pohjaan valitaan kuvio, se korvaa pohjavärin ja täyttää paidasta kaiken, mikä muuten olisi pohjaväriä, ja muut kohdat piirtyvät sen päälle. Saman ruudukon voi valita useaan kohtaan. Anna kunkin kohdan ruutumäärä samassa laatikossa: pohja, rinta ylä, rinta ala, maha ja helma oletuksena 240, hihan suu 48 ja kaulus 96. Jokainen luku on 20–300. Luku määrää vain kyseisen kohdan vaakaskaalan: kohdan ruudukon sarakemäärä suhteessa ruutumäärään kertoo, kuinka monta kertaa kuvio kiertää. Korkeampi kuvio kasvattaa nauhaa pystysuunnassa, ja alemmat nauhat siirtyvät sen mukaan. Pohjan kuvio toistuu koko paidan yli. Paidan kuva näkyy samassa osiossa. Esikuvassa kaulus, rinta ylä ja rinta ala liittyvät yhdeksi yläkaistaksi niin, että rinta ala on rinnan yläosan alla ja nauhat ovat kiinni toisissaan ilman pääväriraitaa. Maha on alempana lähempänä helmaa. Vanhemmat tallennukset, joissa on yksi rintakuvio, avautuvat niin, että vanha kuvio säilyy kohdassa Rinta ylä ja Rinta ala lisätään uutena kohtana. Vanhemmat tallennukset, joissa Pohjaa ei ole, avautuvat niin, että Pohjassa ei ole kuviota ja pohjaväriä käytetään. Paidan kuva piirtyy pitkillä hihoilla, kaavion suuntaisesti, nykyisillä väreillä, päävärillä ja ruudukoilla. Pienennä paidan kuva, niin koko lohko piilottaa paikkavalinnat ja esikatselun, ja Laajenna palauttaa ne. Valinnat, pääväri, ruutumäärät ja lohkon pienennys tallentuvat paidan mukana.
11. Lataa PDF paidan sivun ylälaidasta painikkeella Lataa PDF, Poista paita -napin vierestä. Ensimmäisellä sivulla on paidan kuva. Sen jälkeen jokainen ruudukko on omalla sivullaan väreineen, aukkokohtineen, merkkeineen ja numerointeineen. PDF sisältää myös paidan rakenteiset tiedot, jotta saman tiedoston voi tuoda toisella laitteella tai toisessa selaimessa.
12. Etusivulla voit tuoda aiemmin ladatun PDF:n uutena paitana. Etusivun paidat näkyvät ruudukkona: nimi, ruudukoiden määrä ja paidan esikatselukuva. Ruutua napauttamalla paita aukeaa.

Alkuperäisiä valokuvia ei tallenneta. Tiedot säilyvät `localStorage`-tallennuksessa. Pienennys, numerointi, kuvion nimet, kuvion paikat, pääväri, ruutumäärät, esikatselun pienennys ja lisätyt palettivärit kuuluvat samaan tallennukseen. Täytetyt ruudut, tyhjät ruudut, V-merkit, nimet ja paletti säilyvät PDF-tuonnissa.

Sivun yläkulmassa näkyvät kävijämäärä ja peukut. Luvut haetaan julkisesta laskuripalvelusta. Sama selain lasketaan kävijäksi kerran. Peukun voi antaa ja perua samassa selaimessa.

HEIC-kuvat eivät aukea kaikissa selaimissa. Käytä silloin JPG- tai PNG-kuvaa.

## Kehitys

```bash
npm install
npm run dev
```

Ruudukon tunnistusta voi ajaa mallikuville selaimessa:

```bash
npm run detect-samples -- /polku/kuviin
```

Komento tulostaa jokaisesta kuvasta löytyneiden ruudukoiden määrän, koot, paletin koot ja V-merkkien määrät. Se tarvitsee Chromen.

Tuotantoversio:

```bash
npm run build
npm run preview
```

## GitHub Pages

Sivusto julkaistaan osoitteeseen https://mikkolindfors.github.io/norjalaispaita/

Build on staattinen. Oletus-`base` on `./`, joten sivusto toimii myös alihakemistossa.

GitHub Actions -julkaisu (`main`) rakentaa sovelluksen Pages-polulla:

```bash
VITE_BASE=/norjalaispaita/ npm run build
```

Julkaise `dist`-kansio. Reititys käyttää hash-osoitteita (`#/paita/...`), joten palvelimen uudelleenohjausta ei tarvita.
