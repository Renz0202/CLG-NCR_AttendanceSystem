export const DEPARTMENT_OPTIONS = ["Adult", "Young People", "Young Professional", "Children"] as const;

export type Department = (typeof DEPARTMENT_OPTIONS)[number];

const departmentAliases: Record<string, Department> = {
  adult: "Adult",
  "young people": "Young People",
  youth: "Young People",
  "young pro": "Young Professional",
  "young professional": "Young Professional",
  children: "Children",
  kids: "Children"
};

export function normalizeDepartment(value: string): Department | "" {
  return departmentAliases[value.trim().toLowerCase()] || "";
}
