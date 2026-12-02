import { describe, expect, it } from "vitest";
import { place } from "./classify";
import { isDepartmentId } from "./departments";
import { fuzzyIncludes, lev } from "./match";
import { matcher, REGISTER } from "./register";
import { fold } from "./text";

describe("lev", () => {
  it("counts edits", () => {
    expect(lev("tvätmedel", "tvättmedel")).toBe(1);
    // Two swapped letters are one slip, not two.
    expect(lev("kycklnig", "kyckling")).toBe(1);
    expect(lev("kvrag", "kvarg")).toBe(1);
    expect(lev("mjölk", "mjöl")).toBe(1);
    expect(lev("glass", "gurka")).toBe(4);
    expect(lev("ost", "ost")).toBe(0);
  });

  it("gives up early when lengths differ a lot", () => {
    expect(lev("ost", "ostbågar")).toBe(9);
  });
});

describe("fuzzyIncludes", () => {
  it.each([
    ["kyckl", "Svensk kycklinginnerfilé"],
    ["kycklnig", "Kycklingfilé"],
    ["yogurt", "Turkisk yoghurt"],
    ["kvrag", "Kesella kvarg naturell"],
    ["riven ost", "Riven ost Garant"],
    ["ost garant", "Riven ost Garant"],
    ["zoegas", "Kaffe Zoégas"],
    ["", "Vad som helst"],
  ])("%j finds %j", (query, text) => {
    expect(fuzzyIncludes(query, text)).toBe(true);
  });

  it.each([
    ["ost", "Yoghurt"],
    ["kaffe", "Kakao"],
    ["riven kaffe", "Riven ost"],
    ["must", "Senap"],
  ])("%j does not find %j", (query, text) => {
    expect(fuzzyIncludes(query, text)).toBe(false);
  });
});

describe("register integrity", () => {
  it("has unique keys", () => {
    const keys = REGISTER.map((p) => p.key);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  it("never lists the same word under two products", () => {
    const owner = new Map<string, string>();
    const clashes: string[] = [];
    for (const p of REGISTER)
      for (const w of p.words) {
        const f = fold(w);
        const prev = owner.get(f);
        if (prev && prev !== p.key) clashes.push(`${f}: ${prev} / ${p.key}`);
        owner.set(f, p.key);
      }
    expect(clashes).toEqual([]);
  });

  it("uses real departments and never Osorterat", () => {
    for (const p of REGISTER) {
      expect(isDepartmentId(p.cat), p.key).toBe(true);
      expect(p.cat, p.key).not.toBe("okand");
    }
  });

  it("matches every product by each of its own words", () => {
    for (const p of REGISTER)
      for (const w of p.words) expect(matcher.match(w)?.key, w).toBe(p.key);
  });
});

describe("matching free text", () => {
  // [what someone writes, expected product key, expected how]
  const cases: [string, string, string][] = [
    // The seed list from the design.
    ["Bananer, inte för mogna", "banan", "exakt"],
    ["Avokado 3 st", "avokado", "exakt"],
    ["Koriander om det finns", "koriander", "exakt"],
    ["Surdegsbröd", "brod", "exakt"],
    ["Mjölk laktosfri, 2 l", "mjolk", "exakt"],
    ["Creme fraise", "creme", "stavning"],
    ["Riven ost (gärna mozzarella)", "ost", "exakt"],
    ["Nötfärs 800 g", "farsk", "exakt"],
    ["Kycklingfile – en stor eller två små", "kyckling", "exakt"],
    ["Laxfilé 4 bitar", "lax", "exakt"],
    ["Tortillabröd 2 pkt", "tortilla", "exakt"],
    ["Krosade tomater x2", "krossade", "stavning"],
    ["Vaniljglass", "glass", "exakt"],
    ["Bregott", "smor", "exakt"],
    ["Yoghurt naturell", "yoghurt", "exakt"],
    // The examples on the canvas note.
    ["tvätmedel!", "tvattmedel", "stavning"],
    ["kycklnig", "kyckling", "stavning"],
    ["kvrag", "kvarg", "stavning"],
    ["yogurt", "yoghurt", "exakt"],
    ["bannaner", "banan", "stavning"],
    ["avocado 3 st", "avokado", "exakt"],
    // Inflections and compounds.
    ["gurkor", "gurka", "exakt"],
    ["citronerna", "citron", "böjning"],
    ["chokladglass", "glass", "sammansatt"],
    ["vitlöksbröd", "brod", "sammansatt"],
    // Specific products beat the general word inside them.
    ["vitlök", "vitlok", "exakt"],
    ["kokosmjölk", "kokosmjolk", "exakt"],
    ["potatismjöl", "potatismjol", "exakt"],
    ["mjöl", "mjol", "exakt"],
    ["tomatpuré", "tomatpure", "exakt"],
    ["paprikapulver", "kryddor", "exakt"],
    ["smörgåsgurka", "inlagdgurka", "exakt"],
    // Offer titles as the scraper will see them.
    ["Bryggkaffe 450 g", "kaffe", "exakt"],
    ["Crème fraiche 34 %", "creme", "exakt"],
    ["Havregryn 1,5 kg", "havregryn", "exakt"],
    // Two words that are one in the register, either way round.
    ["färs kyckling", "kycklingfars", "exakt"],
    ["Kyckling färs 500 g", "kycklingfars", "exakt"],
    ["bröd råg", "brod", "exakt"],
    // What people wrote and placed themselves, and offers that used to land in Övrigt.
    ["Dumplings", "dumplings", "exakt"],
    ["Veg dumplings", "dumplings", "exakt"],
    ["Hummus", "hummus", "exakt"],
    ["Norrloumi", "halloumi", "exakt"],
    ["Näsdukar", "servetter", "exakt"],
    ["Lagerblad", "kryddor", "exakt"],
    ["Matgryn", "bulgur", "exakt"],
    ["Glasspint", "glass", "exakt"],
    ["Bars", "proteinbar", "exakt"],
    ["Rött The", "te", "exakt"],
    ["Müslibars", "proteinbar", "exakt"],
    ["Ansiktsvatten", "hudvard", "exakt"],
    ["Svensk kycklinglårfilé", "kyckling", "exakt"],
    ["Chokladbollar sockerfria", "fikabrod", "exakt"],
    ["Lussekatter 5-pack", "bullar", "exakt"],
    ["Brie Fransk 31%", "ost", "exakt"],
    ["Gulaschsoppa", "soppa", "sammansatt"],
    ["Revbensspjäll tjocka", "revben", "exakt"],
    ["Blodpudding", "blodpudding", "exakt"],
    ["Broccolibuketter", "broccoli", "exakt"],
  ];

  it.each(cases)("%s → %s (%s)", (text, key, how) => {
    const m = matcher.match(text);
    expect(m?.key).toBe(key);
    expect(m?.how).toBe(how);
  });

  it("prefers the earlier word", () => {
    expect(matcher.match("Ost till pastan")?.key).toBe("ost");
  });

  it("does not read one thing as another that is spelt alike", () => {
    // A Christmas gnome is not Comté, and a lager is not Jarlsberg.
    expect(matcher.match("Tomte 31cm")).toBeNull();
    expect(matcher.match("Carlsberg Alkoholfri 6-p")?.key).not.toBe("ost");
    expect(matcher.match("Varma koppen")?.key).not.toBe("skinka");
  });

  it.each(["Present till mormor", "xyz", "", "2 st"])("finds nothing for %j", (text) => {
    expect(matcher.match(text)).toBeNull();
  });
});

describe("place", () => {
  const item = (text: string, cat: Parameters<typeof place>[0]["cat"] = null) => ({ text, cat });

  it("uses the register by default", () => {
    expect(place(item("Avokado 3 st"), {}, matcher)).toMatchObject({ cat: "frukt", by: "register", unsure: false });
  });

  it("keeps snacks in a department of their own", () => {
    for (const text of ["Chips", "Lösgodis", "Marabou mjölkchoklad", "Cashewnötter", "Bars", "Läsk", "Julmust"])
      expect(place(item(text), {}, matcher), text).toMatchObject({ cat: "snacks", by: "register" });
    for (const text of ["Kex", "Ballerina", "Pepparkakor"]) expect(place(item(text), {}, matcher).cat, text).toBe("snacks");
    // Other drinks stay in the pantry, and what is baked fresh stays with the bread.
    expect(place(item("Saft"), {}, matcher).cat).toBe("skafferi");
    for (const text of ["Muffins", "Chokladbollar", "Kanelbullar"]) expect(place(item(text), {}, matcher).cat, text).toBe("brod");
  });

  it("lets what the list has learned win over the register", () => {
    expect(place(item("Avokado 3 st"), { "avokado st": "fryst" }, matcher)).toMatchObject({ cat: "fryst", by: "learned" });
  });

  it("lets a hand-picked department win over everything", () => {
    expect(place(item("Avokado 3 st", "skafferi"), { "avokado st": "fryst" }, matcher)).toMatchObject({ cat: "skafferi", by: "manual" });
  });

  it("puts unknown text in Osorterat and flags it", () => {
    expect(place(item("Present till mormor"), {}, matcher)).toMatchObject({ cat: "okand", by: "none", unsure: true });
  });
});
