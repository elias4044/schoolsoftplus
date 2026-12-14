import { accountFetch } from '@/lib/browser-accounts';

interface ClassStudent {
  name: string;
  email: string | null;
  address: string | null;
}

interface StaffMember {
  name: string;
  lastName: string;
  firstName: string;
  roles: string[];
  workphone: string | null;
  email: string | null;
  contactInfo: string | null;
  pictureUrl: string | null;
}

interface StaffSection {
  section: string;
  members: StaffMember[];
}

export type Tab = 'students' | 'staff';

export type Person = ClassStudent | StaffMember;
export interface Group {
  section: string;
  members: Person[];
}
export type Sort = 'source' | 'asc' | 'desc';
export type Filter = 'any' | 'email' | 'phone';
export type Criteria = { query: string; section: string; contact: Filter; sort: Sort };
export const defaults: Criteria = { query: '', section: '', contact: 'any', sort: 'source' };

export async function fetchDirectory(tab: Tab): Promise<Group[]> {
  const res = await accountFetch(tab === 'students' ? '/api/people/class' : '/api/people/staff');
  if (!res.ok) throw new Error('Directory unavailable');
  const data: { success: boolean; students: ClassStudent[]; sections: StaffSection[] } =
    await res.json();
  if (!data.success) throw new Error('Directory unavailable');
  return tab === 'students' ? [{ section: '', members: data.students }] : data.sections;
}

const collator = new Intl.Collator('sv', { sensitivity: 'base', numeric: true });
function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}
export function filterDirectory(groups: Group[], { query, section, contact, sort }: Criteria) {
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  return groups
    .filter((g) => !section || g.section === section)
    .map((g) => {
      const members = g.members.filter((person) => {
        if (contact === 'email' && !person.email) return false;
        if (contact === 'phone' && (!('workphone' in person) || !person.workphone)) return false;
        if (!terms.length) return true;
        const fields = normalize(
          [person.name, person.email, g.section, ...('roles' in person ? person.roles : [])].join(
            ' '
          )
        );
        return terms.every((t) => fields.includes(t));
      });
      if (sort !== 'source')
        members.sort((a, b) => collator.compare(a.name, b.name) * (sort === 'asc' ? 1 : -1));
      return { ...g, members };
    })
    .filter((g) => g.members.length > 0);
}
