// Only HUMZ goods arrive in containers (admin answer, 4 Dec 2026). Every other brand uses free stock.
export const isHumz = (vendor) => String(vendor ?? "").trim().toLowerCase() === "humz";
