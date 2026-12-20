// Types for setting-groups.js (D-435), for the unit tests.
export interface SettingGroup {
  id: string;
  title: string;
  note?: string;
}
export function groupHeads(rows: { group?: SettingGroup }[]): (SettingGroup | null)[];
