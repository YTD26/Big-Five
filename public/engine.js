/**
 * Big Five (RamonsRaadsels) — spelregels.
 *
 * Puntentelling volgt de regeltekst (uitlegboek p.7) en het uitgewerkte
 * voorbeeld (p.9–13), net als de originele browserversie: een volle rij mét
 * de Big Five levert 3 punten op voor wie de laatste kaart legde; een volle
 * rij zonder Big Five levert 2 punten op voor de tegenstander.
 * De kaartafbeeldingen (p.14–15) noemen geen puntenaantal. Het woord "twee"
 * daar gaat over twee gele kaarten (Zebra) of twee kaarten teruggeven (Aasgier).
 *
 * De Aasgier steelt 2 ongeziene kaarten en geeft er precies 2 terug
 * (uitlegboek p.5 en de browserversie). Dat mogen de gestolen kaarten zijn.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.BigFive = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const ANIMALS = ['BUFFEL', 'OLIFANT', 'LUIPAARD', 'LEEUW', 'NEUSHOORN'];
    const SPECIALS = ['KAMELEON', 'KROKODIL', 'GIRAFFE', 'BIG_FIVE_SPOTTER', 'IJSBEER', 'ZEBRA', 'AASGIER'];
    const COMBOS = [
        ['LUIPAARD', 'BUFFEL'],
        ['BUFFEL', 'NEUSHOORN'],
        ['OLIFANT', 'NEUSHOORN'],
        ['LEEUW', 'LUIPAARD'],
        ['LEEUW', 'OLIFANT']
    ];
    const NAMES = {
        BUFFEL: 'Buffel',
        OLIFANT: 'Olifant',
        LUIPAARD: 'Luipaard',
        LEEUW: 'Leeuw',
        NEUSHOORN: 'Neushoorn',
        KAMELEON: 'Kameleon',
        KROKODIL: 'Krokodil',
        GIRAFFE: 'Giraffe',
        BIG_FIVE_SPOTTER: 'Big Five Spotter',
        IJSBEER: 'IJsbeer',
        ZEBRA: 'Zebra',
        AASGIER: 'Aasgier'
    };
    const WIN_SCORE = 10;
    const HAND_SIZE = 8;
    const SPOTTER_MS = 10000;

    function createDeck() {
        const deck = [];
        ANIMALS.forEach((animal) => {
            for (let i = 0; i < 7; i++) {
                deck.push(card({
                    id: `bf-${animal}-${i}`,
                    type: 'bigfive',
                    color: 'yellow',
                    animal
                }));
            }
        });
        COMBOS.forEach((animals, i) => {
            deck.push(card({
                id: `combo-${i}`,
                type: 'combination',
                color: 'yellow',
                animals: animals.slice()
            }));
        });
        SPECIALS.forEach((special) => {
            for (let i = 0; i < 2; i++) {
                deck.push(card({
                    id: `sp-${special}-${i}`,
                    type: 'special',
                    color: 'blue',
                    special
                }));
            }
        });
        return deck;
    }

    function card(partial) {
        return {
            id: partial.id,
            type: partial.type,
            color: partial.color,
            animal: partial.animal || null,
            animals: partial.animals ? partial.animals.slice() : null,
            special: partial.special || null,
            faceDown: false,
            placedBy: null
        };
    }

    function cloneCard(source) {
        return card(source);
    }

    function shuffle(list, rng) {
        const copy = list.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const swap = copy[i];
            copy[i] = copy[j];
            copy[j] = swap;
        }
        return copy;
    }

    function freshTurn() {
        return {
            areaId: null,
            bluesPlayed: 0,
            yellowsPlayed: 0,
            crocsPlayed: 0,
            zebrasPlayed: 0
        };
    }

    function createGame(options) {
        const opts = options || {};
        const names = (opts.names || ['Speler 1', 'Speler 2']).slice(0, 2);
        while (names.length < 2) names.push('Speler ' + (names.length + 1));
        const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
        const now = opts.now || Date.now();

        let hands;
        let drawPile;
        let discard;
        if (opts.hands) {
            hands = opts.hands.map((hand) => (hand || []).map(cloneCard));
            drawPile = (opts.deck || []).map(cloneCard);
            discard = (opts.discard || []).map(cloneCard);
        } else {
            const cards = opts.deck ? opts.deck.map(cloneCard) : shuffle(createDeck(), rng);
            hands = [cards.splice(0, HAND_SIZE), cards.splice(0, HAND_SIZE)];
            drawPile = cards;
            discard = [];
        }

        const state = {
            players: names.map((name, id) => ({
                id,
                name: String(name || ('Speler ' + (id + 1))).slice(0, 24),
                hand: hands[id] || [],
                score: 0
            })),
            areas: [0, 1, 2].map((id) => ({ id, row: [], blues: [] })),
            drawPile,
            discard,
            currentPlayer: opts.currentPlayer || 0,
            phase: 'play',
            turn: freshTurn(),
            winner: null,
            log: [],
            rng,
            spotterUntil: 0,
            spotterArea: null,
            scoring: null,
            aasgierReturnCount: 0
        };

        if (!opts.skipStartEffects) beginTurn(state, now);
        return state;
    }

    function log(state, message) {
        state.log.unshift(message);
        if (state.log.length > 24) state.log.length = 24;
    }

    function other(playerId) {
        return playerId === 0 ? 1 : 0;
    }

    function player(state, playerId) {
        return state.players[playerId];
    }

    function areaById(state, areaId) {
        return state.areas.find((area) => area.id === areaId) || null;
    }

    function isYellow(card) {
        return card && card.color === 'yellow';
    }

    function isBlue(card) {
        return card && card.color === 'blue';
    }

    function handHasYellow(hand) {
        return hand.some(isYellow);
    }

    function rowLimit(area) {
        return area.blues.some((card) => card.special === 'GIRAFFE') ? 7 : 5;
    }

    function yellowMax(turn) {
        if (turn.crocsPlayed >= 2) return 1;
        if (turn.zebrasPlayed >= 2) return 3;
        if (turn.zebrasPlayed >= 1) return 2;
        return 1;
    }

    function animalCounts(row) {
        const counts = { BUFFEL: 0, OLIFANT: 0, LUIPAARD: 0, LEEUW: 0, NEUSHOORN: 0 };
        row.forEach((played) => {
            const list = played.type === 'combination'
                ? played.animals
                : (played.type === 'bigfive' ? [played.animal] : []);
            (list || []).forEach((animal) => {
                if (counts[animal] != null) counts[animal] += 1;
            });
        });
        return counts;
    }

    /**
     * Een kameleon kopieert een dubbele soort naar een ontbrekende soort.
     * Twee kameleons kopiëren twee soorten, dus dan volstaan 3 soorten —
     * mits er genoeg dubbele exemplaren liggen om te kopiëren.
     * Op een volle rij (5 of 7 kaarten) valt dit samen met
     * "aantal soorten >= 5 - aantal kameleons".
     */
    function isRowComplete(area) {
        const counts = animalCounts(area.row);
        const present = ANIMALS.filter((animal) => counts[animal] > 0).length;
        const extras = ANIMALS.reduce((sum, animal) => sum + Math.max(0, counts[animal] - 1), 0);
        const chameleons = area.blues.filter((card) => card.special === 'KAMELEON').length;
        const missing = ANIMALS.length - present;
        const filled = Math.min(chameleons, extras, missing);
        return missing - filled <= 0;
    }

    function rowSummary(area) {
        const counts = animalCounts(area.row);
        const parts = ANIMALS
            .filter((animal) => counts[animal] > 0)
            .map((animal) => counts[animal] > 1 ? (counts[animal] + '× ' + NAMES[animal]) : NAMES[animal]);
        const chameleons = area.blues.filter((card) => card.special === 'KAMELEON').length;
        let text = parts.join(', ') || 'geen dieren';
        if (chameleons === 1) {
            text += '. De kameleon kopieert een dubbele soort naar de ontbrekende soort';
        } else if (chameleons >= 2) {
            text += '. De kameleons kopiëren twee soorten, dus 3 soorten kunnen volstaan';
        }
        return text;
    }

    function cardLabel(played) {
        if (!played) return 'kaart';
        if (played.type === 'bigfive') return NAMES[played.animal] || 'dier';
        if (played.type === 'combination') {
            return (played.animals || []).map((animal) => NAMES[animal] || animal).join(' / ');
        }
        return NAMES[played.special] || 'speciale kaart';
    }

    function drawOne(state, playerId) {
        if (state.drawPile.length === 0) {
            if (state.discard.length === 0) return false;
            state.drawPile = shuffle(state.discard, state.rng);
            state.discard = [];
            log(state, 'De trekstapel is op. De aflegstapel wordt geschud en is de nieuwe trekstapel.');
        }
        const drawn = state.drawPile.shift();
        if (!drawn) return false;
        player(state, playerId).hand.push(drawn);
        return true;
    }

    function refill(state, playerId) {
        const hand = player(state, playerId).hand;
        while (hand.length < HAND_SIZE) {
            if (!drawOne(state, playerId)) break;
        }
    }

    function discardCard(state, played) {
        played.faceDown = false;
        played.placedBy = null;
        state.discard.push(played);
    }

    function resolveEightBlue(state) {
        const current = player(state, state.currentPlayer);
        let guard = 0;
        while (
            current.hand.length === HAND_SIZE &&
            current.hand.every(isBlue) &&
            guard < 6
        ) {
            const dumped = current.hand.splice(0, current.hand.length);
            dumped.forEach((played) => discardCard(state, played));
            refill(state, state.currentPlayer);
            log(state, current.name + ' heeft 8 blauwe kaarten, legt ze open af en trekt nieuwe kaarten.');
            guard += 1;
        }
    }

    function beginTurn(state) {
        if (state.winner != null) return;
        refill(state, state.currentPlayer);
        resolveEightBlue(state);
    }

    function finishTurn(state) {
        const finished = state.currentPlayer;
        refill(state, finished);
        state.currentPlayer = other(finished);
        state.turn = freshTurn();
        state.phase = 'play';
        state.spotterArea = null;
        state.spotterUntil = 0;
        state.scoring = null;
        state.aasgierReturnCount = 0;
        beginTurn(state);
    }

    function award(state, receiverId, points) {
        const who = player(state, receiverId);
        who.score = Math.min(WIN_SCORE, who.score + points);
        if (who.score >= WIN_SCORE) state.winner = receiverId;
    }

    function beginScoring(state, area) {
        const success = isRowComplete(area);
        const receiverId = success ? state.currentPlayer : other(state.currentPlayer);
        const points = success ? 3 : 2;
        award(state, receiverId, points);
        state.phase = 'scoring';
        state.scoring = {
            areaId: area.id,
            success,
            points,
            receiverId,
            summary: rowSummary(area)
        };
        const who = player(state, receiverId);
        if (success) {
            log(state, 'Big Five compleet op speelvlak ' + (area.id + 1) + '. ' + who.name + ' krijgt 3 punten. ' + state.scoring.summary + '.');
        } else {
            log(state, 'Geen volledige Big Five op speelvlak ' + (area.id + 1) + '. ' + who.name + ' krijgt 2 punten. ' + state.scoring.summary + '.');
        }
        if (state.winner != null) {
            log(state, player(state, state.winner).name + ' bereikt 10 punten en wint de safari.');
        }
    }

    function clearScoredArea(state) {
        const scoring = state.scoring;
        if (!scoring) return;
        const area = areaById(state, scoring.areaId);
        if (!area) return;
        area.row.splice(0).forEach((played) => discardCard(state, played));
        area.blues.splice(0).forEach((played) => discardCard(state, played));
    }

    function fail(message) {
        return { ok: false, error: message };
    }

    function ok() {
        return { ok: true };
    }

    function tick(state, now) {
        if (state.phase === 'spotter' && now >= state.spotterUntil) {
            state.phase = 'play';
            state.spotterArea = null;
            state.spotterUntil = 0;
            log(state, 'De kaarten van de Big Five Spotter liggen weer gedekt terug.');
            return true;
        }
        return false;
    }

    function applyAction(state, playerId, action, now) {
        const at = now == null ? Date.now() : now;
        tick(state, at);
        if (!action || typeof action.type !== 'string') return fail('Ongeldige actie');
        if (state.phase === 'gameover' || (state.winner != null && state.phase !== 'scoring')) {
            return fail('Het spel is afgelopen');
        }
        if (playerId !== state.currentPlayer) return fail('Het is niet jouw beurt');

        if (action.type === 'play-card') return playCard(state, playerId, action, at);
        if (action.type === 'end-turn') return endTurn(state, playerId);
        if (action.type === 'aasgier-steal') return aasgierSteal(state, playerId, action.indices);
        if (action.type === 'aasgier-return') return aasgierReturn(state, playerId, action.cardIds);
        if (action.type === 'ijsbeer-discard') return ijsbeerDiscard(state, playerId, action.cardIds);
        if (action.type === 'spotter-done') return spotterDone(state, playerId);
        if (action.type === 'scoring-done') return scoringDone(state, playerId);
        return fail('Onbekende actie');
    }

    function playCard(state, playerId, action, now) {
        if (state.phase !== 'play') return fail('Rond eerst de speciale kaart af');
        const area = areaById(state, action.areaId);
        if (!area) return fail('Kies een speelvlak');
        const hand = player(state, playerId).hand;
        const index = hand.findIndex((played) => played.id === action.cardId);
        if (index < 0) return fail('Die kaart zit niet in je hand');
        const played = hand[index];
        if (isBlue(played)) return playBlue(state, playerId, hand, index, played, area, now);
        if (isYellow(played)) return playYellow(state, playerId, hand, index, played, area);
        return fail('Deze kaart kan niet gespeeld worden');
    }

    function lockArea(state, area) {
        if (state.turn.areaId == null) {
            state.turn.areaId = area.id;
            return true;
        }
        if (state.turn.areaId !== area.id) return false;
        return true;
    }

    function playBlue(state, playerId, hand, index, played, area, now) {
        if (state.turn.yellowsPlayed > 0) {
            return fail('Blauwe kaarten leg je vóór de gele kaart');
        }
        if (state.turn.bluesPlayed >= 2) {
            return fail('Je mag maximaal 2 blauwe kaarten per beurt leggen');
        }
        if (area.blues.length >= 2) {
            return fail('Op dit speelvlak liggen al 2 speciale kaarten');
        }
        if (!lockArea(state, area)) {
            return fail('Je mag deze beurt maar één speelvlak gebruiken');
        }

        hand.splice(index, 1);
        area.blues.push(played);
        state.turn.bluesPlayed += 1;
        const who = player(state, playerId);

        if (played.special === 'ZEBRA') state.turn.zebrasPlayed += 1;
        if (played.special === 'KROKODIL') state.turn.crocsPlayed += 1;

        log(state, who.name + ' legt ' + cardLabel(played) + ' bij speelvlak ' + (area.id + 1) + '.');

        if (played.special === 'AASGIER') {
            const opponent = player(state, other(playerId));
            if (opponent.hand.length === 0) {
                log(state, 'De tegenstander heeft geen kaarten om te stelen.');
            } else {
                state.phase = 'aasgier-steal';
            }
            return ok();
        }
        if (played.special === 'IJSBEER') {
            state.phase = 'ijsbeer';
            return ok();
        }
        if (played.special === 'BIG_FIVE_SPOTTER') {
            state.phase = 'spotter';
            state.spotterArea = area.id;
            state.spotterUntil = now + SPOTTER_MS;
            log(state, who.name + ' bekijkt de rij ongeveer 10 seconden en legt de kaarten daarna weer gedekt terug.');
            return ok();
        }
        return ok();
    }

    function playYellow(state, playerId, hand, index, played, area) {
        const max = yellowMax(state.turn);
        if (state.turn.yellowsPlayed >= max) {
            return fail('Je mag deze beurt geen extra gele kaart meer leggen');
        }
        if (area.row.length >= rowLimit(area)) return fail('Deze rij is al vol');
        if (!lockArea(state, area)) {
            return fail('Je mag deze beurt maar één speelvlak gebruiken');
        }

        hand.splice(index, 1);
        if (state.turn.crocsPlayed > 0) {
            played.faceDown = true;
            played.placedBy = playerId;
        }
        area.row.push(played);
        state.turn.yellowsPlayed += 1;

        const who = player(state, playerId);
        if (played.faceDown) {
            log(state, who.name + ' legt een gele kaart gedekt op speelvlak ' + (area.id + 1) + '.');
        } else {
            log(state, who.name + ' legt ' + cardLabel(played) + ' op positie ' + area.row.length + ' van speelvlak ' + (area.id + 1) + '.');
        }

        if (area.row.length >= rowLimit(area)) {
            beginScoring(state, area);
            return ok();
        }
        if (state.turn.yellowsPlayed >= max) finishTurn(state);
        return ok();
    }

    function endTurn(state, playerId) {
        if (state.phase !== 'play') return fail('Rond eerst de speciale kaart af');
        if (state.turn.yellowsPlayed < 1) {
            if (handHasYellow(player(state, playerId).hand)) {
                return fail('Je moet een gele kaart spelen');
            }
        }
        finishTurn(state);
        return ok();
    }

    function aasgierSteal(state, playerId, indices) {
        if (state.phase !== 'aasgier-steal') return fail('Er is geen aasgier om te gebruiken');
        const opponent = player(state, other(playerId));
        const needed = Math.min(2, opponent.hand.length);
        if (!Array.isArray(indices) || indices.length !== needed) {
            return fail('Kies ' + needed + ' kaarten uit de hand van je tegenstander');
        }
        if (new Set(indices).size !== indices.length) return fail('Kies verschillende kaarten');
        const sorted = indices.slice().sort((a, b) => b - a);
        for (let i = 0; i < sorted.length; i++) {
            if (!Number.isInteger(sorted[i]) || sorted[i] < 0 || sorted[i] >= opponent.hand.length) {
                return fail('Die kaart kun je niet kiezen');
            }
        }
        const stolen = [];
        sorted.forEach((index) => stolen.push(opponent.hand.splice(index, 1)[0]));
        stolen.reverse();
        player(state, playerId).hand.push.apply(player(state, playerId).hand, stolen);
        state.aasgierReturnCount = stolen.length;
        state.phase = stolen.length === 0 ? 'play' : 'aasgier-return';
        log(state, player(state, playerId).name + ' pakt ' + stolen.length + ' ongeziene kaarten met de aasgier.');
        return ok();
    }

    function aasgierReturn(state, playerId, cardIds) {
        if (state.phase !== 'aasgier-return') return fail('Je hoeft nu geen kaarten terug te geven');
        const needed = state.aasgierReturnCount;
        if (!Array.isArray(cardIds) || cardIds.length !== needed) {
            return fail('Geef precies ' + needed + ' kaarten terug');
        }
        if (new Set(cardIds).size !== cardIds.length) return fail('Kies verschillende kaarten');
        const hand = player(state, playerId).hand;
        const returning = [];
        for (let i = 0; i < cardIds.length; i++) {
            const index = hand.findIndex((played) => played.id === cardIds[i]);
            if (index < 0) return fail('Die kaart zit niet in je hand');
            returning.push(hand[index]);
        }
        returning.forEach((played) => {
            hand.splice(hand.indexOf(played), 1);
        });
        const opponent = player(state, other(playerId));
        returning.forEach((played) => opponent.hand.push(played));
        state.aasgierReturnCount = 0;
        state.phase = 'play';
        log(state, player(state, playerId).name + ' geeft ' + needed + ' kaarten terug.');
        return ok();
    }

    function ijsbeerDiscard(state, playerId, cardIds) {
        if (state.phase !== 'ijsbeer') return fail('Er is geen ijsbeer om te gebruiken');
        const ids = Array.isArray(cardIds) ? cardIds : [];
        if (new Set(ids).size !== ids.length) return fail('Kies elke kaart maar één keer');
        const hand = player(state, playerId).hand;
        const dumped = [];
        for (let i = 0; i < ids.length; i++) {
            const index = hand.findIndex((played) => played.id === ids[i]);
            if (index < 0) return fail('Die kaart zit niet in je hand');
            dumped.push(hand[index]);
        }
        dumped.forEach((played) => hand.splice(hand.indexOf(played), 1));
        dumped.forEach((played) => discardCard(state, played));
        let drawn = 0;
        for (let i = 0; i < dumped.length; i++) {
            if (drawOne(state, playerId)) drawn += 1;
        }
        state.phase = 'play';
        const names = dumped.map(cardLabel);
        const shown = names.length ? names.join(', ') : 'geen kaarten';
        log(state, player(state, playerId).name + ' legt met de ijsbeer open af: ' + shown + ', en trekt ' + drawn + ' nieuwe.');
        return ok();
    }

    function spotterDone(state, playerId) {
        if (state.phase !== 'spotter') return fail('Er is geen spotter actief');
        if (playerId !== state.currentPlayer) return fail('Het is niet jouw beurt');
        state.phase = 'play';
        state.spotterArea = null;
        state.spotterUntil = 0;
        log(state, 'De kaarten liggen weer gedekt terug. Opnieuw kijken kan alleen met een tweede spotter.');
        return ok();
    }

    function scoringDone(state) {
        if (state.phase !== 'scoring') return fail('Er is geen rij om af te ronden');
        clearScoredArea(state);
        log(state, 'De kaarten van het voltooide speelvlak gaan open naar de aflegstapel.');
        if (state.winner != null) {
            state.phase = 'gameover';
            state.turn = freshTurn();
            return ok();
        }
        finishTurn(state);
        return ok();
    }

    function exportCard(played) {
        return {
            id: played.id,
            type: played.type,
            color: played.color,
            animal: played.animal,
            animals: played.animals ? played.animals.slice() : null,
            special: played.special,
            faceDown: !!played.faceDown,
            label: cardLabel(played)
        };
    }

    function coveredCard(areaId, index) {
        return {
            id: 'covered-' + areaId + '-' + index,
            hidden: true,
            type: 'back',
            color: null,
            animal: null,
            animals: null,
            special: null,
            faceDown: true,
            label: 'Gedekte kaart'
        };
    }

    function presentTop(played, area, viewerId, reveal) {
        const index = area.row.length - 1;
        if (!reveal && played.faceDown && played.placedBy !== viewerId) {
            return coveredCard(area.id, index);
        }
        const shown = exportCard(played);
        shown.faceDown = !!played.faceDown;
        return shown;
    }

    function presentArea(area, state, viewerId, now) {
        const scoringReveal = state.phase === 'scoring' && state.scoring && state.scoring.areaId === area.id;
        const spotterReveal = state.phase === 'spotter'
            && state.spotterArea === area.id
            && viewerId === state.currentPlayer
            && now < state.spotterUntil;
        const reveal = scoringReveal || spotterReveal;
        const top = area.row.length ? area.row[area.row.length - 1] : null;
        return {
            id: area.id,
            blues: area.blues.map(exportCard),
            limit: rowLimit(area),
            count: area.row.length,
            top: top ? presentTop(top, area, viewerId, reveal) : null,
            row: reveal ? area.row.map((played, index) => {
                const shown = exportCard(played);
                shown.faceDown = !!played.faceDown;
                shown.position = index + 1;
                return shown;
            }) : null
        };
    }

    function canEndTurn(state, playerId) {
        if (state.phase !== 'play' || state.currentPlayer !== playerId) return false;
        if (state.turn.yellowsPlayed >= 1 && state.turn.yellowsPlayed < yellowMax(state.turn)) return true;
        if (state.turn.yellowsPlayed === 0 && !handHasYellow(player(state, playerId).hand)) return true;
        return false;
    }

    function statusText(state, playerId) {
        const current = player(state, state.currentPlayer);
        if (state.phase === 'gameover' && state.winner != null) {
            return player(state, state.winner).name + ' wint de safari met 10 punten.';
        }
        if (state.currentPlayer !== playerId) {
            if (state.phase === 'spotter') return current.name + ' bekijkt de rij met de Big Five Spotter.';
            if (state.phase === 'scoring' && state.scoring) {
                const receiver = player(state, state.scoring.receiverId);
                const headline = state.scoring.success ? 'Big Five compleet. ' : 'Geen volledige Big Five. ';
                return headline + receiver.name + ' krijgt ' + state.scoring.points + ' punten.';
            }
            return current.name + ' is aan de beurt.';
        }
        if (state.phase === 'scoring' && state.scoring) {
            const receiver = player(state, state.scoring.receiverId);
            if (state.scoring.success) {
                return 'Big Five compleet. ' + receiver.name + ' krijgt 3 punten.';
            }
            return 'Geen volledige Big Five. ' + receiver.name + ' krijgt 2 punten.';
        }
        if (state.phase === 'spotter') return 'Bekijk de rij. Leg de kaarten daarna weer exact zo gedekt terug.';
        if (state.phase === 'ijsbeer') return 'Kies hoeveel kaarten je open aflegt. Je trekt er evenveel voor terug.';
        if (state.phase === 'aasgier-steal') return 'Kies 2 gesloten kaarten uit de hand van je tegenstander.';
        if (state.phase === 'aasgier-return') return 'Geef precies 2 kaarten terug. Dat mogen de kaarten zijn die je net pakte.';
        if (state.turn.yellowsPlayed >= 1 && state.turn.yellowsPlayed < yellowMax(state.turn)) {
            const left = yellowMax(state.turn) - state.turn.yellowsPlayed;
            return 'Zebra: je mag nog ' + left + ' gele kaart(en) spelen, of de beurt beëindigen.';
        }
        if (state.turn.yellowsPlayed === 0 && state.turn.bluesPlayed === 0) {
            return 'Kies één speelvlak. Leg eventueel blauwe kaarten en daarna een gele kaart.';
        }
        if (state.turn.yellowsPlayed === 0 && !handHasYellow(player(state, playerId).hand)) {
            return 'Je hebt geen gele kaart. Beëindig de beurt.';
        }
        if (state.turn.yellowsPlayed === 0) {
            const bits = ['Leg nu een gele kaart op speelvlak ' + (state.turn.areaId + 1) + '.'];
            if (state.turn.crocsPlayed >= 2) bits.push('Twee krokodillen: je mag maar één gele kaart leggen.');
            else if (state.turn.crocsPlayed === 1) bits.push('De krokodil legt die kaart gedekt.');
            if (state.turn.zebrasPlayed >= 2) bits.push('Twee zebra\'s: je mag tot 3 gele kaarten leggen.');
            else if (state.turn.zebrasPlayed === 1) bits.push('De zebra laat nog een extra gele kaart toe.');
            return bits.join(' ');
        }
        return 'Jouw beurt.';
    }

    function viewFor(state, viewerId, now) {
        const at = now == null ? Date.now() : now;
        const you = player(state, viewerId);
        const opponentId = other(viewerId);
        const opponentHand = player(state, opponentId).hand;
        const steal = state.phase === 'aasgier-steal' && viewerId === state.currentPlayer;
        return {
            you: viewerId,
            yourTurn: state.currentPlayer === viewerId && state.phase !== 'gameover',
            currentPlayer: state.currentPlayer,
            phase: state.phase,
            winner: state.winner,
            status: statusText(state, viewerId),
            log: state.log.slice(0, 8),
            drawCount: state.drawPile.length,
            discardCount: state.discard.length,
            discardTop: state.discard.length ? exportCard(state.discard[state.discard.length - 1]) : null,
            discard: state.discard.map(exportCard),
            turn: {
                areaId: state.turn.areaId,
                bluesPlayed: state.turn.bluesPlayed,
                yellowsPlayed: state.turn.yellowsPlayed,
                crocsPlayed: state.turn.crocsPlayed,
                zebrasPlayed: state.turn.zebrasPlayed,
                yellowMax: yellowMax(state.turn)
            },
            canEndTurn: canEndTurn(state, viewerId),
            spotter: state.phase === 'spotter' ? {
                areaId: state.spotterArea,
                until: state.spotterUntil,
                secondsLeft: Math.max(0, Math.ceil((state.spotterUntil - at) / 1000))
            } : null,
            scoring: state.scoring ? {
                areaId: state.scoring.areaId,
                success: state.scoring.success,
                points: state.scoring.points,
                receiverId: state.scoring.receiverId,
                receiverName: player(state, state.scoring.receiverId).name,
                summary: state.scoring.summary
            } : null,
            aasgierReturnCount: state.phase === 'aasgier-return' && viewerId === state.currentPlayer
                ? state.aasgierReturnCount
                : 0,
            opponentChoices: steal
                ? opponentHand.map((_, index) => ({ index, hidden: true, label: 'Kaart' }))
                : null,
            players: state.players.map((someone) => ({
                id: someone.id,
                name: someone.name,
                score: someone.score,
                handCount: someone.hand.length,
                isYou: someone.id === viewerId
            })),
            hand: you.hand.map(exportCard),
            areas: state.areas.map((area) => presentArea(area, state, viewerId, at))
        };
    }

    return {
        ANIMALS,
        SPECIALS,
        COMBOS,
        NAMES,
        WIN_SCORE,
        HAND_SIZE,
        SPOTTER_MS,
        createDeck,
        createGame,
        applyAction,
        viewFor,
        tick,
        isRowComplete,
        rowLimit,
        yellowMax,
        cardLabel
    };
});
