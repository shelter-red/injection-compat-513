// Download-only projection of the effective pairs after community revisions.
export function exportData(data) {
  const drugs = {};
  for (const {seq, name, category, spec, ph} of data.drugs) {
    drugs[String(seq)] = {name, category, spec, ph, compat: {}};
  }

  for (const {a, b, label} of data.pairs) {
    (drugs[a].compat[label] ??= []).push(String(b));
    (drugs[b].compat[label] ??= []).push(String(a));
  }
  for (const drug of Object.values(drugs)) {
    for (const ids of Object.values(drug.compat)) {
      ids.sort((a, b) => Number(a) - Number(b));
    }
  }
  return {drugs, clinical: data.clinical.tables.flatMap(table => table.items)};
}
