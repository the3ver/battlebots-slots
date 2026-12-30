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
        playerCooldowns: {},
        opponentCooldowns: {},
        lastPlayerAttack: {},
        lastOpponentAttack: {},
        playerTotalHP: 0,
        playerStartHP: 0,
        playerBattleParts: {},
        opponentBattleParts: {},
        playerFlags: { lastStandUsed: false, setReviveUsed: false, dashUntil: 0, setBonuses: {} },
        opponentFlags: { lastStandUsed: false, setReviveUsed: false, dashUntil: 0, setBonuses: {} },
        playerCurrentEnergy: 0,
        playerMaxEnergy: 0,
        playerEnergyRegen: 0,
        opponentCurrentEnergy: 0,
        opponentMaxEnergy: 0,
        opponentEnergyRegen: 0,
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
