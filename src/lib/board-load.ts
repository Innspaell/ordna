import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { personColor } from "./people";
import type { BoardKind } from "./board";

export type BoardPerson = { id: string; name: string; color: string; initial: string };
export type BoardPost = {
  id: string;
  kind: BoardKind;
  label: string | null;
  body: string;
  imageUrl: string | null;
  tagged: BoardPerson[];
  expiresOn: string | null;
  createdAt: string;
  author: BoardPerson | null;
  mine: boolean;
};
export type Board = { familyId: string; people: BoardPerson[]; posts: BoardPost[]; canAdmin: boolean };

/** Tavla i familien: det som fortsatt skal vises, nyeste først. Bilder får en midlertidig lenke (1 time). */
export async function loadBoard(supabase: SupabaseClient, today: string, limit = 100, kinds?: BoardKind[]): Promise<Board | null> {
  const { data: fam } = await supabase.from("workspaces").select("id").eq("kind", "family").order("created_at").limit(1).maybeSingle();
  if (!fam) return null;
  const { data: me } = await supabase.rpc("current_profile_id");
  let posts = supabase
    .from("board_posts")
    .select("id, kind, label, body, image_path, tagged, expires_on, created_at, created_by_profile_id")
    .eq("workspace_id", fam.id)
    .or(`expires_on.is.null,expires_on.gte.${today}`);
  if (kinds) posts = posts.in("kind", kinds);
  const [{ data: members }, { data: rows }] = await Promise.all([
    supabase.from("memberships").select("role, profiles!inner(id, display_name, color)").eq("workspace_id", fam.id),
    posts.order("created_at", { ascending: false }).limit(limit),
  ]);
  type M = { role: string; profiles: { id: string; display_name: string; color: string | null } };
  const ms = (members ?? []) as unknown as M[];
  const people: BoardPerson[] = ms.map(({ profiles: p }) => ({ id: p.id, name: p.display_name, color: personColor(p), initial: p.display_name.charAt(0).toUpperCase() }));
  const byId = new Map(people.map((p) => [p.id, p]));
  const myRole = ms.find((m) => m.profiles.id === me)?.role;

  type R = { id: string; kind: BoardKind; label: string | null; body: string; image_path: string | null; tagged: string[]; expires_on: string | null; created_at: string; created_by_profile_id: string | null };
  const list = (rows ?? []) as R[];
  const paths = list.map((r) => r.image_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("tavle").createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  return {
    familyId: fam.id,
    people,
    canAdmin: myRole === "owner" || myRole === "admin",
    posts: list.map((r) => ({
      id: r.id,
      kind: r.kind,
      label: r.label,
      body: r.body,
      imageUrl: r.image_path ? (urls.get(r.image_path) ?? null) : null,
      tagged: r.tagged.map((t) => byId.get(t)).filter((x): x is BoardPerson => !!x),
      expiresOn: r.expires_on,
      createdAt: r.created_at,
      author: r.created_by_profile_id ? (byId.get(r.created_by_profile_id) ?? null) : null,
      mine: r.created_by_profile_id === me,
    })),
  };
}
