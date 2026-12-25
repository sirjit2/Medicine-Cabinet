/** Turning RxNorm's wording into what people expect to read. */

/** "metformin / sitagliptin" -> "Metformin / sitagliptin" */
export const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** RxNorm strength -> how people write it: "500 MG" -> "500mg", "1000 UNT" -> "1000 units". */
export const toDosage = (strength) => strength
  .replace(/\s?UNT\b/g, ' units')
  .replace(/\s?(MCG|MEQ|MG|ML|G)\b/g, (_, unit) => unit.toLowerCase());
