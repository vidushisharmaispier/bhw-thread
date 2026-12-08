import { describe, it, expect } from "vitest";
import { normalizeAccounts, nextAccountSlot, normalizeState, freshState } from "../src/lib/core.js";

const names = list => list.map(a => `${a.slot}:${a.name}`);

describe("accounts beyond the original four", () => {
  it("keeps added accounts by slot and fills in 1–4", () => {
    const list = normalizeAccounts([{ slot: 1, name: "Rebel Phantom" }, { slot: 5, name: "NovaReach" }, { slot: 2, name: "ZenWolf" }]);
    expect(names(list)).toEqual(["1:Rebel Phantom", "2:ZenWolf", "3:BHW Account 3", "4:BHW Account 4", "5:NovaReach"]);
    expect(list.find(a => a.slot === 5).id).toBe("acc_5");
  });

  it("reads old saved data (exactly four accounts, by position)", () => {
    const st = normalizeState({ accounts: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }] });
    expect(names(st.accounts)).toEqual(["1:A", "2:B", "3:C", "4:D"]);
    expect(st.removedAccounts).toEqual([]);
  });

  it("leaves removed accounts out, even an original one", () => {
    const st = normalizeState({ accounts: [{ slot: 1, name: "A" }, { slot: 2, name: "B" }, { slot: 5, name: "E" }], removedAccounts: [2, 3], activeAccountId: "acc_2" });
    expect(names(st.accounts)).toEqual(["1:A", "4:BHW Account 4", "5:E"]);
    expect(st.activeAccountId).toBe("acc_1");
  });

  it("never reuses a slot (removed accounts or saved threads)", () => {
    const accs = freshState().accounts;
    expect(nextAccountSlot(accs)).toBe(5);
    expect(nextAccountSlot(accs, [7])).toBe(8);
    expect(nextAccountSlot(accs, [], [{ accountSlot: 9 }])).toBe(10);
  });
});
