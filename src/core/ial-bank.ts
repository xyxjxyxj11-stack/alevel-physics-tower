// The shared file uses the original, stable teacher IDs and puts the answer
// first. A prefix is only added inside Tower to keep legacy IDs unambiguous.
export interface IalQuestion {
  id: string;
  unit: string;
  zh: string;
  en: string;
  why: string;
  options: string[];
}
export function importShared(row: IalQuestion, hard: ReadonlySet<string>) {
  const id = 'ial-' + row.id;
  const group = row.id.replace(/^([a-z]+-[A-Z]\d-[a-z]+)-\d+$/, '$1');
  return { ...row, id, family: 'ial-' + group, level: hard.has(row.id) ? 3 : 2 };
}
