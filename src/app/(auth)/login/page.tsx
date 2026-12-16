import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getDefaultPath } from "@/components/layout/nav-items";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(getDefaultPath(user));

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-2">
      {/* Brand showcase panel (desktop) */}
      <div className="bg-hero-gradient relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full opacity-20 blur-3xl"
          style={{ background: "radial-gradient(circle, #e0b453, transparent 70%)" }}
        />
        <div className="relative z-10 flex items-center justify-between">
          <div className="w-[96px] overflow-hidden rounded-xl bg-white/95 p-1.5 shadow-sm">
            <Image
              src="/tg logo.jpeg"
              alt="TG Tours and Travels"
              width={1600}
              height={1600}
              className="h-auto w-full rounded-lg object-contain"
              priority
            />
          </div>
          <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold tracking-widest uppercase">
            Admin Portal
          </span>
        </div>

        <div className="relative z-10 max-w-md space-y-4">
          <p className="text-xs font-semibold tracking-[0.22em] text-[#e0b453] uppercase">
            Operations &amp; Management
          </p>
          <h1 className="text-4xl font-bold tracking-tight xl:text-5xl">
            TG Tours and Travels
          </h1>
          <p className="text-base leading-relaxed text-slate-300">
            Your Travel Our Responsibilities — manage group bookings, vendor settlements, CRM pipelines, reports, and team operations in one workspace.
          </p>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-6 text-xs text-slate-300">
          <span>© {new Date().getFullYear()} TG Tours and Travels</span>
          <span>Secure Role-Based Access</span>
        </div>
      </div>

      {/* Sign-in panel */}
      <div className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="mb-8 w-[112px] lg:hidden">
          <Image
            src="/tg logo.jpeg"
            alt="TG Tours and Travels"
            width={1600}
            height={1600}
            className="h-auto w-full rounded-lg object-contain"
            priority
          />
        </div>

        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
