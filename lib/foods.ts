export interface QuickFood {
  name: string;
  label: string;
  protein: number;
  kcal: number;
}

// Rough values for typical Indian portions. Edit to match your brands.
export const QUICK_FOODS: QuickFood[] = [
  { name: "3 eggs", label: "🥚 3 eggs", protein: 18, kcal: 215 },
  { name: "Paneer 100 g", label: "🧀 Paneer 100g", protein: 18, kcal: 265 },
  { name: "Whey scoop", label: "🥤 Whey", protein: 24, kcal: 120 },
  { name: "Soya chunks 50 g", label: "🫘 Soya 50g", protein: 26, kcal: 172 },
  { name: "Dahi 200 g", label: "🥣 Dahi", protein: 7, kcal: 120 },
  { name: "Roti", label: "🫓 Roti", protein: 3, kcal: 100 },
  { name: "Chole 1 katori", label: "🍛 Chole", protein: 9, kcal: 210 },
];
