export interface EventDetails {
  location: string;
  notes: string;
  tasks: { text: string; done: boolean }[];
  links: { label: string; href: string }[];
}

export function validEventLink(value: string) {
  if (/^\/subjects\/\d+(?:\/\d+(?:\?type=planning)?)?$/.test(value)) return true;
  try {
    const url = new URL(value);
    return /^https?:\/\//i.test(value) && !url.username && !url.password;
  } catch {
    return false;
  }
}
