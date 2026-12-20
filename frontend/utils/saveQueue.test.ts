import {describe, expect, it} from "vitest";

import {enqueue, isQueued} from "./saveQueue";

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return {promise, resolve, reject};
}

// Let all pending promise callbacks run
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe("enqueue", () => {
    it("runs the tasks of a key one after the other", async () => {
        const order: string[] = [];
        const first = deferred<void>();
        const a = enqueue("m1", async () => {
            order.push("a start");
            await first.promise;
            order.push("a end");
        });
        const b = enqueue("m1", async () => {
            order.push("b");
        });
        await flush();
        expect(order).toEqual(["a start"]);
        first.resolve();
        await Promise.all([a, b]);
        expect(order).toEqual(["a start", "a end", "b"]);
    });

    it("runs the next task after one that failed, and passes the failure on", async () => {
        const a = enqueue("m2", async () => {
            throw new Error("refused");
        });
        const b = enqueue("m2", async () => "saved");
        await expect(a).rejects.toThrow("refused");
        await expect(b).resolves.toBe("saved");
    });

    it("does not hold up other keys", async () => {
        const blocked = deferred<void>();
        enqueue("m3", () => blocked.promise);
        await expect(enqueue("m4", async () => "other")).resolves.toBe("other");
        blocked.resolve();
    });

    it("says whether a key has tasks, until the last one settled", async () => {
        const done = deferred<void>();
        expect(isQueued("m5")).toBe(false);
        const task = enqueue("m5", () => done.promise);
        expect(isQueued("m5")).toBe(true);
        done.resolve();
        await task;
        await flush();
        expect(isQueued("m5")).toBe(false);
    });
});
