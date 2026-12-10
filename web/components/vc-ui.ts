const btnBase =
  "inline-flex shrink-0 items-center justify-center gap-2 border border-transparent font-vc-mono text-xs leading-4 uppercase whitespace-nowrap transition-colors [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.5] disabled:cursor-not-allowed disabled:opacity-45";

const primarySkin =
  "bg-vc-accent text-vc-white enabled:hover:bg-vc-accent-hover enabled:active:bg-vc-accent-press";
const primarySkinLink = "bg-vc-accent text-vc-white hover:bg-vc-accent-hover active:bg-vc-accent-press";
const secondarySkin =
  "border-vc-ink bg-transparent text-vc-ink enabled:hover:bg-vc-ink enabled:hover:text-vc-white";

export const btnPrimary = `${btnBase} h-10 px-[21px] ${primarySkin}`;
export const btnPrimaryLink = `${btnBase} h-10 px-[21px] ${primarySkinLink}`;
export const btnPrimaryNav = `${btnBase} h-8 min-w-[115px] px-3.5 ${primarySkin}`;
export const btnPrimaryNavLink = `${btnBase} h-8 min-w-[115px] px-3.5 ${primarySkinLink}`;
export const btnPrimaryLg = `${btnBase} h-12 min-w-[168px] px-[21px] ${primarySkin}`;
export const btnHeroLink = `${btnPrimaryLink} [transition:background-color_200ms_ease-out,translate_200ms_ease-out] hover:-translate-y-0.5 active:translate-y-0 motion-reduce:hover:translate-y-0`;
export const btnSecondary = `${btnBase} h-10 px-[21px] ${secondarySkin}`;
export const btnSecondarySm = `${btnBase} h-8 px-3.5 ${secondarySkin}`;

const fieldBase =
  "w-full border border-vc-field-border bg-vc-field text-sm leading-5 text-vc-ink transition-colors placeholder:text-vc-placeholder hover:border-[#c9c9c9] focus-visible:border-vc-accent focus-visible:outline-none";

export const textInput = `${fieldBase} h-10 px-2.5`;
export const textarea = `${fieldBase} min-h-[120px] resize-y p-2.5`;
export const select = `${fieldBase} h-10 appearance-none pl-2.5 pr-8 [background-image:var(--vc-chevron)] [background-position:right_10px_center] [background-repeat:no-repeat] [background-size:14px_14px]`;

export const label = "mb-1.5 block font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2";
export const hint = "mt-1.5 block font-vc-mono text-[10px] leading-[14px] tracking-[0.02em] uppercase text-vc-text2";
export const caption = "font-vc-mono text-[10px] leading-[14px] tracking-[0.02em] uppercase text-vc-text2";
export const sectionTitle = "text-2xl font-medium leading-[30px] tracking-[-0.03em] text-vc-ink";
