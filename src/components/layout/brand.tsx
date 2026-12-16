import Image from "next/image";

export function Brand() {
  return (
    <div className="flex w-full items-center gap-2.5">
      <Image
        src="/tg logo.jpeg"
        alt="TG Tours and Travels"
        width={1600}
        height={1600}
        className="size-10 shrink-0 rounded-md object-contain"
        priority
      />
      <span className="whitespace-nowrap text-sm font-bold tracking-tight text-foreground">
        TG Tours and Travels
      </span>
    </div>
  );
}