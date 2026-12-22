/** Text to compare: no accents, no case ("Équipe" is found with "equipe"). */
export const fold = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
