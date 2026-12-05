// The server also renders the selected column and field for the GET fallback.
export function setupClinical(doc) {
  const query = doc.getElementById('clinical-query');
  const editor = doc.getElementById('clinical-editor');
  if (!query || !editor) return;
  const tables = JSON.parse(query.dataset.tables);
  const {table, column, field} = query.elements;
  const value = editor.elements.value;
  const save = editor.querySelector('button[type="submit"]');
  const drafts = new Map();
  let previous = '';
  function refresh() {
    if (previous) drafts.set(previous, value.value);
    const group = tables.find(t => String(t.index) === table.value);
    const item = group?.items[Number(column.value)-1];
    previous = item ? `${table.value}:${column.value}:${field.value}` : '';
    editor.elements.table.value = group ? table.value : '';
    editor.elements.column.value = item ? column.value : '';
    editor.elements.field.value = field.value;
    value.value = item ? drafts.get(previous) ?? item[field.value] ?? '' : '';
    value.disabled = save.disabled = !item;
    value.required = field.value === 'name';
    doc.getElementById('clinical-target').textContent = item ? `第 ${table.value} 表 · 第 ${column.value} 列 · ${item.name} · ${field.selectedOptions[0].textContent}` : '';
  }
  const picker = doc.getElementById('clinical-picker');
  const path = doc.getElementById('clinical-path');
  const trigger = picker.querySelector('summary');
  picker.addEventListener('click', event => {
    const option = event.target.closest('a[data-column]');
    if (!option || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    table.value = option.dataset.table;
    column.value = option.dataset.column;
    const item = tables.find(t => String(t.index) === table.value).items[Number(column.value)-1];
    path.textContent = `第 ${table.value} 表 / 第 ${column.value} 列 · ${item.name}`;
    refresh();
    picker.open = false;
    trigger.focus();
  });
  picker.addEventListener('toggle', () => {
    if (!picker.open) return;
    for (const branch of picker.querySelectorAll('.cascade-branch')) branch.open = false;
    for (const option of picker.querySelectorAll('a[data-column]')) {
      if (option.dataset.table === table.value && option.dataset.column === column.value) option.setAttribute('aria-current','true');
      else option.removeAttribute('aria-current');
    }
  });
  picker.addEventListener('keydown', event => {
    if (event.key === 'Escape') {picker.open = false; trigger.focus();}
  });
  doc.addEventListener('pointerdown', event => {if (!picker.contains(event.target)) picker.open = false;});
  picker.addEventListener('focusout', event => {if (event.relatedTarget && !picker.contains(event.relatedTarget)) picker.open = false;});
  field.addEventListener('change',refresh);
  // Preserve any server-returned draft after validation errors.
  if (editor.elements.table.value && editor.elements.column.value) drafts.set(`${editor.elements.table.value}:${editor.elements.column.value}:${editor.elements.field.value}`,value.value);
  refresh();
  query.querySelector('button').hidden=true;
}
if (typeof document !== 'undefined') setupClinical(document);
