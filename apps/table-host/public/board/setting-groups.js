// A game's setting groups (D-435) as the board draws them: a heading where the group changes. The table gives every
// setting of a group the whole group (the manifest's `group`, resolved when the manifest is read).

/**
 * Where a list of settings changes group: for each, the group whose heading goes above it, or null. A field without a
 * group stays in the one before it ("New AI players" names its group on its first field only, D-392), so a list cut
 * down to the settings shown still gets each heading once, above its first row.
 * @param {{ group?: { id: string, title: string, note?: string } }[]} rows
 * @returns {({ id: string, title: string, note?: string } | null)[]}
 */
export function groupHeads(rows) {
  let open;
  return rows.map((f) => {
    if (!f.group || f.group.id === open) return null;
    open = f.group.id;
    return f.group;
  });
}
