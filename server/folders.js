// Lazily split legacy shared decks only into lists containing their cards.
export function normalizeFolders(state) {
  state.folders ||= [];
  for (const folder of [...state.folders]) {
    if (folder.list) continue;
    const linked = state.entries.filter(e => e.userId === folder.userId && e.folderId === folder.id);
    const lists = ['buy', 'wish', 'collection'].filter(list => linked.some(e => e.list === list));
    folder.list = lists.shift() || 'buy';
    for (const list of lists) {
      const id = folder.id + '~' + list;
      state.folders.push({ ...folder, id, list });
      for (const entry of linked) if (entry.list === list) entry.folderId = id;
    }
  }
  return state;
}
