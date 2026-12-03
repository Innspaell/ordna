import { describe, expect, it } from "vitest";
import { busyLabel, busyToItems } from "./busy";

const people = [
  { key: "p-m", name: "Marthe", color: "#be185d", initial: "M", me: false },
  { key: "p-e", name: "Erlend", color: "#0e7490", initial: "E", me: true },
];
const rows = [
  { profile_id: "p-m", starts_at: "2026-12-07T08:00:00Z", ends_at: "2026-12-07T14:00:00Z", all_day: false, kind: "work" },
  { profile_id: "p-m", starts_at: "2026-12-08T23:00:00Z", ends_at: null, all_day: true, kind: "private" },
  { profile_id: "p-ukjent", starts_at: "2026-12-07T08:00:00Z", ends_at: null, all_day: false, kind: "private" },
];

describe("busyLabel", () => {
  it("jobb vises som «Jobb», privat som «Opptatt»", () => {
    expect(busyLabel("work")).toBe("Jobb");
    expect(busyLabel("private")).toBe("Opptatt");
  });
});

describe("busyToItems", () => {
  it("blir avtaler uten tittel, sted eller lenke, merket med personen", () => {
    const items = busyToItems(rows, people);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ kind: "appointment", title: "Jobb", busy: "work", starts_at: "2026-12-07T08:00:00Z", ends_at: "2026-12-07T14:00:00Z", project_id: null, person_keys: ["p-m"], person_name: "Marthe" });
    expect(items[1]).toMatchObject({ title: "Opptatt", busy: "private", all_day: true });
    expect(items[0].id).not.toBe(items[1].id);
    expect(items[0].id.startsWith("busy-")).toBe(true);
  });
});
