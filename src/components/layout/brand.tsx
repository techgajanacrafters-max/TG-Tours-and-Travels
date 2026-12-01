import Image from "next/image";

export function Brand() {
  return (
    <div className="flex w-full items-center gap-3">
      <Image
        src="/tg%20logo.jpeg"
        alt="TG Tours and Travels"
        width={1600}
        height={1600}
        className="h-11 w-11 shrink-0 rounded-md object-contain"
        priority
      />
      <div className="min-w-0">
        <p className="truncate text-sm font-bold tracking-tight">TG Tours and Travels</p>
        <p className="text-muted-foreground truncate text-[11px]">Admin Panel</p>
      </div>
    </div>
  );
}