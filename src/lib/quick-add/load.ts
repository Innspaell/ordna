import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Named, ProjectOption } from "./parse";

export type QuickAddContext = {
  projects: ProjectOption[];
  defaultWorkspaceId: string | null;
  /** Navnet som vises etter lagring («Lagt i Privat») */
  defaultWorkspaceName: string | null;
  familyWorkspaceId: string | null;
  /** Personer man deler arbeidsområde med (familien), for @navn */
  people: Named[];
  /** Arbeidsområdene, for #navn */
  workspaces: (Named & { kind: string })[];
};

/**
 * Aktive prosjekter og delprosjekter brukeren kan se, og standard arbeidsområde.
 * Familie først: det som ikke sorteres havner i Privat (bare du ser det). Jobb er bare med når den er slått på.
 */
export async function loadQuickAddContext(supabase: SupabaseClient): Promise<QuickAddContext> {
  const { data: me } = await supabase.rpc("current_profile_id");
  const [{ data: projects }, { data: subprojects }, { data: workspaces }, { data: profiles }, { data: mine }] = await Promise.all([
    supabase.from("projects").select("id, name, workspaces!inner(kind)").eq("status", "active").is("archived_at", null).order("name"),
    supabase.from("items").select("id, title, project_id").eq("kind", "subproject").order("title"),
    supabase.from("workspaces").select("id, kind, name").order("created_at"),
    supabase.from("profiles").select("id, display_name").order("display_name"),
    supabase.from("profiles").select("work_enabled").eq("id", me ?? "").maybeSingle(),
  ]);
  const work = !!mine?.work_enabled;
  type P = { id: string; name: string; workspaces: { kind: string } | null };
  const visibleProjects = ((projects ?? []) as unknown as P[]).filter((p) => work || p.workspaces?.kind !== "work");

  const byId = new Map(visibleProjects.map((p) => [p.id, p.name]));
  const options: ProjectOption[] = [
    ...visibleProjects.map((p) => ({ id: p.id, name: p.name, projectId: p.id, kind: "project" as const })),
    ...(subprojects ?? [])
      .filter((s) => byId.has(s.project_id as string))
      .map((s) => ({
        id: s.id as string,
        name: s.title as string,
        projectId: s.project_id as string,
        kind: "subproject" as const,
        projectName: byId.get(s.project_id as string),
      })),
  ];

  const ws = (workspaces ?? []).filter((w) => work || w.kind !== "work");
  // Standard: Privat. Barn har bare Familie.
  const def = ws.find((w) => w.kind === "private") ?? ws.find((w) => w.kind === "family") ?? ws.find((w) => w.kind === "work");
  return {
    projects: options,
    defaultWorkspaceId: (def?.id as string) ?? null,
    defaultWorkspaceName: (def?.name as string) ?? null,
    familyWorkspaceId: (ws.find((w) => w.kind === "family")?.id as string) ?? null,
    people: (profiles ?? []).map((p) => ({ id: p.id as string, name: p.display_name as string })),
    workspaces: ws.map((w) => ({ id: w.id as string, name: w.name as string, kind: w.kind as string })),
  };
}
