import { describe, expect, it } from "vitest";
import { nextWeekStart, weeklyMessage } from "./weekly";

describe("ukesoversikt", () => {
  it("neste mandag fra søndag (og fra en vanlig dag)", () => {
    expect(nextWeekStart("2026-12-06")).toBe("2026-12-07");
    expect(nextWeekStart("2026-12-03")).toBe("2026-12-07");
    expect(nextWeekStart("2026-12-07")).toBe("2026-12-14");
  });
  it("varseltekst med antall, entall og flertall", () => {
    expect(weeklyMessage({ appointments: 5, tasks: 1, inbox: 3 })).toEqual({
      title: "Uka som kommer",
      body: "5 avtaler og 1 frist. 3 i innboksen som venter på sortering.",
      url: "/uka",
      tag: "weekly",
    });
    expect(weeklyMessage({ appointments: 1, tasks: 0, inbox: 0 }).body).toBe("1 avtale. Innboksen er tom.");
    expect(weeklyMessage({ appointments: 0, tasks: 0, inbox: 0 }).body).toBe("Ingenting i kalenderen ennå. Innboksen er tom.");
  });
});
