export type DepartmentId =
  | "frukt"
  | "brod"
  | "mejeri"
  | "kott"
  | "skafferi"
  | "snacks"
  | "fryst"
  | "hushall"
  | "okand";

export interface Department {
  id: DepartmentId;
  name: string;
  dot: string;
}

/** Default walking order through the store. "okand" (Osorterat) is always last. */
export const DEPARTMENTS: readonly Department[] = [
  { id: "frukt", name: "Frukt & grönt", dot: "#3E8E41" },
  { id: "brod", name: "Bröd", dot: "#C08A2B" },
  { id: "mejeri", name: "Mejeri & ägg", dot: "#3B76B5" },
  { id: "kott", name: "Kött & fisk", dot: "#B5473B" },
  { id: "skafferi", name: "Skafferi", dot: "#8A6A4B" },
  { id: "snacks", name: "Snacks & godis", dot: "#A8558F" },
  { id: "fryst", name: "Fryst", dot: "#2E9AA8" },
  { id: "hushall", name: "Hushåll & övrigt", dot: "#7A7A73" },
  { id: "okand", name: "Osorterat", dot: "#B9B9B2" },
];

export const DEPARTMENT_BY_ID: Readonly<Record<DepartmentId, Department>> =
  Object.fromEntries(DEPARTMENTS.map((d) => [d.id, d])) as Record<
    DepartmentId,
    Department
  >;

export function isDepartmentId(value: string): value is DepartmentId {
  return value in DEPARTMENT_BY_ID;
}
