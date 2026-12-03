"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { osloToday } from "@/lib/quick-add/parse";
import { postInput, type PostInput } from "@/lib/board";

type Result = { ok: true } | { ok: false; message: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ny lapp på tavla. Databasen sjekker at det er Familie, at de merkede er med og at bildet ligger i familiens mappe. */
export async function createPost(familyId: string, input: PostInput): Promise<Result> {
  if (!UUID.test(familyId) || (input.tagged ?? []).some((t) => !UUID.test(t))) return { ok: false, message: "Ukjent familie eller person." };
  const res = postInput(input, osloToday());
  if (!res.ok) return res;
  const supabase = await createClient();
  const { error } = await supabase.from("board_posts").insert({ workspace_id: familyId, ...res.row });
  if (error) return { ok: false, message: /ikke med i familien/.test(error.message) ? "En av de merkede er ikke med i familien." : "Kunne ikke lagre på tavla." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Fjern en lapp (egne, eller alle for voksne). Bildet slettes også. */
export async function deletePost(id: string): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, message: "Ukjent lapp." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("board_posts").delete().eq("id", id).select("image_path");
  if (error || !data?.length) return { ok: false, message: "Kunne ikke fjerne den. Bare den som skrev den, eller en voksen, kan fjerne den." };
  const path = data[0].image_path as string | null;
  if (path) await supabase.storage.from("tavle").remove([path]);
  revalidatePath("/", "layout");
  return { ok: true };
}
