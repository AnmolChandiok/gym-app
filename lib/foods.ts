export type FoodIcon = "egg" | "paneer" | "shaker" | "bean" | "bowl" | "roti" | "pot";

export interface QuickFood {
  name: string;
  label: string; // short label for buttons
  icon: FoodIcon;
  protein: number;
  kcal: number;
}

// Rough values for typical Indian portions. Edit to match your brands.
export const QUICK_FOODS: QuickFood[] = [
  { name: "3 eggs", label: "3 eggs", icon: "egg", protein: 18, kcal: 215 },
  { name: "Paneer 100 g", label: "Paneer", icon: "paneer", protein: 18, kcal: 265 },
  { name: "Whey scoop", label: "Whey", icon: "shaker", protein: 24, kcal: 120 },
  { name: "Soya chunks 50 g", label: "Soya", icon: "bean", protein: 26, kcal: 172 },
  { name: "Dahi 200 g", label: "Dahi", icon: "bowl", protein: 7, kcal: 120 },
  { name: "Roti", label: "Roti", icon: "roti", protein: 3, kcal: 100 },
  { name: "Chole 1 katori", label: "Chole", icon: "pot", protein: 9, kcal: 210 },
];
