export const models: Record<string, string[]> = {
  Toyota: [
    "Vios",
    "Wigo",
    "Yaris",
    "Corolla Altis",
    "Corolla Cross",
    "Camry",
    "Avanza",
    "Innova",
    "Fortuner",
    "Hilux",
    "Hiace",
    "Raize",
    "Rush",
    "Veloz",
    "Land Cruiser",
  ],
  Honda: ["Civic", "City", "BR-V", "HR-V", "CR-V", "Jazz", "Brio", "Accord"],
  Mitsubishi: [
    "Mirage",
    "Mirage G4",
    "Montero Sport",
    "Xpander",
    "L300",
    "Strada",
    "Triton",
  ],
  Nissan: ["Almera", "Navara", "Terra", "Urvan", "Patrol", "Kicks"],
  Ford: ["Ranger", "Everest", "Territory", "EcoSport", "Mustang"],
  Suzuki: ["Ertiga", "Swift", "Dzire", "Jimny", "S-Presso", "Celerio"],
  Hyundai: ["Accent", "Tucson", "Stargazer", "Santa Fe", "Creta"],
  Kia: ["Picanto", "Sonet", "Seltos", "Carnival"],
  Isuzu: ["D-Max", "mu-X", "Traviz"],
  Mazda: ["Mazda2", "Mazda3", "CX-5"],
  BYD: ["Atto 3", "Seagull", "Seal", "Dolphin"],
  Geely: ["Coolray", "Okavango"],
  Subaru: ["Forester", "XV", "Outback"],
};
export const names = {
  first_name: "First name *",
  middle_name: "Middle name",
  last_name: "Last name *",
  suffix: "Suffix",
  address: "Address (optional)",
};
export const basics = {
  color: "Color",
  vehicle_type: "Vehicle type",
  fuel_type: "Fuel type",
  transmission: "Transmission",
};
export const options: Record<string, string[]> = {
  color: ["White", "Black", "Silver", "Gray", "Red", "Blue", "Brown", "Green"],
  vehicle_type: [
    "Sedan",
    "SUV",
    "MPV",
    "Hatchback",
    "Pickup",
    "Van",
    "Coupe",
    "Crossover",
    "Other",
  ],
  fuel_type: [
    "Gasoline",
    "Diesel",
    "Hybrid",
    "Plug-in hybrid",
    "Electric",
    "Other",
    "Unknown",
  ],
  transmission: [
    "Manual",
    "Automatic",
    "CVT",
    "DCT",
    "Single-speed",
    "Other",
    "Unknown",
  ],
};
export const extra = {
  variant: "Variant",
  displacement: "Engine displacement (L or cc)",
  chassis_number: "VIN / chassis number",
  engine_number: "Engine number",
};
export type Fields = Partial<
  Record<
    | keyof typeof names
    | keyof typeof basics
    | keyof typeof extra
    | "make"
    | "model",
    string
  >
>;
export function full(d: Fields) {
  return [d.first_name, d.middle_name, d.last_name, d.suffix]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(" ");
}
export function choices(k: string, make?: string) {
  return k === "make"
    ? Object.keys(models).sort()
    : k === "model"
      ? (models[make || ""] ?? [])
      : options[k];
}
