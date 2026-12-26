import Link from "next/link";
import { Radio } from "lucide-react";
import { PRIMARY_BUTTON } from "@/lib/admin-constants";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-[#0D0F0E] px-5 py-12 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#242A27] bg-[#121514] p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0A08AB]">
          <Radio className="h-5 w-5" />
        </span>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-[#7F8B86]">
          404 · Not Found
        </p>
        <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-[#9BA5A0]">
          This page doesn&apos;t exist. Check your broadcast code or head back home.
        </p>
        <Link href="/" className={PRIMARY_BUTTON + " mt-6 w-full"}>
          Back to WebRadio
        </Link>
      </div>
    </main>
  );
}
