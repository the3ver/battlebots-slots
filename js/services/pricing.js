/** Which price of an owned part counts. */

/** Price for bot strength (matchmaking, rewards) and for "best part first". */
export function listPrice(item) {
    return item?.cost || 0;
}

/** Price that selling and repairing are based on. */
export function resaleBasis(item) {
    return item.cost;
}
