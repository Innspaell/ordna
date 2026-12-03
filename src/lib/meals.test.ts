import { describe, expect, it } from "vitest";
import { ingredientLines, mealSuggestions, missingFromList, scaleIngredient, weekIngredients } from "./meals";

describe("scaleIngredient", () => {
  it("ganger tallet først på linjen, med komma og brøk", () => {
    expect(scaleIngredient("400 g kjøttdeig", 1.5)).toBe("600 g kjøttdeig");
    expect(scaleIngredient("0,5 l melk", 2)).toBe("1 l melk");
    expect(scaleIngredient("1/2 løk", 2)).toBe("1 løk");
    expect(scaleIngredient("3 egg", 0.5)).toBe("1,5 egg");
    expect(scaleIngredient("1 1/2 dl fløte", 2)).toBe("3 dl fløte");
  });
  it("uten tall: uendret; faktor 1: uendret", () => {
    expect(scaleIngredient("salt og pepper", 2)).toBe("salt og pepper");
    expect(scaleIngredient("2 tomater", 1)).toBe("2 tomater");
  });
  it("runder pent", () => {
    expect(scaleIngredient("1 boks tomater", 4 / 3)).toBe("1,3 boks tomater");
  });
});

describe("ingredienser", () => {
  it("linjer fra tekst: tomme og overskrifter med kolon fjernes, maks 60", () => {
    expect(ingredientLines("400 g kjøttdeig\n\n Taco-krydder \nSaus:\n1 rømme")).toEqual(["400 g kjøttdeig", "Taco-krydder", "1 rømme"]);
  });
  it("ukas ingredienser slås sammen uten dobbel (uansett store/små bokstaver)", () => {
    expect(weekIngredients([["1 løk", "Ris"], ["ris", "2 gulrøtter"]])).toEqual(["1 løk", "Ris", "2 gulrøtter"]);
  });
  it("det som allerede står på handlelista hoppes over (navnet uten mengde)", () => {
    expect(missingFromList(["400 g kjøttdeig", "1 rømme", "Tacolefser"], ["Rømme", "melk"])).toEqual(["400 g kjøttdeig", "Tacolefser"]);
  });
});

describe("mealSuggestions", () => {
  it("oppskrifter og nylige middager som passer teksten, uten like", () => {
    const s = mealSuggestions("ta", [{ id: "r1", title: "Taco" }, { id: "r2", title: "Fiskesuppe" }], ["Taco", "Pasta med tacokjøtt", "Pizza"]);
    expect(s).toEqual([
      { title: "Taco", recipeId: "r1" },
      { title: "Pasta med tacokjøtt", recipeId: null },
    ]);
  });
  it("tom tekst: nylige først, så oppskrifter, maks 8", () => {
    expect(mealSuggestions("", [{ id: "r1", title: "Taco" }], ["Pizza"]).map((x) => x.title)).toEqual(["Pizza", "Taco"]);
  });
});
