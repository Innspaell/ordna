import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { osloToday } from "@/lib/quick-add/parse";
import { loadBoard } from "@/lib/board-load";
import { BoardPage } from "@/components/Board";

export const metadata = { title: "Tavla · Ordna" };

export default async function TavlePage() {
  const supabase = await createClient();
  const today = osloToday();
  const board = await loadBoard(supabase, today);
  return (
    <main className="page max-w-xl space-y-4 md:max-w-2xl">
      {board ? (
        <BoardPage board={board} today={today} />
      ) : (
        <>
        <h1 className="h1 md:text-3xl">Tavla</h1>
        <p className="card text-sm text-muted">
          Tavla hører til familien. <Link href="/familie" className="font-semibold">Opprett familien først ›</Link>
        </p>
        </>
      )}
    </main>
  );
}
