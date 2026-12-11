const test = require('node:test');
const assert = require('node:assert/strict');
const BigFive = require('../public/engine');

function deckMap() {
    return new Map(BigFive.createDeck().map((card) => [card.id, card]));
}

function pick(map, id) {
    const card = map.get(id);
    if (!card) throw new Error('onbekende kaart ' + id);
    map.delete(id);
    return card;
}

function series(animal, count, start) {
    const ids = [];
    for (let i = 0; i < count; i++) ids.push('bf-' + animal + '-' + ((start || 0) + i));
    return ids;
}

function gameFrom(options) {
    const map = deckMap();
    const hands = [
        options.p0.map((id) => pick(map, id)),
        options.p1.map((id) => pick(map, id))
    ];
    const listedDraw = (options.draw || []).map((id) => pick(map, id));
    const discard = (options.discard || []).map((id) => pick(map, id));
    const draw = options.onlyListed ? listedDraw : listedDraw.concat(Array.from(map.values()));
    return BigFive.createGame({
        names: options.names || ['Anna', 'Bram'],
        hands,
        deck: draw,
        discard,
        skipStartEffects: !!options.skipStartEffects,
        rng: () => 0
    });
}

function ready(state, now) {
    const at = now == null ? 5000 : now;
    let guard = 0;
    while ((state.phase === 'refill' || state.phase === 'ijsbeer-draw') && guard < 4) {
        const fill = BigFive.applyAction(state, state.currentPlayer, { type: 'draw-all' }, at);
        assert.equal(fill.ok, true, fill.error || 'aanvullen mislukt');
        guard += 1;
    }
}

function play(state, cardId, areaId, now) {
    ready(state, now);
    return BigFive.applyAction(state, state.currentPlayer, {
        type: 'play-card',
        cardId,
        areaId
    }, now == null ? 5000 : now);
}

function act(state, action, now) {
    return BigFive.applyAction(state, state.currentPlayer, action, now == null ? 5000 : now);
}

function bramYellow(state) {
    assert.equal(state.currentPlayer, 1);
    const card = state.players[1].hand.find((item) => item.color === 'yellow');
    assert.ok(card, 'Bram heeft geen gele kaart');
    const result = play(state, card.id, 1);
    assert.equal(result.ok, true, result.error);
    assert.equal(state.currentPlayer, 0);
    assert.equal(state.scoring, null);
    assert.ok(state.phase === 'play' || state.phase === 'refill');
}

function annaCards(state, ids) {
    ids.forEach((id, index) => {
        assert.equal(state.currentPlayer, 0, id);
        const result = play(state, id, 0);
        assert.equal(result.ok, true, (result.error || '') + ' (' + id + ')');
        if (index < ids.length - 1) bramYellow(state);
    });
}

function bf(animal, index) {
    return {
        id: 'bf-' + animal + '-' + index,
        type: 'bigfive',
        color: 'yellow',
        animal
    };
}

function combo(animals, index) {
    return {
        id: 'combo-' + index,
        type: 'combination',
        color: 'yellow',
        animals
    };
}

function special(name, index) {
    return {
        id: 'sp-' + name + '-' + index,
        type: 'special',
        color: 'blue',
        special: name
    };
}

test('het deck heeft 54 kaarten volgens het uitlegboek', () => {
    const deck = BigFive.createDeck();
    assert.equal(deck.length, 54);
    assert.equal(deck.filter((card) => card.type === 'bigfive').length, 35);
    assert.equal(deck.filter((card) => card.type === 'combination').length, 5);
    assert.equal(deck.filter((card) => card.type === 'special').length, 14);
    BigFive.ANIMALS.forEach((animal) => {
        assert.equal(deck.filter((card) => card.animal === animal).length, 7);
    });
    BigFive.SPECIALS.forEach((name) => {
        assert.equal(deck.filter((card) => card.special === name).length, 2);
    });
    const combos = deck
        .filter((card) => card.type === 'combination')
        .map((card) => card.animals.join('/'))
        .sort();
    assert.deepEqual(combos, [
        'BUFFEL/NEUSHOORN',
        'LEEUW/LUIPAARD',
        'LEEUW/OLIFANT',
        'LUIPAARD/BUFFEL',
        'OLIFANT/NEUSHOORN'
    ]);
    assert.ok(deck.every((card) => card.color === (card.type === 'special' ? 'blue' : 'yellow')));
});

test('wie schudt begint en vult actief aan tot 8 kaarten', () => {
    const state = BigFive.createGame({ names: ['Anna', 'Bram'], rng: () => 0.3 });
    assert.equal(state.currentPlayer, 0);
    assert.equal(state.phase, 'refill');
    assert.equal(state.players[0].hand.length, 0);
    assert.equal(state.players[1].hand.length, 0);
    assert.equal(state.drawPile.length, 54);
    assert.match(BigFive.viewFor(state, 0, 1000).status, /trekstapel/);
    assert.match(BigFive.viewFor(state, 1, 1000).status, /vult aan/);

    const one = BigFive.applyAction(state, 0, { type: 'draw' }, 1000);
    assert.equal(one.ok, true);
    assert.equal(one.events[0].type, 'draw');
    assert.equal(one.events[0].cardId, state.players[0].hand[0].id);
    const hiddenDraw = BigFive.viewFor(state, 1, 1000);
    assert.equal(JSON.stringify(hiddenDraw.events).includes(state.players[0].hand[0].id), false);
    assert.equal(hiddenDraw.events[0].hidden, true);
    assert.equal(BigFive.applyAction(state, 0, { type: 'play-card', cardId: 'nope', areaId: 0 }, 1000).ok, false);

    ready(state, 1000);
    assert.equal(state.phase, 'play');
    assert.equal(state.players[0].hand.length, 8);
    assert.equal(state.players[1].hand.length, 0);
    const hidden = state.drawPile[0].id;
    const view = BigFive.viewFor(state, 0, 1000);
    assert.equal(JSON.stringify(view).includes(hidden), false);
    assert.equal(view.hand.length, 8);
    assert.equal(view.refill, null);
    assert.equal(BigFive.applyAction(state, 0, { type: 'draw' }, 1000).ok, false);
});

test('een beurt blijft op één speelvlak, met maximaal twee blauwe kaarten vóór de gele', () => {
    const state = gameFrom({
        p0: ['sp-ZEBRA-0', 'sp-KAMELEON-0', 'sp-GIRAFFE-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    assert.equal(play(state, 'sp-ZEBRA-0', 0).ok, true);
    assert.equal(play(state, 'bf-LEEUW-0', 1).ok, false);
    assert.match(play(state, 'bf-LEEUW-0', 1).error, /één speelvlak/);
    assert.equal(play(state, 'sp-KAMELEON-0', 0).ok, true);
    const third = play(state, 'sp-GIRAFFE-0', 0);
    assert.equal(third.ok, false);
    assert.match(third.error, /2 blauwe/);
    assert.equal(BigFive.applyAction(state, 1, { type: 'play-card', cardId: 'bf-OLIFANT-1', areaId: 1 }, 1000).ok, false);
    assert.equal(play(state, 'bf-LEEUW-0', 0).ok, true);
    assert.equal(state.currentPlayer, 0);
    assert.match(play(state, 'sp-GIRAFFE-0', 0).error, /vóór de gele/);
    assert.equal(play(state, 'bf-OLIFANT-0', 0).ok, true);
    assert.equal(state.currentPlayer, 1);
    assert.equal(state.areas[0].row.map((card) => card.animal).join(','), 'LEEUW,OLIFANT');
    // Aanvullen wacht tot het begin van Anna's volgende beurt.
    assert.equal(state.players[0].hand.length, 4);
    assert.equal(state.phase, 'play');
});

function endTurn(state) {
    return act(state, { type: 'end-turn' });
}

test('zonder zebra gaat de beurt na één gele kaart weg en vul je later automatisch aan', () => {
    const state = gameFrom({
        p0: ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2', 'bf-BUFFEL-3'],
        p1: series('OLIFANT', 6, 1).concat(['combo-0', 'bf-LUIPAARD-1']),
        draw: ['bf-LEEUW-1']
    });
    assert.equal(play(state, 'bf-LEEUW-0', 2).ok, true);
    assert.equal(state.currentPlayer, 1);
    assert.equal(state.players[0].hand.some((card) => card.id === 'bf-LEEUW-1'), false);
    assert.equal(state.players[0].hand.length, 7);
    const view = BigFive.viewFor(state, 1, 1000);
    assert.equal(view.areas[2].top.label, 'Leeuw');
    assert.equal(view.areas[2].row, null);
    assert.equal(view.areas[2].limit, 5);
    assert.equal(JSON.stringify(view).includes('bf-LEEUW-1'), false);
    bramYellow(state);
    assert.equal(state.currentPlayer, 0);
    // Na de eerste ronde vult de hand zich bij het begin van de beurt vanzelf aan tot 8.
    assert.equal(state.phase, 'play');
    assert.equal(state.players[0].hand.length, 8);
    assert.equal(state.lastActionEvents.some((event) => event.type === 'draw' && event.playerId === 0 && event.cardId === 'bf-LEEUW-1'), true);
    assert.equal(BigFive.applyAction(state, 0, { type: 'draw' }, 5000).ok, false);
    assert.equal(state.phase, 'play');
    assert.equal(state.players[0].hand.length, 8);
    assert.equal(JSON.stringify(BigFive.viewFor(state, 1, 5000)).includes('bf-LEEUW-1'), false);
});

test('een combinatiekaart is geel en telt als twee dieren', () => {
    const state = gameFrom({
        p0: ['combo-4', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-LEEUW-1', 'bf-OLIFANT-1', 'bf-BUFFEL-1', 'bf-BUFFEL-2'],
        p1: series('OLIFANT', 5, 2).concat(['bf-OLIFANT-0', 'bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    assert.equal(play(state, 'combo-4', 0).ok, true);
    assert.deepEqual(state.areas[0].row[0].animals, ['LEEUW', 'OLIFANT']);
    assert.equal(BigFive.isRowComplete({
        row: [
            combo(['LEEUW', 'OLIFANT'], 4),
            bf('LUIPAARD', 0),
            bf('BUFFEL', 0),
            bf('NEUSHOORN', 0)
        ],
        blues: []
    }), true);
});

test('twee zebra\'s laten drie gele kaarten toe en je mag eerder stoppen', () => {
    const early = gameFrom({
        p0: ['sp-ZEBRA-0', 'sp-ZEBRA-1', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    play(early, 'sp-ZEBRA-0', 0);
    play(early, 'sp-ZEBRA-1', 0);
    play(early, 'bf-LEEUW-0', 0);
    assert.equal(BigFive.viewFor(early, 0, 1000).canEndTurn, true);
    assert.equal(endTurn(early).ok, true);
    assert.equal(early.currentPlayer, 1);
    assert.equal(early.areas[0].row.length, 1);

    const full = gameFrom({
        p0: ['sp-ZEBRA-0', 'sp-ZEBRA-1', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    play(full, 'sp-ZEBRA-0', 1);
    play(full, 'sp-ZEBRA-1', 1);
    play(full, 'bf-LEEUW-0', 1);
    play(full, 'bf-OLIFANT-0', 1);
    assert.equal(play(full, 'bf-LUIPAARD-0', 1).ok, true);
    assert.equal(full.currentPlayer, 1);
    assert.equal(full.areas[1].row.map((card) => card.animal).join(','), 'LEEUW,OLIFANT,LUIPAARD');
});

test('krokodillen leggen de gele kaart gedekt en twee krokodillen staan maar één gele toe', () => {
    const state = gameFrom({
        p0: ['sp-KROKODIL-0', 'sp-KROKODIL-1', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    play(state, 'sp-KROKODIL-0', 0);
    play(state, 'sp-KROKODIL-1', 0);
    assert.equal(play(state, 'bf-LEEUW-0', 0).ok, true);
    assert.equal(state.currentPlayer, 1);
    assert.equal(state.areas[0].row[0].faceDown, true);

    const owner = BigFive.viewFor(state, 0, 1000);
    const opponent = BigFive.viewFor(state, 1, 1000);
    assert.equal(owner.areas[0].top.animal, 'LEEUW');
    assert.equal(owner.areas[0].top.faceDown, true);
    assert.equal(opponent.areas[0].top.hidden, true);
    assert.equal(JSON.stringify(opponent).includes('bf-LEEUW-0'), false);
    assert.equal(JSON.stringify(opponent).includes('Leeuw'), false);

    const withZebra = gameFrom({
        p0: ['sp-KROKODIL-0', 'sp-ZEBRA-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    play(withZebra, 'sp-KROKODIL-0', 0);
    play(withZebra, 'sp-ZEBRA-0', 0);
    play(withZebra, 'bf-LEEUW-0', 0);
    play(withZebra, 'bf-OLIFANT-0', 0);
    assert.ok(withZebra.areas[0].row.every((card) => card.faceDown));
    const hidden = BigFive.viewFor(withZebra, 1, 1000);
    assert.equal(hidden.areas[0].row, null);
    assert.equal(JSON.stringify(hidden).includes('bf-LEEUW-0'), false);
    assert.equal(JSON.stringify(hidden).includes('bf-OLIFANT-0'), false);
});

test('de spotter toont de begraven rij alleen aan de speler die aan de beurt is', () => {
    const state = gameFrom({
        p0: ['sp-ZEBRA-0', 'sp-BIG_FIVE_SPOTTER-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1'],
        p1: series('NEUSHOORN', 6, 1).concat(['combo-1', 'bf-LUIPAARD-1'])
    });
    play(state, 'sp-ZEBRA-0', 0);
    play(state, 'bf-LEEUW-0', 0);
    play(state, 'bf-OLIFANT-0', 0);
    assert.equal(state.currentPlayer, 1);
    assert.equal(JSON.stringify(BigFive.viewFor(state, 1, 1000)).includes('bf-LEEUW-0'), false);

    bramYellow(state);
    assert.equal(play(state, 'sp-BIG_FIVE_SPOTTER-0', 0, 10000).ok, true);
    assert.equal(state.phase, 'spotter');
    const anna = BigFive.viewFor(state, 0, 10000);
    const bram = BigFive.viewFor(state, 1, 10000);
    assert.deepEqual(anna.areas[0].row.map((card) => card.id), ['bf-LEEUW-0', 'bf-OLIFANT-0']);
    assert.equal(bram.areas[0].row, null);
    assert.equal(bram.areas[0].top.animal, 'OLIFANT');
    assert.equal(play(state, 'bf-LUIPAARD-0', 0, 11000).ok, false);

    assert.equal(act(state, { type: 'spotter-done' }, 12000).ok, true);
    assert.equal(state.phase, 'play');
    assert.equal(JSON.stringify(BigFive.viewFor(state, 0, 12000)).includes('bf-LEEUW-0'), false);
    assert.equal(play(state, 'bf-LUIPAARD-0', 0, 13000).ok, true);
});

test('een verlopen spotter gaat vanzelf dicht', () => {
    const state = gameFrom({
        p0: ['sp-BIG_FIVE_SPOTTER-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2'],
        p1: series('NEUSHOORN', 6, 1).concat(['combo-1', 'bf-LUIPAARD-1'])
    });
    assert.equal(play(state, 'sp-BIG_FIVE_SPOTTER-0', 2, 0).ok, true);
    assert.equal(state.phase, 'spotter');
    assert.equal(BigFive.tick(state, BigFive.SPOTTER_MS), true);
    assert.equal(state.phase, 'play');
});

test('de giraffe bekijkt de rij pas bij 7 kaarten en een tweede giraffe verlengt niet', () => {
    assert.equal(BigFive.rowLimit({ blues: [] }), 5);
    assert.equal(BigFive.rowLimit({ blues: [special('GIRAFFE', 0), special('GIRAFFE', 1)] }), 7);
    assert.equal(BigFive.yellowMax({ crocsPlayed: 0, zebrasPlayed: 0 }), 1);
    assert.equal(BigFive.yellowMax({ crocsPlayed: 0, zebrasPlayed: 1 }), 2);
    assert.equal(BigFive.yellowMax({ crocsPlayed: 0, zebrasPlayed: 2 }), 3);
    assert.equal(BigFive.yellowMax({ crocsPlayed: 2, zebrasPlayed: 2 }), 1);

    const state = gameFrom({
        p0: ['sp-GIRAFFE-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2', 'bf-BUFFEL-3'],
        p1: ['sp-GIRAFFE-1'].concat(series('NEUSHOORN', 7, 0))
    });

    ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0'].forEach((id) => {
        assert.equal(play(state, id, 0).ok, true, id);
        assert.equal(state.currentPlayer, 1);
        if (state.areas[1].row.length === 0) {
            assert.equal(play(state, 'sp-GIRAFFE-1', 1).ok, true);
            const yellow = state.players[1].hand.find((card) => card.color === 'yellow');
            assert.equal(play(state, yellow.id, 1).ok, true);
        } else {
            bramYellow(state);
        }
        assert.notEqual(state.phase, 'scoring');
    });
    assert.equal(state.areas[0].row.length, 4);

    assert.equal(play(state, 'sp-GIRAFFE-0', 0).ok, true);
    assert.equal(play(state, 'bf-BUFFEL-1', 0).ok, true);
    assert.equal(state.scoring, null);
    assert.equal(state.areas[0].row.length, 5);
    assert.equal(BigFive.rowLimit(state.areas[0]), 7);
    assert.equal(state.players[0].score, 0);
    assert.equal(state.players[1].score, 0);

    bramYellow(state);
    assert.equal(play(state, 'bf-BUFFEL-2', 0).ok, true);
    bramYellow(state);
    assert.equal(play(state, 'bf-BUFFEL-3', 0).ok, true);
    assert.equal(state.phase, 'scoring');
    assert.equal(state.areas[0].row.length, 7);
    assert.equal(state.scoring.success, false);
    assert.equal(state.players[1].score, 2);
    assert.equal(state.players[0].score, 0);
});

test('het voorbeeld uit het boek: kameleon maakt van een extra buffel de ontbrekende olifant', () => {
    const bookRow = [
        bf('LEEUW', 0),
        bf('BUFFEL', 0),
        combo(['BUFFEL', 'NEUSHOORN'], 1),
        bf('BUFFEL', 1),
        bf('LUIPAARD', 0)
    ];
    assert.equal(BigFive.isRowComplete({
        row: bookRow,
        blues: [special('KAMELEON', 0), special('ZEBRA', 0)]
    }), true);
    assert.equal(BigFive.isRowComplete({
        row: bookRow,
        blues: [special('ZEBRA', 0)]
    }), false);
    assert.equal(BigFive.isRowComplete({
        row: [bf('LUIPAARD', 0), bf('OLIFANT', 0), bf('LEEUW', 0), bf('BUFFEL', 0), bf('BUFFEL', 1)],
        blues: []
    }), false);
    assert.equal(BigFive.isRowComplete({
        row: BigFive.ANIMALS.map((animal, index) => bf(animal, index)),
        blues: []
    }), true);
    assert.equal(BigFive.isRowComplete({
        row: [bf('BUFFEL', 0), bf('BUFFEL', 1), bf('BUFFEL', 2), bf('LEEUW', 0), bf('LUIPAARD', 0)],
        blues: [special('KAMELEON', 0), special('KAMELEON', 1)]
    }), true);
    assert.equal(BigFive.isRowComplete({
        row: [bf('BUFFEL', 0), bf('BUFFEL', 1), bf('BUFFEL', 2), bf('BUFFEL', 3), bf('LEEUW', 0)],
        blues: [special('KAMELEON', 0), special('KAMELEON', 1)]
    }), false);
});

test('een gespeelde kameleon laat een rij met vier soorten 3 punten opleveren', () => {
    const state = gameFrom({
        p0: ['sp-KAMELEON-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-BUFFEL-1', 'bf-NEUSHOORN-1', 'bf-NEUSHOORN-2'],
        p1: series('NEUSHOORN', 1, 0).concat(series('OLIFANT', 6, 1)).concat(['combo-2'])
    });
    assert.equal(play(state, 'sp-KAMELEON-0', 0).ok, true);
    assert.equal(play(state, 'bf-LEEUW-0', 0).ok, true);
    bramYellow(state);
    annaCards(state, ['bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-BUFFEL-1']);
    assert.equal(state.phase, 'scoring');
    assert.equal(state.scoring.success, true);
    assert.equal(state.scoring.points, 3);
    assert.equal(state.players[0].score, 3);
    assert.equal(state.players[1].score, 0);
    const both = BigFive.viewFor(state, 1, 1000);
    assert.equal(both.areas[0].row.length, 5);
    assert.equal(act(state, { type: 'scoring-done' }).ok, true);
    assert.equal(state.areas[0].row.length, 0);
    assert.equal(state.areas[0].blues.length, 0);
    assert.equal(state.currentPlayer, 1);
    ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-BUFFEL-1', 'sp-KAMELEON-0'].forEach((id) => {
        assert.ok(state.discard.some((card) => card.id === id), id);
    });
});

test('vijf verschillende dieren geven 3 punten, een incomplete rij 2 aan de tegenstander', () => {
    const complete = gameFrom({
        p0: ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2', 'bf-BUFFEL-3'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    annaCards(complete, ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0']);
    assert.equal(complete.scoring.success, true);
    assert.equal(complete.players[0].score, 3);
    assert.match(complete.log[0], /3 punten/);

    const incomplete = gameFrom({
        p0: series('BUFFEL', 5, 0).concat(['bf-LEEUW-0', 'bf-LEEUW-1', 'bf-LEEUW-2']),
        p1: series('OLIFANT', 6, 0).concat(['bf-LUIPAARD-0', 'bf-LUIPAARD-1'])
    });
    annaCards(incomplete, series('BUFFEL', 5, 0));
    assert.equal(incomplete.scoring.success, false);
    assert.equal(incomplete.players[0].score, 0);
    assert.equal(incomplete.players[1].score, 2);
    assert.match(incomplete.log[0], /2 punten/);
});

test('de eerste speler op 10 punten wint, ook als de tegenstander die punten krijgt', () => {
    const winner = gameFrom({
        p0: ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2', 'bf-BUFFEL-3'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    annaCards(winner, ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0']);
    bramYellow(winner);
    winner.players[0].score = 8;
    assert.equal(play(winner, 'bf-NEUSHOORN-0', 0).ok, true);
    assert.equal(winner.players[0].score, 10);
    assert.equal(winner.winner, 0);
    assert.equal(winner.phase, 'scoring');
    assert.equal(act(winner, { type: 'scoring-done' }).ok, true);
    assert.equal(winner.phase, 'gameover');
    assert.equal(act(winner, { type: 'end-turn' }).ok, false);

    const opponentWins = gameFrom({
        p0: series('BUFFEL', 5, 0).concat(['bf-LEEUW-0', 'bf-LEEUW-1', 'bf-LEEUW-2']),
        p1: series('OLIFANT', 6, 0).concat(['bf-LUIPAARD-0', 'bf-LUIPAARD-1'])
    });
    annaCards(opponentWins, series('BUFFEL', 4, 0));
    bramYellow(opponentWins);
    opponentWins.players[1].score = 9;
    assert.equal(play(opponentWins, 'bf-BUFFEL-4', 0).ok, true);
    assert.equal(opponentWins.players[1].score, 10);
    assert.equal(opponentWins.winner, 1);
});

test('de aasgier pakt twee ongeziene kaarten en geeft er precies twee terug', () => {
    const state = gameFrom({
        p0: ['sp-AASGIER-0', 'bf-LEEUW-0', 'bf-BUFFEL-0', 'bf-BUFFEL-1', 'bf-OLIFANT-2', 'bf-OLIFANT-3', 'bf-LUIPAARD-0', 'bf-NEUSHOORN-0'],
        p1: ['bf-OLIFANT-0', 'bf-OLIFANT-1'].concat(series('NEUSHOORN', 6, 1))
    });
    assert.equal(play(state, 'sp-AASGIER-0', 0).ok, true);
    assert.equal(state.phase, 'aasgier-steal');
    const choices = BigFive.viewFor(state, 0, 1000).opponentChoices;
    assert.equal(choices.length, 8);
    assert.ok(choices.every((choice) => choice.hidden));
    assert.equal(JSON.stringify(choices).includes('bf-OLIFANT-0'), false);
    assert.equal(act(state, { type: 'aasgier-steal', indices: [0, 0] }).ok, false);
    assert.equal(act(state, { type: 'aasgier-steal', indices: [0, 1] }).ok, true);
    assert.equal(state.phase, 'aasgier-return');
    assert.ok(state.players[0].hand.some((card) => card.id === 'bf-OLIFANT-0'));
    assert.equal(act(state, { type: 'aasgier-return', cardIds: ['bf-BUFFEL-0'] }).ok, false);
    assert.equal(act(state, { type: 'aasgier-return', cardIds: ['bf-BUFFEL-0', 'bf-BUFFEL-1'] }).ok, true);
    assert.equal(state.phase, 'play');
    assert.ok(state.players[1].hand.some((card) => card.id === 'bf-BUFFEL-0'));
    assert.ok(state.players[1].hand.some((card) => card.id === 'bf-BUFFEL-1'));
    assert.ok(state.players[0].hand.some((card) => card.id === 'bf-OLIFANT-0'));
    assert.ok(state.players[0].hand.some((card) => card.id === 'bf-OLIFANT-1'));
    assert.equal(play(state, 'bf-LEEUW-0', 0).ok, true);
    assert.equal(state.currentPlayer, 1);
});

test('de ijsbeer legt open af en trekt evenveel kaarten', () => {
    const state = gameFrom({
        p0: ['sp-IJSBEER-0', 'bf-LEEUW-0', 'bf-BUFFEL-0', 'bf-BUFFEL-1', 'bf-LUIPAARD-0', 'bf-NEUSHOORN-0', 'bf-NEUSHOORN-1', 'bf-NEUSHOORN-2'],
        p1: series('OLIFANT', 5, 2).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2', 'combo-0']),
        draw: ['bf-OLIFANT-0', 'bf-OLIFANT-1']
    });
    assert.equal(play(state, 'sp-IJSBEER-0', 2).ok, true);
    assert.equal(state.phase, 'ijsbeer');
    assert.equal(act(state, { type: 'ijsbeer-discard', cardIds: [] }).ok, true);
    assert.equal(state.phase, 'play');

    const again = gameFrom({
        p0: ['sp-IJSBEER-0', 'bf-LEEUW-0', 'bf-BUFFEL-0', 'bf-BUFFEL-1', 'bf-LUIPAARD-0', 'bf-NEUSHOORN-0', 'bf-NEUSHOORN-1', 'bf-NEUSHOORN-2'],
        p1: series('OLIFANT', 5, 2).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2', 'combo-0']),
        draw: ['bf-OLIFANT-0', 'bf-OLIFANT-1']
    });
    play(again, 'sp-IJSBEER-0', 2);
    const dumped = act(again, { type: 'ijsbeer-discard', cardIds: ['bf-BUFFEL-0', 'bf-BUFFEL-1'] });
    assert.equal(dumped.ok, true);
    // De ijsbeer trekt de vervangende kaarten nu zelf.
    assert.equal(again.phase, 'play');
    assert.equal(dumped.events.some((event) => event.type === 'polar-discard'), true);
    assert.equal(dumped.events.filter((event) => event.type === 'draw' && event.reason === 'ijsbeer').length, 2);
    assert.equal(again.players[0].hand.some((card) => card.id === 'bf-OLIFANT-0'), true);
    assert.equal(again.players[0].hand.some((card) => card.id === 'bf-BUFFEL-0'), false);
    const opponent = BigFive.viewFor(again, 1, 1000);
    assert.ok(opponent.discard.some((card) => card.id === 'bf-BUFFEL-0'));
    assert.ok(opponent.discard.some((card) => card.id === 'bf-BUFFEL-1'));
    assert.equal(act(again, { type: 'draw-all' }).ok, false);
    assert.ok(again.players[0].hand.some((card) => card.id === 'bf-OLIFANT-0'));
    assert.ok(again.players[0].hand.some((card) => card.id === 'bf-OLIFANT-1'));
    assert.equal(play(again, 'bf-LEEUW-0', 2).ok, true);
});

test('acht blauwe kaarten worden getoond, afgelegd en vervangen', () => {
    const blues = ['sp-KAMELEON-0', 'sp-KAMELEON-1', 'sp-KROKODIL-0', 'sp-KROKODIL-1', 'sp-GIRAFFE-0', 'sp-GIRAFFE-1', 'sp-ZEBRA-0', 'sp-ZEBRA-1'];
    const state = gameFrom({
        p0: blues,
        p1: series('NEUSHOORN', 7, 0).concat(['combo-0']),
        draw: series('LEEUW', 7, 0).concat(['bf-OLIFANT-0'])
    });
    // Handen zijn al gedeeld, dus de vervangende kaarten worden automatisch getrokken.
    assert.equal(state.phase, 'play');
    assert.equal(state.players[0].hand.length, 8);
    blues.forEach((id) => {
        assert.equal(state.players[0].hand.some((card) => card.id === id), false);
        assert.ok(state.discard.some((card) => card.id === id));
    });
    assert.match(state.log[0], /8 blauwe/);
    const opponent = BigFive.viewFor(state, 1, 1000);
    assert.ok(opponent.discard.some((card) => card.id === 'sp-KAMELEON-0'));
    assert.ok(state.players[0].hand.every((card) => card.color === 'yellow'));
});

test('een lege trekstapel wordt de geschudde aflegstapel', () => {
    const state = gameFrom({
        p0: series('LEEUW', 7, 0),
        p1: series('OLIFANT', 7, 0).concat(['combo-4']),
        discard: ['bf-BUFFEL-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2'],
        onlyListed: true
    });
    assert.equal(state.phase, 'refill');
    assert.equal(state.players[0].hand.length, 7);
    assert.equal(state.drawPile.length, 0);
    const drawn = act(state, { type: 'draw' });
    assert.equal(drawn.ok, true);
    assert.equal(drawn.events.some((event) => event.type === 'shuffle'), true);
    assert.equal(drawn.events.some((event) => event.type === 'draw'), true);
    assert.equal(state.players[0].hand.length, 8);
    assert.equal(state.discard.length, 0);
    assert.equal(state.drawPile.length, 2);
    assert.equal(state.phase, 'play');
    const ids = state.players[0].hand.map((card) => card.id);
    assert.equal(ids.filter((id) => id.startsWith('bf-BUFFEL')).length, 1);
});

test('op een speelvlak blijven maximaal twee speciale kaarten liggen', () => {
    const state = gameFrom({
        p0: ['sp-KAMELEON-0', 'bf-LEEUW-0', 'sp-ZEBRA-0', 'bf-OLIFANT-0', 'sp-GIRAFFE-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    play(state, 'sp-KAMELEON-0', 0);
    play(state, 'bf-LEEUW-0', 0);
    bramYellow(state);
    play(state, 'sp-ZEBRA-0', 0);
    play(state, 'bf-OLIFANT-0', 0);
    assert.equal(state.currentPlayer, 0, 'zebra houdt de beurt open');
    assert.equal(endTurn(state).ok, true);
    bramYellow(state);
    const blocked = play(state, 'sp-GIRAFFE-0', 0);
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /2 speciale/);
    assert.equal(play(state, 'bf-LUIPAARD-0', 0).ok, true);
});

test('een blauwe kaart beëindigt de beurt niet en aanvullen start niet midden in de beurt', () => {
    const state = gameFrom({
        p0: ['sp-KAMELEON-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    assert.equal(play(state, 'sp-KAMELEON-0', 0).ok, true);
    assert.equal(state.phase, 'play');
    assert.equal(state.currentPlayer, 0);
    assert.equal(state.players[0].hand.length, 7);
    assert.equal(act(state, { type: 'draw' }).ok, false);
    assert.equal(play(state, 'bf-LEEUW-0', 0).ok, true);
});

test('krokodil, spotter, telling, aasgier en winst sturen events', () => {
    const croc = gameFrom({
        p0: ['sp-KROKODIL-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    const blue = play(croc, 'sp-KROKODIL-0', 0);
    assert.equal(blue.events.some((event) => event.type === 'play-blue' && event.special === 'KROKODIL'), true);
    const covered = play(croc, 'bf-LEEUW-0', 0);
    assert.equal(covered.events.some((event) => event.type === 'play-yellow' && event.faceDown), true);
    assert.equal(covered.events.some((event) => event.type === 'flip-croc' && event.cardId === 'bf-LEEUW-0'), true);
    const owner = BigFive.viewFor(croc, 0, 5000);
    const stranger = BigFive.viewFor(croc, 1, 5000);
    assert.equal(owner.areas[0].pile[0].showBack, true);
    assert.equal(owner.areas[0].pile[0].animal, 'LEEUW');
    assert.equal(stranger.areas[0].pile[0].hidden, true);
    assert.equal(JSON.stringify(stranger.events).includes('bf-LEEUW-0'), false);
    assert.equal(JSON.stringify(stranger.events).includes('Leeuw'), false);

    const spot = gameFrom({
        p0: ['sp-BIG_FIVE_SPOTTER-0', 'bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2'],
        p1: series('NEUSHOORN', 6, 1).concat(['combo-1', 'bf-LUIPAARD-1'])
    });
    const peek = play(spot, 'sp-BIG_FIVE_SPOTTER-0', 1, 0);
    assert.equal(peek.events.some((event) => event.type === 'spotter-peek' && event.areaId === 1), true);

    const row = gameFrom({
        p0: ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0', 'bf-NEUSHOORN-0', 'bf-BUFFEL-1', 'bf-BUFFEL-2', 'bf-BUFFEL-3'],
        p1: series('OLIFANT', 6, 1).concat(['bf-LUIPAARD-1', 'bf-LUIPAARD-2'])
    });
    annaCards(row, ['bf-LEEUW-0', 'bf-OLIFANT-0', 'bf-LUIPAARD-0', 'bf-BUFFEL-0']);
    bramYellow(row);
    row.players[0].score = 8;
    const scored = play(row, 'bf-NEUSHOORN-0', 0, 2000);
    assert.equal(row.phase, 'scoring');
    assert.equal(scored.events.some((event) => event.type === 'score-row' && event.success && event.points === 3), true);
    assert.equal(scored.events.some((event) => event.type === 'win' && event.playerId === 0), true);
    const shown = BigFive.viewFor(row, 1, 2000);
    assert.equal(shown.areas[0].pile.length, 5);
    assert.equal(shown.areas[0].pile.every((card) => card.showBack === false), true);
    assert.equal(shown.scoring.secondsLeft > 0, true);
    assert.equal(BigFive.tick(row, 2000 + BigFive.SCORING_MS - 1), false);
    assert.equal(BigFive.tick(row, 2000 + BigFive.SCORING_MS), true);
    assert.equal(row.phase, 'gameover');
    assert.equal(row.areas[0].row.length, 0);
    assert.equal(row.lastActionEvents.some((event) => event.type === 'discard-row'), true);

    const thief = gameFrom({
        p0: ['sp-AASGIER-0', 'bf-LEEUW-0', 'bf-BUFFEL-0', 'bf-BUFFEL-1', 'bf-OLIFANT-2', 'bf-OLIFANT-3', 'bf-LUIPAARD-0', 'bf-NEUSHOORN-0'],
        p1: ['bf-OLIFANT-0', 'bf-OLIFANT-1'].concat(series('NEUSHOORN', 6, 1))
    });
    play(thief, 'sp-AASGIER-0', 0);
    assert.match(BigFive.viewFor(thief, 1, 1000).status, /kiest 2 kaarten/);
    const stole = act(thief, { type: 'aasgier-steal', indices: [0, 1] });
    assert.equal(stole.events.some((event) => event.type === 'vulture-swap' && event.stage === 'steal'), true);
    const victim = BigFive.viewFor(thief, 1, 1000);
    assert.equal(JSON.stringify(victim.events).includes('bf-OLIFANT-0'), false);
    assert.match(victim.status, /geeft kaarten terug/);
});
