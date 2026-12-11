# Big Five

Online en op één scherm te spelen versie van **Big Five** van RamonsRaadsels.

Twee spelers leggen gele dierkaarten op drie speelvlakken en gebruiken blauwe kaarten (kameleon, krokodil, giraffe, Big Five Spotter, ijsbeer, zebra en aasgier). Aan het begin van je beurt klik je de trekstapel aan tot je 8 kaarten hebt. Een volle rij met de Big Five levert **3 punten** op voor wie de laatste kaart legde. Een volle rij zonder Big Five levert **2 punten** op voor de tegenstander. De eerste op **10 punten** wint de safari.

## Meteen spelen op dit scherm

1. `npm install`
2. `npm start`
3. Open `http://localhost:3000`
4. Kies **Speel op dit scherm**

Geef het apparaat bij elke beurt aan de andere speler. Die ziet alleen de eigen hand en vult aan door op de trekstapel te klikken.

`npm test` controleert het deck, de beurten, de aanvul-fase, de events, de speciale kaarten en de puntentelling.

## Online tegen elkaar

Zelfde server, twee browsers:

1. Speler 1 kiest **Nieuw online spel** en deelt de roomcode.
2. Speler 2 vult naam en code in en kiest **Deelnemen**.

De server onthoudt de handen. Een gedekte krokodilkaart is alleen zichtbaar voor wie haar legde, tot een spotter of de telling.

### Live op internet

Dit is een Node-server met Socket.IO. GitHub Pages kan die verbinding niet draaien.

- **Snelst lokaal of op één scherm:** `npm start`, of na het aanzetten van Pages de statische pagina hieronder.
- **Snelst online met z’n tweeën:** [Render](https://render.com) via `render.yaml`. New → Blueprint → deze repository. De site krijgt een `*.onrender.com`-adres. Healthcheck: `/health`.

## GitHub Pages

De workflow `.github/workflows/pages.yml` publiceert het speelscherm plus de kaarten. Daarop werkt **Speel op dit scherm**. Online spelen blijft de Node-server nodig hebben.

Eenmalig, na de merge naar `main`:

1. GitHub → **Settings** → **Pages**
2. **Build and deployment** → Source: **GitHub Actions**

De pagina staat daarna op `https://<gebruiker>.github.io/Big-Five/`.
