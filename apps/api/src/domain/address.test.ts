import { describe, expect, it } from "vitest";
import { streetOf } from "./address.js";

describe("streetOf", () => {
  it("keeps the street and town, drops the house number and postcode", () => {
    expect(streetOf("Revoluční 56, 794 01 Krnov")).toBe("Revoluční, Krnov");
    expect(streetOf("SPC B 33, 794 01 Krnov")).toBe("SPC B, Krnov");
    expect(streetOf("Hlubčická 12/3a, 79401 Krnov")).toBe("Hlubčická, Krnov");
    expect(streetOf("Náměstí Míru")).toBe("Náměstí Míru");
  });
});
