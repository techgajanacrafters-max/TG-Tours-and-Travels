import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <main className="relative grid min-h-screen lg:grid-cols-2">
      <div className="absolute top-5 right-5 z-10 w-20 sm:top-8 sm:right-8 sm:w-24">
        <Image
          src="/tg%20logo.jpeg"
          alt="TG Tours and Travels"
          width={1600}
          height={1600}
          className="h-auto w-full rounded-lg object-contain"
          priority
        />
      </div>
      <div className="bg-hero-gradient hidden flex-col justify-between p-10 text-[#1C1917] lg:flex">
        <span className="text-sm font-semibold tracking-widest uppercase">Admin Panel</span>
        <div>
          <h1 className="text-5xl font-bold tracking-tight">TG Tours and Travels</h1>
          <p className="mt-3 text-xl italic">Your Travel Our Responsibilities</p>
        </div>
        <div className="space-y-1 text-sm">
          <p>© {new Date().getFullYear()} TG Tours and Travels</p>
          <p className="text-xs opacity-75">Developed by TG</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6 pt-28 sm:pt-6">
        <LoginForm />
      </div>
    </main>
  );
}