/**
 * State Management for Battlebots-Slots
 */

export function createInitialPlayer() {
    return {
        credits: 100,
        inventory: [],
        tools: [],
        robot: {
            'L-Arm': null,
            'R-Arm': null,
            'Rumpf': null,
            'Beine': null,
            'Energie': null,
        }
    };
}

export function createInitialBattleState() {
    return {
        active: false,
        inCountdown: false,
        sim: null,
        pendingInputs: { a: [], b: [] },
        aiStartDelays: {},
        accumulatorMs: 0,
        lastFrameTime: 0,
    };
}

export const gameState = {
    player: createInitialPlayer(),
    opponent: null,
    marketItems: [],
    currentView: 'market',
    battleState: createInitialBattleState(),

    reset() {
        this.player = createInitialPlayer();
        this.opponent = null;
        this.marketItems = [];
        this.currentView = 'market';
        this.battleState = createInitialBattleState();
    }
};
