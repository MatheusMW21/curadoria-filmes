export interface Clock {
    now(): Date
}

export const systemClock: Clock = {
    now: () => new Date()
}

export function fixedClock(at: Date): Clock {
    const ms = at.getTime();
    return { now: () => new Date(ms) };
}