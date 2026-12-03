import { describe, expect, it } from "vitest";
import { expiryChoices, expiryDay, expiryLabel, isActivePost, postedLabel, postInput } from "./board";

const TODAY = "2026-12-03"; // torsdag

describe("expiryChoices", () => {
  it("til den fjernes, i dag, i morgen, fredag og om en uke", () => {
    expect(expiryChoices(TODAY)).toEqual([
      { label: "Til den fjernes", value: null },
      { label: "I dag", value: "2026-12-03" },
      { label: "I morgen", value: "2026-12-04" },
      { label: "Søndag", value: "2026-12-06" },
      { label: "Om en uke", value: "2026-12-10" },
    ]);
  });
});

describe("expiryLabel", () => {
  it("sier når den forsvinner", () => {
    expect(expiryLabel(null, TODAY)).toBe("til den fjernes");
    expect(expiryLabel("2026-12-03", TODAY)).toBe("forsvinner i kveld");
    expect(expiryLabel("2026-12-04", TODAY)).toBe("forsvinner i morgen");
    expect(expiryLabel("2026-12-06", TODAY)).toBe("forsvinner søndag");
    expect(expiryLabel("2026-12-17", TODAY)).toBe("forsvinner 17.12.");
  });
  it("kort form på forsiden", () => {
    expect(expiryDay(null, TODAY)).toBeNull();
    expect(expiryDay("2026-12-05", TODAY)).toBe("lørdag");
    expect(expiryDay("2026-12-10", TODAY)).toBe("10.12.");
  });
});

describe("postedLabel", () => {
  it("i dag med klokkeslett, i går, ukedag, ellers dato", () => {
    expect(postedLabel("2026-12-03T07:12:00Z", TODAY)).toBe("i dag 08:12");
    expect(postedLabel("2026-12-02T18:00:00Z", TODAY)).toBe("i går");
    expect(postedLabel("2026-11-30T10:00:00Z", TODAY)).toBe("mandag");
    expect(postedLabel("2026-11-20T10:00:00Z", TODAY)).toBe("20.11.");
  });
});

describe("isActivePost", () => {
  it("vises til og med siste dag", () => {
    expect(isActivePost({ expires_on: null }, TODAY)).toBe(true);
    expect(isActivePost({ expires_on: "2026-12-03" }, TODAY)).toBe(true);
    expect(isActivePost({ expires_on: "2026-12-02" }, TODAY)).toBe(false);
  });
});

describe("postInput", () => {
  it("rydder og sjekker det som skrives", () => {
    expect(postInput({ kind: "message", body: "  Husk gymtøy  ", tagged: ["a", "a"], expires_on: "2026-12-05" }, TODAY)).toEqual({
      ok: true,
      row: { kind: "message", body: "Husk gymtøy", label: null, tagged: ["a"], expires_on: "2026-12-05", image_path: null },
    });
  });
  it("fast info trenger navn og har ingen utløpsdato", () => {
    expect(postInput({ kind: "info", body: "1234", label: "", tagged: [] }, TODAY)).toEqual({ ok: false, message: "Skriv hva det gjelder, for eksempel Wifi." });
    expect(postInput({ kind: "info", body: "Nett / pass", label: "Wifi", tagged: [], expires_on: "2026-12-05" }, TODAY)).toMatchObject({ ok: true, row: { label: "Wifi", expires_on: null } });
  });
  it("tom tekst, for lang tekst og datoer bakover avvises", () => {
    expect(postInput({ kind: "message", body: " ", tagged: [] }, TODAY).ok).toBe(false);
    expect(postInput({ kind: "message", body: "x".repeat(2001), tagged: [] }, TODAY).ok).toBe(false);
    expect(postInput({ kind: "message", body: "x", tagged: [], expires_on: "2026-12-01" }, TODAY).ok).toBe(false);
  });
  it("bilde trenger fil; teksten kan være tom og blir da «Bilde»", () => {
    expect(postInput({ kind: "image", body: "", tagged: [] }, TODAY).ok).toBe(false);
    expect(postInput({ kind: "image", body: "", tagged: [], image_path: "ws/a.jpg" }, TODAY)).toMatchObject({ ok: true, row: { body: "Bilde", image_path: "ws/a.jpg" } });
  });
});
