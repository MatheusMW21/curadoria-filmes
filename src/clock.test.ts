import { describe, expect, it } from "vitest"
import { fixedClock, systemClock } from "./clock.js"

describe("FR-00 clock", () => {
    it("AC3: a fixed clock always returns the same time", () => {
        const clock = fixedClock(new Date("2026-01-15T12:00:00Z"));

        expect(clock.now()).toEqual(new Date("2026-01-15T12:00:00Z"));
        expect(clock.now()).toEqual(clock.now());
    });

    it("is not affected when the caller changes a returned date", () => {
        const clock = fixedClock(new Date("2026-01-15T12:00:00Z"));

        clock.now().setUTCFullYear(2000);

        expect(clock.now().getUTCFullYear()).toBe(2026);
    });

    it("is not affected when the caller changes the date it was created with", () => {
        const start = new Date("2026-01-15T12:00:00Z");
        const clock = fixedClock(start);

        start.setUTCFullYear(2000);

        expect(clock.now().getUTCFullYear()).toBe(2026);
    });

    it("system clock returns a valid date", () => {
        expect(Number.isNaN(systemClock.now().getTime())).toBe(false);
    });
});