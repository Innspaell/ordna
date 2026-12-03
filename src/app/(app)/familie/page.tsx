import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { CreateFamily, FamilyAdmin, MyColor, type Member } from "@/components/FamilyAdmin";
import { personColor } from "@/lib/people";
import { PushSetup } from "@/components/PushSetup";
import { CalendarFeed } from "@/components/CalendarFeed";

export const metadata = { title: "Familie · Ordna" };

export default async function FamilyPage() {
  const supabase = await createClient();
  const { data: me } = await supabase.rpc("current_profile_id");
  const { data: fam } = await supabase.from("workspaces").select("id, name").eq("kind", "family").order("created_at").limit(1).maybeSingle();

  if (!fam) {
    return (
      <main className="page space-y-4">
        <h1 className="h1 md:text-3xl">Familie</h1>
        <CreateFamily />
        <MobileLinks child={false} />
      </main>
    );
  }

  const { data: rows } = await supabase
    .from("memberships")
    .select("role, profile_id, profiles!inner(id, display_name, color, managed_by_profile_id, work_enabled)")
    .eq("workspace_id", fam.id);
  type R = { role: string; profile_id: string; profiles: { id: string; display_name: string; color: string | null; managed_by_profile_id: string | null; work_enabled: boolean } };
  const members: Member[] = ((rows ?? []) as unknown as R[])
    .map((r) => ({ id: r.profiles.id, name: r.profiles.display_name, child: !!r.profiles.managed_by_profile_id, role: r.role, me: r.profiles.id === me, color: personColor(r.profiles), work: !!r.profiles.work_enabled }))
    .sort((a, b) => Number(a.child) - Number(b.child) || a.name.localeCompare(b.name, "nb"));
  const myRole = members.find((m) => m.me)?.role;
  const { data: myProfile } = await supabase.from("profiles").select("weekly_summary").eq("id", me).maybeSingle();
  const weekly = myProfile?.weekly_summary !== false;
  const { data: feed } = await supabase.from("calendar_feeds").select("token").maybeSingle();
  const canAdmin = myRole === "owner" || myRole === "admin";

  return (
    <main className="page max-w-xl space-y-4 md:max-w-2xl">
      <div>
        <Link href="/" className="text-sm text-brand md:hidden">‹ Tilbake</Link>
        <h1 className="h1 mt-1 md:text-3xl">{canAdmin ? "Administrer familie" : fam.name}</h1>
      </div>
      <FamilyAdmin members={members} canAdmin={canAdmin} />
      <PushSetup weekly={weekly} />
      <CalendarFeed token={(feed?.token as string | undefined) ?? null} />
      {members.find((m) => m.me) && <MyColor color={members.find((m) => m.me)!.color} />}
      <p className="text-sm text-muted">
        Skriv <span className="font-medium text-ink">#familie</span> for å legge noe i Familie, og <span className="font-medium text-ink">@navn</span> for hvem det gjelder. For eksempel «Fotball tirsdag kl 17 @{members.find((m) => m.child)?.name ?? "navn"} #familie».
      </p>
      <MobileLinks child={!!members.find((m) => m.me)?.child} />
    </main>
  );
}

/** Mobil: det som står nederst i sidemenyen på PC. */
function MobileLinks({ child }: { child: boolean }) {
  return (
    <div className="flex items-center justify-center gap-5 pt-2 text-sm text-muted md:hidden">
      <Link href="/snarvei" className="hover:text-brand">Ordna på iPhone</Link>
      {!child && <Link href="/bruk" className="hover:text-brand">Bruk</Link>}
      <form action="/auth/logout" method="post">
        <button className="hover:text-ink">Logg ut</button>
      </form>
    </div>
  );
}
