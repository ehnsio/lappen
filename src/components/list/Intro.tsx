"use client";

import { useState, type ReactNode } from "react";
import { track, TRACKING } from "@/store/track";
import { CheckIcon, EyeOffIcon, NowBadge, PinIcon } from "../icons";
import { TagIcon } from "./deals";

/** Small pictures built from the app's own parts, so the slides look like what they describe. */
const card = "rounded-[14px] bg-paper shadow-[0_6px_18px_-10px_rgba(23,22,28,0.35)]";
const dept = "flex items-center gap-1.5 px-3 pt-2 text-[9px] font-bold tracking-[0.07em] text-ink-2 uppercase";
const row = "flex h-8 items-center gap-2 px-3 text-[13px]";
const ring = "size-4 flex-none rounded-full border-[1.5px] border-[#B9B9B2]";
const chip = "flex h-7 flex-none items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold";

const Dept = ({ dot, children }: { dot: string; children: ReactNode }) => (
  <div className={dept}>
    <span className="size-1.5 rounded-xs" style={{ background: dot }} />
    {children}
  </div>
);
const Checked = () => (
  <span className="flex size-4 flex-none items-center justify-center rounded-full bg-accent text-white">
    <CheckIcon size={10} />
  </span>
);
const Person = ({ name, color }: { name: string; color: string }) => (
  <span className="flex flex-col items-center gap-1 text-[10px] font-semibold text-ink-2">
    <span className="flex size-9 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: color }}>
      {name[0]}
    </span>
    {name}
  </span>
);

function ShareArt() {
  return (
    <div className="flex items-center gap-3">
      <Person name="Sam" color="#4537C8" />
      <span className="h-px w-5 bg-[#B9B9B2]" />
      <div className={`${card} w-[130px] pb-1.5`}>
        <Dept dot="#3B76C4">Mejeri</Dept>
        <div className={row}>
          <span className={ring} />
          Mjölk
        </div>
        <div className={row}>
          <Checked />
          <span className="text-faint line-through">Smör</span>
        </div>
      </div>
      <span className="h-px w-5 bg-[#B9B9B2]" />
      <Person name="Alex" color="#C2410C" />
    </div>
  );
}

function WriteArt() {
  return (
    <div className="flex w-[230px] flex-col items-center gap-1.5">
      <div className="flex h-9 w-full items-center rounded-[12px] border-[1.5px] border-accent bg-paper px-3 text-[13px]">
        mjölk laktosfri!
        <span className="ml-px h-4 w-px bg-accent" />
      </div>
      <span className="text-sm leading-none text-faint">↓</span>
      <div className={`${card} w-full pb-1.5`}>
        <Dept dot="#3B76C4">Mejeri &amp; ägg</Dept>
        <div className={row}>
          <span className={ring} />
          <span className="flex-1 font-medium">Mjölk laktosfri</span>
          <NowBadge size={14} />
        </div>
      </div>
    </div>
  );
}

function CheckArt() {
  return (
    <div className={`${card} w-[230px] overflow-hidden pb-1.5`}>
      <Dept dot="#4E9A51">Frukt &amp; grönt</Dept>
      <div className="relative">
        <div className="absolute inset-0 flex items-center gap-1.5 bg-accent pl-3 text-[11px] font-semibold text-white">
          <CheckIcon size={12} /> Köpt
        </div>
        <div className={`${row} relative translate-x-16 bg-paper`}>
          <span className={ring} />
          Bananer
        </div>
      </div>
      <div className={row}>
        <Checked />
        <span className="flex-1 text-faint line-through">Avokado</span>
        <span className="text-[10px] text-faint">Sam 17:42</span>
      </div>
    </div>
  );
}

function PinFilterArt() {
  return (
    <div className="flex w-[290px] flex-col gap-2">
      <div className="flex gap-1.5">
        <span className={`${chip} border-ink bg-ink text-white`}>Alla 6</span>
        <span className={`${chip} border-now-ink bg-now-bg text-now-ink`}>
          <NowBadge size={12} /> Nu 2
        </span>
        <span className={`${chip} border-[#E2E2DC] bg-paper`}>
          <TagIcon size={12} className="text-[#C2410C]" /> Kampanj 3
        </span>
        <span className={`${chip} border-dashed border-[#B9B9B2] text-faint`}>
          <EyeOffIcon size={12} /> Kalas
        </span>
      </div>
      <div className={`${card} pb-1.5`}>
        <Dept dot="#3B76C4">Mejeri &amp; ägg</Dept>
        <div className={row}>
          <span className={ring} />
          <span className="font-medium">Mjölk</span>
          <PinIcon size={12} className="text-faint" />
          <span className="flex-1 text-right text-[10px] text-faint">ligger kvar</span>
        </div>
      </div>
    </div>
  );
}

function DishDealArt() {
  return (
    <div className="flex w-[260px] flex-col gap-2">
      <div className="flex gap-1.5">
        <span className={`${chip} border-accent bg-accent-soft text-accent-ink`}>Willys</span>
        <span className={`${chip} border-accent bg-accent-soft text-accent-ink`}>ICA Kungsholmen</span>
        <span className={`${chip} border-dashed border-[#B9B9B2] text-ink-2`}>+ Butik</span>
      </div>
      <div className={`${card} pb-1.5`}>
        <div className="flex items-center gap-1.5 px-3 pt-2.5">
          <span className="rounded-full bg-[#FBEFD9] px-2 py-0.5 text-[11px] font-semibold text-[#8A4B00]">Tacos</span>
          <span className="text-[10px] text-faint">1 av 2 avbockade</span>
        </div>
        <div className={row}>
          <span className={ring} />
          <span className="flex-1 font-medium">Köttfärs</span>
          <span className="rounded-md bg-[#FDEBD3] px-1.5 py-0.5 text-[10px] text-[#8A4B00]">
            <strong>Willys</strong> 2 för 99 kr
          </span>
        </div>
        <div className={row}>
          <Checked />
          <span className="text-faint line-through">Salsa</span>
        </div>
      </div>
    </div>
  );
}

const SLIDES: { title: string; text: ReactNode; art: ReactNode }[] = [
  {
    title: "En lapp ni delar",
    text: (
      <>
        Alla som har länken ser samma lista, och ändringar syns hos alla direkt. Inget konto och ingen inloggning.
        {/* Said where the person first meets the app, and only when it is true. */}
        {TRACKING && (
          <span className="mt-2 block text-xs text-muted">
            Lappen mäter vilka funktioner som används, för att kunna bli bättre. Vad ni skriver, era namn och listans länk
            skickas aldrig med.
          </span>
        )}
      </>
    ),
    art: <ShareArt />,
  },
  {
    title: "Skriv som du tänker",
    text: (
      <>
        Skriv ”mjölk laktosfri” eller ”tomater x2”. Lappen sorterar varorna efter butikens avdelningar. Ett{" "}
        <strong>!</strong> efter varan betyder att den behövs nu.
      </>
    ),
    art: <WriteArt />,
  },
  {
    title: "Bocka av i butiken",
    text: "Tryck på ringen eller svep varan åt höger. Det som är avbockat försvinner under natten och kommer sedan som förslag under Brukar köpa.",
    art: <CheckArt />,
  },
  {
    title: "Fäst och filtrera",
    text: "Fäst det ni köper jämt, så ligger varan kvar och är obockad igen nästa dag. Knapparna överst visar bara det som behövs nu, är på kampanj eller hör till en rätt. Med filterknappen döljer ni en rätt ni inte handlar till i dag.",
    art: <PinFilterArt />,
  },
  {
    title: "Rätter och era butikers kampanjer",
    text: "Samla varor under en rätt, till exempel Tacos. Under Kampanjer väljer ni era butiker och ser veckans erbjudanden där på det ni ska köpa. Willys och Lidl har samma kampanjer överallt; hos ICA, Coop och Hemköp väljer ni just er butik.",
    art: <DishDealArt />,
  },
];

/** A few slides on how the app works. Every way out of them, also skipping, counts as having seen them. */
export function IntroBody({ onClose }: { onClose(): void }) {
  const [step, setStep] = useState(0);
  const last = step === SLIDES.length - 1;
  const slide = SLIDES[step];
  const leave = (skipped: boolean) => {
    track("intro_closed", { slide: step + 1, of: SLIDES.length, skipped });
    onClose();
  };
  return (
    <>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold tracking-[0.07em] text-faint uppercase">
          Så funkar Lappen · {step + 1} av {SLIDES.length}
        </span>
        <button onClick={() => leave(true)} className="-mr-2 h-9 px-2 text-sm font-semibold text-muted">
          Hoppa över
        </button>
      </div>
      <div aria-hidden="true" className="flex h-[170px] items-center justify-center overflow-hidden rounded-[18px] bg-surface">
        {slide.art}
      </div>
      <div aria-live="polite" className="flex min-h-[144px] flex-col gap-2">
        <h2 className="font-display text-[22px] font-bold tracking-[-0.02em]">{slide.title}</h2>
        <p className="text-sm text-ink-2">{slide.text}</p>
      </div>
      <div className="flex items-center gap-3">
        <div aria-hidden="true" className="flex flex-1 gap-1.5">
          {SLIDES.map((s, i) => (
            <span key={s.title} className={`h-1.5 rounded-full ${i === step ? "w-5 bg-accent" : "w-1.5 bg-[#D9D9D3]"}`} />
          ))}
        </div>
        {step > 0 && (
          <button onClick={() => setStep(step - 1)} className="h-12 rounded-[14px] px-4 font-semibold text-ink-2">
            Tillbaka
          </button>
        )}
        <button
          onClick={() => (last ? leave(false) : setStep(step + 1))}
          className="h-12 rounded-[14px] bg-ink px-6 font-semibold text-white"
        >
          {last ? "Sätt igång" : "Nästa"}
        </button>
      </div>
    </>
  );
}
