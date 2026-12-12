// BMI = kg / m^2, with the standard WHO adult categories
export function calcBmi(heightCm, weightKg) {
  const h = Number(heightCm), w = Number(weightKg);
  if (!h || !w) return null;
  const value = Math.round((w / ((h / 100) ** 2)) * 10) / 10;
  const category = value < 18.5 ? 'Underweight' : value < 25 ? 'Normal' : value < 30 ? 'Overweight' : 'Obese';
  const cls = category === 'Normal' ? 'ok' : category === 'Obese' ? 'bad' : 'warn';
  return { value, category, cls };
}
